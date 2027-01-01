/**
 * Extension marketplace foundation. Tauri Studio 0.1.0 ships a small verified
 * catalogue and can install manifests from a local JSON file. Installation
 * checks the studio version, dependencies, kind collisions, prototype-pollution
 * keys and computes a SHA-256 checksum of the accepted manifest.
 */
import { APP_VERSION, defaultFill, defaultProps, uid, type ExtensionComponent, type InstalledExtension, type NodeProps } from './model';
import { sha256Hex } from './persistence';
import { normalizeNpmPackageList, type NpmPackageRequirement } from './npmPackages';

export interface ExtensionPackage {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  minStudioVersion: string;
  dependencies: string[];
  tags: string[];
  homepage?: string;
  components: ExtensionComponent[];
  /** npm registry packages this library needs in the generated project. */
  npmPackages?: NpmPackageRequirement[];
  bundled?: boolean;
}

const fillGradient = (a: string, b: string): NodeProps['fill'] => ({
  type: 'linear', color: a, angle: 135,
  stops: [{ id: uid('stop'), color: a, position: 0 }, { id: uid('stop'), color: b, position: 100 }],
});

const base = defaultProps();

const gradientButtonDefaults: Partial<NodeProps> = {
  text: 'Gradient Button', fill: fillGradient('#ff7a59', '#ff3d8b'), radius: { topLeft: 999, topRight: 999, bottomRight: 999, bottomLeft: 999, linked: true },
  padding: { top: 12, right: 24, bottom: 12, left: 24, linked: false },
  shadow: { enabled: true, x: 0, y: 12, blur: 30, spread: -6, color: '#ff3d8b66', inset: false },
  typography: { ...base.typography, fontSize: 15, fontWeight: 800, textAlign: 'center', color: '#ffffff' },
};

const glassCardDefaults: Partial<NodeProps> = {
  fill: { type: 'linear', color: '#ffffff14', angle: 145, stops: [{ id: uid('stop'), color: '#ffffff1c', position: 0 }, { id: uid('stop'), color: '#ffffff08', position: 100 }] },
  border: { width: 1, color: '#ffffff33', style: 'solid', useSides: false, top: 1, right: 1, bottom: 1, left: 1 },
  radius: { topLeft: 24, topRight: 24, bottomRight: 24, bottomLeft: 24, linked: true },
  padding: { top: 24, right: 24, bottom: 24, left: 24, linked: true },
  shadow: { enabled: true, x: 0, y: 18, blur: 50, spread: -12, color: '#00000080', inset: false },
  blur: 0,
  text: 'Glass Surface',
  typography: { ...base.typography, fontSize: 18, fontWeight: 700, color: '#ffffff' },
};

const statTileDefaults: Partial<NodeProps> = {
  fill: fillGradient('#171d35', '#101425'),
  border: { ...base.border, width: 1, color: '#2c3659' },
  radius: { topLeft: 20, topRight: 20, bottomRight: 20, bottomLeft: 20, linked: true },
  padding: { top: 18, right: 18, bottom: 18, left: 18, linked: true },
  text: 'Активные пользователи',
  items: ['1 284', '+12,4% за месяц'],
  typography: { ...base.typography, fontSize: 14, fontWeight: 700, color: '#eef1ff' },
};

const trendBadgeDefaults: Partial<NodeProps> = {
  fill: { type: 'solid', color: '#0f2b24', stops: [], angle: 135 },
  border: { ...base.border, width: 1, color: '#34d39955' },
  radius: { topLeft: 999, topRight: 999, bottomRight: 999, bottomLeft: 999, linked: true },
  padding: { top: 5, right: 11, bottom: 5, left: 11, linked: true },
  text: '▲ 12,4%',
  typography: { ...base.typography, fontSize: 12, fontWeight: 700, color: '#5eead4' },
};

