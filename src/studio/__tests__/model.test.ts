import { describe, expect, it } from 'vitest';
import {
  APP_VERSION,
  PROJECT_FORMAT,
  ProjectValidationError,
  createEmptyProject,
  createStarterProject,
  deviceSize,
  findNode,
  normalizeProject,
  validateProject,
  type Project,
} from '../model';

describe('модель проекта', () => {
  it('создаёт пустой проект с корректными значениями по умолчанию', () => {
    const project = createEmptyProject('Тест', 'mobile');
    expect(project.format).toBe(PROJECT_FORMAT);
    expect(project.version).toBe(APP_VERSION);
    expect(project.target).toBe('mobile');
    expect(project.screens).toHaveLength(1);
    expect(project.settings.identifier).toMatch(/^[a-z0-9.]+$/);
    expect(() => validateProject(project)).not.toThrow();
  });

  it('стартовый проект содержит два экрана, три правила и переменную counter', () => {
    const project = createStarterProject();
    expect(project.screens).toHaveLength(2);
    expect(project.logic).toHaveLength(3);
    expect(project.variables.find((item) => item.name === 'counter')).toMatchObject({ type: 'number', initial: 0 });

    // Каждое правило ссылается на существующий экран или узел.
    for (const rule of project.logic) {
      if (rule.sourceId.startsWith('screen:')) {
        const screenId = rule.sourceId.slice('screen:'.length);
        expect(project.screens.some((screen) => screen.id === screenId)).toBe(true);
      } else {
        expect(findNode(project, rule.sourceId)).not.toBeNull();
      }
      for (const block of rule.blocks) {
        for (const action of block.actions) {
          if (action.type === 'navigate') expect(action.screenId).toBe(project.screens[1].id);
          if (action.type === 'setText' || action.type === 'setVisible' || action.type === 'setProperty' || action.type === 'toggleChecked') {
            expect(action.targetId).toBeTruthy();
          }
        }
      }
    }
  });

  it('roundtrip через JSON сохраняет проект без изменений', () => {
    const original = createStarterProject('Круговой тест');
    const restored = normalizeProject(JSON.parse(JSON.stringify(original)));
    expect(restored).toEqual(original);
  });

  it('мобильный стартовый проект укладывает верхнеуровневые узлы в размер экрана', () => {
    const project = createStarterProject('Мобильный', 'mobile');
    const { width, height } = deviceSize(project, 'mobile');
    for (const screen of project.screens) {
      for (const node of screen.nodes.filter((item) => !item.parentId)) {
        expect(node.props.x).toBeGreaterThanOrEqual(0);
        expect(node.props.y).toBeGreaterThanOrEqual(0);
        expect(node.props.x + node.props.width).toBeLessThanOrEqual(width);
        expect(node.props.y + node.props.height).toBeLessThanOrEqual(height);
      }
    }
  });

  it('отклоняет чужой формат и неверную версию', () => {
    expect(() => normalizeProject(null)).toThrow(ProjectValidationError);
    expect(() => normalizeProject({ format: 'other', version: '0.1.0' })).toThrow(/формат/);
    const project = createEmptyProject();
    expect(() => normalizeProject({ ...project, version: '9.9.9' })).toThrow(/версия/);
  });

  it('мигрирует legacy-файл прототипа (nodes в корне) в актуальную модель', () => {
    const legacy = {
      format: 'tauri-studio',
      version: '0.1.0',
      name: 'Старый прототип',
      target: 'desktop',
      nodes: [
        {
          id: 'legacy-text',
          kind: 'Text',
          name: 'Заголовок',
          props: { x: 20, y: 30, width: 200, height: 40, text: 'Привет', fontSize: 20, fillType: 'gradient', gradientStops: [{ color: '#ff0000', position: 0 }, { color: '#00ff00', position: 100 }] },
        },
        {
          id: 'legacy-button',
          kind: 'Button',
          name: 'Кнопка',
          props: { x: 20, y: 90, width: 160, height: 44, text: 'Жми' },
          events: { onClick: { action: 'show-alert', message: 'Готово' } },
        },
        { id: 'legacy-unknown', kind: 'Mystery', props: {} },
      ],
    };
    const project: Project = normalizeProject(legacy);
    expect(project.name).toBe('Старый прототип');
    expect(project.screens).toHaveLength(1);
    const screen = project.screens[0];
    expect(screen.nodes.map((node) => node.kind)).toEqual(['Text', 'Button', 'Container']);
    const text = screen.nodes[0];
    expect(text.props.fill.type).toBe('linear');
    expect(text.props.fill.stops).toHaveLength(2);
    expect(text.props.typography.fontSize).toBe(20);
    // Событие show-alert стало правилом с действием alert.
    const rule = project.logic.find((item) => item.sourceId === 'legacy-button');
    expect(rule?.event).toBe('onClick');
    expect(rule?.blocks[0].actions[0]).toMatchObject({ type: 'alert', message: 'Готово' });
    // Результат миграции сам проходит строгую валидацию.
    expect(() => normalizeProject(JSON.parse(JSON.stringify(project)))).not.toThrow();
  });
});

