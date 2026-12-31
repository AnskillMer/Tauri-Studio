/**
 * Application settings: exactly 70 parameters grouped into 10 subsections
 * (7 parameters each). Every parameter is wired to real behaviour of the IDE;
 * values are validated, stored in localStorage and applied to CSS variables.
 */

export type SettingGroupId =
  | 'interface'
  | 'workspace'
  | 'canvas'
  | 'code'
  | 'preview'
  | 'files'
  | 'logs'
  | 'build'
  | 'signing'
  | 'extensions';

export interface SettingOption {
  readonly value: string;
  readonly label: string;
}

interface SettingDefBase {
  readonly key: string;
  readonly group: SettingGroupId;
  readonly label: string;
  readonly hint: string;
}

export interface ToggleSettingDef extends SettingDefBase {
  readonly type: 'toggle';
  readonly default: boolean;
}

export interface NumberSettingDef extends SettingDefBase {
  readonly type: 'number';
  readonly default: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit?: string;
}

export interface SelectSettingDef extends SettingDefBase {
  readonly type: 'select';
  readonly default: string;
  readonly options: readonly SettingOption[];
}

export interface TextSettingDef extends SettingDefBase {
  readonly type: 'text';
  readonly default: string;
  readonly maxLength: number;
  /** Characters removed from the input before validation. */
  readonly strip?: RegExp;
  readonly placeholder?: string;
}

export type SettingDef = ToggleSettingDef | NumberSettingDef | SelectSettingDef | TextSettingDef;

export const SETTINGS_KEY = 'tauri-studio.settings.v1';

export const SETTING_GROUPS: readonly { id: SettingGroupId; label: string; hint: string; icon: string }[] = [
  { id: 'interface', label: 'Интерфейс', hint: 'Шрифт, скругления, анимации и элементы оболочки', icon: 'Palette' },
  { id: 'workspace', label: 'Рабочая область', hint: 'Панели, их размеры и запоминание раскладки', icon: 'PanelsTopLeft' },
  { id: 'canvas', label: 'Холст', hint: 'Сетка, привязки, масштаб и шаги перемещения', icon: 'Frame' },
  { id: 'code', label: 'Редактор кода', hint: 'Monaco: шрифт, отступы, миникарта и перенос строк', icon: 'Code2' },
  { id: 'preview', label: 'Предпросмотр', hint: 'Устройство, журнал и масштаб окна предпросмотра', icon: 'MonitorPlay' },
  { id: 'files', label: 'Файлы и автосохранение', hint: 'Автосохранение, восстановление и подтверждения', icon: 'Save' },
  { id: 'logs', label: 'Логи и консоль', hint: 'Лимит записей, фильтры уровней и формат времени', icon: 'Terminal' },
  { id: 'build', label: 'Сборка', hint: 'История, журнал, параметры по умолчанию и проверка окружения', icon: 'Hammer' },
  { id: 'signing', label: 'Подпись', hint: 'Постоянный ключ Android и защита профилей', icon: 'KeyRound' },
  { id: 'extensions', label: 'Расширения', hint: 'Проверки манифестов и лимиты размеров', icon: 'Puzzle' },
];

