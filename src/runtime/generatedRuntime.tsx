/**
 * Tauri Studio runtime.
 *
 * This file is intentionally self-contained (only React and lucide-react are
 * imported) because its source is copied verbatim into every generated
 * application. The IDE preview imports `GeneratedApp` directly, so preview and
 * production builds share the exact same rendering and event engine.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { icons as LUCIDE_ICONS, House as LUCIDE_HOUSE, TriangleAlert as LUCIDE_TRIANGLE_ALERT, type LucideIcon } from 'lucide-react';

type Fill = { type: string; color: string; stops?: { id?: string; color: string; position: number }[]; angle?: number };
export type AnyNode = { id: string; kind: string; name: string; parentId?: string | null; props: Record<string, any>; extra?: Record<string, any>; [key: string]: any };
export type AnyScreen = { id: string; name: string; type?: string; background?: Fill; nodes: AnyNode[]; [key: string]: any };
export type AnyProject = {
  name?: string;
  target?: 'desktop' | 'mobile';
  screens: AnyScreen[];
  startScreenId?: string;
  resources?: any[];
  variables?: { name: string; type: string; initial: any; [key: string]: any }[];
  logic?: any[];
  logicGraph?: { nodes?: any[]; wires?: any[] };
  extensions?: { id?: string; components?: { kind: string; baseKind?: string; [key: string]: any }[]; [key: string]: any }[];
  settings?: { desktop?: { width: number; height: number; [key: string]: any }; mobile?: { width: number; height: number; [key: string]: any }; customCss?: string; [key: string]: any };
  /** Дополнительные поля документа проекта (format, version, id, timestamps…). */
  [key: string]: any;
};

/** Built-in renderable kinds. Extension components are rendered through their base kind. */
const BUILTIN_RENDER_KINDS = new Set([
  'Button', 'Badge', 'Label', 'Text', 'Icon', 'Image', 'Avatar', 'Divider', 'Input', 'TextArea', 'Checkbox', 'RadioButton',
  'Switch', 'Slider', 'ProgressBar', 'Dropdown', 'Rating', 'Form', 'Card', 'Tabs', 'Menu', 'NavigationBar', 'Breadcrumbs',
  'Stepper', 'Accordion', 'Dialog', 'List', 'Table', 'DataGrid', 'Chart', 'PieChart', 'Calendar', 'Video', 'Audio',
]);

/** Finds an extension component definition by its kind. */
function findExtensionComponent(project: AnyProject, kind: string): any | null {
  for (const extension of project.extensions ?? []) {
    for (const component of extension.components ?? []) {
      if (component && component.kind === kind) return component;
    }
  }
  return null;
}

/** Extension components store their own kind; rendering follows the declared base kind. */
function resolveKind(project: AnyProject, kind: string): string {
  if (BUILTIN_RENDER_KINDS.has(kind)) return kind;
  const component = findExtensionComponent(project, kind);
  if (component && component.baseKind && BUILTIN_RENDER_KINDS.has(component.baseKind)) return component.baseKind;
  return kind;
}

export interface RuntimeSnapshot {
  texts: Record<string, string>;
  visibility: Record<string, boolean>;
  values: Record<string, any>;
  overrides: Record<string, Record<string, any>>;
}

type RuntimeEventType = 'onClick' | 'onHover' | 'onChange';
type RuntimeEventHandler = (type: RuntimeEventType, nodeId: string, value?: unknown) => void;

const clampNumber = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

function stopsOf(fill: Fill | undefined, fallbackA: string, fallbackB: string): { color: string; position: number }[] {
  if (fill?.stops && fill.stops.length >= 2) return fill.stops;
  return [
    { color: fill?.color || fallbackA, position: 0 },
    { color: fallbackB, position: 100 },
  ];
}

export function fillToCss(fill: Fill | undefined, fallback = 'transparent'): string {
  if (!fill || fill.type === 'none') return 'transparent';
  if (fill.type === 'linear') {
    return `linear-gradient(${fill.angle ?? 135}deg, ${stopsOf(fill, '#7c6cff', '#22d3ee').map((stop) => `${stop.color} ${clampNumber(stop.position, 0, 100)}%`).join(', ')})`;
  }
  if (fill.type === 'radial') {
    return `radial-gradient(circle at 50% 50%, ${stopsOf(fill, '#7c6cff', '#22d3ee').map((stop) => `${stop.color} ${clampNumber(stop.position, 0, 100)}%`).join(', ')})`;
  }
  return fill.color || fallback;
}

function shadowCss(p: Record<string, any>): string {
  const parts: string[] = [];
  if (p.shadow?.enabled) {
    parts.push(`${p.shadow.inset ? 'inset ' : ''}${p.shadow.x ?? 0}px ${p.shadow.y ?? 0}px ${p.shadow.blur ?? 0}px ${p.shadow.spread ?? 0}px ${p.shadow.color ?? '#00000066'}`);
  }
  if (p.glow?.enabled) parts.push(`0 0 ${p.glow.blur ?? 20}px ${p.glow.color ?? '#7c6cff'}`);
  return parts.length ? parts.join(', ') : 'none';
}

function borderCss(p: Record<string, any>): string | undefined {
  const border = p.border;
  if (!border) return undefined;
  const style = border.style ?? 'solid';
  if (border.useSides) {
    const top = border.top ? `${border.top}px ${style} ${border.color}` : 'none';
    const right = border.right ? `${border.right}px ${style} ${border.color}` : 'none';
    const bottom = border.bottom ? `${border.bottom}px ${style} ${border.color}` : 'none';
    const left = border.left ? `${border.left}px ${style} ${border.color}` : 'none';
    return `${top}|${right}|${bottom}|${left}`;
  }
  return border.width > 0 ? `${border.width}px ${style} ${border.color}` : undefined;
}

function applyBorder(style: CSSProperties, p: Record<string, any>): void {
  const css = borderCss(p);
  if (!css) return;
  if (css.includes('|')) {
    const [top, right, bottom, left] = css.split('|');
    style.borderTop = top;
    style.borderRight = right;
    style.borderBottom = bottom;
    style.borderLeft = left;
  } else {
    style.border = css;
  }
}

function overrideValue(runtime: RuntimeSnapshot | undefined, nodeId: string, key: string): any {
  return runtime?.overrides?.[nodeId]?.[key];
}

