/**
 * Component registry. Every visual component is described declaratively:
 * palette metadata, default look, inspector fields and code-generation kind.
 * Extensions use the exact same descriptor shape and are merged at runtime.
 */
import {
  baseSceneNode,
  clone,
  defaultFill,
  defaultProps,
  defaultTypography,
  nextNodeName,
  uid,
  type ExtensionComponent,
  type InstalledExtension,
  type NodeProps,
  type SceneNode,
} from './model';

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'color'
  | 'select'
  | 'toggle'
  | 'range'
  | 'resource'
  | 'lines'
  | 'numbers'
  | 'table';

export interface FieldDef {
  key: keyof NodeProps | string;
  label: string;
  type: FieldType;
  options?: { value: string | number; label: string }[];
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  hint?: string;
}

export type ComponentCategory = 'Базовые' | 'Формы' | 'Контейнеры' | 'Навигация' | 'Данные' | 'Медиа' | 'Системные' | 'Расширения' | string;

export interface ComponentDefinition {
  kind: string;
  label: string;
  category: ComponentCategory;
  icon: string;
  glyph: string;
  description: string;
  tags: string[];
  keywords: string[];
  defaultSize: [number, number];
  baseKind: string;
  container?: boolean;
  hiddenInPalette?: boolean;
  extensionId?: string;
  defaults: Partial<NodeProps>;
  fields: FieldDef[];
}

const none = (): NodeProps['fill'] => ({ type: 'none', color: '#00000000', stops: [], angle: 135 });
const solid = (color: string): NodeProps['fill'] => ({ ...defaultFill(color), stops: [] });
const gradient = (a: string, b: string, angle = 135): NodeProps['fill'] => ({
  type: 'linear',
  color: a,
  angle,
  stops: [
    { id: 'g1', color: a, position: 0 },
    { id: 'g2', color: b, position: 100 },
  ],
});
const radius = (n: number, linked = true): NodeProps['radius'] => ({ topLeft: n, topRight: n, bottomRight: n, bottomLeft: n, linked });
const pad = (v: number, h = v): NodeProps['padding'] => ({ top: v, right: h, bottom: v, left: h, linked: v === h });
const border = (width: number, color: string): NodeProps['border'] => ({ width, color, style: 'solid', useSides: false, top: 1, right: 1, bottom: 1, left: 1 });
const shadow = (color = '#00000066', y = 10, blur = 26): NodeProps['shadow'] => ({ enabled: true, x: 0, y, blur, spread: -4, color, inset: false });
const typo = (overrides: Parameters<typeof defaultTypography>[0] = {}) => defaultTypography(overrides);

const content = (key: string, label: string, type: FieldType, extra: Partial<FieldDef> = {}): FieldDef => ({ key, label, type, ...extra });
const itemLines = (label = 'Пункты списка', key = 'items'): FieldDef => ({ key, label, type: 'lines', hint: 'Каждый пункт — с новой строки' });
const optionLines = (): FieldDef => ({ key: 'options', label: 'Варианты выбора', type: 'lines', hint: 'Каждый вариант — с новой строки' });

