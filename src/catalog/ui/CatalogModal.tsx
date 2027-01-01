import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileJson,
  Github,
  History as HistoryIcon,
  Info,
  Library,
  Loader2,
  Package,
  Plug,
  Puzzle,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { InstalledExtension, Project } from '../../studio/model';
import { useStudio } from '../../studio/store';
import { confirmDialog } from '../../studio/confirm';
import { Badge, Modal } from '../../studio/components/ui';
import { CORE_NPM_PACKAGES } from '../../studio/npmPackages';
import type {
  CatalogFilterState,
  CatalogHistoryEntry,
  CatalogInstallState,
  CatalogItem,
  CatalogSection,
  CatalogSort,
  CatalogSource,
  CatalogTechnology,
  ComponentAdapter,
} from '../types';
import { errorMessage, isAbortError } from '../types';
import { catalogEngine } from '../core/CatalogEngine';
import { defaultFilters, quickCompatibility } from '../search/SearchEngine';
import { adapterRegistry } from '../adapters/AdapterRegistry';
import { loadCatalogUiState, saveCatalogUiState } from '../cache/cache';
import type { UpdateCheckResult } from '../dependency/UpdateManager';
import type { RemoveTarget } from '../dependency/InstallManager';
import CatalogDetails from './CatalogDetails';

type CatalogTab = CatalogSection | 'installed' | 'updates' | 'favorites' | 'history';

const SEARCH_TABS: CatalogTab[] = ['packages', 'components', 'integrations'];
const isSectionTab = (tab: CatalogTab): tab is CatalogSection => tab === 'packages' || tab === 'components' || tab === 'integrations';

const TABS: { group: string; items: { id: CatalogTab; label: string; icon: React.ReactNode }[] }[] = [
  {
    group: 'Каталог',
    items: [
      { id: 'packages', label: 'Пакеты', icon: <Package size={15} /> },
      { id: 'components', label: 'Компоненты', icon: <Puzzle size={15} /> },
      { id: 'integrations', label: 'Интеграции Tauri', icon: <Plug size={15} /> },
    ],
  },
  {
    group: 'Проект',
    items: [
      { id: 'installed', label: 'Установленные', icon: <Library size={15} /> },
      { id: 'updates', label: 'Обновления', icon: <RefreshCw size={15} /> },
    ],
  },
  {
    group: 'Личное',
    items: [
      { id: 'favorites', label: 'Избранное', icon: <Star size={15} /> },
      { id: 'history', label: 'История', icon: <HistoryIcon size={15} /> },
    ],
  },
];

const SECTION_TITLE: Record<CatalogTab, string> = {
  packages: 'Пакеты',
  components: 'Компоненты',
  integrations: 'Интеграции Tauri',
  installed: 'Установленные',
  updates: 'Обновления',
  favorites: 'Избранное',
  history: 'История',
};

const KIND_LABEL: Record<CatalogItem['kind'], string> = {
  npm: 'npm',
  crate: 'crate',
  'tauri-plugin': 'Tauri-плагин',
  'tauri-api': 'Tauri API',
  integration: 'интеграция',
  github: 'GitHub',
  adapter: 'адаптер',
};

const SOURCE_LABEL: Record<CatalogSource, string> = {
  npm: 'npm Registry',
  crates: 'crates.io',
  tauri: 'Tauri docs',
  github: 'GitHub',
  adapter: 'адаптеры Studio',
};

const ECOLOGY_LABEL: Record<string, string> = {
  npm: 'npm',
  cargo: 'Cargo',
  adapter: 'адаптер',
};

const TECHNOLOGY_OPTIONS: { value: CatalogTechnology | 'all'; label: string }[] = [
  { value: 'all', label: 'Любая технология' },
  { value: 'npm', label: 'npm' },
  { value: 'rust', label: 'Rust / Cargo' },
  { value: 'react', label: 'React' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'tauri', label: 'Tauri' },
];

const LICENSE_OPTIONS: { value: CatalogFilterState['license']; label: string }[] = [
  { value: 'all', label: 'Любая лицензия' },
  { value: 'permissive', label: 'Разрешительная (MIT, Apache…)' },
  { value: 'copyleft', label: 'Copyleft (GPL, MPL…)' },
  { value: 'unknown', label: 'Лицензия не указана' },
];

const COMPATIBILITY_OPTIONS: { value: CatalogFilterState['compatibility']; label: string }[] = [
  { value: 'all', label: 'Любая совместимость' },
  { value: 'compatible', label: 'Совместимые' },
  { value: 'issues', label: 'С замечаниями' },
];

const SORT_OPTIONS: { value: CatalogSort; label: string }[] = [
  { value: 'relevance', label: 'По релевантности' },
  { value: 'downloads', label: 'По загрузкам' },
  { value: 'stars', label: 'По звёздам' },
  { value: 'name', label: 'По имени' },
  { value: 'updated', label: 'По дате обновления' },
];

const NATIVE_ONLY_MESSAGE =
  'Установка и удаление npm/Cargo доступны только в настольной оболочке Tauri Studio: команды запускаются в рабочей папке сборки. В браузере каталог работает для поиска, просмотра, проверки и планирования.';

function formatNumber(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '0';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} млн`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)} тыс.`;
  return String(value);
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function formatDate(iso: string | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('ru-RU', { year: 'numeric', month: 'short', day: 'numeric' });
}

function kindIcon(kind: CatalogItem['kind'], size = 16): React.ReactNode {
  if (kind === 'adapter') return <Puzzle size={size} />;
  if (kind === 'tauri-plugin' || kind === 'tauri-api' || kind === 'integration') return <Plug size={size} />;
  if (kind === 'github') return <Github size={size} />;
  if (kind === 'crate') return <Package size={size} />;
  return <Package size={size} />;
}

