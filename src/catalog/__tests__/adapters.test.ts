import { beforeEach, describe, expect, it } from 'vitest';
import { createStarterProject, normalizeProject } from '../../studio/model';
import { validateExtensionManifest } from '../../studio/extensions';
import { BUILTIN_ADAPTERS } from '../adapters/builtinAdapters';
import {
  AdapterRegistry,
  adapterToCatalogItems,
  adapterToExtensionPackage,
  validateCustomAdapter,
} from '../adapters/AdapterRegistry';
import { CatalogCache } from '../cache/cache';

function stubLocalStorage() {
  const data = new Map<string, string>();
  const storage = {
    get length() { return data.size; },
    key: (index: number) => [...data.keys()][index] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, String(value)); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => { data.clear(); },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
  return storage;
}

const validCustom = {
  id: 'my-ui-kit',
  name: 'My UI Kit',
  version: '1.0.0',
  description: 'Пользовательский адаптер из JSON',
  author: 'Тест',
  components: [
    {
      kind: 'MyStatCard',
      label: 'Карточка статистики',
      category: 'Компоненты · Карточки',
      description: 'Декларативная карточка',
      tags: ['карточка', 'stat'],
      glyph: '▣',
      canvas: { render: 'base', baseKind: 'Card', resizable: true, defaultSize: [260, 140] },
      props: [
        { key: 'text', label: 'Заголовок', type: 'text', defaultValue: 'Привет' },
        { key: 'typography.color', label: 'Цвет текста', type: 'color', defaultValue: '#eef1ff' },
        { key: 'fill.color', label: 'Цвет фона', type: 'color', defaultValue: '#141a2b' },
      ],
      events: [{ event: 'onClick', label: 'Нажатие' }],
    },
  ],
};

describe('валидация пользовательских адаптеров', () => {
  it('принимает корректный декларативный адаптер', () => {
    const result = validateCustomAdapter(validCustom);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.adapter.custom).toBe(true);
    expect(result.adapter.components[0].kind).toBe('MyStatCard');
    expect(result.adapter.components[0].props).toHaveLength(3);
  });

  it('отклоняет внешний рендер: он доступен только встроенным адаптерам', () => {
    const bad = structuredClone(validCustom);
    (bad.components[0].canvas as { render: string }).render = 'external';
    const result = validateCustomAdapter(bad);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/только режим "base"/);
  });

  it('отклоняет небезопасные ключи, дубли id и встроенные id', () => {
    const proto = JSON.parse('{"id":"evil-kit","name":"Evil","version":"1.0.0","__proto__":{"polluted":true},"components":[]}');
    expect(validateCustomAdapter(proto)).toMatchObject({ ok: false });
    expect(validateCustomAdapter({ ...validCustom, id: 'lucide-react' })).toMatchObject({ ok: false });
    expect(validateCustomAdapter({ ...validCustom, version: 'latest' })).toMatchObject({ ok: false });
    expect(validateCustomAdapter({ ...validCustom, components: [] })).toMatchObject({ ok: false });

    const badProp = structuredClone(validCustom);
    badProp.components[0].props.push({ key: 'unknownField', label: 'X', type: 'text', defaultValue: 'x' });
    expect(validateCustomAdapter(badProp)).toMatchObject({ ok: false });

    const badBase = structuredClone(validCustom);
    (badBase.components[0].canvas as { baseKind: string }).baseKind = 'Script';
    expect(validateCustomAdapter(badBase)).toMatchObject({ ok: false });
  });
});