const DEFS = [
  /* ------------------------------ 1. Интерфейс ----------------------------- */
  {
    key: 'uiFontSize', group: 'interface', type: 'number', default: 13, min: 11, max: 15, step: 1, unit: 'px',
    label: 'Базовый размер шрифта', hint: 'Размер основного текста интерфейса (наследуется консолью, подсказками и панелями).',
  },
  {
    key: 'uiRadius', group: 'interface', type: 'number', default: 10, min: 4, max: 14, step: 1, unit: 'px',
    label: 'Скругление углов', hint: 'Базовый радиус кнопок, полей и карточек. От него выводятся все остальные радиусы.',
  },
  {
    key: 'uiAnimations', group: 'interface', type: 'toggle', default: true,
    label: 'Анимации интерфейса', hint: 'Плавные переходы меню, кнопок и модальных окон. Выключите для мгновенного отклика.',
  },
  {
    key: 'uiShowStatusbar', group: 'interface', type: 'toggle', default: true,
    label: 'Строка состояния', hint: 'Нижняя полоса с состоянием сохранения, количеством ошибок и версией.',
  },
  {
    key: 'uiShowViewMeta', group: 'interface', type: 'toggle', default: true,
    label: 'Размер холста в панели вкладок', hint: 'Подпись «ширина × высота · устройство» справа от вкладок экранов.',
  },
  {
    key: 'uiCompactTopbar', group: 'interface', type: 'toggle', default: false,
    label: 'Компактная верхняя панель', hint: 'Скрывает подписи кнопок и имя файла, уменьшает высоту шапки — больше места холсту.',
  },
  {
    key: 'uiFocusRing', group: 'interface', type: 'toggle', default: true,
    label: 'Контур фокуса', hint: 'Заметная рамка вокруг элементов при навигации клавиатурой (Tab).',
  },

  /* -------------------------- 2. Рабочая область --------------------------- */
  {
    key: 'layoutLeftWidth', group: 'workspace', type: 'number', default: 280, min: 220, max: 480, step: 4, unit: 'px',
    label: 'Ширина левой панели', hint: 'Размер панели компонентов, ресурсов и поиска. Применяется сразу и при сбросе перетаскиванием.',
  },
  {
    key: 'layoutRightWidth', group: 'workspace', type: 'number', default: 320, min: 260, max: 560, step: 4, unit: 'px',
    label: 'Ширина правой панели', hint: 'Размер панели инспектора, иерархии и событий.',
  },
  {
    key: 'layoutBottomHeight', group: 'workspace', type: 'number', default: 184, min: 88, max: 400, step: 4, unit: 'px',
    label: 'Высота нижней панели', hint: 'Размер консоли и списка проблем под холстом.',
  },
  {
    key: 'layoutStartLeft', group: 'workspace', type: 'toggle', default: true,
    label: 'Левая панель при запуске', hint: 'Показывать левую панель при открытии Tauri Studio.',
  },
  {
    key: 'layoutStartRight', group: 'workspace', type: 'toggle', default: true,
    label: 'Правая панель при запуске', hint: 'Показывать правую панель при открытии Tauri Studio.',
  },
  {
    key: 'layoutStartBottom', group: 'workspace', type: 'toggle', default: true,
    label: 'Нижняя панель при запуске', hint: 'Показывать консоль и проблемы при открытии Tauri Studio.',
  },
  {
    key: 'layoutRemember', group: 'workspace', type: 'toggle', default: true,
    label: 'Запоминать раскладку', hint: 'Сохранять размеры и видимость панелей между запусками. Если выключено, используется раскладка из этих настроек.',
  },

  /* ------------------------------- 3. Холст -------------------------------- */
  {
    key: 'canvasGridSize', group: 'canvas', type: 'number', default: 32, min: 4, max: 64, step: 2, unit: 'px',
    label: 'Шаг фоновой сетки', hint: 'Размер клетки визуальной сетки на холсте конструктора.',
  },
  {
    key: 'canvasSnapGrid', group: 'canvas', type: 'number', default: 8, min: 2, max: 32, step: 2, unit: 'px',
    label: 'Шаг привязки', hint: 'К какому шагу прилипают компоненты при перемещении и изменении размера с включёнными привязками.',
  },
  {
    key: 'canvasWheelZoom', group: 'canvas', type: 'toggle', default: true,
    label: 'Масштаб колесом мыши', hint: 'Ctrl + колесо мыши меняет масштаб холста. Если выключено, колесо с Ctrl не трогает холст.',
  },
  {
    key: 'canvasWheelStep', group: 'canvas', type: 'number', default: 10, min: 5, max: 25, step: 5, unit: '%',
    label: 'Шаг масштаба колесом', hint: 'На сколько процентов меняется масштаб за одно деление колеса с Ctrl.',
  },
  {
    key: 'canvasRotationStep', group: 'canvas', type: 'number', default: 15, min: 1, max: 45, step: 1, unit: '°',
    label: 'Шаг поворота с Shift', hint: 'Шаг привязки угла поворота при удержании Shift во время вращения.',
  },
  {
    key: 'canvasArrowStep', group: 'canvas', type: 'number', default: 1, min: 1, max: 20, step: 1, unit: 'px',
    label: 'Шаг стрелок клавиатуры', hint: 'Сдвиг выбранных компонентов стрелками. С Shift шаг умножается на 10.',
  },
  {
    key: 'canvasPasteOffset', group: 'canvas', type: 'number', default: 24, min: 4, max: 64, step: 2, unit: 'px',
    label: 'Смещение копий', hint: 'На сколько пикселей дубликат и вставленный компонент смещаются от оригинала.',
  },

  /* --------------------------- 4. Редактор кода ---------------------------- */
  {
    key: 'codeFontSize', group: 'code', type: 'number', default: 13, min: 11, max: 20, step: 1, unit: 'px',
    label: 'Размер шрифта кода', hint: 'Размер шрифта в редакторе Monaco на вкладках TSX, JSON и CSS.',
  },
  {
    key: 'codeLineHeight', group: 'code', type: 'number', default: 20, min: 16, max: 32, step: 1, unit: 'px',
    label: 'Высота строки', hint: 'Межстрочный интервал в редакторе кода.',
  },
  {
    key: 'codeTabSize', group: 'code', type: 'select', default: '2',
    options: [{ value: '2', label: '2 пробела' }, { value: '4', label: '4 пробела' }, { value: '8', label: '8 пробелов' }],
    label: 'Размер отступа', hint: 'Количество пробелов на один уровень отступа (Tab).',
  },
  {
    key: 'codeWordWrap', group: 'code', type: 'toggle', default: false,
    label: 'Перенос длинных строк', hint: 'Включить перенос строк по ширине редактора на всех вкладках кода.',
  },
  {
    key: 'codeMinimap', group: 'code', type: 'toggle', default: false,
    label: 'Миникарта кода', hint: 'Уменьшенная копия файла справа в редакторе. Занимает часть ширины.',
  },
  {
    key: 'codeLineNumbers', group: 'code', type: 'select', default: 'on',
    options: [{ value: 'on', label: 'Абсолютные' }, { value: 'relative', label: 'Относительные' }, { value: 'off', label: 'Скрыть' }],
    label: 'Номера строк', hint: 'Абсолютная нумерация, относительная (удобно для Vim-навигации) или без номеров.',
  },
  {
    key: 'codeLigatures', group: 'code', type: 'toggle', default: true,
    label: 'Лигатуры шрифта', hint: 'Объединять символы вроде => и !== в один знак, если шрифт поддерживает лигатуры.',
  },

  /* ---------------------------- 5. Предпросмотр ---------------------------- */
  {
    key: 'previewDefaultDevice', group: 'preview', type: 'select', default: 'project',
    options: [{ value: 'project', label: 'Как в проекте' }, { value: 'desktop', label: 'Desktop' }, { value: 'mobile', label: 'Mobile' }],
    label: 'Устройство по умолчанию', hint: 'В каком размере открывается окно предпросмотра: по цели проекта или фиксированно.',
  },
  {
    key: 'previewLogOpen', group: 'preview', type: 'toggle', default: true,
    label: 'Журнал предпросмотра открыт', hint: 'Показывать панель событий runtime при открытии окна предпросмотра.',
  },
  {
    key: 'previewMaxScale', group: 'preview', type: 'number', default: 100, min: 50, max: 150, step: 5, unit: '%',
    label: 'Максимальный масштаб', hint: 'Ограничение увеличения предпросмотра. Значения выше 100% позволяют приблизить маленькое окно.',
  },
  {
    key: 'previewClearLogOnRestart', group: 'preview', type: 'toggle', default: true,
    label: 'Очищать журнал при перезапуске', hint: 'Сбрасывать события предпросмотра при нажатии «Перезапустить».',
  },
  {
    key: 'previewLogToConsole', group: 'preview', type: 'toggle', default: true,
    label: 'Дублировать события в консоль IDE', hint: 'Записывать события предпросмотра в общую консоль Tauri Studio.',
  },
  {
    key: 'previewScaleBadge', group: 'preview', type: 'toggle', default: true,
    label: 'Показывать масштаб предпросмотра', hint: 'Бейдж «масштаб · размер» под окном предпросмотра.',
  },
  {
    key: 'previewLogLimit', group: 'preview', type: 'number', default: 100, min: 20, max: 300, step: 10, unit: 'записей',
    label: 'Лимит журнала предпросмотра', hint: 'Сколько последних событий хранит журнал окна предпросмотра.',
  },

  /* ---------------------- 6. Файлы и автосохранение ------------------------ */
  {
    key: 'autosaveEnabled', group: 'files', type: 'toggle', default: true,
    label: 'Автосохранение', hint: 'Писать изменения проекта в локальное автосохранение. Ручное сохранение в файл работает всегда.',
  },
  {
    key: 'autosaveDelayMs', group: 'files', type: 'number', default: 900, min: 200, max: 5000, step: 100, unit: 'мс',
    label: 'Задержка автосохранения', hint: 'Пауза после последнего изменения перед записью автосохранения.',
  },
  {
    key: 'restoreAutosaveOnStart', group: 'files', type: 'toggle', default: true,
    label: 'Восстанавливать при запуске', hint: 'При загрузке продолжать с последнего автосохранения. Если выключено, открывается стартовый проект.',
  },
  {
    key: 'recentProjectsLimit', group: 'files', type: 'number', default: 8, min: 3, max: 30, step: 1, unit: 'проектов',
    label: 'Лимит недавних проектов', hint: 'Сколько последних сохранённых проектов хранить в списке «Недавние».',
  },
  {
    key: 'confirmDeleteScreen', group: 'files', type: 'toggle', default: true,
    label: 'Подтверждать удаление экрана', hint: 'Спрашивать подтверждение перед удалением экрана с компонентами.',
  },
  {
    key: 'confirmUnsavedOpen', group: 'files', type: 'toggle', default: true,
    label: 'Подтверждать открытие с несохранёнными правками', hint: 'Предупреждать, что несохранённые изменения будут потеряны при открытии другого проекта.',
  },
  {
    key: 'autosaveLimitMb', group: 'files', type: 'number', default: 4.5, min: 1, max: 8, step: 0.5, unit: 'МБ',
    label: 'Лимит размера автосохранения', hint: 'Если проект с ресурсами больше лимита, автосохранение пропускается, а прежнее остаётся целым.',
  },

  /* -------------------------- 7. Логи и консоль ---------------------------- */
  {
    key: 'logLimit', group: 'logs', type: 'number', default: 300, min: 50, max: 2000, step: 10, unit: 'записей',
    label: 'Лимит записей консоли', hint: 'Сколько последних сообщений хранит консоль IDE.',
  },
  {
    key: 'logShowInfo', group: 'logs', type: 'toggle', default: true,
    label: 'Показывать ИНФО', hint: 'Информационные сообщения редактора и предпросмотра.',
  },
  {
    key: 'logShowSuccess', group: 'logs', type: 'toggle', default: true,
    label: 'Показывать ГОТОВО', hint: 'Сообщения об успешных операциях: сохранение, сборка, установка.',
  },
  {
    key: 'logShowWarnings', group: 'logs', type: 'toggle', default: true,
    label: 'Показывать ВНИМАНИЕ', hint: 'Предупреждения редактора, сборки и подписи.',
  },
  {
    key: 'logShowErrors', group: 'logs', type: 'toggle', default: true,
    label: 'Показывать ОШИБКИ', hint: 'Сообщения об ошибках. Скрытие не отключает запись ошибок в журнал.',
  },
  {
    key: 'logAutoOpenConsole', group: 'logs', type: 'toggle', default: false,
    label: 'Открывать консоль при ошибке', hint: 'Автоматически раскрывать нижнюю панель на вкладке «Консоль» при появлении ошибки.',
  },
  {
    key: 'logTimeFormat', group: 'logs', type: 'select', default: 'time',
    options: [{ value: 'time', label: 'ЧЧ:ММ:СС' }, { value: 'short', label: 'ЧЧ:ММ' }, { value: 'none', label: 'Без времени' }],
    label: 'Формат времени в консоли', hint: 'Как показывать время сообщения в списке консоли.',
  },

  /* ------------------------------ 8. Сборка -------------------------------- */
  {
    key: 'buildHistoryLimit', group: 'build', type: 'number', default: 12, min: 3, max: 50, step: 1, unit: 'записей',
    label: 'Лимит истории сборок', hint: 'Сколько последних сборок хранится в истории менеджера сборки.',
  },
  {
    key: 'buildLogLimit', group: 'build', type: 'number', default: 8000, min: 1000, max: 20000, step: 1000, unit: 'символов',
    label: 'Лимит журнала сборки', hint: 'Сколько последних символов журнала сборки сохраняется в истории.',
  },
  {
    key: 'buildCleanByDefault', group: 'build', type: 'toggle', default: false,
    label: 'Очистка перед сборкой по умолчанию', hint: 'Включать флажок «Очистить перед сборкой» при открытии менеджера.',
  },
  {
    key: 'buildDebugByDefault', group: 'build', type: 'toggle', default: false,
    label: 'Debug-профиль по умолчанию', hint: 'Включать флажок «Debug-профиль» при открытии менеджера.',
  },
  {
    key: 'buildAutoEnvCheck', group: 'build', type: 'toggle', default: true,
    label: 'Автопроверка окружения', hint: 'Автоматически запускать проверку инструментов при открытии менеджера сборки в desktop-оболочке.',
  },
  {
    key: 'buildLogAutoScroll', group: 'build', type: 'toggle', default: true,
    label: 'Прокрутка журнала при сборке', hint: 'Автоматически прокручивать журнал к последним строкам, пока идёт сборка.',
  },
  {
    key: 'buildConfirmClearHistory', group: 'build', type: 'toggle', default: true,
    label: 'Подтверждать очистку истории', hint: 'Спрашивать подтверждение перед очисткой истории сборок.',
  },

  /* ------------------------------ 9. Подпись ------------------------------- */
  {
    key: 'signAutoLoadPermanent', group: 'signing', type: 'toggle', default: true,
    label: 'Автозагрузка постоянного ключа', hint: 'Перед сборкой Android автоматически подставлять сохранённый постоянный ключ из папки данных приложения.',
  },
  {
    key: 'signWarnNoProfile', group: 'signing', type: 'toggle', default: true,
    label: 'Предупреждать без профиля', hint: 'Показывать в менеджере сборки предупреждение, что сборка пойдёт без пользовательской подписи.',
  },
  {
    key: 'signLockPermanent', group: 'signing', type: 'toggle', default: true,
    label: 'Защищать поля постоянного ключа', hint: 'Блокировать изменение alias постоянного профиля в редакторе: путь keystore и пароль всегда берутся из сохранённого ключа.',
  },
  {
    key: 'signDefaultAlias', group: 'signing', type: 'text', default: 'tauri-studio-release', maxLength: 64, strip: /[^A-Za-z0-9._-]/g, placeholder: 'tauri-studio-release',
    label: 'Alias постоянного ключа', hint: 'Имя ключа внутри нового постоянного keystore. Латинские буквы, цифры, точка, дефис, подчёркивание.',
  },
  {
    key: 'signKeyValidityYears', group: 'signing', type: 'number', default: 25, min: 5, max: 30, step: 1, unit: 'лет',
    label: 'Срок действия ключа', hint: 'Срок действия нового постоянного ключа Android. Google Play требует, чтобы ключ пережил срок жизни приложения.',
  },
  {
    key: 'signAutoSelectNewProfile', group: 'signing', type: 'toggle', default: true,
    label: 'Назначать новый профиль активным', hint: 'Созданный профиль сразу становится активным для своей платформы.',
  },
  {
    key: 'signConfirmDelete', group: 'signing', type: 'toggle', default: true,
    label: 'Подтверждать удаление профиля', hint: 'Спрашивать подтверждение перед удалением профиля подписи. Постоянный keystore на диске при этом не удаляется.',
  },

  /* ---------------------------- 10. Расширения ----------------------------- */
  {
    key: 'extCheckVersion', group: 'extensions', type: 'toggle', default: true,
    label: 'Проверять версию Studio', hint: 'Отклонять манифесты, требующие версию Tauri Studio новее установленной.',
  },
  {
    key: 'extCheckDependencies', group: 'extensions', type: 'toggle', default: true,
    label: 'Проверять зависимости', hint: 'Требовать установки расширений, перечисленных в dependencies манифеста.',
  },
  {
    key: 'extCheckConflicts', group: 'extensions', type: 'toggle', default: true,
    label: 'Проверять конфликты компонентов', hint: 'Запрещать установку, если kind компонента совпадает со встроенным или уже установленным расширением.',
  },
  {
    key: 'extCheckDangerousKeys', group: 'extensions', type: 'toggle', default: true,
    label: 'Проверять опасные ключи', hint: 'Отклонять манифесты с ключами __proto__, prototype и constructor.',
  },
  {
    key: 'extCheckChecksum', group: 'extensions', type: 'toggle', default: true,
    label: 'Считать контрольную сумму', hint: 'Вычислять SHA-256 манифеста при установке и показывать его в журнале.',
  },
  {
    key: 'extMaxManifestKb', group: 'extensions', type: 'number', default: 200, min: 16, max: 512, step: 16, unit: 'КБ',
    label: 'Максимальный размер манифеста', hint: 'Манифесты больше этого размера отклоняются до разбора JSON.',
  },
  {
    key: 'extMaxComponents', group: 'extensions', type: 'number', default: 64, min: 8, max: 128, step: 4, unit: 'компонентов',
    label: 'Максимум компонентов в расширении', hint: 'Сколько компонентов разрешено объявить в одном манифесте.',
  },
] as const satisfies readonly SettingDef[];