export const BUILTIN_COMPONENTS: ComponentDefinition[] = [
  /* ----------------------------- Базовые ----------------------------- */
  {
    kind: 'Button', label: 'Кнопка', category: 'Базовые', icon: 'MousePointerClick', glyph: '▰',
    description: 'Кнопка действия с гибкой заливкой, скруглением и событиями.', tags: ['клик', 'действие', 'форма'],
    keywords: ['button', 'btn', 'кнопка'], defaultSize: [184, 46], baseKind: 'Button',
    defaults: {
      text: 'Нажмите меня', fill: gradient('#7c6cff', '#4f8cff'), radius: radius(13),
      padding: pad(10, 18), shadow: shadow('#7c6cff66', 10, 24), typography: typo({ fontWeight: 700, fontSize: 15, textAlign: 'center' }),
      border: border(0, '#ffffff22'),
    },
    fields: [content('text', 'Текст кнопки', 'text'), content('disabled', 'Недоступна', 'toggle')],
  },
  {
    kind: 'Label', label: 'Надпись', category: 'Базовые', icon: 'TextCursorInput', glyph: 'Aa',
    description: 'Небольшая подпись или пояснение без фона.', tags: ['текст', 'подпись'],
    keywords: ['label', 'caption', 'подпись', 'текст'], defaultSize: [200, 24], baseKind: 'Label',
    defaults: {
      text: 'Подпись', fill: none(), radius: radius(0), padding: pad(0),
      typography: typo({ fontSize: 13, fontWeight: 400, color: '#9aa2c5' }),
    },
    fields: [content('text', 'Текст', 'textarea')],
  },
  {
    kind: 'Text', label: 'Заголовок', category: 'Базовые', icon: 'Heading', glyph: 'H',
    description: 'Заголовок раздела или крупный текстовый блок.', tags: ['заголовок', 'текст', 'h1'],
    keywords: ['heading', 'title', 'заголовок', 'текст'], defaultSize: [420, 48], baseKind: 'Text',
    defaults: {
      text: 'Заголовок', fill: none(), radius: radius(0), padding: pad(0), level: 'h2',
      typography: typo({ fontSize: 30, fontWeight: 800, lineHeight: 1.15, letterSpacing: -0.4 }),
    },
    fields: [
      content('text', 'Текст', 'textarea'),
      content('level', 'Семантический уровень', 'select', { options: [{ value: 'h1', label: 'H1 — главный' }, { value: 'h2', label: 'H2 — раздел' }, { value: 'h3', label: 'H3 — подраздел' }] }),
    ],
  },
  {
    kind: 'Icon', label: 'Иконка', category: 'Базовые', icon: 'Sparkles', glyph: '✦',
    description: 'Векторная иконка из набора Lucide.', tags: ['иконка', 'символ'],
    keywords: ['icon', 'иконка', 'значок'], defaultSize: [40, 40], baseKind: 'Icon',
    defaults: { iconName: 'Sparkles', fill: solid('#282d46'), radius: radius(10), typography: typo({ color: '#b9b1ff', fontSize: 20 }) },
    fields: [content('iconName', 'Иконка', 'select', {
      options: ['Sparkles', 'Star', 'Heart', 'Home', 'Settings', 'Search', 'User', 'Bell', 'Check', 'X', 'Plus', 'ArrowRight', 'Play', 'Pause', 'Download', 'Upload', 'Folder', 'Mail', 'Lock', 'Calendar', 'Camera', 'Music', 'Globe', 'Zap', 'ShoppingCart', 'Trash2', 'Info', 'AlertTriangle'].map((name) => ({ value: name, label: name })),
    })],
  },
  {
    kind: 'Image', label: 'Изображение', category: 'Базовые', icon: 'Image', glyph: '▧',
    description: 'Растровое изображение из ресурсов или по ссылке.', tags: ['картинка', 'медиа', 'ресурс'],
    keywords: ['image', 'picture', 'изображение', 'картинка'], defaultSize: [240, 150], baseKind: 'Image',
    defaults: { fill: solid('#1a1e30'), radius: radius(14), border: border(1, '#ffffff14'), resourceId: '', src: '', alt: 'Изображение' },
    fields: [
      content('resourceId', 'Ресурс проекта', 'resource'),
      content('src', 'URL изображения', 'text', { placeholder: 'https://… (если ресурс не выбран)' }),
      content('alt', 'Альтернативный текст', 'text'),
    ],
  },
  {
    kind: 'Divider', label: 'Разделитель', category: 'Базовые', icon: 'Minus', glyph: '—',
    description: 'Горизонтальная линия для разделения блоков.', tags: ['линия', 'разделитель'],
    keywords: ['divider', 'line', 'hr', 'линия'], defaultSize: [420, 2], baseKind: 'Divider',
    defaults: { fill: solid('#343a55'), radius: radius(0), padding: pad(0) }, fields: [],
  },
  {
    kind: 'Badge', label: 'Бейдж', category: 'Базовые', icon: 'Badge', glyph: '●',
    description: 'Компактная цветная метка статуса.', tags: ['метка', 'статус', 'тег'],
    keywords: ['badge', 'chip', 'tag', 'метка'], defaultSize: [88, 26], baseKind: 'Label',
    defaults: { text: 'Новое', fill: solid('#2a2450'), border: border(1, '#7c6cff66'), radius: radius(13), padding: pad(3, 10), typography: typo({ fontSize: 11, fontWeight: 700, color: '#c7beff', textAlign: 'center' }) },
    fields: [content('text', 'Текст', 'text')],
  },
  {
    kind: 'Avatar', label: 'Аватар', category: 'Базовые', icon: 'CircleUserRound', glyph: '◉',
    description: 'Круглый аватар с инициалами или изображением.', tags: ['профиль', 'пользователь'],
    keywords: ['avatar', 'user', 'профиль'], defaultSize: [48, 48], baseKind: 'Avatar',
    defaults: { text: 'TS', fill: gradient('#7c6cff', '#22d3ee'), radius: radius(24), resourceId: '', typography: typo({ fontWeight: 800, fontSize: 16, textAlign: 'center' }) },
    fields: [content('text', 'Инициалы', 'text'), content('resourceId', 'Ресурс-изображение', 'resource')],
  },

  /* ----------------------------- Формы ----------------------------- */
  {
    kind: 'Input', label: 'Поле ввода', category: 'Формы', icon: 'TextCursorInput', glyph: '▤',
    description: 'Однострочное текстовое поле. Событие onChange доступно в логике.', tags: ['input', 'форма', 'ввод'],
    keywords: ['input', 'field', 'поле', 'ввод'], defaultSize: [260, 42], baseKind: 'Input',
    defaults: {
      placeholder: 'Введите значение', value: '', fill: solid('#111524'), border: border(1, '#343b58'), radius: radius(10), padding: pad(9, 13),
      typography: typo({ fontSize: 14, fontWeight: 400 }),
    },
    fields: [content('placeholder', 'Подсказка', 'text'), content('value', 'Начальное значение', 'text'), content('disabled', 'Заблокировано', 'toggle')],
  },
  {
    kind: 'TextArea', label: 'Многострочное поле', category: 'Формы', icon: 'AlignLeft', glyph: '≡',
    description: 'Область ввода нескольких строк текста.', tags: ['textarea', 'форма', 'ввод'],
    keywords: ['textarea', 'multiline', 'поле', 'текст'], defaultSize: [280, 112], baseKind: 'TextArea',
    defaults: {
      placeholder: 'Введите сообщение…', value: '', fill: solid('#111524'), border: border(1, '#343b58'), radius: radius(10), padding: pad(11, 13),
      typography: typo({ fontSize: 14, fontWeight: 400, verticalAlign: 'top' }),
    },
    fields: [content('placeholder', 'Подсказка', 'text'), content('value', 'Начальное значение', 'textarea'), content('disabled', 'Заблокировано', 'toggle')],
  },
  {
    kind: 'Checkbox', label: 'Флажок', category: 'Формы', icon: 'SquareCheck', glyph: '☑',
    description: 'Флажок с подписью. Значение меняется событием onChange.', tags: ['checkbox', 'форма', 'выбор'],
    keywords: ['checkbox', 'check', 'флажок'], defaultSize: [220, 30], baseKind: 'Checkbox',
    defaults: { text: 'Согласен с условиями', checked: true, fill: none(), radius: radius(6), padding: pad(0), typography: typo({ fontSize: 14, fontWeight: 500 }) },
    fields: [content('text', 'Подпись', 'text'), content('checked', 'Отмечено', 'toggle'), content('disabled', 'Заблокировано', 'toggle')],
  },
  {
    kind: 'RadioButton', label: 'Переключатель', category: 'Формы', icon: 'CircleDot', glyph: '◉',
    description: 'Радиокнопка для выбора одного варианта.', tags: ['radio', 'форма', 'выбор'],
    keywords: ['radio', 'переключатель'], defaultSize: [220, 30], baseKind: 'RadioButton',
    defaults: { text: 'Первый вариант', checked: true, fill: none(), radius: radius(6), padding: pad(0), typography: typo({ fontSize: 14, fontWeight: 500 }) },
    fields: [content('text', 'Подпись', 'text'), content('checked', 'Выбрано', 'toggle'), content('disabled', 'Заблокировано', 'toggle')],
  },
  {
    kind: 'Switch', label: 'Тумблер', category: 'Формы', icon: 'ToggleRight', glyph: '◐',
    description: 'Переключатель вкл/выкл с подписью.', tags: ['switch', 'toggle', 'форма'],
    keywords: ['switch', 'toggle', 'тумблер'], defaultSize: [220, 32], baseKind: 'Switch',
    defaults: { text: 'Уведомления', checked: true, fill: none(), radius: radius(8), padding: pad(0), typography: typo({ fontSize: 14, fontWeight: 500 }) },
    fields: [content('text', 'Подпись', 'text'), content('checked', 'Включено', 'toggle'), content('disabled', 'Заблокировано', 'toggle')],
  },
  {
    kind: 'Slider', label: 'Ползунок', category: 'Формы', icon: 'SlidersHorizontal', glyph: '━',
    description: 'Ползунок числового значения в диапазоне.', tags: ['slider', 'диапазон', 'форма'],
    keywords: ['slider', 'range', 'ползунок'], defaultSize: [280, 34], baseKind: 'Slider',
    defaults: { value: 60, min: 0, max: 100, step: 1, fill: none(), radius: radius(8), padding: pad(0), typography: typo({ fontSize: 13, color: '#c6cbea' }) },
    fields: [
      content('value', 'Значение', 'number'), content('min', 'Минимум', 'number'), content('max', 'Максимум', 'number'), content('step', 'Шаг', 'number'), content('disabled', 'Заблокировано', 'toggle'),
    ],
  },
  {
    kind: 'ProgressBar', label: 'Индикатор прогресса', category: 'Формы', icon: 'Gauge', glyph: '▰',
    description: 'Горизонтальный прогресс с числовым значением.', tags: ['progress', 'загрузка', 'индикатор'],
    keywords: ['progress', 'bar', 'прогресс'], defaultSize: [280, 14], baseKind: 'ProgressBar',
    defaults: { value: 64, min: 0, max: 100, fill: gradient('#7c6cff', '#22d3ee'), radius: radius(7), padding: pad(0), typography: typo({ fontSize: 12, fontWeight: 600 }) },
    fields: [content('value', 'Значение', 'range', { min: 0, max: 100, step: 1 }), content('fill.color', 'Цвет заполнения', 'color')],
  },
  {
    kind: 'Dropdown', label: 'Выпадающий список', category: 'Формы', icon: 'ChevronDownSquare', glyph: '▾',
    description: 'Список вариантов; выбранный индекс меняется через onChange.', tags: ['select', 'dropdown', 'форма'],
    keywords: ['select', 'dropdown', 'список'], defaultSize: [250, 42], baseKind: 'Dropdown',
    defaults: { value: 'Вариант 1', options: ['Вариант 1', 'Вариант 2', 'Вариант 3'], fill: solid('#111524'), border: border(1, '#343b58'), radius: radius(10), padding: pad(9, 13), typography: typo({ fontSize: 14, fontWeight: 500 }) },
    fields: [optionLines(), content('value', 'Выбранное значение', 'text'), content('disabled', 'Заблокировано', 'toggle')],
  },
  {
    kind: 'Rating', label: 'Рейтинг', category: 'Формы', icon: 'Star', glyph: '★',
    description: 'Звёздный рейтинг с выбором значения.', tags: ['звёзды', 'оценка', 'форма'],
    keywords: ['rating', 'stars', 'рейтинг'], defaultSize: [156, 32], baseKind: 'Rating',
    defaults: { value: 4, max: 5, fill: none(), radius: radius(6), padding: pad(0), typography: typo({ fontSize: 24, color: '#fbbf24' }) },
    fields: [content('value', 'Оценка', 'range', { min: 0, max: 10, step: 1 }), content('max', 'Максимум звёзд', 'number', { min: 1, max: 10 })],
  },
  {
    kind: 'Form', label: 'Форма', category: 'Формы', icon: 'ClipboardList', glyph: '▥',
    description: 'Сгруппированная форма: заголовок, поля и кнопка отправки.', tags: ['форма', 'form', 'поля'],
    keywords: ['form', 'форма'], defaultSize: [340, 300], baseKind: 'Form', container: true,
    defaults: { text: 'Обратная связь', items: ['Имя', 'Email', 'Сообщение'], fill: solid('#141829'), border: border(1, '#2b3350'), radius: radius(18), padding: pad(22), typography: typo({ fontSize: 15, fontWeight: 600 }) },
    fields: [content('text', 'Заголовок формы', 'text'), content('items', 'Поля формы', 'lines'), content('options', 'Текст кнопки', 'lines', { hint: 'Первая строка станет текстом кнопки' })],
  },

  /* ----------------------------- Контейнеры ----------------------------- */
  {
    kind: 'Container', label: 'Контейнер', category: 'Контейнеры', icon: 'Box', glyph: '□',
    description: 'Гибкий контейнер для группировки других компонентов.', tags: ['контейнер', 'группа', 'layout'],
    keywords: ['container', 'group', 'контейнер'], defaultSize: [420, 280], baseKind: 'Container', container: true,
    defaults: { fill: none(), radius: radius(16), padding: pad(16), border: border(1, '#7c6cff55') },
    fields: [],
  },
  {
    kind: 'Card', label: 'Карточка', category: 'Контейнеры', icon: 'SquareStack', glyph: '▱',
    description: 'Карточка с фоном, рамкой, тенью и содержимым.', tags: ['карточка', 'блок', 'контейнер'],
    keywords: ['card', 'карточка', 'блок'], defaultSize: [320, 180], baseKind: 'Card', container: true,
    defaults: {
      text: 'Заголовок карточки', items: ['Первое преимущество', 'Второе преимущество', 'Третье преимущество'],
      fill: gradient('#1b2037', '#121625', 145), border: border(1, '#ffffff16'), radius: radius(20), padding: pad(22), shadow: shadow('#00000066', 16, 40),
      typography: typo({ fontSize: 17, fontWeight: 700 }),
    },
    fields: [content('text', 'Заголовок', 'text'), itemLines('Строки содержимого')],
  },
  {
    kind: 'Panel', label: 'Панель', category: 'Контейнеры', icon: 'PanelTop', glyph: '▭',
    description: 'Прямоугольная панель-подложка для группы элементов.', tags: ['панель', 'фон', 'секция'],
    keywords: ['panel', 'surface', 'панель'], defaultSize: [460, 220], baseKind: 'Panel', container: true,
    defaults: { fill: solid('#151a2c'), border: border(1, '#28314f'), radius: radius(18), padding: pad(20) }, fields: [],
  },
  {
    kind: 'ScrollView', label: 'Прокрутка', category: 'Контейнеры', icon: 'GalleryVertical', glyph: '↕',
    description: 'Прокручиваемая область с фиксированным размером.', tags: ['scroll', 'область', 'контейнер'],
    keywords: ['scroll', 'scrollview', 'прокрутка'], defaultSize: [320, 220], baseKind: 'ScrollView', container: true,
    defaults: { fill: solid('#111524'), border: border(1, '#2b3350'), radius: radius(14), padding: pad(16) }, fields: [],
  },
  {
    kind: 'Group', label: 'Группа', category: 'Контейнеры', icon: 'Group', glyph: '⬚',
    description: 'Невидимая группа для совместного перемещения компонентов. Создаётся кнопкой «Группировать».', tags: ['группа', 'group', 'слой'],
    keywords: ['group', 'группа'], defaultSize: [240, 160], baseKind: 'Group', container: true, hiddenInPalette: true,
    defaults: { fill: none(), radius: radius(8), padding: pad(0), border: border(0, '#7c6cff55') }, fields: [],
  },

  /* ----------------------------- Навигация ----------------------------- */
  {
    kind: 'Tabs', label: 'Вкладки', category: 'Навигация', icon: 'PanelsTopLeft', glyph: '▱▱',
    description: 'Горизонтальные вкладки. Активная вкладка меняется по клику и через onChange.', tags: ['tabs', 'вкладки', 'навигация'],
    keywords: ['tabs', 'вкладки'], defaultSize: [360, 44], baseKind: 'Tabs',
    defaults: {
      items: ['Обзор', 'Детали', 'Настройки'], activeIndex: 0, fill: solid('#121627'), border: border(1, '#2b3350'), radius: radius(12), padding: pad(5),
      typography: typo({ fontSize: 13, fontWeight: 600 }), options: ['#7c6cff'],
    },
    fields: [itemLines('Названия вкладок'), content('activeIndex', 'Активная вкладка (с 0)', 'number', { min: 0, step: 1 })],
  },
  {
    kind: 'Menu', label: 'Меню', category: 'Навигация', icon: 'Menu', glyph: '☰',
    description: 'Вертикальное или горизонтальное меню разделов.', tags: ['menu', 'меню', 'навигация'],
    keywords: ['menu', 'меню'], defaultSize: [220, 168], baseKind: 'Menu',
    defaults: {
      items: ['Главная', 'Проекты', 'Настройки', 'Помощь'], activeIndex: 0, fill: solid('#121627'), border: border(1, '#2b3350'), radius: radius(14), padding: pad(8),
      typography: typo({ fontSize: 13, fontWeight: 500 }),
    },
    fields: [itemLines('Пункты меню'), content('activeIndex', 'Активный пункт (с 0)', 'number', { min: 0, step: 1 })],
  },
  {
    kind: 'NavigationBar', label: 'Панель навигации', category: 'Навигация', icon: 'PanelTop', glyph: '▔',
    description: 'Верхняя или нижняя панель навигации приложения.', tags: ['navbar', 'навигация', 'шапка'],
    keywords: ['navbar', 'navigation', 'навигация'], defaultSize: [760, 64], baseKind: 'NavigationBar',
    defaults: {
      text: 'Tauri Studio', items: ['Главная', 'Возможности', 'Тарифы', 'Контакты'], activeIndex: 0,
      fill: solid('#0d1020dd'), border: border(1, '#ffffff12'), radius: radius(16), padding: pad(10, 18),
      typography: typo({ fontSize: 14, fontWeight: 600, color: '#eef0ff' }),
    },
    fields: [content('text', 'Бренд', 'text'), itemLines('Пункты навигации'), content('activeIndex', 'Активный пункт (с 0)', 'number', { min: 0, step: 1 })],
  },
  {
    kind: 'Breadcrumbs', label: 'Хлебные крошки', category: 'Навигация', icon: 'ChevronsRight', glyph: '› ›',
    description: 'Путь по разделам приложения.', tags: ['breadcrumbs', 'путь', 'навигация'],
    keywords: ['breadcrumbs', 'крошки', 'путь'], defaultSize: [300, 26], baseKind: 'Breadcrumbs',
    defaults: { items: ['Главная', 'Каталог', 'Товар'], fill: none(), radius: radius(0), padding: pad(0), typography: typo({ fontSize: 13, fontWeight: 500, color: '#9aa2c5' }) },
    fields: [itemLines('Шаги пути')],
  },
  {
    kind: 'Stepper', label: 'Шаги', category: 'Навигация', icon: 'ListOrdered', glyph: '①②③',
    description: 'Индикатор последовательных шагов процесса.', tags: ['stepper', 'шаги', 'процесс'],
    keywords: ['stepper', 'steps', 'шаги'], defaultSize: [460, 62], baseKind: 'Stepper',
    defaults: { items: ['Аккаунт', 'Профиль', 'Готово'], activeIndex: 1, fill: none(), radius: radius(0), padding: pad(0), typography: typo({ fontSize: 13, fontWeight: 600 }) },
    fields: [itemLines('Шаги'), content('activeIndex', 'Текущий шаг (с 0)', 'number', { min: 0, step: 1 })],
  },
  {
    kind: 'Accordion', label: 'Аккордеон', category: 'Навигация', icon: 'ListCollapse', glyph: '≡▾',
    description: 'Раскрывающиеся секции с заголовками и текстом.', tags: ['accordion', 'спойлер', 'секции'],
    keywords: ['accordion', 'collapse', 'аккордеон'], defaultSize: [420, 180], baseKind: 'Accordion',
    defaults: {
      items: ['Что такое Tauri Studio?', 'Как работает предпросмотр?', 'Можно ли собрать APK?'],
      rows: [['Визуальная среда для создания приложений Tauri.'], ['Предпросмотр использует ту же модель компонентов, что и генератор.'], ['Да, при установленном Android SDK и NDK.']],
      activeIndex: 0, fill: solid('#121627'), border: border(1, '#2b3350'), radius: radius(14), padding: pad(8), typography: typo({ fontSize: 14, fontWeight: 600 }),
    },
    fields: [
      itemLines('Заголовки секций'),
      { key: 'rows', label: 'Тексты секций', type: 'table', hint: 'По одной секции в строке; | разделяет колонки' },
      content('activeIndex', 'Открытая секция (с 0)', 'number', { min: 0, step: 1 }),
    ],
  },
  {
    kind: 'Dialog', label: 'Диалог', category: 'Системные', icon: 'MessageSquare', glyph: '▢',
    description: 'Модальное окно с заголовком, текстом и кнопками. Видимостью управляет логика.', tags: ['dialog', 'модальное', 'окно'],
    keywords: ['dialog', 'modal', 'диалог', 'окно'], defaultSize: [420, 240], baseKind: 'Dialog', container: true,
    defaults: {
      text: 'Подтвердите действие', items: ['Вы уверены, что хотите продолжить?', 'Отмена', 'Продолжить'],
      fill: solid('#181d33'), border: border(1, '#3a4368'), radius: radius(22), padding: pad(24), shadow: shadow('#000000aa', 24, 70),
      typography: typo({ fontSize: 18, fontWeight: 700 }),
    },
    fields: [
      content('text', 'Заголовок', 'text'),
      { key: 'items', label: 'Текст и кнопки', type: 'lines', hint: '1-я строка — сообщение, 2-я — отмена, 3-я — подтверждение' },
    ],
  },

  /* ----------------------------- Данные ----------------------------- */
  {
    kind: 'List', label: 'Список', category: 'Данные', icon: 'List', glyph: '☷',
    description: 'Вертикальный список пунктов с активным элементом.', tags: ['list', 'список', 'данные'],
    keywords: ['list', 'список'], defaultSize: [280, 176], baseKind: 'List',
    defaults: {
      items: ['Первый элемент', 'Второй элемент', 'Третий элемент', 'Четвёртый элемент'], activeIndex: 0,
      fill: solid('#121627'), border: border(1, '#2b3350'), radius: radius(14), padding: pad(10), typography: typo({ fontSize: 14, fontWeight: 500 }),
    },
    fields: [itemLines('Пункты списка'), content('activeIndex', 'Активный пункт (с 0)', 'number', { min: 0, step: 1 })],
  },
  {
    kind: 'Table', label: 'Таблица', category: 'Данные', icon: 'Table2', glyph: '▦',
    description: 'Простая таблица с колонками и строками.', tags: ['table', 'таблица', 'данные'],
    keywords: ['table', 'таблица'], defaultSize: [460, 188], baseKind: 'Table',
    defaults: {
      columns: ['Название', 'Статус', 'Значение'], rows: [['Первый проект', 'Готов', '128'], ['Второй проект', 'В работе', '64'], ['Третий проект', 'Черновик', '32']],
      fill: solid('#121627'), border: border(1, '#2b3350'), radius: radius(14), padding: pad(0), typography: typo({ fontSize: 13, fontWeight: 500 }),
    },
    fields: [
      { key: 'columns', label: 'Колонки', type: 'lines', hint: 'Название каждой колонки с новой строки' },
      { key: 'rows', label: 'Строки таблицы', type: 'table', hint: 'Строка = запись, ячейки через |' },
    ],
  },
  {
    kind: 'DataGrid', label: 'Таблица данных', category: 'Данные', icon: 'Grid3X3', glyph: '▩',
    description: 'Плотная таблица данных с зеброй и подсветкой строк.', tags: ['datagrid', 'таблица', 'данные'],
    keywords: ['datagrid', 'grid', 'таблица'], defaultSize: [520, 216], baseKind: 'DataGrid',
    defaults: {
      columns: ['ID', 'Компонент', 'Тип', 'Готовность'], rows: [['01', 'Button', 'Действие', '100%'], ['02', 'Table', 'Данные', '92%'], ['03', 'Chart', 'Визуализация', '78%'], ['04', 'Dialog', 'Система', '85%']],
      fill: solid('#101423'), border: border(1, '#2b3350'), radius: radius(14), padding: pad(0), typography: typo({ fontSize: 12, fontWeight: 500 }),
    },
    fields: [
      { key: 'columns', label: 'Колонки', type: 'lines' },
      { key: 'rows', label: 'Строки данных', type: 'table', hint: 'Ячейки через |' },
    ],
  },
  {
    kind: 'Chart', label: 'График', category: 'Данные', icon: 'ChartColumn', glyph: '▁▃▆▂',
    description: 'Столбчатый или линейный график по числовым значениям.', tags: ['chart', 'график', 'аналитика'],
    keywords: ['chart', 'graph', 'график', 'столбцы'], defaultSize: [380, 220], baseKind: 'Chart',
    defaults: {
      text: 'Динамика', items: ['Янв', 'Фев', 'Мар', 'Апр', 'Май'], values: [32, 48, 41, 67, 58], value: 'bar',
      fill: solid('#121627'), border: border(1, '#2b3350'), radius: radius(16), padding: pad(18),
      typography: typo({ fontSize: 14, fontWeight: 700 }), options: ['#7c6cff', '#22d3ee'],
    },
    fields: [
      content('text', 'Заголовок', 'text'),
      { key: 'items', label: 'Подписи категорий', type: 'lines' },
      { key: 'values', label: 'Значения', type: 'numbers', hint: 'Числа через запятую, пробел или с новой строки' },
      content('value', 'Вид графика', 'select', { options: [{ value: 'bar', label: 'Столбцы' }, { value: 'line', label: 'Линия' }, { value: 'area', label: 'Площадь' }] }),
    ],
  },
  {
    kind: 'PieChart', label: 'Круговая диаграмма', category: 'Данные', icon: 'ChartPie', glyph: '◕',
    description: 'Круговая диаграмма долей по значениям.', tags: ['pie', 'диаграмма', 'доли'],
    keywords: ['pie', 'donut', 'диаграмма', 'круг'], defaultSize: [280, 240], baseKind: 'PieChart',
    defaults: {
      text: 'Распределение', items: ['Desktop', 'Mobile', 'Web'], values: [55, 30, 15],
      fill: solid('#121627'), border: border(1, '#2b3350'), radius: radius(16), padding: pad(18),
      typography: typo({ fontSize: 14, fontWeight: 700 }), options: ['#7c6cff', '#22d3ee', '#f59e0b', '#f472b6', '#34d399'],
    },
    fields: [
      content('text', 'Заголовок', 'text'),
      { key: 'items', label: 'Подписи долей', type: 'lines' },
      { key: 'values', label: 'Значения долей', type: 'numbers' },
    ],
  },
  {
    kind: 'Calendar', label: 'Календарь', category: 'Данные', icon: 'CalendarDays', glyph: '▦',
    description: 'Месячный календарь с выделенным днём.', tags: ['calendar', 'дата', 'календарь'],
    keywords: ['calendar', 'date', 'календарь'], defaultSize: [300, 270], baseKind: 'Calendar',
    defaults: {
      text: 'Декабрь 2026', value: 26, fill: solid('#121627'), border: border(1, '#2b3350'), radius: radius(16), padding: pad(16),
      typography: typo({ fontSize: 14, fontWeight: 700 }), options: ['#7c6cff'],
    },
    fields: [content('text', 'Заголовок месяца', 'text'), content('value', 'Выделенный день', 'number', { min: 1, max: 31 })],
  },

  /* ----------------------------- Медиа ----------------------------- */
  {
    kind: 'Video', label: 'Видео', category: 'Медиа', icon: 'Clapperboard', glyph: '▶',
    description: 'Видеоплеер: ресурс проекта или URL.', tags: ['video', 'видео', 'медиа'],
    keywords: ['video', 'player', 'видео'], defaultSize: [360, 210], baseKind: 'Video',
    defaults: { fill: solid('#0b0e19'), border: border(1, '#2b3350'), radius: radius(16), padding: pad(0), resourceId: '', src: '', controls: true, autoplay: false, loop: false },
    fields: [content('resourceId', 'Ресурс проекта', 'resource'), content('src', 'URL видео', 'text'), content('controls', 'Показывать управление', 'toggle'), content('autoplay', 'Автозапуск', 'toggle'), content('loop', 'Повтор', 'toggle')],
  },
  {
    kind: 'Audio', label: 'Аудио', category: 'Медиа', icon: 'AudioLines', glyph: '♫',
    description: 'Аудиоплеер с обложкой и элементами управления.', tags: ['audio', 'звук', 'медиа'],
    keywords: ['audio', 'music', 'аудио', 'звук'], defaultSize: [340, 78], baseKind: 'Audio',
    defaults: { text: 'Аудиозапись', fill: solid('#121627'), border: border(1, '#2b3350'), radius: radius(16), padding: pad(14, 16), resourceId: '', src: '', controls: true, autoplay: false, loop: false, typography: typo({ fontSize: 14, fontWeight: 600 }) },
    fields: [content('text', 'Название', 'text'), content('resourceId', 'Ресурс проекта', 'resource'), content('src', 'URL аудио', 'text'), content('controls', 'Показывать управление', 'toggle'), content('autoplay', 'Автозапуск', 'toggle'), content('loop', 'Повтор', 'toggle')],
  },
];