function adapterFromItem(item: CatalogItem): ComponentAdapter | null {
  const raw = item.raw?.adapter;
  if (raw && typeof raw === 'object') return raw as ComponentAdapter;
  return null;
}

function projectCallbacks() {
  return {
    getProject: () => useStudio.getState().project,
    updateProject: (updater: (project: Project) => Project) => {
      const store = useStudio.getState();
      store.mutate((draft) => {
        const next = updater(draft);
        Object.assign(draft, next);
      }, { history: true });
    },
    installExtension: (extension: InstalledExtension) => {
      useStudio.getState().installExtension(extension);
    },
  };
}

function appendHistory(entry: CatalogHistoryEntry): void {
  const state = loadCatalogUiState();
  saveCatalogUiState({ ...state, history: [entry, ...state.history].slice(0, 120) });
}

function compatibilityBadge(item: CatalogItem): { tone: 'success' | 'warning' | 'neutral'; label: string } {
  const status = quickCompatibility(item);
  if (status === 'ok') return { tone: 'success', label: 'совместимо' };
  if (status === 'issues') return { tone: 'warning', label: 'есть замечания' };
  return { tone: 'neutral', label: 'совместимость не проверена' };
}

interface CatalogCardProps {
  item: CatalogItem;
  installedState: CatalogInstallState;
  favorite: boolean;
  onOpen: (item: CatalogItem) => void;
  onToggleFavorite: (item: CatalogItem) => void;
  onRemoveCustom?: (item: CatalogItem) => void;
}

