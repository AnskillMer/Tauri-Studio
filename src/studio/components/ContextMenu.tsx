import React, { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type ContextMenuEntry =
  | {
      label: string;
      icon?: ReactNode;
      shortcut?: string;
      disabled?: boolean;
      danger?: boolean;
      checked?: boolean;
      onSelect: () => void;
    }
  | { separator: true };

export interface ContextMenuRequest {
  x: number;
  y: number;
  title?: string;
  entries: ContextMenuEntry[];
}

const MENU_MARGIN = 8;

/**
 * Floating context menu rendered in a portal at the pointer position.
 * Clamps/flips inside the viewport, closes on Escape, outside pointerdown,
 * scroll outside the menu, resize, blur or another context menu request, and
 * supports ArrowUp / ArrowDown / Enter navigation.
 */
export function ContextMenu({ request, onClose }: { request: ContextMenuRequest; onClose: () => void }) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>({ left: request.x, top: request.y });
  const [activeIndex, setActiveIndex] = useState(-1);

  const actionable = request.entries
    .map((entry, index) => ('separator' in entry || entry.disabled ? -1 : index))
    .filter((index) => index >= 0);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const rect = menu.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    let left = request.x;
    let top = request.y;
    if (left + rect.width + MENU_MARGIN > viewportW) left = Math.max(MENU_MARGIN, request.x - rect.width);
    if (top + rect.height + MENU_MARGIN > viewportH) top = Math.max(MENU_MARGIN, request.y - rect.height);
    setPosition({ left, top });
    // Focus the menu so keyboard navigation works without stealing pointer clicks.
    menu.focus({ preventScroll: true });
  }, [request]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!actionable.length) return;
        const current = actionable.indexOf(activeIndex);
        const next = event.key === 'ArrowDown'
          ? actionable[(current + 1) % actionable.length]
          : actionable[(current - 1 + actionable.length) % actionable.length];
        setActiveIndex(next);
        return;
      }
      if (event.key === 'Enter' && activeIndex >= 0) {
        event.preventDefault();
        const entry = request.entries[activeIndex];
        if (entry && !('separator' in entry) && !entry.disabled) {
          onClose();
          entry.onSelect();
        }
      }
    };
    const onDismiss = () => onClose();
    const onScroll = (event: Event) => {
      // Прокрутка самого меню (длинные списки пунктов) не должна его закрывать.
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      onClose();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onDismiss);
    window.addEventListener('blur', onDismiss);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('contextmenu', onDismiss, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onDismiss);
      window.removeEventListener('blur', onDismiss);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('contextmenu', onDismiss, true);
    };
  }, [actionable, activeIndex, onClose, request.entries]);

  return createPortal(
    <div
      ref={menuRef}
      className="ctx-menu"
      role="menu"
      aria-label={request.title ?? 'Контекстное меню'}
      tabIndex={-1}
      style={{ left: position.left, top: position.top }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {request.title ? <div className="ctx-menu-title">{request.title}</div> : null}
      {request.entries.map((entry, index) => {
        if ('separator' in entry) return <div key={`sep-${index}`} className="ctx-menu-separator" role="separator" />;
        return (
          <button
            key={`${entry.label}-${index}`}
            type="button"
            role="menuitem"
            className={`ctx-menu-item ${entry.danger ? 'is-danger' : ''} ${entry.checked ? 'is-checked' : ''} ${activeIndex === index ? 'is-active' : ''}`}
            disabled={entry.disabled}
            onMouseEnter={() => { if (!entry.disabled) setActiveIndex(index); }}
            onMouseLeave={() => { if (activeIndex === index) setActiveIndex(-1); }}
            onClick={() => {
              onClose();
              entry.onSelect();
            }}
          >
            <span className="ctx-menu-icon">{entry.checked ? '✓' : entry.icon ?? null}</span>
            <span className="ctx-menu-label">{entry.label}</span>
            {entry.shortcut ? <span className="ctx-menu-shortcut">{entry.shortcut}</span> : null}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