const BUILTIN_MAP = new Map(BUILTIN_COMPONENTS.map((definition) => [definition.kind, definition]));

function extensionToDefinition(component: ExtensionComponent, extension: InstalledExtension): ComponentDefinition {
  return {
    kind: component.kind,
    label: component.label,
    category: component.category || 'Расширения',
    icon: 'Puzzle',
    glyph: component.glyph || '◈',
    description: component.description || `Компонент расширения ${extension.name}`,
    tags: component.tags ?? [],
    keywords: [...(component.keywords ?? []), extension.name, 'расширение'],
    defaultSize: component.defaultSize,
    baseKind: component.baseKind,
    container: component.baseKind === 'Container' || component.baseKind === 'Card' || component.baseKind === 'Panel',
    extensionId: extension.id,
    defaults: component.defaults ?? {},
    fields: (component.fields ?? []).map((field) => ({
      key: field.key, label: field.label, type: field.type, options: field.options?.map((value) => ({ value, label: value })), min: field.min, max: field.max, step: field.step,
    })),
  };
}

/** All definitions available in a project: built-ins + installed extensions. */
export function getComponents(extensions: InstalledExtension[] = []): ComponentDefinition[] {
  const custom = extensions.flatMap((extension) => extension.components.map((component) => extensionToDefinition(component, extension)));
  const customKinds = new Set(custom.map((component) => component.kind));
  const builtins = BUILTIN_COMPONENTS.filter((component) => !customKinds.has(component.kind));
  return [...builtins, ...custom];
}

