import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  GitBranch,
  MousePointerClick,
  Plus,
  Trash2,
  Unplug,
  Zap,
} from 'lucide-react';
import {
  type EventType,
  type LogicAction,
  type LogicBlockNode,
  type LogicBlockNodeKind,
  type LogicGraph,
  type LogicWire,
  type Project,
} from '../model';
import { getComponentDef } from '../registry';
import { useActiveScreen, useStudio } from '../store';
import {
  ACTION_CATALOG,
  EVENT_DESCRIPTIONS,
  EVENT_LABELS,
  NODE_EVENTS,
  SCREEN_EVENTS,
  actionSummary,
  createAction,
} from '../logicHelpers';
import {
  BLOCK_KIND_LABELS,
  PORT_LABELS,
  blockNodeSubtitle,
  blockNodeTitle,
  checkConnection,
  incomingWire,
  outgoingWire,
} from '../blockLogic';
import { ActionCard, ConditionEditor, collectNodes } from './LogicFields';
import { confirmDialog } from '../confirm';

const NODE_W = 260;
const NODE_H: Record<LogicBlockNodeKind, number> = { event: 92, condition: 126, action: 96 };
const INPUT_Y = 56;
const PORT_Y: Record<string, number> = { flow: 56, true: 48, false: 88 };

interface PendingConnection {
  from: string;
  fromPort: 'flow' | 'true' | 'false';
}

interface DragState {
  id: string;
  offsetX: number;
  offsetY: number;
  x: number;
  y: number;
  moved: boolean;
}

function portsOf(node: Pick<LogicBlockNode, 'kind'>): ('flow' | 'true' | 'false')[] {
  return node.kind === 'condition' ? ['true', 'false'] : ['flow'];
}

