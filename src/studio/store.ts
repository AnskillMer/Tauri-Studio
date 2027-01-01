/**
 * Application state (Zustand). A single undoable project document plus
 * transient editor state. All panels mutate the document through actions in
 * this store so designer, inspector, hierarchy, preview and generator stay in
 * sync by construction.
 */
import { create } from 'zustand';
import {
  clone,
  createDefaultScreen,
  createEmptyProject,
  createStarterProject,
  findNode,
  getScreen,
  nextNodeName,
  normalizeProject,
  uid,
  type ConditionOperator,
  type DeviceTarget,
  type EventType,
  type InstalledExtension,
  type LogicAction,
  type LogicBlock,
  type LogicBlockNode,
  type LogicBlockNodeKind,
  type LogicBlockPort,
  type LogicCondition,
  type LogicRule,
  type NodeProps,
  type Project,
  type ProjectSettings,
  type ProjectVariable,
  type Resource,
  type SceneNode,
  type Screen,
  type ScreenType,
} from './model';
import { createNodeForKind, getComponentDef } from './registry';
import {
  connectBlocks,
  nextBlockPosition,
  removeBlock,
  removeWire,
} from './blockLogic';
import { createAction, createCondition } from './logicHelpers';
import { computeAlignment, computeDistribution, nodeBox, type AlignMode, type DistributeAxis } from './align';
import { autoConnectExtensions } from './extensions';
import {
  clearAutosave,
  loadAutosave,
  loadLayoutState,
  loadPreferences,
  rememberRecentProject,
  saveLayoutState,
  savePreferences,
  writeAutosave,
  type RecentProject,
  type WorkspacePreferences,
} from './persistence';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  sanitizeSettings,
  saveSettings,
  SETTINGS,
  type AppSettings,
  type SettingGroupId,
  type SettingKey,
} from './settings';

export type ViewMode = 'design' | 'logic' | 'code' | 'preview';
export type LeftTab = 'project' | 'components' | 'resources' | 'search';
export type RightTab = 'inspector' | 'hierarchy' | 'events';
export type BottomTab = 'console' | 'problems';
export type CodeTab = 'tsx' | 'json' | 'css' | 'runtime';
export type LogicMode = 'rules' | 'blocks';

export interface LogEntry {
  id: string;
  time: string;
  level: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

export interface Problem {
  id: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  nodeId?: string;
  screenId?: string;
}

export interface UIState {
  view: ViewMode;
  leftTab: LeftTab;
  rightTab: RightTab;
  bottomTab: BottomTab;
  codeTab: CodeTab;
  leftOpen: boolean;
  rightOpen: boolean;
  bottomOpen: boolean;
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
  zoom: number;
  autoFit: boolean;
  snapEnabled: boolean;
  showGrid: boolean;
  showRulers: boolean;
  showOutlines: boolean;
  previewOpen: boolean;
  buildOpen: boolean;
  signingOpen: boolean;
  extensionsOpen: boolean;
  catalogOpen: boolean;
  projectCenterOpen: boolean;
  globalSearchOpen: boolean;
  shortcutsOpen: boolean;
  settingsOpen: boolean;
  guideOpen: boolean;
  commandPaletteOpen: boolean;
  logicMode: LogicMode;
  logicRuleId: string | null;
  logicBlockId: string | null;
  previewDevice: DeviceTarget;
  inspectorFilter: string;
}

export interface StudioState {
  project: Project;
  past: Project[];
  future: Project[];
  dirty: boolean;
  lastSavedAt: string | null;
  autosavedAt: string | null;
  fileHandleKey: string | null;
  fileName: string;
  activeScreenId: string;
  selectedIds: string[];
  editingTextId: string | null;
  ui: UIState;
  logs: LogEntry[];
  problems: Problem[];
  preferences: WorkspacePreferences;
  appSettings: AppSettings;
  nodesClipboard: SceneNode[] | null;
  propsClipboard: Partial<NodeProps> | null;
  recoveredFromAutosave: boolean;

  // history / document
  mutate: (recipe: (draft: Project) => void, options?: { history?: boolean; touch?: boolean }) => void;
  replaceProject: (project: Project, options?: { fileName?: string; handleKey?: string | null; markSaved?: boolean; autoConnectCatalog?: boolean }) => void;
  markSaved: (info: { fileName?: string; handleKey?: string | null; at?: string; method?: string }) => void;
  beginInteraction: () => void;
  undo: () => void;
  redo: () => void;
  autosaveNow: () => boolean;

  // UI
  setUI: (patch: Partial<UIState>) => void;
  setView: (view: ViewMode) => void;
  setActiveScreen: (screenId: string, options?: { design?: boolean }) => void;
  log: (level: LogEntry['level'], message: string) => void;
  clearLogs: () => void;
  setProblems: (problems: Problem[]) => void;

  // selection and nodes
  select: (id: string | null, additive?: boolean) => void;
  selectMany: (ids: string[]) => void;
  clearSelection: () => void;
  addComponent: (kind: string, position?: { x: number; y: number }, parentId?: string | null) => string | null;
  updateNodeProps: (id: string, patch: Partial<NodeProps>, options?: { history?: boolean }) => void;
  updateNodesSilent: (patches: Record<string, Partial<Pick<NodeProps, 'x' | 'y' | 'width' | 'height' | 'rotation'>>>) => void;
  renameNode: (id: string, name: string) => void;
  deleteNodes: (ids: string[]) => void;
  duplicateNodes: (ids: string[]) => void;
  copySelection: () => void;
  pasteClipboard: () => void;
  copyStyle: () => void;
  pasteStyle: () => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  alignSelection: (mode: AlignMode) => void;
  distributeSelection: (axis: DistributeAxis) => void;
  moveLayer: (id: string, direction: 'up' | 'down' | 'top' | 'bottom') => void;
  moveInHierarchy: (dragId: string, targetId: string, position: 'before' | 'after' | 'inside') => void;
  setParent: (id: string, parentId: string | null) => void;

  // screens
  addScreen: (type?: ScreenType, name?: string) => string;
  updateScreen: (id: string, patch: Partial<Pick<Screen, 'name' | 'type' | 'description' | 'background'>>) => void;
  deleteScreen: (id: string) => void;
  duplicateScreen: (id: string) => void;
  setStartScreen: (id: string) => void;

  // project settings and assets
  updateSettings: (patch: Partial<ProjectSettings>) => void;
  setTarget: (target: DeviceTarget) => void;
  addResources: (files: File[]) => Promise<void>;
  removeResource: (id: string) => void;
  renameResource: (id: string, name: string) => void;
  addVariable: (variable?: Partial<ProjectVariable>) => void;
  updateVariable: (name: string, patch: Partial<ProjectVariable>) => void;
  removeVariable: (name: string) => void;

  // logic
  addRule: (sourceId?: string, event?: EventType) => string | null;
  updateRule: (id: string, recipe: (rule: LogicRule) => void) => void;
  removeRule: (id: string) => void;
  duplicateRule: (id: string) => void;

