import React, { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  AlignCenterHorizontal,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignHorizontalSpaceAround,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalSpaceAround,
  ArrowDown,
  ArrowUp,
  ChevronsDown,
  ChevronsUp,
  Copy,
  ClipboardPaste,
  Eye,
  EyeOff,
  Frame,
  Grid3X3,
  Group as GroupIcon,
  Magnet,
  Maximize,
  Minus,
  Monitor,
  Pencil,
  Plus,
  Ruler,
  Scan,
  Scissors,
  Settings2,
  Smartphone,
  Trash2,
  Ungroup,
} from 'lucide-react';
import { clamp, deviceSize, findNode, type DeviceTarget, type SceneNode, type Screen } from '../model';
import { getComponentDef } from '../registry';
import { useStudio } from '../store';
import { fillToCss, RuntimeNode, type RuntimeSnapshot } from '../../runtime/generatedRuntime';
import { IconButton, ToolButton } from './ui';
import { ContextMenu, type ContextMenuRequest } from './ContextMenu';

type ResizeCorner = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type RadiusCorner = 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Gesture =
  | {
      mode: 'move';
      clientX: number;
      clientY: number;
      zoom: number;
      primaryId: string;
      primaryStart: Box;
      starts: Record<string, { x: number; y: number }>;
      others: Box[];
      grid: number;
      snap: boolean;
      moved: boolean;
    }
  | {
      mode: 'resize';
      clientX: number;
      clientY: number;
      zoom: number;
      corner: ResizeCorner;
      id: string;
      start: Box;
      grid: number;
      snap: boolean;
    }
  | {
      mode: 'rotate';
      zoom: number;
      id: string;
      centerX: number;
      centerY: number;
      startAngle: number;
      startRotation: number;
    }
  | {
      mode: 'radius';
      clientX: number;
      zoom: number;
      id: string;
      corner: RadiusCorner;
      linked: boolean;
      start: number;
      max: number;
    };

const HANDLES: { corner: ResizeCorner; cursor: string; left: string; top: string }[] = [
  { corner: 'nw', cursor: 'nwse-resize', left: '-5px', top: '-5px' },
  { corner: 'n', cursor: 'ns-resize', left: '50%', top: '-5px' },
  { corner: 'ne', cursor: 'nesw-resize', left: 'calc(100% - 5px)', top: '-5px' },
  { corner: 'e', cursor: 'ew-resize', left: 'calc(100% - 5px)', top: '50%' },
  { corner: 'se', cursor: 'nwse-resize', left: 'calc(100% - 5px)', top: 'calc(100% - 5px)' },
  { corner: 's', cursor: 'ns-resize', left: '50%', top: 'calc(100% - 5px)' },
  { corner: 'sw', cursor: 'nesw-resize', left: '-5px', top: 'calc(100% - 5px)' },
  { corner: 'w', cursor: 'ew-resize', left: '-5px', top: '50%' },
];

const RADIUS_MARKERS: { corner: RadiusCorner; style: React.CSSProperties; title: string }[] = [
  { corner: 'topLeft', style: { left: -4, top: -4 }, title: 'Радиус: верхний левый' },
  { corner: 'topRight', style: { right: -4, top: -4 }, title: 'Радиус: верхний правый' },
  { corner: 'bottomRight', style: { right: -4, bottom: -4 }, title: 'Радиус: нижний правый' },
  { corner: 'bottomLeft', style: { left: -4, bottom: -4 }, title: 'Радиус: нижний левый' },
];