/** Computes the outer box style of a node. The same routine drives the canvas and preview. */
export function runtimeNodeStyle(node: AnyNode, runtime?: RuntimeSnapshot): CSSProperties {
  const p = node.props;
  const override = (key: string, fallback: any) => overrideValue(runtime, node.id, key) ?? fallback;
  const fill = p.fill ?? { type: 'solid', color: 'transparent' };
  const fillColor = override('fillColor', null);
  const isProgress = node.kind === 'ProgressBar';
  const background = isProgress ? '#1a2036' : fillColor ? fillColor : fillToCss(fill);
  const style: CSSProperties = {
    position: 'absolute',
    left: override('x', p.x ?? 0),
    top: override('y', p.y ?? 0),
    width: override('width', p.width ?? 100),
    height: override('height', p.height ?? 40),
    borderRadius: `${p.radius?.topLeft ?? 0}px ${p.radius?.topRight ?? 0}px ${p.radius?.bottomRight ?? 0}px ${p.radius?.bottomLeft ?? 0}px`,
    background,
    color: p.typography?.color ?? '#f4f5fb',
    opacity: clampNumber(p.opacity ?? 100, 0, 100) / 100,
    boxSizing: 'border-box',
    overflow: p.overflow === 'visible' ? 'visible' : 'hidden',
    display: 'flex',
    alignItems: p.typography?.verticalAlign === 'top' ? 'flex-start' : p.typography?.verticalAlign === 'bottom' ? 'flex-end' : 'center',
    justifyContent: p.typography?.textAlign === 'center' ? 'center' : p.typography?.textAlign === 'right' ? 'flex-end' : 'flex-start',
    padding: `${p.padding?.top ?? 0}px ${p.padding?.right ?? 0}px ${p.padding?.bottom ?? 0}px ${p.padding?.left ?? 0}px`,
    transform: `rotate(${override('rotation', p.rotation ?? 0)}deg) scale(${p.scaleX ?? 1}, ${p.scaleY ?? 1})`,
    transformOrigin: 'center center',
    boxShadow: shadowCss(p),
    filter: p.blur ? `blur(${p.blur}px)` : undefined,
    fontFamily: p.typography?.fontFamily ?? 'Inter, system-ui, sans-serif',
    fontSize: p.typography?.fontSize ?? 14,
    fontWeight: p.typography?.fontWeight ?? 500,
    fontStyle: p.typography?.italic ? 'italic' : 'normal',
    textDecoration: p.typography?.underline ? 'underline' : 'none',
    textTransform: p.typography?.uppercase ? 'uppercase' : 'none',
    lineHeight: p.typography?.lineHeight ?? 1.4,
    letterSpacing: `${p.typography?.letterSpacing ?? 0}px`,
    textAlign: p.typography?.textAlign ?? 'left',
    cursor: 'default',
  };
  applyBorder(style, p);
  return style;
}

const ICON_GLYPHS: Record<string, string> = {
  Sparkles: '✦', Star: '★', Heart: '♥', Home: '⌂', Settings: '⚙', Search: '⌕', User: '●', Bell: '🔔', Check: '✓', X: '✕', Plus: '+', ArrowRight: '→', Play: '▶', Pause: 'Ⅱ', Download: '↓', Upload: '↑', Folder: '▱', Mail: '✉', Lock: '▣', Calendar: '▦', Camera: '◉', Music: '♫', Globe: '◎', Zap: 'ϟ', ShoppingCart: '▤', Trash2: '⌫', Info: 'i', AlertTriangle: '!',
};

/**
 * Every Lucide icon keyed by its PascalCase name. The `icons` export contains
 * canonical names only, so legacy aliases used by older projects are added
 * explicitly (Home → House, AlertTriangle → TriangleAlert).
 */
const LUCIDE_ALL_ICONS: Record<string, LucideIcon> = {
  Home: LUCIDE_HOUSE,
  AlertTriangle: LUCIDE_TRIANGLE_ALERT,
  ...LUCIDE_ICONS,
};
const LUCIDE_BY_LOWER_CASE: Record<string, string> = {};
const LUCIDE_BY_COMPACT: Record<string, string> = {};
for (const name of Object.keys(LUCIDE_ALL_ICONS)) {
  const lower = name.toLowerCase();
  LUCIDE_BY_LOWER_CASE[lower] = name;
  LUCIDE_BY_COMPACT[lower.replace(/[\s_-]+/g, '')] = name;
}

/**
 * Resolves a user-typed icon name (`Sparkles`, `sparkles`, `arrow-right`,
 * `arrow_right`, `Arrow Right`) to the canonical Lucide icon name.
 */
export function resolveLucideIconName(input: unknown): string | undefined {
  const raw = String(input ?? '').trim();
  if (!raw) return undefined;
  if (Object.prototype.hasOwnProperty.call(LUCIDE_ALL_ICONS, raw)) return raw;
  const lower = raw.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(LUCIDE_BY_LOWER_CASE, lower)) return LUCIDE_BY_LOWER_CASE[lower];
  const compact = lower.replace(/[\s_-]+/g, '');
  if (Object.prototype.hasOwnProperty.call(LUCIDE_BY_COMPACT, compact)) return LUCIDE_BY_COMPACT[compact];
  return undefined;
}

/** Returns the Lucide React component for a user-typed icon name, if it exists. */
export function lucideIconFor(input: unknown): LucideIcon | undefined {
  const name = resolveLucideIconName(input);
  return name ? LUCIDE_ALL_ICONS[name] : undefined;
}

/** All canonical Lucide icon names, sorted alphabetically. */
export function lucideIconNames(): string[] {
  return Object.keys(LUCIDE_ICONS).sort((a, b) => a.localeCompare(b));
}

function paletteColor(index: number, options?: string[]): string {
  const fallback = ['#7c6cff', '#22d3ee', '#f59e0b', '#f472b6', '#34d399', '#fb7185'];
  return options?.[index % options.length] || fallback[index % fallback.length];
}

function resourceUrl(project: AnyProject, resourceId: string, src?: string): string {
  const resource = project.resources?.find((item) => item.id === resourceId);
  return resource?.dataUrl || src || '';
}

function formatValueText(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}

type RuntimeAdapters = Record<string, React.ComponentType<Record<string, any>>>;

interface NodePropsRuntime {
  project: AnyProject;
  node: AnyNode;
  runtime?: RuntimeSnapshot;
  interactive?: boolean;
  onEvent?: RuntimeEventHandler;
  /** External adapter components generated for this project (src/adapters.tsx). */
  adapters?: RuntimeAdapters;
}

