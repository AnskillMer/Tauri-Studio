import React from 'react';
import { Keyboard } from 'lucide-react';
import { useStudio } from '../store';
import { Modal } from './ui';

interface ShortcutGroup {
  title: string;
  items: { keys: string[]; label: string }[];
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function mod(key: string): string[] {
  return [IS_MAC ? '⌘' : 'Ctrl', key];
}

const GROUPS: ShortcutGroup[] = [
  {
    title: 'Проект и файлы',
    items: [
      { keys: mod('S'), label: 'Сохранить проект в файл' },
      { keys: [IS_MAC ? '⇧' : 'Ctrl', IS_MAC ? '⌘' : 'Shift', 'S'], label: 'Сохранить как… (новый файл)' },
      { keys: mod('O'), label: 'Открыть проект из файла' },
      { keys: mod('K'), label: 'Универсальный поиск по проекту' },
      { keys: mod(','), label: 'Открыть или закрыть настройки (70 параметров)' },
      { keys: ['F5'], label: 'Открыть предпросмотр приложения' },
      { keys: [IS_MAC ? '⇧' : 'Ctrl', IS_MAC ? '⌘' : 'Shift', 'P'], label: 'Палитра команд (также F1)' },
    ],
  },
  {
    title: 'Правка',
    items: [
      { keys: mod('Z'), label: 'Отменить последнее действие' },
      { keys: [IS_MAC ? '⇧' : 'Ctrl', IS_MAC ? '⌘' : 'Shift', 'Z'], label: 'Повторить действие (также Ctrl+Y)' },
      { keys: mod('D'), label: 'Дублировать выбранные компоненты' },
      { keys: mod('C'), label: 'Копировать выбранные компоненты во внутренний буфер' },
      { keys: mod('X'), label: 'Вырезать выбранные компоненты во внутренний буфер' },
      { keys: mod('V'), label: 'Вставить компоненты из внутреннего буфера' },
      { keys: ['Delete'], label: 'Удалить выбранные компоненты (или Backspace)' },
    ],
  },
  {
    title: 'Конструктор (вид «Дизайн»)',
    items: [
      { keys: ['Shift', 'Клик'], label: 'Добавить компонент к выделению' },
      { keys: ['Стрелки'], label: 'Сдвинуть выделение на 1 px' },
      { keys: ['Shift', 'Стрелки'], label: 'Сдвинуть выделение на 10 px' },
      { keys: mod('G'), label: 'Сгруппировать выбранные компоненты' },
      { keys: [IS_MAC ? '⇧' : 'Ctrl', IS_MAC ? '⌘' : 'Shift', 'G'], label: 'Разгруппировать выбранную группу' },
      { keys: mod('A'), label: 'Выделить все компоненты активного экрана' },
      { keys: [IS_MAC ? '⌘' : 'Ctrl', 'Колесо'], label: 'Масштаб холста (25–200 %)' },
      { keys: ['Esc'], label: 'Снять выделение / отменить переименование' },
      { keys: ['ПКМ'], label: 'Контекстное меню компонента, фона холста или вкладки экрана' },
    ],
  },
  {
    title: 'Текстовый редактор и диалоги',
    items: [
      { keys: ['Enter'], label: 'Подтвердить значение поля; Shift+Enter — перенос строки в тексте' },
      { keys: [IS_MAC ? '⌘' : 'Ctrl', 'Enter'], label: 'Завершить многострочное редактирование (в редакторах кода — по кнопке)' },
      { keys: ['Esc'], label: 'Закрыть активное модальное окно' },
      { keys: ['Tab'], label: 'Переход по элементам интерфейса' },
    ],
  },
];

export default function ShortcutsModal() {
  const setUI = useStudio((state) => state.setUI);
  return (
    <Modal
      title="Горячие клавиши"
      subtitle={`Tauri Studio 0.2.2 · показаны сочетания для ${IS_MAC ? 'macOS (⌘)' : 'Windows/Linux (Ctrl)'}`}
      icon={<Keyboard size={17} />}
      size="lg"
      className="shortcuts-modal"
      onClose={() => setUI({ shortcutsOpen: false })}
      footer={
        <>
          <span className="modal-foot-note">Ctrl+S, Ctrl+O, Ctrl+K, Ctrl+, и Ctrl+Shift+P работают даже из поля ввода; остальные сочетания не срабатывают, когда фокус в поле, редакторе или открыт диалог.</span>
          <div className="modal-foot-actions">
            <button type="button" className="btn btn-primary" onClick={() => setUI({ shortcutsOpen: false })}>Понятно</button>
          </div>
        </>
      }
    >
      <div className="shortcuts-grid">
        {GROUPS.map((group) => (
          <section className="shortcut-group" key={group.title}>
            <h4>{group.title}</h4>
            <ul>
              {group.items.map((item) => (
                <li key={item.label}>
                  <span className="shortcut-keys">
                    {item.keys.map((key) => <kbd key={key}>{key}</kbd>)}
                  </span>
                  <span className="shortcut-label">{item.label}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}
