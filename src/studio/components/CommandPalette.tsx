import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, Terminal } from 'lucide-react';
import { filterCommands, type PaletteCommand } from '../commands';

export default function CommandPalette({ commands, onClose }: { commands: PaletteCommand[]; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => filterCommands(commands, query), [commands, query]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    inputRef.current?.select();
    return () => {
      if (previous && document.contains(previous)) previous.focus();
    };
  }, []);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, commands]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const item = list.querySelector<HTMLElement>(`[data-command-index="${activeIndex}"]`);
    item?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, filtered]);

  const runCommand = (command: PaletteCommand | undefined) => {
    if (!command) return;
    onClose();
    // Defer so the palette unmounts before a command opens another modal.
    window.setTimeout(() => command.run(), 0);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (filtered.length) setActiveIndex((index) => (index + 1) % filtered.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (filtered.length) setActiveIndex((index) => (index - 1 + filtered.length) % filtered.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runCommand(filtered[activeIndex]);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      inputRef.current?.focus();
    }
  };

  return (
    <div
      className="command-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Палитра команд"
        onKeyDown={onKeyDown}
      >
        <div className="command-input-row">
          <Terminal size={16} />
          <input
            ref={inputRef}
            className="command-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Введите команду или раздел: блоки, runtime, сборка, тема…"
            aria-label="Поиск команды"
            aria-controls="command-list"
            aria-activedescendant={filtered[activeIndex] ? `command-${filtered[activeIndex].id}` : undefined}
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            spellCheck={false}
            autoComplete="off"
          />
          <kbd>Esc</kbd>
        </div>
        <div ref={listRef} id="command-list" className="command-list" role="listbox" aria-label="Команды">
          {filtered.length === 0 ? (
            <div className="command-empty">
              <Search size={20} />
              <strong>Команда не найдена</strong>
              <span>Попробуйте другое слово: «экран», «код», «блоки», «настройки».</span>
            </div>
          ) : null}
          {filtered.map((command, index) => (
            <button
              key={command.id}
              id={`command-${command.id}`}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              data-command-index={index}
              data-command-id={command.id}
              className={`command-item ${index === activeIndex ? 'is-active' : ''}`}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => runCommand(command)}
            >
              <span className="command-category">{command.category}</span>
              <span className="command-text">
                <strong>{command.title}</strong>
                {command.subtitle ? <small>{command.subtitle}</small> : null}
              </span>
              {command.shortcut ? <span className="command-shortcut">{command.shortcut}</span> : <CornerDownLeft size={13} className="command-enter" />}
            </button>
          ))}
        </div>
        <div className="command-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> выбор</span>
          <span><kbd>Enter</kbd> выполнить</span>
          <span><kbd>Esc</kbd> закрыть</span>
          <span className="command-count">{filtered.length} из {commands.length}</span>
        </div>
      </div>
    </div>
  );
}
