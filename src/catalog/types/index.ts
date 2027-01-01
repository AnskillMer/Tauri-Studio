/**
 * Общие типы системы каталога Tauri Studio.
 * Каталог объединяет npm Registry, crates.io, официальные интеграции Tauri и
 * GitHub, а также адаптеры визуальных компонентов. Данные провайдеров
 * приводятся к единому виду CatalogItem.
 */

export type CatalogSource = 'npm' | 'crates' | 'tauri' | 'github' | 'adapter';
export type CatalogKind = 'npm' | 'crate' | 'tauri-plugin' | 'tauri-api' | 'integration' | 'github' | 'adapter';
export type CatalogTechnology = 'npm' | 'rust' | 'react' | 'typescript' | 'javascript' | 'tauri';
export type CatalogSection = 'packages' | 'components' | 'integrations';
export type CatalogSort = 'relevance' | 'downloads' | 'stars' | 'name' | 'updated';

export interface CatalogVersion {
  version: string;
  publishedAt?: string;
  yanked?: boolean;
}

export interface CatalogDependencyRef {
  name: string;
  version: string;
  ecosystem: 'npm' | 'cargo';
  optional?: boolean;
  kind?: 'normal' | 'dev' | 'peer' | 'build';
}

export interface TauriIntegrationInfo {
  /** Идентификатор интеграции в TauriProvider. */
  id: string;
  cargoPackage?: string;
  cargoVersion?: string;
  cargoFeatures?: string[];
  npmPackage?: string;
  npmVersion?: string;
  /** Плагин Tauri 2: имя модуля инициализации без `::init()`, например tauri_plugin_fs. */
  pluginInit?: string;
  /** Разрешения capabilities из документации Tauri 2. */
  permissions: string[];
  /** Платформы, где возможность доступна. */
  platforms: ('windows' | 'macos' | 'linux' | 'android' | 'ios')[];
  /** Как подключить интеграцию в коде или конфигурации. */
  setup: string;
  docsUrl: string;
  category: IntegrationCategory;
}

export type IntegrationCategory =
  | 'Файлы'
  | 'Уведомления'
  | 'Диалоги'
  | 'Трей'
  | 'Горячие клавиши'
  | 'Сеть'
  | 'Базы данных'
  | 'Операционная система'
  | 'Камера'
  | 'Микрофон'
  | 'Bluetooth'
  | 'Окно и события';

export interface CatalogItem {
  id: string;
  name: string;
  title: string;
  description: string;
  kind: CatalogKind;
  source: CatalogSource;
  version: string;
  license?: string;
  homepage?: string;
  repository?: string;
  documentation?: string;
  keywords: string[];
  categories: string[];
  technologies: CatalogTechnology[];
  downloads?: number;
  recentDownloads?: number;
  stars?: number;
  score?: number;
  updatedAt?: string;
  publisher?: string;
  deprecated?: boolean;
  /** Дополнительные сведения провайдера (зависимости, peerDependencies, наличие install-скриптов). */
  raw?: {
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    engines?: Record<string, string>;
    hasInstallScript?: boolean;
    rustVersion?: string;
    yanked?: boolean;
    createdAt?: string;
    repositoryUrl?: string;
    [key: string]: unknown;
  };
  integration?: TauriIntegrationInfo;
  /** Происхождение записи: живой провайдер или локальный кэш. */
  fromCache?: boolean;
}

export interface CatalogItemDetails extends CatalogItem {
  versions: CatalogVersion[];
  dependencies: CatalogDependencyRef[];
  examples?: { title: string; code: string }[];
  readmeExcerpt?: string;
  providerNotes?: string[];
}

export interface ProviderSearchOptions {
  query: string;
  /** Уже переведённые ключевые слова для запроса к провайдеру. */
  providerQuery?: string;
  page?: number;
  limit?: number;
  signal?: AbortSignal;
  /** Разрешить только кэшированные данные (офлайн-режим). */
  offline?: boolean;
}

export interface ProviderSearchResult {
  items: CatalogItem[];
  total?: number;
  hasMore: boolean;
  fromCache?: boolean;
  warning?: string;
}

export interface CatalogProvider {
  id: CatalogSource;
  label: string;
  description: string;
  /** Какие разделы каталога наполняет провайдер. */
  sections: CatalogSection[];
  supportsBrowse: boolean;
  search(options: ProviderSearchOptions): Promise<ProviderSearchResult>;
  details?(item: CatalogItem, options?: { signal?: AbortSignal; offline?: boolean }): Promise<CatalogItemDetails>;
  versions?(item: CatalogItem, options?: { signal?: AbortSignal; offline?: boolean }): Promise<CatalogVersion[]>;
}

export type CompatibilityStatus = 'compatible' | 'warning' | 'incompatible' | 'unknown';

export interface CompatibilityIssue {
  severity: 'info' | 'warning' | 'error';
  message: string;
}

export interface CompatibilityReport {
  status: CompatibilityStatus;
  issues: CompatibilityIssue[];
  checkedAgainst: string[];
  notes: string[];
}

