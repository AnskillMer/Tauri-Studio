import { describe, expect, it } from 'vitest';
import { CatalogCache } from '../cache/cache';
import {
  applyFilters,
  defaultFilters,
  expandQuery,
  normalizeSearchText,
  quickCompatibility,
  rangeAllows,
  scoreItem,
  SearchEngine,
  sortItems,
  tokenize,
} from '../search/SearchEngine';
import type { CatalogItem, CatalogProvider, CatalogSearchResponse } from '../types';

function makeItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: 'npm:demo',
    name: 'demo',
    title: 'Demo',
    description: 'Демонстрационный пакет',
    kind: 'npm',
    source: 'npm',
    version: '1.0.0',
    license: 'MIT',
    keywords: ['demo'],
    categories: ['Утилиты'],
    technologies: ['npm', 'react'],
    ...overrides,
  };
}

function fakeProvider(id: CatalogProvider['id'], impl: CatalogProvider['search'], sections: CatalogProvider['sections'] = ['packages']): CatalogProvider {
  return {
    id,
    label: `Провайдер ${id}`,
    description: 'Тестовый провайдер',
    sections,
    supportsBrowse: true,
    search: impl,
  };
}

function engineWith(providers: CatalogProvider[]): SearchEngine {
  return new SearchEngine(new CatalogCache('test-search-v1', null), providers);
}

describe('нормализация и расширение запроса', () => {
  it('приводит регистр, заменяет ё на е и убирает пунктуацию', () => {
    expect(normalizeSearchText('  Ёлка, Пакет!  ')).toBe('елка пакет');
    expect(tokenize('График продаж')).toEqual(['график', 'продаж']);
  });

  it('расширяет русский запрос английскими синонимами, но не выдаёт это за ИИ', () => {
    const expanded = expandQuery('график');
    expect(expanded.tokens).toContain('график');
    expect(expanded.expandedTokens).toContain('chart');
    expect(expanded.expandedTokens).toContain('recharts');
    expect(expanded.providerQuery).toContain('chart');
    expect(expanded.matchedGroups.length).toBeGreaterThan(0);
  });

  it('для латинского запроса оставляет его как providerQuery', () => {
    const expanded = expandQuery('lucide icons');
    expect(expanded.providerQuery).toBe('lucide icons');
  });

  it('для незнакомого русского запроса не выдумывает перевод', () => {
    const expanded = expandQuery('абракадабра');
    expect(expanded.providerQuery).toBe('абракадабра');
    expect(expanded.expandedTokens).toEqual(['абракадабра']);
  });
});

