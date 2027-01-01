/**
 * Поиск по каталогу.
 *
 * Поиск честно текстовый: нормализация (регистр, ё→е), токенизация,
 * словарь синонимов «задача на русском → термины на английском» для
 * расширения запроса к реестрам, скоринг по имени/ключевым словам/описанию
 * и фильтры. Никакого ИИ или векторного поиска здесь нет.
 */
import {
  errorMessage,
  isAbortError,
  type CatalogFilterState,
  type CatalogItem,
  type CatalogProvider,
  type CatalogSearchResponse,
  type CatalogSort,
  type CatalogSource,
} from '../types';
import { catalogCache, CatalogCache } from '../cache/cache';

/** Группы синонимов: русские слова задачи и английские термины реестров. */
const SYNONYM_GROUPS: string[][] = [
  ['график', 'графики', 'диаграмма', 'диаграммы', 'chart', 'charts', 'graph', 'graphs', 'diagram', 'diagrams', 'plot', 'recharts', 'визуализация', 'visualization'],
  ['уведомление', 'уведомления', 'notification', 'notifications', 'toast', 'тост', 'оповещение'],
  ['файл', 'файлы', 'файловая', 'file', 'files', 'filesystem', 'fs', 'диск', 'папка', 'directory'],
  ['диалог', 'диалоги', 'dialog', 'file picker', 'выбор файла', 'окно выбора'],
  ['окно', 'окна', 'window', 'windows', 'окошко', 'модальное', 'modal', 'dialog'],
  ['камера', 'camera', 'webcam', 'видео', 'video', 'фото', 'photo', 'qr', 'штрихкод', 'barcode'],
  ['микрофон', 'microphone', 'аудио', 'audio', 'звук', 'запись', 'record', 'media'],
  ['блютуз', 'bluetooth', 'ble', 'устройства'],
  ['клавиатура', 'клавиши', 'горячие', 'shortcut', 'shortcuts', 'hotkey', 'hotkeys', 'keyboard', 'сочетания'],
  ['трей', 'tray', 'значок', 'icon', 'system tray', 'поддон'],
  ['сеть', 'network', 'http', 'fetch', 'запрос', 'запросы', 'api', 'rest', 'websocket', 'socket', 'сокет'],
  ['база', 'данные', 'database', 'sql', 'sqlite', 'mysql', 'postgres', 'postgresql', 'db', 'хранилище', 'store', 'storage'],
  ['автообновление', 'обновление', 'updater', 'update', 'updates', 'обновить'],
  ['настройки', 'settings', 'конфигурация', 'config', 'preferences', 'store'],
  ['буфер', 'clipboard', 'копировать', 'вставить', 'copy', 'paste'],
  ['процесс', 'process', 'перезапуск', 'restart', 'выход', 'exit'],
  ['ссылка', 'ссылки', 'url', 'opener', 'открыть', 'open', 'браузер', 'browser'],
  ['ос', 'операционная', 'система', 'os', 'platform', 'платформа', 'версия', 'version', 'архитектура', 'arch'],
  ['лог', 'логи', 'log', 'logs', 'logging', 'журнал', 'отладка', 'debug'],
  ['уведомления', 'notification', 'push', 'windows', 'виндовс'],
  ['таблица', 'таблицы', 'table', 'grid', 'datagrid', 'data grid', 'список', 'list'],
  ['кнопка', 'кнопки', 'button', 'buttons', 'btn'],
  ['форма', 'формы', 'form', 'forms', 'input', 'поля', 'ввод'],
  ['иконка', 'иконки', 'icon', 'icons', 'lucide', 'значок', 'значки'],
  ['анимация', 'анимации', 'animation', 'animations', 'animate', 'переход', 'transition'],
  ['карта', 'карты', 'map', 'maps', 'leaflet', 'гео', 'geo'],
  ['календарь', 'calendar', 'дата', 'date', 'расписание', 'schedule'],
  ['меню', 'menu', 'навигация', 'navigation', 'navbar', 'tabs', 'вкладки'],
  ['загрузка', 'upload', 'скачивание', 'download', 'прогресс', 'progress'],
  ['биометрия', 'biometric', 'отпечаток', 'face', 'лицо', 'fingerprint'],
  ['вибрация', 'haptics', 'тактильный', 'vibration'],
  ['автозапуск', 'autostart', 'автозагрузка', 'startup'],
  ['один', 'экземпляр', 'single', 'instance', 'single-instance'],
];