describe('встроенные адаптеры и подключение', () => {
  it('содержит lucide-react (base) и recharts (external) и отдаёт их каталогу', () => {
    const ids = BUILTIN_ADAPTERS.map((adapter) => adapter.id);
    expect(ids).toEqual(['lucide-react', 'recharts']);
    const items = new AdapterRegistry(false).catalogItems();
    const recharts = items.find((item) => item.id === 'adapter:recharts');
    expect(recharts).toMatchObject({ kind: 'adapter', source: 'adapter', name: 'recharts' });
    expect(recharts?.raw?.npmPackage).toMatchObject({ name: 'recharts' });
    expect(items.find((item) => item.id === 'adapter:lucide-react')?.license).toBe('ISC');
  });

  it('превращает recharts в расширение с внешними полями и валидным манифестом', () => {
    const adapter = BUILTIN_ADAPTERS.find((entry) => entry.id === 'recharts')!;
    const pkg = adapterToExtensionPackage(adapter);
    expect(pkg.id).toBe('studio.adapter.recharts');
    expect(pkg.npmPackages).toEqual([{ name: 'recharts', version: '^2.15.0' }]);
    const area = pkg.components.find((component) => component.kind === 'RechartsAreaChart');
    expect(area).toMatchObject({
      adapterId: 'recharts',
      adapterPackage: 'recharts',
      adapterExport: 'RechartsAreaChart',
      adapterRenderer: 'recharts',
      baseKind: 'Container',
    });
    // Поля адаптера ложатся в стандартные поля NodeProps, включая вложенные группы.
    expect(area?.defaults.items).toEqual(['Янв', 'Фев', 'Мар', 'Апр', 'Май']);
    expect(area?.defaults.values).toEqual([24, 42, 31, 58, 46]);
    expect((area?.defaults.typography as { color?: string }).color).toBe('#7c6cff');
    expect((area?.defaults.fill as { type?: string }).type).toBe('solid');

    const manifest = validateExtensionManifest(pkg);
    expect(manifest.ok).toBe(true);
  });

  it('устанавливает адаптер как расширение проекта и сохраняет adapterId после нормализации', async () => {
    const registry = new AdapterRegistry(false);
    const adapter = BUILTIN_ADAPTERS.find((entry) => entry.id === 'recharts')!;
    const result = await registry.install(adapter, []);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ok && (result.extension as { adapterId?: string }).adapterId).toBe('recharts');
    let project = createStarterProject('Адаптер в проекте');
    project = { ...project, extensions: [result.extension] };
    expect(registry.isInstalled('recharts', project.extensions)?.id).toBe('studio.adapter.recharts');
    const restored = normalizeProject(JSON.parse(JSON.stringify(project)));
    const area = restored.extensions[0].components.find((component) => component.kind === 'RechartsAreaChart');
    expect(area).toMatchObject({
      adapterId: 'recharts',
      adapterPackage: 'recharts',
      adapterExport: 'RechartsAreaChart',
      adapterRenderer: 'recharts',
    });
  });

  it('регистрирует и удаляет пользовательский адаптер через локальное хранилище и подключает его', async () => {
    stubLocalStorage();
    const registry = new AdapterRegistry(true);
    expect(registry.get('my-ui-kit')).toBeNull();
    const registered = registry.registerCustom(validCustom);
    expect(registered.ok).toBe(true);
    expect(registry.list().map((adapter) => adapter.id)).toContain('my-ui-kit');
    const item = registry.catalogItems().find((entry) => entry.id === 'adapter:my-ui-kit');
    expect(item?.keywords).toContain('MyStatCard');
    expect(item?.raw?.custom).toBe(true);
    // Сохранённый адаптер попадает в CatalogItem для раздела Components.
    expect(adapterToCatalogItems(registered.ok ? registered.adapter : BUILTIN_ADAPTERS[0])[0].id).toBe('adapter:my-ui-kit');

    const installed = await registry.install(registered.ok ? registered.adapter : BUILTIN_ADAPTERS[0], []);
    expect(installed.ok).toBe(true);
    if (installed.ok) {
      const component = installed.extension.components[0];
      expect(component.kind).toBe('MyStatCard');
      expect(component.baseKind).toBe('Card');
      expect(component.adapterId).toBe('my-ui-kit');
      expect(component.defaults.text).toBe('Привет');
    }

    expect(registry.removeCustom('my-ui-kit')).toBe(true);
    expect(registry.get('my-ui-kit')).toBeNull();
    expect(registry.removeCustom('my-ui-kit')).toBe(false);

    const invalid = registry.registerCustom({ ...validCustom, id: 'Bad ID!' });
    expect(invalid.ok).toBe(false);
  });
});

describe('кэш каталога', () => {
  beforeEach(() => {
    stubLocalStorage();
  });

  it('хранит свежие записи, отдаёт устаревшие только по запросу и чистит старые', () => {
    const cache = new CatalogCache('test-cache-v1', null, 1000, 2);
    cache.set('fresh', { value: 1 });
    expect(cache.get<{ value: number }>('fresh')?.value).toEqual({ value: 1 });
    cache.set('old', { value: 2 }, Date.now() - 5000);
    expect(cache.get('old')).toBeNull();
    expect(cache.get('old', { allowStale: true })).toMatchObject({ value: { value: 2 }, stale: true });
    cache.remove('fresh');
    expect(cache.get('fresh')).toBeNull();
    cache.clear();
    expect(cache.size).toBe(0);
  });

  it('переживает повреждённые записи в localStorage', () => {
    const storage = stubLocalStorage();
    storage.setItem('test-cache-v2:bad', '{не json');
    const cache = new CatalogCache('test-cache-v2', storage);
    expect(cache.get('bad')).toBeNull();
    cache.set('ok', { a: 1 });
    expect(cache.get('ok', { allowStale: true })?.value).toEqual({ a: 1 });
  });
});
