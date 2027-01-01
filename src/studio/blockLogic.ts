/**
 * Pure helpers for the visual block-logic graph. No React or store imports:
 * store actions, the canvas editor, runtime tests and diagnostics share them.
 */
import {
  uid,
  type EventType,
  type LogicAction,
  type LogicBlockNode,
  type LogicBlockPort,
  type LogicCondition,
  type LogicGraph,
  type LogicWire,
  type Project,
} from './model';
import { EVENT_LABELS, actionLabel, actionSummary, createCondition } from './logicHelpers';

export const MAX_BLOCK_STEPS = 200;

export const PORT_LABELS: Record<LogicBlockPort, string> = {
  flow: 'Далее',
  true: 'Истина',
  false: 'Ложь',
};

export const BLOCK_KIND_LABELS = {
  event: 'Событие',
  condition: 'Условие',
  action: 'Действие',
} as const;

export function blockNodeTitle(node: LogicBlockNode, project?: Project): string {
  if (node.kind === 'event') {
    const event = node.event ? EVENT_LABELS[node.event] : 'Событие';
    if (node.sourceId?.startsWith('screen:')) {
      const screenId = node.sourceId.slice('screen:'.length);
      const screen = project?.screens.find((item) => item.id === screenId);
      return `${event} · ${screen ? `Экран «${screen.name}»` : 'Экран'}`;
    }
    const found = project?.screens.flatMap((screen) => screen.nodes).find((item) => item.id === node.sourceId);
    return `${event} · ${found ? found.name : 'Компонент'}`;
  }
  if (node.kind === 'condition') {
    const condition = node.condition;
    if (!condition) return 'Условие не задано';
    return `Если ${condition.variable || '?'} ${condition.operator} ${condition.value || '…'}`;
  }
  return node.action ? actionSummary(node.action) : 'Действие не задано';
}

export function blockNodeSubtitle(node: LogicBlockNode): string {
  if (node.kind === 'event') return node.event === 'onTimer' ? `каждые ${node.timerMs ?? 1000} мс` : 'Запускает цепочку';
  if (node.kind === 'condition') return 'Две ветви: true и false';
  return node.action ? actionLabel(node.action) : 'Действие';
}

export function createEventBlock(options: {
  x?: number;
  y?: number;
  sourceId: string;
  event: EventType;
  timerMs?: number;
}): LogicBlockNode {
  return {
    id: uid('blk'),
    kind: 'event',
    x: options.x ?? 40,
    y: options.y ?? 80,
    sourceId: options.sourceId,
    event: options.event,
    ...(options.event === 'onTimer' ? { timerMs: options.timerMs ?? 1000 } : {}),
  };
}

export function createConditionBlock(options: { x?: number; y?: number; variable?: string; condition?: LogicCondition }): LogicBlockNode {
  return {
    id: uid('blk'),
    kind: 'condition',
    x: options.x ?? 360,
    y: options.y ?? 80,
    condition: options.condition ?? createCondition(options.variable ?? ''),
  };
}

export function createActionBlock(options: { x?: number; y?: number; action: LogicAction }): LogicBlockNode {
  return {
    id: uid('blk'),
    kind: 'action',
    x: options.x ?? 360,
    y: options.y ?? 80,
    action: options.action,
  };
}

/** Places a new block without overlapping existing ones. */
export function nextBlockPosition(graph: LogicGraph, kind: LogicBlockNode['kind']): { x: number; y: number } {
  const count = graph.nodes.length;
  const column = kind === 'event' ? 0 : graph.nodes.some((node) => node.kind === 'event') ? 1 : 0;
  const x = 40 + column * 320 + (count % 2) * 40;
  const y = 70 + (count % 6) * 130;
  return { x, y };
}

function nodeMap(graph: LogicGraph): Map<string, LogicBlockNode> {
  return new Map(graph.nodes.map((node) => [node.id, node]));
}

/** Finds a wire leaving a given output port. */
export function outgoingWire(graph: LogicGraph, from: string, fromPort: LogicBlockPort): LogicWire | undefined {
  return graph.wires.find((wire) => wire.from === from && wire.fromPort === fromPort);
}

/** Finds a wire entering a block. */
export function incomingWire(graph: LogicGraph, to: string): LogicWire | undefined {
  return graph.wires.find((wire) => wire.to === to);
}