export interface SecurityReport {
  risk: 'low' | 'medium' | 'high' | 'unknown';
  license: {
    id: string;
    category: 'permissive' | 'weak-copyleft' | 'strong-copyleft' | 'unknown';
    summary: string;
    warning?: string;
  };
  source: {
    provider: CatalogSource;
    trustedRegistry: boolean;
    url?: string;
  };
  flags: { severity: 'info' | 'warning' | 'error'; message: string }[];
  vulnerabilities: {
    status: 'checked' | 'unavailable' | 'unsupported';
    ids: string[];
    summaries: string[];
    note: string;
  };
  /** Честная пометка: полный аудит не выполнялся. */
  disclaimer: string;
}

export type InstallAction = 'install' | 'update' | 'remove';

export interface CatalogCargoDependency {
  name: string;
  version: string;
  features?: string[];
  permissions?: string[];
  pluginInit?: string;
}

export interface InstallPlanFile {
  path: string;
  description: string;
}

export interface InstallPlan {
  action: InstallAction;
  itemId: string;
  name: string;
  title: string;
  version: string;
  manager: 'npm' | 'cargo' | 'npm+cargo' | 'adapter';
  summary: string;
  dependencies: CatalogDependencyRef[];
  files: InstallPlanFile[];
  permissions: string[];
  compatibility: CompatibilityReport;
  security: SecurityReport;
  warnings: string[];
  /** Конкретные команды пакетных менеджеров, которые будут выполнены в рабочей папке. */
  commands: string[];
  canExecute: boolean;
  blockedReason?: string;
  /** Пакеты, которые уже есть в проекте с другой версией. */
  replaces?: { name: string; from: string; to: string }[];
}

export interface CatalogInstallState {
  installed: boolean;
  version?: string;
  source?: string;
  latestVersion?: string;
  updateAvailable?: boolean;
}

export interface CatalogSettingsState {
  favorites: string[];
  history: CatalogHistoryEntry[];
}

export interface CatalogHistoryEntry {
  id: string;
  at: string;
  action: 'install' | 'update' | 'remove' | 'adapter' | 'failed';
  itemId: string;
  name: string;
  version?: string;
  detail: string;
}

export interface CatalogEnvironment {
  node?: string;
  npm?: string;
  cargo?: string;
  rustc?: string;
  react: string;
  typescript: string;
  tauri: string;
  studio: string;
  os?: string;
  native: boolean;
  toolchainChecked: boolean;
}

export interface CatalogFilterState {
  section: CatalogSection;
  category: string;
  technology: CatalogTechnology | 'all';
  license: 'all' | 'permissive' | 'copyleft' | 'unknown';
  compatibility: 'all' | 'compatible' | 'issues';
  source: CatalogSource | 'all';
  sort: CatalogSort;
}

export interface CatalogSearchResponse {
  items: CatalogItem[];
  errors: { provider: CatalogSource; message: string }[];
  warnings: string[];
  hasMore: boolean;
  fromCache: boolean;
  page: number;
}

/* ------------------------------ Адаптеры ------------------------------ */

export type AdapterPropType = 'text' | 'textarea' | 'number' | 'color' | 'select' | 'toggle' | 'range' | 'lines' | 'numbers' | 'table';

export interface AdapterProp {
  key: string;
  label: string;
  type: AdapterPropType;
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: string | number | boolean | string[] | number[];
  description?: string;
}

export interface AdapterEvent {
  event: 'onClick' | 'onHover' | 'onChange' | 'onOpen' | 'onClose' | 'onTimer';
  label: string;
  description?: string;
}

export interface AdapterCanvasRules {
  /** Как адаптер отображается на холсте: базовым рендерером или внешним компонентом. */
  render: 'base' | 'external';
  /** Базовый компонент Studio, через который рисуется элемент (для render = base). */
  baseKind?: string;
  resizable: boolean;
  container?: boolean;
  defaultSize: [number, number];
}

export interface AdapterComponentSpec {
  kind: string;
  label: string;
  category: string;
  description: string;
  tags?: string[];
  glyph?: string;
  props: AdapterProp[];
  events: AdapterEvent[];
  canvas: AdapterCanvasRules;
  /** Для render = external: экспорт библиотеки и отображаемое имя компонента. */
  libraryExport?: string;
  defaults?: Record<string, unknown>;
}

export interface ComponentAdapter {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  /** npm-пакет библиотеки, которую адаптирует описание. */
  npmPackage?: { name: string; version: string };
  /** Пользовательский адаптер, зарегистрированный из JSON/локального хранилища. */
  custom?: boolean;
  components: AdapterComponentSpec[];
  homepage?: string;
  documentation?: string;
  /** Только для встроенных адаптеров: генератор TSX-обёрток для внешнего рендера. */
  externalRenderer?: 'recharts';
}

export interface StructureCollection<T> {
  items: T[];
}

export function isAbortError(error: unknown): boolean {
  return Boolean(error) && typeof error === 'object' && (error as { name?: string }).name === 'AbortError';
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
