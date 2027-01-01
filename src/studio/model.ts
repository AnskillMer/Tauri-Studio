/**
 * Tauri Studio 0.1.0 — domain model.
 * Every editor panel, the preview runtime, the persistence layer and the code
 * generator consume this single project shape. The file is intentionally free
 * of React and DOM dependencies so it can be reused by tooling and tests.
 */

import { normalizeNpmPackageList, type NpmPackageRequirement } from './npmPackages';

export const APP_VERSION = '0.1.0' as const;
export const PROJECT_FORMAT = 'tauri-studio' as const;

export type DeviceTarget = 'desktop' | 'mobile';
export type ScreenType = 'screen' | 'window';
export type FillType = 'none' | 'solid' | 'linear' | 'radial';
export type BorderLineStyle = 'solid' | 'dashed' | 'dotted';

export interface GradientStop {
  id: string;
  color: string;
  position: number;
}

export interface FillStyle {
  type: FillType;
  color: string;
  stops: GradientStop[];
  angle: number;
}

export interface BorderStyle {
  width: number;
  color: string;
  style: BorderLineStyle;
  useSides: boolean;
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface CornerRadius {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
  linked: boolean;
}

export interface EdgeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
  linked: boolean;
}

export interface ShadowStyle {
  enabled: boolean;
  x: number;
  y: number;
  blur: number;
  spread: number;
  color: string;
  inset: boolean;
}

export interface Typography {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  textAlign: 'left' | 'center' | 'right';
  verticalAlign: 'top' | 'center' | 'bottom';
  lineHeight: number;
  letterSpacing: number;
  italic: boolean;
  underline: boolean;
  uppercase: boolean;
}

/**
 * A superset of properties used by the built-in and extension components.
 * A component simply ignores fields that are not applicable to it.
 */
export interface NodeProps {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
  visible: boolean;
  overflow: 'hidden' | 'visible';
  fill: FillStyle;
  border: BorderStyle;
  radius: CornerRadius;
  padding: EdgeInsets;
  margin: EdgeInsets;
  shadow: ShadowStyle;
  glow: { enabled: boolean; color: string; blur: number };
  blur: number;
  typography: Typography;
  // Content / behaviour fields. Optional because not every component uses them.
  text: string;
  placeholder: string;
  value: string | number | boolean;
  checked: boolean;
  disabled: boolean;
  items: string[];
  options: string[];
  values: number[];
  columns: string[];
  rows: string[][];
  min: number;
  max: number;
  step: number;
  resourceId: string;
  src: string;
  alt: string;
  iconName: string;
  level: 'h1' | 'h2' | 'h3';
  activeIndex: number;
  variant: 'primary' | 'secondary' | 'ghost';
  duration: number;
  autoplay: boolean;
  controls: boolean;
  loop: boolean;
}

export interface SceneNode {
  id: string;
  kind: string;
  name: string;
  parentId: string | null;
  props: NodeProps;
  /** Extension-defined extra props are kept separately and preserved on round-trips. */
  extra?: Record<string, string | number | boolean>;
}

export interface Screen {
  id: string;
  name: string;
  type: ScreenType;
  description: string;
  background: FillStyle;
  nodes: SceneNode[];
}

export interface Resource {
  id: string;
  name: string;
  mime: string;
  size: number;
  folder: string;
  dataUrl?: string;
  createdAt: string;
}

export interface ProjectVariable {
  name: string;
  type: 'string' | 'number' | 'boolean';
  initial: string | number | boolean;
  description?: string;
}

export type ConditionOperator = '==' | '!=' | '>' | '<' | '>=' | '<=' | 'contains';

export interface LogicCondition {
  variable: string;
  operator: ConditionOperator;
  value: string;
}

export type LogicAction =
  | { id: string; type: 'alert'; message: string }
  | { id: string; type: 'setText'; targetId: string; value: string }
  | { id: string; type: 'setVisible'; targetId: string; mode: 'show' | 'hide' | 'toggle' }
  | {
      id: string;
      type: 'setProperty';
      targetId: string;
      property: 'opacity' | 'rotation' | 'x' | 'y' | 'width' | 'height' | 'fillColor';
      value: string;
    }
  | { id: string; type: 'navigate'; screenId: string }
  | { id: string; type: 'goBack' }
  | { id: string; type: 'setVariable'; name: string; value: string }
  | { id: string; type: 'math'; name: string; operator: '+' | '-' | '*' | '/' | '%' | '='; value: string }
  | { id: string; type: 'toggleChecked'; targetId: string }
  | { id: string; type: 'wait'; ms: number }
  | { id: string; type: 'log'; message: string };

export interface LogicBlock {
  id: string;
  condition: LogicCondition | null;
  actions: LogicAction[];
}

export type EventType = 'onClick' | 'onHover' | 'onChange' | 'onOpen' | 'onClose' | 'onTimer';

export interface LogicRule {
  id: string;
  name: string;
  enabled: boolean;
  /** Node id, or `screen:<id>` for screen events. */
  sourceId: string;
  event: EventType;
  timerMs?: number;
  condition: LogicCondition | null;
  blocks: LogicBlock[];
}

/* -------------------------------------------------------------------------- */
/*  Block logic graph: visual logic assembled from connected blocks            */
/* -------------------------------------------------------------------------- */

export type LogicBlockNodeKind = 'event' | 'condition' | 'action';
export type LogicBlockPort = 'flow' | 'true' | 'false';

export interface LogicBlockNode {
  id: string;
  kind: LogicBlockNodeKind;
  x: number;
  y: number;
  /** Event blocks: node id, or `screen:<id>` for screen events. */
  sourceId?: string;
  event?: EventType;
  timerMs?: number;
  condition?: LogicCondition | null;
  action?: LogicAction;
}

export interface LogicWire {
  id: string;
  from: string;
  fromPort: LogicBlockPort;
  to: string;
}

export interface LogicGraph {
  nodes: LogicBlockNode[];
  wires: LogicWire[];
}

export interface InstalledExtension {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  installedAt: string;
  checksum: string;
  components: ExtensionComponent[];
  /** npm packages installed into the generated project by this library. */
  npmPackages?: NpmPackageRequirement[];
}

export interface ExtensionComponent {
  kind: string;
  label: string;
  category: string;
  description: string;
  tags: string[];
  glyph: string;
  defaultSize: [number, number];
  baseKind: string;
  /** Extension components may opt into acting as containers for nesting. */
  container?: boolean;
  defaults: Partial<NodeProps>;
  fields: ExtensionField[];
  keywords?: string[];
  /** Адаптер каталога, через который установлен компонент (если есть). */
  adapterId?: string;
  /** npm-пакет библиотеки для внешнего рендера компонента. */
  adapterPackage?: string;
  /** Имя экспорта библиотеки (например RechartsAreaChart). */
  adapterExport?: string;
  /** Встроенный генератор обёртки внешнего компонента. */
  adapterRenderer?: string;
}

/** Зависимость Rust-крейта, устанавливаемая каталогом в Cargo.toml. */
export interface CargoDependency {
  name: string;
  version: string;
  features?: string[];
  permissions?: string[];
  /** Модуль инициализации плагина Tauri, например tauri_plugin_fs. */
  pluginInit?: string;
}

export interface ExtensionField {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'color' | 'select' | 'toggle' | 'range' | 'resource' | 'lines' | 'numbers' | 'table';
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
}

export interface ProjectSettings {
  identifier: string;
  appVersion: string;
  author: string;
  desktop: { width: number; height: number };
  mobile: { width: number; height: number };
  accent: string;
  customCss: string;
}