  // block logic graph
  addLogicBlock: (kind: LogicBlockNodeKind, options?: { sourceId?: string; event?: EventType; variable?: string; action?: LogicAction; condition?: LogicCondition; x?: number; y?: number }) => string | null;
  updateLogicBlock: (id: string, patch: Partial<LogicBlockNode>) => void;
  moveLogicBlock: (id: string, x: number, y: number) => void;
  removeLogicBlock: (id: string) => void;
  connectLogicBlocks: (from: string, fromPort: LogicBlockPort, to: string) => boolean;
  removeLogicWire: (id: string) => void;
  clearLogicGraph: () => void;

  // extensions and preferences
  installExtension: (extension: InstalledExtension) => void;
  uninstallExtension: (id: string) => void;
  autoConnectLibraries: (options?: { includeCatalog?: boolean }) => Promise<void>;
  setTheme: (theme: 'dark' | 'light') => void;
  setPreferences: (patch: Partial<WorkspacePreferences>) => void;
  setAppSetting: <K extends SettingKey>(key: K, value: AppSettings[K]) => void;
  resetAppSettings: (group?: SettingGroupId) => void;
  toggleFavorite: (kind: string) => void;
  rememberComponent: (kind: string) => void;
  addRecentProject: (recent: RecentProject) => void;
  forgetAutosave: () => void;
}

const bootSettings = loadSettings();
const bootEnvelope = bootSettings.restoreAutosaveOnStart ? loadAutosave() : null;
const bootPreferences = loadPreferences();
const bootLayout = bootSettings.layoutRemember ? loadLayoutState() : null;
const initialProject = bootEnvelope?.project ?? createStarterProject('Моё приложение', 'desktop');
const initialScreenId = bootEnvelope?.activeScreenId && getScreen(initialProject, bootEnvelope.activeScreenId) ? bootEnvelope.activeScreenId : initialProject.screens[0].id;
const initialSelected = (bootEnvelope?.selectedIds ?? []).filter((id) => findNode(initialProject, id));

const INITIAL_UI: UIState = {
  view: 'design',
  leftTab: 'components',
  rightTab: 'inspector',
  bottomTab: 'console',
  codeTab: 'tsx',
  leftOpen: bootLayout?.leftOpen ?? bootSettings.layoutStartLeft,
  rightOpen: bootLayout?.rightOpen ?? bootSettings.layoutStartRight,
  bottomOpen: bootLayout?.bottomOpen ?? bootSettings.layoutStartBottom,
  leftWidth: bootLayout?.leftWidth ?? bootSettings.layoutLeftWidth,
  rightWidth: bootLayout?.rightWidth ?? bootSettings.layoutRightWidth,
  bottomHeight: bootLayout?.bottomHeight ?? bootSettings.layoutBottomHeight,
  zoom: 100,
  autoFit: false,
  snapEnabled: true,
  showGrid: true,
  showRulers: true,
  showOutlines: true,
  previewOpen: false,
  buildOpen: false,
  signingOpen: false,
  extensionsOpen: false,
  catalogOpen: false,
  projectCenterOpen: false,
  globalSearchOpen: false,
  shortcutsOpen: false,
  settingsOpen: false,
  guideOpen: false,
  commandPaletteOpen: false,
  logicMode: 'rules',
  logicRuleId: null,
  logicBlockId: initialProject.logicGraph?.nodes[0]?.id ?? null,
  previewDevice: initialProject.target,
  inspectorFilter: '',
};

function nowIso(): string {
  return new Date().toISOString();
}

function currentScreenOf(project: Project, screenId: string): Screen {
  return getScreen(project, screenId) ?? project.screens[0];
}

function screenOfProject(project: Project, activeScreenId: string): Screen {
  return currentScreenOf(project, activeScreenId);
}

function collectDescendants(screen: Screen, ids: Set<string>): Set<string> {
  const result = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of screen.nodes) {
      if (node.parentId && result.has(node.parentId) && !result.has(node.id)) {
        result.add(node.id);
        changed = true;
      }
    }
  }
  return result;
}

function cleanLogicForRemovedNodes(project: Project, removed: Set<string>): void {
  project.logic = project.logic
    .filter((rule) => !removed.has(rule.sourceId))
    .map((rule) => ({
      ...rule,
      blocks: rule.blocks
        .map((block) => ({ ...block, actions: block.actions.filter((action) => !('targetId' in action) || !removed.has(action.targetId)) }))
        .filter((block) => block.actions.length > 0),
    }))
    .filter((rule) => rule.blocks.length > 0 || ['onOpen', 'onClose', 'onTimer'].includes(rule.event));
}

function cleanGraphForRemoved(project: Project, options: { nodes?: Set<string>; screenId?: string }): void {
  const graph = project.logicGraph;
  if (!graph) return;
  const removedNodes = options.nodes ?? new Set<string>();
  const removedScreen = options.screenId;
  const shouldRemove = (node: LogicBlockNode): boolean => {
    if (node.kind === 'event' && node.sourceId) {
      if (removedNodes.has(node.sourceId)) return true;
      if (removedScreen && node.sourceId === `screen:${removedScreen}`) return true;
    }
    if (node.kind === 'action' && node.action) {
      if ('targetId' in node.action && removedNodes.has(node.action.targetId)) return true;
      if (node.action.type === 'navigate' && removedScreen && node.action.screenId === removedScreen) return true;
    }
    return false;
  };
  const removedBlockIds = new Set(graph.nodes.filter(shouldRemove).map((node) => node.id));
  if (!removedBlockIds.size) return;
  graph.nodes = graph.nodes.filter((node) => !removedBlockIds.has(node.id));
  graph.wires = graph.wires.filter((wire) => !removedBlockIds.has(wire.from) && !removedBlockIds.has(wire.to));
}

function validateSelection(project: Project, activeScreenId: string, selectedIds: string[]): { activeScreenId: string; selectedIds: string[] } {
  const screen = getScreen(project, activeScreenId) ?? project.screens[0];
  const existing = new Set(screen.nodes.map((node) => node.id));
  return { activeScreenId: screen.id, selectedIds: selectedIds.filter((id) => existing.has(id)) };
}

function sanitizeFileName(name: string): string {
  return name.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 80) || 'tauri-app';
}