export function getComponentMap(extensions: InstalledExtension[] = []): Map<string, ComponentDefinition> {
  return new Map(getComponents(extensions).map((definition) => [definition.kind, definition]));
}

export function getComponentDef(kind: string, extensions: InstalledExtension[] = []): ComponentDefinition {
  return getComponentMap(extensions).get(kind) ?? BUILTIN_MAP.get('Container')!;
}

export function paletteCategories(definitions: ComponentDefinition[]): { category: string; items: ComponentDefinition[] }[] {
  const order = ['Базовые', 'Формы', 'Контейнеры', 'Навигация', 'Данные', 'Медиа', 'Системные', 'Расширения'];
  const groups = new Map<string, ComponentDefinition[]>();
  for (const definition of definitions) {
    if (definition.hiddenInPalette) continue;
    const list = groups.get(definition.category) ?? [];
    list.push(definition);
    groups.set(definition.category, list);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => {
      const ai = order.indexOf(a);
      const bi = order.indexOf(b);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || a.localeCompare(b, 'ru');
    })
    .map(([category, items]) => ({ category, items }));
}

/** Notify the store that a new node was inserted at a non-overlapping position. */
export function resolveInitialPosition(screenNodes: SceneNode[], width: number, height: number): { x: number; y: number } {
  const baseX = 56;
  const baseY = 56;
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const x = baseX + (attempt % 6) * 24;
    const y = baseY + (attempt % 6) * 24;
    const overlaps = screenNodes.some((node) => Math.abs(node.props.x - x) < 8 && Math.abs(node.props.y - y) < 8);
    if (!overlaps) return { x, y };
  }
  return { x: Math.min(baseX + width, 1200), y: Math.min(baseY + height, 720) };
}