export interface Project {
  format: typeof PROJECT_FORMAT;
  version: typeof APP_VERSION;
  id: string;
  name: string;
  description: string;
  target: DeviceTarget;
  createdAt: string;
  updatedAt: string;
  settings: ProjectSettings;
  screens: Screen[];
  startScreenId: string;
  resources: Resource[];
  variables: ProjectVariable[];
  logic: LogicRule[];
  /** Block logic: events, conditions and actions joined by wires. */
  logicGraph: LogicGraph;
  extensions: InstalledExtension[];
  /** Registry npm packages requested by the user for the generated project. */
  npmPackages: NpmPackageRequirement[];
  /** Rust-крейты и Tauri-плагины, добавленные в Cargo.toml через каталог. */
  cargoDependencies: CargoDependency[];
}

/* -------------------------------------------------------------------------- */
/*  Identity and defaults                                                      */
/* -------------------------------------------------------------------------- */

let sequence = 0;
export function uid(prefix: string): string {
  sequence += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${sequence.toString(36)}${random}`;
}

export const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

export const isHexColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{3,8}$/i.test(value);

export function rgba(hex: string, alpha: number): string {
  const normalized = isHexColor(hex) ? hex : '#000000';
  let r = 0;
  let g = 0;
  let b = 0;
  if (normalized.length === 4) {
    r = parseInt(normalized[1] + normalized[1], 16);
    g = parseInt(normalized[2] + normalized[2], 16);
    b = parseInt(normalized[3] + normalized[3], 16);
  } else {
    r = parseInt(normalized.slice(1, 3), 16);
    g = parseInt(normalized.slice(3, 5), 16);
    b = parseInt(normalized.slice(5, 7), 16);
  }
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

export function defaultFill(color = '#7c6cff'): FillStyle {
  return {
    type: 'solid',
    color,
    stops: [
      { id: uid('stop'), color, position: 0 },
      { id: uid('stop'), color: '#22d3ee', position: 100 },
    ],
    angle: 135,
  };
}

export function defaultTypography(overrides: Partial<Typography> = {}): Typography {
  return {
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: 14,
    fontWeight: 500,
    color: '#f4f5fb',
    textAlign: 'left',
    verticalAlign: 'center',
    lineHeight: 1.4,
    letterSpacing: 0,
    italic: false,
    underline: false,
    uppercase: false,
    ...overrides,
  };
}

export function defaultProps(overrides: Partial<NodeProps> = {}): NodeProps {
  return {
    x: 40,
    y: 40,
    width: 180,
    height: 44,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    opacity: 100,
    visible: true,
    overflow: 'hidden',
    fill: defaultFill(),
    border: { width: 0, color: '#3b4055', style: 'solid', useSides: false, top: 1, right: 1, bottom: 1, left: 1 },
    radius: { topLeft: 10, topRight: 10, bottomRight: 10, bottomLeft: 10, linked: true },
    padding: { top: 12, right: 16, bottom: 12, left: 16, linked: true },
    margin: { top: 0, right: 0, bottom: 0, left: 0, linked: true },
    shadow: { enabled: false, x: 0, y: 8, blur: 24, spread: 0, color: '#00000073', inset: false },
    glow: { enabled: false, color: '#7c6cff', blur: 24 },
    blur: 0,
    typography: defaultTypography(),
    text: '',
    placeholder: '',
    value: '',
    checked: false,
    disabled: false,
    items: ['Пункт 1', 'Пункт 2', 'Пункт 3'],
    options: ['Вариант 1', 'Вариант 2', 'Вариант 3'],
    values: [24, 42, 31, 58, 46],
    columns: ['Колонка 1', 'Колонка 2', 'Колонка 3'],
    rows: [
      ['Значение 1', 'Значение 2', 'Значение 3'],
      ['Значение 4', 'Значение 5', 'Значение 6'],
    ],
    min: 0,
    max: 100,
    step: 1,
    resourceId: '',
    src: '',
    alt: 'Изображение',
    iconName: 'Sparkles',
    level: 'h2',
    activeIndex: 0,
    variant: 'primary',
    duration: 30,
    autoplay: false,
    controls: true,
    loop: false,
    ...overrides,
  };
}

export function baseSceneNode(kind: string, overrides: Partial<NodeProps> = {}, name?: string, id?: string): SceneNode {
  return {
    id: id ?? uid('node'),
    kind,
    name: name ?? kind,
    parentId: null,
    props: defaultProps(overrides),
  };
}

export function createDefaultScreen(index = 1, name?: string): Screen {
  return {
    id: uid('screen'),
    name: name ?? (index === 1 ? 'Главный экран' : `Экран ${index}`),
    type: 'screen',
    description: '',
    background: { type: 'solid', color: '#0f111b', stops: [], angle: 135 },
    nodes: [],
  };
}

export function createEmptyProject(name = 'Новое приложение', target: DeviceTarget = 'desktop'): Project {
  const now = new Date().toISOString();
  const screen = createDefaultScreen(1);
  return {
    format: PROJECT_FORMAT,
    version: APP_VERSION,
    id: uid('project'),
    name,
    description: '',
    target,
    createdAt: now,
    updatedAt: now,
    settings: {
      identifier: 'com.example.tauri.app',
      appVersion: '0.1.0',
      author: '',
      desktop: { width: 1280, height: 800 },
      mobile: { width: 390, height: 844 },
      accent: '#7c6cff',
      customCss: '',
    },
    screens: [screen],
    startScreenId: screen.id,
    resources: [],
    variables: [{ name: 'counter', type: 'number', initial: 0, description: 'Пример переменной для условия или счётчика' }],
    logic: [],
    logicGraph: { nodes: [], wires: [] },
    extensions: [],
    npmPackages: [],
    cargoDependencies: [],
  };
}

/* -------------------------------------------------------------------------- */
/*  Lookup helpers                                                            */
/* -------------------------------------------------------------------------- */

export function getScreen(project: Project, screenId: string): Screen | undefined {
  return project.screens.find((screen) => screen.id === screenId);
}

export function findNode(project: Project, nodeId: string | null | undefined): { screen: Screen; node: SceneNode } | null {
  if (!nodeId) return null;
  for (const screen of project.screens) {
    const node = screen.nodes.find((candidate) => candidate.id === nodeId);
    if (node) return { screen, node };
  }
  return null;
}

export function deviceSize(project: Project, target: DeviceTarget = project.target): { width: number; height: number } {
  return target === 'mobile' ? project.settings.mobile : project.settings.desktop;
}

export function screenSize(project: Project, screen: Screen): { width: number; height: number } {
  return deviceSize(project, project.target);
}

export function nextNodeName(screen: Screen, kind: string, label: string): string {
  const used = new Set(screen.nodes.map((node) => node.name));
  for (let index = 1; index < 10000; index += 1) {
    const candidate = `${label} ${index}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${label} ${uid('n')}`;
}

export function makeDefaultScreenContent(screen: Screen, projectName = 'Приложение', target: DeviceTarget = 'desktop'): void {
  const isMobile = target === 'mobile';
  const padX = isMobile ? 28 : 74;
  const zeroRadius = { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0, linked: true };
  const plainFill = (): NodeProps['fill'] => ({ ...defaultFill('#00000000'), type: 'none' });

  const heading = baseSceneNode(
    'Text',
    {
      x: isMobile ? 28 : 72,
      y: isMobile ? 64 : 72,
      width: isMobile ? 334 : 560,
      height: isMobile ? 76 : 64,
      text: projectName,
      fill: plainFill(),
      radius: zeroRadius,
      typography: defaultTypography({ fontSize: isMobile ? 32 : 40, fontWeight: 800, lineHeight: 1.1, letterSpacing: -0.8 }),
    },
    'Заголовок',
  );
  const subtitle = baseSceneNode(
    'Text',
    {
      x: padX,
      y: isMobile ? 148 : 148,
      width: isMobile ? 334 : 520,
      height: isMobile ? 80 : 52,
      text: 'Соберите интерфейс перетаскиванием. Оживите его визуальной логикой и соберите под Desktop или Mobile.',
      fill: plainFill(),
      radius: zeroRadius,
      typography: defaultTypography({ fontSize: isMobile ? 15 : 16, fontWeight: 400, color: '#a6accd', lineHeight: 1.5 }),
    },
    'Описание',
  );
  const button = baseSceneNode(
    'Button',
    {
      x: padX,
      y: isMobile ? 244 : 232,
      width: 196,
      height: 48,
      text: 'Начать работу',
      fill: { ...defaultFill('#7c6cff'), type: 'linear', angle: 135, stops: [{ id: uid('stop'), color: '#7c6cff', position: 0 }, { id: uid('stop'), color: '#4f8cff', position: 100 }] },
      radius: { topLeft: 14, topRight: 14, bottomRight: 14, bottomLeft: 14, linked: true },
      shadow: { enabled: true, x: 0, y: 12, blur: 28, spread: -4, color: '#7c6cff80', inset: false },
      typography: defaultTypography({ fontSize: 15, fontWeight: 700 }),
    },
    'Основная кнопка',
  );
  const card = baseSceneNode(
    'Card',
    {
      x: padX,
      y: isMobile ? 318 : 324,
      width: isMobile ? 334 : 332,
      height: isMobile ? 182 : 168,
      fill: { ...defaultFill('#171a2b'), type: 'linear', angle: 145, stops: [{ id: uid('stop'), color: '#1b1f35', position: 0 }, { id: uid('stop'), color: '#121522', position: 100 }] },
      border: { width: 1, color: '#ffffff18', style: 'solid', useSides: false, top: 1, right: 1, bottom: 1, left: 1 },
      radius: { topLeft: 20, topRight: 20, bottomRight: 20, bottomLeft: 20, linked: true },
      padding: { top: 20, right: 20, bottom: 20, left: 20, linked: true },
      typography: defaultTypography({ fontSize: 15, fontWeight: 600 }),
      items: ['Готовый холст и сетка', 'Инспектор и иерархия', 'Логика без кода'],
      text: 'Что уже внутри',
    },
    'Карточка возможностей',
  );
  const hint = baseSceneNode(
    'Label',
    {
      x: padX,
      y: isMobile ? 524 : 526,
      width: isMobile ? 334 : 430,
      height: 36,
      text: 'Нажмите «Начать работу»: правило увеличит счётчик и откроет второй экран.',
      fill: plainFill(),
      radius: zeroRadius,
      padding: { top: 0, right: 0, bottom: 0, left: 0, linked: true },
      typography: defaultTypography({ fontSize: 12, fontWeight: 400, color: '#7f86a8' }),
    },
    'Подсказка',
  );
  screen.nodes.push(card, heading, subtitle, hint, button);
}

/** Adds the second demo screen, shown after the start button opens it. */
function addStarterSecondScreen(project: Project, target: DeviceTarget, counterText: string) {
  const isMobile = target === 'mobile';
  const padX = isMobile ? 28 : 74;
  const contentW = isMobile ? 334 : 560;
  const zeroRadius = { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0, linked: true };
  const plainFill = (): NodeProps['fill'] => ({ ...defaultFill('#00000000'), type: 'none' });

  const screen = createDefaultScreen(2, 'Второй экран');
  const heading = baseSceneNode(
    'Text',
    {
      x: padX,
      y: isMobile ? 72 : 120,
      width: contentW,
      height: isMobile ? 48 : 56,
      text: 'Готово!',
      fill: plainFill(),
      radius: zeroRadius,
      typography: defaultTypography({ fontSize: isMobile ? 32 : 40, fontWeight: 800, lineHeight: 1.1, letterSpacing: -0.8 }),
    },
    'Заголовок',
  );
  const description = baseSceneNode(
    'Text',
    {
      x: padX,
      y: isMobile ? 132 : 188,
      width: contentW,
      height: isMobile ? 84 : 52,
      text: 'Этот экран открыт правилом из раздела «Логика». Вернитесь назад и нажмите кнопку ещё раз — счётчик увеличится.',
      fill: plainFill(),
      radius: zeroRadius,
      typography: defaultTypography({ fontSize: 16, fontWeight: 400, color: '#a6accd', lineHeight: 1.5 }),
    },
    'Описание',
  );
  const counter = baseSceneNode(
    'Text',
    {
      x: padX,
      y: isMobile ? 236 : 264,
      width: contentW,
      height: 34,
      text: counterText,
      fill: plainFill(),
      radius: zeroRadius,
      typography: defaultTypography({ fontSize: 17, fontWeight: 700, lineHeight: 1.4 }),
    },
    'Счётчик нажатий',
  );
  const back = baseSceneNode(
    'Button',
    {
      x: padX,
      y: isMobile ? 298 : 326,
      width: 214,
      height: 46,
      text: 'Назад на главный',
      fill: { ...defaultFill('#1c2238'), type: 'linear', angle: 135, stops: [{ id: uid('stop'), color: '#242b48', position: 0 }, { id: uid('stop'), color: '#161b2c', position: 100 }] },
      border: { width: 1, color: '#ffffff24', style: 'solid', useSides: false, top: 1, right: 1, bottom: 1, left: 1 },
      radius: { topLeft: 12, topRight: 12, bottomRight: 12, bottomLeft: 12, linked: true },
      typography: defaultTypography({ fontSize: 14, fontWeight: 600 }),
    },
    'Кнопка «Назад»',
  );

  screen.nodes.push(heading, description, counter, back);
  project.screens.push(screen);
  return { screen, counter, back };
}

/**
 * Starter project: a working one-screen demo plus a second screen that is
 * opened by a visible logic rule, so the preview responds to clicks right away.
 */
export function createStarterProject(name = 'Моё приложение', target: DeviceTarget = 'desktop'): Project {
  const project = createEmptyProject(name, target);
  if (target === 'mobile') {
    project.settings.mobile = { width: 390, height: 844 };
  }
  const home = project.screens[0];
  makeDefaultScreenContent(home, name, target);

  const counterText = 'Нажатий: {{counter}}';
  const second = addStarterSecondScreen(project, target, counterText.replace('{{counter}}', '0'));
  const mainButton = home.nodes.find((node) => node.name === 'Основная кнопка');

  if (mainButton) {
    project.logic.push({
      id: uid('rule'),
      name: 'Кнопка «Начать работу» → второй экран',
      enabled: true,
      sourceId: mainButton.id,
      event: 'onClick',
      condition: null,
      blocks: [
        {
          id: uid('block'),
          condition: null,
          actions: [
            { id: uid('act'), type: 'math', name: 'counter', operator: '+', value: '1' },
            { id: uid('act'), type: 'navigate', screenId: second.screen.id },
          ],
        },
      ],
    });
  }

  project.logic.push({
    id: uid('rule'),
    name: 'Второй экран: показать значение счётчика',
    enabled: true,
    sourceId: `screen:${second.screen.id}`,
    event: 'onOpen',
    condition: null,
    blocks: [
      {
        id: uid('block'),
        condition: null,
        actions: [{ id: uid('act'), type: 'setText', targetId: second.counter.id, value: counterText }],
      },
    ],
  });

  project.logic.push({
    id: uid('rule'),
    name: 'Кнопка «Назад» → предыдущий экран',
    enabled: true,
    sourceId: second.back.id,
    event: 'onClick',
    condition: null,
    blocks: [{ id: uid('block'), condition: null, actions: [{ id: uid('act'), type: 'goBack' }] }],
  });

  // Starter block-logic chain demonstrating the visual graph editor.
  if (mainButton) {
    const eventNode: LogicBlockNode = {
      id: uid('blk'),
      kind: 'event',
      x: 40,
      y: 90,
      sourceId: mainButton.id,
      event: 'onClick',
    };
    const logNode: LogicBlockNode = {
      id: uid('blk'),
      kind: 'action',
      x: 340,
      y: 90,
      action: { id: uid('act'), type: 'log', message: 'Блочная логика: цепочка из соединённых блоков выполнена' },
    };
    const navigateNode: LogicBlockNode = {
      id: uid('blk'),
      kind: 'action',
      x: 640,
      y: 90,
      action: { id: uid('act'), type: 'navigate', screenId: second.screen.id },
    };
    project.logicGraph = {
      nodes: [eventNode, logNode, navigateNode],
      wires: [
        { id: uid('wire'), from: eventNode.id, fromPort: 'flow', to: logNode.id },
        { id: uid('wire'), from: logNode.id, fromPort: 'flow', to: navigateNode.id },
      ],
    };
  }

  return project;
}

/* -------------------------------------------------------------------------- */
/*  Validation and legacy migration                                           */
/* -------------------------------------------------------------------------- */

export class ProjectValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectValidationError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function fail(message: string): never {
  throw new ProjectValidationError(message);
}

function assertString(value: unknown, path: string, allowEmpty = true): string {
  if (typeof value !== 'string') fail(`${path}: ожидается строка`);
  if (!allowEmpty && !value.trim()) fail(`${path}: строка не может быть пустой`);
  return value;
}

function assertFiniteNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${path}: ожидается конечное число`);
  return value;
}

