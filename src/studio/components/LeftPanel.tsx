import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FilePlus2,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Monitor,
  Plus,
  Search,
  Smartphone,
  Star,
  Trash2,
  Upload,
  Variable,
  X,
  AppWindow,
  Layers,
  Radio,
  Package,
  Sparkles,
  CornerDownRight,
} from 'lucide-react';
import {
  APP_VERSION,
  deviceSize,
  type InstalledExtension,
  type ProjectVariable,
  type Resource,
  type Screen,
} from '../model';
import {
  getComponentDef,
  getComponents,
  paletteCategories,
  type ComponentDefinition,
} from '../registry';
import { useActiveScreen, useStudio, type LeftTab } from '../store';
import {
  ACTION_CATALOG,
  EVENT_DESCRIPTIONS,
  EVENT_LABELS,
  NODE_EVENTS,
  SCREEN_EVENTS,
  createAction,
} from '../logicHelpers';
import { BUNDLED_EXTENSION_CATALOG } from '../extensions';
import { Badge, DynamicIcon, IconButton, Modal, Tip } from './ui';
import { confirmDialog } from '../confirm';

/* -------------------------------------------------------------------------- */
/*  Shared small controls                                                     */
/* -------------------------------------------------------------------------- */

function PanelTabs() {
  const leftTab = useStudio((state) => state.ui.leftTab);
  const setUI = useStudio((state) => state.setUI);
  const resourcesCount = useStudio((state) => state.project.resources.length);
  const tabs: { id: LeftTab; label: string; icon: React.ReactNode }[] = [
    { id: 'project', label: 'Проект', icon: <Layers size={14} /> },
    { id: 'components', label: 'Компоненты', icon: <Package size={14} /> },
    { id: 'resources', label: 'Ресурсы', icon: <ImageIcon size={14} /> },
    { id: 'search', label: 'Поиск', icon: <Search size={14} /> },
  ];
  return (
    <div className="panel-tabs" role="tablist" aria-label="Левая панель">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={leftTab === tab.id}
          className={`panel-tab ${leftTab === tab.id ? 'is-active' : ''}`}
          title={tab.label}
          onClick={() => setUI({ leftTab: tab.id })}
        >
          {tab.icon}
          <span>{tab.label}</span>
          {tab.id === 'resources' && resourcesCount > 0 ? <em className="panel-tab-count">{resourcesCount}</em> : null}
        </button>
      ))}
    </div>
  );
}

const WindowIcon = AppWindow;

export default function LeftPanel() {
  const leftTab = useStudio((state) => state.ui.leftTab);
  return (
    <div className="left-panel-inner">
      <PanelTabs />
      <div className="panel-scroll">
        {leftTab === 'project' ? <ProjectTab /> : null}
        {leftTab === 'components' ? <ComponentsTab /> : null}
        {leftTab === 'resources' ? <ResourcesTab /> : null}
        {leftTab === 'search' ? <UniversalSearch autoFocus={false} /> : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Project tab                                                               */
/* -------------------------------------------------------------------------- */

function InlineName({ value, onCommit, className = '', placeholder = '' }: { value: string; onCommit: (next: string) => void; className?: string; placeholder?: string }) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  React.useEffect(() => {
    if (!focused) setDraft(value);
  }, [value, focused]);
  return (
    <input
      className={`text-input ${className}`}
      value={focused ? draft : value}
      placeholder={placeholder}
      onFocus={() => { setFocused(true); setDraft(value); }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => { setFocused(false); const next = draft.trim(); if (next && next !== value) onCommit(next); else setDraft(value); }}
      onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); if (event.key === 'Escape') { setDraft(value); (event.target as HTMLInputElement).blur(); } }}
    />
  );
}

function Section({ title, action, children, defaultOpen = true, count }: { title: string; action?: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean; count?: number | string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="side-section">
      <div className="side-section-head">
        <button type="button" className="side-section-toggle" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>{title}</span>
          {count !== undefined ? <em className="side-section-count">{count}</em> : null}
        </button>
        {action ? <div className="side-section-action">{action}</div> : null}
      </div>
      {open ? <div className="side-section-body">{children}</div> : null}
    </section>
  );
}

function ScreenRow({ screen, active, isStart, index, total }: { screen: Screen; active: boolean; isStart: boolean; index: number; total: number }) {
  const setActiveScreen = useStudio((state) => state.setActiveScreen);
  const setStartScreen = useStudio((state) => state.setStartScreen);
  const duplicateScreen = useStudio((state) => state.duplicateScreen);
  const deleteScreen = useStudio((state) => state.deleteScreen);
  const updateScreen = useStudio((state) => state.updateScreen);
  const [editing, setEditing] = useState(false);
  const WindowGlyph = screen.type === 'window' ? WindowIcon : Monitor;
  return (
    <div className={`screen-row ${active ? 'is-active' : ''}`} onClick={() => setActiveScreen(screen.id)}>
      <span className="screen-row-icon"><WindowGlyph size={14} /></span>
      <div className="screen-row-main">
        {editing ? (
          <InlineName
            value={screen.name}
            placeholder="Название экрана"
            onCommit={(next) => { updateScreen(screen.id, { name: next }); setEditing(false); }}
          />
        ) : (
          <button type="button" className="screen-row-name" onDoubleClick={() => setEditing(true)} title="Двойной клик — переименовать">
            {screen.name}
          </button>
        )}
        <span className="screen-row-meta">
          {screen.type === 'window' ? 'Окно' : 'Экран'} · {screen.nodes.length} комп.
          {isStart ? <em className="screen-start-tag">старт</em> : null}
        </span>
      </div>
      <div className="row-actions" onClick={(event) => event.stopPropagation()}>
        {!isStart ? <IconButton icon={<Radio size={13} />} title="Сделать стартовым" onClick={() => setStartScreen(screen.id)} size={13} /> : null}
        <IconButton icon={<Copy size={13} />} title="Дублировать экран" onClick={() => duplicateScreen(screen.id)} size={13} />
        <IconButton icon={<Trash2 size={13} />} title={total <= 1 ? 'Нельзя удалить последний экран' : 'Удалить экран'} danger disabled={total <= 1} onClick={() => { void confirmDialog(`Удалить экран «${screen.name}» вместе с его компонентами?`, { title: 'Удаление экрана', okLabel: 'Удалить', cancelLabel: 'Отмена' }).then((ok) => { if (ok) deleteScreen(screen.id); }); }} size={13} />
      </div>
      <span className="sr-only">{index + 1}</span>
    </div>
  );
}

