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