function assertColor(value: unknown, path: string): string {
  if (!isHexColor(value)) fail(`${path}: ожидается цвет в формате #RRGGBB или #RRGGBBAA`);
  return value;
}

function normalizeFill(raw: unknown, path: string): FillStyle {
  if (!isRecord(raw)) fail(`${path}: отсутствует описание заливки`);
  const type = String(raw.type ?? 'solid');
  if (!['none', 'solid', 'linear', 'radial'].includes(type)) fail(`${path}.type: неизвестный тип заливки`);
  const stopsRaw = raw.stops ?? [];
  if (!Array.isArray(stopsRaw)) fail(`${path}.stops: ожидается массив`);
  const stops: GradientStop[] = stopsRaw.map((stop, index) => {
    if (!isRecord(stop)) fail(`${path}.stops[${index}]: повреждённая точка градиента`);
    const position = assertFiniteNumber(stop.position, `${path}.stops[${index}].position`);
    if (position < 0 || position > 100) fail(`${path}.stops[${index}].position: должно быть от 0 до 100`);
    return {
      id: typeof stop.id === 'string' && stop.id ? stop.id : uid('stop'),
      color: assertColor(stop.color, `${path}.stops[${index}].color`),
      position,
    };
  });
  if ((type === 'linear' || type === 'radial') && stops.length < 2) {
    fail(`${path}.stops: для градиента нужны минимум две точки`);
  }
  return {
    type: type as FillType,
    color: assertColor(raw.color, `${path}.color`),
    stops,
    angle: raw.angle === undefined ? 135 : assertFiniteNumber(raw.angle, `${path}.angle`),
  };
}

