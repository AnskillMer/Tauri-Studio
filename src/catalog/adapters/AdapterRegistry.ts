/**
 * Реестр адаптеров компонентов.
 *
 * Встроенные адаптеры (lucide-react, recharts) описаны в builtinAdapters.ts.
 * Пользовательские адаптеры можно импортировать из JSON: они проходят строгую
 * валидацию и могут использовать только базовый рендер Studio (без генерации
 * произвольного кода). Установка адаптера превращает его в декларативное
 * расширение проекта — компоненты появляются в палитре и на холсте.
 */
import {
  APP_VERSION,
  defaultProps,
  type ExtensionComponent,
  type ExtensionField,
  type InstalledExtension,
  type NodeProps,
} from '../../studio/model';
import { installExtensionPackage } from '../../studio/extensions';
import type { ExtensionPackage } from '../../studio/extensions';
import type {
  AdapterComponentSpec,
  AdapterEvent,
  AdapterProp,
  CatalogItem,
  CatalogTechnology,
  ComponentAdapter,
} from '../types';
import { loadCatalogUiState, saveCatalogUiState } from '../cache/cache';
import { BUILTIN_ADAPTERS } from './builtinAdapters';

const KNOWN_BASE_KINDS = new Set([
  'Button', 'Label', 'Text', 'Icon', 'Image', 'Divider', 'Badge', 'Avatar', 'Input', 'TextArea', 'Checkbox', 'RadioButton', 'Switch', 'Slider', 'ProgressBar', 'Dropdown', 'Rating', 'Form', 'Container', 'Card', 'Panel', 'ScrollView', 'Group', 'Tabs', 'Menu', 'NavigationBar', 'Breadcrumbs', 'Stepper', 'Accordion', 'Dialog', 'List', 'Table', 'DataGrid', 'Chart', 'PieChart', 'Calendar', 'Video', 'Audio',
]);
const PROP_TYPES = ['text', 'textarea', 'number', 'color', 'select', 'toggle', 'range', 'lines', 'numbers', 'table'];
const EVENT_TYPES = ['onClick', 'onHover', 'onChange', 'onOpen', 'onClose', 'onTimer'];
const STANDARD_KEYS = new Set(Object.keys(defaultProps()));

const group = (value: unknown): Record<string, unknown> => value as Record<string, unknown>;
const NESTED_GROUPS: Record<string, () => Record<string, unknown>> = {
  fill: () => group(defaultProps().fill),
  border: () => group(defaultProps().border),
  radius: () => group(defaultProps().radius),
  padding: () => group(defaultProps().padding),
  margin: () => group(defaultProps().margin),
  shadow: () => group(defaultProps().shadow),
  glow: () => group(defaultProps().glow),
  typography: () => group(defaultProps().typography),
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasUnsafeKeys(value: unknown, depth = 0): boolean {
  if (depth > 8) return true;
  if (Array.isArray(value)) return value.some((item) => hasUnsafeKeys(item, depth + 1));
  if (!isPlainObject(value)) return false;
  return Object.entries(value).some(([key, item]) => ['__proto__', 'prototype', 'constructor'].includes(key) || hasUnsafeKeys(item, depth + 1));
}

function deepMerge(base: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const existing = result[key];
    if (isPlainObject(value) && isPlainObject(existing)) result[key] = deepMerge(existing, value);
    else result[key] = value;
  }
  return result;
}

function setDotted(target: Record<string, unknown>, key: string, value: unknown): void {
  if (!key.includes('.')) {
    target[key] = value;
    return;
  }
  const [group, child] = key.split('.');
  const current = isPlainObject(target[group]) ? (target[group] as Record<string, unknown>) : {};
  target[group] = { ...current, [child]: value };
}

/** Строит валидные значения defaults для ExtensionComponent из описания адаптера. */
function buildExtensionDefaults(spec: AdapterComponentSpec): Partial<NodeProps> {
  const raw: Record<string, unknown> = {};
  if (isPlainObject(spec.defaults)) {
    for (const [key, value] of Object.entries(spec.defaults)) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
      raw[key] = value;
    }
  }
  for (const prop of spec.props) {
    if (prop.defaultValue === undefined) continue;
    setDotted(raw, prop.key, prop.defaultValue);
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    const group = NESTED_GROUPS[key];
    if (group && isPlainObject(value)) {
      result[key] = deepMerge(group(), value);
    } else if (key.includes('.')) {
      setDotted(result, key, value);
    } else {
      result[key] = value;
    }
  }
  // Для полей с точкой (например typography.color) гарантируем полный объект группы.
  for (const key of Object.keys(result)) {
    const group = NESTED_GROUPS[key];
    if (group && isPlainObject(result[key])) result[key] = deepMerge(group(), result[key] as Record<string, unknown>);
  }
  return result as Partial<NodeProps>;
}