const catalogRaw: ExtensionPackage[] = [
  {
    id: 'studio.ui.gradient-kit',
    name: 'Gradient UI Kit',
    version: '1.0.0',
    description: 'Акцентные компоненты для современных лендингов и панелей: градиентная кнопка, стеклянная карточка и KPI-плитка.',
    author: 'Tauri Studio',
    minStudioVersion: '0.1.0',
    dependencies: [],
    tags: ['ui', 'gradient', 'glass', 'kit', 'кнопка', 'карточка'],
    homepage: 'local://catalog/studio.ui.gradient-kit',
    bundled: true,
    components: [
      {
        kind: 'GradientButton', label: 'Градиентная кнопка', category: 'Расширения · UI Kit', glyph: '◉',
        description: 'Кнопка с сочной градиентной заливкой и мягким свечением. Наследует все возможности Button.', tags: ['ui', 'button', 'gradient', 'cta'],
        defaultSize: [200, 48], baseKind: 'Button', defaults: gradientButtonDefaults,
        fields: [{ key: 'text', label: 'Текст кнопки', type: 'text' }, { key: 'disabled', label: 'Недоступна', type: 'toggle' }],
      },
      {
        kind: 'GlassCard', label: 'Стеклянная карточка', category: 'Расширения · UI Kit', glyph: '▢',
        description: 'Полупрозрачная карточка с тонкой светлой рамкой и глубокой тенью.', tags: ['ui', 'card', 'glass', 'surface'],
        defaultSize: [320, 190], baseKind: 'Card', container: true, defaults: glassCardDefaults,
        fields: [{ key: 'text', label: 'Заголовок', type: 'text' }],
      },
      {
        kind: 'StatTile', label: 'KPI-плитка', category: 'Расширения · UI Kit', glyph: '◫',
        description: 'Плитка метрики: подпись и строки значения и динамики. Наследует все возможности Card.', tags: ['ui', 'kpi', 'stat', 'dashboard', 'метрика'],
        defaultSize: [250, 136], baseKind: 'Card', container: false, defaults: statTileDefaults,
        fields: [
          { key: 'text', label: 'Подпись', type: 'text' },
          { key: 'items', label: 'Значение и динамика', type: 'lines' },
        ],
      },
    ],
  },
  {
    id: 'studio.ui.social-proof',
    name: 'Social Proof Pack',
    version: '1.0.0',
    description: 'Небольшой набор для отзывов и рейтингов: бейдж тренда и карточка цитаты. Зависит от Gradient UI Kit.',
    author: 'Tauri Studio',
    minStudioVersion: '0.1.0',
    dependencies: ['studio.ui.gradient-kit'],
    tags: ['ui', 'badge', 'review', 'отзывы', 'рейтинг'],
    homepage: 'local://catalog/studio.ui.social-proof',
    bundled: true,
    components: [
      {
        kind: 'TrendBadge', label: 'Бейдж тренда', category: 'Расширения · Social', glyph: '↗',
        description: 'Компактный зелёный бейдж для роста метрики или рейтинга.', tags: ['badge', 'trend', 'рост', 'рейтинг'],
        defaultSize: [102, 28], baseKind: 'Badge', defaults: trendBadgeDefaults,
        fields: [{ key: 'text', label: 'Текст', type: 'text' }],
      },
      {
        kind: 'QuoteCard', label: 'Карточка отзыва', category: 'Расширения · Social', glyph: '❝',
        description: 'Карточка с цитатой, именем автора и подписью. Наследует все возможности Card.', tags: ['review', 'quote', 'отзыв', 'цитата'],
        defaultSize: [330, 170], baseKind: 'Card', container: false,
        defaults: {
          fill: fillGradient('#1b2138', '#121627'),
          border: { ...base.border, width: 1, color: '#ffffff18' },
          radius: { topLeft: 20, topRight: 20, bottomRight: 20, bottomLeft: 20, linked: true },
          padding: { top: 22, right: 22, bottom: 22, left: 22, linked: true },
          text: '«Этот конструктор экономит нам недели на каждом прототипе.»',
          items: ['Анна Смирнова', 'Product Lead, Lab 42'],
          typography: { ...base.typography, fontSize: 15, fontWeight: 500, lineHeight: 1.5, color: '#eef1ff' },
        },
        fields: [
          { key: 'text', label: 'Текст отзыва', type: 'textarea' },
          { key: 'items', label: 'Автор и подпись', type: 'lines' },
        ],
      },
    ],
  },
];

