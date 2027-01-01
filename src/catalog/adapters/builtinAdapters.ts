/**
 * Встроенные адаптеры компонентов.
 *
 * Адаптер — декларативное описание визуальных компонентов библиотеки:
 * свойства (ложатся в стандартные поля компонента Studio), события,
 * правила холста и способ генерации кода. Код библиотеки при просмотре
 * каталога не выполняется.
 */
import type { ComponentAdapter } from '../types';

export const BUILTIN_ADAPTERS: ComponentAdapter[] = [
  {
    id: 'lucide-react',
    name: 'Lucide React',
    version: '0.468.0',
    description: 'Векторные иконки Lucide (1544 иконки). Компонент использует встроенный Icon-рендерер Studio и пакет lucide-react из runtime.',
    author: 'Lucide',
    npmPackage: { name: 'lucide-react', version: '^0.468.0' },
    homepage: 'https://lucide.dev',
    documentation: 'https://lucide.dev/icons/',
    components: [
      {
        kind: 'LucideIcon',
        label: 'Lucide-иконка',
        category: 'Компоненты · Иконки',
        description: 'Иконка из набора Lucide по имени (Sparkles, Rocket, ArrowUpRight…). Рисуется SVG-рендерером Studio и работает на холсте, в предпросмотре и сборке.',
        tags: ['иконка', 'icon', 'lucide', 'svg', 'значок'],
        glyph: '✦',
        props: [
          { key: 'iconName', label: 'Имя иконки Lucide', type: 'text', defaultValue: 'Sparkles', description: 'Например Sparkles, Rocket, ArrowUpRight, Settings.' },
          { key: 'typography.color', label: 'Цвет иконки', type: 'color', defaultValue: '#eef1ff' },
        ],
        events: [
          { event: 'onClick', label: 'Нажатие' },
          { event: 'onHover', label: 'Наведение' },
        ],
        canvas: { render: 'base', baseKind: 'Icon', resizable: true, defaultSize: [56, 56], container: false },
        defaults: {
          iconName: 'Sparkles',
          fill: { type: 'none', color: 'transparent', stops: [], angle: 135 },
        },
      },
    ],
  },
  {
    id: 'recharts',
    name: 'Recharts',
    version: '2.15.0',
    description: 'Графики Recharts (область, столбцы, линия, круговая диаграмма). Внешний компонент: генерируется настоящий код библиотеки, предпросмотр Studio показывает честную заглушку до сборки.',
    author: 'Recharts',
    npmPackage: { name: 'recharts', version: '^2.15.0' },
    homepage: 'https://recharts.org',
    documentation: 'https://recharts.org/en-US/api',
    externalRenderer: 'recharts',
    components: [
      {
        kind: 'RechartsAreaChart',
        label: 'График области (Recharts)',
        category: 'Компоненты · Графики',
        description: 'Диаграмма области на Recharts. Данные берутся из полей «Подписи» и «Значения». В собранном приложении рендерится настоящий ResponsiveContainer + AreaChart.',
        tags: ['график', 'chart', 'recharts', 'area', 'диаграмма'],
        glyph: '📈',
        props: [
          { key: 'items', label: 'Подписи (по одной в строке)', type: 'lines', defaultValue: ['Янв', 'Фев', 'Мар', 'Апр', 'Май'] },
          { key: 'values', label: 'Значения', type: 'numbers', defaultValue: [24, 42, 31, 58, 46] },
          { key: 'typography.color', label: 'Цвет графика', type: 'color', defaultValue: '#7c6cff' },
        ],
        events: [
          { event: 'onClick', label: 'Нажатие' },
          { event: 'onHover', label: 'Наведение' },
        ],
        canvas: { render: 'external', baseKind: 'Container', resizable: true, defaultSize: [420, 240], container: false },
        libraryExport: 'RechartsAreaChart',
        defaults: {
          items: ['Янв', 'Фев', 'Мар', 'Апр', 'Май'],
          values: [24, 42, 31, 58, 46],
          fill: { type: 'solid', color: '#121623', stops: [], angle: 135 },
        },
      },
      {
        kind: 'RechartsBarChart',
        label: 'Столбчатая диаграмма (Recharts)',
        category: 'Компоненты · Графики',
        description: 'Столбчатая диаграмма Recharts. В собранном приложении рендерится ResponsiveContainer + BarChart.',
        tags: ['график', 'chart', 'recharts', 'bar', 'столбцы', 'гистограмма'],
        glyph: '📊',
        props: [
          { key: 'items', label: 'Подписи (по одной в строке)', type: 'lines', defaultValue: ['Янв', 'Фев', 'Мар', 'Апр', 'Май'] },
          { key: 'values', label: 'Значения', type: 'numbers', defaultValue: [18, 35, 27, 50, 40] },
          { key: 'typography.color', label: 'Цвет столбцов', type: 'color', defaultValue: '#22d3ee' },
        ],
        events: [
          { event: 'onClick', label: 'Нажатие' },
          { event: 'onHover', label: 'Наведение' },
        ],
        canvas: { render: 'external', baseKind: 'Container', resizable: true, defaultSize: [420, 240], container: false },
        libraryExport: 'RechartsBarChart',
        defaults: {
          items: ['Янв', 'Фев', 'Мар', 'Апр', 'Май'],
          values: [18, 35, 27, 50, 40],
          fill: { type: 'solid', color: '#121623', stops: [], angle: 135 },
        },
      },
      {
        kind: 'RechartsLineChart',
        label: 'Линейный график (Recharts)',
        category: 'Компоненты · Графики',
        description: 'Линейный график Recharts. В собранном приложении рендерится ResponsiveContainer + LineChart.',
        tags: ['график', 'chart', 'recharts', 'line', 'линия', 'тренд'],
        glyph: '📉',
        props: [
          { key: 'items', label: 'Подписи (по одной в строке)', type: 'lines', defaultValue: ['Янв', 'Фев', 'Мар', 'Апр', 'Май'] },
          { key: 'values', label: 'Значения', type: 'numbers', defaultValue: [12, 28, 22, 44, 39] },
          { key: 'typography.color', label: 'Цвет линии', type: 'color', defaultValue: '#45d3a2' },
        ],
        events: [
          { event: 'onClick', label: 'Нажатие' },
          { event: 'onHover', label: 'Наведение' },
        ],
        canvas: { render: 'external', baseKind: 'Container', resizable: true, defaultSize: [420, 240], container: false },
        libraryExport: 'RechartsLineChart',
        defaults: {
          items: ['Янв', 'Фев', 'Мар', 'Апр', 'Май'],
          values: [12, 28, 22, 44, 39],
          fill: { type: 'solid', color: '#121623', stops: [], angle: 135 },
        },
      },
      {
        kind: 'RechartsPieChart',
        label: 'Круговая диаграмма (Recharts)',
        category: 'Компоненты · Графики',
        description: 'Круговая диаграмма Recharts. В собранном приложении рендерится ResponsiveContainer + PieChart с цветными секторами.',
        tags: ['график', 'chart', 'recharts', 'pie', 'круговая', 'доли'],
        glyph: '🥧',
        props: [
          { key: 'items', label: 'Подписи (по одной в строке)', type: 'lines', defaultValue: ['A', 'B', 'C', 'D'] },
          { key: 'values', label: 'Значения', type: 'numbers', defaultValue: [35, 25, 22, 18] },
          { key: 'typography.color', label: 'Основной цвет', type: 'color', defaultValue: '#7c6cff' },
        ],
        events: [
          { event: 'onClick', label: 'Нажатие' },
          { event: 'onHover', label: 'Наведение' },
        ],
        canvas: { render: 'external', baseKind: 'Container', resizable: true, defaultSize: [360, 240], container: false },
        libraryExport: 'RechartsPieChart',
        defaults: {
          items: ['A', 'B', 'C', 'D'],
          values: [35, 25, 22, 18],
          fill: { type: 'solid', color: '#121623', stops: [], angle: 135 },
        },
      },
    ],
  },
];
