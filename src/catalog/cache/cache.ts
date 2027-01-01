/**
 * Локальный кэш метаданных и результатов поиска каталога.
 *
 * Использует localStorage, когда он доступен (браузер и Tauri-оболочка), и
 * падает обратно на память в тестах/приватном режиме. Для офлайн-доступа
 * хранит устаревшие записи: `get(key, { allowStale: true })` возвращает их с
 * пометкой stale, а сетевые ошибки не стирают последние удачные данные.
 */
import { errorMessage, type CatalogHistoryEntry, type CatalogItem } from '../types';

export interface CacheStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CacheEntry<T> {
  value: T;
  storedAt: number;
}

export interface CacheReadResult<T> {
  value: T;
  storedAt: number;
  stale: boolean;
}

const DEFAULT_TTL = 6 * 60 * 60 * 1000;
const MAX_ENTRIES = 140;

function detectStorage(): CacheStorageLike | null {
  try {
    if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
  } catch {
    // Доступ к localStorage может быть запрещён.
  }
  return null;
}

export class CatalogCache {
  private memory = new Map<string, CacheEntry<unknown>>();

  constructor(
    private readonly prefix = 'tauri-studio.catalog.v1',
    private readonly storage: CacheStorageLike | null = detectStorage(),
    private readonly ttlMs = DEFAULT_TTL,
    private readonly maxEntries = MAX_ENTRIES,
  ) {}

  private fullKey(key: string): string {
    return `${this.prefix}:${key}`;
  }

  private readRaw(key: string): CacheEntry<unknown> | null {
    const full = this.fullKey(key);
    if (this.memory.has(full)) return this.memory.get(full)!;
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(full);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CacheEntry<unknown>;
      if (!parsed || typeof parsed.storedAt !== 'number' || !('value' in parsed)) return null;
      this.memory.set(full, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  get<T>(key: string, options: { allowStale?: boolean } = {}): CacheReadResult<T> | null {
    const entry = this.readRaw(key);
    if (!entry) return null;
    const stale = Date.now() - entry.storedAt > this.ttlMs;
    if (stale && !options.allowStale) return null;
    return { value: entry.value as T, storedAt: entry.storedAt, stale };
  }

  set<T>(key: string, value: T, storedAt = Date.now()): void {
    const full = this.fullKey(key);
    const entry: CacheEntry<T> = { value, storedAt };
    this.memory.set(full, entry);
    if (!this.storage) return;
    try {
      this.storage.setItem(full, JSON.stringify(entry));
      this.prune();
    } catch {
      // Квота localStorage может быть исчерпана: кэш остаётся в памяти.
    }
  }

  remove(key: string): void {
    const full = this.fullKey(key);
    this.memory.delete(full);
    try {
      this.storage?.removeItem(full);
    } catch {
      // ignore
    }
  }

  clear(): void {
    this.memory.clear();
    if (!this.storage) return;
    try {
      const keys: string[] = [];
      for (let index = 0; index < this.storage.getItem.length; index += 1) void index;
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (key?.startsWith(`${this.prefix}:`)) keys.push(key);
      }
      for (const key of keys) this.storage.removeItem(key);
    } catch {
      // ignore
    }
  }

  /** Удаляет самые старые записи, чтобы не переполнять хранилище. */
  private prune(): void {
    if (!this.storage) return;
    try {
      const entries: { key: string; storedAt: number }[] = [];
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key?.startsWith(`${this.prefix}:`)) continue;
        const raw = this.storage.getItem(key);
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw) as CacheEntry<unknown>;
          entries.push({ key, storedAt: parsed.storedAt ?? 0 });
        } catch {
          entries.push({ key, storedAt: 0 });
        }
      }
      entries.sort((a, b) => a.storedAt - b.storedAt);
      const excess = entries.length - this.maxEntries;
      for (let index = 0; index < excess; index += 1) this.storage.removeItem(entries[index].key);
    } catch {
      // ignore
    }
  }

  /** Публичный список ключей — полезен для диагностики и тестов. */
  keys(): string[] {
    return [...this.memory.keys()];
  }

  get size(): number {
    return this.memory.size;
  }

  static searchKey(provider: string, query: string, page: number, limit: number): string {
    return `search:${provider}:${page}:${limit}:${query.trim().toLowerCase()}`;
  }

  static detailsKey(provider: string, name: string): string {
    return `details:${provider}:${name.toLowerCase()}`;
  }

  static versionsKey(provider: string, name: string): string {
    return `versions:${provider}:${name.toLowerCase()}`;
  }
}

/** Общий экземпляр кэша каталога. */
export const catalogCache = new CatalogCache();

/* ----------------------- Кэш каталога для интерфейса ----------------------- */

export interface CatalogUiState {
  favorites: string[];
  history: import('../types').CatalogHistoryEntry[];
  customAdapters: unknown[];
}

const UI_STATE_KEY = 'tauri-studio.catalog.ui.v1';

const emptyUiState = (): CatalogUiState => ({ favorites: [], history: [], customAdapters: [] });

export function loadCatalogUiState(): CatalogUiState {
  try {
    if (typeof localStorage === 'undefined') return emptyUiState();
    const raw = localStorage.getItem(UI_STATE_KEY);
    if (!raw) return emptyUiState();
    const parsed = JSON.parse(raw) as Partial<CatalogUiState>;
    return {
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites.filter((item): item is string => typeof item === 'string') : [],
      history: Array.isArray(parsed.history)
        ? parsed.history.filter((entry): entry is CatalogHistoryEntry => Boolean(entry) && typeof entry === 'object' && typeof (entry as CatalogHistoryEntry).at === 'string').slice(0, 120)
        : [],
      customAdapters: Array.isArray(parsed.customAdapters) ? parsed.customAdapters : [],
    };
  } catch {
    return emptyUiState();
  }
}

export function saveCatalogUiState(state: CatalogUiState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(UI_STATE_KEY, JSON.stringify({ ...state, history: state.history.slice(0, 120) }));
  } catch {
    // История и избранное — удобство; каталог работает и без них.
  }
}

/** Кэшированные элементы каталога для офлайн-доступа по id. */
export function cacheCatalogItems(items: CatalogItem[]): void {
  const map = (catalogCache.get<Record<string, CatalogItem>>('items', { allowStale: true })?.value ?? {});
  let changed = false;
  for (const item of items) {
    map[item.id] = { ...item, fromCache: false };
    changed = true;
  }
  if (!changed) return;
  const entries = Object.entries(map).slice(-400);
  catalogCache.set('items', Object.fromEntries(entries));
}

export function cachedCatalogItem(id: string): CatalogItem | null {
  const map = catalogCache.get<Record<string, CatalogItem>>('items', { allowStale: true });
  const item = map?.value?.[id];
  return item ? { ...item, fromCache: true } : null;
}

export function describeCacheError(error: unknown): string {
  return errorMessage(error);
}