export const useStudio = create<StudioState>((set, get) => ({
  project: initialProject,
  past: [],
  future: [],
  dirty: Boolean(bootEnvelope),
  lastSavedAt: null,
  autosavedAt: bootEnvelope?.savedAt ?? null,
  fileHandleKey: null,
  fileName: `${sanitizeFileName(initialProject.name)}.tauri-studio.json`,
  activeScreenId: initialScreenId,
  selectedIds: initialSelected.length ? initialSelected : initialProject.screens.find((screen) => screen.id === initialScreenId)?.nodes.slice(-1).map((node) => node.id) ?? [],
  editingTextId: null,
  ui: INITIAL_UI,
  logs: [
    {
      id: uid('log'),
      time: new Date().toLocaleTimeString('ru-RU'),
      level: 'info',
      message: bootEnvelope
        ? `Сессия восстановлена из автосохранения (${new Date(bootEnvelope.savedAt).toLocaleString('ru-RU')}).`
        : 'Добро пожаловать в Tauri Studio 0.2.2. Документация — в меню «Справка».',
    },
  ],
  problems: [],
  preferences: bootPreferences,
  appSettings: bootSettings,
  nodesClipboard: null,
  propsClipboard: null,
  recoveredFromAutosave: Boolean(bootEnvelope),

  mutate: (recipe, options = {}) => {
    const state = get();
    const draft = clone(state.project);
    recipe(draft);
    if (options.touch !== false) draft.updatedAt = nowIso();
    const next: Partial<StudioState> = { project: draft, dirty: true };
    if (options.history !== false) {
      next.past = [...state.past.slice(-59), clone(state.project)];
      next.future = [];
    }
    const selection = validateSelection(draft, state.activeScreenId, state.selectedIds);
    Object.assign(next, selection);
    if (state.ui.previewDevice !== draft.target && !options.history) {
      // Keep manual preview device choice while resizing during gestures.
    }
    set(next);
  },

  replaceProject: (project, options = {}) => {
    const normalized = normalizeProject(project);
    const activeScreenId = normalized.screens.some((screen) => screen.id === get().activeScreenId) ? get().activeScreenId : normalized.startScreenId;
    const firstNode = normalized.screens.find((screen) => screen.id === activeScreenId)?.nodes.slice(-1)[0];
    set({
      project: normalized,
      past: [],
      future: [],
      dirty: options.markSaved === false,
      activeScreenId,
      selectedIds: firstNode ? [firstNode.id] : [],
      editingTextId: null,
      fileHandleKey: options.handleKey ?? null,
      fileName: options.fileName ?? `${sanitizeFileName(normalized.name)}.tauri-studio.json`,
      lastSavedAt: options.markSaved ? nowIso() : null,
      ui: { ...get().ui, view: 'design', previewDevice: normalized.target, logicRuleId: null, logicBlockId: normalized.logicGraph.nodes[0]?.id ?? null },
      recoveredFromAutosave: false,
    });
    void get().autoConnectLibraries({ includeCatalog: options.autoConnectCatalog === true });
  },

  markSaved: ({ fileName, handleKey, at, method }) => {
    const state = get();
    const nextPrefs = rememberRecentProject(state.preferences, {
      name: state.project.name,
      fileName: fileName ?? state.fileName,
      savedAt: at ?? nowIso(),
      ...(handleKey && !handleKey.startsWith('fs:') ? { path: handleKey } : {}),
    }, state.appSettings.recentProjectsLimit);
    savePreferences(nextPrefs);
    set({
      dirty: false,
      lastSavedAt: at ?? nowIso(),
      fileName: fileName ?? state.fileName,
      ...(handleKey !== undefined ? { fileHandleKey: handleKey } : {}),
      preferences: nextPrefs,
    });
    get().log('success', `Проект сохранён${method === 'download' ? ' (скачан как файл)' : ''}: ${fileName ?? state.fileName}.`);
  },

  beginInteraction: () => {
    const state = get();
    set({ past: [...state.past.slice(-59), clone(state.project)], future: [] });
  },

  undo: () => {
    const state = get();
    if (!state.past.length) return;
    const previous = state.past[state.past.length - 1];
    const selection = validateSelection(previous, state.activeScreenId, state.selectedIds);
    set({
      project: previous,
      past: state.past.slice(0, -1),
      future: [clone(state.project), ...state.future].slice(0, 60),
      dirty: true,
      ...selection,
      editingTextId: null,
    });
  },

  redo: () => {
    const state = get();
    if (!state.future.length) return;
    const next = state.future[0];
    const selection = validateSelection(next, state.activeScreenId, state.selectedIds);
    set({
      project: next,
      past: [...state.past, clone(state.project)].slice(-60),
      future: state.future.slice(1),
      dirty: true,
      ...selection,
      editingTextId: null,
    });
  },

  autosaveNow: () => {
    const state = get();
    if (!state.appSettings.autosaveEnabled) return false;
    const ok = writeAutosave({
      savedAt: nowIso(),
      project: state.project,
      activeScreenId: state.activeScreenId,
      selectedIds: state.selectedIds,
    }, state.appSettings.autosaveLimitMb * 1024 * 1024);
    if (ok) set({ autosavedAt: nowIso(), recoveredFromAutosave: false });
    return ok;
  },

  setUI: (patch) => set({ ui: { ...get().ui, ...patch } }),

  setView: (view) => set({ ui: { ...get().ui, view } }),

  setActiveScreen: (screenId, options = {}) => {
    const state = get();
    if (!getScreen(state.project, screenId)) return;
    set({
      activeScreenId: screenId,
      selectedIds: [],
      editingTextId: null,
      ...(options.design === false ? {} : { ui: { ...state.ui, view: 'design' } }),
    });
  },

  log: (level, message) => {
    const state = get();
    const entry: LogEntry = { id: uid('log'), time: new Date().toLocaleTimeString('ru-RU'), level, message };
    const limit = Math.max(10, state.appSettings.logLimit);
    const patch: Partial<StudioState> = { logs: [...state.logs.slice(-(limit - 1)), entry] };
    if (level === 'error' && state.appSettings.logAutoOpenConsole) {
      patch.ui = { ...state.ui, bottomOpen: true, bottomTab: 'console' };
    }
    set(patch);
  },

  clearLogs: () => set({ logs: [] }),
  setProblems: (problems) => set({ problems }),

  select: (id, additive = false) => {
    const state = get();
    if (id === null) {
      set({ selectedIds: [], editingTextId: null });
      return;
    }
    if (!findNode(state.project, id)) return;
    if (additive) {
      const exists = state.selectedIds.includes(id);
      set({ selectedIds: exists ? state.selectedIds.filter((item) => item !== id) : [...state.selectedIds, id], editingTextId: null });
    } else {
      set({ selectedIds: [id], editingTextId: null, ui: { ...state.ui, rightOpen: true } });
    }
  },

  selectMany: (ids) => {
    const screen = screenOfProject(get().project, get().activeScreenId);
    const existing = new Set(screen.nodes.map((node) => node.id));
    set({ selectedIds: ids.filter((id) => existing.has(id)), editingTextId: null });
  },

  clearSelection: () => set({ selectedIds: [], editingTextId: null }),

  addComponent: (kind, position, parentId = null) => {
    const state = get();
    if (state.ui.view !== 'design') set({ ui: { ...state.ui, view: 'design' } });
    const screen = screenOfProject(state.project, state.activeScreenId);
    const definition = getComponentDef(kind, state.project.extensions);
    if (parentId) {
      const parent = screen.nodes.find((node) => node.id === parentId);
      if (!parent || !getComponentDef(parent.kind, state.project.extensions).container) {
        state.log('warn', 'Компонент можно вложить только в контейнер, карточку, панель или группу.');
        parentId = null;
      }
    }
    const node = createNodeForKind(kind, state.project.extensions, screen.nodes, position);
    if (parentId) node.parentId = parentId;
    state.mutate((draft) => {
      screenOfProject(draft, state.activeScreenId).nodes.push(node);
    });
    set({ selectedIds: [node.id], editingTextId: null, ui: { ...get().ui, rightTab: 'inspector', rightOpen: true } });
    get().rememberComponent(kind);
    get().log('info', `Добавлен компонент «${definition.label}» (${node.name}).`);
    return node.id;
  },

  updateNodeProps: (id, patch, options = {}) => {
    const state = get();
    state.mutate((draft) => {
      const found = findNode(draft, id);
      if (!found) return;
      Object.assign(found.node.props, patch);
    }, { history: options.history !== false });
  },

  updateNodesSilent: (patches) => {
    const state = get();
    const draft = clone(state.project);
    const screen = screenOfProject(draft, state.activeScreenId);
    let touched = false;
    for (const node of screen.nodes) {
      const patch = patches[node.id];
      if (!patch) continue;
      touched = true;
      if (patch.x !== undefined) node.props.x = Math.round(patch.x);
      if (patch.y !== undefined) node.props.y = Math.round(patch.y);
      if (patch.width !== undefined) node.props.width = Math.max(2, Math.round(patch.width));
      if (patch.height !== undefined) node.props.height = Math.max(2, Math.round(patch.height));
      if (patch.rotation !== undefined) node.props.rotation = patch.rotation;
    }
    if (touched) {
      draft.updatedAt = nowIso();
      set({ project: draft, dirty: true });
    }
  },

  renameNode: (id, name) => get().mutate((draft) => {
    const found = findNode(draft, id);
    if (found && name.trim()) found.node.name = name.trim().slice(0, 80);
  }),

  deleteNodes: (ids) => {
    const state = get();
    if (!ids.length) return;
    const screen = screenOfProject(state.project, state.activeScreenId);
    const roots = new Set(ids.filter((id) => screen.nodes.some((node) => node.id === id)));
    if (!roots.size) return;
    const removed = collectDescendants(screen, roots);
    state.mutate((draft) => {
      const target = screenOfProject(draft, state.activeScreenId);
      target.nodes = target.nodes.filter((node) => !removed.has(node.id));
      cleanLogicForRemovedNodes(draft, removed);
      cleanGraphForRemoved(draft, { nodes: removed });
      if (draft.startScreenId === target.id && target.nodes.length === 0) {
        // Starting screen may be empty; that's valid.
      }
    });
    set({ selectedIds: [], editingTextId: null });
    get().log('info', `Удалено компонентов: ${removed.size}.`);
  },

  duplicateNodes: (ids) => {
    const state = get();
    if (!ids.length) return;
    const screen = screenOfProject(state.project, state.activeScreenId);
    const rootSet = new Set(ids.filter((id) => screen.nodes.some((node) => node.id === id)));
    const all = collectDescendants(screen, rootSet);
    const idMap = new Map<string, string>();
    for (const id of all) idMap.set(id, uid('node'));
    const copies: SceneNode[] = [];
    for (const node of screen.nodes) {
      if (!all.has(node.id)) continue;
      const copy = clone(node);
      copy.id = idMap.get(node.id)!;
      copy.name = `${node.name} — копия`;
      if (copy.parentId && idMap.has(copy.parentId)) copy.parentId = idMap.get(copy.parentId)!;
      else if (rootSet.has(node.id)) copy.parentId = node.parentId;
      const offset = state.appSettings.canvasPasteOffset;
      copy.props.x += offset;
      copy.props.y += offset;
      copies.push(copy);
    }
    state.mutate((draft) => {
      screenOfProject(draft, state.activeScreenId).nodes.push(...copies);
    });
    set({ selectedIds: [...rootSet].map((id) => idMap.get(id)!).filter(Boolean) });
    get().log('info', `Создано копий: ${copies.length}.`);
  },

  copySelection: () => {
    const state = get();
    const screen = screenOfProject(state.project, state.activeScreenId);
    const ids = new Set(state.selectedIds);
    const all = collectDescendants(screen, ids);
    const nodes = screen.nodes.filter((node) => all.has(node.id)).map((node) => clone(node));
    if (!nodes.length) return;
    set({ nodesClipboard: nodes });
    state.log('info', `Скопировано компонентов: ${nodes.length}.`);
  },

  pasteClipboard: () => {
    const state = get();
    const clipboard = state.nodesClipboard;
    if (!clipboard?.length) return;
    const screen = screenOfProject(state.project, state.activeScreenId);
    const existingIds = new Set(screen.nodes.map((node) => node.id));
    const idMap = new Map<string, string>();
    for (const node of clipboard) idMap.set(node.id, uid('node'));
    const copies = clipboard.map((node) => {
      const copy = clone(node);
      copy.id = idMap.get(node.id)!;
      // If pasted into the same screen, do not keep parent links to components
      // that are not part of the copied subtree.
      copy.parentId = copy.parentId && idMap.has(copy.parentId) ? idMap.get(copy.parentId)! : null;
      const offset = state.appSettings.canvasPasteOffset;
      copy.props.x += offset;
      copy.props.y += offset;
      copy.name = `${node.name.replace(/ — копия$/, '')} — вставка`;
      return copy;
    });
    void existingIds;
    state.mutate((draft) => {
      screenOfProject(draft, state.activeScreenId).nodes.push(...copies);
    });
    set({ selectedIds: copies.filter((copy) => !copy.parentId).map((copy) => copy.id) });
    get().log('info', `Вставлено компонентов: ${copies.length}.`);
  },

  copyStyle: () => {
    const state = get();
    const found = findNode(state.project, state.selectedIds[0]);
    if (!found) return;
    const p = found.node.props;
    const styleKeys: (keyof NodeProps)[] = ['fill', 'border', 'radius', 'padding', 'margin', 'shadow', 'glow', 'blur', 'typography', 'opacity', 'overflow'];
    const style: Partial<NodeProps> = {};
    for (const key of styleKeys) (style as Record<string, unknown>)[key] = clone(p[key]);
    set({ propsClipboard: style });
    state.log('info', 'Стиль скопирован. Выберите другой компонент и нажмите «Вставить стиль».');
  },

  pasteStyle: () => {
    const state = get();
    if (!state.propsClipboard) return;
    const ids = state.selectedIds;
    if (!ids.length) return;
    state.mutate((draft) => {
      for (const id of ids) {
        const found = findNode(draft, id);
        if (found) Object.assign(found.node.props, clone(state.propsClipboard));
      }
    });
    state.log('success', `Стиль применён к компонентам: ${ids.length}.`);
  },

  groupSelection: () => {
    const state = get();
    const screen = screenOfProject(state.project, state.activeScreenId);
    const nodes = screen.nodes.filter((node) => state.selectedIds.includes(node.id));
    if (nodes.length < 2) {
      state.log('warn', 'Для группировки выберите минимум два компонента (Shift+клик).');
      return;
    }
    // Only top-most selected nodes become direct children of the new group.
    const selectedSet = new Set(nodes.map((node) => node.id));
    const roots = nodes.filter((node) => !node.parentId || !selectedSet.has(node.parentId));
    const pad = 16;
    const minX = Math.min(...roots.map((node) => node.props.x)) - pad;
    const minY = Math.min(...roots.map((node) => node.props.y)) - pad;
    const maxX = Math.max(...roots.map((node) => node.props.x + node.props.width)) + pad;
    const maxY = Math.max(...roots.map((node) => node.props.y + node.props.height)) + pad;
    const group = createNodeForKind('Group', state.project.extensions, screen.nodes, { x: Math.round(minX), y: Math.round(minY) });
    group.name = nextNodeName(screen, 'Group', 'Группа');
    group.props.width = Math.round(maxX - minX);
    group.props.height = Math.round(maxY - minY);
    const rootIds = new Set(roots.map((node) => node.id));
    state.mutate((draft) => {
      const target = screenOfProject(draft, state.activeScreenId);
      for (const node of target.nodes) if (rootIds.has(node.id)) node.parentId = group.id;
      target.nodes.push(group);
    });
    set({ selectedIds: [group.id] });
    get().log('success', `Создана группа из ${roots.length} компонентов.`);
  },

  alignSelection: (mode) => {
    const state = get();
    const screen = screenOfProject(state.project, state.activeScreenId);
    const selected = new Set(state.selectedIds);
    const boxes = screen.nodes.filter((node) => selected.has(node.id)).map(nodeBox);
    const patches = computeAlignment(boxes, mode);
    if (!Object.keys(patches).length) return;
    state.mutate((draft) => {
      const target = screenOfProject(draft, state.activeScreenId);
      for (const node of target.nodes) {
        const patch = patches[node.id];
        if (patch) {
          node.props.x = Math.round(patch.x);
          node.props.y = Math.round(patch.y);
        }
      }
    });
    state.log('info', `Выравнивание: ${mode}.`);
  },

  distributeSelection: (axis) => {
    const state = get();
    const screen = screenOfProject(state.project, state.activeScreenId);
    const selected = new Set(state.selectedIds);
    const boxes = screen.nodes.filter((node) => selected.has(node.id)).map(nodeBox);
    const patches = computeDistribution(boxes, axis);
    if (!Object.keys(patches).length) {
      if (boxes.length < 3) state.log('warn', 'Для распределения выберите минимум три компонента.');
      return;
    }
    state.mutate((draft) => {
      const target = screenOfProject(draft, state.activeScreenId);
      for (const node of target.nodes) {
        const patch = patches[node.id];
        if (patch) {
          node.props.x = Math.round(patch.x);
          node.props.y = Math.round(patch.y);
        }
      }
    });
    state.log('info', axis === 'horizontal' ? 'Распределение по горизонтали.' : 'Распределение по вертикали.');
  },

  ungroupSelection: () => {
    const state = get();
    const screen = screenOfProject(state.project, state.activeScreenId);
    const groupIds = state.selectedIds.filter((id) => screen.nodes.find((node) => node.id === id)?.kind === 'Group');
    if (!groupIds.length) {
      state.log('warn', 'Выберите группу (компонент Group) для разгруппировки.');
      return;
    }
    const groupSet = new Set(groupIds);
    const children = screen.nodes.filter((node) => node.parentId && groupSet.has(node.parentId));
    state.mutate((draft) => {
      const target = screenOfProject(draft, state.activeScreenId);
      for (const node of target.nodes) {
        if (node.parentId && groupSet.has(node.parentId)) {
          const group = target.nodes.find((candidate) => candidate.id === node.parentId);
          node.parentId = group?.parentId ?? null;
        }
      }
      target.nodes = target.nodes.filter((node) => !groupSet.has(node.id));
      cleanLogicForRemovedNodes(draft, groupSet);
    });
    set({ selectedIds: children.map((node) => node.id) });
    get().log('info', `Группа расформирована, освобождено компонентов: ${children.length}.`);
  },

  moveLayer: (id, direction) => {
    const state = get();
    state.mutate((draft) => {
      const screen = screenOfProject(draft, state.activeScreenId);
      const node = screen.nodes.find((candidate) => candidate.id === id);
      if (!node) return;
      // Only siblings (same parent) are reordered. Their array positions are
      // reused, so layers of other groups do not shift unexpectedly.
      const siblingIds = screen.nodes.filter((candidate) => candidate.parentId === node.parentId).map((candidate) => candidate.id);
      const from = siblingIds.indexOf(id);
      if (from === -1 || siblingIds.length < 2) return;
      let to = from;
      if (direction === 'up') to = Math.min(siblingIds.length - 1, from + 1);
      else if (direction === 'down') to = Math.max(0, from - 1);
      else if (direction === 'top') to = siblingIds.length - 1;
      else to = 0;
      if (to === from) return;
      siblingIds.splice(from, 1);
      siblingIds.splice(to, 0, id);
      const byId = new Map(screen.nodes.map((candidate) => [candidate.id, candidate]));
      const positions: number[] = [];
      screen.nodes.forEach((candidate, position) => {
        if (candidate.parentId === node.parentId) positions.push(position);
      });
      positions.forEach((position, index) => {
        screen.nodes[position] = byId.get(siblingIds[index])!;
      });
    });
  },

  moveInHierarchy: (dragId, targetId, position) => {
    const state = get();
    if (dragId === targetId) return;
    const screen = screenOfProject(state.project, state.activeScreenId);
    const drag = screen.nodes.find((node) => node.id === dragId);
    const target = screen.nodes.find((node) => node.id === targetId);
    if (!drag || !target) return;
    const descendants = collectDescendants(screen, new Set([dragId]));
    if (descendants.has(targetId)) {
      state.log('warn', 'Нельзя переместить компонент внутрь собственного потомка.');
      return;
    }
    if (position === 'inside' && !getComponentDef(target.kind, state.project.extensions).container) {
      state.log('warn', 'Внутрь можно перемещать только в контейнеры, карточки, панели, группы и другие контейнерные компоненты.');
      return;
    }
    state.mutate((draft) => {
      const current = screenOfProject(draft, state.activeScreenId);
      const movingNode = current.nodes.find((node) => node.id === dragId);
      const targetNode = current.nodes.find((node) => node.id === targetId);
      if (!movingNode || !targetNode) return;
      // A subtree stays contiguous so z-order matches the hierarchy.
      const moving = current.nodes.filter((node) => descendants.has(node.id));
      current.nodes = current.nodes.filter((node) => !descendants.has(node.id));
      movingNode.parentId = position === 'inside' ? targetId : targetNode.parentId;
      if (position === 'inside') {
        current.nodes.push(...moving);
      } else {
        let targetIndex = current.nodes.findIndex((node) => node.id === targetId);
        if (targetIndex === -1) {
          current.nodes.push(...moving);
          return;
        }
        if (position === 'after') targetIndex += 1;
        current.nodes.splice(targetIndex, 0, ...moving);
      }
    });
  },

  setParent: (id, parentId) => {
    const state = get();
    if (parentId === id) return;
    const screen = screenOfProject(state.project, state.activeScreenId);
    const node = screen.nodes.find((candidate) => candidate.id === id);
    if (!node) return;
    if (parentId) {
      const parent = screen.nodes.find((candidate) => candidate.id === parentId);
      if (!parent) return;
      if (collectDescendants(screen, new Set([id])).has(parentId)) return;
      if (!getComponentDef(parent.kind, state.project.extensions).container) {
        state.log('warn', 'Родительский компонент не является контейнером.');
        return;
      }
    }
    state.mutate((draft) => {
      const found = findNode(draft, id);
      if (found) found.node.parentId = parentId;
    });
  },

  addScreen: (type = 'screen', name) => {
    const state = get();
    const screen = createDefaultScreen(state.project.screens.length + 1, name);
    screen.type = type;
    if (type === 'window') screen.name = name ?? `Окно ${state.project.screens.filter((item) => item.type === 'window').length + 1}`;
    state.mutate((draft) => {
      draft.screens.push(screen);
    });
    set({ activeScreenId: screen.id, selectedIds: [], ui: { ...get().ui, view: 'design' } });
    get().log('success', `Создан ${type === 'window' ? 'окно' : 'экран'} «${screen.name}».`);
    return screen.id;
  },

  updateScreen: (id, patch) => get().mutate((draft) => {
    const screen = getScreen(draft, id);
    if (screen) Object.assign(screen, patch);
  }),

  deleteScreen: (id) => {
    const state = get();
    if (state.project.screens.length <= 1) {
      state.log('warn', 'В проекте должен остаться хотя бы один экран.');
      return;
    }
    const screen = getScreen(state.project, id);
    if (!screen) return;
    const nodeIds = new Set(screen.nodes.map((node) => node.id));
    state.mutate((draft) => {
      draft.screens = draft.screens.filter((item) => item.id !== id);
      cleanLogicForRemovedNodes(draft, nodeIds);
      draft.logic = draft.logic.filter((rule) => rule.sourceId !== `screen:${id}`);
      for (const rule of draft.logic) {
        for (const block of rule.blocks) block.actions = block.actions.filter((action) => action.type !== 'navigate' || action.screenId !== id);
      }
      draft.logic = draft.logic.filter((rule) => rule.blocks.length > 0 || ['onOpen', 'onClose', 'onTimer'].includes(rule.event));
      cleanGraphForRemoved(draft, { nodes: nodeIds, screenId: id });
      if (draft.startScreenId === id) draft.startScreenId = draft.screens[0].id;
    });
    if (state.activeScreenId === id) set({ activeScreenId: get().project.screens[0].id, selectedIds: [] });
    get().log('info', `Экран «${screen.name}» удалён.`);
  },

  duplicateScreen: (id) => {
    const state = get();
    const source = getScreen(state.project, id);
    if (!source) return;
    const copy = clone(source);
    copy.id = uid('screen');
    copy.name = `${source.name} — копия`;
    const idMap = new Map<string, string>();
    for (const node of copy.nodes) idMap.set(node.id, uid('node'));
    for (const node of copy.nodes) {
      node.id = idMap.get(node.id)!;
      if (node.parentId) node.parentId = idMap.get(node.parentId) ?? null;
    }
    state.mutate((draft) => {
      const index = draft.screens.findIndex((screen) => screen.id === id);
      draft.screens.splice(index + 1, 0, copy);
    });
    set({ activeScreenId: copy.id, selectedIds: [] });
    get().log('success', `Создана копия экрана «${source.name}».`);
  },

  setStartScreen: (id) => {
    const state = get();
    if (!getScreen(state.project, id)) return;
    state.mutate((draft) => {
      draft.startScreenId = id;
    });
    state.log('info', `Стартовый экран: ${getScreen(state.project, id)?.name}.`);
  },

  updateSettings: (patch) => get().mutate((draft) => {
    Object.assign(draft.settings, patch);
    if (patch.appVersion && /^\d+\.\d+\.\d+$/.test(patch.appVersion) === false) {
      // Keep editing fluid; validation reports the exact issue when saving/building.
      draft.settings.appVersion = patch.appVersion;
    }
  }),

  setTarget: (target) => {
    const state = get();
    if (state.project.target === target) return;
    state.mutate((draft) => {
      draft.target = target;
    });
    set({ ui: { ...get().ui, previewDevice: target, autoFit: false } });
    state.log('info', `Целевое устройство конструктора: ${target === 'mobile' ? 'Mobile' : 'Desktop'}.`);
  },

  addResources: async (files) => {
    const state = get();
    const added: Resource[] = [];
    const errors: string[] = [];
    for (const file of files) {
      if (file.size > 8 * 1024 * 1024) {
        errors.push(`${file.name}: файл больше 8 МБ не встраивается в JSON-проект`);
        continue;
      }
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error ?? new Error('Ошибка чтения файла'));
          reader.readAsDataURL(file);
        });
        added.push({ id: uid('res'), name: file.name, mime: file.type || 'application/octet-stream', size: file.size, folder: '', dataUrl, createdAt: nowIso() });
      } catch (error) {
        errors.push(`${file.name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (added.length) {
      state.mutate((draft) => {
        draft.resources.push(...added);
      });
      state.log('success', `Импортировано ресурсов: ${added.length}.`);
    }
    for (const error of errors) state.log('error', error);
  },

  removeResource: (id) => {
    const state = get();
    state.mutate((draft) => {
      draft.resources = draft.resources.filter((resource) => resource.id !== id);
      for (const screen of draft.screens) {
        for (const node of screen.nodes) {
          if (node.props.resourceId === id) node.props.resourceId = '';
        }
      }
    });
  },

  renameResource: (id, name) => {
    if (!name.trim()) return;
    get().mutate((draft) => {
      const resource = draft.resources.find((item) => item.id === id);
      if (resource) resource.name = name.trim().slice(0, 120);
    });
  },

  addVariable: (variable) => {
    const state = get();
    const baseName = variable?.name?.trim() || `variable${state.project.variables.length + 1}`;
    let name = baseName;
    let suffix = 1;
    while (state.project.variables.some((item) => item.name === name)) name = `${baseName}${++suffix}`;
    const next: ProjectVariable = { name, type: variable?.type ?? 'string', initial: variable?.initial ?? '', description: variable?.description ?? '' };
    state.mutate((draft) => {
      draft.variables.push(next);
    });
    state.log('info', `Добавлена переменная ${name}.`);
  },

  updateVariable: (name, patch) => {
    const state = get();
    const old = state.project.variables.find((item) => item.name === name);
    if (!old) return;
    const nextName = patch.name?.trim() || name;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(nextName)) {
      state.log('error', 'Имя переменной должно начинаться с буквы или _ и содержать только буквы, цифры и _.');
      return;
    }
    if (nextName !== name && state.project.variables.some((item) => item.name === nextName)) {
      state.log('error', `Переменная ${nextName} уже существует.`);
      return;
    }
    state.mutate((draft) => {
      const variable = draft.variables.find((item) => item.name === name);
      if (!variable) return;
      Object.assign(variable, patch, { name: nextName });
      const renameCondition = (condition: LogicCondition | null) => {
        if (condition && condition.variable === name) condition.variable = nextName;
      };
      const renameAction = (action: LogicAction) => {
        if ((action.type === 'setVariable' || action.type === 'math') && action.name === name) action.name = nextName;
      };
      for (const rule of draft.logic) {
        renameCondition(rule.condition);
        for (const block of rule.blocks) {
          renameCondition(block.condition);
          block.actions.forEach(renameAction);
        }
      }
      for (const node of draft.logicGraph?.nodes ?? []) {
        if (node.kind === 'condition') renameCondition(node.condition ?? null);
        if (node.kind === 'action' && node.action) renameAction(node.action);
      }
    });
  },

  removeVariable: (name) => {
    const state = get();
    const graphUsed = state.project.logicGraph?.nodes.some((node) => (node.kind === 'condition' && node.condition?.variable === name) || (node.kind === 'action' && node.action && (node.action.type === 'setVariable' || node.action.type === 'math') && node.action.name === name));
    const used = graphUsed || state.project.logic.some((rule) => rule.condition?.variable === name || rule.blocks.some((block) => block.condition?.variable === name || block.actions.some((action) => (action.type === 'setVariable' || action.type === 'math') && action.name === name)));
    if (used) {
      state.log('error', `Переменная ${name} используется в логике. Сначала измените или удалите связанные правила.`);
      return;
    }
    state.mutate((draft) => {
      draft.variables = draft.variables.filter((item) => item.name !== name);
    });
  },

  addRule: (sourceId, event = 'onClick') => {
    const state = get();
    const screen = screenOfProject(state.project, state.activeScreenId);
    let source = sourceId;
    if (!source) {
      if (event === 'onOpen' || event === 'onClose' || event === 'onTimer') source = `screen:${screen.id}`;
      else source = state.selectedIds[0] ?? screen.nodes.slice(-1)[0]?.id;
    }
    if (!source) {
      state.log('warn', 'Сначала добавьте компонент или экран, затем создайте правило.');
      return null;
    }
    const rule: LogicRule = {
      id: uid('rule'),
      name: event === 'onClick' && source === (state.selectedIds[0] ?? '') ? `Клик по «${screen.nodes.find((node) => node.id === source)?.name ?? 'компоненту'}»` : `Событие ${event}`,
      enabled: true,
      sourceId: source,
      event,
      ...(event === 'onTimer' ? { timerMs: 1000 } : {}),
      condition: null,
      blocks: [{ id: uid('block'), condition: null, actions: [] }],
    };
    state.mutate((draft) => {
      draft.logic.push(rule);
    });
    set({ ui: { ...get().ui, logicRuleId: rule.id, view: 'logic' } });
    return rule.id;
  },

  updateRule: (id, recipe) => get().mutate((draft) => {
    const rule = draft.logic.find((item) => item.id === id);
    if (rule) recipe(rule);
  }),

  removeRule: (id) => {
    const state = get();
    state.mutate((draft) => {
      draft.logic = draft.logic.filter((rule) => rule.id !== id);
    });
    if (state.ui.logicRuleId === id) set({ ui: { ...get().ui, logicRuleId: null } });
    state.log('info', 'Правило логики удалено.');
  },

  duplicateRule: (id) => {
    const state = get();
    const source = state.project.logic.find((rule) => rule.id === id);
    if (!source) return;
    const copy = clone(source);
    copy.id = uid('rule');
    copy.name = `${source.name} — копия`;
    for (const block of copy.blocks) {
      block.id = uid('block');
      for (const action of block.actions) action.id = uid('act');
    }
    state.mutate((draft) => {
      const index = draft.logic.findIndex((rule) => rule.id === id);
      draft.logic.splice(index + 1, 0, copy);
    });
    set({ ui: { ...get().ui, logicRuleId: copy.id } });
  },

  addLogicBlock: (kind, options = {}) => {
    const state = get();
    const screen = screenOfProject(state.project, state.activeScreenId);
    const position = nextBlockPosition(state.project.logicGraph, kind);
    const x = options.x ?? position.x;
    const y = options.y ?? position.y;
    const node: LogicBlockNode =
      kind === 'event'
        ? {
            id: uid('blk'),
            kind,
            x,
            y,
            sourceId: options.sourceId ?? (options.event === 'onOpen' || options.event === 'onClose' || options.event === 'onTimer' ? `screen:${screen.id}` : state.selectedIds[0] ?? screen.nodes.slice(-1)[0]?.id ?? `screen:${screen.id}`),
            event: options.event ?? (state.project.logicGraph.nodes.some((item) => item.sourceId === state.selectedIds[0] || item.sourceId === `screen:${screen.id}`) ? 'onOpen' : 'onClick'),
            ...((options.event ?? 'onClick') === 'onTimer' ? { timerMs: 1000 } : {}),
          }
        : kind === 'condition'
          ? {
              id: uid('blk'),
              kind,
              x,
              y,
              condition: options.condition ?? createCondition(options.variable ?? state.project.variables[0]?.name ?? 'counter'),
            }
          : {
              id: uid('blk'),
              kind,
              x,
              y,
              action: options.action ?? createAction('alert'),
            };
    // Event blocks need a valid source for the current screen/node.
    if (node.kind === 'event') {
      const sourceId = node.sourceId ?? '';
      const isScreen = sourceId.startsWith('screen:');
      if (isScreen) {
        const screenId = sourceId.slice('screen:'.length);
        if (!state.project.screens.some((item) => item.id === screenId)) {
          node.sourceId = `screen:${screen.id}`;
        }
        if (!['onOpen', 'onClose', 'onTimer'].includes(node.event ?? '')) node.event = 'onOpen';
      } else if (!findNode(state.project, sourceId)) {
        node.sourceId = `screen:${screen.id}`;
        node.event = ['onOpen', 'onClose', 'onTimer'].includes(node.event ?? '') ? node.event : 'onOpen';
      }
      if (node.event === 'onTimer') node.timerMs = Math.max(50, Number(node.timerMs) || 1000);
      else delete node.timerMs;
    }
    state.mutate((draft) => {
      draft.logicGraph.nodes.push(node);
    });
    set({ ui: { ...get().ui, logicMode: 'blocks', logicBlockId: node.id, view: 'logic' } });
    return node.id;
  },

  updateLogicBlock: (id, patch) => get().mutate((draft) => {
    const node = draft.logicGraph.nodes.find((item) => item.id === id);
    if (!node) return;
    // Never allow the kind to change through a generic patch.
    const { kind: _kind, id: _id, ...safe } = patch;
    Object.assign(node, safe);
    if (node.kind === 'event') {
      if (node.event === 'onTimer') node.timerMs = Math.max(50, Number(node.timerMs) || 1000);
      else delete node.timerMs;
    }
  }),

  moveLogicBlock: (id, x, y) => get().mutate((draft) => {
    const node = draft.logicGraph.nodes.find((item) => item.id === id);
    if (node) {
      node.x = Math.max(0, Math.round(x));
      node.y = Math.max(0, Math.round(y));
    }
  }, { history: false }),

  removeLogicBlock: (id) => {
    const state = get();
    const exists = state.project.logicGraph.nodes.some((node) => node.id === id);
    if (!exists) return;
    state.mutate((draft) => {
      const next = removeBlock(draft.logicGraph, id);
      draft.logicGraph = next;
    });
    if (state.ui.logicBlockId === id) {
      set({ ui: { ...get().ui, logicBlockId: get().project.logicGraph.nodes[0]?.id ?? null } });
    }
    state.log('info', 'Блок логики удалён вместе со связями.');
  },

  connectLogicBlocks: (from, fromPort, to) => {
    const state = get();
    const result = connectBlocks(state.project.logicGraph, from, fromPort, to);
    if (result.error) {
      state.log('warn', result.error);
      return false;
    }
    state.mutate((draft) => {
      draft.logicGraph = result.graph;
    });
    return true;
  },

  removeLogicWire: (id) => {
    const state = get();
    if (!state.project.logicGraph.wires.some((wire) => wire.id === id)) return;
    state.mutate((draft) => {
      draft.logicGraph = removeWire(draft.logicGraph, id);
    });
  },

  clearLogicGraph: () => {
    const state = get();
    if (!state.project.logicGraph.nodes.length) return;
    state.mutate((draft) => {
      draft.logicGraph = { nodes: [], wires: [] };
    });
    set({ ui: { ...get().ui, logicBlockId: null } });
    state.log('info', 'Блочная логика очищена.');
  },

  installExtension: (extension) => {
    const state = get();
    state.mutate((draft) => {
      draft.extensions = draft.extensions.filter((item) => item.id !== extension.id);
      draft.extensions.push(extension);
    });
    state.log('success', `Расширение «${extension.name}» ${extension.version} установлено.`);
  },

  uninstallExtension: (id) => {
    const state = get();
    const used = state.project.screens.some((screen) => screen.nodes.some((node) => node.extra?.extensionId === id));
    if (used) {
      state.log('error', 'Нельзя удалить расширение: его компоненты используются на экранах. Сначала удалите эти компоненты.');
      return;
    }
    state.mutate((draft) => {
      draft.extensions = draft.extensions.filter((item) => item.id !== id);
    });
    state.log('info', 'Расширение удалено.');
  },

  autoConnectLibraries: async (options = {}) => {
    const state = get();
    const referencedIds = new Set<string>();
    for (const screen of state.project.screens) {
      for (const node of screen.nodes) {
        const id = node.extra?.extensionId;
        if (typeof id === 'string' && id) referencedIds.add(id);
      }
    }
    const validation = {
      checkVersion: state.appSettings.extCheckVersion,
      checkDependencies: state.appSettings.extCheckDependencies,
      checkConflicts: state.appSettings.extCheckConflicts,
      checkDangerousKeys: state.appSettings.extCheckDangerousKeys,
      checkChecksum: state.appSettings.extCheckChecksum,
      maxManifestKb: state.appSettings.extMaxManifestKb,
      maxComponents: state.appSettings.extMaxComponents,
    };
    const result = await autoConnectExtensions(state.project.extensions, {
      includeCatalog: options.includeCatalog === true,
      referencedExtensionIds: [...referencedIds],
      validation,
    });
    const current = get();
    const existingIds = new Set(current.project.extensions.map((extension) => extension.id));
    const toAdd = result.added.filter((extension) => !existingIds.has(extension.id));
    if (toAdd.length) {
      set({
        project: {
          ...current.project,
          extensions: [...current.project.extensions, ...toAdd],
        },
      });
      current.log('info', `Автоматически подключены библиотеки: ${toAdd.map((extension) => `${extension.name} ${extension.version}`).join(', ')}. Их компоненты доступны в палитре.`);
    }
    if (result.errors.length) {
      current.log('warn', `Автоподключение библиотек: ${result.errors.join(' ')}`);
    }
  },

  setTheme: (theme) => {
    const next = { ...get().preferences, theme };
    savePreferences(next);
    set({ preferences: next });
  },

  setPreferences: (patch) => {
    const next = { ...get().preferences, ...patch };
    savePreferences(next);
    set({ preferences: next });
  },

  toggleFavorite: (kind) => {
    const state = get();
    const favorites = state.preferences.favorites.includes(kind)
      ? state.preferences.favorites.filter((item) => item !== kind)
      : [...state.preferences.favorites, kind];
    state.setPreferences({ favorites });
  },

  rememberComponent: (kind) => {
    const state = get();
    const recentComponents = [kind, ...state.preferences.recentComponents.filter((item) => item !== kind)].slice(0, 12);
    state.setPreferences({ recentComponents });
  },

  addRecentProject: (recent) => {
    const next = rememberRecentProject(get().preferences, recent, get().appSettings.recentProjectsLimit);
    savePreferences(next);
    set({ preferences: next });
  },

  setAppSetting: (key, value) => {
    const state = get();
    const next = sanitizeSettings({ ...state.appSettings, [key]: value });
    saveSettings(next);
    set({ appSettings: next });
  },

  resetAppSettings: (group) => {
    const state = get();
    let next: AppSettings;
    if (group) {
      const patch: Record<string, boolean | number | string> = {};
      for (const def of SETTINGS) if (def.group === group) patch[def.key] = def.default;
      next = sanitizeSettings({ ...state.appSettings, ...patch });
    } else {
      next = { ...DEFAULT_SETTINGS };
    }
    saveSettings(next);
    set({ appSettings: next });
  },

  forgetAutosave: () => {
    clearAutosave();
    set({ autosavedAt: null, recoveredFromAutosave: false });
  },
}));

// Fresh workspace: automatically connect the bundled component libraries so a
// beginner can use their components without visiting the marketplace first.
void useStudio.getState().autoConnectLibraries({
  includeCatalog: !bootEnvelope && initialProject.extensions.length === 0,
}).catch(() => {});

export const studioActions = () => useStudio.getState();

/** Convenience selectors used across panels. */
export function useActiveScreen(): Screen {
  return useStudio((state) => state.project.screens.find((screen) => screen.id === state.activeScreenId) ?? state.project.screens[0]);
}

export function useSelectedNode(): SceneNode | null {
  return useStudio((state) => {
    const screen = state.project.screens.find((item) => item.id === state.activeScreenId);
    return screen?.nodes.find((node) => node.id === state.selectedIds[0]) ?? null;
  });
}

export function problemLabel(severity: Problem['severity']): string {
  return severity === 'error' ? 'Ошибка' : severity === 'warning' ? 'Предупреждение' : 'Совет';
}

/** Create a blank project through the store (used by the project centre). */
export function newProjectInStore(name: string, target: DeviceTarget, withStarter: boolean): Project {
  return withStarter ? createStarterProject(name, target) : createEmptyProject(name, target);
}

export type { ConditionOperator, LogicBlock };