export const BUNDLED_EXTENSION_CATALOG: ExtensionPackage[] = catalogRaw;

function parseSemver(version: string): [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

export function compareSemver(a: string, b: string): number {
  const left = parseSemver(a);
  const right = parseSemver(b);
  if (!left || !right) return 0;
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] > right[index] ? 1 : -1;
  }
  return 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasUnsafeKeys(value: unknown, depth = 0): boolean {
  if (depth > 8) return true;
  if (Array.isArray(value)) return value.some((item) => hasUnsafeKeys(item, depth + 1));
  if (!isPlainObject(value)) return false;
  return Object.entries(value).some(([key, item]) => ['__proto__', 'prototype', 'constructor'].includes(key) || hasUnsafeKeys(item, depth + 1));
}

/** Validation switches driven by the «Расширения» settings group. */
export interface ExtensionValidationOptions {
  checkVersion?: boolean;
  checkDependencies?: boolean;
  checkConflicts?: boolean;
  checkDangerousKeys?: boolean;
  checkChecksum?: boolean;
  maxManifestKb?: number;
  maxComponents?: number;
}

function validationOptions(options: ExtensionValidationOptions = {}): Required<ExtensionValidationOptions> {
  return {
    checkVersion: options.checkVersion ?? true,
    checkDependencies: options.checkDependencies ?? true,
    checkConflicts: options.checkConflicts ?? true,
    checkDangerousKeys: options.checkDangerousKeys ?? true,
    checkChecksum: options.checkChecksum ?? true,
    maxManifestKb: Math.min(512, Math.max(16, Math.round(options.maxManifestKb ?? 200))),
    maxComponents: Math.min(128, Math.max(8, Math.round(options.maxComponents ?? 64))),
  };
}