function propToField(prop: AdapterProp): ExtensionField {
  const field: ExtensionField = {
    key: prop.key,
    label: prop.label || prop.key,
    type: prop.type as ExtensionField['type'],
  };
  if (prop.type === 'select' && Array.isArray(prop.options)) field.options = prop.options.map(String);
  if (typeof prop.min === 'number') field.min = prop.min;
  if (typeof prop.max === 'number') field.max = prop.max;
  if (typeof prop.step === 'number') field.step = prop.step;
  return field;
}

/** Преобразует адаптер в декларативное расширение проекта. */
export function adapterToExtensionPackage(adapter: ComponentAdapter): ExtensionPackage {
  const components: ExtensionComponent[] = adapter.components.map((spec) => {
    const external = spec.canvas.render === 'external';
    return {
      kind: spec.kind,
      label: spec.label,
      category: spec.category || 'Компоненты каталога',
      description: spec.description,
      tags: spec.tags ?? [],
      keywords: [adapter.name, 'адаптер', ...(spec.tags ?? [])],
      glyph: spec.glyph || '◈',
      defaultSize: spec.canvas.defaultSize,
      baseKind: spec.canvas.baseKind || 'Container',
      ...(spec.canvas.container ? { container: true } : {}),
      defaults: buildExtensionDefaults(spec),
      fields: spec.props.map(propToField),
      adapterId: adapter.id,
      ...(external && adapter.npmPackage ? { adapterPackage: adapter.npmPackage.name } : {}),
      ...(external && spec.libraryExport ? { adapterExport: spec.libraryExport } : {}),
      ...(external && adapter.externalRenderer ? { adapterRenderer: adapter.externalRenderer } : {}),
    };
  });
  return {
    id: `studio.adapter.${adapter.id}`,
    name: `${adapter.name} · адаптер`,
    version: adapter.version,
    description: adapter.description,
    author: adapter.author || 'Сообщество',
    minStudioVersion: '0.1.0',
    dependencies: [],
    tags: ['adapter', 'адаптер', adapter.id, ...(adapter.custom ? ['custom'] : [])],
    homepage: adapter.homepage,
    components,
    ...(adapter.npmPackage ? { npmPackages: [{ name: adapter.npmPackage.name, version: adapter.npmPackage.version }] } : {}),
    bundled: !adapter.custom,
  };
}

/** Преобразует адаптеры в элементы каталога для раздела Components. */
export function adapterToCatalogItems(adapter: ComponentAdapter): CatalogItem[] {
  const first = adapter.components[0];
  const technologies: CatalogTechnology[] = ['npm', 'react', 'typescript'];
  if (adapter.id === 'lucide-react') technologies.push('tauri');
  return [{
    id: `adapter:${adapter.id}`,
    name: adapter.id,
    title: adapter.name,
    description: adapter.description,
    kind: 'adapter',
    source: 'adapter',
    version: adapter.version,
    license: adapter.custom ? undefined : adapter.id === 'recharts' ? 'MIT' : 'ISC',
    homepage: adapter.homepage,
    documentation: adapter.documentation,
    keywords: [
      ...new Set(adapter.components.flatMap((component) => [component.kind, component.label, ...(component.tags ?? [])])),
      'адаптер', 'компоненты', 'adapter',
    ],
    categories: [...new Set(adapter.components.map((component) => component.category.split('·').pop()?.trim() || component.category))],
    technologies,
    publisher: adapter.author,
    raw: {
      adapter,
      custom: Boolean(adapter.custom),
      ...(adapter.npmPackage ? { npmPackage: adapter.npmPackage } : {}),
    },
  }];
}

export type CustomAdapterValidation =
  | { ok: true; adapter: ComponentAdapter }
  | { ok: false; error: string };