function collectSubtree(screen: Screen, ids: string[]): Set<string> {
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

function snapMove(rawX: number, rawY: number, w: number, h: number, others: Box[], grid: number, snap: boolean) {
  if (!snap) return { x: rawX, y: rawY, guideX: null as number | null, guideY: null as number | null };
  const threshold = 6;
  let x = rawX;
  let y = rawY;
  let guideX: number | null = null;
  let guideY: number | null = null;

  const gridX = Math.round(rawX / grid) * grid;
  const gridY = Math.round(rawY / grid) * grid;
  if (Math.abs(gridX - rawX) <= threshold) x = gridX;
  if (Math.abs(gridY - rawY) <= threshold) y = gridY;

  // Smart guides: align left/center/right and top/middle/bottom edges.
  let bestX = threshold + 1;
  let bestY = threshold + 1;
  for (const other of others) {
    const xEdgesSelf = [x, x + w / 2, x + w];
    const xEdgesOther = [other.x, other.x + other.w / 2, other.x + other.w];
    for (const self of xEdgesSelf) {
      for (const target of xEdgesOther) {
        const delta = target - self;
        if (Math.abs(delta) < bestX) {
          bestX = Math.abs(delta);
          x += delta;
          guideX = target;
        }
      }
    }
  }
  for (const other of others) {
    const yEdgesSelf = [y, y + h / 2, y + h];
    const yEdgesOther = [other.y, other.y + other.h / 2, other.y + other.h];
    for (const self of yEdgesSelf) {
      for (const target of yEdgesOther) {
        const delta = target - self;
        if (Math.abs(delta) < bestY) {
          bestY = Math.abs(delta);
          y += delta;
          guideY = target;
        }
      }
    }
  }
  return { x, y, guideX: guideX !== null && bestX <= threshold ? guideX : null, guideY: guideY !== null && bestY <= threshold ? guideY : null };
}

function snapValue(value: number, grid: number): number {
  return Math.round(value / grid) * grid;
}

function InlineTextEditor({ node }: { node: SceneNode }) {
  const updateNodeProps = useStudio((state) => state.updateNodeProps);
  const [value, setValue] = useState(node.props.text);
  const doneRef = useRef(false);
  const commit = (next: string) => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (next !== node.props.text) updateNodeProps(node.id, { text: next });
    useStudio.setState({ editingTextId: null });
  };
  const multiline = node.kind === 'Label' || node.kind === 'Text' || node.kind === 'TextArea';
  return (
    <div
      className="canvas-inline-editor"
      style={{ left: node.props.x, top: node.props.y, width: node.props.width, minHeight: node.props.height }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {multiline ? (
        <textarea
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => commit(value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.preventDefault(); doneRef.current = true; useStudio.setState({ editingTextId: null }); }
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); commit(value); }
          }}
        />
      ) : (
        <input
          autoFocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => commit(value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') { event.preventDefault(); commit(value); }
            if (event.key === 'Escape') { event.preventDefault(); doneRef.current = true; useStudio.setState({ editingTextId: null }); }
          }}
        />
      )}
      <span className="inline-editor-hint">{multiline ? 'Ctrl+Enter — применить · Esc — отмена' : 'Enter — применить · Esc — отмена'}</span>
    </div>
  );
}

