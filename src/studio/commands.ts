/**
 * Command palette catalogue and pure filtering. Commands are built from the
 * current store state each time the palette opens, so labels and availability
 * always match the live project.
 */
import type { StudioState, UIState } from './store';

export interface PaletteCommand {
  id: string;
  title: string;
  category: string;
  subtitle?: string;
  shortcut?: string;
  keywords?: string[];
  run: () => void;
}

export interface CommandContext {
  getState: () => StudioState;
  setUI: (patch: Partial<UIState>) => void;
  saveProject: (saveAs?: boolean) => void;
  openProject: () => void;
  openUpdates: () => void;
  showAbout: () => void;
  mod: string;
}

/** Filters commands by words across title, category, subtitle and keywords. */
export function filterCommands(commands: PaletteCommand[], query: string): PaletteCommand[] {
  const cleaned = query.trim().replace(/^[>›]\s*/, '').toLowerCase();
  if (!cleaned) return commands;
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const scored: { command: PaletteCommand; index: number; score: number }[] = [];
  commands.forEach((command, index) => {
    const title = command.title.toLowerCase();
    const haystack = [title, command.category, command.subtitle ?? '', ...(command.keywords ?? [])].join(' ').toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (!haystack.includes(token)) return;
      if (title.startsWith(token)) score += 12;
      else if (title.includes(token)) score += 6;
      else if (command.category.toLowerCase().includes(token)) score += 3;
      else score += 1;
    }
    scored.push({ command, index, score });
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((item) => item.command);
}

export function createStudioCommands(ctx: CommandContext): PaletteCommand[] {
  const state = ctx.getState();
  const { mod, setUI, getState } = ctx;
  const commands: PaletteCommand[] = [
    // Views
    {
      id: 'view.design',
      title: 'Открыть конструктор (Дизайн)',
      category: 'Вид',
      subtitle: 'Визуальный холст и компоненты',
      keywords: ['design', 'конструктор', 'холст'],
      run: () => setUI({ view: 'design' }),
    },
    {
      id: 'view.logic.rules',
      title: 'Логика: Правила',
      category: 'Вид',
      subtitle: 'События, условия и последовательные действия',
      keywords: ['logic', 'правила', 'события'],
      run: () => setUI({ view: 'logic', logicMode: 'rules' }),
    },
    {
      id: 'view.logic.blocks',
      title: 'Логика: Блоки',
      category: 'Вид',
      subtitle: 'Цепочки из соединённых блоков',
      keywords: ['logic', 'блоки', 'blocks', 'граф', 'цепочка'],
      run: () => setUI({ view: 'logic', logicMode: 'blocks' }),
    },
    {
      id: 'view.code',
      title: 'Открыть редактор кода',
      category: 'Вид',
      subtitle: 'React TSX, JSON проекта, CSS и Runtime',
      keywords: ['code', 'код', 'monaco'],
      run: () => setUI({ view: 'code' }),
    },
    {
      id: 'view.preview',
      title: 'Предпросмотр на вкладке',
      category: 'Вид',
      subtitle: 'Запуск приложения на общем runtime',
      keywords: ['preview', 'предпросмотр'],
      run: () => setUI({ view: 'preview' }),
    },
    {
      id: 'code.tsx',
      title: 'Код: React TSX',
      category: 'Код',
      keywords: ['app.tsx', 'tsx', 'код'],
      run: () => setUI({ view: 'code', codeTab: 'tsx' }),
    },
    {
      id: 'code.json',
      title: 'Код: JSON проекта',
      category: 'Код',
      keywords: ['json', 'документ'],
      run: () => setUI({ view: 'code', codeTab: 'json' }),
    },
    {
      id: 'code.css',
      title: 'Код: пользовательский CSS',
      category: 'Код',
      keywords: ['css', 'стили'],
      run: () => setUI({ view: 'code', codeTab: 'css' }),
    },
    {
      id: 'code.runtime',
      title: 'Код: Runtime (src/runtime.tsx)',
      category: 'Код',
      subtitle: 'Самодостаточный runtime предпросмотра и приложения',
      keywords: ['runtime', 'рантайм', 'движок'],
      run: () => setUI({ view: 'code', codeTab: 'runtime' }),
    },

    // Panels
    {
      id: 'panel.left',
      title: `${state.ui.leftOpen ? 'Скрыть' : 'Показать'} левую панель`,
      category: 'Панели',
      keywords: ['панель', 'left', 'компоненты'],
      run: () => { const current = getState().ui; setUI({ leftOpen: !current.leftOpen }); },
    },
    {
      id: 'panel.right',
      title: `${state.ui.rightOpen ? 'Скрыть' : 'Показать'} правую панель`,
      category: 'Панели',
      keywords: ['панель', 'right', 'инспектор'],
      run: () => { const current = getState().ui; setUI({ rightOpen: !current.rightOpen }); },
    },
    {
      id: 'panel.bottom',
      title: `${state.ui.bottomOpen ? 'Скрыть' : 'Показать'} нижнюю панель`,
      category: 'Панели',
      keywords: ['панель', 'bottom', 'консоль', 'проблемы'],
      run: () => { const current = getState().ui; setUI({ bottomOpen: !current.bottomOpen }); },
    },

    // File / project
    {
      id: 'file.save',
      title: 'Сохранить проект',
      category: 'Файл',
      shortcut: `${mod}+S`,
      keywords: ['save', 'сохранить'],
      run: () => ctx.saveProject(false),
    },
    {
      id: 'file.saveAs',
      title: 'Сохранить как…',
      category: 'Файл',
      shortcut: `${mod}+Shift+S`,
      keywords: ['save as', 'сохранить как'],
      run: () => ctx.saveProject(true),
    },
    {
      id: 'file.open',
      title: 'Открыть проект…',
      category: 'Файл',
      shortcut: `${mod}+O`,
      keywords: ['open', 'открыть'],
      run: () => ctx.openProject(),
    },
    {
      id: 'project.center',
      title: 'Центр проектов',
      category: 'Проект',
      subtitle: 'Новый проект, шаблоны, последние проекты',
      keywords: ['new', 'новый', 'шаблон', 'недавние'],
      run: () => setUI({ projectCenterOpen: true }),
    },
    {
      id: 'project.screen.add',
      title: 'Новый экран',
      category: 'Проект',
      keywords: ['screen', 'экран', 'добавить'],
      run: () => { getState().addScreen('screen'); },
    },
    {
      id: 'project.window.add',
      title: 'Новое окно',
      category: 'Проект',
      subtitle: 'Многооконное приложение для Desktop',
      keywords: ['window', 'окно', 'добавить'],
      run: () => { getState().addScreen('window'); },
    },
    {
      id: 'project.variables',
      title: 'Переменные и события',
      category: 'Проект',
      keywords: ['variables', 'переменные', 'логика'],
      run: () => setUI({ view: 'logic', logicMode: 'rules' }),
    },
    {
      id: 'project.extensions',
      title: 'Расширения и npm-пакеты…',
      category: 'Проект',
      keywords: ['extensions', 'пакеты', 'npm', 'маркетплейс'],
      run: () => setUI({ extensionsOpen: true }),
    },
    {
      id: 'project.catalog',
      title: 'Каталог пакетов и компонентов…',
      category: 'Проект',
      keywords: ['catalog', 'каталог', 'пакеты', 'npm', 'crate', 'компоненты', 'адаптеры'],
      run: () => setUI({ catalogOpen: true }),
    },
    {
      id: 'project.settings',
      title: 'Настройки проекта…',
      category: 'Проект',
      keywords: ['settings', 'настройки', 'параметры'],
      run: () => setUI({ projectCenterOpen: true }),
    },

    // Edit
    {
      id: 'edit.undo',
      title: 'Отменить',
      category: 'Правка',
      shortcut: `${mod}+Z`,
      keywords: ['undo', 'отмена'],
      run: () => getState().undo(),
    },
    {
      id: 'edit.redo',
      title: 'Повторить',
      category: 'Правка',
      shortcut: `${mod}+Shift+Z`,
      keywords: ['redo', 'повтор'],
      run: () => getState().redo(),
    },
    {
      id: 'edit.group',
      title: 'Сгруппировать выбранные компоненты',
      category: 'Правка',
      shortcut: `${mod}+G`,
      keywords: ['group', 'группа'],
      run: () => getState().groupSelection(),
    },
    {
      id: 'edit.ungroup',
      title: 'Разгруппировать',
      category: 'Правка',
      shortcut: `${mod}+Shift+G`,
      keywords: ['ungroup', 'разгруппировать'],
      run: () => getState().ungroupSelection(),
    },
    {
      id: 'edit.duplicate',
      title: 'Дублировать выбранные компоненты',
      category: 'Правка',
      shortcut: `${mod}+D`,
      keywords: ['duplicate', 'дублировать'],
      run: () => { const store = getState(); if (store.selectedIds.length) store.duplicateNodes(store.selectedIds); },
    },

    // Tools & windows
    {
      id: 'tools.search',
      title: 'Универсальный поиск',
      category: 'Инструменты',
      shortcut: `${mod}+K`,
      keywords: ['search', 'поиск', 'найти'],
      run: () => setUI({ globalSearchOpen: true }),
    },
    {
      id: 'tools.settings',
      title: 'Настройки приложения…',
      category: 'Инструменты',
      shortcut: `${mod}+,`,
      subtitle: '70 параметров в 10 разделах',
      keywords: ['settings', 'настройки', 'параметры'],
      run: () => setUI({ settingsOpen: true }),
    },
    {
      id: 'tools.build',
      title: 'Менеджер сборки…',
      category: 'Инструменты',
      keywords: ['build', 'сборка', 'собрать'],
      run: () => setUI({ buildOpen: true }),
    },
    {
      id: 'tools.signing',
      title: 'Менеджер подписей…',
      category: 'Инструменты',
      keywords: ['sign', 'подпись', 'сертификат'],
      run: () => setUI({ signingOpen: true }),
    },
    {
      id: 'tools.previewWindow',
      title: 'Предпросмотр в окне',
      category: 'Инструменты',
      shortcut: 'F5',
      keywords: ['preview', 'запуск', 'окно'],
      run: () => setUI({ previewOpen: true }),
    },
    {
      id: 'tools.guide',
      title: 'Обучение для новичков',
      category: 'Справка',
      keywords: ['guide', 'обучение', 'уроки'],
      run: () => setUI({ guideOpen: true }),
    },
    {
      id: 'tools.shortcuts',
      title: 'Горячие клавиши',
      category: 'Справка',
      keywords: ['shortcuts', 'клавиши'],
      run: () => setUI({ shortcutsOpen: true }),
    },
    {
      id: 'tools.problems',
      title: 'Проблемы проекта',
      category: 'Справка',
      keywords: ['problems', 'ошибки', 'диагностика'],
      run: () => setUI({ bottomOpen: true, bottomTab: 'problems' }),
    },
    {
      id: 'tools.updates',
      title: 'Проверить обновления…',
      category: 'Справка',
      keywords: ['update', 'обновление'],
      run: () => ctx.openUpdates(),
    },
    {
      id: 'tools.about',
      title: 'О Tauri Studio',
      category: 'Справка',
      keywords: ['about', 'версия', 'лицензия'],
      run: () => ctx.showAbout(),
    },

    // Appearance
    {
      id: 'view.theme.light',
      title: 'Светлая тема',
      category: 'Оформление',
      keywords: ['theme', 'светлая', 'тема'],
      run: () => { getState().setTheme('light'); },
    },
    {
      id: 'view.theme.dark',
      title: 'Тёмная тема',
      category: 'Оформление',
      keywords: ['theme', 'тёмная', 'темная', 'тема'],
      run: () => { getState().setTheme('dark'); },
    },
    {
      id: 'view.density',
      title: 'Переключить компактную плотность',
      category: 'Оформление',
      keywords: ['density', 'плотность', 'компактно'],
      run: () => {
        const store = getState();
        store.setPreferences({ density: store.preferences.density === 'compact' ? 'comfortable' : 'compact' });
      },
    },
    {
      id: 'view.grid',
      title: `${state.ui.showGrid ? 'Скрыть' : 'Показать'} сетку на холсте`,
      category: 'Оформление',
      keywords: ['grid', 'сетка'],
      run: () => { const current = getState().ui; setUI({ showGrid: !current.showGrid }); },
    },
    {
      id: 'view.snap',
      title: `${state.ui.snapEnabled ? 'Выключить' : 'Включить'} привязки`,
      category: 'Оформление',
      keywords: ['snap', 'привязки'],
      run: () => { const current = getState().ui; setUI({ snapEnabled: !current.snapEnabled }); },
    },
  ];
  return commands;
}