function wirePath(graph: LogicGraph, wire: LogicWire, positions: Map<string, { x: number; y: number }>): string | null {
  const from = graph.nodes.find((node) => node.id === wire.from);
  const to = graph.nodes.find((node) => node.id === wire.to);
  if (!from || !to) return null;
  const fp = positions.get(from.id) ?? { x: from.x, y: from.y };
  const tp = positions.get(to.id) ?? { x: to.x, y: to.y };
  const x1 = fp.x + NODE_W;
  const y1 = fp.y + (PORT_Y[wire.fromPort] ?? PORT_Y.flow);
  const x2 = tp.x;
  const y2 = tp.y + INPUT_Y;
  const bend = Math.max(40, Math.abs(x2 - x1) * 0.45);
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`;
}

function EventEditor({ project, node, onChange }: { project: Project; node: LogicBlockNode; onChange: (patch: Partial<LogicBlockNode>) => void }) {
  const nodes = collectNodes(project);
  const sourceId = node.sourceId ?? '';
  const isScreen = sourceId.startsWith('screen:');
  const eventOptions = isScreen ? SCREEN_EVENTS : NODE_EVENTS;
  return (
    <div className="blk-inspector-form">
      <label className="field">
        <span>Источник события</span>
        <select
          className="select-input"
          value={sourceId}
          aria-label="Источник события"
          onChange={(event) => {
            const nextIsScreen = event.target.value.startsWith('screen:');
            const patch: Partial<LogicBlockNode> = {
              sourceId: event.target.value,
              event: nextIsScreen && !SCREEN_EVENTS.includes(node.event as EventType) ? 'onOpen' : !nextIsScreen && !NODE_EVENTS.includes(node.event as EventType) ? 'onClick' : node.event,
            };
            if (patch.event === 'onTimer') patch.timerMs = node.timerMs ?? 1000;
            onChange(patch);
          }}
        >
          <optgroup label="Экраны">
            {project.screens.map((screen) => <option key={screen.id} value={`screen:${screen.id}`}>Экран: {screen.name}</option>)}
          </optgroup>
          <optgroup label="Компоненты">
            {nodes.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.screenName}</option>)}
          </optgroup>
        </select>
      </label>
      <label className="field">
        <span>Событие</span>
        <select
          className="select-input"
          value={node.event ?? 'onClick'}
          aria-label="Событие блока"
          onChange={(event) => {
            const nextEvent = event.target.value as EventType;
            onChange({ event: nextEvent, ...(nextEvent === 'onTimer' ? { timerMs: node.timerMs ?? 1000 } : {}) });
          }}
        >
          {eventOptions.map((event) => <option key={event} value={event}>{EVENT_LABELS[event]} ({event})</option>)}
          {node.event && !eventOptions.includes(node.event) ? <option value={node.event}>{EVENT_LABELS[node.event]} (несовместимо)</option> : null}
        </select>
      </label>
      {node.event === 'onTimer' ? (
        <label className="field">
          <span>Интервал таймера, мс</span>
          <input
            className="text-input mono"
            type="number"
            min={50}
            max={3600000}
            step={50}
            value={node.timerMs ?? 1000}
            onChange={(event) => onChange({ timerMs: Math.max(50, Math.min(3600000, Number(event.target.value) || 50)) })}
          />
        </label>
      ) : null}
      <p className="blk-inspector-hint">{node.event ? EVENT_DESCRIPTIONS[node.event] : 'Выберите событие, которое запускает цепочку блоков.'}</p>
      {node.event && !eventOptions.includes(node.event) ? (
        <div className="inline-warning">
          Событие недопустимо для этого источника.
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => onChange({ event: isScreen ? 'onOpen' : 'onClick' })}>Исправить</button>
        </div>
      ) : null}
    </div>
  );
}

export default function BlockLogicEditor() {
  const project = useStudio((state) => state.project);
  const activeScreen = useActiveScreen();
  const selectedIds = useStudio((state) => state.selectedIds);
  const selectedBlockId = useStudio((state) => state.ui.logicBlockId);
  const setUI = useStudio((state) => state.setUI);
  const addLogicBlock = useStudio((state) => state.addLogicBlock);
  const updateLogicBlock = useStudio((state) => state.updateLogicBlock);
  const moveLogicBlock = useStudio((state) => state.moveLogicBlock);
  const removeLogicBlock = useStudio((state) => state.removeLogicBlock);
  const connectLogicBlocks = useStudio((state) => state.connectLogicBlocks);
  const removeLogicWire = useStudio((state) => state.removeLogicWire);
  const clearLogicGraph = useStudio((state) => state.clearLogicGraph);
  const beginInteraction = useStudio((state) => state.beginInteraction);
  const log = useStudio((state) => state.log);

  const graph = project.logicGraph;
  const [pending, setPending] = useState<PendingConnection | null>(null);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;

  const selectedNode = graph.nodes.find((node) => node.id === selectedBlockId) ?? null;
  const selectedNodeRef = selectedNode;
  const selectedPlainNode = activeScreen.nodes.find((node) => node.id === selectedIds[0]) ?? null;

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    for (const node of graph.nodes) map.set(node.id, { x: node.x, y: node.y });
    if (drag) map.set(drag.id, { x: drag.x, y: drag.y });
    return map;
  }, [graph.nodes, drag]);

  // Window-level pointer listeners keep drag smooth even outside the card.
  useEffect(() => {
    if (!drag) return undefined;
    const onMove = (event: PointerEvent) => {
      const inner = canvasRef.current;
      if (!inner) return;
      const rect = inner.getBoundingClientRect();
      const current = dragRef.current;
      if (!current) return;
      const x = Math.max(0, Math.round(event.clientX - rect.left - current.offsetX));
      const y = Math.max(0, Math.round(event.clientY - rect.top - current.offsetY));
      const moved = current.moved || Math.abs(x - current.x) > 1 || Math.abs(y - current.y) > 1;
      if (moved && !current.moved) beginInteraction();
      setDrag({ ...current, x, y, moved });
    };
    const onUp = () => {
      const current = dragRef.current;
      if (current && current.moved) moveLogicBlock(current.id, current.x, current.y);
      setDrag(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [drag !== null, beginInteraction, moveLogicBlock]);

  const startDrag = (event: React.PointerEvent, node: LogicBlockNode) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button, select, input, .blk-port')) return;
    event.preventDefault();
    const inner = canvasRef.current;
    if (!inner) return;
    const rect = inner.getBoundingClientRect();
    setSelectedWireId(null);
    setUI({ logicBlockId: node.id });
    setDrag({
      id: node.id,
      offsetX: event.clientX - rect.left - node.x,
      offsetY: event.clientY - rect.top - node.y,
      x: node.x,
      y: node.y,
      moved: false,
    });
  };

  const addBlock = (kind: LogicBlockNodeKind) => {
    if (kind === 'event') {
      if (selectedPlainNode) addLogicBlock('event', { sourceId: selectedPlainNode.id, event: 'onClick' });
      else addLogicBlock('event', { sourceId: `screen:${activeScreen.id}`, event: 'onOpen' });
    } else if (kind === 'condition') {
      addLogicBlock('condition', { variable: project.variables[0]?.name ?? '' });
    } else {
      addLogicBlock('action', { action: createAction('alert') });
    }
  };

  const startConnection = (nodeId: string, port: 'flow' | 'true' | 'false') => {
    if (pending && pending.from === nodeId && pending.fromPort === port) {
      setPending(null);
      return;
    }
    const check = checkConnection(graph, nodeId, port, '');
    if (!check.ok && !check.reason?.includes('Целевой блок')) {
      log('warn', check.reason ?? 'Нельзя начать связь.');
      return;
    }
    setPending({ from: nodeId, fromPort: port });
  };

  const finishConnection = (toId: string) => {
    if (!pending) return;
    const check = checkConnection(graph, pending.from, pending.fromPort, toId);
    if (!check.ok) {
      log('warn', check.reason ?? 'Связь невозможна.');
      return;
    }
    const ok = connectLogicBlocks(pending.from, pending.fromPort, toId);
    if (ok) setPending(null);
  };

  const removeSelectedWire = () => {
    if (!selectedWireId) return;
    removeLogicWire(selectedWireId);
    setSelectedWireId(null);
  };

  const createDemoChain = () => {
    const eventId = addLogicBlock('event', { sourceId: selectedPlainNode?.id ?? `screen:${activeScreen.id}`, event: selectedPlainNode ? 'onClick' : 'onOpen' });
    if (!eventId) return;
    const actionId = addLogicBlock('action', { action: createAction('alert'), x: 360, y: 90 });
    if (!actionId) return;
    connectLogicBlocks(eventId, 'flow', actionId);
    setUI({ logicBlockId: actionId });
  };

  const onCanvasKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
    if (event.key === 'Escape') {
      setPending(null);
      setSelectedWireId(null);
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedWireId) {
      event.preventDefault();
      removeSelectedWire();
    }
  };

  const canvasWidth = Math.max(1400, ...graph.nodes.map((node) => node.x + NODE_W + 200));
  const canvasHeight = Math.max(760, ...graph.nodes.map((node) => node.y + NODE_H[node.kind] + 160));
  const selectedWire = graph.wires.find((wire) => wire.id === selectedWireId) ?? null;
  const selectedWirePath = selectedWire ? wirePath(graph, selectedWire, positions) : null;

  const actionContext = {
    firstNodeId: project.screens[0]?.nodes[0]?.id ?? '',
    secondNodeId: project.screens[0]?.nodes[1]?.id ?? project.screens[0]?.nodes[0]?.id ?? '',
    firstScreenId: project.screens[0]?.id ?? '',
    variableName: project.variables[0]?.name ?? 'counter',
  };

  return (
    <div className="blk-logic">
      <aside className="blk-palette">
        <div className="blk-palette-head">
          <h3><Unplug size={15} /> Блоки</h3>
          <small>{graph.nodes.length} блоков · {graph.wires.length} связей</small>
        </div>
        <div className="blk-palette-section">
          <span className="blk-palette-label">Добавить блок</span>
          <button type="button" className="blk-palette-btn blk-palette-event" onClick={() => addBlock('event')}>
            <Zap size={15} />
            <span><strong>Событие</strong><small>{selectedPlainNode ? `Клик по «${selectedPlainNode.name}»` : `Экран «${activeScreen.name}»`}</small></span>
          </button>
          <button type="button" className="blk-palette-btn blk-palette-condition" onClick={() => addBlock('condition')}>
            <GitBranch size={15} />
            <span><strong>Условие</strong><small>Две ветви: true и false</small></span>
          </button>
          <button type="button" className="blk-palette-btn blk-palette-action" onClick={() => addBlock('action')}>
            <MousePointerClick size={15} />
            <span><strong>Действие</strong><small>Текст, переход, переменная…</small></span>
          </button>
        </div>
        <div className="blk-palette-help">
          <strong>Как соединять</strong>
          <ol>
            <li>Нажмите на выход <em>●</em> справа у блока.</li>
            <li>Затем нажмите на вход <em>●</em> слева у другого блока.</li>
            <li>Условие имеет два выхода: «Истина» и «Ложь».</li>
            <li>Клик по связи выбирает её; <kbd>Delete</kbd> удаляет.</li>
          </ol>
        </div>
        <div className="blk-palette-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={createDemoChain}><Plus size={14} /> Цепочка «событие → действие»</button>
          <button
            type="button"
            className="btn btn-ghost btn-sm danger"
            disabled={!graph.nodes.length}
            onClick={() => {
              void confirmDialog('Удалить все блоки и связи блочной логики? Действие можно отменить кнопкой «Отменить».', { title: 'Очистка блоков', okLabel: 'Очистить', cancelLabel: 'Отмена' }).then((ok) => { if (ok) clearLogicGraph(); });
            }}
          >
            <Trash2 size={14} /> Очистить всё
          </button>
        </div>
      </aside>

      <div
        className={`blk-canvas-scroll ${pending ? 'is-connecting' : ''}`}
        tabIndex={0}
        onKeyDown={onCanvasKeyDown}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget || (event.target as HTMLElement).classList.contains('blk-canvas')) {
            setPending(null);
            setSelectedWireId(null);
            setUI({ logicBlockId: null });
          }
        }}
        aria-label="Холст блочной логики"
      >
        <div ref={canvasRef} className="blk-canvas" style={{ width: canvasWidth, height: canvasHeight }}>
          <svg className="blk-wires" width={canvasWidth} height={canvasHeight} aria-hidden="true">
            {graph.wires.map((wire) => {
              const path = wirePath(graph, wire, positions);
              if (!path) return null;
              const isSelected = wire.id === selectedWireId;
              const extra = isSelected ? 'is-selected' : '';
              const fromNode = graph.nodes.find((node) => node.id === wire.from);
              return (
                <g key={wire.id} className={`blk-wire ${extra} wire-${fromNode?.kind ?? 'action'}`}>
                  <path
                    className="blk-wire-hit"
                    d={path}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      setSelectedWireId(wire.id);
                      setPending(null);
                    }}
                  />
                  <path className="blk-wire-line" d={path} />
                </g>
              );
            })}
            {pending ? (() => {
              const fromNode = graph.nodes.find((node) => node.id === pending.from);
              if (!fromNode) return null;
              const p = positions.get(fromNode.id) ?? { x: fromNode.x, y: fromNode.y };
              return (
                <g className="blk-wire-preview">
                  <circle cx={p.x + NODE_W} cy={p.y + (PORT_Y[pending.fromPort] ?? PORT_Y.flow)} r={6} />
                  <text x={p.x + NODE_W - 10} y={p.y + (PORT_Y[pending.fromPort] ?? PORT_Y.flow) - 14} textAnchor="end">
                    выберите вход блока…
                  </text>
                </g>
              );
            })() : null}
          </svg>

          {graph.nodes.map((node) => {
            const pos = positions.get(node.id) ?? { x: node.x, y: node.y };
            const active = node.id === selectedBlockId;
            const isDragging = drag?.id === node.id;
            const inputWired = Boolean(incomingWire(graph, node.id));
            const outputs = portsOf(node);
            return (
              <div
                key={node.id}
                className={`blk-card blk-card-${node.kind} ${active ? 'is-selected' : ''} ${isDragging ? 'is-dragging' : ''}`}
                style={{ left: pos.x, top: pos.y, width: NODE_W, height: NODE_H[node.kind] }}
                onPointerDown={(event) => {
                  if (event.target === event.currentTarget) setUI({ logicBlockId: node.id });
                }}
                data-block-id={node.id}
                data-block-kind={node.kind}
              >
                {node.kind !== 'event' ? (
                  <button
                    type="button"
                    className={`blk-port blk-port-in ${pending ? 'is-target' : ''} ${inputWired ? 'is-wired' : ''}`}
                    style={{ top: INPUT_Y - 8 }}
                    title={pending ? 'Подключить сюда' : inputWired ? 'Уже подключено' : 'Вход блока'}
                    aria-label="Вход блока"
                    onClick={(event) => {
                      event.stopPropagation();
                      finishConnection(node.id);
                    }}
                  >
                    <span />
                  </button>
                ) : null}

                <div className="blk-card-head" onPointerDown={(event) => startDrag(event, node)}>
                  <span className="blk-card-kind">{BLOCK_KIND_LABELS[node.kind]}</span>
                  <span className="blk-card-title" title={blockNodeTitle(node, project)}>{blockNodeTitle(node, project)}</span>
                </div>
                <div className="blk-card-body">
                  <span className="blk-card-subtitle">{blockNodeSubtitle(node)}</span>
                  {node.kind === 'condition' ? (
                    <span className="blk-card-branch-hint">ветви ниже справа</span>
                  ) : null}
                </div>

                {outputs.map((port) => {
                  const wired = Boolean(outgoingWire(graph, node.id, port));
                  const isPending = pending?.from === node.id && pending.fromPort === port;
                  return (
                    <button
                      key={port}
                      type="button"
                      className={`blk-port blk-port-out ${wired ? 'is-wired' : ''} ${isPending ? 'is-active' : ''}`}
                      style={{ top: (PORT_Y[port] ?? PORT_Y.flow) - 8 }}
                      title={`${PORT_LABELS[port]}: нажмите, чтобы соединить`}
                      aria-label={`Выход ${PORT_LABELS[port]}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        startConnection(node.id, port);
                      }}
                    >
                      <span className="blk-port-label">{PORT_LABELS[port]}</span>
                      <span className="blk-port-dot" />
                    </button>
                  );
                })}
              </div>
            );
          })}

          {selectedWire && selectedWirePath ? (
            <button
              type="button"
              className="blk-wire-delete"
              style={{
                left: ((positions.get(selectedWire.from)?.x ?? 0) + NODE_W + (positions.get(selectedWire.to)?.x ?? 0)) / 2,
                top: ((positions.get(selectedWire.from)?.y ?? 0) + (positions.get(selectedWire.to)?.y ?? 0)) / 2 + 28,
              }}
              onClick={(event) => {
                event.stopPropagation();
                removeSelectedWire();
              }}
              title="Удалить связь (Delete)"
            >
              <Trash2 size={13} /> Удалить связь
            </button>
          ) : null}

          {graph.nodes.length === 0 ? (
            <div className="blk-empty">
              <Unplug size={30} />
              <strong>Блочная логика: соберите цепочку из блоков</strong>
              <span>Событие запускает действия. Условие делит цепочку на ветви «Истина» и «Ложь». Соединяйте блоки, нажимая на выходные и входные точки.</span>
              <div className="blk-empty-actions">
                <button type="button" className="btn btn-primary" onClick={() => addBlock('event')}><Zap size={14} /> Добавить событие</button>
                <button type="button" className="btn btn-ghost" onClick={createDemoChain}><Plus size={14} /> Пример: событие → сообщение</button>
              </div>
              <small>Выбранный компонент: {selectedPlainNode ? `«${selectedPlainNode.name}»` : 'нет'} · экран «{activeScreen.name}»</small>
            </div>
          ) : null}
        </div>
      </div>

      <aside className="blk-inspector">
        {selectedNodeRef ? (
          <>
            <div className="blk-inspector-head">
              <div>
                <h3>{BLOCK_KIND_LABELS[selectedNodeRef.kind]}</h3>
                <small>{blockNodeTitle(selectedNodeRef, project)}</small>
              </div>
              <button
                type="button"
                className="icon-btn is-danger"
                title="Удалить блок"
                aria-label="Удалить блок"
                onClick={() => removeLogicBlock(selectedNodeRef.id)}
              >
                <Trash2 size={15} />
              </button>
            </div>
            <div className="blk-inspector-body">
              {selectedNodeRef.kind === 'event' ? (
                <EventEditor
                  project={project}
                  node={selectedNodeRef}
                  onChange={(patch) => updateLogicBlock(selectedNodeRef.id, patch)}
                />
              ) : null}
              {selectedNodeRef.kind === 'condition' ? (
                <>
                  <ConditionEditor
                    project={project}
                    condition={selectedNodeRef.condition ?? null}
                    required
                    onChange={(next) => { if (next) updateLogicBlock(selectedNodeRef.id, { condition: next }); }}
                    hint="Истинная ветвь идёт по выходу «Истина», ложная — по выходу «Ложь»."
                  />
                  <div className="blk-inspector-ports">
                    <span><ArrowRight size={12} /> Выход «Истина»: подключён {outgoingWire(graph, selectedNodeRef.id, 'true') ? 'да' : 'нет'}</span>
                    <span><ArrowRight size={12} /> Выход «Ложь»: подключён {outgoingWire(graph, selectedNodeRef.id, 'false') ? 'да' : 'нет'}</span>
                  </div>
                </>
              ) : null}
              {selectedNodeRef.kind === 'action' && selectedNodeRef.action ? (
                <>
                  <ActionCard
                    project={project}
                    action={selectedNodeRef.action}
                    index={0}
                    total={1}
                    minimal
                    onChange={(next) => updateLogicBlock(selectedNodeRef.id, { action: next })}
                    onMove={() => undefined}
                    onDuplicate={() => undefined}
                    onRemove={() => undefined}
                  />
                  <p className="blk-inspector-hint">Действие выполняется по порядку цепочки. Поддерживаются {'{{переменные}}'} в текстовых полях.</p>
                </>
              ) : null}
              {selectedNodeRef.kind === 'action' && !selectedNodeRef.action ? (
                <div className="blk-inspector-form">
                  <label className="field">
                    <span>Тип действия</span>
                    <select
                      className="select-input"
                      value=""
                      onChange={(event) => {
                        const action = createAction(event.target.value as LogicAction['type'], actionContext);
                        updateLogicBlock(selectedNodeRef.id, { action });
                      }}
                    >
                      <option value="">— выберите действие —</option>
                      {ACTION_CATALOG.map((item) => <option key={item.type} value={item.type}>{item.label}</option>)}
                    </select>
                  </label>
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <div className="blk-inspector-empty">
            <strong>Блок не выбран</strong>
            <span>Нажмите на блок на холсте, чтобы изменить его параметры. Перетаскивайте блоки за заголовок.</span>
            {graph.nodes.length ? (
              <div className="blk-inspector-summary">
                <span className="badge badge-neutral">Событий: {graph.nodes.filter((node) => node.kind === 'event').length}</span>
                <span className="badge badge-neutral">Условий: {graph.nodes.filter((node) => node.kind === 'condition').length}</span>
                <span className="badge badge-neutral">Действий: {graph.nodes.filter((node) => node.kind === 'action').length}</span>
              </div>
            ) : null}
          </div>
        )}
        {selectedNodeRef && selectedNodeRef.kind === 'action' && selectedNodeRef.action ? (
          <div className="blk-inspector-foot">
            <span className="mono">{actionSummary(selectedNodeRef.action)}</span>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

// Re-exported for tests/documentation that need the card geometry constants.
export const BLOCK_CARD_GEOMETRY = { NODE_W, NODE_H, INPUT_Y, PORT_Y };