function normalizeNode(raw: unknown, path: string): SceneNode {
  if (!isRecord(raw)) fail(`${path}: компонент должен быть объектом`);
  const propsRaw = raw.props;
  if (!isRecord(propsRaw)) fail(`${path}.props: отсутствуют свойства`);
  const base = defaultProps();
  const merged = { ...base, ...(propsRaw as Partial<NodeProps>) } as NodeProps;

  for (const key of ['x', 'y', 'width', 'height', 'rotation', 'scaleX', 'scaleY', 'opacity', 'blur', 'fontSize'] as const) {
    if (key in (propsRaw as Record<string, unknown>)) assertFiniteNumber((propsRaw as Record<string, unknown>)[key], `${path}.props.${key}`);
  }
  if (!Number.isFinite(merged.x) || !Number.isFinite(merged.y)) fail(`${path}.props: некорректные координаты`);
  if (!(merged.width > 0) || !(merged.height > 0)) fail(`${path}.props: ширина и высота должны быть больше нуля`);
  if (merged.width > 20000 || merged.height > 20000) fail(`${path}.props: размеры компонента слишком велики`);
  if (merged.opacity < 0 || merged.opacity > 100) fail(`${path}.props.opacity: должно быть от 0 до 100`);

  const fill = normalizeFill(merged.fill, `${path}.props.fill`);
  if (!isRecord(merged.border)) fail(`${path}.props.border: повреждён объект границы`);
  const border = { ...base.border, ...(merged.border as unknown as BorderStyle) };
  for (const key of ['width', 'top', 'right', 'bottom', 'left'] as const) {
    if (!Number.isFinite(border[key]) || border[key] < 0) fail(`${path}.props.border.${key}: ожидается неотрицательное число`);
  }
  assertColor(border.color, `${path}.props.border.color`);
  if (!['solid', 'dashed', 'dotted'].includes(border.style)) fail(`${path}.props.border.style: неизвестный стиль`);

  if (!isRecord(merged.radius)) fail(`${path}.props.radius: повреждён объект скругления`);
  const radius = { ...base.radius, ...(merged.radius as unknown as CornerRadius) };
  for (const key of ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as const) {
    if (!Number.isFinite(radius[key]) || radius[key] < 0) fail(`${path}.props.radius.${key}: ожидается неотрицательное число`);
  }
  const padding = { ...base.padding, ...(isRecord(merged.padding) ? (merged.padding as unknown as EdgeInsets) : {}) };
  for (const key of ['top', 'right', 'bottom', 'left'] as const) {
    if (!Number.isFinite(padding[key]) || padding[key] < 0) fail(`${path}.props.padding.${key}: ожидается неотрицательное число`);
  }
  const shadow = { ...base.shadow, ...(isRecord(merged.shadow) ? (merged.shadow as unknown as ShadowStyle) : {}) };
  assertColor(shadow.color, `${path}.props.shadow.color`);
  const glow = { ...base.glow, ...(isRecord(merged.glow) ? (merged.glow as unknown as NodeProps['glow']) : {}) };
  assertColor(glow.color, `${path}.props.glow.color`);

  const nodeRaw = raw as Record<string, unknown>;
  const typographyRaw = isRecord(merged.typography) ? (merged.typography as unknown as Typography) : {};
  const typography: Typography = { ...base.typography, ...typographyRaw };
  assertColor(typography.color, `${path}.props.typography.color`);
  if (!['left', 'center', 'right'].includes(typography.textAlign)) fail(`${path}.props.typography.textAlign: некорректное выравнивание`);

  const normalized: SceneNode = {
    id: assertString(nodeRaw.id, `${path}.id`, false),
    kind: assertString(nodeRaw.kind, `${path}.kind`, false),
    name: assertString(nodeRaw.name ?? nodeRaw.kind, `${path}.name`, false),
    parentId: typeof nodeRaw.parentId === 'string' && nodeRaw.parentId ? nodeRaw.parentId : null,
    props: {
      ...merged,
      fill,
      border,
      radius,
      padding,
      margin: { ...base.margin, ...(isRecord(merged.margin) ? (merged.margin as unknown as EdgeInsets) : {}) },
      shadow,
      glow,
      typography,
      text: typeof merged.text === 'string' ? merged.text : '',
      placeholder: typeof merged.placeholder === 'string' ? merged.placeholder : '',
      items: Array.isArray(merged.items) ? merged.items.map(String) : base.items,
      options: Array.isArray(merged.options) ? merged.options.map(String) : base.options,
      values: Array.isArray(merged.values) ? merged.values.map(Number).filter(Number.isFinite) : base.values,
      columns: Array.isArray(merged.columns) ? merged.columns.map(String) : base.columns,
      rows: Array.isArray(merged.rows) ? merged.rows.map((row) => (Array.isArray(row) ? row.map(String) : [])) : base.rows,
      visible: merged.visible !== false,
      disabled: merged.disabled === true,
      checked: merged.checked === true,
      overflow: merged.overflow === 'visible' ? 'visible' : 'hidden',
    },
    ...(isRecord(nodeRaw.extra) ? { extra: nodeRaw.extra as Record<string, string | number | boolean> } : {}),
  };
  if (normalized.parentId === normalized.id) fail(`${path}.parentId: компонент не может быть родителем самому себе`);
  return normalized;
}

