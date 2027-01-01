import { describe, expect, it } from 'vitest';
import { conditionOutputPort, evaluateCondition, graphStartBlocks, graphWireFrom } from '../../runtime/generatedRuntime';

const graph = {
  nodes: [
    { id: 'e1', kind: 'event', sourceId: 'btn-1', event: 'onClick' },
    { id: 'e2', kind: 'event', sourceId: 'screen:s1', event: 'onTimer', timerMs: 500 },
    { id: 'e3', kind: 'event', sourceId: 'btn-1', event: 'onHover' },
    { id: 'c1', kind: 'condition', condition: { variable: 'counter', operator: '>', value: '2' } },
    { id: 'a1', kind: 'action', action: { id: 'act-1', type: 'log', message: 'yes' } },
    { id: 'a2', kind: 'action', action: { id: 'act-2', type: 'log', message: 'no' } },
  ],
  wires: [
    { id: 'w1', from: 'e1', fromPort: 'flow', to: 'c1' },
    { id: 'w2', from: 'c1', fromPort: 'true', to: 'a1' },
    { id: 'w3', from: 'c1', fromPort: 'false', to: 'a2' },
  ],
};

describe('исполнитель блок-логики runtime', () => {
  it('находит стартовые event-блоки по источнику и событию', () => {
    expect(graphStartBlocks(graph, 'btn-1', 'onClick').map((node) => node.id)).toEqual(['e1']);
    expect(graphStartBlocks(graph, 'btn-1', 'onHover').map((node) => node.id)).toEqual(['e3']);
    expect(graphStartBlocks(graph, 'screen:s1', 'onTimer').map((node) => node.id)).toEqual(['e2']);
    expect(graphStartBlocks(graph, 'btn-1', 'onChange')).toEqual([]);
    expect(graphStartBlocks(undefined, 'btn-1', 'onClick')).toEqual([]);
  });

  it('выбирает исходящую связь по блоку и порту', () => {
    expect(graphWireFrom(graph, 'e1', 'flow')?.to).toBe('c1');
    expect(graphWireFrom(graph, 'c1', 'true')?.to).toBe('a1');
    expect(graphWireFrom(graph, 'c1', 'false')?.to).toBe('a2');
    expect(graphWireFrom(graph, 'a1', 'flow')).toBeNull();
    expect(graphWireFrom(null, 'e1', 'flow')).toBeNull();
  });

  it('условие направляет выполнение по ветке true или false', () => {
    expect(conditionOutputPort({ variable: 'counter', operator: '>', value: '2' }, { counter: 3 })).toBe('true');
    expect(conditionOutputPort({ variable: 'counter', operator: '>', value: '2' }, { counter: 1 })).toBe('false');
    expect(conditionOutputPort(null, { counter: 1 })).toBe('true');
    expect(evaluateCondition({ variable: 'flag', operator: '==', value: 'true' }, { flag: true })).toBe(true);
    expect(evaluateCondition({ variable: 'flag', operator: '==', value: 'false' }, { flag: true })).toBe(false);
  });

  it('цепочка event → condition → action разрешается по связям', () => {
    const run = (vars: Record<string, unknown>) => {
      const steps: string[] = [];
      const start = graphStartBlocks(graph, 'btn-1', 'onClick')[0];
      let currentId: string = start.id;
      let port = 'flow';
      for (let i = 0; i < 10; i += 1) {
        const wire = graphWireFrom(graph, currentId, port);
        if (!wire) break;
        const next = graph.nodes.find((node) => node.id === wire.to);
        if (!next) break;
        currentId = next.id;
        if (next.kind === 'condition') port = conditionOutputPort(next.condition, vars);
        else if (next.kind === 'action') {
          steps.push(next.id);
          port = 'flow';
        }
      }
      return steps;
    };
    expect(run({ counter: 5 })).toEqual(['a1']);
    expect(run({ counter: 1 })).toEqual(['a2']);
  });
});