describe('скоринг, фильтры и сортировка', () => {
  it('точное совпадение с именем весит больше совпадения в описании', () => {
    const byName = makeItem({ id: 'npm:chart', name: 'chart', title: 'Chart', description: 'Библиотека' });
    const byDescription = makeItem({ id: 'npm:other', name: 'other', title: 'Other', description: 'Есть график chart внутри' });
    expect(scoreItem(byName, ['chart'])).toBeGreaterThan(scoreItem(byDescription, ['chart']));
    expect(scoreItem(byDescription, ['chart'])).toBeGreaterThan(0);
    expect(scoreItem(byDescription, ['несуществующее'])).toBe(0);
  });

  it('фильтрует по разделу, технологии, лицензии и источнику', () => {
    const npm = makeItem({ id: 'npm:a', license: 'MIT' });
    const gpl = makeItem({ id: 'npm:gpl', name: 'gpl', license: 'GPL-3.0' });
    const crate = makeItem({ id: 'crates:serde', name: 'serde', kind: 'crate', source: 'crates', technologies: ['rust'] });
    const adapter = makeItem({ id: 'adapter:recharts', kind: 'adapter', source: 'adapter', license: 'MIT', technologies: ['npm', 'react', 'typescript'] });
    const plugin = makeItem({
      id: 'tauri:fs',
      name: 'fs',
      kind: 'tauri-plugin',
      source: 'tauri',
      technologies: ['tauri', 'rust', 'npm'],
      integration: {
        id: 'fs',
        cargoPackage: 'tauri-plugin-fs',
        npmPackage: '@tauri-apps/plugin-fs',
        permissions: ['fs:default'],
        platforms: ['windows', 'macos', 'linux'],
        setup: '',
        docsUrl: 'https://tauri.app',
        category: 'Файлы',
      },
    });

    expect(applyFilters([npm, crate, adapter, plugin], defaultFilters('packages')).map((item) => item.id)).toEqual(['npm:a', 'crates:serde', 'tauri:fs']);
    expect(applyFilters([npm, crate, adapter, plugin], defaultFilters('components')).map((item) => item.id)).toEqual(['adapter:recharts']);
    expect(applyFilters([npm, crate, adapter, plugin], defaultFilters('integrations')).map((item) => item.id)).toEqual(['tauri:fs']);
    expect(applyFilters([npm, gpl, crate], { ...defaultFilters('packages'), license: 'permissive' }).map((item) => item.id)).toEqual(['npm:a', 'crates:serde']);
    expect(applyFilters([npm, gpl, crate], { ...defaultFilters('packages'), license: 'copyleft' }).map((item) => item.id)).toEqual(['npm:gpl']);
    expect(applyFilters([npm, crate], { ...defaultFilters('packages'), technology: 'rust' }).map((item) => item.id)).toEqual(['crates:serde']);
    expect(applyFilters([npm, crate], { ...defaultFilters('packages'), source: 'crates' }).map((item) => item.id)).toEqual(['crates:serde']);
  });

  it('сортирует по загрузкам, имени, звёздам и обновлению', () => {
    const a = makeItem({ id: 'a', title: 'Бета', downloads: 10, stars: 50, updatedAt: '2024-01-01T00:00:00Z' });
    const b = makeItem({ id: 'b', title: 'Альфа', downloads: 1000, stars: 5, updatedAt: '2025-01-01T00:00:00Z' });
    const entries = [{ item: a, score: 5 }, { item: b, score: 5 }];
    expect(sortItems(entries, 'downloads').map((item) => item.id)).toEqual(['b', 'a']);
    expect(sortItems(entries, 'name').map((item) => item.id)).toEqual(['b', 'a']);
    expect(sortItems(entries, 'stars').map((item) => item.id)).toEqual(['a', 'b']);
    expect(sortItems(entries, 'updated').map((item) => item.id)).toEqual(['b', 'a']);
  });

  it('понимает диапазоны semver для peerDependencies', () => {
    expect(rangeAllows('^19.0.0', '19.2.3')).toBe(true);
    expect(rangeAllows('^18.0.0', '19.2.3')).toBe(false);
    expect(rangeAllows('>=18 <20', '19.0.0')).toBe(true);
    expect(rangeAllows('^18.0.0 || ^19.0.0', '19.0.0')).toBe(true);
    expect(rangeAllows('*', '19.0.0')).toBe(true);
  });

  it('быстрая совместимость отмечает yanked, deprecated и несовместимый peer React', () => {
    expect(quickCompatibility(makeItem())).toBe('ok');
    expect(quickCompatibility(makeItem({ raw: { yanked: true } }))).toBe('issues');
    expect(quickCompatibility(makeItem({ deprecated: true }))).toBe('issues');
    expect(quickCompatibility(makeItem({ raw: { peerDependencies: { react: '^18.0.0' } } }))).toBe('issues');
    expect(quickCompatibility(makeItem({ source: 'github' }))).toBe('unknown');
  });
});