export type SettingKey = (typeof DEFS)[number]['key'];

/** Flat, fully typed map of all 70 settings. */
export type AppSettings = {
  [D in (typeof DEFS)[number] as D['key']]: D['type'] extends 'toggle' ? boolean : D['type'] extends 'number' ? number : string;
};

export const SETTINGS: readonly SettingDef[] = DEFS;
export const SETTING_COUNT = DEFS.length;

export const DEFAULT_SETTINGS: AppSettings = Object.fromEntries(DEFS.map((def) => [def.key, def.default])) as AppSettings;

export function settingsByGroup(group: SettingGroupId): SettingDef[] {
  return SETTINGS.filter((def) => def.group === group);
}

export function settingDef(key: SettingKey): SettingDef {
  const found = SETTINGS.find((def) => def.key === key);
  if (!found) throw new Error(`Неизвестный параметр настроек: ${key}`);
  return found;
}

function roundToStep(value: number, def: NumberSettingDef): number {
  const clamped = Math.min(def.max, Math.max(def.min, value));
  const stepped = def.min + Math.round((clamped - def.min) / def.step) * def.step;
  const bounded = Math.min(def.max, Math.max(def.min, stepped));
  // Avoid floating point noise like 4.5000000001.
  return Math.round(bounded * 1000) / 1000;
}

