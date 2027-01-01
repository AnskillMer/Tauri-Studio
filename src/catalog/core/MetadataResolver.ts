/**
 * Получение подробных метаданных элемента каталога.
 *
 * Живые сведения запрашиваются у провайдера-источника (с кэшем и офлайн-
 * fallback внутри провайдера), адаптеры описываются локально. Код пакетов
 * никогда не скачивается и не исполняется при просмотре.
 */
import type {
  CatalogDependencyRef,
  CatalogItem,
  CatalogItemDetails,
  CatalogProvider,
  CatalogVersion,
} from '../types';
import { CatalogHttpError } from '../providers/http';
import { cachedCatalogItem, type CatalogCache } from '../cache/cache';
import { catalogCache } from '../cache/cache';
import { adapterRegistry, type AdapterRegistry } from '../adapters/AdapterRegistry';

export interface ResolveOptions {
  signal?: AbortSignal;
  offline?: boolean;
}

export class MetadataResolver {
  constructor(
    private readonly cache: CatalogCache = catalogCache,
    private readonly adapters: AdapterRegistry = adapterRegistry,
  ) {}

  private adapterDetails(item: CatalogItem): CatalogItemDetails {
    const adapterId = item.id.startsWith('adapter:') ? item.id.slice('adapter:'.length) : item.name;
    const adapter = this.adapters.get(adapterId);
    const dependencies: CatalogDependencyRef[] = adapter?.npmPackage
      ? [{ name: adapter.npmPackage.name, version: adapter.npmPackage.version, ecosystem: 'npm', kind: 'normal' }]
      : [];
    const providerNotes: string[] = [];
    if (adapter?.custom) {
      providerNotes.push('Пользовательский адаптер загружен из локального JSON: код библиотеки не выполняется, компоненты рисуются базовым рендерером Studio.');
    }
    const externalComponents = adapter?.components.filter((component) => component.canvas.render === 'external') ?? [];
    if (externalComponents.length) {
      providerNotes.push(
        `Внешний рендер: код библиотеки ${adapter?.npmPackage?.name ?? '—'} генерируется в src/adapters.tsx при сборке. В предпросмотре Studio такие компоненты показываются честной заглушкой.`,
      );
    }
    const examples = (adapter?.components ?? []).slice(0, 4).map((component) => ({
      title: `${component.label} (${component.kind})`,
      code: `<${component.kind}${component.props
        .filter((prop) => prop.defaultValue !== undefined && !prop.key.includes('.'))
        .slice(0, 2)
        .map((prop) => ` ${prop.key}=${JSON.stringify(prop.defaultValue)}`)
        .join('')} />`,
    }));
    return {
      ...item,
      version: adapter?.version ?? item.version,
      description: adapter?.description || item.description,
      license: adapter?.custom ? item.license : item.license,
      homepage: adapter?.homepage ?? item.homepage,
      documentation: adapter?.documentation ?? item.documentation,
      versions: [{ version: adapter?.version ?? item.version }],
      dependencies,
      examples,
      providerNotes: providerNotes.length ? providerNotes : undefined,
      raw: { ...item.raw, adapter: adapter ?? undefined },
    };
  }

  /** Загружает подробности элемента каталога. */
  async resolve(
    item: CatalogItem,
    providers: CatalogProvider[],
    options: ResolveOptions = {},
  ): Promise<CatalogItemDetails> {
    if (item.source === 'adapter' || item.kind === 'adapter') return this.adapterDetails(item);
    const provider = providers.find((entry) => entry.id === item.source) ?? null;
    const cacheKey = `details-fallback:${item.source}:${item.id}`;
    if (options.offline) {
      if (provider?.details) {
        try {
          return await provider.details(item, { offline: true, signal: options.signal });
        } catch (error) {
          if (options.signal?.aborted) throw error;
        }
      }
      const cached = cachedCatalogItem(item.id);
      if (cached) {
        return { ...cached, versions: [{ version: cached.version }], dependencies: [], providerNotes: ['Офлайн-режим: показаны сохранённые данные.'] };
      }
      const fallback = this.cache.get<CatalogItemDetails>(cacheKey, { allowStale: true });
      if (fallback) return { ...fallback.value, fromCache: true };
      throw new CatalogHttpError('Офлайн-режим: подробные сведения об этом элементе ещё не загружались.');
    }
    if (!provider || !provider.details) {
      return { ...item, versions: [{ version: item.version }], dependencies: [] };
    }
    try {
      const details = await provider.details(item, { signal: options.signal, offline: false });
      this.cache.set(cacheKey, details);
      return details;
    } catch (error) {
      if (options.signal?.aborted) throw error;
      const cached = this.cache.get<CatalogItemDetails>(cacheKey, { allowStale: true });
      if (cached) {
        return {
          ...cached.value,
          fromCache: true,
          providerNotes: [...(cached.value.providerNotes ?? []), `Источник недоступен, показаны сохранённые данные: ${error instanceof Error ? error.message : String(error)}`],
        };
      }
      throw error;
    }
  }

  /** Версии элемента: из подробностей, иначе единственная текущая версия. */
  async versions(item: CatalogItem, providers: CatalogProvider[], options: ResolveOptions = {}): Promise<CatalogVersion[]> {
    if (item.source === 'adapter' || item.kind === 'adapter') return [{ version: item.version }];
    const provider = providers.find((entry) => entry.id === item.source) ?? null;
    if (provider?.versions) {
      try {
        const list = await provider.versions(item, { signal: options.signal, offline: options.offline });
        if (list.length) return list;
      } catch (error) {
        if (options.signal?.aborted) throw error;
      }
    }
    try {
      const details = await this.resolve(item, providers, options);
      if (details.versions?.length) return details.versions;
    } catch {
      // Игнорируем: вернём единственную известную версию.
    }
    return [{ version: item.version }];
  }
}

export const metadataResolver = new MetadataResolver();
