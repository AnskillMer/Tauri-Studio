import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  Bug,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Code2,
  Download,
  Eye,
  FileJson,
  FolderOpen,
  FolderPlus,
  GraduationCap,
  Hammer,
  Info,
  Keyboard,
  Layers,
  LayoutPanelLeft,
  Maximize2,
  Monitor,
  Moon,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Play,
  Plus,
  Puzzle,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  Terminal,
  Undo2,
  Workflow,
  X,
  Library,
} from 'lucide-react';
import { clamp, deviceSize, type DeviceTarget } from './model';
import { generateAppFiles, generateProjectJson } from './generator';
import { diagnoseProject } from './diagnostics';
import {
  downloadTextFile,
  openProjectFile,
  openProjectFolder,
  saveProjectFile,
  saveLayoutState,
} from './persistence';
import { studioActions, useStudio, type BottomTab, type LogEntry, type ViewMode } from './store';
import { IconButton } from './components/ui';
import LeftPanel, { GlobalSearchModal } from './components/LeftPanel';
import RightPanel from './components/RightPanel';
import DesignView from './components/DesignView';
import LogicEditor from './components/LogicEditor';
import CodeView from './components/CodeView';
import BottomPanel from './components/BottomPanel';
import PreviewModal, { PreviewStage } from './components/PreviewModal';
import BuildManager from './components/BuildManager';
import ExtensionsManager from './components/ExtensionsManager';
import CatalogModal from '../catalog/ui/CatalogModal';
import ProjectCenter from './components/ProjectCenter';
import ShortcutsModal from './components/ShortcutsModal';
import BeginnerGuide from './components/BeginnerGuide';
import SigningManager from './components/SigningManager';
import SettingsModal from './components/SettingsModal';
import UpdateModal from './components/UpdateModal';
import CommandPalette from './components/CommandPalette';
import { ContextMenu, type ContextMenuRequest } from './components/ContextMenu';
import { confirmDialog } from './confirm';
import { Modal } from './components/ui';
import { applySettingsToDocument } from './settings';
import { useUpdater } from './useUpdater';
import { APP_LICENSE, APP_LICENSE_NAME, APP_LICENSE_URL, APP_RELEASES_URL, APP_REPO_URL } from './meta';
import { shouldShowWelcomeGuide } from './guide';
import { createStudioCommands, type PaletteCommand } from './commands';

type MenuId = 'file' | 'edit' | 'view' | 'project' | 'build' | 'help';

interface MenuAction {
  label: string;
  shortcut?: string;
  icon?: React.ReactNode;
  checked?: boolean;
  disabled?: boolean;
  danger?: boolean;
  onSelect: () => void;
}

type MenuEntry = MenuAction | { separator: true };

const VIEWS: { value: ViewMode; label: string; icon: React.ReactNode; title: string }[] = [
  { value: 'design', label: 'Дизайн', icon: <LayoutPanelLeft size={14} />, title: 'Визуальный конструктор' },
  { value: 'logic', label: 'Логика', icon: <Workflow size={14} />, title: 'События, условия и действия' },
  { value: 'code', label: 'Код', icon: <Code2 size={14} />, title: 'React TSX, JSON проекта и CSS' },
  { value: 'preview', label: 'Предпросмотр', icon: <Eye size={14} />, title: 'Запуск приложения на том же runtime' },
];

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = IS_MAC ? '⌘' : 'Ctrl';

function formatClock(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('ru-RU');
}

