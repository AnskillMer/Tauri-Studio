/**
 * Реестр источников каталога. Объединяет живые провайдеры (npm, crates.io,
 * Tauri 2, GitHub) и локальные адаптеры компонентов. Провайдеры не дублируют
 * данные: каждый отвечает за свой публичный источник.
 */
import type { CatalogItem, CatalogProvider, CatalogSection, CatalogSource } from '../types';
import { NpmProvider } from '../providers/NpmProvider';
import { CratesProvider } from '../providers/CratesProvider';
import { TauriProvider } from '../providers/TauriProvider';
import { GitHubProvider } from '../providers/GitHubProvider';
import { adapterRegistry } from '../adapters/AdapterRegistry';
import type { AdapterRegistry } from '../adapters/AdapterRegistry';

export class CatalogRegistry {
  readonly providers: CatalogProvider[];

  constructor(providers?: CatalogProvider[], private readonly adapters: AdapterRegistry = adapterRegistry) {
    this.providers = providers ?? [
      new NpmProvider(),
      new CratesProvider(),
      new TauriProvider(),
      new GitHubProvider(),
    ];
  }

  getProvider(id: CatalogSource): CatalogProvider | null {
    return this.providers.find((provider) => provider.id === id) ?? null;
  }

  providersForSection(section: CatalogSection): CatalogProvider[] {
    if (section === 'components') return [];
    return this.providers.filter((provider) => provider.sections.includes(section));
  }

  /** Элементы раздела Components: только через зарегистрированные адаптеры. */
  adapterItems(): CatalogItem[] {
    return this.adapters.catalogItems();
  }

  providerLabels(): { id: CatalogSource; label: string; description: string }[] {
    return this.providers.map((provider) => ({ id: provider.id, label: provider.label, description: provider.description }));
  }

  /** Возвращает сохранённый в кэше элемент по id (для офлайн-доступа). */
  findAdapter(id: string): CatalogItem | null {
    return this.adapterItems().find((item) => item.id === id) ?? null;
  }
}

export const catalogRegistry = new CatalogRegistry();