/** Validate an untrusted manifest from a file before any part of it is executed or saved. */
export function validateExtensionManifest(raw: unknown, options: ExtensionValidationOptions = {}): { ok: true; package: ExtensionPackage } | { ok: false; error: string } {
  const config = validationOptions(options);
  if (!isPlainObject(raw)) return { ok: false, error: 'Манифест расширения должен быть JSON-объектом.' };
  const serialized = JSON.stringify(raw);
  const bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(serialized).length : serialized.length;
  if (bytes > config.maxManifestKb * 1024) return { ok: false, error: `Манифест расширения превышает допустимый размер ${config.maxManifestKb} КБ.` };
  if (config.checkDangerousKeys && hasUnsafeKeys(raw)) return { ok: false, error: 'Манифест содержит недопустимые ключи (__proto__, prototype, constructor).' };
  const { id, name, version, description, author, minStudioVersion, dependencies, tags, components } = raw;
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(id)) return { ok: false, error: 'id расширения: строчные латинские буквы, цифры, точка, дефис; длина 3–64.' };
  if (typeof name !== 'string' || !name.trim()) return { ok: false, error: 'Не указано имя расширения.' };
  if (typeof version !== 'string' || !parseSemver(version)) return { ok: false, error: 'Версия расширения должна быть в формате SemVer (например 1.0.0).' };
  if (typeof minStudioVersion !== 'string' || !parseSemver(minStudioVersion)) return { ok: false, error: 'minStudioVersion должен быть в формате SemVer.' };
  if (config.checkVersion && compareSemver(APP_VERSION, minStudioVersion) < 0) {
    return { ok: false, error: `Расширение требует Tauri Studio ${minStudioVersion} или новее; установлена версия ${APP_VERSION}.` };
  }
  if (dependencies !== undefined && (!Array.isArray(dependencies) || dependencies.some((item) => typeof item !== 'string'))) {
    return { ok: false, error: 'dependencies должен быть массивом идентификаторов расширений.' };
  }
  let npmPackages: NpmPackageRequirement[] = [];
  if (raw.npmPackages !== undefined) {
    try {
      npmPackages = normalizeNpmPackageList(raw.npmPackages, 'npmPackages');
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
  if (!Array.isArray(components) || components.length === 0) return { ok: false, error: 'Расширение должно содержать хотя бы один компонент.' };
  if (components.length > config.maxComponents) return { ok: false, error: `Одно расширение может содержать не более ${config.maxComponents} компонентов.` };
  const kinds = new Set<string>();
  const cleanedComponents: ExtensionComponent[] = [];
  for (const [index, component] of components.entries()) {
    if (!isPlainObject(component)) return { ok: false, error: `components[${index}]: ожидается объект.` };
    const kind = component.kind;
    if (typeof kind !== 'string' || !/^[A-Z][A-Za-z0-9]{1,47}$/.test(kind)) return { ok: false, error: `components[${index}].kind: имя должно начинаться с заглавной латинской буквы и содержать только буквы и цифры.` };
    if (kinds.has(kind)) return { ok: false, error: `Компонент ${kind} объявлен дважды.` };
    kinds.add(kind);
    if (typeof component.label !== 'string' || !component.label.trim()) return { ok: false, error: `components[${index}].label не указан.` };
    const baseKind = typeof component.baseKind === 'string' ? component.baseKind : 'Container';
    const defaultSize = Array.isArray(component.defaultSize) ? component.defaultSize : [180, 48];
    const fieldsRaw = Array.isArray(component.fields) ? component.fields : [];
    const fields: ExtensionComponent['fields'] = [];
    for (const [fieldIndex, field] of fieldsRaw.entries()) {
      if (!isPlainObject(field) || typeof field.key !== 'string' || !field.key) return { ok: false, error: `components[${index}].fields[${fieldIndex}]: некорректное поле.` };
      const allowed = ['text', 'textarea', 'number', 'color', 'select', 'toggle', 'range', 'resource', 'lines', 'numbers', 'table'];
      if (!allowed.includes(String(field.type))) return { ok: false, error: `components[${index}].fields[${fieldIndex}].type: допустимы ${allowed.join(', ')}.` };
      fields.push({
        key: field.key,
        label: typeof field.label === 'string' ? field.label : field.key,
        type: field.type as ExtensionComponent['fields'][number]['type'],
        ...(Array.isArray(field.options) ? { options: field.options.map(String) } : {}),
        ...(typeof field.min === 'number' ? { min: field.min } : {}),
        ...(typeof field.max === 'number' ? { max: field.max } : {}),
        ...(typeof field.step === 'number' ? { step: field.step } : {}),
      });
    }
    const adapterFields: Partial<ExtensionComponent> = {};
    if (typeof component.adapterId === 'string' && /^[a-z0-9][a-z0-9._-]{1,79}$/i.test(component.adapterId)) adapterFields.adapterId = component.adapterId;
    if (typeof component.adapterPackage === 'string' && /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i.test(component.adapterPackage)) adapterFields.adapterPackage = component.adapterPackage;
    if (typeof component.adapterExport === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(component.adapterExport)) adapterFields.adapterExport = component.adapterExport;
    if (typeof component.adapterRenderer === 'string' && /^[a-z0-9-]{1,32}$/.test(component.adapterRenderer)) adapterFields.adapterRenderer = component.adapterRenderer;
    cleanedComponents.push({
      kind,
      label: component.label.trim(),
      category: typeof component.category === 'string' && component.category.trim() ? component.category.trim() : 'Расширения',
      description: typeof component.description === 'string' ? component.description : '',
      tags: Array.isArray(component.tags) ? component.tags.map(String) : [],
      glyph: typeof component.glyph === 'string' && component.glyph ? component.glyph.slice(0, 3) : '◈',
      defaultSize: [Math.max(8, Math.min(4000, Number(defaultSize[0]) || 180)), Math.max(8, Math.min(4000, Number(defaultSize[1]) || 48))],
      baseKind,
      ...(component.container === true ? { container: true } : {}),
      ...(Array.isArray(component.keywords) ? { keywords: component.keywords.map(String) } : {}),
      ...adapterFields,
      defaults: isPlainObject(component.defaults) ? (component.defaults as Partial<NodeProps>) : {},
      fields,
    });
  }
  const knownBaseKinds = ['Button', 'Label', 'Text', 'Icon', 'Image', 'Divider', 'Badge', 'Avatar', 'Input', 'TextArea', 'Checkbox', 'RadioButton', 'Switch', 'Slider', 'ProgressBar', 'Dropdown', 'Rating', 'Form', 'Container', 'Card', 'Panel', 'ScrollView', 'Group', 'Tabs', 'Menu', 'NavigationBar', 'Breadcrumbs', 'Stepper', 'Accordion', 'Dialog', 'List', 'Table', 'DataGrid', 'Chart', 'PieChart', 'Calendar', 'Video', 'Audio'];
  for (const component of cleanedComponents) {
    if (!knownBaseKinds.includes(component.baseKind)) return { ok: false, error: `Компонент ${component.kind}: baseKind «${component.baseKind}» не поддерживается Tauri Studio ${APP_VERSION}.` };
  }
  return {
    ok: true,
    package: {
      id, name: name.trim(), version, description: typeof description === 'string' ? description : '', author: typeof author === 'string' ? author : 'Неизвестный автор',
      minStudioVersion, dependencies: Array.isArray(dependencies) ? dependencies.map(String) : [], tags: Array.isArray(tags) ? tags.map(String) : [],
      ...(typeof raw.homepage === 'string' ? { homepage: raw.homepage } : {}),
      ...(npmPackages.length ? { npmPackages } : {}),
      components: cleanedComponents,
    },
  };
}

/** Install a catalog or uploaded package after compatibility checks. */
export async function installExtensionPackage(pkg: ExtensionPackage, installed: InstalledExtension[], options: ExtensionValidationOptions = {}): Promise<{ ok: true; extension: InstalledExtension } | { ok: false; error: string }> {
  const config = validationOptions(options);
  const validated = validateExtensionManifest(pkg, options);
  if (!validated.ok) return validated;
  const candidate = validated.package;
  if (config.checkDependencies) {
    for (const dependency of candidate.dependencies) {
      if (!installed.some((extension) => extension.id === dependency)) {
        return { ok: false, error: `Сначала установите зависимость «${dependency}».` };
      }
    }
  }
  const builtInKinds = new Set(['Button', 'Label', 'Text', 'Icon', 'Image', 'Divider', 'Badge', 'Avatar', 'Input', 'TextArea', 'Checkbox', 'RadioButton', 'Switch', 'Slider', 'ProgressBar', 'Dropdown', 'Rating', 'Form', 'Container', 'Card', 'Panel', 'ScrollView', 'Group', 'Tabs', 'Menu', 'NavigationBar', 'Breadcrumbs', 'Stepper', 'Accordion', 'Dialog', 'List', 'Table', 'DataGrid', 'Chart', 'PieChart', 'Calendar', 'Video', 'Audio']);
  const usedKinds = new Map<string, string>();
  for (const extension of installed) if (extension.id !== candidate.id) for (const component of extension.components) usedKinds.set(component.kind, extension.name);
  if (config.checkConflicts) {
    for (const component of candidate.components) {
      if (builtInKinds.has(component.kind)) return { ok: false, error: `Компонент ${component.kind} конфликтует со встроенным компонентом Tauri Studio.` };
      if (usedKinds.has(component.kind)) return { ok: false, error: `Компонент ${component.kind} уже предоставляется расширением «${usedKinds.get(component.kind)}».` };
    }
  }
  const manifest = { id: candidate.id, name: candidate.name, version: candidate.version, minStudioVersion: candidate.minStudioVersion, dependencies: candidate.dependencies, npmPackages: candidate.npmPackages ?? [], components: candidate.components };
  const checksum = config.checkChecksum ? await sha256Hex(JSON.stringify(manifest)) : '';
  return {
    ok: true,
    extension: {
      id: candidate.id, name: candidate.name, version: candidate.version, description: candidate.description, author: candidate.author,
      installedAt: new Date().toISOString(), checksum, components: candidate.components,
      ...(candidate.npmPackages?.length ? { npmPackages: candidate.npmPackages } : {}),
    },
  };
}

export function extensionDependencyState(pkg: ExtensionPackage, installed: InstalledExtension[]): { ready: boolean; missing: string[]; reason?: string } {
  const missing = (pkg.dependencies ?? []).filter((dependency) => !installed.some((extension) => extension.id === dependency));
  if (compareSemver(APP_VERSION, pkg.minStudioVersion) < 0) return { ready: false, missing, reason: `Требуется Tauri Studio ${pkg.minStudioVersion}+` };
  if (missing.length) return { ready: false, missing, reason: `Нужны зависимости: ${missing.join(', ')}` };
  return { ready: true, missing };
}


/** Filter catalogue packages by tokens across names, descriptions, tags and components. */
export function filterExtensionCatalog(packages: ExtensionPackage[], query: string): ExtensionPackage[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return packages;
  return packages.filter((pkg) => {
    const haystack = [
      pkg.id,
      pkg.name,
      pkg.description,
      pkg.author,
      ...pkg.tags,
      ...pkg.components.flatMap((component) => [component.kind, component.label, component.category, component.description, ...component.tags]),
      ...(pkg.npmPackages ?? []).flatMap((item) => [item.name, item.version, item.importPath ?? '']),
    ].join(' ').toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

/* -------------------------------------------------------------------------- */
/*  Automatic library connection                                              */
/* -------------------------------------------------------------------------- */

export interface ExtensionInstallWithDependenciesResult {
  ok: true;
  extension: InstalledExtension;
  /** Newly installed or updated packages in dependency order (dependencies first). */
  added: InstalledExtension[];
  /** All project extensions after installation. */
  extensions: InstalledExtension[];
}

export interface AutoConnectOptions {
  /** Also connect every bundled catalogue package missing from the project. */
  includeCatalog?: boolean;
  /** Extension ids referenced by components on screens (restored from the catalogue if missing). */
  referencedExtensionIds?: string[];
  catalog?: ExtensionPackage[];
  validation?: ExtensionValidationOptions;
}

export interface AutoConnectResult {
  installed: InstalledExtension[];
  added: InstalledExtension[];
  errors: string[];
}

function catalogMapOf(catalog: ExtensionPackage[]): Map<string, ExtensionPackage> {
  return new Map(catalog.map((pkg) => [pkg.id, pkg]));
}

async function resolveAndInstall(
  pkg: ExtensionPackage,
  installedMap: Map<string, InstalledExtension>,
  catalogMap: Map<string, ExtensionPackage>,
  options: ExtensionValidationOptions,
  config: Required<ExtensionValidationOptions>,
  stack: string[],
  added: InstalledExtension[],
): Promise<string | null> {
  if (stack.includes(pkg.id)) {
    return `Циклическая зависимость расширений: ${[...stack, pkg.id].join(' → ')}.`;
  }
  if (config.checkDependencies) {
    for (const dependency of pkg.dependencies ?? []) {
      if (installedMap.has(dependency)) continue;
      const dependencyPackage = catalogMap.get(dependency);
      if (!dependencyPackage) {
        return `Не найдена зависимость «${dependency}» для «${pkg.id}» — установите её манифест вручную.`;
      }
      const dependencyError = await resolveAndInstall(
        dependencyPackage,
        installedMap,
        catalogMap,
        options,
        config,
        [...stack, pkg.id],
        added,
      );
      if (dependencyError) return dependencyError;
    }
  }
  const result = await installExtensionPackage(pkg, [...installedMap.values()], options);
  if (!result.ok) return result.error;
  installedMap.set(pkg.id, result.extension);
  const existingIndex = added.findIndex((item) => item.id === result.extension.id);
  if (existingIndex === -1) added.push(result.extension);
  else added[existingIndex] = result.extension;
  return null;
}

/**
 * Install a package and silently pull its missing dependencies from the local
 * catalogue first. A dependency that is not in the catalogue still fails with
 * a clear message — Studio never pretends a package was installed.
 */
export async function installExtensionWithDependencies(
  pkg: ExtensionPackage,
  installed: InstalledExtension[],
  options: ExtensionValidationOptions = {},
  catalog: ExtensionPackage[] = BUNDLED_EXTENSION_CATALOG,
): Promise<ExtensionInstallWithDependenciesResult | { ok: false; error: string }> {
  const config = validationOptions(options);
  const installedMap = new Map(installed.map((extension) => [extension.id, extension]));
  const added: InstalledExtension[] = [];
  const error = await resolveAndInstall(
    pkg,
    installedMap,
    catalogMapOf(catalog),
    options,
    config,
    [],
    added,
  );
  if (error) return { ok: false, error };
  const extension = installedMap.get(pkg.id);
  if (!extension) return { ok: false, error: `Расширение «${pkg.id}» не было установлено.` };
  return { ok: true, extension, added, extensions: [...installedMap.values()] };
}

/** Whether a package can be installed by resolving its missing dependencies from the catalogue. */
export function extensionInstallReadiness(
  pkg: ExtensionPackage,
  installed: InstalledExtension[],
  options: ExtensionValidationOptions = {},
  catalog: ExtensionPackage[] = BUNDLED_EXTENSION_CATALOG,
): { ready: boolean; missing: string[]; autoResolved: string[]; reason?: string } {
  const state = extensionDependencyState(pkg, installed);
  if (state.ready) return { ready: true, missing: [], autoResolved: [] };
  if (state.reason && !state.missing.length) return { ready: false, missing: [], autoResolved: [], reason: state.reason };
  const config = validationOptions(options);
  if (!config.checkDependencies) return { ready: true, missing: state.missing, autoResolved: [] };
  const catalogIds = new Set(catalog.map((item) => item.id));
  const unresolvable = state.missing.filter((id) => !catalogIds.has(id));
  if (unresolvable.length) {
    return {
      ready: false,
      missing: state.missing,
      autoResolved: state.missing.filter((id) => catalogIds.has(id)),
      reason: `Нет в каталоге: ${unresolvable.join(', ')} — установите манифест зависимости вручную.`,
    };
  }
  return { ready: true, missing: state.missing, autoResolved: state.missing };
}

/**
 * Automatically picks up library elements:
 * - connects bundled catalogue libraries when `includeCatalog` is set (new project);
 * - restores packages referenced by components on screens;
 * - installs missing dependencies of already connected catalogue packages.
 * Already installed packages are never overwritten, so a deliberate uninstall
 * stays respected when an existing project is reopened.
 */
export async function autoConnectExtensions(
  installed: InstalledExtension[],
  options: AutoConnectOptions = {},
): Promise<AutoConnectResult> {
  const catalog = options.catalog ?? BUNDLED_EXTENSION_CATALOG;
  const validation = options.validation ?? {};
  const config = validationOptions(validation);
  const catalogMap = catalogMapOf(catalog);
  const installedMap = new Map(installed.map((extension) => [extension.id, extension]));
  const added: InstalledExtension[] = [];
  const errors: string[] = [];

  const installMissingPackage = async (id: string) => {
    if (installedMap.has(id)) return;
    const pkg = catalogMap.get(id);
    if (!pkg) return;
    const error = await resolveAndInstall(pkg, installedMap, catalogMap, validation, config, [], added);
    if (error) errors.push(`${pkg.name}: ${error}`);
  };

  // 1. Missing dependencies of already installed catalogue packages.
  for (const id of [...installedMap.keys()]) {
    const pkg = catalogMap.get(id);
    if (!pkg) continue;
    for (const dependency of pkg.dependencies ?? []) {
      await installMissingPackage(dependency);
    }
  }

  // 2. Packages referenced by components on project screens.
  for (const id of options.referencedExtensionIds ?? []) {
    if (installedMap.has(id)) continue;
    if (!catalogMap.has(id)) {
      errors.push(`Компоненты расширения «${id}» есть в проекте, но самого расширения нет в каталоге — установите его манифест вручную.`);
      continue;
    }
    await installMissingPackage(id);
  }

  // 3. Bundled catalogue libraries for a new project.
  if (options.includeCatalog) {
    for (const pkg of catalog) {
      await installMissingPackage(pkg.id);
    }
  }

  return { installed: [...installedMap.values()], added, errors };
}