/** Renders one scene node. Used by GeneratedApp and by the visual designer canvas. */
export function RuntimeNode({ project, node, runtime, interactive = false, onEvent, adapters }: NodePropsRuntime): React.ReactElement | null {
  // Extra fields of extension components are stored in `extra`; they act as
  // additional props of the component's base kind.
  const p = node.extra ? { ...node.props, ...node.extra } : node.props;
  const extensionComponent = findExtensionComponent(project, node.kind);
  const externalExport: string | null = extensionComponent && extensionComponent.adapterRenderer && typeof extensionComponent.adapterExport === 'string' && extensionComponent.adapterExport
    ? extensionComponent.adapterExport
    : null;
  const kind = externalExport
    ? (extensionComponent?.baseKind && BUILTIN_RENDER_KINDS.has(extensionComponent.baseKind) ? extensionComponent.baseKind : 'Container')
    : resolveKind(project, node.kind);
  const style = runtimeNodeStyle({ ...node, kind, props: p }, runtime);
  const override = (key: string, fallback: any) => overrideValue(runtime, node.id, key) ?? fallback;
  const text = runtime?.texts?.[node.id] ?? p.text ?? '';
  const rawValue = runtime?.values?.[node.id] ?? p.value ?? '';
  const checked = typeof rawValue === 'boolean' ? rawValue : Boolean(p.checked);
  const disabled = !interactive || p.disabled === true;
  const emit = (type: RuntimeEventType, value?: unknown) => {
    if (interactive) onEvent?.(type, node.id, value);
  };
  const fireClick = () => emit('onClick');

  const handlers: React.HTMLAttributes<HTMLDivElement> = interactive
    ? {
        onClick: fireClick,
        onMouseEnter: () => emit('onHover'),
        role: ['Button', 'Checkbox', 'Switch', 'RadioButton', 'Tabs', 'Menu', 'List', 'Accordion', 'Rating', 'NavigationBar', 'Dialog'].includes(kind) ? 'button' : undefined,
        tabIndex: ['Button', 'Checkbox', 'Switch', 'RadioButton'].includes(kind) ? 0 : undefined,
        onKeyDown: (event) => {
          if ((event.key === 'Enter' || event.key === ' ') && ['Button', 'Checkbox', 'Switch', 'RadioButton'].includes(kind)) {
            event.preventDefault();
            fireClick();
          }
        },
      }
    : {};
  if (interactive && ['Button', 'Checkbox', 'Switch', 'RadioButton', 'Tabs', 'Menu', 'List', 'Accordion', 'Rating', 'NavigationBar', 'Dialog'].includes(kind)) {
    style.cursor = 'pointer';
  }

  let content: React.ReactNode = null;
  const full: CSSProperties = { width: '100%', height: '100%', minWidth: 0, minHeight: 0, font: 'inherit', color: 'inherit', letterSpacing: 'inherit', lineHeight: 'inherit' };

  switch (kind) {
    case 'Button':
    case 'Badge':
      content = <span style={{ width: '100%', textAlign: 'inherit', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{text}</span>;
      break;
    case 'Label':
      content = <span style={{ width: '100%', whiteSpace: 'pre-wrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{text}</span>;
      break;
    case 'Text': {
      const headingStyle: CSSProperties = { margin: 0, font: 'inherit', letterSpacing: 'inherit', lineHeight: 'inherit', width: '100%' };
      const level = p.level === 'h1' || p.level === 'h3' ? p.level : 'h2';
      content = level === 'h1' ? <h1 style={headingStyle}>{text}</h1> : level === 'h3' ? <h3 style={headingStyle}>{text}</h3> : <h2 style={headingStyle}>{text}</h2>;
      break;
    }
    case 'Icon': {
      const IconComponent = lucideIconFor(p.iconName);
      content = IconComponent ? (
        <IconComponent aria-hidden="true" strokeWidth={1.8} style={{ width: 'min(75%, 48px)', height: 'min(75%, 48px)', flex: 'none', display: 'block' }} />
      ) : (
        <span aria-hidden="true" style={{ fontSize: 'min(75%, 48px)', lineHeight: 1, color: p.typography?.color }}>{ICON_GLYPHS[p.iconName] ?? '✦'}</span>
      );
      break;
    }
    case 'Image': {
      const url = resourceUrl(project, p.resourceId, p.src);
      content = url ? (
        <img src={url} alt={p.alt || 'Изображение'} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, color: '#7f88ad', fontSize: 11 }}>
          <span style={{ fontSize: 26 }}>▧</span>
          <span>Добавьте изображение в ресурсах</span>
        </div>
      );
      break;
    }
    case 'Avatar': {
      const url = resourceUrl(project, p.resourceId, '');
      content = url ? <img src={url} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontWeight: 'inherit', fontSize: 'inherit' }}>{text || 'TS'}</span>;
      break;
    }
    case 'Divider':
      content = null;
      break;
    case 'Input':
      content = (
        <input
          aria-label={node.name}
          value={formatValueText(rawValue)}
          placeholder={p.placeholder || 'Введите значение'}
          disabled={disabled}
          onChange={(event) => emit('onChange', event.target.value)}
          style={{ ...full, background: 'transparent', border: 0, outline: 'none', color: 'inherit', opacity: disabled ? 1 : undefined }}
        />
      );
      break;
    case 'TextArea':
      content = (
        <textarea
          aria-label={node.name}
          value={formatValueText(rawValue)}
          placeholder={p.placeholder || 'Введите сообщение…'}
          disabled={disabled}
          onChange={(event) => emit('onChange', event.target.value)}
          style={{ ...full, background: 'transparent', border: 0, outline: 'none', resize: 'none', color: 'inherit', padding: 0 }}
        />
      );
      break;
    case 'Checkbox':
      content = (
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', opacity: p.disabled ? 0.5 : 1 }}>
          <span style={{ width: 18, height: 18, flex: 'none', borderRadius: 5, border: `1.5px solid ${checked ? '#7c6cff' : '#566080'}`, background: checked ? '#7c6cff' : 'transparent', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 13, fontWeight: 800 }}>{checked ? '✓' : ''}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</span>
        </span>
      );
      break;
    case 'RadioButton':
      content = (
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', opacity: p.disabled ? 0.5 : 1 }}>
          <span style={{ width: 18, height: 18, flex: 'none', borderRadius: '50%', border: `1.5px solid ${checked ? '#7c6cff' : '#566080'}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            {checked ? <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#7c6cff', display: 'block' }} /> : null}
          </span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</span>
        </span>
      );
      break;
    case 'Switch':
      content = (
        <span style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', opacity: p.disabled ? 0.5 : 1 }}>
          <span style={{ width: 40, height: 23, flex: 'none', borderRadius: 20, background: checked ? '#7c6cff' : '#313850', display: 'inline-flex', alignItems: 'center', justifyContent: checked ? 'flex-end' : 'flex-start', padding: 3, boxSizing: 'border-box', transition: 'background .15s' }}>
            <span style={{ width: 17, height: 17, borderRadius: '50%', background: '#fff', display: 'block', boxShadow: '0 1px 3px #0006' }} />
          </span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</span>
        </span>
      );
      break;
    case 'Slider': {
      const value = Number(rawValue) || 0;
      content = (
        <input
          aria-label={node.name}
          type="range"
          min={p.min ?? 0}
          max={p.max ?? 100}
          step={p.step ?? 1}
          value={value}
          disabled={disabled}
          onChange={(event) => emit('onChange', Number(event.target.value))}
          style={{ ...full, accentColor: '#7c6cff', height: 22, margin: 0, cursor: disabled ? 'default' : 'pointer' }}
        />
      );
      break;
    }
    case 'ProgressBar': {
      const min = p.min ?? 0;
      const max = Math.max(min + 0.0001, p.max ?? 100);
      const percent = clampNumber(((Number(rawValue) || 0) - min) / (max - min), 0, 1) * 100;
      const colors = stopsOf(p.fill, '#7c6cff', '#22d3ee');
      content = (
        <span style={{ width: '100%', height: '100%', display: 'block', position: 'relative' }}>
          <span style={{ display: 'block', height: '100%', width: `${percent}%`, borderRadius: 'inherit', background: `linear-gradient(90deg, ${colors.map((stop) => stop.color).join(', ')})`, transition: 'width .25s' }} />
        </span>
      );
      break;
    }
    case 'Dropdown': {
      const options = p.options?.length ? p.options : ['Вариант 1'];
      content = (
        <select
          aria-label={node.name}
          value={formatValueText(rawValue) || options[0]}
          disabled={disabled}
          onChange={(event) => emit('onChange', event.target.value)}
          style={{ ...full, border: 0, outline: 'none', background: 'transparent', color: 'inherit', appearance: 'auto' }}
        >
          {options.map((option: string, index: number) => (
            <option key={`${option}-${index}`} value={option} style={{ background: '#171b2d', color: '#f4f5fb' }}>
              {option}
            </option>
          ))}
        </select>
      );
      break;
    }
    case 'Rating': {
      const max = Math.max(1, Math.min(10, Number(p.max) || 5));
      const value = clampNumber(Number(rawValue) || 0, 0, max);
      content = (
        <span style={{ display: 'flex', gap: 2, width: '100%', justifyContent: 'inherit' }}>
          {Array.from({ length: max }, (_, index) => (
            <button
              key={index}
              type="button"
              aria-label={`Оценка ${index + 1}`}
              disabled={disabled}
              onClick={(event) => {
                event.stopPropagation();
                emit('onChange', index + 1);
                emit('onClick');
              }}
              style={{ background: 'none', border: 0, padding: 0, font: 'inherit', cursor: disabled ? 'default' : 'pointer', color: index < value ? '#fbbf24' : '#3a4260', lineHeight: 1 }}
            >
              ★
            </button>
          ))}
        </span>
      );
      break;
    }
    case 'Form': {
      const fields: string[] = p.items?.length ? p.items : ['Поле'];
      const buttonText = p.options?.[0] || 'Отправить';
      let stored: Record<string, string> = {};
      try {
        stored = JSON.parse(formatValueText(rawValue) || '{}');
      } catch {
        stored = {};
      }
      content = (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', gap: 9, overflow: 'auto' }}>
          <strong style={{ fontSize: 'inherit', fontWeight: 'inherit' }}>{text || 'Форма'}</strong>
          {fields.map((field, index) => (
            <label key={`${field}-${index}`} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: '#9aa2c5', fontWeight: 500 }}>
              {field}
              <input
                value={stored[String(index)] ?? ''}
                disabled={!interactive}
                onChange={(event) => emit('onChange', { ...stored, [String(index)]: event.target.value, __index: index })}
                placeholder={`Введите: ${field}`}
                style={{ height: 34, borderRadius: 8, border: '1px solid #343b58', background: '#0f1322', color: '#f4f5fb', padding: '0 10px', outline: 'none', fontSize: 13, fontWeight: 400 }}
              />
            </label>
          ))}
          <span style={{ marginTop: 'auto', alignSelf: 'flex-start', padding: '9px 16px', borderRadius: 10, background: 'linear-gradient(135deg,#7c6cff,#4f8cff)', color: '#fff', fontWeight: 700, fontSize: 13 }}>{buttonText}</span>
        </div>
      );
      break;
    }
    case 'Card':
      content = (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', gap: 10, overflow: 'hidden' }}>
          {text ? <strong style={{ fontSize: 'inherit', fontWeight: 'inherit' }}>{text}</strong> : null}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 13, fontWeight: 400, color: '#a6accd', lineHeight: 1.4 }}>
            {(p.items ?? []).map((item: string, index: number) => (
              <span key={index} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                <span style={{ color: '#8f82ff', flex: 'none' }}>•</span>
                <span>{item}</span>
              </span>
            ))}
          </div>
        </div>
      );
      break;
    case 'Tabs': {
      const items: string[] = p.items?.length ? p.items : ['Вкладка 1'];
      const active = clampNumber(Number(rawValue) || Number(p.activeIndex) || 0, 0, items.length - 1);
      content = (
        <div style={{ display: 'flex', width: '100%', height: '100%', gap: 4, alignItems: 'center' }}>
          {items.map((item, index) => (
            <button
              key={`${item}-${index}`}
              type="button"
              disabled={!interactive}
              onClick={(event) => {
                event.stopPropagation();
                emit('onChange', index);
                emit('onClick');
              }}
              style={{ flex: 1, height: '100%', minWidth: 0, borderRadius: 8, border: 0, background: index === active ? '#7c6cff' : 'transparent', color: index === active ? '#fff' : '#9199bd', font: 'inherit', cursor: interactive ? 'pointer' : 'default', padding: '0 8px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {item}
            </button>
          ))}
        </div>
      );
      break;
    }
    case 'Menu': {
      const items: string[] = p.items?.length ? p.items : ['Пункт 1'];
      const active = clampNumber(Number(rawValue) || Number(p.activeIndex) || 0, 0, items.length - 1);
      content = (
        <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', gap: 3, overflow: 'auto' }}>
          {items.map((item, index) => (
            <button
              key={`${item}-${index}`}
              type="button"
              disabled={!interactive}
              onClick={(event) => {
                event.stopPropagation();
                emit('onChange', index);
                emit('onClick');
              }}
              style={{ textAlign: 'left', padding: '8px 10px', borderRadius: 8, border: 0, background: index === active ? '#262b47' : 'transparent', color: index === active ? '#fff' : '#aab1d0', font: 'inherit', cursor: interactive ? 'pointer' : 'default', display: 'flex', alignItems: 'center', gap: 8 }}
            >
              <span style={{ width: 3, height: 14, borderRadius: 2, background: index === active ? '#8f82ff' : 'transparent' }} />
              {item}
            </button>
          ))}
        </div>
      );
      break;
    }
    case 'NavigationBar': {
      const items: string[] = p.items ?? [];
      const active = clampNumber(Number(rawValue) || Number(p.activeIndex) || 0, 0, Math.max(0, items.length - 1));
      content = (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, width: '100%', height: '100%' }}>
          <strong style={{ fontSize: 'inherit', fontWeight: 800, marginRight: 8, whiteSpace: 'nowrap' }}>{text || 'Бренд'}</strong>
          <div style={{ display: 'flex', gap: 4, marginLeft: 'auto', overflow: 'auto' }}>
            {items.map((item, index) => (
              <button
                key={`${item}-${index}`}
                type="button"
                disabled={!interactive}
                onClick={(event) => {
                  event.stopPropagation();
                  emit('onChange', index);
                  emit('onClick');
                }}
                style={{ border: 0, background: index === active ? '#262b47' : 'transparent', color: index === active ? '#fff' : '#aab1d0', borderRadius: 8, padding: '7px 11px', font: 'inherit', fontWeight: 500, fontSize: 12, whiteSpace: 'nowrap', cursor: interactive ? 'pointer' : 'default' }}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      );
      break;
    }
    case 'Breadcrumbs':
      content = (
        <span style={{ display: 'flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap', overflow: 'hidden', width: '100%' }}>
          {(p.items ?? []).map((item: string, index: number, all: string[]) => (
            <React.Fragment key={`${item}-${index}`}>
              <span style={{ color: index === all.length - 1 ? '#f4f5fb' : 'inherit' }}>{item}</span>
              {index < all.length - 1 ? <span style={{ opacity: 0.5 }}>›</span> : null}
            </React.Fragment>
          ))}
        </span>
      );
      break;
    case 'Stepper': {
      const items: string[] = p.items?.length ? p.items : ['Шаг 1'];
      const active = clampNumber(Number(rawValue) || Number(p.activeIndex) || 0, 0, items.length - 1);
      content = (
        <div style={{ display: 'flex', width: '100%', height: '100%', alignItems: 'center', gap: 6 }}>
          {items.map((item, index) => (
            <React.Fragment key={`${item}-${index}`}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 7, color: index <= active ? '#f4f5fb' : '#6f7797', whiteSpace: 'nowrap' }}>
                <span style={{ width: 24, height: 24, borderRadius: '50%', background: index === active ? '#7c6cff' : index < active ? '#2a3152' : 'transparent', border: `1px solid ${index <= active ? '#7c6cff' : '#3a4260'}`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, flex: 'none' }}>{index < active ? '✓' : index + 1}</span>
                <span style={{ fontSize: 'inherit' }}>{item}</span>
              </span>
              {index < items.length - 1 ? <span style={{ flex: 1, height: 1, minWidth: 10, background: index < active ? '#7c6cff' : '#343b58' }} /> : null}
            </React.Fragment>
          ))}
        </div>
      );
      break;
    }
    case 'Accordion': {
      const items: string[] = p.items ?? [];
      const rows: string[][] = p.rows ?? [];
      const active = rawValue === -1 ? -1 : clampNumber(Number(rawValue ?? p.activeIndex ?? 0), 0, Math.max(0, items.length - 1));
      content = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%', height: '100%', overflow: 'auto' }}>
          {items.map((item, index) => (
            <div key={`${item}-${index}`} style={{ borderBottom: index < items.length - 1 ? '1px solid #252d47' : 'none', paddingBottom: 4 }}>
              <button
                type="button"
                disabled={!interactive}
                onClick={(event) => {
                  event.stopPropagation();
                  emit('onChange', active === index ? -1 : index);
                  emit('onClick');
                }}
                style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 8, background: 'transparent', border: 0, color: 'inherit', font: 'inherit', padding: '7px 4px', textAlign: 'left', cursor: interactive ? 'pointer' : 'default' }}
              >
                <span>{item}</span>
                <span style={{ opacity: 0.6 }}>{active === index ? '−' : '+'}</span>
              </button>
              {active === index ? <div style={{ padding: '2px 4px 8px', fontSize: 12, fontWeight: 400, color: '#9aa2c5', lineHeight: 1.5 }}>{rows[index]?.[0] ?? ''}</div> : null}
            </div>
          ))}
        </div>
      );
      break;
    }
    case 'Dialog': {
      const items: string[] = p.items ?? [];
      content = (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', gap: 10, fontWeight: 400, fontSize: 13, color: '#aab1d0' }}>
          <strong style={{ fontSize: 'inherit', fontWeight: 800, color: '#f4f5fb' }}>{text || 'Диалог'}</strong>
          <span style={{ lineHeight: 1.5, flex: 1 }}>{items[0] ?? ''}</span>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            {[items[1] || 'Отмена', items[2] || 'OK'].map((label, index) => (
              <button
                key={index}
                type="button"
                disabled={!interactive}
                onClick={(event) => {
                  event.stopPropagation();
                  emit('onChange', index === 1 ? 'confirm' : 'cancel');
                  emit('onClick');
                }}
                style={{ border: index === 1 ? 0 : '1px solid #3a4260', background: index === 1 ? '#7c6cff' : 'transparent', color: index === 1 ? '#fff' : '#c5cbe6', borderRadius: 8, padding: '7px 14px', font: 'inherit', fontWeight: 600, cursor: interactive ? 'pointer' : 'default' }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      );
      break;
    }
    case 'List': {
      const items: string[] = p.items ?? [];
      const active = clampNumber(Number(rawValue) || Number(p.activeIndex) || 0, 0, Math.max(0, items.length - 1));
      content = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, width: '100%', height: '100%', overflow: 'auto' }}>
          {items.map((item, index) => (
            <button
              key={`${item}-${index}`}
              type="button"
              disabled={!interactive}
              onClick={(event) => {
                event.stopPropagation();
                emit('onChange', index);
                emit('onClick');
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 9, border: 0, borderRadius: 8, background: index === active ? '#232946' : 'transparent', color: index === active ? '#fff' : '#aab1d0', padding: '8px 10px', font: 'inherit', textAlign: 'left', cursor: interactive ? 'pointer' : 'default' }}
            >
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: index === active ? '#8f82ff' : '#485174', flex: 'none' }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item}</span>
            </button>
          ))}
        </div>
      );
      break;
    }
    case 'Table':
    case 'DataGrid': {
      const columns: string[] = p.columns ?? [];
      const rows: string[][] = p.rows ?? [];
      const dense = kind === 'DataGrid';
      content = (
        <div style={{ width: '100%', height: '100%', overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', fontSize: dense ? 12 : 13 }}>
            <thead>
              <tr>
                {columns.map((column, index) => (
                  <th key={index} style={{ textAlign: 'left', padding: dense ? '9px 12px' : '11px 14px', color: '#8f97b8', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5, borderBottom: '1px solid #2a3150', background: '#171c30', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex} style={{ background: dense && rowIndex % 2 === 1 ? '#14192b' : 'transparent' }}>
                  {columns.map((_, cellIndex) => (
                    <td key={cellIndex} style={{ padding: dense ? '8px 12px' : '10px 14px', borderBottom: '1px solid #222943', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#d7dbf0' }}>{row[cellIndex] ?? ''}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      break;
    }
    case 'Chart': {
      const values: number[] = (p.values ?? []).map((value: unknown) => Number(value) || 0);
      const labels: string[] = p.items ?? [];
      const max = Math.max(1, ...values);
      const mode = p.value === 'line' || p.value === 'area' ? p.value : 'bar';
      const colors = p.options?.length ? p.options : ['#7c6cff', '#22d3ee'];
      const width = 300;
      const height = 100;
      const points = values.map((value, index) => {
        const x = values.length <= 1 ? width / 2 : (index / (values.length - 1)) * width;
        const y = height - (value / max) * (height - 8) - 4;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      content = (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <strong style={{ fontSize: 'inherit', fontWeight: 'inherit' }}>{text || 'График'}</strong>
          {mode === 'bar' ? (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'flex-end', gap: 8, paddingTop: 6 }}>
              {values.map((value, index) => (
                <div key={index} style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 4, minWidth: 0 }}>
                  <span style={{ fontSize: 10, color: '#8f97b8', fontWeight: 500 }}>{value}</span>
                  <span style={{ width: '100%', maxWidth: 34, height: `${Math.max(3, (value / max) * 80)}%`, borderRadius: '6px 6px 2px 2px', background: `linear-gradient(180deg, ${paletteColor(index, colors)}, ${paletteColor(index, colors)}88)` }} />
                  <span style={{ fontSize: 10, color: '#7f88ad', fontWeight: 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>{labels[index] ?? index + 1}</span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" style={{ width: '100%', flex: 1, minHeight: 0, overflow: 'visible' }}>
                {mode === 'area' ? <polygon points={`0,${height} ${points.join(' ')} ${width},${height}`} fill={`${colors[0]}44`} /> : null}
                <polyline points={points.join(' ')} fill="none" stroke={colors[0]} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                {values.map((value, index) => (
                  <circle key={index} cx={values.length <= 1 ? width / 2 : (index / (values.length - 1)) * width} cy={height - (value / max) * (height - 8) - 4} r="3.5" fill="#fff" stroke={colors[0]} strokeWidth="2" />
                ))}
              </svg>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#7f88ad', fontWeight: 400 }}>
                {labels.map((label, index) => <span key={index}>{label}</span>)}
              </div>
            </div>
          )}
        </div>
      );
      break;
    }
    case 'PieChart': {
      const values: number[] = (p.values ?? []).map((value: unknown) => Math.max(0, Number(value) || 0));
      const labels: string[] = p.items ?? [];
      const total = Math.max(0.0001, values.reduce((sum, value) => sum + value, 0));
      let cursor = 0;
      const slices = values.map((value, index) => {
        const start = (cursor / total) * 360;
        cursor += value;
        const end = (cursor / total) * 360;
        return `${paletteColor(index, p.options)} ${start}deg ${end}deg`;
      });
      content = (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ fontSize: 'inherit', fontWeight: 'inherit' }}>{text || 'Диаграмма'}</strong>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 'min(58%, 150px)', aspectRatio: '1', borderRadius: '50%', background: `conic-gradient(${slices.join(', ')})`, position: 'relative', flex: 'none' }}>
              <div style={{ position: 'absolute', inset: '24%', borderRadius: '50%', background: fillToCss(p.fill, '#121627') }} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 400, color: '#aab1d0', minWidth: 0, overflow: 'hidden' }}>
              {labels.map((label, index) => (
                <span key={index} style={{ display: 'flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap' }}>
                  <span style={{ width: 9, height: 9, borderRadius: 3, background: paletteColor(index, p.options), flex: 'none' }} />
                  {label} <span style={{ marginLeft: 'auto', color: '#f4f5fb', fontWeight: 600 }}>{Math.round((values[index] / total) * 100)}%</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      );
      break;
    }
    case 'Calendar': {
      const selected = Number(p.value) || 1;
      content = (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <strong style={{ fontSize: 'inherit', fontWeight: 'inherit' }}>{text || 'Календарь'}</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, textAlign: 'center', fontSize: 10, color: '#7780a3', fontWeight: 500 }}>
            {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((day) => <span key={day}>{day}</span>)}
          </div>
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gridAutoRows: '1fr', gap: 4 }}>
            {Array.from({ length: 35 }, (_, index) => {
              const day = index - 1;
              const valid = day >= 1 && day <= 31;
              const active = valid && day === selected;
              return (
                <span key={index} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 8, fontSize: 11, fontWeight: active ? 700 : 500, background: active ? '#7c6cff' : 'transparent', color: !valid ? 'transparent' : active ? '#fff' : '#b9c0dd' }}>
                  {valid ? day : '·'}
                </span>
              );
            })}
          </div>
        </div>
      );
      break;
    }
    case 'Video': {
      const url = resourceUrl(project, p.resourceId, p.src);
      content = url ? (
        <video
          key={`${url}-${p.autoplay ? 'a' : 'm'}`}
          src={url}
          controls={p.controls !== false && interactive}
          autoPlay={interactive && p.autoplay === true}
          muted={p.autoplay === true}
          loop={p.loop === true}
          onClick={(event) => event.stopPropagation()}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', background: '#05070d' }}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, color: '#8f97b8', fontSize: 12 }}>
          <span style={{ fontSize: 30, width: 52, height: 52, borderRadius: '50%', background: '#7c6cff', color: '#fff', display: 'grid', placeItems: 'center' }}>▶</span>
          Видео не выбрано
        </div>
      );
      break;
    }
    case 'Audio': {
      const url = resourceUrl(project, p.resourceId, p.src);
      content = (
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 42, height: 42, borderRadius: 12, background: '#7c6cff', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 18, flex: 'none' }}>♫</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0 }}>
            <strong style={{ fontWeight: 'inherit', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text || 'Аудиозапись'}</strong>
            {url && interactive ? (
              <audio src={url} controls={p.controls !== false} autoPlay={p.autoplay === true} loop={p.loop === true} onClick={(event) => event.stopPropagation()} style={{ width: '100%', height: 28 }} />
            ) : (
              <span style={{ display: 'flex', alignItems: 'center', gap: 3, height: 18 }}>
                {[6, 12, 9, 16, 11, 7, 14, 10, 5, 13, 8, 15, 7, 11, 6].map((height, index) => (
                  <span key={index} style={{ width: 3, height, borderRadius: 2, background: index < (url ? 9 : 5) ? '#7c6cff' : '#343b58', display: 'block' }} />
                ))}
              </span>
            )}
          </div>
        </div>
      );
      break;
    }
    default:
      // Container, Panel, Group, ScrollView and unknown extension base kinds are
      // transparent surfaces: hierarchy children are rendered as separate nodes.
      content = null;
      break;
  }

  if (externalExport) {
    const AdapterComponent = adapters?.[externalExport];
    if (AdapterComponent) {
      content = <AdapterComponent {...p} />;
    } else {
      content = (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, padding: 10, textAlign: 'center', color: '#8f98b8', fontSize: 12 }}>
          <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: '#ffffff12', color: '#c6cdef' }}>{externalExport}</span>
          <span>Внешний компонент адаптера · предпросмотр после сборки</span>
          <span style={{ fontSize: 10, color: '#68708f' }}>{extensionComponent?.adapterPackage ? `npm: ${extensionComponent.adapterPackage}` : 'код библиотеки генерируется в src/adapters.tsx'}</span>
        </div>
      );
    }
  }

  if (kind === 'ScrollView' && runtime) {
    const scrollTop = override('scrollTop', 0);
    if (scrollTop) style.paddingTop = (p.padding?.top ?? 0) - Number(scrollTop);
  }

  return (
    <div data-node-id={node.id} data-node-kind={node.kind} data-base-kind={kind !== node.kind ? kind : undefined} style={style} {...handlers}>
      {content}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Event and visual-logic engine                                             */
/* -------------------------------------------------------------------------- */

function coerce(variable: any, raw: unknown): any {
  if (variable?.type === 'number') {
    const number = Number(raw);
    return Number.isFinite(number) ? number : 0;
  }
  if (variable?.type === 'boolean') return raw === true || raw === 'true' || raw === 1 || raw === '1';
  return raw === undefined || raw === null ? '' : String(raw);
}

function interpolate(template: string, vars: Record<string, any>): string {
  return String(template ?? '').replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (_, name: string) => formatValueText(vars[name] ?? ''));
}

/** Returns the wire leaving a block output port, if it exists. */
export function graphWireFrom(graph: any, fromId: string, fromPort: string): any | null {
  const wires = graph && Array.isArray(graph.wires) ? graph.wires : [];
  return wires.find((wire: any) => wire && wire.from === fromId && wire.fromPort === fromPort) ?? null;
}

/** Returns event blocks that start a chain for the given source and event. */
export function graphStartBlocks(graph: any, sourceId: string, event: string): any[] {
  const nodes = graph && Array.isArray(graph.nodes) ? graph.nodes : [];
  return nodes.filter((node: any) => node && node.kind === 'event' && node.sourceId === sourceId && node.event === event);
}

/** Chooses the output port of a condition block from current variable values. */
export function conditionOutputPort(condition: any, vars: Record<string, any>): 'true' | 'false' {
  return evaluateCondition(condition, vars) ? 'true' : 'false';
}

export function evaluateCondition(condition: any, vars: Record<string, any>): boolean {
  if (!condition) return true;
  const left = vars[condition.variable];
  const rightRaw = String(condition.value ?? '');
  const rightNumber = Number(rightRaw);
  const leftNumber = Number(left);
  const bothNumbers = rightRaw.trim() !== '' && Number.isFinite(rightNumber) && Number.isFinite(leftNumber) && typeof left !== 'boolean';
  switch (condition.operator) {
    case '==':
      return String(left ?? '') === rightRaw || (bothNumbers && leftNumber === rightNumber);
    case '!=':
      return !(String(left ?? '') === rightRaw || (bothNumbers && leftNumber === rightNumber));
    case '>':
      return bothNumbers ? leftNumber > rightNumber : String(left ?? '') > rightRaw;
    case '<':
      return bothNumbers ? leftNumber < rightNumber : String(left ?? '') < rightRaw;
    case '>=':
      return bothNumbers ? leftNumber >= rightNumber : String(left ?? '') >= rightRaw;
    case '<=':
      return bothNumbers ? leftNumber <= rightNumber : String(left ?? '') <= rightRaw;
    case 'contains':
      return String(left ?? '').toLowerCase().includes(rightRaw.toLowerCase());
    default:
      return false;
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, Math.max(0, ms)));

interface RuntimeState extends RuntimeSnapshot {
  screenId: string;
  history: string[];
  vars: Record<string, any>;
}

function createInitialState(project: AnyProject, device?: 'desktop' | 'mobile'): RuntimeState {
  const target = device ?? project.target ?? 'desktop';
  const size = target === 'mobile' ? project.settings?.mobile : project.settings?.desktop;
  const start = project.screens.find((screen) => screen.id === project.startScreenId) ?? project.screens[0];
  const texts: Record<string, string> = {};
  const visibility: Record<string, boolean> = {};
  const values: Record<string, any> = {};
  for (const screen of project.screens) {
    for (const node of screen.nodes) {
      const kind = resolveKind(project, node.kind);
      const props = node.extra ? { ...node.props, ...node.extra } : node.props;
      texts[node.id] = props.text ?? '';
      visibility[node.id] = node.props.visible !== false;
      if (kind === 'Checkbox' || kind === 'RadioButton' || kind === 'Switch') {
        values[node.id] = props.checked === true;
      } else if (kind === 'Tabs' || kind === 'Menu' || kind === 'NavigationBar' || kind === 'List' || kind === 'Stepper' || kind === 'Accordion') {
        values[node.id] = props.activeIndex ?? 0;
      } else if (kind === 'Form') {
        values[node.id] = '{}';
      } else {
        values[node.id] = props.value ?? '';
      }
    }
  }
  const vars: Record<string, any> = {};
  for (const variable of project.variables ?? []) vars[variable.name] = coerce(variable, variable.initial);
  void size;
  return { screenId: start?.id ?? '', history: [], texts, visibility, values, overrides: {}, vars };
}

/** Full runtime application. Shared by the IDE preview and generated apps. */
export function GeneratedApp({ project, device, onRuntimeEvent, adapters }: { project: AnyProject; device?: 'desktop' | 'mobile'; onRuntimeEvent?: (message: string) => void; adapters?: RuntimeAdapters }): React.ReactElement {
  const target = device ?? project.target ?? 'desktop';
  const size = (target === 'mobile' ? project.settings?.mobile : project.settings?.desktop) ?? { width: 1280, height: 800 };
  const [state, setState] = useState<RuntimeState>(() => createInitialState(project, target));
  const stateRef = useRef(state);
  stateRef.current = state;
  const projectRef = useRef(project);
  projectRef.current = project;

  const patch = useCallback((updater: (draft: RuntimeState) => void) => {
    const draft: RuntimeState = {
      ...stateRef.current,
      texts: { ...stateRef.current.texts },
      visibility: { ...stateRef.current.visibility },
      values: { ...stateRef.current.values },
      overrides: { ...stateRef.current.overrides },
      vars: { ...stateRef.current.vars },
      history: [...stateRef.current.history],
    };
    updater(draft);
    stateRef.current = draft;
    setState(draft);
  }, []);

  const currentScreen = (): AnyScreen => {
    const p = projectRef.current;
    return p.screens.find((screen) => screen.id === stateRef.current.screenId) ?? p.screens[0];
  };

  const runRules = useCallback(async (sourceId: string, event: string) => {
    const p = projectRef.current;
    const rules = (p.logic ?? []).filter((rule: any) => rule.enabled !== false && rule.sourceId === sourceId && rule.event === event);
    for (const rule of rules) {
      if (!evaluateCondition(rule.condition, stateRef.current.vars)) continue;
      for (const block of rule.blocks ?? []) {
        if (!evaluateCondition(block.condition, stateRef.current.vars)) continue;
        for (const action of block.actions ?? []) {
          await executeAction(action);
        }
      }
    }
    await runLogicGraph(sourceId, event);
    // executeAction and runLogicGraph are stable closures over refs declared
    // below via function hoisting.
    // eslint-disable-next-line no-use-before-define
  }, []);

  /**
   * Executes connected block logic: event block → action/condition blocks by
   * wires. Condition blocks pick their true/false output; every action block
   * follows its single flow output. A per-run visited set and step cap protect
   * against malformed graphs even though the project validator rejects cycles.
   */
  async function runLogicGraph(sourceId: string, event: string): Promise<void> {
    const graph = projectRef.current.logicGraph;
    if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.wires)) return;
    const byId = new Map<string, any>();
    for (const node of graph.nodes) if (node && typeof node.id === 'string') byId.set(node.id, node);
    const starts = graphStartBlocks(graph, sourceId, event);
    for (const start of starts) {
      let currentId = start.id as string;
      let port = 'flow';
      const visited = new Set<string>();
      for (let step = 0; step < 200; step += 1) {
        const key = `${currentId}:${port}`;
        if (visited.has(key)) break;
        visited.add(key);
        const wire = graphWireFrom(graph, currentId, port);
        if (!wire) break;
        const next = byId.get(wire.to);
        if (!next || next.kind === 'event') break;
        currentId = next.id;
        if (next.kind === 'condition') {
          port = conditionOutputPort(next.condition, stateRef.current.vars);
        } else if (next.kind === 'action') {
          if (next.action) await executeAction(next.action);
          port = 'flow';
        } else {
          break;
        }
      }
    }
  }

  const runRulesRef = useRef(runRules);
  runRulesRef.current = runRules;

  const navigateTo = useCallback(async (screenId: string, addToHistory = true) => {
    const p = projectRef.current;
    if (!p.screens.some((screen) => screen.id === screenId)) return;
    const oldScreen = stateRef.current.screenId;
    if (oldScreen === screenId) return;
    await runRulesRef.current(`screen:${oldScreen}`, 'onClose');
    patch((draft) => {
      if (addToHistory) draft.history.push(oldScreen);
      draft.screenId = screenId;
    });
    onRuntimeEvent?.(`Переход на экран: ${p.screens.find((screen) => screen.id === screenId)?.name ?? screenId}`);
  }, [onRuntimeEvent, patch]);

  async function executeAction(action: any): Promise<void> {
    const p = projectRef.current;
    const vars = stateRef.current.vars;
    switch (action.type) {
      case 'alert':
        window.alert(interpolate(action.message, stateRef.current.vars));
        break;
      case 'setText':
        patch((draft) => {
          draft.texts[action.targetId] = interpolate(action.value, draft.vars);
        });
        break;
      case 'setVisible':
        patch((draft) => {
          const current = draft.visibility[action.targetId] !== false;
          draft.visibility[action.targetId] = action.mode === 'show' ? true : action.mode === 'hide' ? false : !current;
        });
        break;
      case 'setProperty':
        patch((draft) => {
          const existing = { ...(draft.overrides[action.targetId] ?? {}) };
          existing[action.property] = action.property === 'fillColor' ? interpolate(action.value, draft.vars) : Number(interpolate(action.value, draft.vars));
          if (action.property !== 'fillColor' && !Number.isFinite(existing[action.property])) existing[action.property] = existing[action.property] ?? 0;
          draft.overrides = { ...draft.overrides, [action.targetId]: existing };
        });
        break;
      case 'navigate':
        await navigateTo(action.screenId);
        break;
      case 'goBack':
        if (stateRef.current.history.length) {
          const previous = stateRef.current.history[stateRef.current.history.length - 1];
          patch((draft) => {
            draft.history.pop();
          });
          await navigateTo(previous, false);
        }
        break;
      case 'setVariable': {
        const variable = (p.variables ?? []).find((item) => item.name === action.name);
        const value = coerce(variable, interpolate(action.value, vars));
        patch((draft) => {
          draft.vars[action.name] = value;
        });
        onRuntimeEvent?.(`Переменная ${action.name} = ${formatValueText(value)}`);
        break;
      }
      case 'math': {
        const operand = Number(interpolate(action.value, vars));
        const current = Number(stateRef.current.vars[action.name]) || 0;
        let result = current;
        if (action.operator === '+') result = current + operand;
        else if (action.operator === '-') result = current - operand;
        else if (action.operator === '*') result = current * operand;
        else if (action.operator === '/') result = operand === 0 ? current : current / operand;
        else if (action.operator === '%') result = operand === 0 ? current : current % operand;
        else result = operand;
        patch((draft) => {
          draft.vars[action.name] = result;
        });
        onRuntimeEvent?.(`${action.name} ${action.operator} ${operand} → ${result}`);
        break;
      }
      case 'toggleChecked':
        patch((draft) => {
          draft.values[action.targetId] = !draft.values[action.targetId];
        });
        break;
      case 'wait':
        await sleep(Number(action.ms) || 0);
        break;
      case 'log':
        onRuntimeEvent?.(interpolate(action.message, stateRef.current.vars));
        break;
      default:
        break;
    }
  }

  const handleEvent = useCallback((type: RuntimeEventType, nodeId: string, value?: unknown) => {
    const p = projectRef.current;
    const screen = currentScreen();
    const node = screen.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    const kind = resolveKind(p, node.kind);
    if (type === 'onChange') {
      if (kind === 'Form' && value && typeof value === 'object') {
        const payload = value as Record<string, any>;
        const next: Record<string, string> = {};
        for (const [key, entry] of Object.entries(payload)) if (key !== '__index') next[key] = String(entry);
        patch((draft) => {
          draft.values[nodeId] = JSON.stringify(next);
        });
      } else {
        patch((draft) => {
          draft.values[nodeId] = value;
        });
      }
      void runRulesRef.current(nodeId, 'onChange');
      return;
    }
    if (type === 'onClick') {
      if (kind === 'Checkbox' || kind === 'Switch') {
        patch((draft) => {
          draft.values[nodeId] = !(draft.values[nodeId] ?? node.props.checked === true);
        });
      } else if (kind === 'RadioButton') {
        patch((draft) => {
          draft.values[nodeId] = true;
        });
      }
      void runRulesRef.current(nodeId, 'onClick');
      return;
    }
    if (type === 'onHover') {
      void runRulesRef.current(nodeId, 'onHover');
    }
    void p;
  }, [patch]);

  const screenId = state.screenId;
  // Fire screen-open rules whenever the active screen changes (including startup).
  useEffect(() => {
    void runRulesRef.current(`screen:${screenId}`, 'onOpen');
  }, [screenId]);

  // Timer rules and timer event blocks are scoped to the active screen.
  useEffect(() => {
    const rules = (projectRef.current.logic ?? []).filter(
      (rule: any) => rule.enabled !== false && rule.event === 'onTimer' && rule.sourceId === `screen:${screenId}`,
    );
    const graphTimers = (projectRef.current.logicGraph?.nodes ?? []).filter(
      (node: any) => node && node.kind === 'event' && node.event === 'onTimer' && node.sourceId === `screen:${screenId}`,
    );
    const delays = [
      ...rules.map((rule: any) => Math.max(50, Number(rule.timerMs) || 1000)),
      ...graphTimers.map((node: any) => Math.max(50, Number(node.timerMs) || 1000)),
    ];
    if (!delays.length) return undefined;
    const timers = delays.map((delay: number) => window.setInterval(() => {
      void runRulesRef.current(`screen:${screenId}`, 'onTimer');
    }, delay));
    return () => timers.forEach((timer: number) => window.clearInterval(timer));
  }, [screenId]);

  const screen = project.screens.find((item) => item.id === screenId) ?? project.screens[0];
  const nodes = useMemo(() => {
    const hiddenByAncestor = (node: AnyNode): boolean => {
      let parentId = node.parentId;
      let guard = 0;
      while (parentId && guard < 100) {
        const parent = screen.nodes.find((candidate) => candidate.id === parentId);
        if (!parent) break;
        if ((state.visibility[parentId] ?? parent.props.visible !== false) === false) return true;
        parentId = parent.parentId;
        guard += 1;
      }
      return false;
    };
    return screen.nodes.filter((node) => (state.visibility[node.id] ?? node.props.visible !== false) !== false && !hiddenByAncestor(node));
  }, [screen.nodes, state.visibility]);

  const screenBackground = fillToCss(screen.background, '#0f111b');
  return (
    <div style={{ width: '100%', height: '100%', overflow: 'auto', background: '#080b14', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div style={{ position: 'relative', width: size.width, height: size.height, overflow: 'hidden', background: screenBackground, color: '#f4f5fb', flex: 'none' }}>
        {nodes.map((node) => (
          <RuntimeNode key={node.id} project={project} node={node} runtime={state} interactive onEvent={handleEvent} adapters={adapters} />
        ))}
        {nodes.length === 0 ? (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#68708f', fontSize: 14 }}>
            Экран пуст — добавьте компоненты в конструкторе
          </div>
        ) : null}
      </div>
      {project.settings?.customCss ? <style>{project.settings.customCss}</style> : null}
    </div>
  );
}

export default GeneratedApp;
