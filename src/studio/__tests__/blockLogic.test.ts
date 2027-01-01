import { describe, expect, it } from 'vitest';
import {
  MAX_BLOCK_STEPS,
  blockNodeSubtitle,
  blockNodeTitle,
  checkConnection,
  connectBlocks,
  createActionBlock,
  createConditionBlock,
  createEventBlock,
  createStarterChain,
  graphReaches,
  incomingWire,
  nextBlockPosition,
  outgoingWire,
  removeBlock,
  removeWire,
  validateGraphStructure,
} from '../blockLogic';
import type { LogicBlockNode, LogicGraph } from '../model';
import { createAction, createCondition } from '../logicHelpers';

function eventNode(id: string, sourceId = 'node-1'): LogicBlockNode {
  return { id, kind: 'event', x: 0, y: 0, sourceId, event: 'onClick' };
}

function actionNode(id: string): LogicBlockNode {
  return { id, kind: 'action', x: 300, y: 0, action: createAction('alert') };
}

function conditionNode(id: string, variable = 'counter'): LogicBlockNode {
  return { id, kind: 'condition', x: 300, y: 0, condition: createCondition(variable) };
}

function wire(id: string, from: string, fromPort: 'flow' | 'true' | 'false', to: string) {
  return { id, from, fromPort, to };
}

describe('хелперы блок-логики', () => {
  it('создаёт блоки с ожидаемыми полями и позициями', () => {
    const event = createEventBlock({ sourceId: 'node-1', event: 'onTimer', timerMs: 250, x: 10, y: 20 });
    expect(event).toMatchObject({ kind: 'event', sourceId: 'node-1', event: 'onTimer', timerMs: 250, x: 10, y: 20 });
    expect(createEventBlock({ sourceId: 'node-1', event: 'onClick' }).timerMs).toBeUndefined();

    const condition = createConditionBlock({ variable: 'score', x: 50, y: 60 });
    expect(condition).toMatchObject({ kind: 'condition', x: 50, y: 60, condition: { variable: 'score', operator: '==', value: '' } });

    const action = createActionBlock({ action: createAction('alert') });
    expect(action.kind).toBe('action');
    expect(action.action?.type).toBe('alert');
  });

  it('подбирает позицию нового блока без совпадения с уже занятыми', () => {
    const graph: LogicGraph = { nodes: [eventNode('e1')], wires: [] };
    const first = nextBlockPosition(graph, 'event');
    graph.nodes.push(actionNode('a1'));
    const second = nextBlockPosition(graph, 'action');
    expect(first).not.toEqual(second);
    expect(MAX_BLOCK_STEPS).toBe(200);
  });

  it('строит стартовую цепочку событие → действия → действия', () => {
    const chain = createStarterChain('node-1', 'onClick', [createAction('math'), createAction('navigate')]);
    expect(chain.nodes).toHaveLength(3);
    expect(chain.wires).toHaveLength(2);
    expect(chain.nodes[0].kind).toBe('event');
    expect(chain.nodes[1].kind).toBe('action');
    expect(chain.nodes[2].kind).toBe('action');
    expect(chain.wires[0].from).toBe(chain.nodes[0].id);
    expect(chain.wires[0].to).toBe(chain.nodes[1].id);
    expect(chain.wires[1].to).toBe(chain.nodes[2].id);
  });

  it('формирует заголовки и подзаголовки блоков', () => {
    const event = createEventBlock({ sourceId: 'screen:s1', event: 'onTimer', timerMs: 500 });
    expect(blockNodeTitle(event)).toContain('Таймер');
    expect(blockNodeTitle(event)).toContain('Экран');
    expect(blockNodeSubtitle(event)).toContain('500');

    const condition = conditionNode('c1');
    expect(blockNodeTitle(condition)).toContain('counter');
    expect(blockNodeSubtitle(condition)).toContain('true');

    const action = actionNode('a1');
    expect(blockNodeTitle(action)).toBeTruthy();
    expect(blockNodeSubtitle(action)).toBeTruthy();
  });
});

