import React, { useMemo, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  ChevronRight,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Link2,
  Link2Off,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  clone,
  defaultProps,
  isHexColor,
  uid,
  type BorderStyle,
  type CornerRadius,
  type EdgeInsets,
  type FillStyle,
  type GradientStop,
  type NodeProps,
  type SceneNode,
  type ShadowStyle,
  type Typography,
} from '../model';
import { getComponentDef, type ComponentDefinition, type FieldDef } from '../registry';
import { useSelectedNode, useStudio } from '../store';
import { fillToCss, lucideIconFor, lucideIconNames, resolveLucideIconName } from '../../runtime/generatedRuntime';
import { Badge, IconButton, Tip } from './ui';

const DEFAULTS = defaultProps();
const STANDARD_KEYS = new Set(Object.keys(DEFAULTS));

/* -------------------------------------------------------------------------- */
/*  Primitive inputs                                                          */
/* -------------------------------------------------------------------------- */

export function NumInput({ value, onChange, min, max, step = 1, suffix, ariaLabel, className = '' }: { value: number; onChange: (value: number) => void; min?: number; max?: number; step?: number; suffix?: string; ariaLabel?: string; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const clampValue = (raw: number) => {
    let next = Number.isFinite(raw) ? raw : min ?? 0;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    return next;
  };
  return (
    <span className={`num-input ${className}`}>
      <input
        type="number"
        className="text-input mono"
        value={draft ?? String(Math.round(value * 100) / 100)}
        min={min}
        max={max}
        step={step}
        aria-label={ariaLabel}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (draft !== null && draft.trim() !== '' && Number.isFinite(Number(draft))) {
            const next = clampValue(Number(draft));
            if (next !== value) onChange(next);
          }
          setDraft(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
          if (event.key === 'Escape') { setDraft(null); (event.target as HTMLInputElement).blur(); }
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const direction = event.key === 'ArrowUp' ? 1 : -1;
            const next = clampValue(value + direction * step * (event.shiftKey ? 10 : 1));
            setDraft(null);
            if (next !== value) onChange(next);
          }
        }}
      />
      {suffix ? <em>{suffix}</em> : null}
    </span>
  );
}

export function ColorInput({ value, onChange, ariaLabel }: { value: string; onChange: (value: string) => void; ariaLabel?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const pickerValue = /^#[0-9a-f]{6}/i.test(value) ? value.slice(0, 7) : '#000000';
  const commit = (raw: string) => {
    const next = raw.trim();
    if (isHexColor(next)) { if (next.toLowerCase() !== value.toLowerCase()) onChange(next); }
    setDraft(null);
  };
  return (
    <span className="color-input">
      <input
        type="color"
        className="color-swatch"
        value={pickerValue}
        aria-label={ariaLabel ?? 'Выбрать цвет'}
        onChange={(event) => onChange(event.target.value)}
      />
      <input
        className="text-input mono color-hex"
        value={draft ?? value}
        spellCheck={false}
        aria-label={ariaLabel ? `${ariaLabel}: hex` : 'HEX-код цвета'}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => commit(draft ?? value)}
        onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); if (event.key === 'Escape') { setDraft(null); (event.target as HTMLInputElement).blur(); } }}
      />
    </span>
  );
}

