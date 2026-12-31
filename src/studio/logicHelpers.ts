import { uid, type ConditionOperator, type EventType, type LogicAction, type LogicCondition } from './model';

export const EVENT_LABELS: Record<EventType, string> = {
  onClick: 'Клик',
  onHover: 'Наведение',
  onChange: 'Изменение значения',
  onOpen: 'Экран открыт',
  onClose: 'Экран закрыт',
  onTimer: 'Таймер',
};

export const EVENT_DESCRIPTIONS: Record<EventType, string> = {
  onClick: 'Срабатывает при нажатии на компонент.',
  onHover: 'Срабатывает при каждом наведении курсора на компонент.',
  onChange: 'Срабатывает после изменения значения Input, TextArea, Checkbox, Switch, Slider, Dropdown, Tabs, List и других полей.',
  onOpen: 'Срабатывает при открытии экрана, включая старт приложения.',
  onClose: 'Срабатывает перед переходом с экрана на другой экран.',
  onTimer: 'Срабатывает через указанный интервал, пока экран активен.',
};

export const SCREEN_EVENTS: EventType[] = ['onOpen', 'onClose', 'onTimer'];
export const NODE_EVENTS: EventType[] = ['onClick', 'onHover', 'onChange'];

export const OPERATOR_LABELS: Record<ConditionOperator, string> = {
  '==': 'равно',
  '!=': 'не равно',
  '>': 'больше',
  '<': 'меньше',
  '>=': 'больше или равно',
  '<=': 'меньше или равно',
  contains: 'содержит',
};

export interface ActionCatalogItem {
  type: LogicAction['type'];
  label: string;
  description: string;
  category: 'Интерфейс' | 'Навигация' | 'Данные' | 'Поток' | 'Система';
  keywords: string[];
}

export const ACTION_CATALOG: ActionCatalogItem[] = [
  { type: 'setText', label: 'Изменить текст', description: 'Записывает текст в выбранный компонент. Поддерживает {{переменные}}.', category: 'Интерфейс', keywords: ['текст', 'text', 'надпись', 'label'] },
  { type: 'setVisible', label: 'Показать / скрыть', description: 'Показывает, скрывает или переключает видимость компонента.', category: 'Интерфейс', keywords: ['видимость', 'скрыть', 'показать', 'toggle'] },
  { type: 'setProperty', label: 'Изменить свойство', description: 'Меняет позицию, размер, прозрачность, поворот или цвет заливки.', category: 'Интерфейс', keywords: ['свойство', 'opacity', 'rotation', 'width', 'height', 'fill', 'цвет'] },
  { type: 'toggleChecked', label: 'Переключить флажок', description: 'Инвертирует значение Checkbox, Switch или RadioButton.', category: 'Интерфейс', keywords: ['checkbox', 'switch', 'флажок', 'тумблер'] },
  { type: 'navigate', label: 'Перейти на экран', description: 'Открывает другой экран проекта и сохраняет историю переходов.', category: 'Навигация', keywords: ['экран', 'переход', 'navigate', 'страница'] },
  { type: 'goBack', label: 'Назад', description: 'Возвращает на предыдущий экран из истории переходов.', category: 'Навигация', keywords: ['назад', 'back', 'история'] },
  { type: 'setVariable', label: 'Задать переменную', description: 'Присваивает переменной строку, число или логическое значение.', category: 'Данные', keywords: ['переменная', 'variable', 'значение'] },
  { type: 'math', label: 'Математическая операция', description: 'Прибавляет, вычитает, умножает, делит или берёт остаток от переменной.', category: 'Данные', keywords: ['математика', 'счётчик', 'плюс', 'минус', 'умножить', 'counter'] },
  { type: 'wait', label: 'Пауза', description: 'Приостанавливает выполнение правила на указанное число миллисекунд.', category: 'Поток', keywords: ['ожидание', 'задержка', 'таймер', 'wait', 'sleep'] },
  { type: 'log', label: 'Записать в журнал', description: 'Выводит сообщение в консоль предпросмотра и приложения.', category: 'Система', keywords: ['лог', 'журнал', 'консоль', 'log'] },
  { type: 'alert', label: 'Показать сообщение', description: 'Открывает системное окно сообщения.', category: 'Система', keywords: ['сообщение', 'alert', 'диалог', 'окно'] },
];

export function actionLabel(action: LogicAction): string {
  return ACTION_CATALOG.find((item) => item.type === action.type)?.label ?? action.type;
}

export function actionSummary(action: LogicAction): string {
  switch (action.type) {
    case 'alert':
      return `Сообщение: «${action.message || '…'}»`;
    case 'setText':
      return `Текст → ${action.targetId || '?'} = «${action.value}»`;
    case 'setVisible':
      return `${action.mode === 'show' ? 'Показать' : action.mode === 'hide' ? 'Скрыть' : 'Переключить'} ${action.targetId || '?'}`;
    case 'setProperty':
      return `${action.property} → ${action.value || '…'}`;
    case 'navigate':
      return `Перейти на экран ${action.screenId || '…'}`;
    case 'goBack':
      return 'Вернуться на предыдущий экран';
    case 'setVariable':
      return `${action.name || 'variable'} = ${action.value || '…'}`;
    case 'math':
      return `${action.name || 'variable'} ${action.operator} ${action.value || '0'}`;
    case 'toggleChecked':
      return `Переключить ${action.targetId || '?'}`;
    case 'wait':
      return `Пауза ${action.ms} мс`;
    case 'log':
      return `Журнал: «${action.message}»`;
  }
}

/** Creates an action with valid defaults for its type. */
export function createAction(type: LogicAction['type'], context: { firstNodeId?: string; secondNodeId?: string; firstScreenId?: string; variableName?: string } = {}): LogicAction {
  const id = uid('act');
  const targetId = context.firstNodeId ?? '';
  switch (type) {
    case 'alert':
      return { id, type, message: 'Событие выполнено' };
    case 'setText':
      return { id, type, targetId, value: 'Новый текст' };
    case 'setVisible':
      return { id, type, targetId, mode: 'toggle' };
    case 'setProperty':
      return { id, type, targetId, property: 'opacity', value: '100' };
    case 'navigate':
      return { id, type, screenId: context.firstScreenId ?? '' };
    case 'goBack':
      return { id, type };
    case 'setVariable':
      return { id, type, name: context.variableName ?? 'counter', value: '0' };
    case 'math':
      return { id, type, name: context.variableName ?? 'counter', operator: '+', value: '1' };
    case 'toggleChecked':
      return { id, type, targetId: context.secondNodeId ?? targetId };
    case 'wait':
      return { id, type, ms: 300 };
    case 'log':
      return { id, type, message: 'Сообщение из приложения' };
  }
}

export function createCondition(variable = ''): LogicCondition {
  return { variable, operator: '==', value: '' };
}

export const EVENT_ICONS: Record<EventType, string> = {
  onClick: 'MousePointerClick',
  onHover: 'MousePointer',
  onChange: 'RefreshCw',
  onOpen: 'LogIn',
  onClose: 'LogOut',
  onTimer: 'Timer',
};
