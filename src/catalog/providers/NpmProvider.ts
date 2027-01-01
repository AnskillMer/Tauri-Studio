/**
 * Провайдер npm Registry. Использует только публичные эндпоинты реестра:
 * поиск `/-/v1/search` и документ пакета `/<name>`.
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

const NPM_REGISTRY = 'https://registry.npmjs.org';
const LICENSE_KEYWORDS = ['mit', 'apache', 'gpl', 'bsd', 'isc', 'mpl', 'unlicense', 'lgpl'];

interface NpmSearchObject {
  package?: {
    name?: string;
    version?: string;
    description?: string;
    keywords?: string[];
    date?: string;
    links?: { homepage?: string; repository?: string; npm?: string; bugs?: string };
    publisher?: { username?: string };
    maintainers?: { username?: string }[];
    license?: string | { type?: string };
    scope?: string;
  };
  score?: { final?: number; detail?: { popularity?: number; quality?: number; maintenance?: number } };
  downloads?: { weekly?: number; monthly?: number };
  searchScore?: number;
}

interface NpmSearchResponse {
  objects?: NpmSearchObject[];
  total?: number;
}

interface NpmVersionDoc {
  version?: string;
  license?: string | { type?: string };
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  engines?: Record<string, string>;
  deprecated?: string | boolean;
  scripts?: Record<string, string>;
  repository?: string | { url?: string; type?: string };
  homepage?: string;
  description?: string;
  keywords?: string[];
  maintainers?: { name?: string; email?: string }[];
  _npmUser?: { name?: string };
}

interface NpmPackument {
  name?: string;
  description?: string;
  'dist-tags'?: { latest?: string };
  versions?: Record<string, NpmVersionDoc>;
  time?: Record<string, string>;
  license?: string | { type?: string };
  homepage?: string;
  repository?: string | { url?: string };
  keywords?: string[];
  readme?: string;
  maintainers?: { name?: string }[];
  author?: string | { name?: string };
}

function licenseOf(value: NpmVersionDoc['license'] | NpmPackument['license']): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  return value.type;
}

function normalizeRepoUrl(value: unknown): string | undefined {
  if (!value) return undefined;
  let raw = typeof value === 'string' ? value : typeof value === 'object' && value && 'url' in value ? String((value as { url?: string }).url ?? '') : '';
  if (!raw) return undefined;
  raw = raw.replace(/^git\+/, '').replace(/\.git$/, '');
  if (raw.startsWith('github:')) raw = `https://github.com/${raw.slice('github:'.length)}`;
  if (raw.startsWith('gitlab:')) raw = `https://gitlab.com/${raw.slice('gitlab:'.length)}`;
  if (raw.startsWith('bitbucket:')) raw = `https://bitbucket.org/${raw.slice('bitbucket:'.length)}`;
  if (/^[\w.-]+\/[\w.-]+$/.test(raw)) raw = `https://github.com/${raw}`;
  if (raw.startsWith('git@github.com:')) raw = `https://github.com/${raw.slice('git@github.com:'.length)}`;
  return /^https?:\/\//.test(raw) ? raw : undefined;
}

function technologiesOf(name: string, keywords: string[], peer?: Record<string, string>): CatalogTechnology[] {
  const tech = new Set<CatalogTechnology>(['npm', 'javascript']);
  const lowerName = name.toLowerCase();
  const keywordText = keywords.join(' ').toLowerCase();
  if (peer?.react || lowerName.includes('react') || /\breact\b/.test(keywordText)) tech.add('react');
  if (peer?.typescript || /\btypescript\b|\bts\b/.test(keywordText) || lowerName.startsWith('@types/') || lowerName.includes('types')) tech.add('typescript');
  if (lowerName.startsWith('@tauri-apps/') || keywordText.includes('tauri')) tech.add('tauri');
  return [...tech];
}

function mapSearchObject(object: NpmSearchObject): CatalogItem | null {
  const pkg = object.package;
  const name = pkg?.name;
  if (!name || !pkg) return null;
  const keywords = Array.isArray(pkg.keywords) ? pkg.keywords.filter((item): item is string => typeof item === 'string').slice(0, 24) : [];
  const license = licenseOf(pkg.license);
  const downloads = object.downloads?.weekly ?? object.downloads?.monthly;
  return {
    id: `npm:${name}`,
    name,
    title: name,
    description: pkg.description?.trim() || 'Описание не указано в реестре npm.',
    kind: 'npm',
    source: 'npm',
    version: pkg.version ?? '—',
    license,
    homepage: pkg.links?.homepage || undefined,
    repository: normalizeRepoUrl(pkg.links?.repository),
    documentation: pkg.links?.homepage || pkg.links?.npm || `https://www.npmjs.com/package/${name}`,
    keywords,
    categories: keywords.filter((word) => !LICENSE_KEYWORDS.includes(word.toLowerCase())).slice(0, 8),
    technologies: technologiesOf(name, keywords),
    downloads,
    score: object.score?.final ?? object.searchScore,
    updatedAt: pkg.date,
    publisher: pkg.publisher?.username ?? pkg.maintainers?.[0]?.username,
    raw: { repositoryUrl: normalizeRepoUrl(pkg.links?.repository) },
  };
}

export class NpmProvider implements CatalogProvider {
  readonly id = 'npm' as const;
  readonly label = 'npm Registry';
  readonly description = 'Пакеты npm и React-библиотеки из официального реестра registry.npmjs.org';
  readonly sections = ['packages'] as CatalogProvider['sections'];
  readonly supportsBrowse = false;

  constructor(private readonly cache: CatalogCache = catalogCache) {}

  async search(options: ProviderSearchOptions): Promise<ProviderSearchResult> {
    const query = (options.providerQuery ?? options.query).trim();
    if (!query) return { items: [], total: 0, hasMore: false };
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.min(50, Math.max(1, options.limit ?? 20));
    const cacheKey = CatalogCache.searchKey('npm', query, page, limit);
    if (options.offline) {
      const cached = this.cache.get<ProviderSearchResult>(cacheKey, { allowStale: true });
      if (cached) return { ...cached.value, fromCache: true, warning: 'Офлайн-режим: показаны сохранённые результаты.' };
      return { items: [], hasMore: false, fromCache: true, warning: 'Нет сохранённых результатов npm по этому запросу.' };
    }
    const url = `${NPM_REGISTRY}/-/v1/search?text=${encodeURIComponent(query)}&size=${limit}&from=${(page - 1) * limit}`;
    try {
      const response = await fetchJson<NpmSearchResponse>(url, { signal: options.signal });
      const items = (response.objects ?? []).map(mapSearchObject).filter((item): item is CatalogItem => Boolean(item));
      const total = response.total ?? 0;
      const result: ProviderSearchResult = {
        items,
        total,
        hasMore: page * limit < Math.min(total, 250),
      };
      this.cache.set(cacheKey, result);
      return result;
    } catch (error) {
      if (error instanceof CatalogHttpError && !options.signal?.aborted) {
        const cached = this.cache.get<ProviderSearchResult>(cacheKey, { allowStale: true });
        if (cached) {
          return { ...cached.value, fromCache: true, warning: `npm Registry недоступен (${error.message}). Показаны сохранённые результаты.` };
        }
      }
      throw error;
    }
  }

  async details(item: CatalogItem, options: { signal?: AbortSignal; offline?: boolean } = {}): Promise<CatalogItemDetails> {
    const cacheKey = CatalogCache.detailsKey('npm', item.name);
    if (options.offline) {
      const cached = this.cache.get<CatalogItemDetails>(cacheKey, { allowStale: true });
      if (cached) return { ...cached.value, fromCache: true };
      throw new CatalogHttpError('Нет сохранённых сведений о пакете в офлайн-режиме.');
    }
    const url = `${NPM_REGISTRY}/${encodeURIComponent(item.name).replace(/^%40/, '@')}`;
    try {
      const doc = await fetchJson<NpmPackument>(url, { signal: options.signal });
      const latest = doc['dist-tags']?.latest ?? item.version;
      const latestDoc = doc.versions?.[latest] ?? {};
      const allVersions = Object.keys(doc.versions ?? {});
      const times = doc.time ?? {};
      const versions: CatalogVersion[] = allVersions
        .slice(-40)
        .reverse()
        .map((version) => ({
          version,
          publishedAt: times[version],
          yanked: Boolean(doc.versions?.[version]?.deprecated),
        }));
      const dependencies: CatalogDependencyRef[] = Object.entries(latestDoc.dependencies ?? {}).map(([name, version]) => ({
        name,
        version,
        ecosystem: 'npm' as const,
        kind: 'normal' as const,
      }));
      for (const [name, version] of Object.entries(latestDoc.peerDependencies ?? {})) {
        dependencies.push({ name, version, ecosystem: 'npm', kind: 'peer' });
      }
      for (const [name, version] of Object.entries(latestDoc.optionalDependencies ?? {})) {
        dependencies.push({ name, version, ecosystem: 'npm', optional: true, kind: 'normal' });
      }
      const scripts = latestDoc.scripts ?? {};
      const hasInstallScript = Boolean(scripts.preinstall || scripts.install || scripts.postinstall);
      const keywords = Array.isArray(doc.keywords) ? doc.keywords.filter((word): word is string => typeof word === 'string') : item.keywords;
      const repo = normalizeRepoUrl(latestDoc.repository ?? doc.repository) ?? item.repository;
      const license = licenseOf(latestDoc.license ?? doc.license) ?? item.license;
      const description = latestDoc.description ?? doc.description ?? item.description;
      const technologies = technologiesOf(item.name, keywords, latestDoc.peerDependencies);
      const result: CatalogItemDetails = {
        ...item,
        title: item.name,
        description,
        version: latest,
        license,
        homepage: latestDoc.homepage ?? doc.homepage ?? item.homepage,
        repository: repo,
        documentation: latestDoc.homepage ?? doc.homepage ?? `https://www.npmjs.com/package/${item.name}`,
        keywords,
        categories: keywords.slice(0, 10),
        technologies,
        updatedAt: times[latest] ?? times.modified ?? item.updatedAt,
        publisher: latestDoc._npmUser?.name ?? doc.maintainers?.[0]?.name ?? item.publisher,
        deprecated: Boolean(latestDoc.deprecated),
        versions,
        dependencies,
        readmeExcerpt: typeof doc.readme === 'string' ? doc.readme.slice(0, 6000) : undefined,
        raw: {
          ...item.raw,
          dependencies: latestDoc.dependencies,
          peerDependencies: latestDoc.peerDependencies,
          engines: latestDoc.engines,
          hasInstallScript,
          deprecated: latestDoc.deprecated ? String(latestDoc.deprecated) : undefined,
          repositoryUrl: repo,
          createdAt: times.created,
        },
        providerNotes: latestDoc.deprecated ? [`Пакет помечен как устаревший: ${String(latestDoc.deprecated)}`] : undefined,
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