function normalizeScreen(raw: unknown, path: string): Screen {
  if (!isRecord(raw)) fail(`${path}: экран должен быть объектом`);
  const nodesRaw = raw.nodes;
  if (!Array.isArray(nodesRaw)) fail(`${path}.nodes: отсутствует список компонентов`);
  const nodes = nodesRaw.map((node, index) => normalizeNode(node, `${path}.nodes[${index}]`));
  const ids = new Set<string>();
  for (const node of nodes) {
    if (ids.has(node.id)) fail(`${path}: повторяющийся ID компонента «${node.id}»`);
    ids.add(node.id);
  }
  for (const node of nodes) {
    if (node.parentId && !ids.has(node.parentId)) fail(`${path}: компонент «${node.name}» ссылается на отсутствующего родителя`);
  }
  return {
    id: assertString(raw.id, `${path}.id`, false),
    name: assertString(raw.name, `${path}.name`, false),
    type: raw.type === 'window' ? 'window' : 'screen',
    description: typeof raw.description === 'string' ? raw.description : '',
    background: normalizeFill(raw.background ?? { type: 'solid', color: '#0f111b' }, `${path}.background`),
    nodes,
  };
}

function normalizeResource(raw: unknown, path: string): Resource {
  if (!isRecord(raw)) fail(`${path}: ресурс должен быть объектом`);
  return {
    id: assertString(raw.id, `${path}.id`, false),
    name: assertString(raw.name, `${path}.name`, false),
    mime: typeof raw.mime === 'string' ? raw.mime : 'application/octet-stream',
    size: typeof raw.size === 'number' && Number.isFinite(raw.size) ? raw.size : 0,
    folder: typeof raw.folder === 'string' ? raw.folder : '',
    ...(typeof raw.dataUrl === 'string' ? { dataUrl: raw.dataUrl } : {}),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

function normalizeVariable(raw: unknown, path: string): ProjectVariable {
  if (!isRecord(raw)) fail(`${path}: переменная должна быть объектом`);
  const name = assertString(raw.name, `${path}.name`, false).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) fail(`${path}.name: имя переменной должно быть идентификатором (буквы, цифры, _)`);
  const type = raw.type === 'number' || raw.type === 'boolean' ? raw.type : 'string';
  const initialRaw = raw.initial;
  let initial: string | number | boolean = typeof initialRaw === 'string' || typeof initialRaw === 'number' || typeof initialRaw === 'boolean' ? initialRaw : '';
  if (type === 'number') {
    initial = Number(raw.initial);
    if (!Number.isFinite(initial)) fail(`${path}.initial: ожидается число`);
  } else if (type === 'boolean') {
    initial = raw.initial === true || raw.initial === 'true';
  } else {
    initial = String(initial);
  }
  return { name, type, initial, ...(typeof raw.description === 'string' ? { description: raw.description } : {}) };
}

function normalizeCondition(raw: unknown, path: string): LogicCondition | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.variable !== 'string') fail(`${path}.variable: ожидается имя переменной`);
  if (!['==', '!=', '>', '<', '>=', '<=', 'contains'].includes(String(raw.operator))) fail(`${path}.operator: неизвестный оператор`);
  return { variable: raw.variable, operator: raw.operator as ConditionOperator, value: String(raw.value ?? '') };
}

function normalizeAction(raw: unknown, path: string): LogicAction {
  if (!isRecord(raw)) fail(`${path}: действие должно быть объектом`);
  const id = typeof raw.id === 'string' && raw.id ? raw.id : uid('act');
  const type = String(raw.type);
  const str = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : '');
  switch (type) {
    case 'alert':
      return { id, type, message: str('message') };
    case 'setText':
      return { id, type, targetId: str('targetId'), value: str('value') };
    case 'setVisible': {
      const mode = raw.mode === 'show' || raw.mode === 'hide' ? raw.mode : 'toggle';
      return { id, type, targetId: str('targetId'), mode };
    }
    case 'setProperty': {
      const allowed = ['opacity', 'rotation', 'x', 'y', 'width', 'height', 'fillColor'];
      if (!allowed.includes(String(raw.property))) fail(`${path}.property: неизвестное свойство`);
      return { id, type, targetId: str('targetId'), property: raw.property as Extract<LogicAction, { type: 'setProperty' }>['property'], value: String(raw.value ?? '') };
    }
    case 'navigate':
      return { id, type, screenId: str('screenId') };
    case 'goBack':
      return { id, type };
    case 'setVariable':
      return { id, type, name: str('name'), value: String(raw.value ?? '') };
    case 'math': {
      const operator = ['+', '-', '*', '/', '%', '='].includes(String(raw.operator)) ? (raw.operator as Extract<LogicAction, { type: 'math' }>['operator']) : '+';
      return { id, type, name: str('name'), operator, value: String(raw.value ?? '0') };
    }
    case 'toggleChecked':
      return { id, type, targetId: str('targetId') };
    case 'wait':
      return { id, type, ms: Math.max(0, Number(raw.ms) || 0) };
    case 'log':
      return { id, type, message: str('message') };
    default:
      fail(`${path}.type: неизвестное действие «${type}»`);
  }
}

function normalizeLogic(raw: unknown, index: number, allNodeIds: Set<string>, screenIds: Set<string>): LogicRule {
  const path = `logic[${index}]`;
  if (!isRecord(raw)) fail(`${path}: правило должно быть объектом`);
  const sourceId = assertString(raw.sourceId, `${path}.sourceId`, false);
  const event = String(raw.event);
  if (!['onClick', 'onHover', 'onChange', 'onOpen', 'onClose', 'onTimer'].includes(event)) fail(`${path}.event: неизвестное событие`);
  const isScreenSource = sourceId.startsWith('screen:');
  if (isScreenSource) {
    const sid = sourceId.slice('screen:'.length);
    if (!screenIds.has(sid)) fail(`${path}.sourceId: экран не найден`);
    if (!['onOpen', 'onClose', 'onTimer'].includes(event)) fail(`${path}.event: для экрана допустимы onOpen, onClose или onTimer`);
  } else if (!allNodeIds.has(sourceId)) {
    fail(`${path}.sourceId: компонент-источник не найден`);
  }
  const blocksRaw = Array.isArray(raw.blocks) ? raw.blocks : [];
  const blocks: LogicBlock[] = blocksRaw.map((blockRaw, blockIndex) => {
    const blockPath = `${path}.blocks[${blockIndex}]`;
    if (!isRecord(blockRaw)) fail(`${blockPath}: блок должен быть объектом`);
    const actionsRaw = Array.isArray(blockRaw.actions) ? blockRaw.actions : [];
    return {
      id: typeof blockRaw.id === 'string' && blockRaw.id ? blockRaw.id : uid('block'),
      condition: normalizeCondition(blockRaw.condition, `${blockPath}.condition`),
      actions: actionsRaw.map((action, actionIndex) => normalizeAction(action, `${blockPath}.actions[${actionIndex}]`)),
    };
  });
  const timerMs = raw.timerMs === undefined ? undefined : Math.max(50, Number(raw.timerMs) || 50);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid('rule'),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Правило',
    enabled: raw.enabled !== false,
    sourceId,
    event: event as EventType,
    ...(timerMs !== undefined ? { timerMs } : {}),
    condition: normalizeCondition(raw.condition, `${path}.condition`),
    blocks,
  };
}

function validateActionRefs(action: LogicAction, path: string, allNodeIds: Set<string>, screenIds: Set<string>): void {
  if ((action.type === 'setText' || action.type === 'setVisible' || action.type === 'setProperty' || action.type === 'toggleChecked') && !allNodeIds.has(action.targetId)) {
    fail(`${path}: целевой компонент не найден`);
  }
  if (action.type === 'navigate' && !screenIds.has(action.screenId)) fail(`${path}: целевой экран не найден`);
  if ((action.type === 'setVariable' || action.type === 'math') && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(action.name)) {
    fail(`${path}: имя переменной должно быть корректным идентификатором`);
  }
}