function sanitizeValue(def: SettingDef, value: unknown): boolean | number | string {
  if (def.type === 'toggle') return typeof value === 'boolean' ? value : def.default;
  if (def.type === 'number') {
    const numeric = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : Number.NaN;
    return Number.isFinite(numeric) ? roundToStep(numeric, def) : def.default;
  }
  if (def.type === 'select') {
    return typeof value === 'string' && def.options.some((option) => option.value === value) ? value : def.default;
  }
  if (typeof value !== 'string') return def.default;
  let text = value.trim();
  if (def.strip) text = text.replace(def.strip, '');
  text = text.slice(0, def.maxLength);
  return text || def.default;
}

/** Validate arbitrary stored input and return a complete settings object. */
export function sanitizeSettings(raw: unknown): AppSettings {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const result: Record<string, boolean | number | string> = {};
  for (const def of SETTINGS) result[def.key] = sanitizeValue(def, input[def.key]);
  return result as AppSettings;
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return sanitizeSettings(JSON.parse(raw) as unknown);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings)));
  } catch {
    // Storage can be unavailable (private mode / quota); settings remain in memory.
  }
}

/**
 * Apply settings that are expressed as CSS custom properties or data attributes.
 * Called on every settings change and once at boot.
 */
export function applySettingsToDocument(settings: AppSettings, root: HTMLElement | null = typeof document !== 'undefined' ? document.documentElement : null): void {
  if (!root) return;
  const style = root.style;
  const radius = settings.uiRadius;
  style.setProperty('--ui-font-size', `${settings.uiFontSize}px`);
  style.setProperty('--r-xs', `${Math.max(2, radius - 4)}px`);
  style.setProperty('--r-sm', `${Math.max(3, radius - 2)}px`);
  style.setProperty('--r-md', `${radius}px`);
  style.setProperty('--r-lg', `${radius + 3}px`);
  style.setProperty('--r-xl', `${radius + 7}px`);
  style.setProperty('--anim', settings.uiAnimations ? '140ms cubic-bezier(0.2, 0.6, 0.3, 1)' : '0ms linear');
  style.setProperty('--topbar-h', settings.uiCompactTopbar ? '42px' : '52px');
  style.setProperty('--focus-ring', settings.uiFocusRing ? '0 0 0 3px var(--accent-soft-2)' : 'none');
  root.dataset.animations = settings.uiAnimations ? 'on' : 'off';
  root.dataset.focusRing = settings.uiFocusRing ? 'on' : 'off';
  root.dataset.compactTopbar = settings.uiCompactTopbar ? 'true' : 'false';
}