function VariableRow({ variable, canRemove }: { variable: ProjectVariable; canRemove: boolean }) {
  const updateVariable = useStudio((state) => state.updateVariable);
  const removeVariable = useStudio((state) => state.removeVariable);
  const [nameDraft, setNameDraft] = useState(variable.name);
  const [focused, setFocused] = useState(false);
  React.useEffect(() => { if (!focused) setNameDraft(variable.name); }, [variable.name, focused]);
  const commitName = () => {
    const next = nameDraft.trim();
    if (next && next !== variable.name) updateVariable(variable.name, { name: next });
    else setNameDraft(variable.name);
    setFocused(false);
  };
  const initialValue = variable.type === 'boolean' ? String(variable.initial === true) : String(variable.initial ?? '');
  return (
    <div className="variable-row">
      <div className="variable-row-top">
        <input
          className="text-input mono"
          value={focused ? nameDraft : variable.name}
          onFocus={() => { setFocused(true); setNameDraft(variable.name); }}
          onChange={(event) => setNameDraft(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); }}
          aria-label="Имя переменной"
          title="Имя переменной (латиница, цифры, _)"
        />
        <select
          className="select-input compact"
          value={variable.type}
          aria-label="Тип переменной"
          onChange={(event) => {
            const type = event.target.value as ProjectVariable['type'];
            const initial: string | number | boolean = type === 'number' ? 0 : type === 'boolean' ? false : String(variable.initial ?? '');
            updateVariable(variable.name, { type, initial });
          }}
        >
          <option value="string">строка</option>
          <option value="number">число</option>
          <option value="boolean">логический</option>
        </select>
        <IconButton icon={<Trash2 size={12} />} title="Удалить переменную" danger disabled={!canRemove || variable.name === 'counter'} onClick={() => removeVariable(variable.name)} size={12} />
      </div>
      <div className="variable-row-bottom">
        {variable.type === 'boolean' ? (
          <select
            className="select-input compact"
            value={initialValue}
            aria-label="Начальное значение"
            onChange={(event) => updateVariable(variable.name, { initial: event.target.value === 'true' })}
          >
            <option value="false">false — выключено</option>
            <option value="true">true — включено</option>
          </select>
        ) : (
          <input
            className="text-input compact"
            type={variable.type === 'number' ? 'number' : 'text'}
            value={initialValue}
            aria-label="Начальное значение"
            placeholder="Начальное значение"
            onChange={(event) => {
              if (variable.type === 'number') {
                const parsed = Number(event.target.value);
                updateVariable(variable.name, { initial: Number.isFinite(parsed) ? parsed : 0 });
              } else {
                updateVariable(variable.name, { initial: event.target.value });
              }
            }}
          />
        )}
        <input
          className="text-input compact"
          value={variable.description ?? ''}
          placeholder="Описание"
          aria-label="Описание переменной"
          onChange={(event) => updateVariable(variable.name, { description: event.target.value })}
        />
      </div>
    </div>
  );
}

