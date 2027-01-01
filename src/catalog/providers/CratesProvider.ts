/**
 * Провайдер crates.io. Поиск идёт через `/api/v1/crates?q=`, сведения о
 * пакете — через `/api/v1/crates/<name>`, зависимости — через
 * `/api/v1/crates/<name>/<version>/dependencies`.
 */
import type {
  CatalogDependencyRef,
  CatalogItem,
  CatalogItemDetails,
  CatalogProvider,
  CatalogTechnology,
  CatalogVersion,
  ProviderSearchOptions,
  ProviderSearchResult,
} from '../types';
import { catalogCache, CatalogCache } from '../cache/cache';
import { CatalogHttpError, fetchJson } from './http';

const CRATES_API = 'https://crates.io/api/v1';

interface CrateSearchItem {
  id?: string;
  name?: string;
  description?: string | null;
  max_version?: string;
  newest_version?: string;
  default_version?: string;
  downloads?: number;
  recent_downloads?: number;
  updated_at?: string;
  created_at?: string;
  keywords?: string[] | null;
  categories?: string[] | null;
  repository?: string | null;
  homepage?: string | null;
  documentation?: string | null;
  yanked?: boolean;
}

interface CrateSearchResponse {
  crates?: CrateSearchItem[];
  meta?: { total?: number };
}

interface CrateVersionItem {
  num?: string;
  created_at?: string;
  yanked?: boolean;
  license?: string;
  rust_version?: string;
  features?: Record<string, string[]>;
  crate_size?: number;
}

interface CrateDependencyItem {
  crate_id?: string;
  req?: string;
  kind?: string;
  optional?: boolean;
  default_features?: boolean;
}

interface CrateResponse {
  crate?: CrateSearchItem & { license?: string; versions?: number[] };
  versions?: CrateVersionItem[];
}

interface DependencyResponse {
  dependencies?: CrateDependencyItem[];
}

function mapCrate(crate: CrateSearchItem, license?: string): CatalogItem | null {
  const name = crate.name ?? crate.id;
  if (!name) return null;
  const keywords = Array.isArray(crate.keywords) ? crate.keywords.filter((item): item is string => typeof item === 'string') : [];
  const categories = Array.isArray(crate.categories)
    ? crate.categories.filter((item): item is string => typeof item === 'string').map((item) => item.split('::').pop() ?? item)
    : [];
  const repository = crate.repository ?? undefined;
  const technologies: CatalogTechnology[] = ['rust'];
  if (name.startsWith('tauri-') || keywords.some((word) => word.includes('tauri')) || (crate.description ?? '').toLowerCase().includes('tauri')) technologies.push('tauri');
  return {
    id: `crates:${name}`,
    name,
    title: name,
    description: crate.description?.trim() || 'Описание не указано в реестре crates.io.',
    kind: 'crate',
    source: 'crates',
    version: crate.max_version ?? crate.newest_version ?? crate.default_version ?? '—',
    license,
    homepage: crate.homepage ?? undefined,
    repository,
    documentation: crate.documentation ?? `https://docs.rs/${name}`,
    keywords,
    categories,
    technologies,
    downloads: crate.downloads,
    recentDownloads: crate.recent_downloads,
    updatedAt: crate.updated_at,
    raw: {
      createdAt: crate.created_at,
      yanked: Boolean(crate.yanked),
      repositoryUrl: repository ?? undefined,
    },
  };
}

export class CratesProvider implements CatalogProvider {
  readonly id = 'crates' as const;
  readonly label = 'crates.io';
  readonly description = 'Rust-крейты из официального реестра crates.io';
  readonly sections = ['packages'] as CatalogProvider['sections'];
  readonly supportsBrowse = false;

  constructor(private readonly cache: CatalogCache = catalogCache) {}