describe('блочная логика (logicGraph) в модели проекта', () => {
  const starter = () => createStarterProject();

  it('стартовый проект содержит демонстрационную цепочку event → log → navigate', () => {
    const project = starter();
    expect(project.logicGraph.nodes).toHaveLength(3);
    expect(project.logicGraph.wires).toHaveLength(2);
    expect(project.logicGraph.nodes.map((node) => node.kind)).toEqual(['event', 'action', 'action']);
    const event = project.logicGraph.nodes[0];
    expect(event.event).toBe('onClick');
    expect(findNode(project, event.sourceId ?? '')).not.toBeNull();
    expect(project.logicGraph.nodes[1].action).toMatchObject({ type: 'log' });
    expect(project.logicGraph.nodes[2].action).toMatchObject({ type: 'navigate', screenId: project.screens[1].id });
    expect(project.logicGraph.wires[0]).toMatchObject({ from: project.logicGraph.nodes[0].id, fromPort: 'flow', to: project.logicGraph.nodes[1].id });
    // Классическое правило и граф вместе увеличивают счётчик ровно один раз.
    const mathActions = [
      ...project.logic.flatMap((rule) => rule.blocks.flatMap((block) => block.actions)),
      ...project.logicGraph.nodes.flatMap((node) => (node.action ? [node.action] : [])),
    ].filter((action) => action.type === 'math' && action.name === 'counter');
    expect(mathActions).toHaveLength(1);
    expect(mathActions[0]).toMatchObject({ operator: '+', value: '1' });
    const classicMath = project.logic.flatMap((rule) => rule.blocks.flatMap((block) => block.actions)).filter((action) => action.type === 'math');
    expect(classicMath).toHaveLength(1);
  });

  it('сохраняет корректный граф с ветвлением условия при нормализации', () => {
    const project = starter();
    const screen = project.screens[0];
    const second = project.screens[1];
    const graph = {
      nodes: [
        { id: 'e1', kind: 'event', x: 10, y: 20, sourceId: `screen:${screen.id}`, event: 'onOpen' },
        { id: 'c1', kind: 'condition', x: 200, y: 20, condition: { variable: 'counter', operator: '>', value: '1' } },
        { id: 'a1', kind: 'action', x: 400, y: 20, action: { id: 'act-1', type: 'log', message: 'да' } },
        { id: 'a2', kind: 'action', x: 400, y: 120, action: { id: 'act-2', type: 'navigate', screenId: second.id } },
      ],
      wires: [
        { id: 'w1', from: 'e1', fromPort: 'flow', to: 'c1' },
        { id: 'w2', from: 'c1', fromPort: 'true', to: 'a1' },
        { id: 'w3', from: 'c1', fromPort: 'false', to: 'a2' },
      ],
    };
    const restored = normalizeProject({ ...project, logicGraph: graph });
    expect(restored.logicGraph).toEqual(graph);
  });

  it('отклоняет связь в событие, дублирование входов, цикл и неверные порты', () => {
    const project = starter();
    const base = { ...project, logicGraph: { nodes: [], wires: [] } };
    const log = (id: string) => ({ id: `act-${id}`, type: 'log', message: id });

    expect(() => normalizeProject({
      ...base,
      logicGraph: {
        nodes: [
          { id: 'e1', kind: 'event', x: 0, y: 0, sourceId: `screen:${project.screens[0].id}`, event: 'onOpen' },
          { id: 'a1', kind: 'action', x: 0, y: 0, action: log('a1') },
        ],
        wires: [{ id: 'w1', from: 'a1', fromPort: 'flow', to: 'e1' }],
      },
    })).toThrow(/событию/);

    expect(() => normalizeProject({
      ...base,
      logicGraph: {
        nodes: [
          { id: 'e1', kind: 'event', x: 0, y: 0, sourceId: `screen:${project.screens[0].id}`, event: 'onOpen' },
          { id: 'e2', kind: 'event', x: 0, y: 0, sourceId: `screen:${project.screens[0].id}`, event: 'onClose' },
          { id: 'a1', kind: 'action', x: 0, y: 0, action: log('a1') },
        ],
        wires: [
          { id: 'w1', from: 'e1', fromPort: 'flow', to: 'a1' },
          { id: 'w2', from: 'e2', fromPort: 'flow', to: 'a1' },
        ],
      },
    })).toThrow(/входящая/);

    expect(() => normalizeProject({
      ...base,
      logicGraph: {
        nodes: [
          { id: 'a1', kind: 'action', x: 0, y: 0, action: log('a1') },
          { id: 'a2', kind: 'action', x: 0, y: 0, action: log('a2') },
        ],
        wires: [
          { id: 'w1', from: 'a1', fromPort: 'flow', to: 'a2' },
          { id: 'w2', from: 'a2', fromPort: 'flow', to: 'a1' },
        ],
      },
    })).toThrow(/цикл/);

    expect(() => normalizeProject({
      ...base,
      logicGraph: {
        nodes: [
          { id: 'c1', kind: 'condition', x: 0, y: 0, condition: { variable: 'counter', operator: '==', value: '1' } },
          { id: 'a1', kind: 'action', x: 0, y: 0, action: log('a1') },
        ],
        wires: [{ id: 'w1', from: 'c1', fromPort: 'flow', to: 'a1' }],
      },
    })).toThrow(/true и false/);
  });

  it('отклоняет условие без выражения, неверное событие экрана и отсутствующий экран перехода', () => {
    const project = starter();
    const base = { ...project, logicGraph: { nodes: [], wires: [] } };
    expect(() => normalizeProject({
      ...base,
      logicGraph: { nodes: [{ id: 'c1', kind: 'condition', x: 0, y: 0 }], wires: [] },
    })).toThrow(/условие/);
    expect(() => normalizeProject({
      ...base,
      logicGraph: {
        nodes: [{ id: 'e1', kind: 'event', x: 0, y: 0, sourceId: `screen:${project.screens[0].id}`, event: 'onClick' }],
        wires: [],
      },
    })).toThrow(/onOpen/);
    expect(() => normalizeProject({
      ...base,
      logicGraph: {
        nodes: [{ id: 'a1', kind: 'action', x: 0, y: 0, action: { id: 'act-1', type: 'navigate', screenId: 'missing-screen' } }],
        wires: [],
      },
    })).toThrow(/целевой экран/);
    // Старый файл без поля logicGraph получает пустой граф.
    const legacyProject = { ...project } as Partial<Project>;
    delete legacyProject.logicGraph;
    expect(normalizeProject(legacyProject).logicGraph).toEqual({ nodes: [], wires: [] });
  });
});