/** Returns true if following wires from `startId` reaches `targetId`. */
export function graphReaches(graph: LogicGraph, startId: string, targetId: string): boolean {
  const seen = new Set<string>();
  const queue = [startId];
  while (queue.length) {
    const current = queue.shift()!;
    if (current === targetId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const wire of graph.wires) {
      if (wire.from === current) queue.push(wire.to);
    }
  }
  return false;
}

export interface ConnectionCheck {
  ok: boolean;
  reason?: string;
}

/**
 * Validates a potential connection before the editor or store applies it.
 * The graph is a forest of chains: one incoming wire per block, one wire per
 * output port, no wires into event blocks, no self-links and no cycles.
 */
export function checkConnection(graph: LogicGraph, fromId: string, fromPort: LogicBlockPort, toId: string): ConnectionCheck {
  const byId = nodeMap(graph);
  const source = byId.get(fromId);
  const target = byId.get(toId);
  if (!source) return { ok: false, reason: 'Исходный блок не найден.' };
  if (!target) return { ok: false, reason: 'Целевой блок не найден.' };
  if (fromId === toId) return { ok: false, reason: 'Блок нельзя соединить с самим собой.' };
  if (target.kind === 'event') return { ok: false, reason: 'К блоку-событию нельзя подключиться: это начало цепочки.' };
  if (source.kind === 'condition') {
    if (fromPort !== 'true' && fromPort !== 'false') return { ok: false, reason: 'У блока-условия есть только выходы «Истина» и «Ложь».' };
  } else if (fromPort !== 'flow') {
    return { ok: false, reason: 'У этого блока только один выход «Далее».' };
  }
  if (outgoingWire(graph, fromId, fromPort)) return { ok: false, reason: 'Этот выход уже соединён. Сначала удалите старую связь.' };
  if (incomingWire(graph, toId)) return { ok: false, reason: 'У целевого блока уже есть входящая связь.' };
  if (graphReaches(graph, toId, fromId)) return { ok: false, reason: 'Такая связь создаст цикл — цепочка блоков должна завершаться.' };
  return { ok: true };
}

export function connectBlocks(graph: LogicGraph, fromId: string, fromPort: LogicBlockPort, toId: string): { graph: LogicGraph; error?: string } {
  const check = checkConnection(graph, fromId, fromPort, toId);
  if (!check.ok) return { graph, error: check.reason };
  const wire: LogicWire = { id: uid('wire'), from: fromId, fromPort, to: toId };
  return { graph: { nodes: graph.nodes, wires: [...graph.wires, wire] } };
}

/** Removes a block together with its incoming and outgoing wires. */
export function removeBlock(graph: LogicGraph, nodeId: string): LogicGraph {
  return {
    nodes: graph.nodes.filter((node) => node.id !== nodeId),
    wires: graph.wires.filter((wire) => wire.from !== nodeId && wire.to !== nodeId),
  };
}

/** Removes wires attached to a removed output port or target. */
export function removeWire(graph: LogicGraph, wireId: string): LogicGraph {
  return { nodes: graph.nodes, wires: graph.wires.filter((wire) => wire.id !== wireId) };
}

/** Builds a simple linear starter chain: event -> action -> action. */
export function createStarterChain(sourceId: string, event: EventType, actions: LogicAction[], project?: Project): LogicGraph {
  const eventNode = createEventBlock({ sourceId, event });
  const nodes: LogicBlockNode[] = [eventNode];
  const wires: LogicWire[] = [];
  let previous = eventNode;
  let x = 360;
  for (const action of actions) {
    const node = createActionBlock({ x, y: 80, action });
    nodes.push(node);
    wires.push({ id: uid('wire'), from: previous.id, fromPort: 'flow', to: node.id });
    previous = node;
    x += 300;
  }
  void project;
  return { nodes, wires };
}

/** Validates a full graph and returns human-readable issues for diagnostics. */
export function validateGraphStructure(graph: LogicGraph): string[] {
  const issues: string[] = [];
  for (const wire of graph.wires) {
    const check = checkConnection({ nodes: graph.nodes, wires: graph.wires.filter((item) => item.id !== wire.id) }, wire.from, wire.fromPort, wire.to);
    if (!check.ok) issues.push(check.reason ?? 'Некорректная связь.');
  }
  return issues;
}
