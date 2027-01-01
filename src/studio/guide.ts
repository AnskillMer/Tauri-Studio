/**
 * Beginner guide: a short, honest checklist derived from the real project
 * state. Nothing here changes project settings (the settings counter stays at
 * exactly 70); only the small guide progress marker is stored locally.
 */
import type { Project } from './model';

export type GuideActionId =
  | 'project'
  | 'components'
  | 'libraries'
  | 'styles'
  | 'logic'
  | 'preview'
  | 'build'
  | 'signing';

export interface GuideStep {
  id: string;
  number: number;
  title: string;
  summary: string;
  tip: string;
  actionLabel: string;
  action: GuideActionId;
  done: boolean;
  optional?: boolean;
}

export interface GuideProgress {
  previewed: boolean;
  buildOpened: boolean;
  signingOpened: boolean;
}

const PROGRESS_KEY = 'tauri-studio.guide.progress.v1';
const WELCOME_KEY = 'tauri-studio.guide.welcome.v1';

const EMPTY_PROGRESS: GuideProgress = { previewed: false, buildOpened: false, signingOpened: false };

function storageAvailable(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function loadGuideProgress(): GuideProgress {
  if (!storageAvailable()) return { ...EMPTY_PROGRESS };
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return { ...EMPTY_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<GuideProgress>;
    return {
      previewed: parsed.previewed === true,
      buildOpened: parsed.buildOpened === true,
      signingOpened: parsed.signingOpened === true,
    };
  } catch {
    return { ...EMPTY_PROGRESS };
  }
}

export function saveGuideProgress(progress: GuideProgress): void {
  if (!storageAvailable()) return;
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Local storage can be unavailable (private mode); the guide still works.
  }
}

export function markGuideProgress(key: keyof GuideProgress): GuideProgress {
  const next = { ...loadGuideProgress(), [key]: true };
  saveGuideProgress(next);
  return next;
}

