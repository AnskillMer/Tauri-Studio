import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Layers,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { getComponentDef } from '../registry';
import { useActiveScreen, useSelectedNode, useStudio, type RightTab } from '../store';
import { EVENT_LABELS, NODE_EVENTS, SCREEN_EVENTS, actionSummary } from '../logicHelpers';
import type { EventType, LogicRule, SceneNode } from '../model';
import { DynamicIcon, IconButton, Tip } from './ui';
import Inspector from './Inspector';

function RightTabs() {
  const rightTab = useStudio((state) => state.ui.rightTab);
  const setUI = useStudio((state) => state.setUI);
  const rulesCount = useStudio((state) => state.project.logic.length);
  const tabs: { id: RightTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'inspector', label: 'Инспектор', icon: <SlidersHorizontal size={14} /> },
    { id: 'hierarchy', label: 'Слои', icon: <Layers size={14} /> },
    { id: 'events', label: 'События', icon: <Zap size={14} />, badge: rulesCount },
  ];
  return (
    <div className="panel-tabs" role="tablist" aria-label="Правая панель">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={rightTab === tab.id}
          className={`panel-tab ${rightTab === tab.id ? 'is-active' : ''}`}
          onClick={() => setUI({ rightTab: tab.id })}
          title={tab.label}
        >
          {tab.icon}
          <span>{tab.label}</span>
          {tab.badge ? <em className="panel-tab-count">{tab.badge}</em> : null}
        </button>
      ))}
    </div>
  );
}