describe('SearchEngine', () => {
  it('объединяет результаты провайдеров, изолирует ошибки и умеет офлайн-кэш', async () => {
    let calls = 0;
    let offline = false;
    const good = fakeProvider('npm', async (options) => {
      calls += 1;
      if (offline) throw new Error('нет сети');
      return {
        items: [makeItem({ id: 'npm:chart', name: 'chart', title: 'Chart.js', description: 'Графики chart' })],
        hasMore: false,
      };
    });
    const failing = fakeProvider('crates', async () => {
      throw new Error('crates.io недоступен');
    });
    const engine = engineWith([good, failing]);

    const first = await engine.search({ query: 'chart' });
    expect(first.items.map((item) => item.id)).toEqual(['npm:chart']);
    expect(first.errors).toEqual([{ provider: 'crates', message: 'crates.io недоступен' }]);
    expect(calls).toBe(1);

    // Повторный онлайн-запрос тоже идёт к провайдеру (кэш используется для офлайна/фолбэка).
    const cached = await engine.search({ query: 'chart', offline: true });
    expect(cached.fromCache).toBe(true);
    expect(cached.items.map((item) => item.id)).toEqual(['npm:chart']);
    expect(cached.warnings.join(' ')).toMatch(/Офлайн/);
    expect(calls).toBe(1);
  });

  it('при отказе всех источников возвращает последние сохранённые результаты', async () => {
    let fail = false;
    const provider = fakeProvider('npm', async () => {
      if (fail) throw new Error('сеть недоступна');
      return { items: [makeItem({ id: 'npm:demo', name: 'demo', title: 'Demo' })], hasMore: false };
    });
    const engine = engineWith([provider]);
    await engine.search({ query: 'demo' });
    fail = true;
    const fallback = await engine.search({ query: 'demo' });
    expect(fallback.fromCache).toBe(true);
    expect(fallback.items.map((item) => item.id)).toEqual(['npm:demo']);
    expect(fallback.errors).toHaveLength(1);
    expect(fallback.warnings.join(' ')).toMatch(/Источники недоступны/);
  });

  it('в офлайне без кэша честно сообщает, что результатов нет', async () => {
    const engine = engineWith([fakeProvider('npm', async () => ({ items: [], hasMore: false }))]);
    const response = await engine.search({ query: 'ничего', offline: true });
    expect(response.items).toEqual([]);
    expect(response.fromCache).toBe(true);
    expect(response.warnings.join(' ')).toMatch(/сохранённых результатов/);
  });

  it('отменяет запрос через AbortSignal', async () => {
    const controller = new AbortController();
    const provider = fakeProvider('npm', async (options) => {
      controller.abort();
      expect(options.signal).toBeDefined();
      return { items: [], hasMore: false };
    });
    const engine = engineWith([provider]);
    await expect(engine.search({ query: 'demo', signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('раздел Components использует только локальные адаптеры и не дёргает сеть', async () => {
    let called = 0;
    const provider = fakeProvider('npm', async () => {
      called += 1;
      return { items: [], hasMore: false };
    });
    const engine = engineWith([provider]);
    const adapter = makeItem({ id: 'adapter:recharts', name: 'recharts', title: 'Recharts', kind: 'adapter', source: 'adapter', description: 'Графики' });
    const response = await engine.search({
      query: 'recharts',
      filters: { section: 'components' },
      extraItems: [adapter, makeItem({ id: 'npm:ignored', name: 'recharts' })],
    });
    expect(response.items.map((item) => item.id)).toEqual(['adapter:recharts']);
    expect(called).toBe(0);
  });

  it('пагинация возвращает hasMore и следующую страницу', async () => {
    const items = Array.from({ length: 5 }, (_, index) => makeItem({ id: `npm:item-${index}`, name: `item-${index}`, title: `Item ${index}`, downloads: 100 - index }));
    const provider = fakeProvider('npm', async (options) => ({
      items: options.page === 1 ? items.slice(0, 2) : items.slice(2, 4),
      hasMore: options.page === 1,
    }));
    const engine = engineWith([provider]);
    const page1 = await engine.search({ query: 'item', limit: 2, page: 1 });
    const page2 = await engine.search({ query: 'item', limit: 2, page: 2 });
    expect(page1.items).toHaveLength(2);
    expect(page1.hasMore).toBe(true);
    expect(page2.items).toHaveLength(2);
    expect(page1.items[0].id).not.toBe(page2.items[0].id);
  });

  it('кэширует только успешные ответы и не закрепляет ошибки', async () => {
    const cache = new CatalogCache('test-fail-v1', null);
    const provider = fakeProvider('npm', async () => {
      throw new Error('сбой');
    });
    const engine = new SearchEngine(cache, [provider]);
    const first = await engine.search({ query: 'demo' });
    expect(first.errors).toHaveLength(1);
    const second: CatalogSearchResponse = await engine.search({ query: 'demo', offline: true });
    expect(second.items).toEqual([]);
    expect(cache.get('merged:packages:1:20:demo:all|all|all|all|all|relevance')).toBeNull();
  });
});