/** Returns true only once for a brand-new workspace. */
export function shouldShowWelcomeGuide(hasRecoveredWork: boolean): boolean {
  if (hasRecoveredWork || !storageAvailable()) return false;
  try {
    if (localStorage.getItem(WELCOME_KEY)) return false;
    localStorage.setItem(WELCOME_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

export function projectHasStyledNode(project: Project): boolean {
  for (const screen of project.screens) {
    for (const node of screen.nodes) {
      const props = node.props;
      if (props.fill.type === 'linear' || props.fill.type === 'radial') return true;
      if (props.shadow.enabled) return true;
      if (props.fill.type !== 'none' && props.radius.topLeft > 0) return true;
      if (props.border.width > 0 && props.fill.type !== 'none') return true;
    }
  }
  return project.resources.length > 0;
}

export function buildGuideSteps(project: Project, progress: GuideProgress): GuideStep[] {
  const nodes = project.screens.flatMap((screen) => screen.nodes);
  const hasNodes = nodes.length > 0;
  const hasLogic = project.logic.some((rule) => rule.blocks.length > 0);
  const libraries = project.extensions.length;
  const libraryComponents = project.extensions.reduce((sum, extension) => sum + extension.components.length, 0);

  const steps: GuideStep[] = [
    {
      id: 'project',
      number: 1,
      title: 'Назовите проект и выберите цель',
      summary: project.name.trim()
        ? `Проект «${project.name}» · ${project.target === 'mobile' ? 'Mobile' : 'Desktop'}`
        : 'Укажите название, идентификатор и цель — Desktop или Mobile.',
      tip: 'Название и идентификатор (например, com.example.app) можно изменить в центре проектов. Формат проекта при этом не меняется.',
      actionLabel: 'Открыть центр проектов',
      action: 'project',
      done: project.name.trim().length > 0 && project.screens.length > 0,
    },
    {
      id: 'components',
      number: 2,
      title: 'Добавьте первый компонент',
      summary: hasNodes
        ? `На экранах уже ${nodes.length} компонент(ов). Перетаскивайте новые из палитры слева.`
        : 'Откройте палитру слева и перетащите кнопку, заголовок или карточку на холст.',
      tip: 'Выделите компонент на холсте — справа откроется инспектор, где меняются текст, цвета, размеры и отступы.',
      actionLabel: 'Открыть палитру компонентов',
      action: 'components',
      done: hasNodes,
    },
    {
      id: 'libraries',
      number: 3,
      title: 'Подключите библиотеку компонентов',
      summary: libraries
        ? `Подключено библиотек: ${libraries}, компонентов в них: ${libraryComponents}.`
        : 'Studio сама подхватывает встроенные библиотеки и их зависимости — откройте маркетплейс, чтобы увидеть состав.',
      tip: 'Tauri Studio автоматически подключает библиотеки каталога к новому проекту, доустанавливает зависимости пакетов и возвращает компоненты библиотек, если они уже стоят на экранах.',
      actionLabel: 'Открыть маркетплейс',
      action: 'libraries',
      done: libraries > 0,
    },
    {
      id: 'styles',
      number: 4,
      title: 'Настройте внешний вид',
      summary: projectHasStyledNode(project)
        ? 'У компонентов уже есть оформление: заливка, скругления, тени или ресурсы.'
        : 'Выберите компонент и задайте цвет, градиент, скругление или тень в инспекторе.',
      tip: 'Общие цвета и шрифт можно изменить в настройках проекта; собственный CSS подключается на вкладке «Код».',
      actionLabel: 'Открыть инспектор',
      action: 'styles',
      done: projectHasStyledNode(project),
    },
    {
      id: 'logic',
      number: 5,
      title: 'Добавьте действие или правило',
      summary: hasLogic
        ? `В проекте уже ${project.logic.length} правил(о) логики.`
        : 'На вкладке «Логика» выберите событие (например, клик кнопки) и добавьте действие: переход, счётчик, текст.',
      tip: 'Правило состоит из события, условия и действий. Без кода: условие можно оставить пустым, а действия выполняются по порядку.',
      actionLabel: 'Открыть редактор логики',
      action: 'logic',
      done: hasLogic,
    },
    {
      id: 'preview',
      number: 6,
      title: 'Проверьте предпросмотр',
      summary: progress.previewed
        ? 'Предпросмотр уже открывался — вернитесь к нему после правок.'
        : 'Запустите приложение на том же runtime, на котором оно будет работать после сборки.',
      tip: 'На вкладке «Предпросмотр» можно переключить Desktop/Mobile и нажать кнопки, чтобы проверить логику до сборки.',
      actionLabel: 'Открыть предпросмотр',
      action: 'preview',
      done: progress.previewed,
    },
    {
      id: 'build',
      number: 7,
      title: 'Проверьте окружение и соберите',
      summary: progress.buildOpened
        ? 'Менеджер сборки открывался. Умная установка сама поставит отсутствующие зависимости.'
        : 'В менеджере сборки нажмите «Проверить окружение», затем «Умная установка» и «Собрать».',
      tip: 'Умная установка выполняет реальные команды установки только для отсутствующих инструментов: Node.js, Rust, Tauri CLI, системных библиотек и SDK. Для прав администратора нужен polkit/UAC или запуск от root; пароль внутри Studio не запрашивается.',
      actionLabel: 'Открыть менеджер сборки',
      action: 'build',
      done: progress.buildOpened,
    },
    {
      id: 'signing',
      number: 8,
      title: 'Подпишите приложение',
      summary: progress.signingOpened
        ? 'Менеджер подписей открывался — можно создать профиль для Windows, Android, macOS или iOS.'
        : 'Для релиза создайте профиль подписи: сертификат Windows, keystore Android или Apple-профиль.',
      tip: 'Подпись необязательна для первой пробной сборки, но нужна для распространения и стабильных обновлений. Секреты хранятся локально и не попадают в проект.',
      actionLabel: 'Открыть менеджер подписей',
      action: 'signing',
      done: progress.signingOpened,
      optional: true,
    },
  ];
  return steps;
}

/** Small Russian glossary for the guide modal. */
export const GUIDE_GLOSSARY: { term: string; description: string }[] = [
  { term: 'Экран / окно', description: 'Страница приложения. Экран занимает рабочую область, окно открывается как отдельное окно.' },
  { term: 'Компонент', description: 'Кнопка, текст, карточка, поле ввода или элемент из библиотеки. Всё, что видно в приложении.' },
  { term: 'Инспектор', description: 'Правая панель со свойствами выбранного компонента: текст, цвета, размеры, отступы.' },
  { term: 'Событие', description: 'То, что произошло: клик, наведение, открытие экрана, изменение значения.' },
  { term: 'Правило логики', description: 'Связка «событие → условие → действия». Например: клик → увеличить счётчик → открыть экран.' },
  { term: 'Библиотека (расширение)', description: 'Набор готовых компонентов из локального каталога. Расширения декларативны и не выполняют код.' },
  { term: 'Предпросмотр', description: 'Запуск приложения внутри Studio без сборки — чтобы проверить внешний вид и поведение.' },
  { term: 'Сборка', description: 'Создание установочного пакета (EXE/MSI, DEB/RPM/AppImage, APK/AAB, APP/DMG/PKG, IPA) из проекта.' },
  { term: 'Окружение', description: 'Инструменты на компьютере: Node.js, npm, Rust, Tauri CLI, SDK платформы. Умная установка помогает их поставить.' },
  { term: 'Подпись', description: 'Сертификат или ключ, подтверждающий автора приложения. Нужна для релиза и обновлений.' },
];