const SCREEN_EVENT_TYPES: EventType[] = ['onOpen', 'onClose', 'onTimer'];
const ALL_EVENT_TYPES: EventType[] = ['onClick', 'onHover', 'onChange', 'onOpen', 'onClose', 'onTimer'];

function normalizeLogicGraph(raw: unknown, allNodeIds: Set<string>, screenIds: Set<string>): LogicGraph {
  if (raw === undefined) return { nodes: [], wires: [] };
  if (!isRecord(raw)) fail('logicGraph: ожидается объект');
  const nodesRaw = raw.nodes === undefined ? [] : raw.nodes;
  if (!Array.isArray(nodesRaw)) fail('logicGraph.nodes: ожидается массив');
  const nodes: LogicBlockNode[] = nodesRaw.map((nodeRaw, index) => {
    const path = `logicGraph.nodes[${index}]`;
    if (!isRecord(nodeRaw)) fail(`${path}: блок должен быть объектом`);
    const id = assertString(nodeRaw.id, `${path}.id`, false);
    const kind = String(nodeRaw.kind);
    if (!['event', 'condition', 'action'].includes(kind)) fail(`${path}.kind: неизвестный тип блока`);
    const x = Number.isFinite(Number(nodeRaw.x)) ? Number(nodeRaw.x) : 0;
    const y = Number.isFinite(Number(nodeRaw.y)) ? Number(nodeRaw.y) : 0;
    if (kind === 'event') {
      const sourceId = assertString(nodeRaw.sourceId, `${path}.sourceId`, false);
      const event = String(nodeRaw.event);
      if (!ALL_EVENT_TYPES.includes(event as EventType)) fail(`${path}.event: неизвестное событие`);
      if (sourceId.startsWith('screen:')) {
        const sid = sourceId.slice('screen:'.length);
        if (!screenIds.has(sid)) fail(`${path}.sourceId: экран не найден`);
        if (!SCREEN_EVENT_TYPES.includes(event as EventType)) fail(`${path}.event: для экрана допустимы onOpen, onClose или onTimer`);
      } else if (!allNodeIds.has(sourceId)) {
        fail(`${path}.sourceId: компонент-источник не найден`);
      }
      const timerMs = event === 'onTimer' ? Math.max(50, Number(nodeRaw.timerMs) || 1000) : undefined;
      return {
        id,
        kind: 'event',
        x,
        y,
        sourceId,
        event: event as EventType,
        ...(timerMs !== undefined ? { timerMs } : {}),
      };
    }
    if (kind === 'condition') {
      const condition = normalizeCondition(nodeRaw.condition, `${path}.condition`);
      if (!condition) fail(`${path}.condition: у блока-условия должно быть условие`);
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(condition.variable)) fail(`${path}.condition: некорректное имя переменной`);
      return { id, kind: 'condition', x, y, condition };
    }
    const action = normalizeAction(nodeRaw.action, `${path}.action`);
    validateActionRefs(action, `${path}.action`, allNodeIds, screenIds);
    return { id, kind: 'action', x, y, action };
  });
  if (new Set(nodes.map((node) => node.id)).size !== nodes.length) fail('logicGraph.nodes: идентификаторы блоков должны быть уникальны');
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const wiresRaw = raw.wires === undefined ? [] : raw.wires;
  if (!Array.isArray(wiresRaw)) fail('logicGraph.wires: ожидается массив');
  const usedIncoming = new Set<string>();
  const usedOutgoing = new Set<string>();
  const wires: LogicWire[] = wiresRaw.map((wireRaw, index) => {
    const path = `logicGraph.wires[${index}]`;
    if (!isRecord(wireRaw)) fail(`${path}: связь должна быть объектом`);
    const from = assertString(wireRaw.from, `${path}.from`, false);
    const to = assertString(wireRaw.to, `${path}.to`, false);
    const fromPort = String(wireRaw.fromPort) as LogicBlockPort;
    const source = byId.get(from);
    const target = byId.get(to);
    if (!source) fail(`${path}.from: блок не найден`);
    if (!target) fail(`${path}.to: блок не найден`);
    if (from === to) fail(`${path}: блок не может соединяться сам с собой`);
    if (target.kind === 'event') fail(`${path}.to: к блоку-событию нельзя подключиться`);
    if (source.kind === 'condition') {
      if (fromPort !== 'true' && fromPort !== 'false') fail(`${path}.fromPort: у блока-условия есть только выходы true и false`);
    } else if (fromPort !== 'flow') {
      fail(`${path}.fromPort: у этого блока только выход flow`);
    }
    if (usedIncoming.has(to)) fail(`${path}.to: у блока уже есть входящая связь`);
    if (usedOutgoing.has(`${from}:${fromPort}`)) fail(`${path}.from: этот выход уже соединён`);
    usedIncoming.add(to);
    usedOutgoing.add(`${from}:${fromPort}`);
    return { id: typeof wireRaw.id === 'string' && wireRaw.id ? wireRaw.id : uid('wire'), from, fromPort, to };
  });
  if (new Set(wires.map((wire) => wire.id)).size !== wires.length) fail('logicGraph.wires: идентификаторы связей должны быть уникальны');

  // Reject cycles: block chains must terminate.
  const next = new Map<string, string[]>();
  for (const wire of wires) {
    next.set(wire.from, [...(next.get(wire.from) ?? []), wire.to]);
  }
  const state = new Map<string, 0 | 1 | 2>();
  const visit = (id: string): void => {
    const current = state.get(id) ?? 0;
    if (current === 1) fail(`logicGraph: обнаружен цикл связей вокруг блока ${id}`);
    if (current === 2) return;
    state.set(id, 1);
    for (const target of next.get(id) ?? []) visit(target);
    state.set(id, 2);
  };
  for (const node of nodes) visit(node.id);

  return { nodes, wires };
}

