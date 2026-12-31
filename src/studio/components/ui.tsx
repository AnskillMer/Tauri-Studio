import React, { useEffect, useRef, type ReactNode } from 'react';
import * as Lucide from 'lucide-react';
import { X } from 'lucide-react';

const iconMap = Lucide as unknown as Record<string, Lucide.LucideIcon>;

export function DynamicIcon({ name, size = 16, className, strokeWidth = 1.8 }: { name: string; size?: number; className?: string; strokeWidth?: number }) {
  const Component = iconMap[name] ?? Lucide.Box;
  return <Component size={size} className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}

export function ToolButton({
  children,
  onClick,
  title,
  active = false,
  disabled = false,
  variant = 'default',
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  title?: string;
  active?: boolean;
  disabled?: boolean;
  variant?: 'default' | 'primary' | 'ghost' | 'danger';
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`btn btn-${variant} ${active ? 'is-active' : ''} ${className}`}
      onClick={onClick}
      title={title}
      disabled={disabled}
      aria-pressed={active || undefined}
    >
      {children}
    </button>
  );
}

export function IconButton({
  icon,
  title,
  onClick,
  active = false,
  disabled = false,
  danger = false,
  size = 16,
  className = '',
}: {
  icon: ReactNode;
  title: string;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
  disabled?: boolean;
  danger?: boolean;
  size?: number;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-btn ${active ? 'is-active' : ''} ${danger ? 'is-danger' : ''} ${className}`}
      title={title}
      aria-label={title}
      onClick={onClick}
      disabled={disabled}
      style={{ width: size + 16, height: size + 16 }}
    >
      {icon}
    </button>
  );
}

export function Modal({
  title,
  subtitle,
  icon,
  onClose,
  children,
  footer,
  size = 'md',
  className = '',
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  onClose?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  className?: string;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.(); }}>
      <div ref={dialogRef} className={`modal modal-${size} ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <div className="modal-title">
            {icon ? <span className="modal-icon">{icon}</span> : null}
            <div>
              <h2>{title}</h2>
              {subtitle ? <p>{subtitle}</p> : null}
            </div>
          </div>
          {onClose ? <IconButton icon={<X size={17} />} title="Закрыть (Esc)" onClick={onClose} /> : null}
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <footer className="modal-foot">{footer}</footer> : null}
      </div>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: { value: T; label: string; icon?: ReactNode; title?: string }[];
  onChange: (value: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={value === option.value ? 'is-active' : ''}
          onClick={() => onChange(option.value)}
          title={option.title ?? option.label}
        >
          {option.icon}
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Tip({ children }: { children: ReactNode }) {
  return <p className="hint-text">{children}</p>;
}