function ProjectTab() {
  const project = useStudio((state) => state.project);
  const activeScreen = useActiveScreen();
  const addScreen = useStudio((state) => state.addScreen);
  const updateSettings = useStudio((state) => state.updateSettings);
  const updateScreen = useStudio((state) => state.updateScreen);
  const addVariable = useStudio((state) => state.addVariable);
  const setUI = useStudio((state) => state.setUI);
  const setProjectName = useStudio((state) => state.mutate);
  const desktopSize = deviceSize(project, 'desktop');
  const mobileSize = deviceSize(project, 'mobile');

  return (
    <div className="project-tab">
      <Section title="Экраны и окна" count={project.screens.length} action={
        <>
          <IconButton icon={<FilePlus2 size={14} />} title="Новый экран" onClick={() => addScreen('screen')} size={13} />
          <IconButton icon={<AppWindow size={14} />} title="Новое окно" onClick={() => addScreen('window')} size={13} />
        </>
      }>
        <div className="screen-list">
          {project.screens.map((screen, index) => (
            <ScreenRow key={screen.id} screen={screen} index={index} total={project.screens.length} active={screen.id === activeScreen.id} isStart={screen.id === project.startScreenId} />
          ))}
        </div>
        {activeScreen ? (
          <div className="screen-details">
            <label className="field">
              <span>Описание активного экрана</span>
              <textarea
                className="text-area compact"
                rows={2}
                value={activeScreen.description}
                placeholder="Например: главный экран с приветствием"
                onChange={(event) => updateScreen(activeScreen.id, { description: event.target.value })}
              />
            </label>
            <div className="screen-type-switch">
              <button type="button" className={activeScreen.type === 'screen' ? 'is-active' : ''} onClick={() => updateScreen(activeScreen.id, { type: 'screen' })}><Monitor size={13} /> Экран</button>
              <button type="button" className={activeScreen.type === 'window' ? 'is-active' : ''} onClick={() => updateScreen(activeScreen.id, { type: 'window' })}><WindowIcon size={13} /> Окно</button>
            </div>
          </div>
        ) : null}
      </Section>

      <Section title="Переменные" count={project.variables.length} action={<IconButton icon={<Plus size={14} />} title="Добавить переменную" onClick={() => addVariable()} size={13} />}>
        {project.variables.length === 0 ? <Tip>Переменных пока нет. Добавьте переменную, чтобы использовать условия и счётчики в логике.</Tip> : null}
        <div className="variable-list">
          {project.variables.map((variable) => (
            <VariableRow key={variable.name} variable={variable} canRemove={project.variables.length > 1} />
          ))}
        </div>
        <p className="side-hint"><Variable size={12} /> В текстах и сообщениях используйте <code>{'{{имя}}'}</code> для подстановки значения.</p>
      </Section>

      <Section title="Настройки проекта" defaultOpen={false}>
        <label className="field">
          <span>Название проекта</span>
          <InlineName value={project.name} placeholder="Моё приложение" onCommit={(next) => setProjectName((draft) => { draft.name = next; })} />
        </label>
        <label className="field">
          <span>Описание</span>
          <textarea className="text-area compact" rows={2} value={project.description} placeholder="Кратко о приложении" onChange={(event) => setProjectName((draft) => { draft.description = event.target.value; })} />
        </label>
        <div className="field-grid-2">
          <label className="field">
            <span>Идентификатор</span>
            <input className="text-input mono" value={project.settings.identifier} placeholder="com.example.app" onChange={(event) => updateSettings({ identifier: event.target.value })} />
          </label>
          <label className="field">
            <span>Версия приложения</span>
            <input className="text-input mono" value={project.settings.appVersion} placeholder="0.1.0" onChange={(event) => updateSettings({ appVersion: event.target.value })} />
          </label>
        </div>
        <label className="field">
          <span>Автор</span>
          <input className="text-input" value={project.settings.author} placeholder="Имя или компания" onChange={(event) => updateSettings({ author: event.target.value })} />
        </label>
        <div className="field-grid-2">
          <label className="field">
            <span>Холст Desktop, px</span>
            <div className="pair-inputs">
              <input className="text-input mono" type="number" min={240} max={7680} value={desktopSize.width} onChange={(event) => updateSettings({ desktop: { ...project.settings.desktop, width: Math.max(240, Math.min(7680, Number(event.target.value) || 240)) } })} />
              <input className="text-input mono" type="number" min={240} max={7680} value={desktopSize.height} onChange={(event) => updateSettings({ desktop: { ...project.settings.desktop, height: Math.max(240, Math.min(7680, Number(event.target.value) || 240)) } })} />
            </div>
          </label>
          <label className="field">
            <span>Холст Mobile, px</span>
            <div className="pair-inputs">
              <input className="text-input mono" type="number" min={240} max={7680} value={mobileSize.width} onChange={(event) => updateSettings({ mobile: { ...project.settings.mobile, width: Math.max(240, Math.min(7680, Number(event.target.value) || 240)) } })} />
              <input className="text-input mono" type="number" min={240} max={7680} value={mobileSize.height} onChange={(event) => updateSettings({ mobile: { ...project.settings.mobile, height: Math.max(240, Math.min(7680, Number(event.target.value) || 240)) } })} />
            </div>
          </label>
        </div>
        <label className="field">
          <span>Акцентный цвет</span>
          <div className="color-row">
            <input type="color" className="color-swatch" value={/^#[0-9a-f]{6}$/i.test(project.settings.accent) ? project.settings.accent : '#7c6cff'} onChange={(event) => updateSettings({ accent: event.target.value })} aria-label="Акцентный цвет" />
            <input className="text-input mono" value={project.settings.accent} onChange={(event) => updateSettings({ accent: event.target.value })} />
          </div>
        </label>
      </Section>

      <Section title="О документе" defaultOpen={false}>
        <dl className="meta-list">
          <dt>Формат</dt><dd>{project.format} · v{project.version}</dd>
          <dt>ID проекта</dt><dd className="mono">{project.id}</dd>
          <dt>Создан</dt><dd>{new Date(project.createdAt).toLocaleString('ru-RU')}</dd>
          <dt>Изменён</dt><dd>{new Date(project.updatedAt).toLocaleString('ru-RU')}</dd>
          <dt>Компонентов</dt><dd>{project.screens.reduce((sum, screen) => sum + screen.nodes.length, 0)}</dd>
          <dt>Правил логики</dt><dd>{project.logic.length}</dd>
          <dt>Расширений</dt><dd>{project.extensions.length}</dd>
          <dt>Студия</dt><dd>Tauri Studio {APP_VERSION}</dd>
        </dl>
        <p className="side-hint"><Sparkles size={12} /> Этап 3 · Проекты и хранение. Автосохранение работает в этом браузере, а сохранение в файл — через меню «Файл».</p>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => setUI({ projectCenterOpen: true })}><FolderOpen size={14} /> Центр проектов</button>
      </Section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Components palette                                                        */
/* -------------------------------------------------------------------------- */

function PaletteTile({ definition, favorite, onPreview }: { definition: ComponentDefinition; favorite: boolean; onPreview: (definition: ComponentDefinition) => void }) {
  const addComponent = useStudio((state) => state.addComponent);
  const toggleFavorite = useStudio((state) => state.toggleFavorite);
  const setUI = useStudio((state) => state.setUI);
  return (
    <div
      className="palette-tile"
      draggable
      role="button"
      tabIndex={0}
      title={`${definition.description}\nПеретащите на холст или нажмите, чтобы добавить. Правый клик — описание компонента.`}
      onDragStart={(event) => {
        event.dataTransfer.setData('application/x-tauri-component', definition.kind);
        event.dataTransfer.setData('text/plain', definition.kind);
        event.dataTransfer.effectAllowed = 'copy';
        setUI({ view: 'design' });
      }}
      onClick={() => addComponent(definition.kind)}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); addComponent(definition.kind); } }}
      onContextMenu={(event) => { event.preventDefault(); onPreview(definition); }}
    >
      <span className="palette-glyph">{definition.glyph}</span>
      <span className="palette-text">
        <strong>{definition.label}</strong>
        <small>{definition.kind}</small>
      </span>
      <button
        type="button"
        className={`palette-star ${favorite ? 'is-active' : ''}`}
        title={favorite ? 'Убрать из избранного' : 'В избранное'}
        aria-label={favorite ? 'Убрать из избранного' : 'В избранное'}
        onClick={(event) => { event.stopPropagation(); toggleFavorite(definition.kind); }}
      >
        <Star size={12} fill={favorite ? 'currentColor' : 'none'} />
      </button>
      <span className="palette-add"><Plus size={12} /></span>
    </div>
  );
}