function normalizeExtension(raw: unknown, index: number): InstalledExtension {
  const path = `extensions[${index}]`;
  if (!isRecord(raw)) fail(`${path}: расширение должно быть объектом`);
  const componentsRaw = Array.isArray(raw.components) ? raw.components : [];
  const components: ExtensionComponent[] = componentsRaw.map((item, componentIndex) => {
    if (!isRecord(item)) fail(`${path}.components[${componentIndex}]: повреждённое описание компонента`);
    const fieldsRaw = Array.isArray(item.fields) ? item.fields : [];
    const adapterFields: Partial<ExtensionComponent> = {};
    if (typeof item.adapterId === 'string' && /^[a-z0-9][a-z0-9._-]{1,79}$/i.test(item.adapterId)) adapterFields.adapterId = item.adapterId;
    if (typeof item.adapterPackage === 'string' && /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i.test(item.adapterPackage)) adapterFields.adapterPackage = item.adapterPackage;
    if (typeof item.adapterExport === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(item.adapterExport)) adapterFields.adapterExport = item.adapterExport;
    if (typeof item.adapterRenderer === 'string' && /^[a-z0-9-]{1,32}$/.test(item.adapterRenderer)) adapterFields.adapterRenderer = item.adapterRenderer;
    return {
      kind: assertString(item.kind, `${path}.components[${componentIndex}].kind`, false),
      label: assertString(item.label, `${path}.components[${componentIndex}].label`, false),
      category: typeof item.category === 'string' ? item.category : 'Расширения',
      description: typeof item.description === 'string' ? item.description : '',
      tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
      glyph: typeof item.glyph === 'string' ? item.glyph : '◈',
      defaultSize: Array.isArray(item.defaultSize) && item.defaultSize.length === 2 ? [Number(item.defaultSize[0]) || 180, Number(item.defaultSize[1]) || 48] : [180, 48],
      baseKind: typeof item.baseKind === 'string' ? item.baseKind : 'Container',
      ...(item.container === true ? { container: true } : {}),
      ...(Array.isArray(item.keywords) ? { keywords: item.keywords.map(String) } : {}),
      ...adapterFields,
      defaults: isRecord(item.defaults) ? (item.defaults as Partial<NodeProps>) : {},
      fields: fieldsRaw.filter(isRecord).map((field) => ({
        key: String(field.key ?? ''),
        label: String(field.label ?? field.key ?? ''),
        type: (['text', 'textarea', 'number', 'color', 'select', 'toggle'].includes(String(field.type)) ? field.type : 'text') as ExtensionField['type'],
        ...(Array.isArray(field.options) ? { options: field.options.map(String) } : {}),
        ...(typeof field.min === 'number' ? { min: field.min } : {}),
        ...(typeof field.max === 'number' ? { max: field.max } : {}),
        ...(typeof field.step === 'number' ? { step: field.step } : {}),
      })),
    };
  });
  const npmPackages = (() => {
    try {
      return normalizeNpmPackageList(raw.npmPackages, `${path}.npmPackages`);
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
  })();
  return {
    id: assertString(raw.id, `${path}.id`, false),
    name: assertString(raw.name, `${path}.name`, false),
    version: assertString(raw.version ?? '0.1.0', `${path}.version`, false),
    description: typeof raw.description === 'string' ? raw.description : '',
    author: typeof raw.author === 'string' ? raw.author : '',
    installedAt: typeof raw.installedAt === 'string' ? raw.installedAt : new Date().toISOString(),
    checksum: typeof raw.checksum === 'string' ? raw.checksum : '',
    components,
    ...(npmPackages.length ? { npmPackages } : {}),
  };
}

/**
 * Converts projects produced by the early 0.1.0 prototype into the current
 * format. This lets a user open files saved before the full editor existed.
 */
function migrateLegacyProject(data: Record<string, unknown>): Project {
  const kindMap: Record<string, string> = { Text: 'Text', Button: 'Button', Input: 'Input', Card: 'Card', Image: 'Image', Switch: 'Switch', Divider: 'Divider' };
  const nodesRaw = Array.isArray(data.nodes) ? data.nodes : [];
  const project = createEmptyProject(typeof data.name === 'string' ? data.name : 'Импортированный проект', data.target === 'mobile' ? 'mobile' : 'desktop');
  const screen = project.screens[0];
  screen.nodes = nodesRaw.filter(isRecord).map((legacy, index) => {
    const p = isRecord(legacy.props) ? legacy.props : {};
    const num = (key: string, fallback: number) => (typeof p[key] === 'number' && Number.isFinite(p[key]) ? (p[key] as number) : fallback);
    const fillType = p.fillType === 'gradient' ? 'linear' : 'solid';
    const legacyStops = Array.isArray(p.gradientStops) ? p.gradientStops : [];
    const stops = legacyStops.filter(isRecord).map((stop) => ({ id: uid('stop'), color: isHexColor(stop.color) ? stop.color : '#7c6cff', position: Number(stop.position) || 0 }));
    const kind = kindMap[String(legacy.kind)] ?? 'Container';
    const node = baseSceneNode(
      kind,
      {
        x: num('x', 40 + index * 12),
        y: num('y', 40 + index * 12),
        width: Math.max(1, num('width', 180)),
        height: Math.max(1, num('height', 44)),
        opacity: num('opacity', 100),
        text: typeof p.text === 'string' ? p.text : '',
        placeholder: typeof p.placeholder === 'string' ? p.placeholder : '',
        visible: p.visible !== false,
        fill: { type: fillType, color: isHexColor(p.background) ? p.background : '#171a2b', stops: fillType === 'linear' && stops.length >= 2 ? stops : [], angle: num('gradientAngle', 135) },
        radius: { topLeft: num('radiusTopLeft', num('radius', 10)), topRight: num('radiusTopRight', num('radius', 10)), bottomRight: num('radiusBottomRight', num('radius', 10)), bottomLeft: num('radiusBottomLeft', num('radius', 10)), linked: false },
        border: { width: num('border', 0), color: isHexColor(p.borderColor) ? p.borderColor : '#3b4055', style: 'solid', useSides: false, top: 1, right: 1, bottom: 1, left: 1 },
        shadow: { enabled: p.shadow === true, x: 0, y: 8, blur: 24, spread: 0, color: '#00000073', inset: false },
        padding: { top: num('padding', 10), right: num('padding', 10), bottom: num('padding', 10), left: num('padding', 10), linked: true },
        typography: defaultTypography({
          fontSize: num('fontSize', 14),
          fontWeight: num('fontWeight', 500),
          color: isHexColor(p.color) ? p.color : '#f4f5fb',
          textAlign: p.textAlign === 'center' || p.textAlign === 'right' ? p.textAlign : 'left',
        }),
      },
      typeof legacy.name === 'string' ? legacy.name : `${kind} ${index + 1}`,
      typeof legacy.id === 'string' && legacy.id ? legacy.id : undefined,
    );
    const event = isRecord(legacy.events) && isRecord(legacy.events.onClick) ? legacy.events.onClick : null;
    if (event && event.action && event.action !== 'none') {
      const action: LogicAction | null =
        event.action === 'show-alert'
          ? { id: uid('act'), type: 'alert', message: String(event.message ?? 'Событие выполнено') }
          : event.action === 'set-text'
            ? { id: uid('act'), type: 'setText', targetId: String(event.targetId ?? ''), value: String(event.value ?? '') }
            : event.action === 'toggle-visibility'
              ? { id: uid('act'), type: 'setVisible', targetId: String(event.targetId ?? ''), mode: 'toggle' }
              : null;
      if (action) {
        project.logic.push({
          id: uid('rule'),
          name: `onClick → ${action.type}`,
          enabled: true,
          sourceId: node.id,
          event: 'onClick',
          condition: null,
          blocks: [{ id: uid('block'), condition: null, actions: [action] }],
        });
      }
    }
    return node;
  });
  return normalizeProject(project);
}

/**
 * Validates untrusted JSON and returns a fresh, normalized project object.
 * Throws ProjectValidationError with a human-readable path on any problem.
 */
export function normalizeProject(input: unknown): Project {
  if (!isRecord(input)) fail('Файл не содержит объект проекта');
  // Early 0.1.0 prototype files had `nodes` at the root and no `screens`.
  if (input.format === PROJECT_FORMAT && Array.isArray(input.nodes) && !Array.isArray(input.screens)) {
    return migrateLegacyProject(input);
  }
  if (input.format !== PROJECT_FORMAT) {
    fail('Неизвестный формат проекта. Ожидается format = "tauri-studio"');
  }
  if (input.version !== APP_VERSION) fail(`Неподдерживаемая версия проекта: ${String(input.version)}. Tauri Studio 0.1.0 работает с версией 0.1.0`);
  if (!Array.isArray(input.screens) || input.screens.length === 0) fail('В проекте должен быть хотя бы один экран');
  const screens = input.screens.map((screen, index) => normalizeScreen(screen, `screens[${index}]`));
  const screenIds = new Set<string>();
  for (const screen of screens) {
    if (screenIds.has(screen.id)) fail(`Повторяющийся ID экрана: ${screen.id}`);
    screenIds.add(screen.id);
  }
  const startScreenId = typeof input.startScreenId === 'string' ? input.startScreenId : '';
  if (!screenIds.has(startScreenId)) fail('startScreenId ссылается на несуществующий экран');

  if (!isRecord(input.settings)) fail('Отсутствует объект settings');
  const settingsRaw = input.settings;
  const desktopRaw = isRecord(settingsRaw.desktop) ? settingsRaw.desktop : {};
  const mobileRaw = isRecord(settingsRaw.mobile) ? settingsRaw.mobile : {};
  const size = (raw: Record<string, unknown>, widthFallback: number, heightFallback: number, path: string) => {
    const width = Math.round(Number(raw.width ?? widthFallback));
    const height = Math.round(Number(raw.height ?? heightFallback));
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 240 || height < 240 || width > 7680 || height > 7680) {
      fail(`${path}: размеры холста должны быть от 240 до 7680 px`);
    }
    return { width, height };
  };
  const settings: ProjectSettings = {
    identifier: typeof settingsRaw.identifier === 'string' && settingsRaw.identifier.trim() ? settingsRaw.identifier.trim() : 'com.example.tauri.app',
    appVersion: typeof settingsRaw.appVersion === 'string' && settingsRaw.appVersion.trim() ? settingsRaw.appVersion.trim() : '0.1.0',
    author: typeof settingsRaw.author === 'string' ? settingsRaw.author : '',
    desktop: size(desktopRaw, 1280, 800, 'settings.desktop'),
    mobile: size(mobileRaw, 390, 844, 'settings.mobile'),
    accent: isHexColor(settingsRaw.accent) ? settingsRaw.accent : '#7c6cff',
    customCss: typeof settingsRaw.customCss === 'string' ? settingsRaw.customCss : '',
  };
  if (!/^[A-Za-z0-9][A-Za-z0-9.-]+$/.test(settings.identifier)) fail('settings.identifier: укажите корректный идентификатор, например com.example.app');

  const resourcesRaw = input.resources === undefined ? [] : input.resources;
  if (!Array.isArray(resourcesRaw)) fail('resources: ожидается массив');
  const resources = resourcesRaw.map((resource, index) => normalizeResource(resource, `resources[${index}]`));
  const resourceIds = new Set(resources.map((resource) => resource.id));
  if (resourceIds.size !== resources.length) fail('resources: идентификаторы ресурсов должны быть уникальны');

  const variablesRaw = input.variables === undefined ? [] : input.variables;
  if (!Array.isArray(variablesRaw)) fail('variables: ожидается массив');
  const variables = variablesRaw.map((variable, index) => normalizeVariable(variable, `variables[${index}]`));
  if (new Set(variables.map((variable) => variable.name)).size !== variables.length) fail('variables: имена переменных должны быть уникальны');

  const allNodeIds = new Set<string>();
  for (const screen of screens) {
    for (const node of screen.nodes) {
      if (allNodeIds.has(node.id)) fail(`Повторяющийся ID компонента между экранами: ${node.id}`);
      allNodeIds.add(node.id);
      if (node.props.resourceId && !resourceIds.has(node.props.resourceId)) fail(`Компонент «${node.name}» ссылается на отсутствующий ресурс`);
      const iconActions = JSON.stringify(node.props);
      void iconActions;
    }
  }

  const logicRaw = input.logic === undefined ? [] : input.logic;
  if (!Array.isArray(logicRaw)) fail('logic: ожидается массив правил');
  const logic = logicRaw.map((rule, index) => normalizeLogic(rule, index, allNodeIds, screenIds));
  for (const [index, rule] of logic.entries()) {
    for (const [blockIndex, block] of rule.blocks.entries()) {
      for (const [actionIndex, action] of block.actions.entries()) {
        validateActionRefs(action, `logic[${index}].blocks[${blockIndex}].actions[${actionIndex}]`, allNodeIds, screenIds);
      }
      if (block.condition && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(block.condition.variable)) fail(`logic[${index}].blocks[${blockIndex}].condition: некорректное имя переменной`);
    }
    if (rule.condition && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(rule.condition.variable)) fail(`logic[${index}].condition: некорректное имя переменной`);
  }

  const logicGraph = normalizeLogicGraph(input.logicGraph, allNodeIds, screenIds);

  const extensionsRaw = input.extensions === undefined ? [] : input.extensions;
  if (!Array.isArray(extensionsRaw)) fail('extensions: ожидается массив');
  const extensions = extensionsRaw.map((extension, index) => normalizeExtension(extension, index));
  const npmPackages = (() => {
    try {
      return normalizeNpmPackageList(input.npmPackages, 'npmPackages');
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }
  })();
  const cargoDependencies = normalizeCargoDependencyList(input.cargoDependencies, 'cargoDependencies');

  const target: DeviceTarget = input.target === 'mobile' ? 'mobile' : 'desktop';
  return {
    format: PROJECT_FORMAT,
    version: APP_VERSION,
    id: typeof input.id === 'string' && input.id ? input.id : uid('project'),
    name: typeof input.name === 'string' && input.name.trim() ? input.name.trim() : 'Моё приложение',
    description: typeof input.description === 'string' ? input.description : '',
    target,
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : new Date().toISOString(),
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : new Date().toISOString(),
    settings,
    screens,
    startScreenId,
    resources,
    variables,
    logic,
    logicGraph,
    extensions,
    npmPackages,
    cargoDependencies,
  };
}