/** Валидирует пользовательский JSON-адаптер. Разрешён только базовый рендер. */
export function validateCustomAdapter(raw: unknown): CustomAdapterValidation {
  if (!isPlainObject(raw)) return { ok: false, error: 'Адаптер должен быть JSON-объектом.' };
  if (hasUnsafeKeys(raw)) return { ok: false, error: 'Адаптер содержит недопустимые ключи (__proto__, prototype, constructor).' };
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(id)) return { ok: false, error: 'id адаптера: строчные латинские буквы, цифры, точка, дефис; длина 3–64.' };
  if (BUILTIN_ADAPTERS.some((adapter) => adapter.id === id)) return { ok: false, error: `Адаптер с id «${id}» уже встроен в Studio.` };
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return { ok: false, error: 'Не указано имя адаптера.' };
  const version = typeof raw.version === 'string' ? raw.version.trim() : '';
  if (!/^\d+\.\d+\.\d+$/.test(version)) return { ok: false, error: 'Версия адаптера должна быть в формате SemVer (например 1.0.0).' };
  if (!Array.isArray(raw.components) || raw.components.length === 0) return { ok: false, error: 'Адаптер должен содержать хотя бы один компонент.' };
  if (raw.components.length > 32) return { ok: false, error: 'Адаптер может содержать не более 32 компонентов.' };
  let npmPackage: ComponentAdapter['npmPackage'];
  if (raw.npmPackage !== undefined) {
    if (!isPlainObject(raw.npmPackage)) return { ok: false, error: 'npmPackage должен быть объектом { name, version }.' };
    const pkgName = typeof raw.npmPackage.name === 'string' ? raw.npmPackage.name.trim() : '';
    const pkgVersion = typeof raw.npmPackage.version === 'string' ? raw.npmPackage.version.trim() : '';
    if (!/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/.test(pkgName)) return { ok: false, error: 'npmPackage.name: некорректное имя npm-пакета.' };
    if (!/^[A-Za-z0-9*^~<>=|.+ -]{1,64}$/.test(pkgVersion)) return { ok: false, error: 'npmPackage.version: некорректный диапазон версий.' };
    npmPackage = { name: pkgName, version: pkgVersion };
  }
  const kinds = new Set<string>();
  const components: AdapterComponentSpec[] = [];
  for (const [index, entry] of raw.components.entries()) {
    if (!isPlainObject(entry)) return { ok: false, error: `components[${index}]: ожидается объект.` };
    const kind = typeof entry.kind === 'string' ? entry.kind : '';
    if (!/^[A-Z][A-Za-z0-9]{1,47}$/.test(kind)) return { ok: false, error: `components[${index}].kind: имя должно начинаться с заглавной латинской буквы (2–48 символов, буквы и цифры).` };
    if (kinds.has(kind)) return { ok: false, error: `Компонент ${kind} объявлен дважды.` };
    kinds.add(kind);
    const label = typeof entry.label === 'string' ? entry.label.trim() : '';
    if (!label) return { ok: false, error: `components[${index}].label не указан.` };
    if (!isPlainObject(entry.canvas)) return { ok: false, error: `components[${index}].canvas не указан.` };
    if (entry.canvas.render !== 'base') {
      return { ok: false, error: `components[${index}].canvas.render: пользовательские адаптеры поддерживают только режим "base" (базовый рендерер Studio). Внешний рендер доступен только встроенным адаптерам.` };
    }
    const baseKind = typeof entry.canvas.baseKind === 'string' ? entry.canvas.baseKind : 'Container';
    if (!KNOWN_BASE_KINDS.has(baseKind)) return { ok: false, error: `components[${index}].canvas.baseKind «${baseKind}» не поддерживается Studio.` };
    const defaultSizeRaw = Array.isArray(entry.canvas.defaultSize) ? entry.canvas.defaultSize : [200, 80];
    const defaultSize: [number, number] = [
      Math.max(8, Math.min(4000, Number(defaultSizeRaw[0]) || 200)),
      Math.max(8, Math.min(4000, Number(defaultSizeRaw[1]) || 80)),
    ];
    const propsRaw = Array.isArray(entry.props) ? entry.props : [];
    const props: AdapterProp[] = [];
    for (const [propIndex, prop] of propsRaw.entries()) {
      if (!isPlainObject(prop)) return { ok: false, error: `components[${index}].props[${propIndex}]: ожидается объект.` };
      const key = typeof prop.key === 'string' ? prop.key.trim() : '';
      const root = key.includes('.') ? key.split('.')[0] : key;
      if (!key || !(STANDARD_KEYS.has(key) || (key.includes('.') && STANDARD_KEYS.has(root)))) {
        return { ok: false, error: `components[${index}].props[${propIndex}].key «${key}»: поддерживаются только стандартные поля компонентов Studio (text, items, values, columns, rows, typography.color и т.п.).` };
      }
      if (props.some((item) => item.key === key)) return { ok: false, error: `components[${index}].props: поле ${key} объявлено дважды.` };
      if (!PROP_TYPES.includes(String(prop.type))) return { ok: false, error: `components[${index}].props[${propIndex}].type: допустимы ${PROP_TYPES.join(', ')}.` };
      const clean: AdapterProp = { key, label: typeof prop.label === 'string' && prop.label.trim() ? prop.label.trim() : key, type: prop.type as AdapterProp['type'] };
      if (prop.type === 'select' && Array.isArray(prop.options)) clean.options = prop.options.map(String);
      if (typeof prop.min === 'number') clean.min = prop.min;
      if (typeof prop.max === 'number') clean.max = prop.max;
      if (typeof prop.step === 'number') clean.step = prop.step;
      if (['string', 'number', 'boolean'].includes(typeof prop.defaultValue)) clean.defaultValue = prop.defaultValue as string | number | boolean;
      props.push(clean);
    }
    const eventsRaw = Array.isArray(entry.events) ? entry.events : [];
    const events: AdapterEvent[] = [];
    for (const event of eventsRaw) {
      if (!isPlainObject(event) || !EVENT_TYPES.includes(String(event.event))) continue;
      events.push({
        event: event.event as AdapterEvent['event'],
        label: typeof event.label === 'string' ? event.label : String(event.event),
      });
    }
    if (entry.defaults !== undefined && !isPlainObject(entry.defaults)) return { ok: false, error: `components[${index}].defaults должен быть объектом.` };
    components.push({
      kind,
      label,
      category: typeof entry.category === 'string' && entry.category.trim() ? entry.category.trim() : 'Компоненты адаптера',
      description: typeof entry.description === 'string' ? entry.description : '',
      tags: Array.isArray(entry.tags) ? entry.tags.map(String) : [],
      glyph: typeof entry.glyph === 'string' && entry.glyph ? entry.glyph.slice(0, 3) : '◈',
      props,
      events,
      canvas: { render: 'base', baseKind, resizable: entry.canvas.resizable !== false, container: entry.canvas.container === true, defaultSize },
      defaults: isPlainObject(entry.defaults) ? entry.defaults : undefined,
    });
  }
  return {
    ok: true,
    adapter: {
      id,
      name,
      version,
      description: typeof raw.description === 'string' ? raw.description : '',
      author: typeof raw.author === 'string' && raw.author.trim() ? raw.author.trim() : 'Пользователь',
      custom: true,
      components,
      ...(npmPackage ? { npmPackage } : {}),
      ...(typeof raw.homepage === 'string' ? { homepage: raw.homepage } : {}),
      ...(typeof raw.documentation === 'string' ? { documentation: raw.documentation } : {}),
    },
  };
}