export default function RightPanel() {
  const rightTab = useStudio((state) => state.ui.rightTab);
  return (
    <div className="right-panel-inner">
      <RightTabs />
      <div className="right-panel-body">
        {rightTab === 'inspector' ? <Inspector /> : null}
        {rightTab === 'hierarchy' ? <HierarchyPanel /> : null}
        {rightTab === 'events' ? <EventsPanel /> : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Hierarchy                                                                 */
/* -------------------------------------------------------------------------- */

type DropPosition = 'before' | 'after' | 'inside';

function HierarchyRow({
  node,
  depth,
  index,
  siblings,
  dragId,
  setDragId,
  dropTarget,
  setDropTarget,
}: {
  node: SceneNode;
  depth: number;
  index: number;
  siblings: SceneNode[];
  dragId: string | null;
  setDragId: (id: string | null) => void;
  dropTarget: { id: string; position: DropPosition } | null;
  setDropTarget: (target: { id: string; position: DropPosition } | null) => void;
}) {
  const project = useStudio((state) => state.project);
  const selectedIds = useStudio((state) => state.selectedIds);
  const select = useStudio((state) => state.select);
  const updateNodeProps = useStudio((state) => state.updateNodeProps);
  const renameNode = useStudio((state) => state.renameNode);
  const deleteNodes = useStudio((state) => state.deleteNodes);
  const moveLayer = useStudio((state) => state.moveLayer);
  const moveInHierarchy = useStudio((state) => state.moveInHierarchy);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);
  const definition = getComponentDef(node.kind, project.extensions);
  const children = project.screens.find((screen) => screen.nodes.some((item) => item.id === node.id))?.nodes.filter((item) => item.parentId === node.id) ?? [];
  const selected = selectedIds.includes(node.id);
  const isDropTarget = dropTarget?.id === node.id;
  const hasRules = project.logic.some((rule) => rule.sourceId === node.id);
  // Siblings are stored bottom-to-top; the last array item is the top-most layer.
  const isTop = index === siblings.length - 1;
  const isBottom = index === 0;

  return (
    <div className="hier-node">
      <div
        className={`hier-row ${selected ? 'is-selected' : ''} ${node.props.visible === false ? 'is-hidden' : ''} ${dragId === node.id ? 'is-dragging' : ''} ${isDropTarget ? `drop-${dropTarget?.position}` : ''}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        draggable={renaming === null}
        onDragStart={(event) => {
          event.stopPropagation();
          event.dataTransfer.setData('application/x-tauri-hierarchy', node.id);
          event.dataTransfer.setData('text/plain', node.id);
          event.dataTransfer.effectAllowed = 'move';
          setDragId(node.id);
        }}
        onDragEnd={() => { setDragId(null); setDropTarget(null); }}
        onDragOver={(event) => {
          const dragged = dragId ?? event.dataTransfer.getData('application/x-tauri-hierarchy');
          if (!dragged || dragged === node.id) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'move';
          const rect = event.currentTarget.getBoundingClientRect();
          const ratio = (event.clientY - rect.top) / rect.height;
          let position: DropPosition = ratio < 0.3 ? 'before' : ratio > 0.7 ? 'after' : 'inside';
          if (!definition.container && position === 'inside') position = ratio < 0.5 ? 'before' : 'after';
          if (position === 'inside' && !definition.container) position = 'after';
          setDropTarget({ id: node.id, position });
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          const dragged = event.dataTransfer.getData('application/x-tauri-hierarchy') || dragId;
          const position = dropTarget?.id === node.id ? dropTarget.position : 'after';
          if (dragged && dragged !== node.id) moveInHierarchy(dragged, node.id, position);
          setDragId(null);
          setDropTarget(null);
        }}
        onClick={(event) => select(node.id, event.shiftKey || event.ctrlKey || event.metaKey)}
        onDoubleClick={() => setRenaming(node.name)}
      >
        <span className="hier-grip" title="Перетащите, чтобы изменить порядок или вложенность"><GripVertical size={12} /></span>
        {children.length > 0 ? (
          <button type="button" className="hier-caret" aria-label={expanded ? 'Свернуть' : 'Развернуть'} onClick={(event) => { event.stopPropagation(); setExpanded((value) => !value); }}>
            {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        ) : <span className="hier-caret-spacer" />}
        <span className="hier-glyph">{definition.glyph}</span>
        <span className="hier-main">
          {renaming !== null ? (
            <input
              autoFocus
              className="text-input compact"
              value={renaming}
              onClick={(event) => event.stopPropagation()}
              onChange={(event) => setRenaming(event.target.value)}
              onBlur={() => { if (renaming.trim()) renameNode(node.id, renaming.trim()); setRenaming(null); }}
              onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); if (event.key === 'Escape') setRenaming(null); }}
              aria-label="Переименовать слой"
            />
          ) : (
            <span className="hier-name">{node.name}</span>
          )}
          <small>{node.kind}{children.length ? ` · ${children.length} внутри` : ''}{hasRules ? ' · ⚡' : ''}</small>
        </span>
        <span className="hier-actions" onClick={(event) => event.stopPropagation()}>
          <IconButton icon={<ArrowUp size={12} />} title="Поднять слой выше" disabled={isTop} onClick={() => moveLayer(node.id, 'up')} size={12} />
          <IconButton icon={<ArrowDown size={12} />} title="Опустить слой ниже" disabled={isBottom} onClick={() => moveLayer(node.id, 'down')} size={12} />
          <IconButton icon={node.props.visible === false ? <EyeOff size={12} /> : <Eye size={12} />} title={node.props.visible === false ? 'Показать' : 'Скрыть'} onClick={() => updateNodeProps(node.id, { visible: node.props.visible === false })} size={12} />
          <IconButton icon={<Pencil size={12} />} title="Переименовать" onClick={() => setRenaming(node.name)} size={12} />
          <IconButton icon={<Trash2 size={12} />} title="Удалить" danger onClick={() => deleteNodes([node.id])} size={12} />
        </span>
      </div>
      {expanded && children.length > 0 ? (
        <div className="hier-children">
          {[...children].reverse().map((child, childIndex) => (
            <HierarchyRow
              key={child.id}
              node={child}
              depth={depth + 1}
              index={childIndex}
              siblings={[...children].reverse()}
              dragId={dragId}
              setDragId={setDragId}
              dropTarget={dropTarget}
              setDropTarget={setDropTarget}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function HierarchyPanel() {
  const project = useStudio((state) => state.project);
  const activeScreen = useActiveScreen();
  const selectedIds = useStudio((state) => state.selectedIds);
  const [query, setQuery] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; position: DropPosition } | null>(null);
  const normalized = query.trim().toLowerCase();

  const roots = useMemo(() => activeScreen.nodes.filter((node) => !node.parentId), [activeScreen.nodes]);
  const matchedIds = useMemo(() => {
    if (!normalized) return null;
    const set = new Set<string>();
    for (const node of activeScreen.nodes) {
      const definition = getComponentDef(node.kind, project.extensions);
      if (`${node.name} ${node.kind} ${definition.label}`.toLowerCase().includes(normalized)) {
        set.add(node.id);
        // Include ancestors so the branch stays visible.
        let parentId = node.parentId;
        let guard = 0;
        while (parentId && guard < 100) {
          set.add(parentId);
          parentId = activeScreen.nodes.find((candidate) => candidate.id === parentId)?.parentId ?? null;
          guard += 1;
        }
      }
    }
    return set;
  }, [normalized, activeScreen.nodes, project.extensions]);

  const visibleRoots = useMemo(() => (matchedIds ? roots.filter((node) => matchedIds.has(node.id)) : roots), [roots, matchedIds]);
  const selectedNode = activeScreen.nodes.find((node) => node.id === selectedIds[0]) ?? null;

  return (
    <div className="hierarchy-panel">
      <div className="hierarchy-head">
        <div className="palette-search">
          <Search size={13} />
          <input className="text-input compact" placeholder="Найти слой по имени или типу" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Поиск слоёв" />
          {query ? <button type="button" className="clear-btn" onClick={() => setQuery('')} aria-label="Очистить"><X size={13} /></button> : null}
        </div>
        <div className="hierarchy-meta">
          <span>Экран «{activeScreen.name}»</span>
          <em>{activeScreen.nodes.length} сл.</em>
        </div>
      </div>
      <div className="hierarchy-list" onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget(null); }}>
        {visibleRoots.length === 0 ? (
          <div className="empty-state">
            <Layers size={20} />
            <strong>{normalized ? 'Слои не найдены' : 'На экране пока пусто'}</strong>
            <span>{normalized ? 'Измените запрос или очистите поиск.' : 'Добавьте компоненты из палитры — они появятся здесь в порядке наложения.'}</span>
          </div>
        ) : null}
        {[...visibleRoots].reverse().map((node, index, list) => (
          matchedIds && !matchedIds.has(node.id) ? null : (
            <HierarchyRow
              key={node.id}
              node={node}
              depth={0}
              index={index}
              siblings={list}
              dragId={dragId}
              setDragId={setDragId}
              dropTarget={dropTarget}
              setDropTarget={setDropTarget}
            />
          )
        ))}
      </div>
      {selectedNode ? (
        <div className="hierarchy-selection">
          <div className="hierarchy-selection-info">
            <strong>{selectedNode.name}</strong>
            <small>{getComponentDef(selectedNode.kind, project.extensions).label} · {Math.round(selectedNode.props.x)}, {Math.round(selectedNode.props.y)} · {Math.round(selectedNode.props.width)}×{Math.round(selectedNode.props.height)}</small>
          </div>
          <IconButton icon={<Copy size={13} />} title="Дублировать (Ctrl+D)" onClick={() => useStudio.getState().duplicateNodes([selectedNode.id])} size={13} />
          <IconButton icon={<SlidersHorizontal size={13} />} title="Открыть инспектор" onClick={() => useStudio.getState().setUI({ rightTab: 'inspector' })} size={13} />
        </div>
      ) : null}
      <p className="side-hint">Верхние строки — передний план. Перетаскивайте строки: к верхней или нижней границе — изменить порядок, в середину контейнера, карточки, панели или группы — вложить.</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Events tab                                                                */
/* -------------------------------------------------------------------------- */

function sourceLabel(rule: LogicRule, project: ReturnType<typeof useStudio.getState>['project']): { label: string; glyph: string } {
  if (rule.sourceId.startsWith('screen:')) {
    const screen = project.screens.find((item) => item.id === rule.sourceId.slice('screen:'.length));
    return { label: screen ? `Экран «${screen.name}»` : 'Экран', glyph: '▣' };
  }
  for (const screen of project.screens) {
    const node = screen.nodes.find((item) => item.id === rule.sourceId);
    if (node) return { label: node.name, glyph: getComponentDef(node.kind, project.extensions).glyph };
  }
  return { label: 'Удалённый источник', glyph: '?' };
}

export function RuleRow({ rule }: { rule: LogicRule }) {
  const project = useStudio((state) => state.project);
  const activeRuleId = useStudio((state) => state.ui.logicRuleId);
  const setUI = useStudio((state) => state.setUI);
  const updateRule = useStudio((state) => state.updateRule);
  const removeRule = useStudio((state) => state.removeRule);
  const duplicateRule = useStudio((state) => state.duplicateRule);
  const source = sourceLabel(rule, project);
  const enabledRef = rule.enabled !== false;
  const actionCount = rule.blocks.reduce((sum, block) => sum + block.actions.length, 0);
  return (
    <div className={`rule-row ${activeRuleId === rule.id ? 'is-active' : ''} ${!enabledRef ? 'is-disabled' : ''}`}>
      <div className="rule-row-top">
        <label className="rule-check" title={enabledRef ? 'Правило включено' : 'Правило выключено'}>
          <input type="checkbox" checked={enabledRef} onChange={(event) => updateRule(rule.id, (draft) => { draft.enabled = event.target.checked; })} aria-label="Правило включено" />
        </label>
        <span className="rule-source-glyph">{source.glyph}</span>
        <div className="rule-row-main">
          <strong>{rule.name}</strong>
          <small>{source.label} · {EVENT_LABELS[rule.event]}{rule.event === 'onTimer' ? ` (${rule.timerMs ?? 1000} мс)` : ''} · действий: {actionCount}</small>
        </div>
      </div>
      {rule.blocks.length ? (
        <ul className="rule-row-actions">
          {rule.blocks.slice(0, 3).map((block, blockIndex) => (
            <li key={block.id}>
              {rule.blocks.length > 1 || block.condition ? <em>{block.condition ? `если ${block.condition.variable} ${block.condition.operator} ${block.condition.value}` : 'всегда'}: </em> : null}
              {block.actions.length ? block.actions.slice(0, 3).map((action) => actionSummary(action)).join(' → ') : 'нет действий'}
              {block.actions.length > 3 ? ` … +${block.actions.length - 3}` : ''}
              {blockIndex < Math.min(rule.blocks.length, 3) - 1 ? ' ; ' : ''}
            </li>
          ))}
        </ul>
      ) : <p className="rule-row-empty">В правиле нет блоков действий.</p>}
      <div className="rule-row-buttons">
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => setUI({ view: 'logic', logicRuleId: rule.id, rightTab: 'events' })}><Pencil size={12} /> Редактировать</button>
        <button type="button" className="btn btn-ghost btn-xs" title="Дублировать правило" onClick={() => duplicateRule(rule.id)}><Copy size={12} /></button>
        <button type="button" className="btn btn-ghost btn-xs danger" title="Удалить правило" onClick={() => removeRule(rule.id)}><Trash2 size={12} /></button>
      </div>
    </div>
  );
}

function EventsPanel() {
  const project = useStudio((state) => state.project);
  const activeScreen = useActiveScreen();
  const selectedNode = useSelectedNode();
  const setUI = useStudio((state) => state.setUI);
  const addRule = useStudio((state) => state.addRule);
  const addEvent = (sourceId: string, event: EventType) => addRule(sourceId, event);
  const nodeRules = selectedNode ? project.logic.filter((rule) => rule.sourceId === selectedNode.id) : [];
  const screenSource = `screen:${activeScreen.id}`;
  const screenRules = project.logic.filter((rule) => rule.sourceId === screenSource);
  const otherRules = project.logic.filter((rule) => rule.sourceId !== screenSource && rule.sourceId !== selectedNode?.id);

  return (
    <div className="events-panel">
      <section className="side-section">
        <div className="side-section-head"><span className="side-section-title"><Zap size={13} /> Выбранный компонент</span></div>
        {selectedNode ? (
          <>
            <div className="event-source-card">
              <span className="event-source-glyph">{getComponentDef(selectedNode.kind, project.extensions).glyph}</span>
              <div><strong>{selectedNode.name}</strong><small>{getComponentDef(selectedNode.kind, project.extensions).label}</small></div>
            </div>
            <div className="event-add-row">
              {NODE_EVENTS.map((event) => (
                <button key={event} type="button" className="btn btn-ghost btn-xs" title={`Создать правило для события «${EVENT_LABELS[event]}»`} onClick={() => addEvent(selectedNode.id, event)}><Plus size={12} /> {EVENT_LABELS[event]}</button>
              ))}
            </div>
            {nodeRules.length ? nodeRules.map((rule) => <RuleRow key={rule.id} rule={rule} />) : <Tip>У компонента пока нет правил. Создайте правило клика, наведения или изменения значения — оно сразу появится в редакторе логики.</Tip>}
          </>
        ) : <Tip>Выберите компонент на холсте или в иерархии, чтобы увидеть и создать его события.</Tip>}
      </section>

      <section className="side-section">
        <div className="side-section-head"><span className="side-section-title"><DynamicIcon name="Monitor" size={13} /> Экран «{activeScreen.name}»</span></div>
        <div className="event-add-row">
          {SCREEN_EVENTS.map((event) => (
            <button key={event} type="button" className="btn btn-ghost btn-xs" title={`Создать правило для события экрана «${EVENT_LABELS[event]}»`} onClick={() => addEvent(screenSource, event)}><Plus size={12} /> {EVENT_LABELS[event]}</button>
          ))}
        </div>
        {screenRules.length ? screenRules.map((rule) => <RuleRow key={rule.id} rule={rule} />) : <Tip>События экрана срабатывают при открытии и закрытии экрана, а таймер — через заданный интервал, пока экран активен.</Tip>}
      </section>

      {otherRules.length ? (
        <section className="side-section">
          <div className="side-section-head"><span className="side-section-title"><DynamicIcon name="ListTree" size={13} /> Другие правила проекта</span><em className="side-section-count">{otherRules.length}</em></div>
          {otherRules.map((rule) => <RuleRow key={rule.id} rule={rule} />)}
        </section>
      ) : null}

      <div className="events-footer">
        <button type="button" className="btn btn-ghost btn-block" onClick={() => setUI({ view: 'logic' })}><Zap size={14} /> Открыть визуальный редактор логики</button>
      </div>
    </div>
  );
}