export default function DesignView() {
  const project = useStudio((state) => state.project);
  const screen = useStudio((state) => state.project.screens.find((item) => item.id === state.activeScreenId) ?? state.project.screens[0]);
  const selectedIds = useStudio((state) => state.selectedIds);
  const editingTextId = useStudio((state) => state.editingTextId);
  const ui = useStudio((state) => state.ui);
  const setUI = useStudio((state) => state.setUI);
  const select = useStudio((state) => state.select);
  const clearSelection = useStudio((state) => state.clearSelection);
  const beginInteraction = useStudio((state) => state.beginInteraction);
  const addComponent = useStudio((state) => state.addComponent);
  const setTarget = useStudio((state) => state.setTarget);
  const appSettings = useStudio((state) => state.appSettings);
  const hasNodesClipboard = useStudio((state) => Boolean(state.nodesClipboard));
  const hasStyleClipboard = useStudio((state) => Boolean(state.propsClipboard));

  const scrollRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });
  const [dragOver, setDragOver] = useState(false);
  const [menu, setMenu] = useState<ContextMenuRequest | null>(null);

  const zoom = ui.zoom / 100;
  const size = deviceSize(project, project.target);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const primary = selectedIds.length === 1 ? screen.nodes.find((node) => node.id === selectedIds[0]) ?? null : null;

  /** Static runtime snapshot: designer shows initial values without executing logic. */
  const staticRuntime: RuntimeSnapshot = useMemo(() => {
    const texts: Record<string, string> = {};
    const visibility: Record<string, boolean> = {};
    const values: Record<string, string | number | boolean> = {};
    for (const node of screen.nodes) {
      texts[node.id] = node.props.text ?? '';
      visibility[node.id] = node.props.visible !== false;
      if (node.kind === 'Tabs' || node.kind === 'Menu' || node.kind === 'NavigationBar' || node.kind === 'List' || node.kind === 'Accordion' || node.kind === 'Stepper') {
        values[node.id] = node.props.activeIndex ?? 0;
      } else if (node.kind === 'Checkbox' || node.kind === 'RadioButton' || node.kind === 'Switch') {
        values[node.id] = node.props.checked === true;
      } else if (node.kind === 'Form') {
        values[node.id] = '{}';
      } else {
        values[node.id] = node.props.value;
      }
    }
    return { texts, visibility, values, overrides: {} };
  }, [screen.nodes]);

  const fitToScreen = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const availableW = element.clientWidth - 96;
    const availableH = element.clientHeight - 110;
    const nextZoom = clamp(Math.floor(Math.min(availableW / size.width, availableH / size.height) * 100), 25, 150);
    setUI({ zoom: nextZoom });
  }, [setUI, size.height, size.width]);

  /* Ctrl + wheel zoom. Registered natively with passive: false so the page
     does not scroll/zoom while the canvas scale changes. */
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const state = useStudio.getState();
      if (state.ui.view !== 'design') return;
      const prefs = state.appSettings;
      if (!prefs.canvasWheelZoom) return;
      const delta = prefs.canvasWheelStep;
      const next = clamp(state.ui.zoom + (event.deltaY < 0 ? delta : -delta), 25, 200);
      if (next !== state.ui.zoom) state.setUI({ zoom: next });
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  /* ---------------------------- Pointer gestures --------------------------- */
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const gesture = gestureRef.current;
      if (!gesture) return;
      const store = useStudio.getState();
      if (gesture.mode === 'move') {
        const rawDx = (event.clientX - gesture.clientX) / gesture.zoom;
        const rawDy = (event.clientY - gesture.clientY) / gesture.zoom;
        if (Math.abs(rawDx) + Math.abs(rawDy) > 0.01) gesture.moved = true;
        const precise = event.shiftKey || !gesture.snap;
        const rawX = gesture.primaryStart.x + rawDx;
        const rawY = gesture.primaryStart.y + rawDy;
        const snapped = snapMove(rawX, rawY, gesture.primaryStart.w, gesture.primaryStart.h, gesture.others, gesture.grid, !precise);
        const dx = snapped.x - gesture.primaryStart.x;
        const dy = snapped.y - gesture.primaryStart.y;
        const patches: Record<string, { x: number; y: number }> = {};
        for (const [id, start] of Object.entries(gesture.starts)) patches[id] = { x: Math.round(start.x + dx), y: Math.round(start.y + dy) };
        store.updateNodesSilent(patches);
        setGuides({
          x: precise ? null : snapped.guideX,
          y: precise ? null : snapped.guideY,
        });
        return;
      }
      if (gesture.mode === 'resize') {
        const dx = (event.clientX - gesture.clientX) / gesture.zoom;
        const dy = (event.clientY - gesture.clientY) / gesture.zoom;
        const precise = event.shiftKey || !gesture.snap;
        const start = gesture.start;
        let { x, y, w, h } = start;
        if (gesture.corner.includes('e')) w = start.w + dx;
        if (gesture.corner.includes('w')) { x = start.x + dx; w = Math.max(8, start.w - dx); }
        if (gesture.corner.includes('s')) h = start.h + dy;
        if (gesture.corner.includes('n')) { y = start.y + dy; h = Math.max(2, start.h - dy); }
        if (!precise) {
          if (gesture.corner.includes('e')) w = Math.max(8, snapValue(x + w, gesture.grid) - x);
          if (gesture.corner.includes('s')) h = Math.max(2, snapValue(y + h, gesture.grid) - y);
          if (gesture.corner.includes('w')) { const right = x + w; x = snapValue(x, gesture.grid); w = Math.max(8, right - x); }
          if (gesture.corner.includes('n')) { const bottom = y + h; y = snapValue(y, gesture.grid); h = Math.max(2, bottom - y); }
        }
        store.updateNodesSilent({ [gesture.id]: { x: Math.round(x), y: Math.round(y), width: Math.round(Math.max(2, w)), height: Math.round(Math.max(2, h)) } });
        return;
      }
      if (gesture.mode === 'rotate') {
        const frame = frameRef.current?.getBoundingClientRect();
        if (!frame) return;
        const px = (event.clientX - frame.left) / gesture.zoom;
        const py = (event.clientY - frame.top) / gesture.zoom;
        const angle = (Math.atan2(py - gesture.centerY, px - gesture.centerX) * 180) / Math.PI;
        let rotation = gesture.startRotation + angle - gesture.startAngle;
        const rotationStep = Math.max(1, store.appSettings.canvasRotationStep);
        if (event.shiftKey) rotation = Math.round(rotation / rotationStep) * rotationStep;
        store.updateNodesSilent({ [gesture.id]: { rotation: Math.round(rotation * 10) / 10 } });
        return;
      }
      if (gesture.mode === 'radius') {
        const delta = (event.clientX - gesture.clientX) / gesture.zoom;
        const value = Math.round(clamp(gesture.start + delta, 0, gesture.max));
        const node = findNode(store.project, gesture.id)?.node;
        if (!node) return;
        const radius = gesture.linked
          ? { topLeft: value, topRight: value, bottomRight: value, bottomLeft: value, linked: true }
          : { ...node.props.radius, [gesture.corner]: value };
        store.updateNodeProps(gesture.id, { radius }, { history: false });
      }
    };
    const onUp = () => {
      if (!gestureRef.current) return;
      gestureRef.current = null;
      setGuides({ x: null, y: null });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  /* ------------------------------- Keyboard -------------------------------- */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
      const store = useStudio.getState();
      if (store.ui.view !== 'design' || store.editingTextId) return;
      if (store.ui.previewOpen || store.ui.buildOpen || store.ui.signingOpen || store.ui.globalSearchOpen || store.ui.projectCenterOpen || store.ui.extensionsOpen || store.ui.settingsOpen || store.ui.catalogOpen) return;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (key === 'delete' || key === 'backspace') {
        if (store.selectedIds.length) { event.preventDefault(); store.deleteNodes(store.selectedIds); }
        return;
      }
      if (key === 'escape') { store.clearSelection(); return; }
      if (mod && key === 'd') { event.preventDefault(); store.duplicateNodes(store.selectedIds); return; }
      if (mod && key === 'c') { event.preventDefault(); store.copySelection(); return; }
      if (mod && key === 'x') {
        event.preventDefault();
        if (store.selectedIds.length) { store.copySelection(); store.deleteNodes(store.selectedIds); }
        return;
      }
      if (mod && key === 'v') { event.preventDefault(); store.pasteClipboard(); return; }
      if (mod && event.shiftKey && key === 'g') { event.preventDefault(); store.ungroupSelection(); return; }
      if (mod && key === 'g') { event.preventDefault(); store.groupSelection(); return; }
      if (mod && key === 'a') {
        event.preventDefault();
        const screenNow = screenOf(store);
        store.selectMany(screenNow.nodes.map((node) => node.id));
        return;
      }
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key) && store.selectedIds.length) {
        event.preventDefault();
        const arrowStep = Math.max(1, store.appSettings.canvasArrowStep);
        const step = event.shiftKey ? arrowStep * 10 : arrowStep;
        const dx = key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0;
        const dy = key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0;
        const current = screenOf(store);
        const ids = collectSubtree(current, store.selectedIds);
        store.beginInteraction();
        const patches: Record<string, { x: number; y: number }> = {};
        for (const node of current.nodes) {
          if (ids.has(node.id)) patches[node.id] = { x: node.props.x + dx, y: node.props.y + dy };
        }
        store.updateNodesSilent(patches);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  /* ------------------------------ Interactions ----------------------------- */
  function startMove(event: ReactPointerEvent<HTMLDivElement>, node: SceneNode) {
    if (event.button !== 0 || editingTextId) return;
    event.stopPropagation();
    const store = useStudio.getState();
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    if (additive) {
      store.select(node.id, true);
      return;
    }
    let nextSelection = store.selectedIds;
    if (!nextSelection.includes(node.id)) {
      store.select(node.id);
      nextSelection = [node.id];
    }
    const ids = collectSubtree(screen, nextSelection);
    ids.add(node.id);
    const dragIds = collectSubtree(screen, [...ids]);
    const starts: Record<string, { x: number; y: number }> = {};
    for (const candidate of screen.nodes) {
      if (dragIds.has(candidate.id)) starts[candidate.id] = { x: candidate.props.x, y: candidate.props.y };
    }
    const others: Box[] = screen.nodes
      .filter((candidate) => !dragIds.has(candidate.id) && candidate.props.visible !== false)
      .map((candidate) => ({ x: candidate.props.x, y: candidate.props.y, w: candidate.props.width, h: candidate.props.height }));
    beginInteraction();
    gestureRef.current = {
      mode: 'move', clientX: event.clientX, clientY: event.clientY, zoom, primaryId: node.id,
      primaryStart: { x: node.props.x, y: node.props.y, w: node.props.width, h: node.props.height },
      starts, others, grid: store.ui.snapEnabled ? store.appSettings.canvasSnapGrid : 1, snap: store.ui.snapEnabled, moved: false,
    };
  }

  function startResize(event: ReactPointerEvent<HTMLButtonElement>, node: SceneNode, corner: ResizeCorner) {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const store = useStudio.getState();
    select(node.id);
    beginInteraction();
    gestureRef.current = {
      mode: 'resize', clientX: event.clientX, clientY: event.clientY, zoom, corner, id: node.id,
      start: { x: node.props.x, y: node.props.y, w: node.props.width, h: node.props.height },
      grid: Math.max(1, store.appSettings.canvasSnapGrid), snap: store.ui.snapEnabled,
    };
  }

  function startRotate(event: ReactPointerEvent<HTMLButtonElement>, node: SceneNode) {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const frame = frameRef.current?.getBoundingClientRect();
    if (!frame) return;
    const centerX = node.props.x + node.props.width / 2;
    const centerY = node.props.y + node.props.height / 2;
    const px = (event.clientX - frame.left) / zoom;
    const py = (event.clientY - frame.top) / zoom;
    select(node.id);
    beginInteraction();
    gestureRef.current = {
      mode: 'rotate', zoom, id: node.id, centerX, centerY,
      startAngle: (Math.atan2(py - centerY, px - centerX) * 180) / Math.PI,
      startRotation: node.props.rotation,
    };
  }

  function startRadius(event: ReactPointerEvent<HTMLButtonElement>, node: SceneNode, corner: RadiusCorner) {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    select(node.id);
    beginInteraction();
    gestureRef.current = {
      mode: 'radius', clientX: event.clientX, zoom, id: node.id, corner,
      linked: node.props.radius.linked, start: node.props.radius[corner],
      max: Math.min(node.props.width, node.props.height) / 2,
    };
  }

  function onDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    const kind = event.dataTransfer.getData('application/x-tauri-component') || event.dataTransfer.getData('text/plain');
    if (!kind) return;
    const frame = frameRef.current?.getBoundingClientRect();
    if (!frame) return;
    const definition = getComponentDef(kind, project.extensions);
    const [w, h] = definition.defaultSize;
    const x = clamp(Math.round((event.clientX - frame.left) / zoom - w / 2), 0, Math.max(0, size.width - w));
    const y = clamp(Math.round((event.clientY - frame.top) / zoom - h / 2), 0, Math.max(0, size.height - h));
    addComponent(kind, { x, y });
  }

  function startInlineEdit(node: SceneNode) {
    if (!['Button', 'Label', 'Text', 'Badge'].includes(node.kind)) return;
    select(node.id);
    useStudio.setState({ editingTextId: node.id });
  }

  /* --------------------------- Context menus (ПКМ) -------------------------- */
  function openNodeMenu(event: React.MouseEvent<HTMLDivElement>, node: SceneNode) {
    event.preventDefault();
    event.stopPropagation();
    const store = useStudio.getState();
    if (!store.selectedIds.includes(node.id)) store.select(node.id);
    const ids = store.selectedIds.includes(node.id) ? store.selectedIds : [node.id];
    const current = screenOf(store);
    const index = current.nodes.findIndex((item) => item.id === node.id);
    const count = current.nodes.length;
    const groupable = ids.length >= 2;
    const entries: ContextMenuRequest['entries'] = [
      { label: 'Копировать', icon: <Copy size={14} />, shortcut: 'Ctrl+C', onSelect: () => store.copySelection() },
      { label: 'Вырезать', icon: <Scissors size={14} />, shortcut: 'Ctrl+X', onSelect: () => { store.copySelection(); store.deleteNodes(store.selectedIds); } },
      { label: 'Вставить', icon: <ClipboardPaste size={14} />, shortcut: 'Ctrl+V', disabled: !hasNodesClipboard, onSelect: () => store.pasteClipboard() },
      { label: 'Дублировать', icon: <Plus size={14} />, shortcut: 'Ctrl+D', onSelect: () => store.duplicateNodes(store.selectedIds) },
      { label: 'Переименовать…', icon: <Pencil size={14} />, onSelect: () => {
        const target = store.project.screens.flatMap((item) => item.nodes).find((item) => item.id === node.id);
        if (!target) return;
        const next = window.prompt('Переименовать компонент', target.name);
        if (next && next.trim()) store.renameNode(target.id, next.trim().slice(0, 60));
      } },
      { separator: true },
      { label: 'Копировать стиль', icon: <Copy size={14} />, onSelect: () => store.copyStyle() },
      { label: 'Вставить стиль', icon: <ClipboardPaste size={14} />, disabled: !hasStyleClipboard, onSelect: () => store.pasteStyle() },
      { separator: true },
      { label: 'На передний план', icon: <ChevronsUp size={14} />, disabled: index >= count - 1, onSelect: () => store.moveLayer(node.id, 'top') },
      { label: 'Выше на слой', icon: <ArrowUp size={14} />, disabled: index >= count - 1, onSelect: () => store.moveLayer(node.id, 'up') },
      { label: 'Ниже на слой', icon: <ArrowDown size={14} />, disabled: index <= 0, onSelect: () => store.moveLayer(node.id, 'down') },
      { label: 'На задний план', icon: <ChevronsDown size={14} />, disabled: index <= 0, onSelect: () => store.moveLayer(node.id, 'bottom') },
      { separator: true },
      {
        label: node.props.visible === false ? 'Показать компонент' : 'Скрыть компонент',
        icon: node.props.visible === false ? <Eye size={14} /> : <EyeOff size={14} />,
        onSelect: () => store.updateNodeProps(node.id, { visible: node.props.visible === false }),
      },
      { label: 'Группировать', icon: <GroupIcon size={14} />, shortcut: 'Ctrl+G', disabled: !groupable, onSelect: () => store.groupSelection() },
      { label: 'Разгруппировать', icon: <Ungroup size={14} />, shortcut: 'Ctrl+Shift+G', disabled: node.kind !== 'Group', onSelect: () => store.ungroupSelection() },
      { separator: true },
      { label: 'Удалить', icon: <Trash2 size={14} />, shortcut: 'Delete', danger: true, onSelect: () => store.deleteNodes(store.selectedIds.length ? store.selectedIds : [node.id]) },
    ];
    setMenu({ x: event.clientX, y: event.clientY, title: `${node.name} · ${node.kind}`, entries });
  }

  function openCanvasMenu(event: React.MouseEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    const store = useStudio.getState();
    const entries: ContextMenuRequest['entries'] = [
      { label: 'Вставить', icon: <ClipboardPaste size={14} />, shortcut: 'Ctrl+V', disabled: !hasNodesClipboard, onSelect: () => store.pasteClipboard() },
      { label: 'Выделить всё', icon: <Frame size={14} />, shortcut: 'Ctrl+A', onSelect: () => store.selectMany(screenOf(store).nodes.map((item) => item.id)) },
      { separator: true },
      { label: 'Вписать в окно', icon: <Scan size={14} />, onSelect: fitToScreen },
      { label: 'Масштаб 100%', icon: <Maximize size={14} />, disabled: ui.zoom === 100, onSelect: () => store.setUI({ zoom: 100 }) },
      { separator: true },
      { label: 'Сетка', checked: ui.showGrid, onSelect: () => store.setUI({ showGrid: !store.ui.showGrid }) },
      { label: 'Линейки', checked: ui.showRulers, onSelect: () => store.setUI({ showRulers: !store.ui.showRulers }) },
      { label: 'Привязки', checked: ui.snapEnabled, onSelect: () => store.setUI({ snapEnabled: !store.ui.snapEnabled }) },
      { label: 'Контуры компонентов', checked: ui.showOutlines, onSelect: () => store.setUI({ showOutlines: !store.ui.showOutlines }) },
      { separator: true },
      { label: 'Настройки холста…', icon: <Settings2 size={14} />, onSelect: () => store.setUI({ settingsOpen: true }) },
    ];
    setMenu({ x: event.clientX, y: event.clientY, title: 'Холст', entries });
  }

  const topTicks = useMemo(() => Array.from({ length: Math.floor(size.width / 100) + 1 }, (_, index) => index * 100), [size.width]);
  const leftTicks = useMemo(() => Array.from({ length: Math.floor(size.height / 100) + 1 }, (_, index) => index * 100), [size.height]);

  const editingNode = editingTextId ? screen.nodes.find((node) => node.id === editingTextId) ?? null : null;

  return (
    <div className="design-view">
      <div className="view-toolbar">
        <div className="toolbar-group">
          <div className="segmented segmented-compact" role="group" aria-label="Целевое устройство">
            <button type="button" className={project.target === 'desktop' ? 'is-active' : ''} onClick={() => { setTarget('desktop'); }} title="Desktop-холст">
              <Monitor size={14} /><span>Desktop</span>
            </button>
            <button type="button" className={project.target === 'mobile' ? 'is-active' : ''} onClick={() => { setTarget('mobile'); }} title="Mobile-холст">
              <Smartphone size={14} /><span>Mobile</span>
            </button>
          </div>
          <span className="canvas-dimensions">{size.width} × {size.height}</span>
        </div>
        <div className="toolbar-group">
          <ToolButton title="Группировать (Ctrl+G)" onClick={() => useStudio.getState().groupSelection()} disabled={selectedIds.length < 2}><GroupIcon size={14} /> Группа</ToolButton>
          <ToolButton title="Разгруппировать (Ctrl+Shift+G)" onClick={() => useStudio.getState().ungroupSelection()} disabled={!selectedIds.some((id) => screen.nodes.find((node) => node.id === id)?.kind === 'Group')}><Ungroup size={14} /></ToolButton>
          <ToolButton title="Дублировать (Ctrl+D)" onClick={() => useStudio.getState().duplicateNodes(selectedIds)} disabled={!selectedIds.length}><Copy size={14} /></ToolButton>
          <ToolButton title="Вставить (Ctrl+V)" onClick={() => useStudio.getState().pasteClipboard()} disabled={!useStudio.getState().nodesClipboard}><ClipboardPaste size={14} /></ToolButton>
          <ToolButton title="Удалить (Delete)" onClick={() => useStudio.getState().deleteNodes(selectedIds)} disabled={!selectedIds.length}><Trash2 size={14} /></ToolButton>
        </div>
        {selectedIds.length >= 2 ? (
          <div className="toolbar-group align-tools" role="group" aria-label="Выравнивание и распределение">
            <span className="toolbar-label">Выровнять</span>
            <IconButton icon={<AlignHorizontalJustifyStart size={15} />} title="Выровнять по левому краю" onClick={() => useStudio.getState().alignSelection('left')} />
            <IconButton icon={<AlignHorizontalJustifyCenter size={15} />} title="Выровнять по центру по горизонтали" onClick={() => useStudio.getState().alignSelection('centerH')} />
            <IconButton icon={<AlignHorizontalJustifyEnd size={15} />} title="Выровнять по правому краю" onClick={() => useStudio.getState().alignSelection('right')} />
            <IconButton icon={<AlignVerticalJustifyStart size={15} />} title="Выровнять по верхнему краю" onClick={() => useStudio.getState().alignSelection('top')} />
            <IconButton icon={<AlignVerticalJustifyCenter size={15} />} title="Выровнять по центру по вертикали" onClick={() => useStudio.getState().alignSelection('middleV')} />
            <IconButton icon={<AlignVerticalJustifyEnd size={15} />} title="Выровнять по нижнему краю" onClick={() => useStudio.getState().alignSelection('bottom')} />
            <span className="toolbar-sep" />
            <IconButton icon={<AlignHorizontalSpaceAround size={15} />} title="Распределить по горизонтали (мин. 3 компонента)" disabled={selectedIds.length < 3} onClick={() => useStudio.getState().distributeSelection('horizontal')} />
            <IconButton icon={<AlignVerticalSpaceAround size={15} />} title="Распределить по вертикали (мин. 3 компонента)" disabled={selectedIds.length < 3} onClick={() => useStudio.getState().distributeSelection('vertical')} />
          </div>
        ) : null}
        <div className="toolbar-group toolbar-right">
          <ToolButton title="Привязки к сетке и направляющим" active={ui.snapEnabled} onClick={() => setUI({ snapEnabled: !ui.snapEnabled })}><Magnet size={14} /> Привязки</ToolButton>
          <IconButton icon={<Grid3X3 size={15} />} title="Сетка" active={ui.showGrid} onClick={() => setUI({ showGrid: !ui.showGrid })} />
          <IconButton icon={<Ruler size={15} />} title="Линейки" active={ui.showRulers} onClick={() => setUI({ showRulers: !ui.showRulers })} />
          <span className="toolbar-sep" />
          <IconButton icon={<Minus size={15} />} title="Уменьшить масштаб" onClick={() => setUI({ zoom: clamp(ui.zoom - 10, 25, 200) })} />
          <select
            className="zoom-select"
            aria-label="Масштаб"
            value={[25, 50, 67, 75, 80, 90, 100, 110, 125, 150, 200].includes(ui.zoom) ? ui.zoom : 'custom'}
            onChange={(event) => { if (event.target.value !== 'custom') setUI({ zoom: Number(event.target.value) }); }}
          >
            {![25, 50, 67, 75, 80, 90, 100, 110, 125, 150, 200].includes(ui.zoom) ? <option value="custom">{ui.zoom}%</option> : null}
            {[25, 50, 67, 75, 80, 90, 100, 110, 125, 150, 200].map((value) => <option key={value} value={value}>{value}%</option>)}
          </select>
          <IconButton icon={<Plus size={15} />} title="Увеличить масштаб" onClick={() => setUI({ zoom: clamp(ui.zoom + 10, 25, 200) })} />
          <IconButton icon={<Scan size={15} />} title="Вписать холст в окно" onClick={fitToScreen} />
          {ui.zoom !== 100 ? <ToolButton variant="ghost" title="Масштаб 100%" onClick={() => setUI({ zoom: 100 })}>1:1</ToolButton> : null}
        </div>
      </div>

      <div className="design-scroll" ref={scrollRef}>
        <div
          className="canvas-stage"
          style={{ width: size.width * zoom, height: size.height * zoom }}
        >
          {ui.showRulers ? (
            <>
              <div className="ruler ruler-top" style={{ width: size.width * zoom }}>
                {topTicks.map((tick) => (
                  <span key={tick} style={{ left: tick * zoom }}>{tick}</span>
                ))}
              </div>
              <div className="ruler ruler-left" style={{ height: size.height * zoom }}>
                {leftTicks.map((tick) => (
                  <span key={tick} style={{ top: tick * zoom }}>{tick}</span>
                ))}
              </div>
              <div className="ruler-corner" />
            </>
          ) : null}
          <div
            ref={frameRef}
            className={`canvas-frame ${dragOver ? 'is-drag-over' : ''} ${project.target === 'mobile' ? 'is-mobile' : ''}`}
            style={{
              width: size.width,
              height: size.height,
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
              background: fillToCss(screen.background, '#0f111b'),
            }}
            onPointerDown={(event) => { if (event.target === event.currentTarget) clearSelection(); }}
            onContextMenu={openCanvasMenu}
            onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; if (!dragOver) setDragOver(true); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false); }}
            onDrop={onDrop}
          >
            {ui.showGrid ? <div className="canvas-grid" style={{ backgroundSize: `${appSettings.canvasGridSize}px ${appSettings.canvasGridSize}px` }} /> : null}
            {screen.nodes.map((node, index) => {
              const selected = selectedSet.has(node.id);
              const isPrimary = primary?.id === node.id;
              const style: React.CSSProperties = {
                left: node.props.x,
                top: node.props.y,
                width: node.props.width,
                height: node.props.height,
                transform: `rotate(${node.props.rotation}deg) scale(${node.props.scaleX}, ${node.props.scaleY})`,
                zIndex: index + 1,
                opacity: node.props.visible === false ? 0.35 : 1,
              };
              const innerNode: SceneNode = {
                ...node,
                props: { ...node.props, x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, visible: true },
              };
              const isGroup = node.kind === 'Group';
              return (
                <div
                  key={node.id}
                  className={`canvas-node ${selected ? 'is-selected' : ''} ${isPrimary ? 'is-primary' : ''} ${isGroup ? 'is-group-node' : ''} ${node.props.visible === false ? 'is-hidden-node' : ''}`}
                  style={style}
                  data-node-id={node.id}
                  onPointerDown={(event) => startMove(event, node)}
                  onContextMenu={(event) => openNodeMenu(event, node)}
                  onDoubleClick={(event) => { event.stopPropagation(); startInlineEdit(node); }}
                >
                  <div className="canvas-node-inner" style={{ pointerEvents: 'none', width: '100%', height: '100%' }}>
                    <RuntimeNode project={project} node={innerNode} runtime={staticRuntime} interactive={false} />
                  </div>
                  {selected ? <span className="canvas-node-label">{node.name}</span> : null}
                  {selected && isGroup ? <span className="group-hint">Группа · {screen.nodes.filter((child) => child.parentId === node.id).length} внутри</span> : null}
                  {isPrimary ? (
                    <>
                      {HANDLES.map((handle) => (
                        <button
                          key={handle.corner}
                          type="button"
                          className={`resize-handle handle-${handle.corner}`}
                          style={{ left: handle.left, top: handle.top, cursor: handle.cursor }}
                          title={`Изменить размер (${handle.corner})`}
                          aria-label={`Изменить размер: ${handle.corner}`}
                          onPointerDown={(event) => startResize(event, node, handle.corner)}
                        />
                      ))}
                      {RADIUS_MARKERS.map((marker) => (
                        <button
                          key={marker.corner}
                          type="button"
                          className="radius-marker"
                          style={marker.style}
                          title={`${marker.title}: ${Math.round(node.props.radius[marker.corner])}px. Потяните, чтобы изменить.`}
                          aria-label={marker.title}
                          onPointerDown={(event) => startRadius(event, node, marker.corner)}
                        />
                      ))}
                      <button
                        type="button"
                        className="rotate-handle"
                        title={`Повернуть (Shift — шаг ${appSettings.canvasRotationStep}°)`}
                        aria-label="Повернуть компонент"
                        onPointerDown={(event) => startRotate(event, node)}
                      >
                        ↻
                      </button>
                      <span className="size-badge">{Math.round(node.props.width)} × {Math.round(node.props.height)}</span>
                    </>
                  ) : null}
                </div>
              );
            })}
            {guides.x !== null ? <div className="snap-guide snap-guide-x" style={{ left: guides.x }} /> : null}
            {guides.y !== null ? <div className="snap-guide snap-guide-y" style={{ top: guides.y }} /> : null}
            {editingNode ? <InlineTextEditor key={editingNode.id} node={editingNode} /> : null}
            {screen.nodes.length === 0 ? (
              <div className="canvas-empty">
                <div className="canvas-empty-icon"><AlignCenterHorizontal size={28} /></div>
                <strong>Холст пуст</strong>
                <span>Перетащите компонент из палитры слева или нажмите на него, чтобы добавить</span>
                <em>{size.width} × {size.height} px · {project.target === 'mobile' ? 'Mobile' : 'Desktop'}</em>
              </div>
            ) : null}
            {dragOver ? <div className="canvas-drop-hint"><Plus size={18} /> Отпустите, чтобы добавить компонент</div> : null}
          </div>
        </div>
      </div>

      <div className="design-footer">
        <span><Maximize size={12} /> {screen.name} · {size.width}×{size.height} · масштаб {ui.zoom}%</span>
        <span>Shift — точное перемещение без привязок · двойной клик — редактировать текст · ПКМ — контекстное меню · колесо мыши с Ctrl — масштаб</span>
        <span>{screen.nodes.length} компонент(ов){selectedIds.length > 1 ? ` · выбрано ${selectedIds.length}` : ''}</span>
      </div>
      {menu ? <ContextMenu request={menu} onClose={() => setMenu(null)} /> : null}
    </div>
  );
}

function screenOf(store: ReturnType<typeof useStudio.getState>): Screen {
  return store.project.screens.find((screen) => screen.id === store.activeScreenId) ?? store.project.screens[0];
}
