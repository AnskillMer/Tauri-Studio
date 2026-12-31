import { describe, expect, it } from 'vitest';
import { ACTION_CATALOG, actionLabel, actionSummary, createAction, createCondition } from '../logicHelpers';
import { evaluateCondition } from '../../runtime/generatedRuntime';

describe('условия визуальной логики', () => {
  const vars = { counter: 3, name: 'Tauri', empty: '', flag: true, numeric: '10' };

  it('пустое условие всегда истинно', () => {
    expect(evaluateCondition(null, vars)).toBe(true);
    expect(evaluateCondition(undefined, vars)).toBe(true);
  });

  it('сравнивает числа как числа, а не как строки', () => {
    expect(evaluateCondition({ variable: 'counter', operator: '>', value: '2' }, vars)).toBe(true);
    expect(evaluateCondition({ variable: 'counter', operator: '>', value: '10' }, vars)).toBe(false);
    expect(evaluateCondition({ variable: 'numeric', operator: '==', value: '10' }, vars)).toBe(true);
    expect(evaluateCondition({ variable: 'counter', operator: '<=', value: '3' }, vars)).toBe(true);
    expect(evaluateCondition({ variable: 'counter', operator: '>=', value: '4' }, vars)).toBe(false);
  });

  it('поддерживает строки, contains и !=', () => {
    expect(evaluateCondition({ variable: 'name', operator: '==', value: 'Tauri' }, vars)).toBe(true);
    expect(evaluateCondition({ variable: 'name', operator: '!=', value: 'Tauri' }, vars)).toBe(false);
    expect(evaluateCondition({ variable: 'name', operator: 'contains', value: 'aur' }, vars)).toBe(true);
    expect(evaluateCondition({ variable: 'name', operator: 'contains', value: 'xyz' }, vars)).toBe(false);
    expect(evaluateCondition({ variable: 'empty', operator: '==', value: '' }, vars)).toBe(true);
  });

  it('неизвестный оператор и отсутствующая переменная не бросают исключение', () => {
    expect(evaluateCondition({ variable: 'counter', operator: '??', value: '1' }, vars)).toBe(false);
    expect(evaluateCondition({ variable: 'missing', operator: '==', value: '' }, vars)).toBe(true);
    expect(evaluateCondition({ variable: 'missing', operator: '>', value: '1' }, vars)).toBe(false);
  });
});

describe('действия визуальной логики', () => {
  it('каждый тип из каталога создаётся с валидными значениями по умолчанию', () => {
    for (const item of ACTION_CATALOG) {
      const action = createAction(item.type, { firstNodeId: 'node-a', secondNodeId: 'node-b', firstScreenId: 'screen-1', variableName: 'score' });
      expect(action.type).toBe(item.type);
      expect(action.id).toBeTruthy();
      expect(actionLabel(action)).toBe(item.label);
      expect(actionSummary(action).length).toBeGreaterThan(0);
    }
  });

  it('подставляет контекст в сводку и параметры действия', () => {
    const navigate = createAction('navigate', { firstScreenId: 'screen-2' });
    expect(navigate).toMatchObject({ type: 'navigate', screenId: 'screen-2' });
    expect(actionSummary(navigate)).toBe('Перейти на экран screen-2');

    const math = createAction('math', { variableName: 'score' });
    expect(math).toMatchObject({ type: 'math', name: 'score', operator: '+', value: '1' });
    expect(actionSummary(math)).toBe('score + 1');

    const toggle = createAction('toggleChecked', { firstNodeId: 'a', secondNodeId: 'b' });
    expect(toggle).toMatchObject({ type: 'toggleChecked', targetId: 'b' });

    expect(actionSummary(createAction('wait'))).toBe('Пауза 300 мс');
  });

  it('createCondition возвращает условие с оператором по умолчанию', () => {
    expect(createCondition('counter')).toEqual({ variable: 'counter', operator: '==', value: '' });
  });
});
