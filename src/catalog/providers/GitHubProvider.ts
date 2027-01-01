/**
 * Провайдер GitHub. Использует публичный Search API без токена; при
 * превышении лимита запросов честно сообщает об ошибке и отдаёт
 * кэшированные результаты, если они есть.
 */
import type { CatalogItem, CatalogItemDetails, CatalogProvider, CatalogVersion, ProviderSearchOptions, ProviderSearchResult } from '../types';
import { catalogCache, CatalogCache } from '../cache/cache';
import { CatalogHttpError, fetchJson } from './http';

interface GitHubRepo {
  full_name?: string;
  name?: string;
  description?: string | null;
  html_url?: string;
  homepage?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  language?: string | null;
  license?: { spdx_id?: string; name?: string } | null;
  topics?: string[];
  pushed_at?: string;
  updated_at?: string;
  owner?: { login?: string };
  archived?: boolean;
  default_branch?: string;
}

interface GitHubSearchResponse {
  items?: GitHubRepo[];
  total_count?: number;
  message?: string;
}

function mapRepo(repo: GitHubRepo): CatalogItem | null {
  if (!repo.full_name) return null;
  const name = repo.name ?? repo.full_name.split('/').pop() ?? repo.full_name;
  const keywords = Array.isArray(repo.topics) ? repo.topics.slice(0, 20) : [];
  const language = repo.language?.toLowerCase();
  const technologies: CatalogItem['technologies'] = ['tauri'];
  if (language === 'rust') technologies.push('rust');
  if (language === 'typescript') technologies.push('typescript');
  if (language === 'javascript') technologies.push('javascript', 'npm');
  return {
    id: `github:${repo.full_name}`,
    name: repo.full_name,
    title: repo.full_name,
    description: repo.description?.trim() || 'Описание отсутствует в GitHub.',
    kind: 'github',
    source: 'github',
    version: repo.default_branch ? `ветка ${repo.default_branch}` : '—',
    license: repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : repo.license?.name,
    homepage: repo.homepage || repo.html_url,
    repository: repo.html_url,
    documentation: repo.html_url,
    keywords,
    categories: keywords.slice(0, 6),
    technologies,
    stars: repo.stargazers_count,
    updatedAt: repo.pushed_at ?? repo.updated_at,
    publisher: repo.owner?.login,
    raw: { createdAt: undefined, yanked: Boolean(repo.archived), repositoryUrl: repo.html_url },
  };
}

export class GitHubProvider implements CatalogProvider {
  readonly id = 'github' as const;
  readonly label = 'GitHub';
  readonly description = 'Открытые репозитории GitHub через публичный Search API (без токена, лимит запросов)';
  readonly sections = ['packages'] as CatalogProvider['sections'];
  readonly supportsBrowse = false;

  constructor(private readonly cache: CatalogCache = catalogCache) {}

  async search(options: ProviderSearchOptions): Promise<ProviderSearchResult> {
    const query = (options.providerQuery ?? options.query).trim();
    if (!query) return { items: [], total: 0, hasMore: false };
    const page = Math.max(1, options.page ?? 1);
    const limit = Math.min(20, Math.max(1, options.limit ?? 6));
    const fullQuery = `${query} tauri`;
    const cacheKey = CatalogCache.searchKey('github', fullQuery, page, limit);
    if (options.offline) {
      const cached = this.cache.get<ProviderSearchResult>(cacheKey, { allowStale: true });
      if (cached) return { ...cached.value, fromCache: true, warning: 'Офлайн-режим: показаны сохранённые результаты GitHub.' };
      return { items: [], hasMore: false, fromCache: true, warning: 'Нет сохранённых результатов GitHub.' };
    }
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(fullQuery)}&sort=stars&order=desc&per_page=${limit}&page=${page}`;
    try {
      const response = await fetchJson<GitHubSearchResponse>(url, {
        signal: options.signal,
        headers: { 'X-GitHub-Api-Version': '2022-11-28' },
      });
      if (response.message) throw new CatalogHttpError(`GitHub API: ${response.message}`, 403, url);
      const items = (response.items ?? []).map(mapRepo).filter((item): item is CatalogItem => Boolean(item));
      const total = response.total_count ?? 0;
      const result: ProviderSearchResult = { items, total, hasMore: page * limit < Math.min(total, 100) };
      this.cache.set(cacheKey, result);
      return result;
    } catch (error) {
      if (options.signal?.aborted) throw error;
      if (error instanceof CatalogHttpError) {
        const cached = this.cache.get<ProviderSearchResult>(cacheKey, { allowStale: true });
        const limitNote = error.status === 403 || error.status === 429
          ? 'GitHub ограничил частоту запросов (публичный API без токена). Повторите позже.'
          : error.message;
        if (cached) return { ...cached.value, fromCache: true, warning: `${limitNote} Показаны сохранённые результаты.` };
        throw new CatalogHttpError(limitNote, error.status, url);
      }
      throw error;
    }
  }

  async details(item: CatalogItem, options: { signal?: AbortSignal; offline?: boolean } = {}): Promise<CatalogItemDetails> {
    const cacheKey = CatalogCache.detailsKey('github', item.name);
    const cached = this.cache.get<CatalogItemDetails>(cacheKey, { allowStale: true });
    if (options.offline || cached) {
      if (cached) return { ...cached.value, fromCache: true };
    }
    const versions: CatalogVersion[] = [];
    const details: CatalogItemDetails = {
      ...item,
      versions,
      dependencies: [],
      providerNotes: [
        'GitHub-репозиторий — источник кода, а не пакетный менеджер. Установка выполняется через npm/crates.io, если проект публикует пакеты.',
      ],
    };
    this.cache.set(cacheKey, details);
    return details;
  }
}