/** Приводит текст к нижнему регистру, заменяет ё на е и убирает пунктуацию. */
export function normalizeSearchText(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9@+.#_-]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(text: string): string[] {
  return normalizeSearchText(text)
    .split(' ')
    .map((token) => token.replace(/^[.#_-]+|[.#_-]+$/g, ''))
    .filter((token) => token.length >= 2);
}

const CYRILLIC_RE = /[а-я]/i;
const LATIN_RE = /[a-z]/i;

export interface ExpandedQuery {
  /** Токены исходного запроса (нормализованные). */
  tokens: string[];
  /** Исходные токены + английские синонимы для локального поиска и скоринга. */
  expandedTokens: string[];
  /** Запрос для внешних реестров: английские термины, если запрос был на русском. */
  providerQuery: string;
  /** Найденные группы синонимов (для подсказки в интерфейсе). */
  matchedGroups: string[][];
}

/** Расширяет запрос синонимами. Чистая функция — используется и в тестах. */
export function expandQuery(query: string): ExpandedQuery {
  const tokens = tokenize(query);
  const matchedGroups: string[][] = [];
  const extra: string[] = [];
  const normalized = normalizeSearchText(query);

  for (const group of SYNONYM_GROUPS) {
    const matched = group.some((word) => {
      const normalizedWord = normalizeSearchText(word);
      if (!normalizedWord) return false;
      if (tokens.includes(normalizedWord)) return true;
      if (normalizedWord.length >= 5 && tokens.some((token) => token.length >= 4 && (token.startsWith(normalizedWord.slice(0, Math.max(4, normalizedWord.length - 2))) || normalizedWord.startsWith(token.slice(0, Math.max(4, token.length - 2)))))) return true;
      return normalizedWord.includes(' ') && normalized.includes(normalizedWord);
    });
    if (!matched) continue;
    matchedGroups.push(group);
    for (const word of group) {
      const normalizedWord = normalizeSearchText(word);
      if (LATIN_RE.test(normalizedWord)) extra.push(...normalizedWord.split(' '));
    }
  }

  const expandedTokens = [...new Set([...tokens, ...extra])];
  const originalLatin = tokens.filter((token) => LATIN_RE.test(token) && !CYRILLIC_RE.test(token));
  const latinTerms = [...new Set([...originalLatin, ...extra])];
  const hasCyrillic = tokens.some((token) => CYRILLIC_RE.test(token));
  let providerQuery: string;
  if (hasCyrillic) {
    // Для npm/crates.io русский запрос почти всегда пуст: используем найденные
    // английские термины. Если синонимов нет — оставляем исходный запрос.
    providerQuery = latinTerms.length ? latinTerms.join(' ') : query.trim();
  } else {
    providerQuery = query.trim();
  }
  return { tokens, expandedTokens, providerQuery, matchedGroups };
}

function fieldsOf(item: CatalogItem): { name: string; title: string; keywords: string; categories: string; description: string; technologies: string; extra: string } {
  return {
    name: normalizeSearchText(item.name),
    title: normalizeSearchText(item.title),
    keywords: normalizeSearchText(item.keywords.join(' ')),
    categories: normalizeSearchText(item.categories.join(' ')),
    description: normalizeSearchText(item.description),
    technologies: normalizeSearchText(item.technologies.join(' ')),
    extra: normalizeSearchText([item.publisher ?? '', item.integration?.category ?? '', item.integration?.setup ?? ''].join(' ')),
  };
}

/** Скоринг релевантности элемента запросу. 0 — совпадений нет. */
export function scoreItem(item: CatalogItem, tokens: string[]): number {
  if (!tokens.length) return 1;
  const fields = fieldsOf(item);
  let score = 0;
  let matched = 0;
  for (const token of tokens) {
    if (!token) continue;
    let tokenScore = 0;
    if (fields.name === token) tokenScore += 40;
    else if (fields.name.includes(token)) tokenScore += 14;
    if (fields.title === token) tokenScore += 20;
    else if (fields.title.includes(token)) tokenScore += 10;
    if (fields.keywords.split(' ').includes(token)) tokenScore += 8;
    else if (fields.keywords.includes(token)) tokenScore += 5;
    if (fields.categories.includes(token)) tokenScore += 4;
    if (fields.description.includes(token)) tokenScore += 2;
    if (fields.extra.includes(token)) tokenScore += 2;
    if (fields.technologies.includes(token)) tokenScore += 1;
    if (!tokenScore && token.length >= 4) {
      // Учитываем простые словоформы: сравниваем основы без последних 1–2 букв.
      const stem = token.slice(0, Math.max(4, token.length - 2));
      if (fields.name.includes(stem)) tokenScore += 3;
      else if (fields.keywords.includes(stem) || fields.description.includes(stem)) tokenScore += 1;
    }
    if (tokenScore > 0) matched += 1;
    score += tokenScore;
  }
  if (!matched) return 0;
  if (matched === tokens.length) score += 6;
  if (item.source === 'tauri') score += 1;
  if (typeof item.downloads === 'number') score += Math.min(4, Math.log10(Math.max(1, item.downloads)) / 2);
  if (typeof item.stars === 'number') score += Math.min(4, Math.log10(Math.max(1, item.stars)) / 2);
  return score;
}

const TRUSTED_SOURCES: CatalogSource[] = ['npm', 'crates', 'tauri'];

export function defaultFilters(section: CatalogFilterState['section'] = 'packages'): CatalogFilterState {
  return {
    section,
    category: 'all',
    technology: 'all',
    license: 'all',
    compatibility: 'all',
    source: 'all',
    sort: 'relevance',
  };
}

function licenseFilterMatches(license: string | undefined, filter: CatalogFilterState['license']): boolean {
  if (filter === 'all') return true;
  const normalized = normalizeSearchText(license ?? '');
  if (filter === 'unknown') return !normalized;
  if (filter === 'permissive') return /(^| )(mit|apache|bsd|isc|unlicense|zlib|0bsd|cc0)( |$)/.test(normalized) && !/(gpl|lgpl|agpl|mpl)/.test(normalized);
  if (filter === 'copyleft') return /(gpl|lgpl|agpl|mpl)/.test(normalized);
  return true;
}

/** Быстрая оценка совместимости без обращения к сети: очевидные проблемы. */
export function quickCompatibility(item: CatalogItem): 'ok' | 'issues' | 'unknown' {
  if (item.raw?.yanked || item.deprecated) return 'issues';
  const peer = item.raw?.peerDependencies;
  if (peer) {
    for (const key of ['react', 'react-dom']) {
      const range = peer[key];
      if (range && !rangeAllows(range, '19.0.0')) return 'issues';
    }
  }
  if (item.source === 'github') return 'unknown';
  return 'ok';
}

/** Понимает распространённые диапазоны semver для проверки peerDependencies. */
export function rangeAllows(range: string, version: string): boolean {
  const target = parseVersion(version);
  if (!target) return true;
  const alternatives = range.split('||').map((part) => part.trim()).filter(Boolean);
  if (!alternatives.length) return true;
  return alternatives.some((alternative) => alternative.split(/\s+/).every((part) => comparatorAllows(part.trim(), target)));
}

export function parseVersion(value: string): [number, number, number] | null {
  const match = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(String(value).trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
}

function compareVersions(a: [number, number, number], b: [number, number, number]): number {
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] > b[index] ? 1 : -1;
  }
  return 0;
}

function comparatorAllows(part: string, target: [number, number, number]): boolean {
  if (!part || part === '*' || part === 'x' || part === 'latest') return true;
  if (/^\d/.test(part)) {
    const lower = parseVersion(part);
    if (!lower) return true;
    const segments = part.split('.');
    // Неполная версия вроде «19» или «19.0» разрешает патчи в пределах major.
    if (segments.length === 1) return target[0] === lower[0];
    if (segments.length === 2) return target[0] === lower[0] && target[1] === lower[1];
    return compareVersions(target, lower) === 0;
  }
  if (part.startsWith('^')) {
    const lower = parseVersion(part.slice(1));
    if (!lower) return true;
    if (compareVersions(target, lower) < 0) return false;
    if (lower[0] > 0) return target[0] === lower[0];
    if (lower[1] > 0) return target[0] === 0 && target[1] === lower[1];
    return target[0] === 0 && target[1] === 0 && target[2] === lower[2];
  }
  if (part.startsWith('~')) {
    const lower = parseVersion(part.slice(1));
    if (!lower) return true;
    if (compareVersions(target, lower) < 0) return false;
    return target[0] === lower[0] && target[1] === lower[1];
  }
  const operatorMatch = /^(>=|<=|>|<|=)\s*(.+)$/.exec(part);
  if (operatorMatch) {
    const lower = parseVersion(operatorMatch[2]);
    if (!lower) return true;
    const cmp = compareVersions(target, lower);
    switch (operatorMatch[1]) {
      case '>=': return cmp >= 0;
      case '<=': return cmp <= 0;
      case '>': return cmp > 0;
      case '<': return cmp < 0;
      default: return cmp === 0;
    }
  }
  return true;
}

export function applyFilters(items: CatalogItem[], filters: CatalogFilterState): CatalogItem[] {
  return items.filter((item) => {
    if (filters.section === 'components' && item.kind !== 'adapter') return false;
    if (filters.section === 'integrations' && !(item.source === 'tauri' && item.integration)) return false;
    if (filters.section === 'packages' && item.kind === 'adapter') return false;
    if (filters.category !== 'all') {
      const haystack = normalizeSearchText([item.integration?.category ?? '', ...item.categories, ...item.keywords].join(' '));
      if (!haystack.includes(normalizeSearchText(filters.category))) return false;
    }
    if (filters.technology !== 'all' && !item.technologies.includes(filters.technology)) return false;
    if (filters.source !== 'all' && item.source !== filters.source) return false;
    if (!licenseFilterMatches(item.license, filters.license)) return false;
    if (filters.compatibility !== 'all') {
      const quick = quickCompatibility(item);
      if (filters.compatibility === 'compatible' && quick === 'issues') return false;
      if (filters.compatibility === 'issues' && quick !== 'issues') return false;
    }
    return true;
  });
}

export function sortItems<T extends CatalogItem>(items: { item: T; score: number }[], sort: CatalogSort): T[] {
  const sorted = [...items];
  switch (sort) {
    case 'downloads':
      sorted.sort((a, b) => (b.item.downloads ?? 0) - (a.item.downloads ?? 0) || b.score - a.score);
      break;
    case 'stars':
      sorted.sort((a, b) => (b.item.stars ?? 0) - (a.item.stars ?? 0) || b.score - a.score);
      break;
    case 'name':
      sorted.sort((a, b) => a.item.title.localeCompare(b.item.title, 'ru'));
      break;
    case 'updated':
      sorted.sort((a, b) => (Date.parse(b.item.updatedAt ?? '') || 0) - (Date.parse(a.item.updatedAt ?? '') || 0) || b.score - a.score);
      break;
    case 'relevance':
    default:
      sorted.sort((a, b) => b.score - a.score || (b.item.downloads ?? 0) - (a.item.downloads ?? 0) || a.item.title.localeCompare(b.item.title, 'ru'));
      break;
  }
  return sorted.map((entry) => entry.item);
}

export interface CatalogSearchOptions {
  query: string;
  filters?: Partial<CatalogFilterState>;
  page?: number;
  limit?: number;
  signal?: AbortSignal;
  offline?: boolean;
  /** Локальные элементы (адаптеры компонентов), участвующие в поиске. */
  extraItems?: CatalogItem[];
}

export class SearchEngine {
  constructor(
    private readonly cache: CatalogCache = catalogCache,
    private readonly providers: CatalogProvider[] = [],
  ) {}

  private cacheKey(query: string, filters: CatalogFilterState, page: number, limit: number): string {
    const filterKey = [filters.category, filters.technology, filters.license, filters.compatibility, filters.source, filters.sort].join('|');
    return `merged:${filters.section}:${page}:${limit}:${normalizeSearchText(query)}:${filterKey}`;
  }

  /**
   * Ищет по всем подходящим провайдерам параллельно. Ошибка одного источника
   * не ломает выдачу: она попадает в `errors`, остальные результаты остаются.
   */
  async search(options: CatalogSearchOptions): Promise<CatalogSearchResponse> {
    const filters: CatalogFilterState = { ...defaultFilters(options.filters?.section ?? 'packages'), ...(options.filters ?? {}) };
    const page = Math.max(1, Math.floor(options.page ?? 1));
    const limit = Math.min(60, Math.max(1, Math.floor(options.limit ?? 20)));
    const query = options.query.trim();
    const expanded = expandQuery(query);
    const key = this.cacheKey(query, filters, page, limit);
    const errors: { provider: CatalogSource; message: string }[] = [];
    const warnings: string[] = [];

    if (options.offline) {
      const cached = this.cache.get<CatalogSearchResponse>(key, { allowStale: true });
      if (cached) {
        return {
          ...cached.value,
          fromCache: true,
          warnings: [...cached.value.warnings, 'Офлайн-режим: показаны сохранённые результаты поиска.'],
        };
      }
      return { items: [], errors: [], warnings: ['Офлайн-режим: сохранённых результатов по этому запросу нет.'], hasMore: false, fromCache: true, page };
    }

    const extra = (options.extraItems ?? []).filter((item) => {
      if (filters.section === 'components') return item.kind === 'adapter';
      if (filters.section === 'integrations') return false;
      return item.kind !== 'adapter';
    });

    const activeProviders = filters.section === 'components'
      ? []
      : this.providers.filter((provider) => provider.sections.includes(filters.section));

    const providerQuery = expanded.providerQuery || query;
    const providerLimit = limit;
    const settled = await Promise.allSettled(
      activeProviders.map(async (provider) => {
        if (!query && !provider.supportsBrowse) {
          return { provider: provider.id, result: { items: [], hasMore: false } };
        }
        const result = await provider.search({
          query,
          providerQuery,
          page,
          limit: providerLimit,
          signal: options.signal,
          offline: false,
        });
        return { provider: provider.id, result };
      }),
    );

    if (options.signal?.aborted) {
      const abort = new Error('Запрос отменён');
      abort.name = 'AbortError';
      throw abort;
    }

    const merged: { item: CatalogItem; score: number; fromProvider: boolean }[] = [];
    const seen = new Set<string>();
    const addItem = (item: CatalogItem, fromProvider: boolean) => {
      if (seen.has(item.id)) return;
      const score = scoreItem(item, expanded.expandedTokens);
      if (query && score === 0) {
        if (!fromProvider) return;
        // Провайдер уже счёл элемент релевантным — оставляем с минимальным весом.
        seen.add(item.id);
        merged.push({ item, score: 0.5, fromProvider });
        return;
      }
      seen.add(item.id);
      merged.push({ item, score, fromProvider });
    };

    for (const item of extra) addItem(item, false);

    let hasMore = false;
    let providerFromCache = false;
    settled.forEach((entry, index) => {
      const provider = activeProviders[index];
      if (entry.status === 'rejected') {
        const reason = entry.reason;
        if (isAbortError(reason) || options.signal?.aborted) return;
        errors.push({ provider: provider.id, message: errorMessage(reason) });
        return;
      }
      const { result } = entry.value;
      if (result.warning) warnings.push(`${provider.label}: ${result.warning}`);
      if (result.fromCache) providerFromCache = true;
      if (result.hasMore) hasMore = true;
      for (const item of result.items) addItem(item, true);
    });

    // Если все сетевые источники упали и ничего не найдено — пробуем кэш.
    if (!merged.length && errors.length && activeProviders.length) {
      const cached = this.cache.get<CatalogSearchResponse>(key, { allowStale: true });
      if (cached) {
        return {
          ...cached.value,
          fromCache: true,
          errors,
          warnings: [...cached.value.warnings, 'Источники недоступны: показаны сохранённые результаты.'],
        };
      }
    }

    let filtered = applyFilters(merged.map((entry) => entry.item), filters);
    // Сохраняем исходный скоринг при фильтрации.
    const scoreById = new Map(merged.map((entry) => [entry.item.id, entry.score]));
    filtered = sortItems(filtered.map((item) => ({ item, score: scoreById.get(item.id) ?? 0 })), filters.sort);
    const start = (page - 1) * limit;
    const pageItems = filtered.slice(0, limit);

    const response: CatalogSearchResponse = {
      items: pageItems,
      errors,
      warnings: [...new Set(warnings)],
      hasMore: hasMore || filtered.length > limit,
      fromCache: providerFromCache,
      page,
    };
    // Кэшируем только успешные ответы, чтобы офлайн-режим не закреплял ошибки.
    // Кэшируем успешные ответы и частичные выдачи с результатами, но без ошибок,
    // чтобы офлайн-режим не показывал устаревшие сообщения о сетевых сбоях.
    if (activeProviders.length && (errors.length === 0 || merged.length > 0)) {
      this.cache.set(key, { ...response, errors: [] });
    }
    return response;
  }
}