function logError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export default function App() {
  const project = useStudio((state) => state.project);
  const activeScreenId = useStudio((state) => state.activeScreenId);
  const selectedIds = useStudio((state) => state.selectedIds);
  const dirty = useStudio((state) => state.dirty);
  const fileName = useStudio((state) => state.fileName);
  const lastSavedAt = useStudio((state) => state.lastSavedAt);
  const autosavedAt = useStudio((state) => state.autosavedAt);
  const recoveredFromAutosave = useStudio((state) => state.recoveredFromAutosave);
  const ui = useStudio((state) => state.ui);
  const preferences = useStudio((state) => state.preferences);
  const settings = useStudio((state) => state.appSettings);
  const canUndo = useStudio((state) => state.past.length > 0);
  const canRedo = useStudio((state) => state.future.length > 0);
  const logs = useStudio((state) => state.logs);
  const hasNodesClipboard = useStudio((state) => Boolean(state.nodesClipboard));
  const hasStyleClipboard = useStudio((state) => Boolean(state.propsClipboard));

  const setUI = useStudio((state) => state.setUI);
  const setTheme = useStudio((state) => state.setTheme);
  const setPreferences = useStudio((state) => state.setPreferences);
  const openUpdates = () => {
    setUpdateOpen(true);
    if (updater.state.status !== 'available' && updater.state.status !== 'installing') void updater.check(true);
  };

  const [openMenu, setOpenMenu] = useState<MenuId | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const updater = useUpdater();
  const [tabMenu, setTabMenu] = useState<ContextMenuRequest | null>(null);
  const [previewRunKey, setPreviewRunKey] = useState(0);
  const [dragging, setDragging] = useState<'left' | 'right' | 'bottom' | null>(null);
  const dragRef = useRef<{ kind: 'left' | 'right' | 'bottom'; startX: number; startY: number; start: number } | null>(null);
  const bootProjectRef = useRef(project);

  const activeScreen = project.screens.find((screen) => screen.id === activeScreenId) ?? project.screens[0];
  const problems = useMemo(() => diagnoseProject(project), [project]);
  const errorCount = problems.filter((problem) => problem.severity === 'error').length;
  const warningCount = problems.filter((problem) => problem.severity === 'warning').length;
  const logErrorCount = logs.filter((entry) => entry.level === 'error').length;
  const { width: canvasWidth, height: canvasHeight } = deviceSize(project, project.target);

  /* ------------------------------ Diagnostics ------------------------------ */
  useEffect(() => {
    useStudio.getState().setProblems(problems);
  }, [problems]);

  /* ------------------------------- Settings -------------------------------- */
  // Global settings drive CSS variables (font size, radii, animations, topbar
  // height, focus ring) and compact/layout data attributes.
  useEffect(() => {
    applySettingsToDocument(settings);
  }, [settings]);

  // Apply panel-size settings when the user changes them. Values restored from
  // the remembered layout at boot are intentionally left untouched.
  const prevLayoutSettings = useRef({
    left: settings.layoutLeftWidth,
    right: settings.layoutRightWidth,
    bottom: settings.layoutBottomHeight,
  });
  useEffect(() => {
    const prev = prevLayoutSettings.current;
    const patch: { leftWidth?: number; rightWidth?: number; bottomHeight?: number } = {};
    if (prev.left !== settings.layoutLeftWidth) patch.leftWidth = settings.layoutLeftWidth;
    if (prev.right !== settings.layoutRightWidth) patch.rightWidth = settings.layoutRightWidth;
    if (prev.bottom !== settings.layoutBottomHeight) patch.bottomHeight = settings.layoutBottomHeight;
    prevLayoutSettings.current = {
      left: settings.layoutLeftWidth,
      right: settings.layoutRightWidth,
      bottom: settings.layoutBottomHeight,
    };
    if (Object.keys(patch).length) setUI(patch);
  }, [settings.layoutLeftWidth, settings.layoutRightWidth, settings.layoutBottomHeight, setUI]);

  // Remember panel visibility and sizes between launches when enabled.
  useEffect(() => {
    if (!settings.layoutRemember) return;
    saveLayoutState({
      leftOpen: ui.leftOpen,
      rightOpen: ui.rightOpen,
      bottomOpen: ui.bottomOpen,
      leftWidth: ui.leftWidth,
      rightWidth: ui.rightWidth,
      bottomHeight: ui.bottomHeight,
    });
  }, [settings.layoutRemember, ui.leftOpen, ui.rightOpen, ui.bottomOpen, ui.leftWidth, ui.rightWidth, ui.bottomHeight]);

  /* ------------------------------ Autosave --------------------------------- */
  // The initial boot project is already restored from autosave; write a new
  // autosave only after the user actually changes the document (debounced).
  useEffect(() => {
    if (!settings.autosaveEnabled) return;
    if (project === bootProjectRef.current) return;
    const timer = window.setTimeout(() => {
      useStudio.getState().autosaveNow();
    }, settings.autosaveDelayMs);
    return () => window.clearTimeout(timer);
  }, [project, activeScreenId, settings.autosaveEnabled, settings.autosaveDelayMs]);

  useEffect(() => {
    const flush = () => {
      useStudio.getState().autosaveNow();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    const store = useStudio.getState();
    if (store.recoveredFromAutosave) {
      store.log('info', 'Проект восстановлен из локального автосохранения. Сохраните его в файл, чтобы не потерять при очистке данных браузера или приложения.');
    }
    const hasRecoveredWork = store.recoveredFromAutosave || store.preferences.recentProjects.length > 0;
    if (shouldShowWelcomeGuide(hasRecoveredWork)) {
      store.setUI({ guideOpen: true });
    }
  }, []);

  /* ------------------------------- Actions --------------------------------- */
  const notifyError = useCallback((message: string) => {
    const store = useStudio.getState();
    store.log('error', message);
    store.setUI({ bottomOpen: true, bottomTab: 'console' });
  }, []);

  const saveProject = useCallback(async (saveAs = false) => {
    const store = useStudio.getState();
    try {
      const result = await saveProjectFile(store.project, { saveAs, handleKey: store.fileHandleKey ?? undefined });
      store.markSaved({ fileName: result.fileName, handleKey: result.handleKey ?? null, method: result.method });
    } catch (error) {
      const message = logError(error);
      if (/отменено пользователем/i.test(message)) store.log('info', 'Сохранение отменено: файл не выбран.');
      else notifyError(`Не удалось сохранить проект: ${message}`);
    }
  }, [notifyError]);

  const openProject = useCallback(async () => {
    const store = useStudio.getState();
    if (store.appSettings.confirmUnsavedOpen && store.dirty && !(await confirmDialog(`В проекте «${store.project.name}» есть несохранённые изменения. Открыть другой проект? Несохранённые правки будут потеряны (автосохранение перезапишется).`, { title: 'Несохранённые изменения', okLabel: 'Открыть', cancelLabel: 'Отмена' }))) return;
    try {
      const opened = await openProjectFile();
      if (!opened) return;
      store.replaceProject(opened.project, { fileName: opened.fileName, handleKey: opened.handleKey ?? null, markSaved: true });
      store.addRecentProject({ name: opened.project.name, fileName: opened.fileName, savedAt: new Date().toISOString(), ...(opened.path ? { path: opened.path } : {}) });
      store.log('success', `Открыт проект «${opened.project.name}» (${opened.fileName}).`);
    } catch (error) {
      notifyError(`Не удалось открыть проект: ${logError(error)}`);
    }
  }, [notifyError]);

  const openFolderProject = useCallback(async () => {
    const store = useStudio.getState();
    if (store.appSettings.confirmUnsavedOpen && store.dirty && !(await confirmDialog(`В проекте «${store.project.name}» есть несохранённые изменения. Открыть проект из другой папки? Несохранённые правки будут потеряны (автосохранение перезапишется).`, { title: 'Несохранённые изменения', okLabel: 'Открыть папку', cancelLabel: 'Отмена' }))) return;
    try {
      const opened = await openProjectFolder();
      if (!opened) return;
      store.replaceProject(opened.project, { fileName: opened.fileName, handleKey: opened.handleKey ?? null, markSaved: true });
      store.addRecentProject({ name: opened.project.name, fileName: opened.fileName, savedAt: new Date().toISOString(), ...(opened.path ? { path: opened.path } : {}) });
      store.log('success', `Открыт проект «${opened.project.name}» из папки (${opened.path ?? opened.fileName}).`);
    } catch (error) {
      notifyError(`Не удалось открыть проект из папки: ${logError(error)}`);
    }
  }, [notifyError]);

  const exportProjectJson = useCallback(() => {
    const store = useStudio.getState();
    const name = `${store.project.name.trim().replace(/[\\/:*?"<>|]+/g, '-') || 'tauri-app'}.tauri-studio.json`;
    downloadTextFile(generateProjectJson(store.project), name, 'application/json');
    store.log('success', `JSON проекта скачан: ${name}.`);
  }, []);

  const exportAppSource = useCallback(() => {
    const store = useStudio.getState();
    const files = generateAppFiles(store.project);
    const app = files.find((file) => file.path === 'src/App.tsx');
    if (app) downloadTextFile(app.contents, 'App.tsx', 'text/plain');
    store.log('info', 'Сгенерированный App.tsx скачан. Файл runtime.tsx доступен на вкладке «Код» → TSX.');
  }, []);

  const focusNode = useCallback((nodeId: string) => {
    const store = useStudio.getState();
    const owner = store.project.screens.find((screen) => screen.nodes.some((node) => node.id === nodeId));
    if (!owner) return;
    if (owner.id !== store.activeScreenId) store.setActiveScreen(owner.id);
    store.select(nodeId);
    store.setUI({ view: 'design', rightOpen: true, rightTab: 'inspector' });
  }, []);

  /* ------------------------------ Runtimes ---------------------------------- */
  const onInlineRuntimeEvent = useCallback((message: string) => {
    useStudio.getState().log('info', `Предпросмотр: ${message}`);
  }, []);

  const restartInlinePreview = useCallback(() => {
    setPreviewRunKey((value) => value + 1);
    useStudio.getState().log('info', 'Предпросмотр перезапущен: состояние экранов и переменных сброшено к начальному.');
  }, []);

  /* ------------------------------ Splitters -------------------------------- */
  const startResize = useCallback((kind: 'left' | 'right' | 'bottom', event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const state = useStudio.getState().ui;
    dragRef.current = {
      kind,
      startX: event.clientX,
      startY: event.clientY,
      start: kind === 'left' ? state.leftWidth : kind === 'right' ? state.rightWidth : state.bottomHeight,
    };
    setDragging(kind);
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const store = useStudio.getState();
      if (drag.kind === 'left') {
        store.setUI({ leftWidth: clamp(Math.round(drag.start + event.clientX - drag.startX), 220, 480) });
      } else if (drag.kind === 'right') {
        store.setUI({ rightWidth: clamp(Math.round(drag.start - (event.clientX - drag.startX)), 260, 560) });
      } else {
        const maxHeight = Math.max(160, window.innerHeight - 320);
        store.setUI({ bottomHeight: clamp(Math.round(drag.start - (event.clientY - drag.startY)), 88, maxHeight) });
      }
    };
    const onUp = () => {
      dragRef.current = null;
      setDragging(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    document.body.classList.add('is-resizing');
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.body.classList.remove('is-resizing');
    };
  }, [dragging]);

  /* ------------------------------ Shortcuts -------------------------------- */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const target = event.target as HTMLElement | null;
      const inField = Boolean(target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable));
      const store = useStudio.getState();

      if (mod && key === 'k') {
        event.preventDefault();
        store.setUI({ globalSearchOpen: !store.ui.globalSearchOpen });
        return;
      }
      if (mod && key === 's') {
        event.preventDefault();
        void saveProject(event.shiftKey);
        return;
      }
      if (mod && key === 'o') {
        event.preventDefault();
        void openProject();
        return;
      }
      if (mod && key === ',') {
        event.preventDefault();
        store.setUI({ settingsOpen: !store.ui.settingsOpen });
        return;
      }
      if (key === 'f5') {
        event.preventDefault();
        store.setUI({ previewOpen: true });
        return;
      }
      if ((mod && event.shiftKey && key === 'p') || key === 'f1') {
        event.preventDefault();
        store.setUI({ commandPaletteOpen: !store.ui.commandPaletteOpen });
        return;
      }
      if (inField) return;
      if (mod && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if (mod && key === 'y') {
        event.preventDefault();
        store.redo();
        return;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openProject, saveProject]);

  /* ------------------------------- Menus ----------------------------------- */
  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest('.menu-root')) setOpenMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  async function closeTab(screenId: string) {
    const store = useStudio.getState();
    if (store.project.screens.length <= 1) {
      store.log('warn', 'В проекте должен остаться хотя бы один экран — удаление последнего экрана заблокировано.');
      return;
    }
    const screen = store.project.screens.find((item) => item.id === screenId);
    if (!screen) return;
    const hasNodes = screen.nodes.length > 0;
    if (store.appSettings.confirmDeleteScreen && hasNodes && !(await confirmDialog(`Удалить ${screen.type === 'window' ? 'окно' : 'экран'} «${screen.name}» и все его компоненты (${screen.nodes.length})? Действие можно отменить через Ctrl+Z.`, { title: 'Удаление экрана', okLabel: 'Удалить', cancelLabel: 'Отмена' }))) return;
    store.deleteScreen(screenId);
  }

  function renameScreen(screenId: string, currentName: string) {
    const next = window.prompt('Переименовать экран', currentName);
    if (next && next.trim()) useStudio.getState().updateScreen(screenId, { name: next.trim().slice(0, 60) });
  }

  function openScreenMenu(event: React.MouseEvent, screenId: string) {
    event.preventDefault();
    event.stopPropagation();
    const store = useStudio.getState();
    const screen = store.project.screens.find((item) => item.id === screenId);
    if (!screen) return;
    setTabMenu({
      x: event.clientX,
      y: event.clientY,
      title: `${screen.type === 'window' ? 'Окно' : 'Экран'} «${screen.name}»`,
      entries: [
        { label: 'Открыть', icon: <Eye size={14} />, disabled: screen.id === store.activeScreenId, onSelect: () => store.setActiveScreen(screen.id) },
        { label: 'Переименовать…', icon: <Settings2 size={14} />, onSelect: () => renameScreen(screen.id, screen.name) },
        { label: 'Дублировать', icon: <Square size={14} />, onSelect: () => store.duplicateScreen(screen.id) },
        { label: 'Сделать стартовым', icon: <Play size={14} />, checked: store.project.startScreenId === screen.id, disabled: store.project.startScreenId === screen.id, onSelect: () => store.setStartScreen(screen.id) },
        { separator: true },
        { label: 'Удалить', icon: <X size={14} />, danger: true, shortcut: 'Del', disabled: store.project.screens.length <= 1, onSelect: () => void closeTab(screen.id) },
      ],
    });
  }

  function addScreenFromMenu(type: 'screen' | 'window') {
    useStudio.getState().addScreen(type);
  }

  function goToProblems(tab: BottomTab = 'problems') {
    setUI({ bottomOpen: true, bottomTab: tab });
  }

  const actions = studioActions;

  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    if (!ui.commandPaletteOpen) return [];
    return createStudioCommands({
      getState: () => useStudio.getState(),
      setUI: (patch) => useStudio.getState().setUI(patch),
      saveProject: (saveAs) => { void saveProject(saveAs); },
      openProject: () => { void openProject(); },
      openUpdates,
      showAbout: () => setAboutOpen(true),
      mod: MOD,
    });
    // Palette commands are rebuilt whenever the palette opens; while it is closed no work is done.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.commandPaletteOpen]);

  const menus: { id: MenuId; label: string; items: MenuEntry[] }[] = [
    {
      id: 'file',
      label: 'Файл',
      items: [
        { label: 'Новый проект…', icon: <Plus size={14} />, onSelect: () => setUI({ projectCenterOpen: true }) },
        { label: 'Открыть…', shortcut: `${MOD}+O`, icon: <FolderOpen size={14} />, onSelect: () => void openProject() },
        { label: 'Открыть папку проекта…', icon: <FolderOpen size={14} />, onSelect: () => void openFolderProject() },
        { label: 'Создать папку проекта…', icon: <FolderPlus size={14} />, onSelect: () => setUI({ projectCenterOpen: true }) },
        { separator: true },
        { label: 'Сохранить', shortcut: `${MOD}+S`, icon: <Save size={14} />, onSelect: () => void saveProject(false) },
        { label: 'Сохранить как…', shortcut: `${MOD}+Shift+S`, icon: <Save size={14} />, onSelect: () => void saveProject(true) },
        { separator: true },
        { label: 'Скачать JSON проекта', icon: <FileJson size={14} />, onSelect: exportProjectJson },
        { label: 'Скачать App.tsx', icon: <Download size={14} />, onSelect: exportAppSource },
        { separator: true },
        { label: 'Центр проектов', icon: <AppWindow size={14} />, onSelect: () => setUI({ projectCenterOpen: true }) },
        { separator: true },
        { label: 'Настройки…', shortcut: `${MOD}+,`, icon: <Settings2 size={14} />, onSelect: () => setUI({ settingsOpen: true }) },
      ],
    },
    {
      id: 'edit',
      label: 'Правка',
      items: [
        { label: 'Отменить', shortcut: `${MOD}+Z`, icon: <Undo2 size={14} />, disabled: !canUndo, onSelect: () => actions().undo() },
        { label: 'Повторить', shortcut: `${MOD}+Shift+Z`, icon: <Redo2 size={14} />, disabled: !canRedo, onSelect: () => actions().redo() },
        { separator: true },
        { label: 'Дублировать', shortcut: `${MOD}+D`, icon: <Square size={14} />, disabled: !selectedIds.length, onSelect: () => actions().duplicateNodes(actions().selectedIds) },
        { label: 'Копировать компоненты', shortcut: `${MOD}+C`, disabled: !selectedIds.length, onSelect: () => actions().copySelection() },
        { label: 'Вставить компоненты', shortcut: `${MOD}+V`, disabled: !hasNodesClipboard, onSelect: () => actions().pasteClipboard() },
        { label: 'Удалить', shortcut: 'Delete', icon: <X size={14} />, danger: true, disabled: !selectedIds.length, onSelect: () => actions().deleteNodes(actions().selectedIds) },
        { separator: true },
        { label: 'Сгруппировать', shortcut: `${MOD}+G`, disabled: selectedIds.length < 2, onSelect: () => actions().groupSelection() },
        { label: 'Разгруппировать', shortcut: `${MOD}+Shift+G`, disabled: !selectedIds.some((id) => activeScreen.nodes.find((node) => node.id === id)?.kind === 'Group'), onSelect: () => actions().ungroupSelection() },
        { separator: true },
        { label: 'Копировать стиль', disabled: !selectedIds.length, onSelect: () => actions().copyStyle() },
        { label: 'Вставить стиль', disabled: !hasStyleClipboard || !selectedIds.length, onSelect: () => actions().pasteStyle() },
      ],
    },
    {
      id: 'view',
      label: 'Вид',
      items: [
        ...VIEWS.map((view) => ({ label: view.label, icon: view.icon, checked: ui.view === view.value, onSelect: () => setUI({ view: view.value }) })),
        { separator: true },
        { label: 'Левая панель', icon: <PanelLeft size={14} />, checked: ui.leftOpen, onSelect: () => setUI({ leftOpen: !ui.leftOpen }) },
        { label: 'Правая панель', icon: <PanelRight size={14} />, checked: ui.rightOpen, onSelect: () => setUI({ rightOpen: !ui.rightOpen }) },
        { label: 'Нижняя панель', icon: <PanelBottom size={14} />, checked: ui.bottomOpen, onSelect: () => setUI({ bottomOpen: !ui.bottomOpen }) },
        { separator: true },
        { label: 'Сетка на холсте', checked: ui.showGrid, onSelect: () => setUI({ showGrid: !ui.showGrid }) },
        { label: 'Линейки', checked: ui.showRulers, onSelect: () => setUI({ showRulers: !ui.showRulers }) },
        { label: 'Привязки', checked: ui.snapEnabled, onSelect: () => setUI({ snapEnabled: !ui.snapEnabled }) },
        { label: 'Контуры компонентов', checked: ui.showOutlines, onSelect: () => setUI({ showOutlines: !ui.showOutlines }) },
        { separator: true },
        { label: 'Светлая тема', icon: <Sun size={14} />, checked: preferences.theme === 'light', onSelect: () => setTheme('light') },
        { label: 'Тёмная тема', icon: <Moon size={14} />, checked: preferences.theme === 'dark', onSelect: () => setTheme('dark') },
        { label: 'Компактная плотность', checked: preferences.density === 'compact', onSelect: () => setPreferences({ density: preferences.density === 'compact' ? 'comfortable' : 'compact' }) },
      ],
    },
    {
      id: 'project',
      label: 'Проект',
      items: [
        { label: 'Настройки проекта…', icon: <Settings2 size={14} />, onSelect: () => setUI({ projectCenterOpen: true }) },
        { label: 'Расширения…', icon: <Puzzle size={14} />, onSelect: () => setUI({ extensionsOpen: true }) },
        { label: 'Каталог…', icon: <Library size={14} />, onSelect: () => setUI({ catalogOpen: true }) },
        { separator: true },
        { label: 'Новый экран', icon: <Plus size={14} />, onSelect: () => addScreenFromMenu('screen') },
        { label: 'Новое окно', icon: <AppWindow size={14} />, onSelect: () => addScreenFromMenu('window') },
        { label: 'Дублировать экран', disabled: !activeScreen, onSelect: () => actions().duplicateScreen(activeScreen.id) },
        { label: 'Сделать экран стартовым', disabled: project.startScreenId === activeScreen.id, onSelect: () => actions().setStartScreen(activeScreen.id) },
        { label: 'Удалить экран', danger: true, disabled: project.screens.length <= 1, onSelect: () => void closeTab(activeScreen.id) },
        { separator: true },
        { label: 'Ресурсы экрана', icon: <Layers size={14} />, onSelect: () => setUI({ leftOpen: true, leftTab: 'resources' }) },
        { label: 'Переменные и события', icon: <Workflow size={14} />, onSelect: () => setUI({ view: 'logic' }) },
        { separator: true },
        { label: 'Цель Desktop', icon: <Monitor size={14} />, checked: project.target === 'desktop', onSelect: () => actions().setTarget('desktop') },
        { label: 'Цель Mobile', icon: <Smartphone size={14} />, checked: project.target === 'mobile', onSelect: () => actions().setTarget('mobile') },
      ],
    },
    {
      id: 'build',
      label: 'Сборка',
      items: [
        { label: 'Менеджер сборки…', icon: <Hammer size={14} />, onSelect: () => setUI({ buildOpen: true }) },
        { label: 'Менеджер подписей…', icon: <Keyboard size={14} />, onSelect: () => setUI({ signingOpen: true }) },
        { separator: true },
        { label: 'Предпросмотр в окне', shortcut: 'F5', icon: <Play size={14} />, onSelect: () => setUI({ previewOpen: true }) },
        { label: 'Предпросмотр на вкладке', icon: <Eye size={14} />, checked: ui.view === 'preview', onSelect: () => setUI({ view: 'preview' }) },
        { separator: true },
        { label: 'Редактор кода', icon: <Code2 size={14} />, onSelect: () => setUI({ view: 'code' }) },
      ],
    },
    {
      id: 'help',
      label: 'Справка',
      items: [
        { label: 'Палитра команд…', shortcut: `${MOD}+Shift+P`, icon: <Terminal size={14} />, onSelect: () => setUI({ commandPaletteOpen: true }) },
        { separator: true },
        { label: 'Обучение для новичков…', icon: <GraduationCap size={14} />, onSelect: () => setUI({ guideOpen: true }) },
        { separator: true },
        { label: 'Горячие клавиши', icon: <Keyboard size={14} />, onSelect: () => setUI({ shortcutsOpen: true }) },
        { label: 'Универсальный поиск', shortcut: `${MOD}+K`, icon: <Search size={14} />, onSelect: () => setUI({ globalSearchOpen: true }) },
        { label: 'Проблемы проекта', icon: <Bug size={14} />, onSelect: () => goToProblems('problems') },
        { separator: true },
        { label: 'Проверить обновления…', icon: <RefreshCw size={14} />, onSelect: openUpdates },
        { label: 'О Tauri Studio', icon: <Info size={14} />, onSelect: () => setAboutOpen(true) },
      ],
    },
  ];

  const dirtyLabel = dirty ? 'Есть несохранённые изменения' : lastSavedAt ? `Сохранено в ${formatClock(lastSavedAt)}` : 'Проект ещё не сохранён в файл';

  return (
    <div className="app" data-theme={preferences.theme} data-density={preferences.density} data-view={ui.view}>
      <header className="topbar">
        <div className="brand" title="Tauri Studio 0.2.2 — визуальная IDE для Tauri 2">
          <span className="brand-mark"><Sparkles size={16} /></span>
          <span className="brand-name">Tauri <b>Studio</b></span>
          <span className="version">0.2.2</span>
        </div>

        <nav className="menubar" aria-label="Главное меню">
          {menus.map((menu) => (
            <div className="menu-root" key={menu.id}>
              <button
                type="button"
                className={`menu-trigger ${openMenu === menu.id ? 'is-open' : ''}`}
                aria-haspopup="menu"
                aria-expanded={openMenu === menu.id}
                onClick={() => setOpenMenu(openMenu === menu.id ? null : menu.id)}
                onMouseEnter={() => { if (openMenu && openMenu !== menu.id) setOpenMenu(menu.id); }}
              >
                {menu.label}
              </button>
              {openMenu === menu.id ? (
                <div className="menu-dropdown" role="menu" aria-label={menu.label}>
                  {menu.items.map((entry, index) => 'separator' in entry ? (
                    <div className="menu-separator" key={`sep-${index}`} role="separator" />
                  ) : (
                    <button
                      key={entry.label}
                      type="button"
                      role="menuitem"
                      className={`menu-item ${entry.danger ? 'is-danger' : ''} ${entry.checked ? 'is-checked' : ''}`}
                      disabled={entry.disabled}
                      onClick={() => { setOpenMenu(null); entry.onSelect(); }}
                    >
                      <span className="menu-item-check">{entry.checked ? '✓' : entry.icon ?? null}</span>
                      <span className="menu-item-label">{entry.label}</span>
                      {entry.shortcut ? <span className="menu-item-shortcut">{entry.shortcut}</span> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </nav>

        <div className="project-title" title={`Файл: ${fileName}`}>
          <span className={`project-dirty-dot ${dirty ? 'is-dirty' : ''}`} />
          <input
            className="project-name-input"
            value={project.name}
            onChange={(event) => actions().mutate((draft) => { draft.name = event.target.value.slice(0, 80); })}
            aria-label="Название проекта"
            spellCheck={false}
          />
          <span className="project-file-name">{fileName}</span>
        </div>

        <div className="top-actions">
          <button type="button" className="top-search" onClick={() => setUI({ globalSearchOpen: true })} title={`Универсальный поиск (${MOD}+K)`}>
            <Search size={14} />
            <span>Поиск по проекту</span>
            <kbd>{MOD} K</kbd>
          </button>
          <IconButton icon={<Terminal size={15} />} title={`Палитра команд (${MOD}+Shift+P или F1)`} active={ui.commandPaletteOpen} onClick={() => setUI({ commandPaletteOpen: true })} />
          <IconButton icon={<Library size={15} />} title="Каталог пакетов и компонентов" active={ui.catalogOpen} onClick={() => setUI({ catalogOpen: true })} />
          <span className="top-separator" />
          <IconButton icon={<Undo2 size={16} />} title={`Отменить (${MOD}+Z)`} onClick={() => actions().undo()} disabled={!canUndo} />
          <IconButton icon={<Redo2 size={16} />} title={`Повторить (${MOD}+Shift+Z)`} onClick={() => actions().redo()} disabled={!canRedo} />
          <span className="top-separator" />
          <button type="button" className="btn btn-ghost" onClick={() => void saveProject(false)} title={`Сохранить проект в файл (${MOD}+S)`}>
            <Save size={14} /> <span className="btn-label">Сохранить</span>
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setUI({ previewOpen: true })} title="Предпросмотр в отдельном окне (F5)">
            <Play size={14} /> <span className="btn-label">Запуск</span>
          </button>
          {updater.state.status === 'available' ? (
            <button
              type="button"
              className="btn btn-ghost update-available-btn"
              onClick={() => setUpdateOpen(true)}
              title={`Доступно обновление ${updater.state.info?.version} — открыть окно обновлений`}
            >
              <Download size={14} /> <span className="btn-label">Обновление {updater.state.info?.version}</span>
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" onClick={() => setUI({ buildOpen: true })} title="Менеджер сборки: реальные команды Tauri CLI">
            <Hammer size={14} /> Сборка
          </button>
        </div>
      </header>

      <div className="view-bar">
        <div className="segmented view-switch" role="tablist" aria-label="Режим работы">
          {VIEWS.map((view) => (
            <button
              key={view.value}
              type="button"
              role="tab"
              aria-selected={ui.view === view.value}
              className={ui.view === view.value ? 'is-active' : ''}
              title={view.title}
              onClick={() => setUI({ view: view.value })}
            >
              {view.icon}
              <span>{view.label}</span>
            </button>
          ))}
        </div>

        <div className="screen-tabs" role="tablist" aria-label="Экраны и окна проекта">
          {project.screens.map((screen) => (
            <div
              key={screen.id}
              className={`screen-tab ${screen.id === activeScreen.id ? 'is-active' : ''}`}
              onContextMenu={(event) => openScreenMenu(event, screen.id)}
            >
              <button
                type="button"
                role="tab"
                aria-selected={screen.id === activeScreen.id}
                className="screen-tab-main"
                onClick={() => useStudio.getState().setActiveScreen(screen.id)}
                onDoubleClick={() => renameScreen(screen.id, screen.name)}
                title={`${screen.type === 'window' ? 'Окно' : 'Экран'} «${screen.name}» · компонентов: ${screen.nodes.length}. Двойной клик — переименовать, ПКМ — меню экрана.`}
              >
                {screen.type === 'window' ? <AppWindow size={13} /> : <Layers size={13} />}
                <span className="screen-tab-name">{screen.name}</span>
                {screen.id === project.startScreenId ? <span className="screen-start-tag" title="Стартовый экран приложения">старт</span> : null}
              </button>
              <button type="button" className="screen-tab-close" onClick={() => void closeTab(screen.id)} title="Закрыть и удалить экран" aria-label={`Удалить экран ${screen.name}`}>
                <X size={12} />
              </button>
            </div>
          ))}
          <button type="button" className="screen-tab-add" onClick={() => addScreenFromMenu('screen')} title="Добавить экран">
            <Plus size={14} />
          </button>
          <button type="button" className="screen-tab-add" onClick={() => addScreenFromMenu('window')} title="Добавить окно (многооконное приложение для Desktop)">
            <AppWindow size={14} />
          </button>
        </div>

        <div className="view-bar-right">
          {settings.uiShowViewMeta ? (
            <span className="view-meta" title="Размер холста целевого устройства">{canvasWidth} × {canvasHeight} · {project.target === 'mobile' ? 'Mobile' : 'Desktop'}</span>
          ) : null}
          <IconButton icon={<Settings2 size={15} />} title={`Настройки (${MOD}+,)`} active={ui.settingsOpen} onClick={() => setUI({ settingsOpen: true })} />
          <IconButton icon={preferences.theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />} title={preferences.theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'} onClick={() => setTheme(preferences.theme === 'dark' ? 'light' : 'dark')} />
          <IconButton icon={<PanelLeft size={15} />} title={ui.leftOpen ? 'Скрыть левую панель' : 'Показать левую панель'} active={ui.leftOpen} onClick={() => setUI({ leftOpen: !ui.leftOpen })} />
          <IconButton icon={<PanelBottom size={15} />} title={ui.bottomOpen ? 'Скрыть нижнюю панель' : 'Показать нижнюю панель'} active={ui.bottomOpen} onClick={() => setUI({ bottomOpen: !ui.bottomOpen })} />
          <IconButton icon={<PanelRight size={15} />} title={ui.rightOpen ? 'Скрыть правую панель' : 'Показать правую панель'} active={ui.rightOpen} onClick={() => setUI({ rightOpen: !ui.rightOpen })} />
        </div>
      </div>

      <div className="workspace">
        {ui.leftOpen ? (
          <>
            <aside className="left-panel" style={{ width: ui.leftWidth }} aria-label="Левая панель: проект, компоненты, ресурсы, поиск">
              <LeftPanel />
            </aside>
            <div
              className={`splitter splitter-v ${dragging === 'left' ? 'is-active' : ''}`}
              role="separator"
              aria-orientation="vertical"
              aria-label="Изменить ширину левой панели"
              title="Потяните, чтобы изменить ширину панели. Двойной клик — сбросить."
              onPointerDown={(event) => startResize('left', event)}
              onDoubleClick={() => setUI({ leftWidth: settings.layoutLeftWidth })}
            />
          </>
        ) : (
          <div className="panel-rail panel-rail-left">
            <button type="button" className="panel-rail-btn" onClick={() => setUI({ leftOpen: true })} title="Показать левую панель (компоненты, ресурсы, поиск)"><ChevronRight size={15} /><Layers size={15} /></button>
          </div>
        )}

        <main className="center-panel">
          <div className="view-area">
            {ui.view === 'design' ? <DesignView /> : null}
            {ui.view === 'logic' ? <LogicEditor /> : null}
            {ui.view === 'code' ? <CodeView /> : null}
            {ui.view === 'preview' ? (
              <div className="preview-view">
                <div className="preview-view-bar">
                  <div className="segmented segmented-compact" role="group" aria-label="Устройство предпросмотра">
                    {(['desktop', 'mobile'] as DeviceTarget[]).map((device) => (
                      <button key={device} type="button" className={ui.previewDevice === device ? 'is-active' : ''} onClick={() => setUI({ previewDevice: device })} title={device === 'desktop' ? 'Desktop-размер приложения' : 'Mobile-размер приложения'}>
                        {device === 'desktop' ? <Monitor size={14} /> : <Smartphone size={14} />}
                        <span>{device === 'desktop' ? 'Desktop' : 'Mobile'}</span>
                      </button>
                    ))}
                  </div>
                  <span className="preview-view-note">Приложение работает вживую: клики, ввод, условия, переменные, таймеры и переходы между экранами. Состояние сбрасывается кнопкой «Перезапустить».</span>
                  {ui.previewDevice !== project.target ? (
                    <span className="preview-device-note" title="Компоненты хранятся с абсолютными координатами под размер проекта. Другой размер показывает, как они помещаются в него.">
                      <Info size={13} /> Макет собран под {project.target === 'mobile' ? 'Mobile' : 'Desktop'} {canvasWidth}×{canvasHeight}: в размере {ui.previewDevice === 'mobile' ? 'Mobile' : 'Desktop'} {deviceSize(project, ui.previewDevice).width}×{deviceSize(project, ui.previewDevice).height} часть компонентов может обрезаться.
                    </span>
                  ) : null}
                  <div className="preview-view-actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={restartInlinePreview} title="Сбросить состояние и запустить предпросмотр заново"><RotateCcw size={14} /> Перезапустить</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setUI({ previewOpen: true })} title="Открыть предпросмотр в отдельном окне (F5)"><Maximize2 size={14} /> В окне</button>
                  </div>
                </div>
                <div className="preview-view-stage">
                  <PreviewStage device={ui.previewDevice} runKey={previewRunKey} onRuntimeEvent={onInlineRuntimeEvent} />
                </div>
              </div>
            ) : null}
          </div>

          {ui.bottomOpen ? (
            <>
              <div
                className={`splitter splitter-h ${dragging === 'bottom' ? 'is-active' : ''}`}
                role="separator"
                aria-orientation="horizontal"
                aria-label="Изменить высоту нижней панели"
                title="Потяните, чтобы изменить высоту панели. Двойной клик — сбросить."
                onPointerDown={(event) => startResize('bottom', event)}
                onDoubleClick={() => setUI({ bottomHeight: settings.layoutBottomHeight })}
              />
              <section className="bottom-panel" style={{ height: ui.bottomHeight }} aria-label="Консоль и проблемы">
                <BottomPanel />
              </section>
            </>
          ) : null}
        </main>

        {ui.rightOpen ? (
          <>
            <div
              className={`splitter splitter-v ${dragging === 'right' ? 'is-active' : ''}`}
              role="separator"
              aria-orientation="vertical"
              aria-label="Изменить ширину правой панели"
              title="Потяните, чтобы изменить ширину панели. Двойной клик — сбросить."
              onPointerDown={(event) => startResize('right', event)}
              onDoubleClick={() => setUI({ rightWidth: settings.layoutRightWidth })}
            />
            <aside className="right-panel" style={{ width: ui.rightWidth }} aria-label="Правая панель: инспектор, иерархия, события">
              <RightPanel />
            </aside>
          </>
        ) : (
          <div className="panel-rail panel-rail-right">
            <button type="button" className="panel-rail-btn" onClick={() => setUI({ rightOpen: true })} title="Показать правую панель (инспектор, иерархия, события)"><ChevronLeft size={15} /><Settings2 size={15} /></button>
          </div>
        )}
      </div>

      {settings.uiShowStatusbar ? (
      <footer className="statusbar">
        <div className="status-left">
          <button type="button" className="status-btn" onClick={() => goToProblems('console')} title="Открыть консоль">
            <span className={`status-dot ${dirty ? 'is-warn' : 'is-ok'}`} />
            <span>{dirtyLabel}</span>
          </button>
          <span className="status-divider" />
          {recoveredFromAutosave ? (
            <>
              <span className="status-recovered" title="Проект восстановлен из автосохранения при запуске"><CircleDot size={12} /> Восстановлено из автосохранения</span>
              <span className="status-divider" />
            </>
          ) : null}
          <span className="status-item" title={`Автосохранение в localStorage: ${autosavedAt ? new Date(autosavedAt).toLocaleString('ru-RU') : 'ещё не выполнялось'}`}>
            Автосохранение: {autosavedAt ? formatClock(autosavedAt) : '—'}
          </span>
          <span className="status-divider" />
          <span className="status-item" title="Активный экран и количество компонентов">{activeScreen.name} · {activeScreen.nodes.length} комп.{selectedIds.length ? ` · выбрано ${selectedIds.length}` : ''}</span>
        </div>
        <div className="status-right">
          <button type="button" className={`status-btn ${errorCount ? 'is-bad' : ''}`} onClick={() => goToProblems('problems')} title="Открыть список проблем проекта">
            <Bug size={13} /> Ошибки: {errorCount} · Предупреждения: {warningCount} · Всего: {problems.length}
          </button>
          <span className="status-divider" />
          <button type="button" className={`status-btn ${logErrorCount ? 'is-bad' : ''}`} onClick={() => goToProblems('console')} title="Открыть консоль IDE">
            Консоль: {logs.length}{logErrorCount ? ` (ошибок ${logErrorCount})` : ''}
          </button>
          <span className="status-divider" />
          <span className="status-item">Tauri Studio {project.version}</span>
          <span className="status-divider" />
          <button type="button" className="status-btn" onClick={() => setUI({ guideOpen: true })} title="Обучение для новичков: восемь шагов от идеи до приложения">
            <GraduationCap size={13} /> Обучение
          </button>
          <span className="status-divider" />
          <button type="button" className="status-btn" onClick={() => setUI({ shortcutsOpen: true })} title="Горячие клавиши">
            <Keyboard size={13} /> {MOD}+K поиск
          </button>
        </div>
      </footer>
      ) : null}

      {ui.projectCenterOpen ? <ProjectCenter /> : null}
      {ui.extensionsOpen ? <ExtensionsManager /> : null}
      {ui.catalogOpen ? <CatalogModal /> : null}
      {ui.buildOpen ? <BuildManager /> : null}
      {ui.signingOpen ? <SigningManager /> : null}
      {ui.shortcutsOpen ? <ShortcutsModal /> : null}
      {ui.guideOpen ? <BeginnerGuide /> : null}
      {ui.settingsOpen ? <SettingsModal /> : null}
      {tabMenu ? <ContextMenu request={tabMenu} onClose={() => setTabMenu(null)} /> : null}
      {updateOpen ? (
        <UpdateModal
          state={updater.state}
          onCheck={() => void updater.check(true)}
          onInstall={() => void updater.install()}
          onClose={() => setUpdateOpen(false)}
        />
      ) : null}
      {aboutOpen ? (
        <Modal
          title="О Tauri Studio"
          subtitle="Визуальная IDE для создания приложений Tauri 2 для Desktop и Mobile"
          icon={<Info size={17} />}
          size="lg"
          className="about-modal"
          onClose={() => setAboutOpen(false)}
          footer={
            <div className="modal-foot-actions">
              <button type="button" className="btn btn-ghost" onClick={() => { setAboutOpen(false); openUpdates(); }}>
                <RefreshCw size={14} /> Проверить обновления
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setAboutOpen(false)}>Закрыть</button>
            </div>
          }
        >
          <div className="about-body">
            <p><strong>Tauri Studio 0.2.2</strong> — визуальный конструктор, редактор стилей и логики, генератор React/TSX-кода и менеджер сборки Tauri 2 в одном приложении. Интерфейс работает и в браузере, и в desktop-оболочке Tauri; нативные сборки и диалоги доступны только в desktop-оболочке.</p>
            <h4>Что входит в версию 0.2.2</h4>
            <ul>
              <li>Оболочка IDE: меню, вкладки экранов, перетаскиваемые границы панелей, светлая и тёмная темы, контекстные меню по ПКМ на холсте, компонентах и вкладках экранов, модальные окна с удержанием фокуса.</li>
              <li>Палитра команд: 42 команды в 9 категориях, поиск, управление стрелками и Enter, вызов по Ctrl+Shift+P или F1.</li>
              <li>Настройки: 70 параметров в 10 разделах — интерфейс, рабочая область, холст, код, предпросмотр, файлы, журналы, сборка, подпись и расширения.</li>
              <li>Визуальный конструктор: перетаскивание, изменение размера, поворот, направляющие и привязки, слои и иерархия, группы, отмена и повтор, масштаб, выравнивание и распределение выделения.</li>
              <li>Библиотека компонентов и расширения: встроенные компоненты, локальный каталог и импорт проверенных JSON-манифестов.</li>
              <li>Единый каталог: реальный поиск по npm Registry, crates.io, плагинам и возможностям Tauri 2 и GitHub; разделы «Пакеты», «Компоненты» через адаптеры, «Интеграции», «Установленные», «Обновления», «Избранное», «История». План установки с командами, файлами, зависимостями, разрешениями и совместимостью; реальная установка npm/Cargo в desktop-оболочке; проверка лицензий, источников, признаков подмены и уязвимостей через OSV (без полного аудита кода); офлайн-кэш и пользовательские адаптеры компонентов.</li>
              <li>Редактор стилей и инспектор: заливки и градиенты с цветовыми точками, границы, тени, свечение, размытие, типографика, независимые радиусы.</li>
              <li>Визуальная логика: классические правила и блочный граф из соединённых блоков «Событие → Условие → Действие» с ветвлением «Истина/Ложь», проверкой циклов и недостижимых ветвей; события, условия, действия, переменные, математика, таймеры, переходы между экранами.</li>
              <li>Проекты: создание, открытие, сохранение, автосохранение и восстановление, экраны, окна, ресурсы.</li>
              <li>Код: Monaco-редактор React/TSX, JSON проекта и пользовательского CSS, вкладка Runtime с самодостаточным src/runtime.tsx (просмотр, копирование, скачивание); универсальный поиск.</li>
              <li>Предпросмотр на том же runtime, менеджер сборки с умной установкой окружения и менеджер подписей.</li>
              <li>Автоподключение библиотек: встроенный каталог подключается к новому проекту, зависимости доустанавливаются из каталога, библиотеки по ссылкам компонентов восстанавливаются.</li>
              <li>Обучение для новичков: восемь шагов с прогрессом по реальному проекту, словарь терминов и быстрые переходы.</li>
            </ul>
            <h4>Честные ограничения</h4>
            <ul>
              <li>Само приложение Tauri Studio не выпускается для macOS и iOS до 2032 года, но сборка и подпись проектов под macOS и iOS доступны на подходящем хосте (macOS; для iOS — macOS с Xcode).</li>
              <li>Сборка Windows-пакетов возможна только на Windows, macOS — на macOS, iOS — на macOS с Xcode, Android — при установленных Android SDK, NDK и JDK, Linux — на Linux.</li>
              <li>Подписи: используются только ваши сертификаты и keystore; пароли не записываются в проект. Для Android можно один раз создать постоянный ключ в папке данных Tauri Studio — он переиспользуется во всех релизах, чтобы обновления имели ту же подпись.</li>
              <li>Маркетплейс расширений — локальный каталог и импорт манифестов; удалённого реестра нет. Единый каталог использует публичные API npm, crates.io, OSV и GitHub (без токена GitHub ограничивает частоту запросов); установка пакетов и крейтов доступна только в desktop-оболочке. Проверка безопасности основана на метаданных и известных уязвимостях OSV, код пакетов не скачивается и не исполняется при просмотре. Внешние компоненты адаптеров (Recharts) в предпросмотре Studio показывают заглушку и рендерятся после сборки.</li>
              <li>Автообновление работает в настольной версии (Windows — установщик NSIS, Linux — AppImage): при запуске Tauri Studio проверяет последний релиз на GitHub. В браузере и для пакетов .deb/.rpm обновление не выполняется.</li>
            </ul>
            <h4>Лицензия и исходный код</h4>
            <ul>
              <li>Лицензия: <strong>{APP_LICENSE_NAME} ({APP_LICENSE})</strong> — <code>{APP_LICENSE_URL}</code>.</li>
              <li>Исходный код: <code>{APP_REPO_URL}</code>. Релизы и автообновление: <code>{APP_RELEASES_URL}</code>. Заметки к релизам публикуются на русском и английском языках.</li>
            </ul>
          </div>
        </Modal>
      ) : null}
      {ui.commandPaletteOpen ? (
        <CommandPalette commands={paletteCommands} onClose={() => setUI({ commandPaletteOpen: false })} />
      ) : null}
      {ui.previewOpen ? <PreviewModal /> : null}
      <GlobalSearchModal />
    </div>
  );
}