/** Create a complete scene node for a built-in or extension component. */
export function createNodeForKind(kind: string, extensions: InstalledExtension[], screenNodes: SceneNode[], position?: { x: number; y: number }): SceneNode {
  const definition = getComponentDef(kind, extensions);
  const base = baseSceneNode(definition.baseKind, {
    width: definition.defaultSize[0],
    height: definition.defaultSize[1],
    ...clone(definition.defaults),
  });
  base.id = uid('node');
  base.kind = definition.kind;
  base.name = nextNodeName({ id: '', name: '', type: 'screen', description: '', background: { type: 'none', color: '#00000000', stops: [], angle: 0 }, nodes: screenNodes }, definition.kind, definition.label);
  const resolved = position ?? resolveInitialPosition(screenNodes, base.props.width, base.props.height);
  base.props.x = Math.max(0, Math.round(resolved.x));
  base.props.y = Math.max(0, Math.round(resolved.y));
  if (definition.extensionId) base.extra = { extensionId: definition.extensionId };
  return base;
}

export function createScreenNodeFromDef(definition: ComponentDefinition, id: string): SceneNode {
  const base = baseSceneNode(definition.baseKind, { width: definition.defaultSize[0], height: definition.defaultSize[1], ...clone(definition.defaults) }, definition.label, id);
  base.kind = definition.kind;
  return base;
}

/** Deep-merge helper used when extension defaults contain nested style objects. */
export function mergeProps(base: Partial<NodeProps>, patch: Partial<NodeProps>): Partial<NodeProps> {
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const existing = (base as Record<string, unknown>)[key];
    if (value && typeof value === 'object' && !Array.isArray(value) && existing && typeof existing === 'object' && !Array.isArray(existing)) {
      result[key] = mergeProps(existing as Partial<NodeProps>, value as Partial<NodeProps>);
    } else {
      result[key] = value;
    }
  }
  return result as Partial<NodeProps>;
}

export const DEFAULT_PROPS = defaultProps();