export function TextInput({ value, onChange, placeholder, mono = false, ariaLabel }: { value: string; onChange: (value: string) => void; placeholder?: string; mono?: boolean; ariaLabel?: string }) {
  return (
    <input
      className={`text-input ${mono ? 'mono' : ''}`}
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      aria-label={ariaLabel}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  Field access helpers (standard props, dotted props, extension extras)     */
/* -------------------------------------------------------------------------- */

function isStandardKey(key: string): boolean {
  return key.includes('.') || STANDARD_KEYS.has(key);
}

function readField(node: SceneNode, key: string): unknown {
  if (key.includes('.')) {
    const [group, child] = key.split('.');
    const parent = (node.props as unknown as Record<string, unknown>)[group];
    return parent && typeof parent === 'object' ? (parent as Record<string, unknown>)[child] : undefined;
  }
  if (STANDARD_KEYS.has(key)) return (node.props as unknown as Record<string, unknown>)[key];
  return node.extra?.[key];
}

/* -------------------------------------------------------------------------- */
/*  Section plumbing                                                          */
/* -------------------------------------------------------------------------- */

interface InspectorItem {
  key: string;
  label: string;
  element: React.ReactNode;
  wide?: boolean;
}

interface InspectorSection {
  id: string;
  title: string;
  icon?: React.ReactNode;
  items: InspectorItem[];
  reset?: () => void;
  resettable?: boolean;
  hint?: string;
  defaultOpen?: boolean;
}

function fieldMatches(filter: string, ...texts: (string | undefined)[]): boolean {
  if (!filter) return true;
  const haystack = texts.filter(Boolean).join(' ').toLowerCase();
  return filter.split(/\s+/).filter(Boolean).every((term) => haystack.includes(term));
}

function InspectorSectionView({ section, filter }: { section: InspectorSection; filter: string }) {
  const titleMatches = fieldMatches(filter, section.title);
  const items = filter && !titleMatches ? section.items.filter((item) => fieldMatches(filter, item.label, item.key)) : section.items;
  const [open, setOpen] = useState(section.defaultOpen !== false);
  if (filter && !titleMatches && items.length === 0) return null;
  const expanded = filter ? true : open;
  return (
    <section className="inspector-section">
      <div className="inspector-section-head">
        <button type="button" className="inspector-section-toggle" onClick={() => setOpen((value) => !value)} aria-expanded={expanded}>
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          {section.icon}
          <span>{section.title}</span>
          {filter && !titleMatches ? <em className="inspector-match-count">{items.length}</em> : null}
        </button>
        {section.reset ? (
          <button type="button" className="icon-text-btn" title={`Сбросить секцию «${section.title}» к значениям по умолчанию`} onClick={section.reset}>
            <RotateCcw size={12} /> <span>Сброс</span>
          </button>
        ) : null}
      </div>
      {expanded ? (
        <div className="inspector-section-body">
          {items.map((item) => (
            <div key={item.key} className={`inspector-item ${item.wide ? 'is-wide' : ''}`}>
              <span className="inspector-item-label">{item.label}</span>
              <div className="inspector-item-control">{item.element}</div>
            </div>
          ))}
          {section.hint ? <p className="inspector-hint">{section.hint}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/*  Content fields from the component registry / extensions                   */
/* -------------------------------------------------------------------------- */

const LUCIDE_ICON_NAMES = lucideIconNames();
const ICON_PICKER_LIMIT = 96;

/** Search and click-to-pick control over the full lucide-react icon set. */
function IconPickerControl({ value, onChange, label }: { value: string; onChange: (next: string) => void; label: string }) {
  const [query, setQuery] = useState('');
  const resolvedName = resolveLucideIconName(value);
  const Current = lucideIconFor(resolvedName);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase().replace(/[\s_-]+/g, '');
    const source = needle ? LUCIDE_ICON_NAMES.filter((name) => name.toLowerCase().replace(/[\s_-]+/g, '').includes(needle)) : LUCIDE_ICON_NAMES;
    return source.slice(0, ICON_PICKER_LIMIT);
  }, [query]);
  return (
    <div className="icon-picker">
      <div className="icon-picker-current">
        <span className="icon-picker-preview" aria-hidden="true">
          {Current ? <Current size={20} strokeWidth={1.8} /> : <span>✦</span>}
        </span>
        <TextInput value={value} onChange={onChange} placeholder="Rocket, ArrowRight или arrow-right" mono ariaLabel={label} />
      </div>
      {value.trim() && !resolvedName ? (
        <p className="field-error">Иконка «{value}» не найдена в Lucide — показывается запасной символ.</p>
      ) : null}
      <input
        className="text-input icon-picker-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={`Поиск по ${LUCIDE_ICON_NAMES.length} иконкам Lucide…`}
        aria-label="Поиск иконки Lucide"
        spellCheck={false}
      />
      <div className="icon-picker-grid" role="listbox" aria-label="Иконки Lucide">
        {matches.map((name) => {
          const Icon = lucideIconFor(name);
          return (
            <button
              key={name}
              type="button"
              role="option"
              aria-selected={resolvedName === name}
              className={`icon-picker-cell ${resolvedName === name ? 'is-active' : ''}`}
              title={name}
              onClick={() => onChange(name)}
            >
              {Icon ? <Icon size={16} strokeWidth={1.8} aria-hidden="true" /> : null}
            </button>
          );
        })}
        {matches.length === 0 ? <span className="icon-picker-empty">Ничего не найдено</span> : null}
      </div>
    </div>
  );
}

function ContentFieldControl({ node, field, definition }: { node: SceneNode; field: FieldDef; definition: ComponentDefinition }) {
  const updateNodeProps = useStudio((state) => state.updateNodeProps);
  const mutate = useStudio((state) => state.mutate);
  const project = useStudio((state) => state.project);
  const value = readField(node, field.key);

  const setValue = (next: unknown) => {
    if (field.key.includes('.')) {
      const [group, child] = field.key.split('.');
      const current = (node.props as unknown as Record<string, unknown>)[group];
      const merged = { ...(current && typeof current === 'object' ? (current as Record<string, unknown>) : {}), [child]: next };
      updateNodeProps(node.id, { [group]: merged } as unknown as Partial<NodeProps>);
      return;
    }
    if (isStandardKey(field.key)) {
      updateNodeProps(node.id, { [field.key]: next } as unknown as Partial<NodeProps>);
      return;
    }
    mutate((draft) => {
      for (const screen of draft.screens) {
        const target = screen.nodes.find((candidate) => candidate.id === node.id);
        if (!target) continue;
        target.extra = { ...(target.extra ?? {}), [field.key]: next as string | number | boolean };
      }
    });
  };

  if (field.key === 'iconName') {
    return <IconPickerControl value={String(value ?? '')} onChange={setValue} label={field.label} />;
  }

  switch (field.type) {
    case 'text':
      return <TextInput value={String(value ?? '')} onChange={setValue} placeholder={field.placeholder} mono={field.key === 'iconName' || field.key === 'src'} ariaLabel={field.label} />;
    case 'textarea':
      return <textarea className="text-area" rows={field.key === 'text' && definition.baseKind !== 'Label' ? 2 : 3} value={String(value ?? '')} placeholder={field.placeholder} aria-label={field.label} onChange={(event) => setValue(event.target.value)} />;
    case 'number':
      return <NumInput value={typeof value === 'number' ? value : Number(value) || 0} onChange={setValue} min={field.min} max={field.max} step={field.step} ariaLabel={field.label} />;
    case 'color':
      return <ColorInput value={typeof value === 'string' && isHexColor(value) ? value : '#000000'} onChange={setValue} ariaLabel={field.label} />;
    case 'select':
      return (
        <select className="select-input" value={String(value ?? '')} aria-label={field.label} onChange={(event) => {
          const raw = event.target.value;
          const option = field.options?.find((item) => String(item.value) === raw);
          if (typeof option?.value === 'number') setValue(option.value);
          else if (field.key === 'value' && typeof value === 'number') setValue(Number(raw));
          else setValue(raw);
        }}>
          {(field.options ?? []).map((option) => <option key={String(option.value)} value={String(option.value)}>{option.label}</option>)}
        </select>
      );
    case 'toggle':
      return (
        <label className="switch-check">
          <input type="checkbox" checked={value === true} onChange={(event) => setValue(event.target.checked)} aria-label={field.label} />
          <span>{value === true ? 'Да' : 'Нет'}</span>
        </label>
      );
    case 'range': {
      const numeric = typeof value === 'number' ? value : Number(value) || 0;
      return (
        <div className="range-row">
          <input type="range" min={field.min ?? 0} max={field.max ?? 100} step={field.step ?? 1} value={numeric} aria-label={field.label} onChange={(event) => setValue(Number(event.target.value))} />
          <NumInput value={numeric} onChange={setValue} min={field.min} max={field.max} step={field.step} ariaLabel={`${field.label}: число`} />
        </div>
      );
    }
    case 'resource': {
      const resources = project.resources;
      const current = String(value ?? '');
      const missing = current && !resources.some((resource) => resource.id === current);
      return (
        <select className="select-input" value={current} aria-label={field.label} onChange={(event) => setValue(event.target.value)}>
          <option value="">— не выбран —</option>
          {missing ? <option value={current}>Отсутствующий ресурс</option> : null}
          {resources.map((resource) => <option key={resource.id} value={resource.id}>{resource.name} ({resource.mime})</option>)}
        </select>
      );
    }
    case 'lines': {
      const lines = Array.isArray(value) ? value.map(String) : [];
      return <textarea className="text-area mono" rows={Math.min(8, Math.max(2, lines.length + 1))} value={lines.join('\n')} aria-label={field.label} onChange={(event) => setValue(event.target.value.split('\n'))} />;
    }
    case 'numbers': {
      const numbers = Array.isArray(value) ? value.map(Number) : [];
      const [draft, setDraft] = useState<string | null>(null);
      return (
        <textarea
          className="text-area mono"
          rows={2}
          value={draft ?? numbers.join(', ')}
          aria-label={field.label}
          onChange={(event) => {
            setDraft(event.target.value);
            const parsed = event.target.value.split(/[\s,;]+/).map((part) => Number(part.replace(',', '.'))).filter((part) => Number.isFinite(part));
            setValue(parsed);
          }}
          onBlur={() => setDraft(null)}
        />
      );
    }
    case 'table': {
      const rows = Array.isArray(value) ? (value as unknown[][]).map((row) => (Array.isArray(row) ? row.map(String) : [])) : [];
      return (
        <textarea
          className="text-area mono"
          rows={Math.min(8, Math.max(2, rows.length + 1))}
          value={rows.map((row) => row.join(' | ')).join('\n')}
          aria-label={field.label}
          onChange={(event) => setValue(event.target.value.split('\n').map((line) => line.split('|').map((cell) => cell.trim())))}
        />
      );
    }
    default:
      return <TextInput value={String(value ?? '')} onChange={setValue} ariaLabel={field.label} />;
  }
}

/* -------------------------------------------------------------------------- */
/*  Fill / border / radius / spacing / effects / typography editors           */
/* -------------------------------------------------------------------------- */

function FillEditor({ fill, onChange }: { fill: FillStyle; onChange: (next: FillStyle) => void }) {
  const stops = fill.stops ?? [];
  const gradient = fill.type === 'linear' || fill.type === 'radial';
  const previewStops = stops.length >= 2 ? stops : [{ id: 'a', color: fill.color, position: 0 }, { id: 'b', color: '#22d3ee', position: 100 }];
  const updateStop = (id: string, patch: Partial<GradientStop>) => onChange({ ...fill, stops: stops.map((stop) => (stop.id === id ? { ...stop, ...patch } : stop)) });
  const addStop = () => {
    const sorted = [...previewStops].sort((a, b) => a.position - b.position);
    // Insert in the widest gap, blending the neighbours' colours.
    let bestIndex = 0;
    let bestGap = -1;
    for (let index = 0; index < sorted.length - 1; index += 1) {
      const gap = sorted[index + 1].position - sorted[index].position;
      if (gap > bestGap) { bestGap = gap; bestIndex = index; }
    }
    const left = sorted[bestIndex];
    const right = sorted[bestIndex + 1] ?? left;
    const position = Math.round((left.position + right.position) / 2);
    const nextStops: GradientStop[] = [...sorted, { id: uid('stop'), color: /^#[0-9a-f]{6}/i.test(left.color) ? left.color : '#ffffff', position }];
    onChange({ ...fill, stops: nextStops.sort((a, b) => a.position - b.position) });
  };
  return (
    <div className="fill-editor">
      <div className="fill-type-row" role="group" aria-label="Тип заливки">
        {(['none', 'solid', 'linear', 'radial'] as const).map((type) => (
          <button
            key={type}
            type="button"
            className={`seg-btn ${fill.type === type ? 'is-active' : ''}`}
            onClick={() => {
              if (type === 'none' || type === 'solid') onChange({ ...fill, type });
              else {
                const nextStops = stops.length >= 2 ? stops : previewStops.map((stop) => ({ ...stop, id: uid('stop') }));
                onChange({ ...fill, type, stops: nextStops });
              }
            }}
          >
            {type === 'none' ? 'Нет' : type === 'solid' ? 'Цвет' : type === 'linear' ? 'Линейный' : 'Радиальный'}
          </button>
        ))}
      </div>
      {fill.type === 'solid' ? (
        <div className="fill-row">
          <span className="inspector-item-label">Цвет заливки</span>
          <ColorInput value={fill.color} onChange={(color) => onChange({ ...fill, color })} ariaLabel="Цвет заливки" />
        </div>
      ) : null}
      {gradient ? (
        <>
          <div className="gradient-bar" style={{ background: fillToCss({ ...fill, stops: previewStops }) }} aria-hidden="true">
            {previewStops.map((stop) => <i key={stop.id} style={{ left: `${Math.max(0, Math.min(100, stop.position))}%`, background: stop.color }} />)}
          </div>
          {fill.type === 'linear' ? (
            <div className="fill-row">
              <span className="inspector-item-label">Угол, °</span>
              <div className="range-row">
                <input type="range" min={0} max={360} step={1} value={fill.angle} aria-label="Угол градиента" onChange={(event) => onChange({ ...fill, angle: Number(event.target.value) })} />
                <NumInput value={fill.angle} min={0} max={360} onChange={(angle) => onChange({ ...fill, angle })} suffix="°" ariaLabel="Угол градиента: число" />
              </div>
            </div>
          ) : null}
          <div className="gradient-stops">
            {stops.map((stop, index) => (
              <div className="gradient-stop-row" key={stop.id}>
                <span className="gradient-stop-index">{index + 1}</span>
                <ColorInput value={stop.color} onChange={(color) => updateStop(stop.id, { color })} ariaLabel={`Цвет точки ${index + 1}`} />
                <NumInput value={stop.position} min={0} max={100} onChange={(position) => updateStop(stop.id, { position })} suffix="%" ariaLabel={`Позиция точки ${index + 1}`} />
                <IconButton icon={<Trash2 size={12} />} title={stops.length <= 2 ? 'Для градиента нужны минимум две точки' : 'Удалить точку'} danger disabled={stops.length <= 2} onClick={() => onChange({ ...fill, stops: stops.filter((item) => item.id !== stop.id) })} size={12} />
              </div>
            ))}
          </div>
          <button type="button" className="btn btn-ghost btn-xs btn-block" onClick={addStop}><Plus size={12} /> Добавить точку градиента</button>
          <Tip>Точки пересчитываются и на холсте, и в сгенерированном приложении. Позиция — от 0 до 100%.</Tip>
        </>
      ) : null}
    </div>
  );
}

function BorderEditor({ border, onChange }: { border: BorderStyle; onChange: (next: BorderStyle) => void }) {
  return (
    <div className="border-editor">
      <label className="switch-check">
        <input type="checkbox" checked={border.useSides} onChange={(event) => onChange({ ...border, useSides: event.target.checked })} />
        <span>Независимые стороны</span>
      </label>
      {border.useSides ? (
        <div className="edge-grid">
          {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
            <label key={side} className="edge-cell">
              <span>{side === 'top' ? 'Верх' : side === 'right' ? 'Право' : side === 'bottom' ? 'Низ' : 'Лево'}</span>
              <NumInput value={border[side]} min={0} max={200} onChange={(value) => onChange({ ...border, [side]: value, width: Math.max(border.width, value) })} ariaLabel={`Толщина границы: ${side}`} />
            </label>
          ))}
        </div>
      ) : (
        <div className="fill-row">
          <span className="inspector-item-label">Толщина, px</span>
          <NumInput value={border.width} min={0} max={200} onChange={(width) => onChange({ ...border, width })} ariaLabel="Толщина границы" />
        </div>
      )}
      <div className="fill-row">
        <span className="inspector-item-label">Цвет границы</span>
        <ColorInput value={border.color} onChange={(color) => onChange({ ...border, color })} ariaLabel="Цвет границы" />
      </div>
      <div className="fill-row">
        <span className="inspector-item-label">Стиль линии</span>
        <select className="select-input" value={border.style} aria-label="Стиль линии границы" onChange={(event) => onChange({ ...border, style: event.target.value as BorderStyle['style'] })}>
          <option value="solid">Сплошная</option>
          <option value="dashed">Пунктирная</option>
          <option value="dotted">Точечная</option>
        </select>
      </div>
    </div>
  );
}

function RadiusEditor({ radius, size, onChange }: { radius: CornerRadius; size: { width: number; height: number }; onChange: (next: CornerRadius) => void }) {
  const max = Math.max(4, Math.floor(Math.min(size.width, size.height) / 2));
  const corners: { key: 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft'; label: string }[] = [
    { key: 'topLeft', label: 'Сверху слева' },
    { key: 'topRight', label: 'Сверху справа' },
    { key: 'bottomRight', label: 'Снизу справа' },
    { key: 'bottomLeft', label: 'Снизу слева' },
  ];
  const setCorner = (key: keyof Omit<CornerRadius, 'linked'>, value: number) => {
    if (radius.linked) onChange({ ...radius, topLeft: value, topRight: value, bottomRight: value, bottomLeft: value });
    else onChange({ ...radius, [key]: value });
  };
  const setLinkedValue = (value: number) => onChange({ ...radius, topLeft: value, topRight: value, bottomRight: value, bottomLeft: value });
  return (
    <div className="radius-editor">
      <div className="radius-linked-row">
        <button
          type="button"
          className={`seg-btn ${radius.linked ? 'is-active' : ''}`}
          title="Одинаковый радиус для всех углов"
          onClick={() => {
            if (radius.linked) onChange({ ...radius, linked: false });
            else onChange({ ...radius, topLeft: radius.topLeft, topRight: radius.topLeft, bottomRight: radius.topLeft, bottomLeft: radius.topLeft, linked: true });
          }}
        >
          {radius.linked ? <Link2 size={12} /> : <Link2Off size={12} />} {radius.linked ? 'Связаны' : 'Независимые'}
        </button>
        {radius.linked ? <NumInput value={radius.topLeft} min={0} max={max} onChange={setLinkedValue} suffix="px" ariaLabel="Радиус всех углов" /> : (
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => onChange({ ...radius, topLeft: radius.topLeft, topRight: radius.topLeft, bottomRight: radius.topLeft, bottomLeft: radius.topLeft, linked: true })}>Уравнять по левому верхнему</button>
        )}
      </div>
      <div className="edge-grid">
        {corners.map((corner) => (
          <label key={corner.key} className="edge-cell">
            <span>{corner.label}</span>
            <NumInput value={radius[corner.key]} min={0} max={max} onChange={(value) => setCorner(corner.key, value)} ariaLabel={`Радиус: ${corner.label}`} />
          </label>
        ))}
      </div>
      <Tip>Тяните круглые маркеры в углах выбранного компонента на холсте, чтобы менять радиусы прямо на сцене. Максимум для этого размера — {max}px.</Tip>
    </div>
  );
}

function SpacingEditor({ title, value, onChange }: { title: string; value: EdgeInsets; onChange: (next: EdgeInsets) => void }) {
  const sides: { key: 'top' | 'right' | 'bottom' | 'left'; label: string }[] = [
    { key: 'top', label: 'Верх' },
    { key: 'right', label: 'Право' },
    { key: 'bottom', label: 'Низ' },
    { key: 'left', label: 'Лево' },
  ];
  const setSide = (key: 'top' | 'right' | 'bottom' | 'left', next: number) => {
    if (value.linked) onChange({ ...value, top: next, right: next, bottom: next, left: next });
    else onChange({ ...value, [key]: next });
  };
  return (
    <div className="spacing-editor">
      <div className="radius-linked-row">
        <button
          type="button"
          className={`seg-btn ${value.linked ? 'is-active' : ''}`}
          title={`${title}: одинаково со всех сторон`}
          onClick={() => {
            if (value.linked) onChange({ ...value, linked: false });
            else onChange({ ...value, top: value.top, right: value.top, bottom: value.top, left: value.top, linked: true });
          }}
        >
          {value.linked ? <Link2 size={12} /> : <Link2Off size={12} />} {value.linked ? 'Со всех сторон' : 'По сторонам'}
        </button>
        {value.linked ? <NumInput value={value.top} min={0} max={400} onChange={(next) => onChange({ ...value, top: next, right: next, bottom: next, left: next, linked: true })} suffix="px" ariaLabel={`${title}: все стороны`} /> : null}
      </div>
      <div className="edge-grid">
        {sides.map((side) => (
          <label key={side.key} className="edge-cell">
            <span>{side.label}</span>
            <NumInput value={value[side.key]} min={0} max={400} onChange={(next) => setSide(side.key, next)} ariaLabel={`${title}: ${side.label}`} />
          </label>
        ))}
      </div>
    </div>
  );
}

function ShadowEditor({ shadow, onChange }: { shadow: ShadowStyle; onChange: (next: ShadowStyle) => void }) {
  return (
    <div className="effects-editor">
      <label className="switch-check">
        <input type="checkbox" checked={shadow.enabled} onChange={(event) => onChange({ ...shadow, enabled: event.target.checked })} />
        <span>Включена</span>
      </label>
      {shadow.enabled ? (
        <>
          <div className="edge-grid">
            <label className="edge-cell"><span>Смещение X</span><NumInput value={shadow.x} min={-200} max={200} onChange={(x) => onChange({ ...shadow, x })} /></label>
            <label className="edge-cell"><span>Смещение Y</span><NumInput value={shadow.y} min={-200} max={200} onChange={(y) => onChange({ ...shadow, y })} /></label>
            <label className="edge-cell"><span>Размытие</span><NumInput value={shadow.blur} min={0} max={300} onChange={(blur) => onChange({ ...shadow, blur })} /></label>
            <label className="edge-cell"><span>Растяжение</span><NumInput value={shadow.spread} min={-100} max={200} onChange={(spread) => onChange({ ...shadow, spread })} /></label>
          </div>
          <div className="fill-row">
            <span className="inspector-item-label">Цвет тени</span>
            <ColorInput value={shadow.color} onChange={(color) => onChange({ ...shadow, color })} ariaLabel="Цвет тени" />
          </div>
          <label className="switch-check">
            <input type="checkbox" checked={shadow.inset} onChange={(event) => onChange({ ...shadow, inset: event.target.checked })} />
            <span>Внутренняя тень</span>
          </label>
        </>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Main inspector                                                            */
/* -------------------------------------------------------------------------- */

const FONT_FAMILIES = [
  { value: 'Inter, system-ui, sans-serif', label: 'Inter / системный' },
  { value: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif', label: 'System UI' },
  { value: 'Georgia, Cambria, serif', label: 'Georgia (serif)' },
  { value: '"Times New Roman", Times, serif', label: 'Times New Roman' },
  { value: '"Courier New", ui-monospace, monospace', label: 'Courier New (mono)' },
  { value: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', label: 'Monospace' },
  { value: 'Verdana, Geneva, sans-serif', label: 'Verdana' },
  { value: '"Trebuchet MS", Tahoma, sans-serif', label: 'Trebuchet MS' },
];

const READONLY_KEYS: (keyof NodeProps)[] = ['x', 'y', 'width', 'height', 'rotation', 'scaleX', 'scaleY', 'text', 'value', 'checked', 'level', 'activeIndex', 'variant', 'items', 'options', 'values', 'columns', 'rows', 'min', 'max', 'step', 'resourceId', 'src', 'alt', 'iconName', 'placeholder', 'duration', 'autoplay', 'controls', 'loop', 'disabled', 'visible', 'opacity', 'overflow'];

export default function Inspector() {
  const node = useSelectedNode();
  const project = useStudio((state) => state.project);
  const filter = useStudio((state) => state.ui.inspectorFilter);
  const propsClipboard = useStudio((state) => state.propsClipboard);
  const setUI = useStudio((state) => state.setUI);
  const updateNodeProps = useStudio((state) => state.updateNodeProps);
  const renameNode = useStudio((state) => state.renameNode);
  const duplicateNodes = useStudio((state) => state.duplicateNodes);
  const deleteNodes = useStudio((state) => state.deleteNodes);
  const copyStyle = useStudio((state) => state.copyStyle);
  const pasteStyle = useStudio((state) => state.pasteStyle);
  const [renaming, setRenaming] = useState<string | null>(null);

  const normalizedFilter = filter.trim().toLowerCase();
  const definition = useMemo(() => (node ? getComponentDef(node.kind, project.extensions) : null), [node, project.extensions]);
  const hasRules = useMemo(() => (node ? project.logic.some((rule) => rule.sourceId === node.id) : false), [node, project.logic]);

  if (!node || !definition) {
    return (
      <div className="inspector-empty">
        <span className="inspector-empty-icon"><SlidersHorizontal size={24} /></span>
        <strong>Ничего не выбрано</strong>
        <span>Выберите компонент на холсте или в иерархии, чтобы редактировать его содержимое и стиль.</span>
        <Tip>Совет: клик с Shift добавляет компоненты к выделению, двойной клик по надписи открывает её текст прямо на холсте.</Tip>
      </div>
    );
  }

  const p = node.props;
  const patch = (next: Partial<NodeProps>) => updateNodeProps(node.id, next);
  const contentFields = definition.fields;
  const styleContentKeys = new Set(['fill', 'border', 'radius', 'padding', 'margin', 'shadow', 'glow', 'blur', 'typography', 'opacity', 'overflow']);

  const contentItems: InspectorItem[] = contentFields
    .filter((field) => !styleContentKeys.has(field.key))
    .map((field) => ({
      key: `content-${field.key}`,
      label: field.label,
      wide: field.type === 'lines' || field.type === 'table' || field.type === 'numbers' || field.type === 'textarea' || field.type === 'color' || field.type === 'range',
      element: <ContentFieldControl node={node} field={field} definition={definition} />,
    }));

  const sections: InspectorSection[] = [];

  if (contentItems.length) {
    sections.push({
      id: 'content',
      title: 'Содержимое',
      icon: <Badge>md</Badge>,
      items: contentItems,
      hint: contentFields.some((field) => ['text', 'value', 'placeholder', 'items', 'options'].includes(field.key)) ? 'В текстовых полях работает подстановка {{переменная}} — она вычисляется в предпросмотре и собранном приложении.' : undefined,
    });
  } else {
    sections.push({
      id: 'content',
      title: 'Содержимое',
      items: [{ key: 'content-empty', label: 'Контент', wide: true, element: <span className="muted-text">У этого компонента нет редактируемого содержимого — настройте геометрию и стиль ниже.</span> }],
    });
  }

  sections.push({
    id: 'geometry',
    title: 'Геометрия и слой',
    items: [
      { key: 'x', label: 'X', element: <NumInput value={p.x} onChange={(x) => patch({ x })} suffix="px" ariaLabel="Позиция X" /> },
      { key: 'y', label: 'Y', element: <NumInput value={p.y} onChange={(y) => patch({ y })} suffix="px" ariaLabel="Позиция Y" /> },
      { key: 'width', label: 'Ширина', element: <NumInput value={p.width} min={2} max={20000} onChange={(width) => patch({ width })} suffix="px" ariaLabel="Ширина" /> },
      { key: 'height', label: 'Высота', element: <NumInput value={p.height} min={2} max={20000} onChange={(height) => patch({ height })} suffix="px" ariaLabel="Высота" /> },
      { key: 'rotation', label: 'Поворот', element: <NumInput value={p.rotation} min={-360} max={360} onChange={(rotation) => patch({ rotation })} suffix="°" ariaLabel="Поворот" /> },
      { key: 'opacity', label: 'Прозрачность', element: <div className="range-row"><input type="range" min={0} max={100} value={p.opacity} onChange={(event) => patch({ opacity: Number(event.target.value) })} aria-label="Прозрачность" /><NumInput value={p.opacity} min={0} max={100} onChange={(opacity) => patch({ opacity })} suffix="%" ariaLabel="Прозрачность: число" /></div> },
      { key: 'visible', label: 'Видимость', element: <label className="switch-check"><input type="checkbox" checked={p.visible !== false} onChange={(event) => patch({ visible: event.target.checked })} /><span>{p.visible !== false ? 'Видим' : 'Скрыт'}</span></label> },
      { key: 'overflow', label: 'Обрезка', element: <select className="select-input" value={p.overflow} onChange={(event) => patch({ overflow: event.target.value as NodeProps['overflow'] })} aria-label="Обрезка содержимого"><option value="hidden">Обрезать по границам</option><option value="visible">Показывать за границами</option></select> },
      { key: 'scale', label: 'Масштаб', element: <div className="pair-inputs"><NumInput value={p.scaleX} min={0.1} max={10} step={0.05} onChange={(scaleX) => patch({ scaleX })} suffix="X" ariaLabel="Масштаб X" /><NumInput value={p.scaleY} min={0.1} max={10} step={0.05} onChange={(scaleY) => patch({ scaleY })} suffix="Y" ariaLabel="Масштаб Y" /></div> },
    ],
  });

  const fill: FillStyle = p.fill;
  sections.push({
    id: 'fill',
    title: 'Заливка и градиенты',
    items: [{ key: 'fill-editor', label: 'Заливка', wide: true, element: <FillEditor fill={fill} onChange={(next) => patch({ fill: next })} /> }],
    reset: () => patch({ fill: clone(DEFAULTS.fill) }),
  });

  const border = p.border;
  const radius = p.radius;
  sections.push({
    id: 'border',
    title: 'Границы и скругления',
    items: [
      { key: 'border-editor', label: 'Граница', wide: true, element: <BorderEditor border={border} onChange={(next) => patch({ border: next })} /> },
      { key: 'radius-editor', label: 'Радиусы', wide: true, element: <RadiusEditor radius={radius} size={{ width: p.width, height: p.height }} onChange={(next) => patch({ radius: next })} /> },
    ],
    reset: () => patch({ border: clone(DEFAULTS.border), radius: clone(DEFAULTS.radius) }),
  });

  sections.push({
    id: 'spacing',
    title: 'Отступы',
    items: [
      { key: 'padding-editor', label: 'Внутренний отступ', wide: true, element: <SpacingEditor title="Внутренний отступ" value={p.padding} onChange={(next) => patch({ padding: next })} /> },
      { key: 'margin-editor', label: 'Внешний отступ', wide: true, element: <SpacingEditor title="Внешний отступ" value={p.margin} onChange={(next) => patch({ margin: next })} /> },
    ],
    reset: () => patch({ padding: clone(DEFAULTS.padding), margin: clone(DEFAULTS.margin) }),
  });

  sections.push({
    id: 'effects',
    title: 'Тени, свечение и блюр',
    items: [
      { key: 'shadow-editor', label: 'Тень', wide: true, element: <ShadowEditor shadow={p.shadow} onChange={(next) => patch({ shadow: next })} /> },
      {
        key: 'glow-editor',
        label: 'Свечение',
        wide: true,
        element: (
          <div className="effects-editor">
            <label className="switch-check"><input type="checkbox" checked={p.glow.enabled} onChange={(event) => patch({ glow: { ...p.glow, enabled: event.target.checked } })} /><span>Включено</span></label>
            {p.glow.enabled ? (
              <>
                <div className="fill-row"><span className="inspector-item-label">Цвет свечения</span><ColorInput value={p.glow.color} onChange={(color) => patch({ glow: { ...p.glow, color } })} ariaLabel="Цвет свечения" /></div>
                <div className="fill-row"><span className="inspector-item-label">Размытие</span><NumInput value={p.glow.blur} min={0} max={200} onChange={(blur) => patch({ glow: { ...p.glow, blur } })} suffix="px" ariaLabel="Размытие свечения" /></div>
              </>
            ) : null}
          </div>
        ),
      },
      { key: 'blur-editor', label: 'Размытие фона (blur)', element: <div className="range-row"><input type="range" min={0} max={40} value={p.blur} aria-label="Размытие" onChange={(event) => patch({ blur: Number(event.target.value) })} /><NumInput value={p.blur} min={0} max={40} onChange={(blur) => patch({ blur })} suffix="px" ariaLabel="Размытие: число" /></div> },
    ],
    reset: () => patch({ shadow: clone(DEFAULTS.shadow), glow: clone(DEFAULTS.glow), blur: DEFAULTS.blur }),
  });

  const typo = p.typography;
  const setTypo = (next: Partial<Typography>) => patch({ typography: { ...typo, ...next } });
  sections.push({
    id: 'typography',
    title: 'Типографика',
    items: [
      { key: 'fontFamily', label: 'Шрифт', wide: true, element: <select className="select-input" value={FONT_FAMILIES.some((font) => font.value === typo.fontFamily) ? typo.fontFamily : FONT_FAMILIES[0].value} onChange={(event) => setTypo({ fontFamily: event.target.value })} aria-label="Семейство шрифтов">{FONT_FAMILIES.map((font) => <option key={font.value} value={font.value}>{font.label}</option>)}</select> },
      { key: 'fontSize', label: 'Размер шрифта', element: <NumInput value={typo.fontSize} min={6} max={400} onChange={(fontSize) => setTypo({ fontSize })} suffix="px" ariaLabel="Размер шрифта" /> },
      { key: 'fontWeight', label: 'Насыщенность', element: <select className="select-input" value={typo.fontWeight} onChange={(event) => setTypo({ fontWeight: Number(event.target.value) })} aria-label="Насыщенность шрифта">{[100, 200, 300, 400, 500, 600, 700, 800, 900].map((weight) => <option key={weight} value={weight}>{weight} · {weight <= 300 ? 'тонкий' : weight === 400 ? 'обычный' : weight === 500 ? 'средний' : weight === 600 ? 'полужирный' : weight === 700 ? 'жирный' : 'очень жирный'}</option>)}</select> },
      { key: 'textColor', label: 'Цвет текста', element: <ColorInput value={typo.color} onChange={(color) => setTypo({ color })} ariaLabel="Цвет текста" /> },
      { key: 'lineHeight', label: 'Межстрочный интервал', element: <NumInput value={typo.lineHeight} min={0.6} max={4} step={0.05} onChange={(lineHeight) => setTypo({ lineHeight })} ariaLabel="Межстрочный интервал" /> },
      { key: 'letterSpacing', label: 'Межбуквенный интервал', element: <NumInput value={typo.letterSpacing} min={-10} max={40} step={0.1} onChange={(letterSpacing) => setTypo({ letterSpacing })} suffix="px" ariaLabel="Межбуквенный интервал" /> },
      {
        key: 'textAlign',
        label: 'Горизонтально',
        wide: true,
        element: (
          <div className="seg-row" role="group" aria-label="Выравнивание текста по горизонтали">
            {([['left', <AlignLeft key="l" size={13} />, 'Слева'], ['center', <AlignCenter key="c" size={13} />, 'По центру'], ['right', <AlignRight key="r" size={13} />, 'Справа']] as const).map(([value, icon, title]) => (
              <button key={value} type="button" className={`seg-btn ${typo.textAlign === value ? 'is-active' : ''}`} title={title} onClick={() => setTypo({ textAlign: value })}>{icon}</button>
            ))}
          </div>
        ),
      },
      {
        key: 'verticalAlign',
        label: 'Вертикально',
        wide: true,
        element: (
          <div className="seg-row" role="group" aria-label="Выравнивание текста по вертикали">
            {([['top', <ArrowUpToLine key="t" size={13} />, 'Сверху'], ['center', <AlignCenter key="c" size={13} />, 'По центру'], ['bottom', <ArrowDownToLine key="b" size={13} />, 'Снизу']] as const).map(([value, icon, title]) => (
              <button key={value} type="button" className={`seg-btn ${typo.verticalAlign === value ? 'is-active' : ''}`} title={title} onClick={() => setTypo({ verticalAlign: value })}>{icon}</button>
            ))}
          </div>
        ),
      },
      {
        key: 'textStyle',
        label: 'Начертание',
        wide: true,
        element: (
          <div className="seg-row" role="group" aria-label="Начертание">
            <button type="button" className={`seg-btn ${typo.italic ? 'is-active' : ''}`} onClick={() => setTypo({ italic: !typo.italic })}><em>Курсив</em></button>
            <button type="button" className={`seg-btn ${typo.underline ? 'is-active' : ''}`} onClick={() => setTypo({ underline: !typo.underline })}><u>Подчёркнутый</u></button>
            <button type="button" className={`seg-btn ${typo.uppercase ? 'is-active' : ''}`} onClick={() => setTypo({ uppercase: !typo.uppercase })}>КАПС</button>
          </div>
        ),
      },
    ],
    reset: () => patch({ typography: clone(DEFAULTS.typography) }),
  });

  const hasAnyRules = project.logic.filter((rule) => rule.sourceId === node.id).length;

  return (
    <div className="inspector">
      <div className="inspector-header">
        <div className="inspector-node">
          <span className="inspector-node-glyph">{definition.glyph}</span>
          <div className="inspector-node-title">
            {renaming !== null ? (
              <input
                autoFocus
                className="text-input compact"
                value={renaming}
                onChange={(event) => setRenaming(event.target.value)}
                onBlur={() => { if (renaming.trim()) renameNode(node.id, renaming.trim()); setRenaming(null); }}
                onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); if (event.key === 'Escape') setRenaming(null); }}
                aria-label="Имя компонента"
              />
            ) : (
              <button type="button" className="inspector-node-name" title="Нажмите, чтобы переименовать" onClick={() => setRenaming(node.name)}>{node.name}</button>
            )}
            <small>{definition.label} · <code>{node.kind}</code>{node.extra?.extensionId ? ` · расширение ${String(node.extra.extensionId)}` : ''}</small>
          </div>
          <div className="inspector-node-actions">
            <IconButton icon={p.visible === false ? <EyeOff size={14} /> : <Eye size={14} />} title={p.visible === false ? 'Показать компонент' : 'Скрыть компонент'} active={p.visible === false} onClick={() => patch({ visible: p.visible === false })} size={14} />
            <IconButton icon={<Copy size={14} />} title="Дублировать (Ctrl+D)" onClick={() => duplicateNodes([node.id])} size={14} />
            <IconButton icon={<Trash2 size={14} />} title="Удалить (Delete)" danger onClick={() => deleteNodes([node.id])} size={14} />
          </div>
        </div>
        <div className="inspector-tools">
          <button type="button" className="btn btn-ghost btn-xs" title="Скопировать заливку, рамку, радиусы, отступы, тени и типографику" onClick={copyStyle}><ClipboardCopy size={12} /> Копировать стиль</button>
          <button type="button" className="btn btn-ghost btn-xs" title={propsClipboard ? 'Применить скопированный стиль к выбранному компоненту' : 'Сначала скопируйте стиль другого компонента'} disabled={!propsClipboard} onClick={pasteStyle}><ClipboardPaste size={12} /> Вставить стиль</button>
          <button type="button" className={`btn btn-ghost btn-xs ${hasAnyRules ? 'is-accent' : ''}`} title="Открыть правила событий компонента" onClick={() => setUI({ rightTab: 'events', rightOpen: true })}>События{hasRules ? ` · ${project.logic.filter((rule) => rule.sourceId === node.id).length}` : ''}</button>
        </div>
        <div className="palette-search inspector-filter">
          <Search size={13} />
          <input
            className="text-input compact"
            placeholder="Фильтр свойств: например «тень» или «радиус»"
            value={filter}
            onChange={(event) => setUI({ inspectorFilter: event.target.value })}
            aria-label="Фильтр свойств инспектора"
          />
          {filter ? <button type="button" className="clear-btn" onClick={() => setUI({ inspectorFilter: '' })} title="Сбросить фильтр" aria-label="Сбросить фильтр"><X size={13} /></button> : null}
        </div>
        {normalizedFilter && sections.every((section) => !fieldMatches(normalizedFilter, section.title) && !section.items.some((item) => fieldMatches(normalizedFilter, item.label, item.key))) ? (
          <p className="inspector-hint">По запросу «{filter}» ничего не найдено. Попробуйте «заливка», «тень», «радиус», «шрифт», «X», «содержимое».</p>
        ) : null}
      </div>
      <div className="inspector-scroll">
        {sections.map((section) => <InspectorSectionView key={section.id} section={section} filter={normalizedFilter} />)}
        <div className="inspector-meta">
          <span>ID: <code>{node.id}</code></span>
          <span>Родитель: {node.parentId ? <code>{screenNodeName(project, node.parentId)}</code> : 'экран'}</span>
        </div>
      </div>
    </div>
  );
}

function screenNodeName(project: ReturnType<typeof useStudio.getState>['project'], id: string): string {
  for (const screen of project.screens) {
    const found = screen.nodes.find((node) => node.id === id);
    if (found) return found.name;
  }
  return id;
}

export { READONLY_KEYS };