const CARGO_NAME_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const CARGO_VERSION_RE = /^[A-Za-z0-9*^~<>=|.,+ -]{1,64}$/;
const CRATE_FEATURE_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PLUGIN_PERMISSION_RE = /^[A-Za-z0-9_:-]{1,120}$/;

/** Валидирует одну запись Cargo-зависимости (также используется каталогом). */
export function validateCargoDependency(raw: unknown, path = 'cargoDependencies'): CargoDependency {
  if (!isRecord(raw)) fail(`${path}: ожидается объект { name, version }`);
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!CARGO_NAME_RE.test(name)) fail(`${path}: некорректное имя крейта «${name}»`);
  const version = typeof raw.version === 'string' ? raw.version.trim() : '';
  if (!version || version.length > 64 || !CARGO_VERSION_RE.test(version) || !/[A-Za-z0-9*]/.test(version)) {
    fail(`${path}: некорректная версия «${version}» для крейта ${name} (примеры: 2, ^1.0, 0.12)`);
  }
  const features = raw.features === undefined ? [] : raw.features;
  if (!Array.isArray(features) || features.length > 32) fail(`${path}.features: ожидается массив до 32 элементов`);
  const cleanFeatures = features.map((item, index) => {
    const value = String(item).trim();
    if (!CRATE_FEATURE_RE.test(value)) fail(`${path}.features[${index}]: некорректное имя feature «${value}»`);
    return value;
  });
  const permissions = raw.permissions === undefined ? [] : raw.permissions;
  if (!Array.isArray(permissions) || permissions.length > 32) fail(`${path}.permissions: ожидается массив до 32 элементов`);
  const cleanPermissions = permissions.map((item, index) => {
    const value = String(item).trim();
    if (!PLUGIN_PERMISSION_RE.test(value)) fail(`${path}.permissions[${index}]: некорректное разрешение «${value}»`);
    return value;
  });
  const pluginInit = raw.pluginInit === undefined || raw.pluginInit === '' ? undefined : String(raw.pluginInit);
  if (pluginInit !== undefined && !/^[a-z_][a-z0-9_]*$/.test(pluginInit)) {
    fail(`${path}.pluginInit: ожидается идентификатор модуля вида tauri_plugin_fs`);
  }
  return {
    name,
    version,
    ...(cleanFeatures.length ? { features: [...new Set(cleanFeatures)] } : {}),
    ...(cleanPermissions.length ? { permissions: [...new Set(cleanPermissions)] } : {}),
    ...(pluginInit ? { pluginInit } : {}),
  };
}

export function normalizeCargoDependencyList(raw: unknown, path = 'cargoDependencies'): CargoDependency[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail(`${path}: ожидается массив Rust-зависимостей`);
  if (raw.length > 64) fail(`${path}: не более 64 Rust-зависимостей на проект`);
  const seen = new Set<string>();
  const result: CargoDependency[] = [];
  for (const [index, item] of raw.entries()) {
    const dependency = validateCargoDependency(item, `${path}[${index}]`);
    if (seen.has(dependency.name)) fail(`${path}: крейт ${dependency.name} указан дважды`);
    seen.add(dependency.name);
    result.push(dependency);
  }
  return result;
}

/** Validate already typed project data (e.g. before saving or building). */
export function validateProject(project: Project): Project {
  return normalizeProject(project);
}

export function describeProjectError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function openScreenIds(project: Project): string[] {
  return project.screens.map((screen) => screen.id);
}
