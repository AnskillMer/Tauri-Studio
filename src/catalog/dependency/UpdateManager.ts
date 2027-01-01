/**
 * Проверка обновлений установленных зависимостей проекта.
 *
 * Сравнивает версии, записанные в проект (npmPackages, cargoDependencies,
 * адаптеры), с последними версиями из публичных реестров. Ничего не меняет:
 * обновление выполняется через тот же план установки, что и первичная установка.
 */
import type { Project } from '../../studio/model';
import type { CatalogItem, CatalogItemDetails, CatalogProvider } from '../types';
import { parseVersion } from '../search/SearchEngine';
import { MetadataResolver, metadataResolver } from '../core/MetadataResolver';
import { CORE_NPM_PACKAGES } from '../../studio/npmPackages';
import { adapterRegistry, type AdapterRegistry } from '../adapters/AdapterRegistry';

export interface AvailableUpdate {
  name: string;
  ecosystem: 'npm' | 'cargo' | 'adapter';
  current: string;
  latest: string;
  item: CatalogItem;
  details?: CatalogItemDetails;
}

export interface UpdateCheckResult {
  updates: AvailableUpdate[];
  errors: string[];
  checked: number;
}

function cleanVersion(range: string): [number, number, number] | null {
  const match = range.match(/(\d+)\.(\d+)\.(\d+)/);
  if (match) return [Number(match[1]), Number(match[2]), Number(match[3])];
  const short = range.match(/(\d+)(?:\.(\d+))?/);
  if (short) return [Number(short[1]), Number(short[2] ?? 0), 0];
  return null;
}

function isNewer(latest: string, current: string): boolean {
  const a = parseVersion(latest) ?? cleanVersion(latest);
  const b = parseVersion(current) ?? cleanVersion(current);
  if (!a || !b) return false;
  if (a[0] !== b[0]) return a[0] > b[0];
  if (a[1] !== b[1]) return a[1] > b[1];
  return a[2] > b[2];
}

export class UpdateManager {
  constructor(
    private readonly resolver: MetadataResolver = metadataResolver,
    private readonly adapters: AdapterRegistry = adapterRegistry,
  ) {}

  async check(
    project: Project,
    providers: CatalogProvider[],
    options: { signal?: AbortSignal; offline?: boolean } = {},
  ): Promise<UpdateCheckResult> {
    const updates: AvailableUpdate[] = [];
    const errors: string[] = [];
    let checked = 0;
    const coreNames = new Set(CORE_NPM_PACKAGES.map((entry) => entry.name));

    const npmProvider = providers.find((provider) => provider.id === 'npm') ?? null;
    const cratesProvider = providers.find((provider) => provider.id === 'crates') ?? null;

    const npmPackages = (project.npmPackages ?? []).filter((entry) => !coreNames.has(entry.name));
    const cargoDependencies = project.cargoDependencies ?? [];

    const tasks: Promise<void>[] = [];

    for (const requirement of npmPackages) {
      if (!npmProvider) continue;
      tasks.push((async () => {
        checked += 1;
        try {
          const base: CatalogItem = {
            id: `npm:${requirement.name}`,
            name: requirement.name,
            title: requirement.name,
            description: '',
            kind: 'npm',
            source: 'npm',
            version: requirement.version,
            keywords: [],
            categories: [],
            technologies: ['npm'],
          };
          const details = await this.resolver.resolve(base, providers, options);
          const latest = details.version;
          if (latest && latest !== '—' && isNewer(latest, requirement.version)) {
            updates.push({ name: requirement.name, ecosystem: 'npm', current: requirement.version, latest, item: { ...details }, details });
          }
        } catch (error) {
          if (options.signal?.aborted) throw error;
          errors.push(`npm ${requirement.name}: ${error instanceof Error ? error.message : String(error)}`);
        }
      })());
    }

    for (const dependency of cargoDependencies) {
      if (!cratesProvider) continue;
      tasks.push((async () => {
        checked += 1;
        try {
          const base: CatalogItem = {
            id: `crates:${dependency.name}`,
            name: dependency.name,
            title: dependency.name,
            description: '',
            kind: 'crate',
            source: 'crates',
            version: dependency.version,
            keywords: [],
            categories: [],
            technologies: ['rust'],
          };
          const details = await this.resolver.resolve(base, providers, options);
          const latest = details.version;
          if (latest && latest !== '—' && isNewer(latest, dependency.version)) {
            updates.push({ name: dependency.name, ecosystem: 'cargo', current: dependency.version, latest, item: { ...details }, details });
          }
        } catch (error) {
          if (options.signal?.aborted) throw error;
          errors.push(`cargo ${dependency.name}: ${error instanceof Error ? error.message : String(error)}`);
        }
      })());
    }

    // Адаптеры: сравниваем версии с реестром адаптеров Studio.
    for (const extension of project.extensions ?? []) {
      const component = extension.components.find((entry) => entry.adapterId);
      if (!component?.adapterId) continue;
      checked += 1;
      const adapter = this.adapters.get(component.adapterId);
      if (!adapter) continue;
      if (isNewer(adapter.version, extension.version)) {
        const item: CatalogItem = {
          id: `adapter:${adapter.id}`,
          name: adapter.id,
          title: adapter.name,
          description: adapter.description,
          kind: 'adapter',
          source: 'adapter',
          version: adapter.version,
          keywords: [],
          categories: [],
          technologies: ['npm', 'react'],
          raw: { adapter, ...(adapter.npmPackage ? { npmPackage: adapter.npmPackage } : {}) },
        };
        updates.push({ name: adapter.id, ecosystem: 'adapter', current: extension.version, latest: adapter.version, item });
      }
    }

    await Promise.all(tasks);
    return { updates, errors, checked };
  }
}

export const updateManager = new UpdateManager();