export class AdapterRegistry {
  constructor(private readonly useStorage = true) {}

  private customAdapters(): ComponentAdapter[] {
    if (!this.useStorage) return [];
    const state = loadCatalogUiState();
    const result: ComponentAdapter[] = [];
    for (const raw of state.customAdapters) {
      const validated = validateCustomAdapter(raw);
      if (validated.ok) result.push(validated.adapter);
    }
    return result;
  }

  private persistCustom(adapters: ComponentAdapter[]): void {
    if (!this.useStorage) return;
    const state = loadCatalogUiState();
    saveCatalogUiState({ ...state, customAdapters: adapters });
  }

  list(): ComponentAdapter[] {
    return [...BUILTIN_ADAPTERS, ...this.customAdapters()];
  }

  get(id: string): ComponentAdapter | null {
    return this.list().find((adapter) => adapter.id === id) ?? null;
  }

  /** Регистрирует пользовательский адаптер в локальном хранилище. */
  registerCustom(raw: unknown): CustomAdapterValidation {
    const validated = validateCustomAdapter(raw);
    if (!validated.ok) return validated;
    const existing = this.customAdapters().filter((adapter) => adapter.id !== validated.adapter.id);
    this.persistCustom([...existing, validated.adapter]);
    return validated;
  }

  removeCustom(id: string): boolean {
    const current = this.customAdapters();
    const next = current.filter((adapter) => adapter.id !== id);
    if (next.length === current.length) return false;
    this.persistCustom(next);
    return true;
  }

  /** Установленный адаптер представлен декларативным расширением проекта. */
  async install(adapter: ComponentAdapter, installed: InstalledExtension[]): Promise<{ ok: true; extension: InstalledExtension } | { ok: false; error: string }> {
    const pkg = adapterToExtensionPackage(adapter);
    const result = await installExtensionPackage(pkg, installed, {
      checkVersion: true,
      checkDependencies: true,
      checkConflicts: true,
      checkDangerousKeys: true,
      checkChecksum: true,
    });
    if (!result.ok) return result;
    return { ok: true, extension: { ...result.extension, adapterId: adapter.id } as InstalledExtension & { adapterId: string } };
  }

  isInstalled(adapterId: string, extensions: InstalledExtension[]): InstalledExtension | null {
    return extensions.find((extension) =>
      extension.id === `studio.adapter.${adapterId}` || extension.components.some((component) => component.adapterId === adapterId),
    ) ?? null;
  }

  catalogItems(): CatalogItem[] {
    return this.list().flatMap(adapterToCatalogItems);
  }
}

export const adapterRegistry = new AdapterRegistry();

export { APP_VERSION };