function CatalogCard({ item, installedState, favorite, onOpen, onToggleFavorite, onRemoveCustom }: CatalogCardProps) {
  const compat = compatibilityBadge(item);
  const adapter = item.kind === 'adapter' ? adapterFromItem(item) : null;
  const tags = [...item.categories, ...item.keywords].filter(Boolean).slice(0, 6);
  return (
    <article
      className={`catalog-card ${installedState.installed ? 'is-installed' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(item)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(item);
        }
      }}
      aria-label={`Открыть ${item.title || item.name}`}
    >
      <header className="catalog-card-head">
        <span className="catalog-card-glyph">{kindIcon(item.kind)}</span>
        <div className="catalog-card-title">
          <h4>{item.title || item.name}</h4>
          <div className="catalog-card-sub">
            <code>{item.name}</code>
            {item.version && item.version !== '—' ? <span className="catalog-version">v{item.version}</span> : null}
          </div>
        </div>
        <button
          type="button"
          className={`catalog-card-fav ${favorite ? 'is-active' : ''}`}
          title={favorite ? 'Убрать из избранного' : 'Добавить в избранное'}
          aria-label={favorite ? 'Убрать из избранного' : 'Добавить в избранное'}
          aria-pressed={favorite}
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite(item);
          }}
        >
          <Star size={15} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      </header>
      <p className="catalog-card-description">{item.description || 'Описание отсутствует.'}</p>
      <div className="catalog-card-badges">
        <Badge tone="accent">{KIND_LABEL[item.kind]}</Badge>
        <Badge tone="neutral">{SOURCE_LABEL[item.source]}</Badge>
        <Badge tone={compat.tone}>{compat.label}</Badge>
        {installedState.installed ? <Badge tone="success">установлено{installedState.version ? ` ${installedState.version}` : ''}</Badge> : null}
        {installedState.updateAvailable ? <Badge tone="warning">есть обновление</Badge> : null}
        {item.fromCache ? <Badge tone="warning">кэш</Badge> : null}
        {item.deprecated ? <Badge tone="warning">устарел</Badge> : null}
      </div>
      {adapter ? (
        <div className="catalog-card-adapter">
          {adapter.components.slice(0, 5).map((component) => (
            <span key={component.kind} className="catalog-card-adapter-chip" title={`${component.label} · ${component.canvas.render === 'external' ? 'внешний рендер' : `база: ${component.canvas.baseKind}`}`}>
              {component.glyph || '◈'} {component.label}
            </span>
          ))}
          {adapter.components.length > 5 ? <span className="catalog-card-more">+{adapter.components.length - 5}</span> : null}
        </div>
      ) : null}
      <footer className="catalog-card-foot">
        <span className="catalog-card-meta">
          {item.downloads !== undefined ? <span><Download size={12} /> {formatNumber(item.downloads)}</span> : null}
          {item.stars !== undefined ? <span><Star size={12} /> {formatNumber(item.stars)}</span> : null}
          {item.license ? <span>{item.license}</span> : null}
          {item.updatedAt ? <span><Clock size={12} /> {formatDate(item.updatedAt)}</span> : null}
          {item.publisher ? <span>{item.publisher}</span> : null}
        </span>
        {adapter?.custom && onRemoveCustom ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm catalog-card-remove"
            title="Удалить пользовательский адаптер из локального реестра Studio"
            onClick={(event) => {
              event.stopPropagation();
              onRemoveCustom(item);
            }}
          >
            <Trash2 size={13} /> Из реестра
          </button>
        ) : null}
      </footer>
      {tags.length ? (
        <div className="catalog-tags">
          {tags.map((tag) => <span key={tag} className="catalog-tag">#{tag}</span>)}
        </div>
      ) : null}
    </article>
  );
}

export default function CatalogModal() {
  const project = useStudio((state) => state.project);
  const setUI = useStudio((state) => state.setUI);
  const log = useStudio((state) => state.log);

  const [tab, setTab] = useState<CatalogTab>('packages');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<CatalogFilterState>(() => defaultFilters('packages'));
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [errors, setErrors] = useState<{ provider: CatalogSource; message: string }[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [selected, setSelected] = useState<CatalogItem | null>(null);
  const [favorites, setFavorites] = useState<string[]>(() => loadCatalogUiState().favorites);
  const [history, setHistory] = useState<CatalogHistoryEntry[]>(() => loadCatalogUiState().history);
  const [reloadTick, setReloadTick] = useState(0);
  const [adapterTick, setAdapterTick] = useState(0);

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importMessage, setImportMessage] = useState<{ tone: 'ok' | 'bad' | 'info'; text: string } | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);

  const [updates, setUpdates] = useState<UpdateCheckResult | null>(null);
  const [updatesLoading, setUpdatesLoading] = useState(false);
  const [updatesError, setUpdatesError] = useState<string | null>(null);
  const updatesController = useRef<AbortController | null>(null);

  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad' | 'info'; text: string } | null>(null);
  const [removingKey, setRemovingKey] = useState<string | null>(null);

  useEffect(() => () => updatesController.current?.abort(), []);

  function refreshUiState() {
    const state = loadCatalogUiState();
    setFavorites(state.favorites);
    setHistory(state.history);
  }

  function handleStateChanged() {
    refreshUiState();
  }

  function selectTab(next: CatalogTab) {
    setTab(next);
    setSelected(null);
    setPage(1);
    setItems([]);
    setHasMore(false);
    setErrors([]);
    setWarnings([]);
    setSearchError(null);
    setNotice(null);
    setLoading(false);
    if (isSectionTab(next)) setFilters(defaultFilters(next));
  }

  function updateFilters(patch: Partial<CatalogFilterState>) {
    setFilters((previous) => ({ ...previous, ...patch }));
    setPage(1);
    setItems([]);
  }

  function handleQueryChange(value: string) {
    setQuery(value);
    setPage(1);
    setItems([]);
  }

  useEffect(() => {
    if (!isSectionTab(tab) || selected) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setSearchError(null);
      try {
        const response = await catalogEngine.search({
          query,
          filters: { ...filters, section: tab },
          page,
          limit: 20,
          signal: controller.signal,
          offline,
        });
        if (controller.signal.aborted) return;
        setItems((previous) => {
          if (page === 1) return response.items;
          const seen = new Set(previous.map((item) => item.id));
          return [...previous, ...response.items.filter((item) => !seen.has(item.id))];
        });
        setHasMore(response.hasMore);
        setFromCache(response.fromCache);
        setErrors(response.errors);
        setWarnings(response.warnings);
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) return;
        if (page === 1) setItems([]);
        setSearchError(errorMessage(error));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, query.trim() ? 350 : 60);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [tab, query, filters, page, offline, selected, reloadTick, adapterTick]);

  const favoriteIds = useMemo(() => new Set(favorites), [favorites]);

  function toggleFavorite(item: CatalogItem) {
    const state = loadCatalogUiState();
    const exists = state.favorites.includes(item.id);
    const next = exists ? state.favorites.filter((id) => id !== item.id) : [...state.favorites, item.id];
    saveCatalogUiState({ ...state, favorites: next });
    setFavorites(next);
    log('info', exists ? `Каталог: «${item.name}» убрано из избранного.` : `Каталог: «${item.name}» добавлено в избранное.`);
  }

  function removeCustomAdapterFromRegistry(item: CatalogItem) {
    const adapter = adapterFromItem(item);
    const adapterId = adapter?.id ?? (item.id.startsWith('adapter:') ? item.id.slice('adapter:'.length) : item.name);
    void (async () => {
      const confirmed = await confirmDialog(
        `Удалить пользовательский адаптер «${adapter?.name ?? adapterId}» из локального реестра Studio? Уже подключённые к проектам копии расширения останутся в проектах; новые подключения станут недоступны.`,
        { title: 'Удаление адаптера из реестра', okLabel: 'Удалить', cancelLabel: 'Отмена' },
      );
      if (!confirmed) return;
      const removed = adapterRegistry.removeCustom(adapterId);
      if (!removed) {
        setImportMessage({ tone: 'bad', text: `Адаптер «${adapterId}» не найден среди пользовательских.` });
        return;
      }
      const state = loadCatalogUiState();
      const nextFavorites = state.favorites.filter((id) => id !== item.id);
      saveCatalogUiState({ ...state, favorites: nextFavorites });
      setFavorites(nextFavorites);
      setAdapterTick((value) => value + 1);
      setImportMessage({ tone: 'ok', text: `Адаптер «${adapter?.name ?? adapterId}» удалён из локального реестра.` });
      log('info', `Каталог: пользовательский адаптер «${adapter?.name ?? adapterId}» удалён из локального реестра.`);
    })();
  }

  function registerCustomAdapter() {
    setImportMessage(null);
    if (!importText.trim()) {
      setImportMessage({ tone: 'bad', text: 'Вставьте JSON-описание адаптера или выберите файл.' });
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(importText);
    } catch (error) {
      setImportMessage({ tone: 'bad', text: `Не удалось разобрать JSON: ${errorMessage(error)}` });
      return;
    }
    const result = adapterRegistry.registerCustom(parsed);
    if (!result.ok) {
      setImportMessage({ tone: 'bad', text: result.error });
      log('error', `Каталог: адаптер отклонён: ${result.error}`);
      return;
    }
    setAdapterTick((value) => value + 1);
    setImportText('');
    setImportOpen(false);
    setImportMessage({
      tone: 'ok',
      text: `Адаптер «${result.adapter.name}» ${result.adapter.version} зарегистрирован (компонентов: ${result.adapter.components.length}). Подключите его к проекту кнопкой «Подключить адаптер».`,
    });
    log('info', `Каталог: пользовательский адаптер «${result.adapter.name}» ${result.adapter.version} зарегистрирован.`);
  }

  async function onImportFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 200 * 1024) {
      setImportMessage({ tone: 'bad', text: 'JSON-файл адаптера больше 200 КБ.' });
      return;
    }
    try {
      const text = await file.text();
      setImportText(text);
      setImportMessage({ tone: 'info', text: `Файл «${file.name}» прочитан. Нажмите «Проверить и зарегистрировать».` });
    } catch (error) {
      setImportMessage({ tone: 'bad', text: `Не удалось прочитать файл: ${errorMessage(error)}` });
    }
  }

  function downloadAdapterSample() {
    const sample = {
      id: 'com.example.team-banner',
      name: 'Team Banner Adapter',
      version: '1.0.0',
      description: 'Пример пользовательского адаптера: баннер на базовом компоненте Badge. Выполняет только декларативный рендер Studio.',
      author: 'Example Team',
      components: [
        {
          kind: 'TeamBanner',
          label: 'Баннер команды',
          category: 'Компоненты · Пример',
          description: 'Плашка с акцентной заливкой для объявлений.',
          tags: ['баннер', 'объявление', 'example'],
          glyph: '★',
          props: [
            { key: 'text', label: 'Текст баннера', type: 'text', defaultValue: 'Мы запустились!' },
            { key: 'fill.color', label: 'Цвет фона', type: 'color', defaultValue: '#2b2350' },
          ],
          events: [{ event: 'onClick', label: 'Нажатие' }],
          canvas: { render: 'base', baseKind: 'Badge', resizable: true, container: false, defaultSize: [280, 44] },
        },
      ],
    };
    const blob = new Blob([JSON.stringify(sample, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'team-banner.adapter.json';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  const favoriteEntries = useMemo(() => {
    const adapters = adapterRegistry.catalogItems();
    return favorites.map((id) => ({
      id,
      item: adapters.find((item) => item.id === id) ?? catalogEngine.cachedItem(id),
    }));
  }, [favorites, adapterTick, tab]);

  const installedRecords = useMemo(() => catalogEngine.installed(project), [project]);
  const adapterExtensionCount = catalogEngine.adapterExtensions(project).length;

  function sourceOptions(): { value: CatalogSource | 'all'; label: string }[] {
    if (tab === 'components') return [{ value: 'all', label: 'Все источники' }, { value: 'adapter', label: 'Адаптеры Studio' }];
    if (tab === 'integrations') return [{ value: 'all', label: 'Все источники' }, { value: 'tauri', label: 'Tauri docs' }];
    return [
      { value: 'all', label: 'Все источники' },
      { value: 'npm', label: 'npm Registry' },
      { value: 'crates', label: 'crates.io' },
      { value: 'tauri', label: 'Tauri docs' },
      { value: 'github', label: 'GitHub' },
    ];
  }

  async function removeInstalledRecord(record: ReturnType<typeof catalogEngine.installed>[number]) {
    const targets: RemoveTarget[] = [];
    let label = `${record.name}@${record.version}`;
    if (record.ecosystem === 'adapter') {
      const extension = project.extensions.find((entry) =>
        entry.id === `studio.adapter.${record.name}` || entry.components.some((component) => component.adapterId === record.name),
      );
      if (extension) {
        targets.push({ ecosystem: 'adapter', name: record.name, extensionId: extension.id });
        label = `адаптер «${extension.name}»`;
      }
    } else if (record.ecosystem === 'npm') {
      if (CORE_NPM_PACKAGES.some((entry) => entry.name === record.name)) {
        setNotice({ tone: 'info', text: `Пакет ${record.name} входит в ядро Tauri Studio и не удаляется каталогом.` });
        return;
      }
      if ((project.npmPackages ?? []).some((entry) => entry.name === record.name)) {
        targets.push({ ecosystem: 'npm', name: record.name });
      }
    } else if (record.ecosystem === 'cargo') {
      if ((project.cargoDependencies ?? []).some((entry) => entry.name === record.name)) {
        targets.push({ ecosystem: 'cargo', name: record.name });
      }
    }
    if (!targets.length) {
      setNotice({ tone: 'info', text: `${record.name}${record.source ? ` (${record.source})` : ''} не записан как прямая зависимость проекта и не удаляется каталогом.` });
      return;
    }
    if (targets.some((target) => target.ecosystem !== 'adapter') && !isTauri()) {
      setNotice({ tone: 'bad', text: NATIVE_ONLY_MESSAGE });
      log('error', `Каталог: удаление ${record.name} недоступно в браузере.`);
      return;
    }
    const confirmed = await confirmDialog(
      `Удалить ${label} из проекта?${targets.some((target) => target.ecosystem !== 'adapter') ? '\n\nБудет выполнена реальная команда удаления пакетным менеджером в рабочей папке сборки.' : '\n\nКомпоненты адаптера исчезнут из палитры; если они стоят на экранах, удаление будет заблокировано.'}`,
      { title: 'Удаление из проекта', okLabel: 'Удалить', cancelLabel: 'Отмена', kind: 'warning' },
    );
    if (!confirmed) return;
    setRemovingKey(`${record.ecosystem}:${record.name}`);
    setNotice(null);
    try {
      const logs: string[] = [];
      let ok = true;
      let error: string | undefined;
      for (const target of targets) {
        const outcome = await catalogEngine.remove(target, projectCallbacks());
        logs.push(...outcome.log);
        if (!outcome.ok) {
          ok = false;
          error = outcome.error;
          break;
        }
      }
      appendHistory({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        at: new Date().toISOString(),
        action: ok ? 'remove' : 'failed',
        itemId: `installed:${record.ecosystem}:${record.name}`,
        name: record.name,
        version: record.version,
        detail: ok ? `Удалено: ${label}` : error ?? 'Ошибка удаления',
      });
      refreshUiState();
      if (ok) {
        setNotice({ tone: 'ok', text: `Удалено из проекта: ${label}.${logs.length ? ` ${logs[0]}` : ''}` });
        log('success', `Каталог: удалено из проекта (${label}).`);
      } else {
        setNotice({ tone: 'bad', text: error ?? 'Не удалось удалить зависимость.' });
        log('error', `Каталог: не удалось удалить ${record.name}: ${error ?? 'неизвестная ошибка'}`);
      }
    } catch (error) {
      setNotice({ tone: 'bad', text: errorMessage(error) });
      log('error', `Каталог: ошибка удаления ${record.name}: ${errorMessage(error)}`);
    } finally {
      setRemovingKey(null);
    }
  }

  async function checkUpdates() {
    updatesController.current?.abort();
    const controller = new AbortController();
    updatesController.current = controller;
    setUpdatesLoading(true);
    setUpdatesError(null);
    try {
      const result = await catalogEngine.checkUpdates(useStudio.getState().project, { signal: controller.signal, offline });
      if (controller.signal.aborted) return;
      setUpdates(result);
      log('info', `Каталог: проверка обновлений завершена — проверено ${result.checked}, доступно обновлений ${result.updates.length}${result.errors.length ? `, ошибок ${result.errors.length}` : ''}.`);
    } catch (error) {
      if (controller.signal.aborted || isAbortError(error)) return;
      setUpdatesError(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setUpdatesLoading(false);
    }
  }

  async function clearHistory() {
    if (!history.length) return;
    const confirmed = await confirmDialog('Очистить историю действий каталога? Избранное и подключённые адаптеры останутся.', {
      title: 'Очистка истории',
      okLabel: 'Очистить',
      cancelLabel: 'Отмена',
      kind: 'warning',
    });
    if (!confirmed) return;
    const state = loadCatalogUiState();
    saveCatalogUiState({ ...state, history: [] });
    setHistory([]);
  }

  const close = useCallback(() => setUI({ catalogOpen: false }), [setUI]);
  const sectionMode = isSectionTab(tab);
  const title = selected ? (selected.title || selected.name) : SECTION_TITLE[tab];

  return (
    <Modal
      title="Каталог"
      subtitle="Пакеты npm и Cargo, официальные интеграции Tauri 2, GitHub и адаптеры компонентов · реальные команды пакетных менеджеров в настольной оболочке"
      icon={<Library size={17} />}
      size="full"
      className="catalog-modal"
      onClose={close}
      footer={
        <>
          <span className="modal-foot-note">
            <AlertTriangle size={13} /> Каталог не выполняет код пакетов при просмотре; полный аудит исходников не проводится. Перед каждым действием показывается план с командами, файлами и разрешениями. {isTauri() ? 'Нативная оболочка: npm и Cargo доступны.' : 'Браузерный режим: установка npm/Cargo отключена, адаптеры подключаются.'}
          </span>
          <div className="modal-foot-actions">
            <button type="button" className="btn btn-primary" onClick={close}>Готово</button>
          </div>
        </>
      }
    >
      <div className="catalog-layout">
        <aside className="catalog-sidebar" aria-label="Разделы каталога">
          {TABS.map((group) => (
            <div className="catalog-nav-group" key={group.group}>
              <span className="catalog-nav-label">{group.group}</span>
              {group.items.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={`catalog-nav-item ${tab === entry.id && !selected ? 'is-active' : ''}`}
                  onClick={() => selectTab(entry.id)}
                >
                  {entry.icon}
                  <span>{entry.label}</span>
                  {entry.id === 'installed' ? <span className="catalog-nav-count">{installedRecords.length}</span> : null}
                  {entry.id === 'updates' && updates?.updates.length ? <span className="catalog-nav-count">{updates.updates.length}</span> : null}
                  {entry.id === 'favorites' && favorites.length ? <span className="catalog-nav-count">{favorites.length}</span> : null}
                  {entry.id === 'history' && history.length ? <span className="catalog-nav-count">{history.length}</span> : null}
                </button>
              ))}
            </div>
          ))}
          <div className="catalog-sidebar-foot">
            <button
              type="button"
              className={`catalog-offline-toggle ${offline ? 'is-active' : ''}`}
              onClick={() => {
                setOffline((value) => !value);
                setPage(1);
                setItems([]);
                setUpdates(null);
              }}
              title="Офлайн-режим: показывать только сохранённые в кэше результаты и подробности, без сетевых запросов"
              aria-pressed={offline}
            >
              <WifiOff size={14} />
              <span>{offline ? 'Офлайн-режим включён' : 'Офлайн-режим'}</span>
            </button>
            <small>Кэш метаданных и поиска хранится локально. Офлайн-режим использует только сохранённые данные.</small>
          </div>
        </aside>

        <main className="catalog-main">
          {selected ? (
            <CatalogDetails
              item={selected}
              offline={offline}
              isFavorite={favoriteIds.has(selected.id)}
              onBack={() => setSelected(null)}
              onToggleFavorite={toggleFavorite}
              onStateChanged={handleStateChanged}
            />
          ) : (
            <div className="catalog-scroll">
              <header className="catalog-main-head">
                <div>
                  <h3>{title}</h3>
                  {sectionMode ? (
                    <p>
                      {tab === 'packages' ? 'Поиск по npm Registry, crates.io, Tauri и GitHub. Поиск текстовый по названию, ключевым словам и описанию.' : null}
                      {tab === 'components' ? 'Визуальные компоненты подключаются только через адаптеры: встроенные (Lucide, Recharts) или импортированные JSON.' : null}
                      {tab === 'integrations' ? 'Системные API Tauri 2 и официальные плагины: разрешения capabilities, совместимость и реальная установка парой crate + npm.' : null}
                    </p>
                  ) : null}
                </div>
                {sectionMode ? (
                  <div className="catalog-head-actions">
                    {tab === 'components' ? (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setImportOpen((value) => !value); setImportMessage(null); }}>
                        <FileJson size={14} /> Импорт адаптера
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => { setPage(1); setReloadTick((value) => value + 1); }}
                      title="Повторить запрос к источникам"
                      disabled={loading}
                    >
                      <RefreshCw size={14} className={loading ? 'catalog-spin' : ''} /> Обновить
                    </button>
                  </div>
                ) : null}
              </header>

              {sectionMode ? (
                <>
                  <div className="catalog-search-row">
                    <label className="catalog-search">
                      <Search size={15} />
                      <input
                        className="text-input"
                        value={query}
                        onChange={(event) => handleQueryChange(event.target.value)}
                        placeholder={
                          tab === 'packages'
                            ? 'Например: «уведомления», «график», «sqlite», axios, serde…'
                            : tab === 'components'
                              ? 'Поиск компонентов и адаптеров: график, иконка, recharts, lucide…'
                              : 'Поиск интеграций: файлы, диалоги, камера, буфер обмена…'
                        }
                        aria-label="Поиск по каталогу"
                        spellCheck={false}
                      />
                      {loading ? <Loader2 size={15} className="catalog-spin catalog-search-spinner" /> : null}
                      {query ? (
                        <button type="button" className="catalog-search-clear" onClick={() => handleQueryChange('')} title="Очистить поиск" aria-label="Очистить поиск">
                          <XCircle size={15} />
                        </button>
                      ) : null}
                    </label>
                  </div>

                  {tab === 'components' && importOpen ? (
                    <section className="catalog-import-panel">
                      <div className="catalog-import-head">
                        <strong><FileJson size={14} /> Импорт пользовательского адаптера</strong>
                        <small>JSON-объект с id, name, version и components[]. Пользовательские адаптеры поддерживают только базовый рендер Studio (canvas.render = "base") и не выполняют код библиотеки.</small>
                      </div>
                      <textarea
                        className="catalog-import-textarea"
                        value={importText}
                        onChange={(event) => setImportText(event.target.value)}
                        placeholder='{"id":"com.example.banner","name":"Banner Adapter","version":"1.0.0","components":[…]}'
                        spellCheck={false}
                        rows={8}
                        aria-label="JSON-описание адаптера"
                      />
                      <div className="catalog-import-actions">
                        <input
                          ref={importFileRef}
                          type="file"
                          accept=".json,application/json"
                          className="sr-only"
                          onChange={(event) => {
                            void onImportFile(event.target.files?.[0]);
                            event.target.value = '';
                          }}
                        />
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => importFileRef.current?.click()}>
                          <Upload size={13} /> Выбрать JSON-файл
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={downloadAdapterSample}>
                          <Download size={13} /> Пример адаптера
                        </button>
                        <span className="catalog-import-spacer" />
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setImportOpen(false); setImportMessage(null); }}>
                          Отмена
                        </button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={registerCustomAdapter}>
                          <CheckCircle2 size={13} /> Проверить и зарегистрировать
                        </button>
                      </div>
                    </section>
                  ) : null}

                  {importMessage ? (
                    <div className={`catalog-notice ${importMessage.tone === 'ok' ? 'is-ok' : importMessage.tone === 'bad' ? 'is-bad' : 'is-info'}`} role="status">
                      {importMessage.tone === 'ok' ? <CheckCircle2 size={14} /> : importMessage.tone === 'bad' ? <XCircle size={14} /> : <Info size={14} />}
                      <span>{importMessage.text}</span>
                    </div>
                  ) : null}

                  <div className="catalog-filters">
                    <label>
                      <span>Технология</span>
                      <select value={filters.technology} onChange={(event) => updateFilters({ technology: event.target.value as CatalogFilterState['technology'] })}>
                        {TECHNOLOGY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </label>
                    <label>
                      <span>Лицензия</span>
                      <select value={filters.license} onChange={(event) => updateFilters({ license: event.target.value as CatalogFilterState['license'] })}>
                        {LICENSE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </label>
                    <label>
                      <span>Совместимость</span>
                      <select value={filters.compatibility} onChange={(event) => updateFilters({ compatibility: event.target.value as CatalogFilterState['compatibility'] })}>
                        {COMPATIBILITY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </label>
                    <label>
                      <span>Источник</span>
                      <select value={filters.source} onChange={(event) => updateFilters({ source: event.target.value as CatalogFilterState['source'] })}>
                        {sourceOptions().map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </label>
                    <label>
                      <span>Сортировка</span>
                      <select value={filters.sort} onChange={(event) => updateFilters({ sort: event.target.value as CatalogSort })}>
                        {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </label>
                  </div>

                  {offline ? (
                    <div className="catalog-notice is-info"><WifiOff size={14} /><span>Офлайн-режим: сетевые запросы не выполняются, показаны только сохранённые результаты и подробности.</span></div>
                  ) : null}

                  {errors.length ? (
                    <div className="catalog-notice is-warn">
                      <AlertTriangle size={14} />
                      <span>
                        Часть источников недоступна, показаны остальные результаты: {errors.map((entry) => `${SOURCE_LABEL[entry.provider] ?? entry.provider} — ${entry.message}`).join('; ')}.
                      </span>
                    </div>
                  ) : null}
                  {warnings.length ? (
                    <div className="catalog-notice is-info">
                      <Info size={14} />
                      <span>{warnings.join(' · ')}</span>
                    </div>
                  ) : null}
                  {searchError ? (
                    <div className="catalog-notice is-bad"><XCircle size={14} /><span>Ошибка поиска: {searchError}</span></div>
                  ) : null}

                  <div className="catalog-results-line">
                    <span>
                      {loading && !items.length ? 'Ищем…' : `Найдено элементов: ${items.length}${hasMore ? '+' : ''}`}
                      {fromCache ? ' · из локального кэша' : ''}
                    </span>
                    {query.trim() ? <span className="catalog-muted">запрос: «{query.trim()}»</span> : null}
                  </div>

                  {items.length === 0 && !loading ? (
                    <div className="catalog-empty">
                      <Search size={22} />
                      <strong>Ничего не найдено</strong>
                      <p>
                        {offline
                          ? 'В офлайн-режиме по этому запросу нет сохранённых данных. Отключите офлайн-режим или измените запрос.'
                          : tab === 'components'
                            ? 'Попробуйте другой запрос или импортируйте пользовательский адаптер JSON.'
                            : tab === 'integrations'
                              ? 'Попробуйте описать задачу проще: «файлы», «уведомления», «диалоги», «трей».'
                              : 'Попробуйте другие ключевые слова или опишите задачу обычным языком: «уведомления», «график», «работа с файлами».'}
                      </p>
                    </div>
                  ) : null}

                  <div className="catalog-cards">
                    {items.map((item) => (
                      <CatalogCard
                        key={item.id}
                        item={item}
                        installedState={catalogEngine.installState(project, item)}
                        favorite={favoriteIds.has(item.id)}
                        onOpen={setSelected}
                        onToggleFavorite={toggleFavorite}
                        onRemoveCustom={tab === 'components' ? removeCustomAdapterFromRegistry : undefined}
                      />
                    ))}
                  </div>

                  {hasMore && items.length > 0 ? (
                    <div className="catalog-more">
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={loading}
                        onClick={() => setPage((value) => value + 1)}
                      >
                        {loading ? <Loader2 size={14} className="catalog-spin" /> : <Download size={14} />} Показать ещё
                      </button>
                    </div>
                  ) : null}
                </>
              ) : null}

              {tab === 'installed' ? (
                <div className="catalog-tab-body">
                  {notice ? (
                    <div className={`catalog-notice ${notice.tone === 'ok' ? 'is-ok' : notice.tone === 'bad' ? 'is-bad' : 'is-info'}`} role="status">
                      {notice.tone === 'ok' ? <CheckCircle2 size={14} /> : notice.tone === 'bad' ? <XCircle size={14} /> : <Info size={14} />}
                      <span>{notice.text}</span>
                    </div>
                  ) : null}
                  <div className="catalog-results-line">
                    <span>Зависимости проекта и адаптеры: {installedRecords.length}. Адаптеров подключено: {adapterExtensionCount}.</span>
                    <span className="catalog-muted">Пакеты ядра и библиотек расширений удаляются через расширения/ядро.</span>
                  </div>
                  <div className="catalog-installed-list">
                    {installedRecords.map((record) => {
                      const key = `${record.ecosystem}:${record.name}`;
                      const directNpm = record.ecosystem === 'npm' && (project.npmPackages ?? []).some((entry) => entry.name === record.name) && !CORE_NPM_PACKAGES.some((entry) => entry.name === record.name);
                      const directCargo = record.ecosystem === 'cargo' && (project.cargoDependencies ?? []).some((entry) => entry.name === record.name);
                      const adapterExtension = record.ecosystem === 'adapter'
                        ? project.extensions.find((entry) => entry.id === `studio.adapter.${record.name}` || entry.components.some((component) => component.adapterId === record.name))
                        : undefined;
                      const removable = Boolean(adapterExtension || directNpm || directCargo);
                      return (
                        <article className={`catalog-installed-row ${removable ? '' : 'is-fixed'}`} key={key}>
                          <div className="catalog-installed-main">
                            <span className="catalog-card-glyph">{kindIcon(record.ecosystem === 'adapter' ? 'adapter' : record.ecosystem === 'cargo' ? 'crate' : 'npm')}</span>
                            <div>
                              <strong>{record.name} <span className="catalog-version">v{record.version}</span></strong>
                              <small>
                                <Badge tone={record.ecosystem === 'adapter' ? 'accent' : 'neutral'}>{ECOLOGY_LABEL[record.ecosystem]}</Badge>{' '}
                                {record.source}
                                {!removable ? ' · управляется ядром/расширением' : ''}
                              </small>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => void removeInstalledRecord(record)}
                            disabled={!removable || removingKey === key}
                            title={
                              !removable
                                ? 'Эта запись не является прямой зависимостью проекта: пакеты ядра и библиотеки расширений удаляются иначе.'
                                : record.ecosystem === 'adapter'
                                  ? 'Удалить адаптер из проекта (с подтверждением)'
                                  : 'Удалить зависимость из проекта реальной командой пакетного менеджера (с подтверждением)'
                            }
                          >
                            {removingKey === key ? <Loader2 size={13} className="catalog-spin" /> : <Trash2 size={13} />} Удалить
                          </button>
                        </article>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {tab === 'updates' ? (
                <div className="catalog-tab-body">
                  <div className="catalog-updates-head">
                    <button type="button" className="btn btn-primary" onClick={() => void checkUpdates()} disabled={updatesLoading}>
                      {updatesLoading ? <Loader2 size={14} className="catalog-spin" /> : <RefreshCw size={14} />} Проверить обновления
                    </button>
                    {updates ? <span className="catalog-muted">Проверено записей: {updates.checked} · доступно обновлений: {updates.updates.length}</span> : <span className="catalog-muted">Версии сравниваются с npm Registry, crates.io и реестром адаптеров Studio.</span>}
                  </div>
                  {updatesError ? <div className="catalog-notice is-bad"><XCircle size={14} /><span>Проверка обновлений не выполнена: {updatesError}</span></div> : null}
                  {updates?.errors.length ? (
                    <div className="catalog-notice is-warn">
                      <AlertTriangle size={14} />
                      <span>Не все источники ответили: {updates.errors.join('; ')}.</span>
                    </div>
                  ) : null}
                  {offline && updates ? <div className="catalog-notice is-info"><WifiOff size={14} /><span>Офлайн-режим: использованы только сохранённые метаданные.</span></div> : null}
                  {!updates && !updatesLoading ? (
                    <div className="catalog-empty">
                      <RefreshCw size={22} />
                      <strong>Проверьте обновления</strong>
                      <p>Каталог сравнит версии npm-пакетов, Cargo-крейтов (включая Tauri-плагины) и подключённых адаптеров с реестрами. Обновление выполняется по тому же плану с подтверждением, что и установка.</p>
                    </div>
                  ) : null}
                  {updates && updates.updates.length === 0 ? (
                    <div className="catalog-empty">
                      <CheckCircle2 size={22} />
                      <strong>Обновлений нет</strong>
                      <p>Установленные зависимости соответствуют последним известным версиям или источники недоступны (см. сообщения выше).</p>
                    </div>
                  ) : null}
                  <div className="catalog-updates-list">
                    {updates?.updates.map((update) => (
                      <article className="catalog-update-card" key={`${update.ecosystem}:${update.name}`}>
                        <div>
                          <strong>{update.name} <Badge tone="neutral">{ECOLOGY_LABEL[update.ecosystem] ?? update.ecosystem}</Badge></strong>
                          <p>
                            Установлено: <code>{update.current}</code> → доступно: <code>{update.latest}</code>
                          </p>
                        </div>
                        <div className="catalog-update-actions">
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setSelected(update.item)}>
                            <Download size={13} /> План обновления…
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}

              {tab === 'favorites' ? (
                <div className="catalog-tab-body">
                  {favoriteEntries.length === 0 ? (
                    <div className="catalog-empty">
                      <Star size={22} />
                      <strong>Избранное пусто</strong>
                      <p>Отмечайте звёздочкой пакеты, интеграции и адаптеры в списке или на странице элемента — они сохранятся локально и будут доступны в этом разделе.</p>
                    </div>
                  ) : null}
                  <div className="catalog-installed-list">
                    {favoriteEntries.map((entry) => (
                      <article className="catalog-installed-row" key={entry.id}>
                        {entry.item ? (
                          <>
                            <div className="catalog-installed-main">
                              <span className="catalog-card-glyph">{kindIcon(entry.item.kind)}</span>
                              <div>
                                <strong>{entry.item.title || entry.item.name} <span className="catalog-version">v{entry.item.version}</span></strong>
                                <small>{entry.item.description || entry.item.name}</small>
                              </div>
                            </div>
                            <div className="catalog-update-actions">
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(entry.item!)}>
                                Открыть
                              </button>
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleFavorite(entry.item!)} title="Убрать из избранного">
                                <Star size={13} fill="currentColor" /> Убрать
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="catalog-installed-main">
                              <span className="catalog-card-glyph"><Star size={16} /></span>
                              <div>
                                <strong><code>{entry.id}</code></strong>
                                <small>Сведения об элементе отсутствуют в локальном кэше (возможно, он ещё не загружался в этом сеансе). Найдите элемент через поиск и откройте заново.</small>
                              </div>
                            </div>
                            <div className="catalog-update-actions">
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
                                const state = loadCatalogUiState();
                                const next = state.favorites.filter((id) => id !== entry.id);
                                saveCatalogUiState({ ...state, favorites: next });
                                setFavorites(next);
                              }}>
                                <Trash2 size={13} /> Убрать
                              </button>
                            </div>
                          </>
                        )}
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}

              {tab === 'history' ? (
                <div className="catalog-tab-body">
                  <div className="catalog-updates-head">
                    <span className="catalog-muted">Последние действия каталога в этом браузере/оболочке (до 120 записей).</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void clearHistory()} disabled={!history.length}>
                      <Trash2 size={13} /> Очистить историю
                    </button>
                  </div>
                  {history.length === 0 ? (
                    <div className="catalog-empty">
                      <HistoryIcon size={22} />
                      <strong>История пуста</strong>
                      <p>Здесь появятся установки, обновления, удаления, подключения адаптеров и ошибки действий каталога.</p>
                    </div>
                  ) : null}
                  <div className="catalog-history-list">
                    {history.map((entry) => (
                      <article className="catalog-history-row" key={entry.id}>
                        <Badge tone={entry.action === 'install' || entry.action === 'adapter' ? 'success' : entry.action === 'update' ? 'accent' : entry.action === 'remove' ? 'warning' : 'danger'}>
                          {entry.action === 'install' ? 'установка' : entry.action === 'adapter' ? 'адаптер' : entry.action === 'update' ? 'обновление' : entry.action === 'remove' ? 'удаление' : 'ошибка'}
                        </Badge>
                        <div>
                          <strong>{entry.name}{entry.version ? ` ${entry.version}` : ''}</strong>
                          <p>{entry.detail}</p>
                        </div>
                        <span className="catalog-history-time">{formatDateTime(entry.at)}</span>
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </main>
      </div>
    </Modal>
  );
}