  async search(options: ProviderSearchOptions): Promise<ProviderSearchResult> {
    const query = (options.providerQuery ?? options.query).trim();
    if (!query) return { items: [], total: 0, hasMore: false };
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.min(50, Math.max(1, options.limit ?? 20));
    const cacheKey = CatalogCache.searchKey('crates', query, page, limit);
    if (options.offline) {
      const cached = this.cache.get<ProviderSearchResult>(cacheKey, { allowStale: true });
      if (cached) return { ...cached.value, fromCache: true, warning: 'Офлайн-режим: показаны сохранённые результаты.' };
      return { items: [], hasMore: false, fromCache: true, warning: 'Нет сохранённых результатов crates.io по этому запросу.' };
    }
    const url = `${CRATES_API}/crates?q=${encodeURIComponent(query)}&per_page=${limit}&page=${page}`;
    try {
      const response = await fetchJson<CrateSearchResponse>(url, { signal: options.signal });
      const items = (response.crates ?? []).map((crate) => mapCrate(crate)).filter((item): item is CatalogItem => Boolean(item));
      const total = response.meta?.total ?? 0;
      const result: ProviderSearchResult = {
        items,
        total,
        hasMore: page * limit < Math.min(total, 500),
      };
      this.cache.set(cacheKey, result);
      return result;
    } catch (error) {
      if (error instanceof CatalogHttpError && !options.signal?.aborted) {
        const cached = this.cache.get<ProviderSearchResult>(cacheKey, { allowStale: true });
        if (cached) return { ...cached.value, fromCache: true, warning: `crates.io недоступен (${error.message}). Показаны сохранённые результаты.` };
      }
      throw error;
    }
  }

  async details(item: CatalogItem, options: { signal?: AbortSignal; offline?: boolean } = {}): Promise<CatalogItemDetails> {
    const cacheKey = CatalogCache.detailsKey('crates', item.name);
    if (options.offline) {
      const cached = this.cache.get<CatalogItemDetails>(cacheKey, { allowStale: true });
      if (cached) return { ...cached.value, fromCache: true };
      throw new CatalogHttpError('Нет сохранённых сведений о крейте в офлайн-режиме.');
    }
    const url = `${CRATES_API}/crates/${encodeURIComponent(item.name)}`;
    try {
      const response = await fetchJson<CrateResponse>(url, { signal: options.signal });
      const crate = response.crate ?? {};
      const versionDocs = response.versions ?? [];
      const latestDoc = versionDocs.find((entry) => entry.num === crate.max_version) ?? versionDocs[0] ?? {};
      const license = latestDoc.license ?? crate.license ?? item.license;
      const base = mapCrate({ ...crate, ...item.raw }, license) ?? item;
      const versions: CatalogVersion[] = versionDocs.slice(0, 40).map((entry) => ({
        version: entry.num ?? '—',
        publishedAt: entry.created_at,
        yanked: Boolean(entry.yanked),
      }));
      const dependencies: CatalogDependencyRef[] = [];
      const notes: string[] = [];
      try {
        const depResponse = await fetchJson<DependencyResponse>(
          `${CRATES_API}/crates/${encodeURIComponent(item.name)}/${encodeURIComponent(base.version)}/dependencies`,
          { signal: options.signal, timeoutMs: 10000 },
        );
        for (const dep of depResponse.dependencies ?? []) {
          if (!dep.crate_id) continue;
          dependencies.push({
            name: dep.crate_id,
            version: dep.req ?? '*',
            ecosystem: 'cargo',
            optional: Boolean(dep.optional),
            kind: dep.kind === 'dev' ? 'dev' : dep.kind === 'build' ? 'build' : 'normal',
          });
        }
      } catch (error) {
        if (options.signal?.aborted) throw error;
        notes.push('Список зависимостей crates.io временно недоступен.');
      }
      const result: CatalogItemDetails = {
        ...item,
        ...base,
        license,
        versions,
        dependencies,
        providerNotes: notes.length ? notes : undefined,
        raw: {
          ...item.raw,
          rustVersion: latestDoc.rust_version,
          yanked: Boolean(latestDoc.yanked),
          dependencies: Object.fromEntries(dependencies.filter((dep) => dep.kind !== 'dev').map((dep) => [dep.name, dep.version])),
        },
      };
      this.cache.set(cacheKey, result);
      return result;
    } catch (error) {
      if (error instanceof CatalogHttpError && !options.signal?.aborted) {
        const cached = this.cache.get<CatalogItemDetails>(cacheKey, { allowStale: true });
        if (cached) return { ...cached.value, fromCache: true, providerNotes: [...(cached.value.providerNotes ?? []), `Показаны кэшированные данные: ${error.message}`] };
      }
      throw error;
    }
  }
}