function ComponentsTab() {
  const project = useStudio((state) => state.project);
  const addComponent = useStudio((state) => state.addComponent);
  const favorites = useStudio((state) => state.preferences.favorites);
  const recent = useStudio((state) => state.preferences.recentComponents);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [previewDef, setPreviewDef] = useState<ComponentDefinition | null>(null);
  const definitions = useMemo(() => getComponents(project.extensions), [project.extensions]);
  const palette = useMemo(() => definitions.filter((definition) => !definition.hiddenInPalette), [definitions]);
  const groups = useMemo(() => paletteCategories(definitions), [definitions]);
  const categories = useMemo(() => groups.map((group) => group.category), [groups]);
  const normalized = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    return palette.filter((definition) => {
      if (category !== 'all' && definition.category !== category) return false;
      if (!normalized) return true;
      const haystack = [definition.label, definition.kind, definition.description, definition.category, ...definition.tags, ...definition.keywords].join(' ').toLowerCase();
      return normalized.split(/\s+/).every((part) => haystack.includes(part));
    });
  }, [palette, category, normalized]);

  const filteredGroups = useMemo(() => {
    const map = new Map<string, ComponentDefinition[]>();
    for (const definition of filtered) {
      const list = map.get(definition.category) ?? [];
      list.push(definition);
      map.set(definition.category, list);
    }
    const order = categories;
    return [...map.entries()].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  }, [filtered, categories]);

  const libraryComponents = palette.filter((definition) => Boolean(definition.extensionId));
  const favoriteDefs = palette.filter((definition) => favorites.includes(definition.kind));
  const recentDefs = recent.map((kind) => palette.find((definition) => definition.kind === kind)).filter((definition): definition is ComponentDefinition => Boolean(definition) && !favorites.includes(definition!.kind)).slice(0, 8);

  return (
    <div className="components-tab">
      <div className="palette-search">
        <Search size={14} />
        <input
          className="text-input compact"
          placeholder="Найти компонент…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Поиск компонентов"
        />
        {query ? <button type="button" className="clear-btn" onClick={() => setQuery('')} aria-label="Очистить"><X size={13} /></button> : null}
      </div>
      <div className="chip-row" role="group" aria-label="Категории компонентов">
        <button type="button" className={`chip ${category === 'all' ? 'is-active' : ''}`} onClick={() => setCategory('all')}>Все · {palette.length}</button>
        {categories.map((item) => (
          <button key={item} type="button" className={`chip ${category === item ? 'is-active' : ''}`} onClick={() => setCategory(item)}>{item}</button>
        ))}
      </div>
      {libraryComponents.length ? (
        <div className="palette-auto" role="note">
          <Sparkles size={13} />
          <span><strong>Библиотеки подключены автоматически:</strong> {libraryComponents.length} комп. из {project.extensions.length} расш. Ищите категорию «Расширения».</span>
        </div>
      ) : null}

      {!normalized && category === 'all' && favoriteDefs.length ? (
        <section className="palette-group">
          <h4><Star size={12} /> Избранное</h4>
          <div className="palette-grid">{favoriteDefs.map((definition) => <PaletteTile key={definition.kind} definition={definition} favorite onPreview={setPreviewDef} />)}</div>
        </section>
      ) : null}
      {!normalized && category === 'all' && recentDefs.length ? (
        <section className="palette-group">
          <h4><Sparkles size={12} /> Недавние</h4>
          <div className="palette-grid">{recentDefs.map((definition) => <PaletteTile key={definition.kind} definition={definition} favorite={false} onPreview={setPreviewDef} />)}</div>
        </section>
      ) : null}

      {filteredGroups.length === 0 ? (
        <div className="empty-state">
          <Search size={20} />
          <strong>Ничего не найдено</strong>
          <span>Попробуйте другой запрос или установите расширение с нужными компонентами.</span>
        </div>
      ) : null}

      {filteredGroups.map(([groupCategory, items]) => (
        <section className="palette-group" key={groupCategory}>
          <h4>{groupCategory} <em>{items.length}</em></h4>
          <div className="palette-grid">
            {items.map((definition) => (
              <PaletteTile key={definition.kind} definition={definition} favorite={favorites.includes(definition.kind)} onPreview={setPreviewDef} />
            ))}
          </div>
        </section>
      ))}
      <p className="side-hint"><CornerDownRight size={12} /> Перетащите плитку на холст или нажмите на неё. Звёздочка добавляет компонент в избранное, правый клик по плитке открывает карточку компонента.</p>
      {previewDef ? (
        <Modal
          title={previewDef.label}
          subtitle={`${previewDef.kind} · ${previewDef.category}`}
          icon={<span className="palette-glyph">{previewDef.glyph}</span>}
          size="sm"
          onClose={() => setPreviewDef(null)}
          footer={(
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPreviewDef(null)}>Закрыть</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  addComponent(previewDef.kind);
                  setPreviewDef(null);
                }}
              >
                <Plus size={14} /> Добавить на холст
              </button>
            </>
          )}
        >
          <div className="palette-preview">
            <p className="palette-preview-desc">{previewDef.description || 'Описание для этого компонента не задано.'}</p>
            <dl className="palette-preview-meta">
              <div><dt>Базовый компонент</dt><dd><code>{previewDef.baseKind}</code></dd></div>
              <div><dt>Размер по умолчанию</dt><dd>{previewDef.defaultSize[0]} × {previewDef.defaultSize[1]} px</dd></div>
              <div><dt>Контейнер</dt><dd>{previewDef.container ? 'Да — можно вкладывать компоненты' : 'Нет'}</dd></div>
              <div><dt>Источник</dt><dd>{previewDef.extensionId ? `Расширение ${previewDef.extensionId}` : 'Встроенный компонент'}</dd></div>
            </dl>
            {previewDef.tags.length ? (
              <div className="chip-row">{previewDef.tags.map((tag) => <span className="chip" key={tag}>{tag}</span>)}</div>
            ) : null}
            {previewDef.fields.length ? (
              <div className="palette-preview-fields">
                <h5>Настраиваемые поля</h5>
                <ul>
                  {previewDef.fields.map((field) => <li key={field.key}><strong>{field.label}</strong><code>{field.key}</code><em>{field.type}</em></li>)}
                </ul>
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Resources tab                                                             */
/* -------------------------------------------------------------------------- */

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(2)} МБ`;
}

function ResourceCard({ resource, selectedNodeId, selectedKind }: { resource: Resource; selectedNodeId: string | null; selectedKind: string | null }) {
  const removeResource = useStudio((state) => state.removeResource);
  const renameResource = useStudio((state) => state.renameResource);
  const updateNodeProps = useStudio((state) => state.updateNodeProps);
  const log = useStudio((state) => state.log);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(resource.name);
  const canApply = Boolean(selectedNodeId) && ['Image', 'Avatar', 'Video', 'Audio'].includes(selectedKind ?? '');
  const previewable = resource.dataUrl && (resource.mime.startsWith('image/') || resource.mime.startsWith('video/') || resource.mime.startsWith('audio/'));
  const requiresImage = selectedKind === 'Image' || selectedKind === 'Avatar';
  return (
    <div className="resource-card">
      <div className="resource-thumb">
        {previewable && resource.mime.startsWith('image/') ? <img src={resource.dataUrl} alt={resource.name} /> : null}
        {previewable && resource.mime.startsWith('video/') ? <video src={resource.dataUrl} muted /> : null}
        {previewable && resource.mime.startsWith('audio/') ? <DynamicIcon name="AudioLines" size={22} /> : null}
        {!previewable ? <DynamicIcon name="File" size={22} /> : null}
      </div>
      <div className="resource-info">
        {editing ? (
          <InlineName
            value={resource.name}
            onCommit={(next) => { renameResource(resource.id, next); setEditing(false); }}
          />
        ) : (
          <button type="button" className="resource-name" title="Двойной клик — переименовать" onDoubleClick={() => { setDraft(resource.name); setEditing(true); }}>{resource.name}</button>
        )}
        <small>{resource.mime} · {formatBytes(resource.size)}</small>
        <div className="resource-actions">
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            disabled={!canApply}
            title={canApply ? `Назначить выбранному компоненту (${selectedKind})` : 'Выберите на холсте Image, Avatar, Video или Audio'}
            onClick={() => {
              if (!selectedNodeId || !canApply) return;
              if (requiresImage && !resource.mime.startsWith('image/')) {
                log('warn', 'Для Image и Avatar подходят только изображения.');
                return;
              }
              if (selectedKind === 'Video' && !resource.mime.startsWith('video/')) { log('warn', 'Для Video нужен видеофайл.'); return; }
              if (selectedKind === 'Audio' && !resource.mime.startsWith('audio/')) { log('warn', 'Для Audio нужен аудиофайл.'); return; }
              updateNodeProps(selectedNodeId, { resourceId: resource.id });
              log('success', `Ресурс «${resource.name}» назначен компоненту.`);
            }}
          >Применить</button>
          <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setDraft(resource.name); setEditing(true); }}>Имя</button>
          <button type="button" className="btn btn-ghost btn-xs danger" title="Удалить ресурс" onClick={() => { void confirmDialog(`Удалить ресурс «${resource.name}»? Ссылки на него в компонентах будут очищены.`, { title: 'Удаление ресурса', okLabel: 'Удалить', cancelLabel: 'Отмена' }).then((ok) => { if (ok) removeResource(resource.id); }); }}><Trash2 size={12} /></button>
        </div>
      </div>
    </div>
  );
}

function ResourcesTab() {
  const project = useStudio((state) => state.project);
  const activeScreen = useActiveScreen();
  const selectedIds = useStudio((state) => state.selectedIds);
  const addResources = useStudio((state) => state.addResources);
  const setUI = useStudio((state) => state.setUI);
  const inputRef = useRef<HTMLInputElement>(null);
  const selectedNode = activeScreen?.nodes.find((node) => node.id === selectedIds[0]) ?? null;
  const usedIds = useMemo(() => {
    const used = new Set<string>();
    for (const screen of project.screens) for (const node of screen.nodes) if (node.props.resourceId) used.add(node.props.resourceId);
    return used;
  }, [project.screens]);
  return (
    <div className="resources-tab">
      <div className="resources-head">
        <button type="button" className="btn btn-primary btn-block" onClick={() => inputRef.current?.click()}><Upload size={14} /> Импортировать файлы</button>
        <input
          ref={inputRef}
          type="file"
          hidden
          multiple
          accept="image/*,video/*,audio/*,.svg,.woff,.woff2,.ttf"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            if (files.length) void addResources(files);
            event.target.value = '';
          }}
        />
        <p className="side-hint"><Globe size={12} /> Файлы до 8 МБ встраиваются в JSON проекта как data URL и попадают в сгенерированное приложение. Более крупные ресурсы используйте по URL.</p>
      </div>
      <div className="resources-dropzone" onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }} onDrop={(event) => { event.preventDefault(); const files = Array.from(event.dataTransfer.files ?? []); if (files.length) void addResources(files); }}>
        <Upload size={16} />
        <span>Перетащите файлы сюда, чтобы импортировать</span>
      </div>
      {project.resources.length === 0 ? (
        <div className="empty-state">
          <ImageIcon size={20} />
          <strong>Ресурсов пока нет</strong>
          <span>Импортируйте изображение, видео или аудио и назначьте его выбранному компоненту.</span>
        </div>
      ) : (
        <div className="resource-list">
          {project.resources.map((resource) => (
            <ResourceCard key={resource.id} resource={resource} selectedNodeId={selectedIds.length === 1 ? selectedIds[0] : null} selectedKind={selectedIds.length === 1 ? selectedNode?.kind ?? null : null} />
          ))}
        </div>
      )}
      <p className="side-hint">Назначено компонентам: {usedIds.size} из {project.resources.length}.</p>
      <button type="button" className="btn btn-ghost btn-block" onClick={() => setUI({ extensionsOpen: true })}><Package size={14} /> Расширения и компоненты</button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Universal search                                                          */
/* -------------------------------------------------------------------------- */

type SearchCategory = 'Все' | 'Компоненты' | 'Свойства' | 'События' | 'Действия' | 'Экраны' | 'Ресурсы' | 'Расширения';

interface SearchEntry {
  id: string;
  category: Exclude<SearchCategory, 'Все'>;
  title: string;
  subtitle: string;
  haystack: string;
  icon: string;
  tags: string[];
  hint: string;
  preview?: string;
  run: () => void;
}

const SEARCH_CATEGORIES: SearchCategory[] = ['Все', 'Компоненты', 'Свойства', 'События', 'Действия', 'Экраны', 'Ресурсы', 'Расширения'];

interface FieldSearchResult {
  definition: ComponentDefinition;
  fieldLabel: string;
  fieldKey: string;
}

/** Collects every searchable entity from the live project and catalogue. */
export function useSearchIndex(options: { onDone?: () => void } = {}): SearchEntry[] {
  const project = useStudio((state) => state.project);
  const activeScreenId = useStudio((state) => state.activeScreenId);
  const selectedIds = useStudio((state) => state.selectedIds);
  return useMemo(() => {
    const done = () => options.onDone?.();
    const store = () => useStudio.getState();
    const entries: SearchEntry[] = [];
    const definitions = getComponents(project.extensions);
    const screen = project.screens.find((item) => item.id === activeScreenId) ?? project.screens[0];
    const selectedNode = screen.nodes.find((node) => node.id === selectedIds[0]) ?? null;

    for (const definition of definitions) {
      if (definition.hiddenInPalette) continue;
      entries.push({
        id: `component-${definition.kind}`,
        category: 'Компоненты',
        title: definition.label,
        subtitle: `${definition.category} · ${definition.kind}`,
        haystack: [definition.label, definition.kind, definition.description, ...definition.tags, ...definition.keywords].join(' ').toLowerCase(),
        icon: definition.icon,
        tags: [definition.category, 'компонент', ...definition.tags],
        hint: 'Нажмите, чтобы добавить компонент на активный экран',
        preview: definition.glyph,
        run: () => { store().addComponent(definition.kind); done(); },
      });
      for (const field of definition.fields) {
        entries.push({
          id: `field-${definition.kind}-${field.key}`,
          category: 'Свойства',
          title: field.label,
          subtitle: `${definition.label} · свойство ${field.key}`,
          haystack: [field.label, field.key, definition.label, definition.kind, field.hint ?? '', 'свойство', 'инспектор'].join(' ').toLowerCase(),
          icon: 'SlidersHorizontal',
          tags: ['свойство', definition.category, definition.label],
          hint: `Откроет инспектор и отфильтрует свойства по «${field.label}»`,
          preview: definition.glyph,
          run: () => {
            const state = store();
            if (selectedNode?.kind === definition.kind) state.select(selectedNode.id);
            else {
              const candidate = screen.nodes.find((node) => node.kind === definition.kind);
              if (candidate) state.select(candidate.id);
            }
            state.setUI({ view: 'design', rightTab: 'inspector', rightOpen: true, inspectorFilter: field.label });
            done();
          },
        });
      }
    }

    for (const event of [...SCREEN_EVENTS, ...NODE_EVENTS]) {
      const isScreenEvent = SCREEN_EVENTS.includes(event);
      entries.push({
        id: `event-${event}`,
        category: 'События',
        title: EVENT_LABELS[event],
        subtitle: `${isScreenEvent ? 'Событие экрана' : 'Событие компонента'} · ${event}`,
        haystack: [EVENT_LABELS[event], EVENT_DESCRIPTIONS[event], event, 'событие'].join(' ').toLowerCase(),
        icon: 'Zap',
        tags: ['событие', isScreenEvent ? 'экран' : 'компонент'],
        hint: isScreenEvent ? `Создаст правило «${EVENT_LABELS[event]}» для активного экрана` : selectedNode ? `Создаст правило для «${selectedNode.name}»` : 'Сначала выберите компонент на холсте',
        run: () => {
          const state = store();
          if (isScreenEvent) state.addRule(`screen:${screen.id}`, event);
          else if (selectedNode) state.addRule(selectedNode.id, event);
          else state.log('warn', 'Выберите компонент на холсте, затем создайте для него событие.');
          done();
        },
      });
    }

    for (const item of ACTION_CATALOG) {
      entries.push({
        id: `action-${item.type}`,
        category: 'Действия',
        title: item.label,
        subtitle: `${item.category} · ${item.type}`,
        haystack: [item.label, item.description, item.category, item.type, ...item.keywords].join(' ').toLowerCase(),
        icon: 'Play',
        tags: ['действие', item.category],
        hint: selectedNode ? `Добавит действие в новое правило клика по «${selectedNode.name}»` : 'Добавит действие в новое правило активного экрана',
        run: () => {
          const state = store();
          const ruleId = state.addRule(selectedNode?.id ?? `screen:${screen.id}`, selectedNode ? 'onClick' : 'onOpen');
          if (!ruleId) return;
          const action = createAction(item.type, {
            firstNodeId: screen.nodes.find((node) => node.id !== selectedNode?.id)?.id ?? selectedNode?.id ?? '',
            firstScreenId: project.screens.find((candidate) => candidate.id !== screen.id)?.id ?? screen.id,
            variableName: project.variables[0]?.name ?? 'counter',
          });
          state.updateRule(ruleId, (rule) => {
            if (rule.blocks.length === 0) rule.blocks.push({ id: `block-${Date.now().toString(36)}`, condition: null, actions: [] });
            rule.blocks[0].actions.push(action);
          });
          state.setUI({ view: 'logic', rightTab: 'events', logicRuleId: ruleId });
          done();
        },
      });
    }

    for (const item of project.screens) {
      entries.push({
        id: `screen-${item.id}`,
        category: 'Экраны',
        title: item.name,
        subtitle: `${item.type === 'window' ? 'Окно' : 'Экран'} · ${item.nodes.length} компонентов${item.id === project.startScreenId ? ' · стартовый' : ''}`,
        haystack: [item.name, item.description, item.type === 'window' ? 'окно window' : 'экран screen', ...item.nodes.map((node) => node.name)].join(' ').toLowerCase(),
        icon: item.type === 'window' ? 'AppWindow' : 'Monitor',
        tags: ['экран', item.id === project.startScreenId ? 'стартовый' : ''],
        hint: 'Открыть экран в конструкторе',
        run: () => { store().setActiveScreen(item.id); done(); },
      });
      for (const node of item.nodes) {
        entries.push({
          id: `node-${node.id}`,
          category: 'Экраны',
          title: node.name,
          subtitle: `${getComponentDef(node.kind, project.extensions).label} · экран «${item.name}»`,
          haystack: [node.name, node.kind, getComponentDef(node.kind, project.extensions).label, item.name].join(' ').toLowerCase(),
          icon: 'Box',
          tags: ['компонент на экране', item.name],
          hint: 'Выбрать компонент на холсте и открыть инспектор',
          preview: getComponentDef(node.kind, project.extensions).glyph,
          run: () => {
            const state = store();
            state.setActiveScreen(item.id);
            state.select(node.id);
            done();
          },
        });
      }
    }

    for (const resource of project.resources) {
      entries.push({
        id: `resource-${resource.id}`,
        category: 'Ресурсы',
        title: resource.name,
        subtitle: `${resource.mime} · ${formatBytes(resource.size)}`,
        haystack: [resource.name, resource.mime, 'ресурс', 'файл'].join(' ').toLowerCase(),
        icon: 'Image',
        tags: ['ресурс', resource.mime.split('/')[0]],
        hint: 'Открыть вкладку ресурсов',
        run: () => { store().setUI({ leftTab: 'resources' }); done(); },
      });
    }

    const installed = new Set(project.extensions.map((extension) => extension.id));
    for (const pkg of BUNDLED_EXTENSION_CATALOG) {
      const catalogEntry = (title: string, subtitle: string, haystack: string, icon: string, tags: string[]) => entries.push({
        id: `extension-${pkg.id}-${title}`,
        category: 'Расширения',
        title,
        subtitle,
        haystack,
        icon,
        tags: ['расширение', installed.has(pkg.id) ? 'установлено' : 'каталог', ...tags],
        hint: 'Открыть маркетплейс расширений',
        run: () => { store().setUI({ extensionsOpen: true }); done(); },
      });
      catalogEntry(pkg.name, `${pkg.version} · ${pkg.author} · ${installed.has(pkg.id) ? 'установлено' : 'не установлено'}`, [pkg.name, pkg.description, pkg.id, ...pkg.tags].join(' ').toLowerCase(), 'Puzzle', pkg.tags);
      for (const component of pkg.components) {
        catalogEntry(component.label, `${pkg.name} · ${component.kind}`, [component.label, component.kind, component.description, ...component.tags, pkg.name].join(' ').toLowerCase(), 'Puzzle', [...component.tags, 'компонент']);
      }
    }

    for (const extension of project.extensions) {
      entries.push({
        id: `installed-${extension.id}`,
        category: 'Расширения',
        title: extension.name,
        subtitle: `${extension.version} · установлено · ${extension.author}`,
        haystack: [extension.name, extension.id, extension.description, extension.author, 'установлено'].join(' ').toLowerCase(),
        icon: 'PackageCheck',
        tags: ['расширение', 'установлено'],
        hint: 'Управление расширением',
        run: () => { store().setUI({ extensionsOpen: true }); done(); },
      });
    }

    return entries;
  }, [project, activeScreenId, selectedIds, options.onDone]);
}

export function UniversalSearch({ autoFocus = true, onDone }: { autoFocus?: boolean; onDone?: () => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SearchCategory>('Все');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const index = useSearchIndex({ onDone });
  const recentComponents = useStudio((state) => state.preferences.recentComponents);

  const normalized = query.trim().toLowerCase();
  const results = useMemo(() => {
    const terms = normalized.split(/\s+/).filter(Boolean);
    return index
      .filter((entry) => category === 'Все' || entry.category === category)
      .map((entry) => {
        if (!terms.length) return { entry, score: 0 };
        let score = 0;
        for (const term of terms) {
          const title = entry.title.toLowerCase();
          if (title === term) score += 60;
          else if (title.startsWith(term)) score += 40;
          else if (title.includes(term)) score += 25;
          else if (entry.subtitle.toLowerCase().includes(term)) score += 12;
          else if (entry.tags.some((tag) => tag.toLowerCase().includes(term))) score += 8;
          else if (entry.haystack.includes(term)) score += 4;
          else return { entry, score: -1 };
        }
        if (entry.category === 'Компоненты') score += 2;
        return { entry, score };
      })
      .filter((item) => item.score >= 0)
      .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title, 'ru'))
      .slice(0, normalized ? 80 : 24)
      .map((item) => item.entry);
  }, [index, normalized, category]);

  const suggestions = useMemo(() => index.filter((entry) => entry.category === 'Компоненты' && recentComponents.includes(entry.id.replace('component-', ''))).slice(0, 6), [index, recentComponents]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchEntry[]>();
    for (const entry of results) {
      const list = map.get(entry.category) ?? [];
      list.push(entry);
      map.set(entry.category, list);
    }
    return [...map.entries()];
  }, [results]);

  const flat = useMemo(() => grouped.flatMap(([, list]) => list), [grouped]);
  const safeIndex = Math.min(activeIndex, Math.max(0, flat.length - 1));

  const runEntry = (entry: SearchEntry | undefined) => {
    if (!entry) return;
    entry.run();
  };

  return (
    <div className="universal-search">
      <div className="palette-search palette-search-lg">
        <Search size={15} />
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          className="text-input"
          placeholder="Компонент, свойство, событие, действие, экран…"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(0); }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); setActiveIndex((safeIndex + 1) % Math.max(1, flat.length)); }
            if (event.key === 'ArrowUp') { event.preventDefault(); setActiveIndex((safeIndex - 1 + Math.max(1, flat.length)) % Math.max(1, flat.length)); }
            if (event.key === 'Enter') { event.preventDefault(); runEntry(flat[safeIndex]); }
            if (event.key === 'Escape') { event.preventDefault(); onDone?.(); }
          }}
          aria-label="Универсальный поиск"
        />
        {query ? <button type="button" className="clear-btn" onClick={() => { setQuery(''); inputRef.current?.focus(); }} aria-label="Очистить"><X size={13} /></button> : null}
      </div>
      <div className="chip-row">
        {SEARCH_CATEGORIES.map((item) => (
          <button key={item} type="button" className={`chip ${category === item ? 'is-active' : ''}`} onClick={() => { setCategory(item); setActiveIndex(0); }}>{item}</button>
        ))}
      </div>

      {!normalized && suggestions.length ? (
        <div className="search-suggestions">
          <span>Недавние компоненты:</span>
          {suggestions.map((entry) => (
            <button key={entry.id} type="button" className="chip chip-ghost" onClick={() => { entry.run(); }}>{entry.preview} {entry.title}</button>
          ))}
        </div>
      ) : null}

      {flat.length === 0 ? (
        <div className="empty-state">
          <Search size={20} />
          <strong>Совпадений нет</strong>
          <span>Ищите по названию, kind (например Button), тегу или описанию. Попробуйте «градиент», «onClick», «навигация».</span>
        </div>
      ) : null}

      {grouped.map(([groupCategory, list]) => (
        <section className="search-group" key={groupCategory}>
          <h4>{groupCategory} <em>{list.length}</em></h4>
          <div className="search-results">
            {list.map((entry) => {
              const indexInFlat = flat.indexOf(entry);
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={`search-result ${indexInFlat === safeIndex ? 'is-active' : ''}`}
                  onMouseEnter={() => setActiveIndex(indexInFlat)}
                  onClick={() => entry.run()}
                >
                  <span className="search-result-icon">{entry.preview ? <i className="search-glyph">{entry.preview}</i> : <DynamicIcon name={entry.icon} size={15} />}</span>
                  <span className="search-result-main">
                    <strong>{entry.title}</strong>
                    <small>{entry.subtitle}</small>
                    <em>{entry.hint}</em>
                  </span>
                  <span className="search-result-tags">{entry.tags.filter(Boolean).slice(0, 2).map((tag) => <Badge key={tag}>{tag}</Badge>)}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {flat.length > 0 ? <p className="side-hint"><kbd>↑</kbd> <kbd>↓</kbd> — выбор · <kbd>Enter</kbd> — выполнить · <kbd>Esc</kbd> — закрыть</p> : null}
      <FieldSearchHint />
    </div>
  );
}

/** Placeholder kept for extension points: shows the active inspector filter, if any. */
function FieldSearchHint() {
  const filter = useStudio((state) => state.ui.inspectorFilter);
  if (!filter) return null;
  return <p className="side-hint">Активный фильтр инспектора: «{filter}».</p>;
}

/** Modal wrapper for the global search opened with Ctrl+K. */
export function GlobalSearchModal() {
  const open = useStudio((state) => state.ui.globalSearchOpen);
  const setUI = useStudio((state) => state.setUI);
  if (!open) return null;
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setUI({ globalSearchOpen: false }); }}>
      <div className="modal modal-lg global-search-modal" role="dialog" aria-modal="true" aria-label="Универсальный поиск">
        <header className="modal-head compact">
          <div className="modal-title">
            <span className="modal-icon"><Search size={17} /></span>
            <div><h2>Универсальный поиск</h2><p>Компоненты, свойства, события, действия, экраны, ресурсы и расширения</p></div>
          </div>
          <IconButton icon={<X size={17} />} title="Закрыть (Esc)" onClick={() => setUI({ globalSearchOpen: false })} />
        </header>
        <div className="modal-body search-modal-body">
          <UniversalSearch autoFocus onDone={() => setUI({ globalSearchOpen: false })} />
        </div>
      </div>
    </div>
  );
}
