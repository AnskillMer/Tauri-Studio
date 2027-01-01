/**
 * CatalogEngine — единая точка входа для интерфейса каталога.
 *
 * Объединяет поиск по провайдерам и адаптерам, получение подробностей,
 * проверку безопасности и совместимости, построение плана и реальное
 * выполнение установки/удаления. Не содержит UI и не хранит состояние проекта:
 * проект передаётся из store.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { InstalledExtension, Project } from '../../studio/model';
import type {
  CatalogEnvironment,
  CatalogFilterState,
  CatalogItem,
  CatalogItemDetails,
  CatalogSearchResponse,
  CompatibilityReport,
  InstallPlan,
  SecurityReport,
} from '../types';
import { CatalogRegistry, catalogRegistry } from './CatalogRegistry';
import { MetadataResolver, metadataResolver } from './MetadataResolver';
import { SearchEngine, type CatalogSearchOptions } from '../search/SearchEngine';
import { defaultFilters, quickCompatibility } from '../search/SearchEngine';
import { cacheCatalogItems, cachedCatalogItem } from '../cache/cache';
import { detectCatalogEnvironment, checkCompatibility } from './CompatibilityChecker';
import { verifyPackage } from './PackageVerifier';
import {
  buildInstallPlan,
  detectInstallState,
  listInstalledDependencies,
  type InstalledDependencyRecord,
} from '../dependency/DependencyManager';
import {
  installManager,
  type ExecutionCallbacks,
  type InstallManager,
  type InstallOutcome,
  type RemoveTarget,
} from '../dependency/InstallManager';
import { updateManager, UpdateManager, type UpdateCheckResult } from '../dependency/UpdateManager';

export interface AnalyzeArgs {
  project: Project;
  item: CatalogItem;
  details?: CatalogItemDetails | null;
  environment?: CatalogEnvironment;
  signal?: AbortSignal;
  offline?: boolean;
}

export interface CatalogAnalysis {
  security: SecurityReport;
  compatibility: CompatibilityReport;
  plan: InstallPlan;
}

export interface ToolchainReport {
  node?: string;
  npm?: string;
  cargo?: string;
  rustc?: string;
  os?: string;
}

export interface CatalogSearchRequest extends CatalogSearchOptions {
  filters?: Partial<CatalogFilterState>;
}

export class CatalogEngine {
  readonly registry: CatalogRegistry;
  readonly searchEngine: SearchEngine;
  readonly resolver: MetadataResolver;
  readonly installManager: InstallManager;
  readonly updateManager: UpdateManager;

  constructor(
    registry: CatalogRegistry = catalogRegistry,
    resolver: MetadataResolver = metadataResolver,
    installManagerInstance: InstallManager = installManager,
    updateManagerInstance: UpdateManager = updateManager,
  ) {
    this.registry = registry;
    this.searchEngine = new SearchEngine(undefined, registry.providers);
    this.resolver = resolver;
    this.installManager = installManagerInstance;
    this.updateManager = updateManagerInstance;
  }

  /** Поиск по всем источникам с фильтрами и адаптерами в разделе Components. */
  async search(options: CatalogSearchRequest): Promise<CatalogSearchResponse> {
    const response = await this.searchEngine.search({
      ...options,
      filters: { ...defaultFilters(options.filters?.section ?? 'packages'), ...(options.filters ?? {}) },
      extraItems: [...this.registry.adapterItems(), ...(options.extraItems ?? [])],
    });
    cacheCatalogItems(response.items);
    return response;
  }

  /** Подробные сведения об элементе (сеть, кэш, офлайн). */
  async details(item: CatalogItem, options: { signal?: AbortSignal; offline?: boolean } = {}): Promise<CatalogItemDetails> {
    const details = await this.resolver.resolve(item, this.registry.providers, options);
    cacheCatalogItems([{ ...details, fromCache: false }]);
    return details;
  }

  /** Элемент из кэша, если он уже загружался. */
  cachedItem(id: string): CatalogItem | null {
    return cachedCatalogItem(id);
  }

  /** Проверка безопасности, совместимости и план установки. */
  async analyze(args: AnalyzeArgs): Promise<CatalogAnalysis> {
    const { project, item, details } = args;
    const environment = args.environment ?? detectCatalogEnvironment(isTauri());
    const security = await verifyPackage(item, details, { signal: args.signal, offline: args.offline });
    const compatibility = checkCompatibility(item, details, environment, { target: project.target });
    const plan = buildInstallPlan({ project, item, details, environment, security, compatibility });
    return { security, compatibility, plan };
  }

  /** Быстрая совместимость для списка (без сети). */
  quickCompatibility(item: CatalogItem): 'ok' | 'issues' | 'unknown' {
    return quickCompatibility(item);
  }

  installed(project: Project): InstalledDependencyRecord[] {
    return listInstalledDependencies(project);
  }

  installState(project: Project, item: CatalogItem) {
    return detectInstallState(project, item);
  }

  async install(
    item: CatalogItem,
    details: CatalogItemDetails | null | undefined,
    plan: InstallPlan,
    callbacks: ExecutionCallbacks,
  ): Promise<InstallOutcome> {
    return this.installManager.install(item, details, plan, callbacks);
  }

  async remove(target: RemoveTarget, callbacks: ExecutionCallbacks): Promise<InstallOutcome> {
    return this.installManager.remove(target, callbacks);
  }

  /** Проверяет обновления для зависимостей проекта. */
  async checkUpdates(project: Project, options: { signal?: AbortSignal; offline?: boolean } = {}): Promise<UpdateCheckResult> {
    return this.updateManager.check(project, this.registry.providers, options);
  }

  /** Отчёт о тулчейне хоста (только в нативной оболочке). */
  async toolchainReport(): Promise<ToolchainReport | null> {
    if (!isTauri()) return null;
    try {
      return await invoke<ToolchainReport>('catalog_toolchain_report');
    } catch {
      return null;
    }
  }

  /** Среда для проверки совместимости; при возможности подтягивает версии Node/npm/cargo. */
  async environment(): Promise<CatalogEnvironment> {
    const native = isTauri();
    const report = await this.toolchainReport();
    const mapped: Partial<CatalogEnvironment> = report
      ? {
          ...(report.node ? { node: report.node } : {}),
          ...(report.npm ? { npm: report.npm } : {}),
          ...(report.cargo ? { cargo: report.cargo } : {}),
          ...(report.rustc ? { rustc: report.rustc } : {}),
          ...(report.os ? { os: report.os } : {}),
          toolchainChecked: true,
        }
      : {};
    return detectCatalogEnvironment(native, mapped);
  }

  adapterExtensions(project: Project): InstalledExtension[] {
    return project.extensions.filter((extension) => extension.components.some((component) => component.adapterId));
  }
}

export const catalogEngine = new CatalogEngine();