describe('соединение блоков', () => {
  it('разрешает корректную цепочку и находит связи по портам', () => {
    const graph: LogicGraph = {
      nodes: [eventNode('e1'), conditionNode('c1'), actionNode('a1'), actionNode('a2')],
      wires: [],
    };
    const first = connectBlocks(graph, 'e1', 'flow', 'c1');
    expect(first.error).toBeUndefined();
    expect(first.graph.wires).toHaveLength(1);
    expect(outgoingWire(first.graph, 'e1', 'flow')?.to).toBe('c1');
    expect(incomingWire(first.graph, 'c1')?.from).toBe('e1');

    const yes = connectBlocks(first.graph, 'c1', 'true', 'a1');
    expect(yes.error).toBeUndefined();
    const no = connectBlocks(yes.graph, 'c1', 'false', 'a2');
    expect(no.error).toBeUndefined();
    expect(no.graph.wires).toHaveLength(3);
    expect(graphReaches(no.graph, 'c1', 'a2')).toBe(true);
    expect(graphReaches(no.graph, 'a1', 'a2')).toBe(false);
  });

  it('отклоняет самосоединение, связь в событие и неверные порты', () => {
    const graph: LogicGraph = { nodes: [eventNode('e1'), actionNode('a1')], wires: [] };
    expect(checkConnection(graph, 'e1', 'flow', 'e1')).toMatchObject({ ok: false });
    expect(checkConnection(graph, 'a1', 'flow', 'e1').reason).toContain('событию');

    const condition = connectBlocks(graph, 'e1', 'flow', 'a1');
    expect(condition.error).toBeUndefined();
    const badPort = connectBlocks(graph, 'e1', 'true', 'a1');
    expect(badPort.error).toContain('Далее');

    const withCondition: LogicGraph = { nodes: [eventNode('e1'), conditionNode('c1'), actionNode('a1')], wires: [] };
    expect(connectBlocks(withCondition, 'c1', 'flow', 'a1').error).toContain('Истина');
  });

  it('не даёт дважды занять выход или вход', () => {
    const graph: LogicGraph = {
      nodes: [eventNode('e1'), actionNode('a1'), actionNode('a2')],
      wires: [wire('w1', 'e1', 'flow', 'a1')],
    };
    expect(checkConnection(graph, 'e1', 'flow', 'a2').reason).toContain('уже соединён');
    expect(checkConnection(graph, 'a1', 'flow', 'a2').ok).toBe(true);
    const branchGraph: LogicGraph = {
      nodes: [eventNode('e1'), conditionNode('c1'), actionNode('a1'), actionNode('a2')],
      wires: [wire('w1', 'e1', 'flow', 'c1'), wire('w2', 'c1', 'true', 'a1')],
    };
    expect(checkConnection(branchGraph, 'e1', 'flow', 'a2').ok).toBe(false);
    expect(checkConnection(branchGraph, 'a2', 'flow', 'a1').reason).toContain('входящая');
  });

  it('запрещает циклы связей', () => {
    const graph: LogicGraph = {
      nodes: [actionNode('a1'), actionNode('a2')],
      wires: [wire('w1', 'a1', 'flow', 'a2')],
    };
    const result = connectBlocks(graph, 'a2', 'flow', 'a1');
    expect(result.error).toContain('цикл');
    expect(result.graph.wires).toHaveLength(1);
  });

  it('удаляет блок вместе со связями и отдельную связь', () => {
    const graph: LogicGraph = {
      nodes: [eventNode('e1'), actionNode('a1'), actionNode('a2')],
      wires: [wire('w1', 'e1', 'flow', 'a1'), wire('w2', 'a1', 'flow', 'a2')],
    };
    const removed = removeBlock(graph, 'a1');
    expect(removed.nodes.map((node) => node.id)).toEqual(['e1', 'a2']);
    expect(removed.wires).toHaveLength(0);
    const unwired = removeWire(graph, 'w2');
    expect(unwired.wires.map((item) => item.id)).toEqual(['w1']);
    expect(unwired.nodes).toHaveLength(3);
  });

  it('находит структурные проблемы готового графа', () => {
    const invalid: LogicGraph = {
      nodes: [conditionNode('c1'), actionNode('a1')],
      wires: [wire('w1', 'c1', 'flow', 'a1')],
    };
    const issues = validateGraphStructure(invalid);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]).toContain('Истина');

    const ok: LogicGraph = {
      nodes: [eventNode('e1'), conditionNode('c1'), actionNode('a1')],
      wires: [wire('w1', 'e1', 'flow', 'c1'), wire('w2', 'c1', 'true', 'a1')],
    };
    expect(validateGraphStructure(ok)).toEqual([]);
  });
});
