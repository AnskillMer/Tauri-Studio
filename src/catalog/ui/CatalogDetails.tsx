import React, { useEffect, useMemo, useState } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  ExternalLink,
  Info,
  Loader2,
  Package,
  RefreshCw,
  ShieldCheck,
  Star,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useStudio } from '../../studio/store';
import { confirmDialog } from '../../studio/confirm';
import { CORE_NPM_PACKAGES } from '../../studio/npmPackages';
import type { ComponentAdapter, CatalogHistoryEntry, CatalogItem, CatalogItemDetails, SecurityReport } from '../types';
import { errorMessage, isAbortError } from '../types';
import { catalogEngine, type CatalogAnalysis } from '../core/CatalogEngine';
import type { InstallOutcome, RemoveTarget } from '../dependency/InstallManager';
import { adapterRegistry } from '../adapters/AdapterRegistry';
import { loadCatalogUiState, saveCatalogUiState } from '../cache/cache';
import { Badge } from '../../studio/components/ui';

const KIND_LABEL: Record<CatalogItem['kind'], string> = {
  npm: 'npm-пакет',
  crate: 'Rust-крейт',
  'tauri-plugin': 'Tauri-плагин',
  'tauri-api': 'Tauri API',
  integration: 'Интеграция',
  github: 'GitHub-репозиторий',
  adapter: 'Адаптер компонентов',
};

const SOURCE_LABEL: Record<CatalogItem['source'], string> = {
  npm: 'npm Registry',
  crates: 'crates.io',
  tauri: 'Документация Tauri 2',
  github: 'GitHub',
  adapter: 'Локальный реестр адаптеров',
};

const NATIVE_ONLY_MESSAGE =
  'Установка и удаление npm/Cargo выполняются только в настольной оболочке Tauri Studio: команды npm и Cargo запускаются в рабочей папке сборки. В браузере доступны поиск, просмотр, проверка и план.';

function formatDate(iso: string | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('ru-RU', { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatNumber(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '—';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)} млн`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)} тыс.`;
  return String(value);
}

function riskTone(risk: SecurityReport['risk']): 'success' | 'warning' | 'danger' | 'neutral' {
  if (risk === 'low') return 'success';
  if (risk === 'medium') return 'warning';
  if (risk === 'high') return 'danger';
  return 'neutral';
}

function compatibilityTone(status: CatalogAnalysis['compatibility']['status']): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'compatible') return 'success';
  if (status === 'incompatible') return 'danger';
  if (status === 'warning') return 'warning';
  return 'neutral';
}

function pushHistory(entry: CatalogHistoryEntry): void {
  const state = loadCatalogUiState();
  saveCatalogUiState({ ...state, history: [entry, ...state.history].slice(0, 120) });
}

function projectCallbacks() {
  return {
    getProject: () => useStudio.getState().project,
    updateProject: (updater: (project: ReturnType<typeof useStudio.getState>['project']) => ReturnType<typeof useStudio.getState>['project']) => {
      const store = useStudio.getState();
      store.mutate((draft) => {
        const next = updater(draft);
        Object.assign(draft, next);
      }, { history: true });
    },
    installExtension: (extension: Parameters<ReturnType<typeof useStudio.getState>['installExtension']>[0]) => {
      useStudio.getState().installExtension(extension);
    },
  };
}

export interface CatalogDetailsProps {
  item: CatalogItem;
  offline: boolean;
  isFavorite: boolean;
  onBack: () => void;
  onToggleFavorite: (item: CatalogItem) => void;
  onStateChanged: () => void;
}

export default function CatalogDetails({
  item,
  offline,
  isFavorite,
  onBack,
  onToggleFavorite,
  onStateChanged,
}: CatalogDetailsProps) {
  const project = useStudio((state) => state.project);
  const log = useStudio((state) => state.log);
  const native = isTauri();

  const [details, setDetails] = useState<CatalogItemDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(true);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<CatalogAnalysis | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [outcome, setOutcome] = useState<InstallOutcome | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [securityRefresh, setSecurityRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setDetails(null);
    setDetailsError(null);
    setLoadingDetails(true);
    setOutcome(null);
    setActionError(null);
    setAnalysis(null);
    catalogEngine
      .details(item, { signal: controller.signal, offline })
      .then((result) => {
        if (controller.signal.aborted) return;
        setDetails(result);
        setLoadingDetails(false);
      })
      .catch((error) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setDetailsError(errorMessage(error));
        setLoadingDetails(false);
      });
    return () => controller.abort();
  }, [item.id, item.version, offline]);

  useEffect(() => {
    if (loadingDetails) return;
    const controller = new AbortController();
    let cancelled = false;
    setAnalyzing(true);
    setAnalysisError(null);
    (async () => {
      try {
        const environment = await catalogEngine.environment();
        if (cancelled) return;
        const result = await catalogEngine.analyze({
          project,
          item,
          details: details ?? { ...item, versions: [], dependencies: [] },
          environment,
          offline,
          signal: controller.signal,
        });
        if (cancelled) return;
        setAnalysis(result);
      } catch (error) {
        if (cancelled || isAbortError(error)) return;
        setAnalysisError(errorMessage(error));
      } finally {
        if (!cancelled) setAnalyzing(false);
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    item,
    details,
    offline,
    loadingDetails,
    securityRefresh,
    project.target,
    project.npmPackages,
    project.cargoDependencies,
    project.extensions,
    project.settings.identifier,
  ]);

  const adapterId = item.kind === 'adapter'
    ? (item.id.startsWith('adapter:') ? item.id.slice('adapter:'.length) : item.name)
    : null;
  const adapter = useMemo(() => {
    const fromDetails = details?.raw?.adapter as ComponentAdapter | undefined;
    if (fromDetails) return fromDetails;
    if (adapterId) return adapterRegistry.get(adapterId) ?? undefined;
    return undefined;
  }, [details, adapterId]);

  const effectiveItem = useMemo<CatalogItem>(
    () => (details ? { ...item, version: details.version || item.version, integration: details.integration ?? item.integration } : item),
    [item, details],
  );
  const installState = catalogEngine.installState(project, effectiveItem);
  const plan = analysis?.plan ?? null;
  const security = analysis?.security ?? null;
  const compatibility = analysis?.compatibility ?? null;

  const integration = effectiveItem.integration ?? null;
  const coreNpm = item.kind === 'npm' && CORE_NPM_PACKAGES.some((entry) => entry.name === item.name);
  const removableCargoNames = useMemo(() => {
    if (adapterId) return [] as string[];
    if (item.source === 'tauri' && integration?.cargoPackage) {
      return project.cargoDependencies.some((entry) => entry.name === integration.cargoPackage) ? [integration.cargoPackage] : [];
    }
    if (item.kind === 'crate') {
      return project.cargoDependencies.some((entry) => entry.name === item.name) ? [item.name] : [];
    }
    return [];
  }, [adapterId, item, integration, project.cargoDependencies]);
  const removableNpmNames = useMemo(() => {
    if (adapterId || coreNpm) return [] as string[];
    if (item.source === 'tauri' && integration?.npmPackage) {
      return project.npmPackages.some((entry) => entry.name === integration.npmPackage) ? [integration.npmPackage] : [];
    }
    if (item.kind === 'npm') {
      return project.npmPackages.some((entry) => entry.name === item.name) ? [item.name] : [];
    }
    return [];
  }, [adapterId, coreNpm, item, integration, project.npmPackages]);
  const adapterExtension = adapterId
    ? project.extensions.find((entry) => entry.id === `studio.adapter.${adapterId}` || entry.components.some((component) => component.adapterId === adapterId)) ?? null
    : null;
  const canRemove = Boolean(installState.installed) && Boolean(adapterId || removableCargoNames.length || removableNpmNames.length);

  async function handleInstall() {
    if (!plan || !analysis || executing) return;
    if (!plan.canExecute) return;
    if (plan.manager !== 'adapter' && !native) {
      setActionError(NATIVE_ONLY_MESSAGE);
      return;
    }
    const verb = plan.action === 'update' ? 'обновить' : adapterId ? 'подключить адаптер' : 'установить';
    const confirmed = await confirmDialog(
      `${plan.summary}\n\nКоманды:\n${plan.commands.length ? plan.commands.join('\n') : '—'}\n\n${security?.disclaimer ?? ''}`,
      {
        title: plan.action === 'update' ? 'Обновление из каталога' : 'Установка из каталога',
        okLabel: plan.action === 'update' ? 'Обновить' : adapterId ? 'Подключить' : 'Установить',
        cancelLabel: 'Отмена',
      },
    );
    if (!confirmed) return;
    setExecuting(true);
    setActionError(null);
    setOutcome(null);
    try {
      const result = await catalogEngine.install(item, details, plan, projectCallbacks());
      setOutcome(result);
      const action: CatalogHistoryEntry['action'] = result.ok
        ? plan.action === 'update' ? 'update' : adapterId ? 'adapter' : 'install'
        : 'failed';
      const entry: CatalogHistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        at: new Date().toISOString(),
        action,
        itemId: item.id,
        name: item.name,
        version: plan.version,
        detail: result.ok ? plan.summary : result.error ?? 'Ошибка установки',
      };
      pushHistory(entry);
      if (result.ok) {
        log('success', `Каталог: ${verb} ${item.name}${plan.version ? `@${plan.version}` : ''} — успешно.`);
        for (const line of result.log.slice(0, 6)) log('info', line);
        if (result.log.length > 6) log('info', `…ещё строк журнала: ${result.log.length - 6}. Полный журнал — на странице пакета.`);
      } else {
        log('error', `Каталог: не удалось ${verb} ${item.name}: ${result.error ?? 'неизвестная ошибка'}`);
      }
      onStateChanged();
      setSecurityRefresh((value) => value + 1);
    } catch (error) {
      const message = errorMessage(error);
      setActionError(message);
      pushHistory({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        at: new Date().toISOString(),
        action: 'failed',
        itemId: item.id,
        name: item.name,
        version: plan.version,
        detail: message,
      });
      log('error', `Каталог: ошибка действия с ${item.name}: ${message}`);
      onStateChanged();
    } finally {
      setExecuting(false);
    }
  }

  async function handleRemove() {
    if (!canRemove || executing) return;
    const targets: RemoveTarget[] = [];
    if (adapterId && adapterExtension) {
      targets.push({ ecosystem: 'adapter', name: adapterId, extensionId: adapterExtension.id });
    }
    for (const name of removableCargoNames) targets.push({ ecosystem: 'cargo', name });
    for (const name of removableNpmNames) targets.push({ ecosystem: 'npm', name });
    if (!targets.length) {
      setActionError('Удалять нечего: зависимость не записана в проект или относится к ядру Tauri Studio.');
      return;
    }
    if (targets.some((target) => target.ecosystem !== 'adapter') && !native) {
      setActionError(NATIVE_ONLY_MESSAGE);
      return;
    }
    const names = targets.map((target) => target.ecosystem === 'adapter'
      ? `адаптер «${adapterExtension?.name ?? adapterId}»`
      : `${target.ecosystem === 'cargo' ? 'крейт' : 'npm-пакет'} ${target.name}`).join(', ');
    const confirmed = await confirmDialog(
      `Удалить из проекта: ${names}?${targets.some((target) => target.ecosystem !== 'adapter') ? '\n\nБудут выполнены реальные команды удаления пакетными менеджерами в рабочей папке сборки.' : '\n\nКомпоненты адаптера исчезнут из палитры; уже стоящие на экранах компоненты должны быть удалены заранее.'}`,
      { title: 'Удаление из проекта', okLabel: 'Удалить', cancelLabel: 'Отмена', kind: 'warning' },
    );
    if (!confirmed) return;
    setExecuting(true);
    setActionError(null);
    setOutcome(null);
    const logs: string[] = [];
    const commands: string[] = [];
    let ok = true;
    let error: string | undefined;
    let workspace: string | undefined;
    let projectChanged = false;
    let durationMs = 0;
    try {
      for (const target of targets) {
        const result = await catalogEngine.remove(target, projectCallbacks());
        logs.push(...result.log);
        commands.push(...result.commands);
        projectChanged = projectChanged || result.projectChanged;
        durationMs += result.durationMs ?? 0;
        workspace = result.workspace ?? workspace;
        if (!result.ok) {
          ok = false;
          error = result.error;
          break;
        }
      }
      const result: InstallOutcome = { ok, error, log: logs, commands, durationMs: durationMs || undefined, workspace, projectChanged };
      setOutcome(result);
      pushHistory({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        at: new Date().toISOString(),
        action: ok ? 'remove' : 'failed',
        itemId: item.id,
        name: item.name,
        version: installState.version ?? plan?.version,
        detail: ok ? `Удалено: ${names}` : error ?? 'Ошибка удаления',
      });
      if (ok) {
        log('success', `Каталог: удалено из проекта (${names}).`);
      } else {
        log('error', `Каталог: не удалось удалить ${item.name}: ${error ?? 'неизвестная ошибка'}`);
      }
      onStateChanged();
      setSecurityRefresh((value) => value + 1);
    } catch (caught) {
      const message = errorMessage(caught);
      setActionError(message);
      log('error', `Каталог: ошибка удаления ${item.name}: ${message}`);
    } finally {
      setExecuting(false);
    }
  }


  const effectiveSecurity = security;
  const actionLabel = plan
    ? plan.action === 'update'
      ? `Обновить до ${plan.version}`
      : adapterId
        ? installState.installed ? 'Подключить заново' : 'Подключить адаптер'
        : installState.installed ? 'Установить повторно' : 'Установить'
    : 'Установить';
  const nativeBlocked = Boolean(plan && plan.manager !== 'adapter' && !native);
  const actionDisabled = executing || !plan || !plan.canExecute || analyzing || nativeBlocked;

  return (
    <div className="catalog-details">
      <header className="catalog-details-head">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
          <ArrowLeft size={14} /> К списку
        </button>
        <div className="catalog-details-head-actions">
          <button
            type="button"
            className={`btn btn-ghost btn-sm ${isFavorite ? 'is-active' : ''}`}
            onClick={() => onToggleFavorite(item)}
            title={isFavorite ? 'Убрать из избранного' : 'Добавить в избранное'}
          >
            <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} /> {isFavorite ? 'В избранном' : 'В избранное'}
          </button>
        </div>
      </header>

      <div className="catalog-details-scroll">
        <section className="catalog-detail-hero">
          <div className="catalog-detail-title">
            <span className="catalog-card-glyph"><Package size={18} /></span>
            <div>
              <h3>
                {item.title || item.name}
                {details?.version || item.version ? <span className="catalog-version">v{details?.version || item.version}</span> : null}
              </h3>
              <div className="catalog-detail-badges">
                <Badge tone="accent">{KIND_LABEL[item.kind]}</Badge>
                <Badge tone="neutral">{SOURCE_LABEL[item.source]}</Badge>
                {item.fromCache || details?.fromCache ? <Badge tone="warning">кэш</Badge> : null}
                {installState.installed ? <Badge tone="success">установлено {installState.version ? `v${installState.version}` : ''}</Badge> : null}
                {item.deprecated ? <Badge tone="warning">устарел</Badge> : null}
                {item.raw?.yanked ? <Badge tone="danger">yanked</Badge> : null}
              </div>
              <p className="catalog-detail-name"><code>{item.name}</code>{item.publisher ? <> · {item.publisher}</> : null}</p>
            </div>
          </div>
          <p className="catalog-detail-description">{details?.description || item.description || 'Описание отсутствует.'}</p>
          <div className="catalog-detail-links">
            {item.homepage ? <a href={item.homepage} target="_blank" rel="noreferrer"><ExternalLink size={12} /> Сайт</a> : null}
            {item.repository ? <a href={item.repository} target="_blank" rel="noreferrer"><ExternalLink size={12} /> Репозиторий</a> : null}
            {item.documentation ? <a href={item.documentation} target="_blank" rel="noreferrer"><ExternalLink size={12} /> Документация</a> : null}
          </div>
          <div className="catalog-detail-meta">
            <span>Лицензия: <strong>{details?.license || item.license || 'не указана'}</strong></span>
            <span>Загрузки: <strong>{formatNumber(item.downloads ?? item.recentDownloads)}</strong></span>
            <span>Звёзды: <strong>{formatNumber(item.stars)}</strong></span>
            <span>Обновлён: <strong>{formatDate(item.updatedAt)}</strong></span>
          </div>
        </section>

        {loadingDetails ? (
          <p className="catalog-state"><Loader2 size={14} className="catalog-spin" /> Загружаем подробные сведения…</p>
        ) : null}
        {detailsError ? (
          <div className="catalog-notice is-bad"><AlertTriangle size={14} /> <span>Не удалось загрузить подробности: {detailsError}. Показаны данные из выдачи поиска.</span></div>
        ) : null}

        {adapter ? (
          <section className="catalog-section">
            <h4>Компоненты адаптера <span className="meta-count">{adapter.components.length}</span></h4>
            <div className="catalog-adapter-components">
              {adapter.components.map((component) => (
                <article key={component.kind} className="catalog-adapter-component">
                  <header>
                    <span className="catalog-adapter-glyph">{component.glyph || '◈'}</span>
                    <div>
                      <strong>{component.label}</strong>
                      <small><code>{component.kind}</code> · {component.category}</small>
                    </div>
                    <Badge tone={component.canvas.render === 'external' ? 'warning' : 'neutral'}>
                      {component.canvas.render === 'external' ? 'внешний рендер' : `база: ${component.canvas.baseKind || 'Container'}`}
                    </Badge>
                  </header>
                  {component.description ? <p>{component.description}</p> : null}
                  <div className="catalog-adapter-props">
                    {component.props.map((prop) => (
                      <span key={prop.key}><code>{prop.key}</code> · {prop.type}{prop.defaultValue !== undefined ? ` · по умолчанию ${JSON.stringify(prop.defaultValue)}` : ''}</span>
                    ))}
                    {component.events.map((event) => (
                      <span key={event.event} className="is-event">событие <code>{event.event}</code> · {event.label}</span>
                    ))}
                  </div>
                </article>
              ))}
            </div>
            {adapter.npmPackage ? (
              <p className="catalog-inline-note"><Info size={13} /> Библиотека: <code>{adapter.npmPackage.name}@{adapter.npmPackage.version}</code>. Код библиотеки при просмотре не выполняется.</p>
            ) : null}
            {adapter.custom ? (
              <p className="catalog-inline-note"><Info size={13} /> Пользовательский адаптер: только базовый рендер Studio, без генерации произвольного кода.</p>
            ) : null}
          </section>
        ) : null}

        {details?.providerNotes?.length ? (
          <section className="catalog-section">
            <h4>Примечания источника</h4>
            <ul className="catalog-notes">
              {details.providerNotes.map((note) => <li key={note}>{note}</li>)}
            </ul>
          </section>
        ) : null}

        <div className="catalog-detail-grid">
          <section className="catalog-section">
            <h4>Версии {details?.versions?.length ? <span className="meta-count">{details.versions.length}</span> : null}</h4>
            {details?.versions?.length ? (
              <ul className="catalog-versions">
                {details.versions.slice(0, 12).map((version) => (
                  <li key={version.version}>
                    <code>{version.version}</code>
                    {version.version === (details.version || item.version) ? <Badge tone="accent">текущая</Badge> : null}
                    {version.yanked ? <Badge tone="danger">yanked</Badge> : null}
                    {version.publishedAt ? <span>{formatDate(version.publishedAt)}</span> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="side-hint">Список версий не загружен.</p>
            )}
          </section>

          <section className="catalog-section">
            <h4>Зависимости {details?.dependencies?.length ? <span className="meta-count">{details.dependencies.length}</span> : null}</h4>
            {details?.dependencies?.length ? (
              <ul className="catalog-deps">
                {details.dependencies.slice(0, 30).map((dependency) => (
                  <li key={`${dependency.ecosystem}:${dependency.name}`}>
                    <Badge tone="neutral">{dependency.ecosystem}</Badge>
                    <code>{dependency.name}</code>
                    <span>{dependency.version}</span>
                    {dependency.kind && dependency.kind !== 'normal' ? <small>{dependency.kind}</small> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="side-hint">Зависимости не заявлены или не загружены.</p>
            )}
            {details?.raw?.peerDependencies && Object.keys(details.raw.peerDependencies).length ? (
              <p className="catalog-inline-note"><Info size={13} /> peerDependencies: {Object.entries(details.raw.peerDependencies).map(([name, range]) => `${name} ${range}`).join(', ')}</p>
            ) : null}
            {details?.raw?.engines && Object.keys(details.raw.engines).length ? (
              <p className="catalog-inline-note"><Info size={13} /> engines: {Object.entries(details.raw.engines).map(([name, range]) => `${name} ${range}`).join(', ')}</p>
            ) : null}
            {details?.raw?.rustVersion ? (
              <p className="catalog-inline-note"><Info size={13} /> Минимальная версия Rust: <code>{details.raw.rustVersion}</code></p>
            ) : null}
          </section>
        </div>

        {integration ? (
          <section className="catalog-section">
            <h4>Интеграция Tauri 2 · {integration.category}</h4>
            <p className="catalog-setup">{integration.setup}</p>
            <div className="catalog-kv">
              {integration.cargoPackage ? <span>Cargo: <code>{integration.cargoPackage} {integration.cargoVersion ?? '2'}</code></span> : null}
              {integration.npmPackage ? <span>npm: <code>{integration.npmPackage} {integration.npmVersion ?? '^2'}</code></span> : null}
              {integration.pluginInit ? <span>Инициализация: <code>.plugin({integration.pluginInit}::init())</code></span> : null}
              <span>Платформы: <strong>{integration.platforms.join(', ')}</strong></span>
              {integration.permissions.length ? <span>Разрешения capabilities: {integration.permissions.map((permission) => <code key={permission}>{permission}</code>)}</span> : null}
            </div>
            <div className="catalog-detail-links">
              <a href={integration.docsUrl} target="_blank" rel="noreferrer"><ExternalLink size={12} /> Документация Tauri</a>
            </div>
          </section>
        ) : null}

        {details?.examples?.length ? (
          <section className="catalog-section">
            <h4>Примеры подключения</h4>
            <div className="catalog-examples">
              {details.examples.map((example) => (
                <div key={example.title} className="catalog-example">
                  <strong>{example.title}</strong>
                  <pre>{example.code}</pre>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <div className="catalog-detail-grid">
          <section className="catalog-section">
            <h4>Совместимость {compatibility ? <Badge tone={compatibilityTone(compatibility.status)}>{compatibility.status}</Badge> : null}</h4>
            {analyzing && !compatibility ? <p className="catalog-state"><Loader2 size={14} className="catalog-spin" /> Проверяем…</p> : null}
            {compatibility ? (
              <>
                {compatibility.issues.length ? (
                  <ul className="catalog-issues">
                    {compatibility.issues.map((issue, index) => (
                      <li key={`${issue.message}-${index}`} className={`is-${issue.severity}`}>
                        {issue.severity === 'error' ? <XCircle size={13} /> : issue.severity === 'warning' ? <AlertTriangle size={13} /> : <Info size={13} />}
                        <span>{issue.message}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="catalog-ok-line"><CheckCircle2 size={13} /> Явных проблем совместимости не найдено.</p>}
                {compatibility.notes.length ? (
                  <ul className="catalog-notes">
                    {compatibility.notes.map((note) => <li key={note}>{note}</li>)}
                  </ul>
                ) : null}
                {compatibility.checkedAgainst.length ? (
                  <p className="catalog-muted">Проверено относительно: {compatibility.checkedAgainst.join(', ')}.</p>
                ) : null}
              </>
            ) : null}
          </section>

          <section className="catalog-section">
            <h4>
              Безопасность
              {effectiveSecurity ? <Badge tone={riskTone(effectiveSecurity.risk)}>риск: {effectiveSecurity.risk}</Badge> : null}
              <button type="button" className="btn btn-ghost btn-sm catalog-inline-btn" onClick={() => setSecurityRefresh((value) => value + 1)} disabled={!effectiveSecurity} title="Повторить проверку уязвимостей и метаданных">
                <RefreshCw size={12} /> Повторить
              </button>
            </h4>
            {effectiveSecurity ? (
              <>
                <div className="catalog-security-line">
                  <ShieldCheck size={14} />
                  <span>Лицензия: <strong>{effectiveSecurity.license.id}</strong> ({effectiveSecurity.license.category}) — {effectiveSecurity.license.summary}</span>
                </div>
                <div className="catalog-security-line">
                  <Info size={14} />
                  <span>Источник: {SOURCE_LABEL[effectiveSecurity.source.provider]} · {effectiveSecurity.source.trustedRegistry ? 'доверенный реестр' : 'внешний/локальный источник'}</span>
                </div>
                {effectiveSecurity.flags.length ? (
                  <ul className="catalog-flags">
                    {effectiveSecurity.flags.map((flag, index) => (
                      <li key={`${flag.message}-${index}`} className={`is-${flag.severity}`}>
                        {flag.severity === 'error' ? <XCircle size={13} /> : flag.severity === 'warning' ? <AlertTriangle size={13} /> : <Info size={13} />}
                        <span>{flag.message}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="catalog-ok-line"><CheckCircle2 size={13} /> Подозрительных признаков в метаданных не найдено.</p>}
                <div className="catalog-vuln">
                  <strong>Уязвимости (OSV):</strong>{' '}
                  {effectiveSecurity.vulnerabilities.status === 'checked'
                    ? effectiveSecurity.vulnerabilities.ids.length
                      ? <span className="catalog-vuln-ids">{effectiveSecurity.vulnerabilities.ids.slice(0, 12).join(', ')}{effectiveSecurity.vulnerabilities.ids.length > 12 ? ` …+${effectiveSecurity.vulnerabilities.ids.length - 12}` : ''}</span>
                      : <span>известных уязвимостей для версии не найдено</span>
                    : effectiveSecurity.vulnerabilities.status === 'unavailable'
                      ? <span>проверка недоступна (сеть/лимит API)</span>
                      : <span>проверка не поддерживается для этого типа элемента</span>}
                  <p className="catalog-muted">{effectiveSecurity.vulnerabilities.note}</p>
                  {effectiveSecurity.vulnerabilities.summaries.length ? (
                    <ul className="catalog-notes">
                      {effectiveSecurity.vulnerabilities.summaries.slice(0, 6).map((summary) => <li key={summary}>{summary}</li>)}
                    </ul>
                  ) : null}
                </div>
                <p className="catalog-disclaimer"><AlertTriangle size={13} /> {effectiveSecurity.disclaimer}</p>
              </>
            ) : analyzing ? (
              <p className="catalog-state"><Loader2 size={14} className="catalog-spin" /> Проверяем метаданные и OSV…</p>
            ) : null}
          </section>
        </div>

        {analysisError ? <div className="catalog-notice is-bad"><AlertTriangle size={14} /> <span>{analysisError}</span></div> : null}

        <section className="catalog-section catalog-plan">
          <h4><Terminal size={15} /> План действия</h4>
          {analyzing && !plan ? <p className="catalog-state"><Loader2 size={14} className="catalog-spin" /> Строим план установки…</p> : null}
          {plan ? (
            <>
              <p className="catalog-plan-summary">{plan.summary}</p>
              <div className="catalog-plan-badges">
                <Badge tone="neutral">менеджер: {plan.manager}</Badge>
                <Badge tone={plan.action === 'update' ? 'warning' : 'accent'}>{plan.action === 'update' ? 'обновление' : 'установка'}</Badge>
                {plan.canExecute ? <Badge tone="success">можно выполнить</Badge> : <Badge tone="danger">заблокировано</Badge>}
              </div>
              {plan.blockedReason ? <div className="catalog-notice is-bad"><XCircle size={14} /> <span>{plan.blockedReason}</span></div> : null}
              {plan.replaces?.length ? (
                <div className="catalog-plan-block">
                  <strong>Замены в проекте</strong>
                  <ul>{plan.replaces.map((entry) => <li key={entry.name}><code>{entry.name}</code>: {entry.from} → {entry.to}</li>)}</ul>
                </div>
              ) : null}
              <div className="catalog-plan-grid">
                <div className="catalog-plan-block">
                  <strong>Команды</strong>
                  {plan.commands.length ? <ul className="catalog-commands">{plan.commands.map((command) => <li key={command}><code>{command}</code></li>)}</ul> : <p className="catalog-muted">Команды не выполняются.</p>}
                </div>
                <div className="catalog-plan-block">
                  <strong>Изменяемые файлы</strong>
                  {plan.files.length ? <ul>{plan.files.map((file) => <li key={file.path}><code>{file.path}</code> — {file.description}</li>)}</ul> : <p className="catalog-muted">Файлы проекта не изменяются.</p>}
                </div>
                <div className="catalog-plan-block">
                  <strong>Зависимости</strong>
                  {plan.dependencies.length ? <ul>{plan.dependencies.map((dependency) => <li key={`${dependency.ecosystem}:${dependency.name}`}><Badge tone="neutral">{dependency.ecosystem}</Badge> <code>{dependency.name}</code> {dependency.version}{dependency.kind && dependency.kind !== 'normal' ? ` · ${dependency.kind}` : ''}</li>)}</ul> : <p className="catalog-muted">Дополнительных зависимостей нет.</p>}
                </div>
                <div className="catalog-plan-block">
                  <strong>Разрешения</strong>
                  {plan.permissions.length ? <ul>{plan.permissions.map((permission) => <li key={permission}><code>{permission}</code></li>)}</ul> : <p className="catalog-muted">Специальные разрешения не требуются.</p>}
                </div>
              </div>
              {plan.warnings.length ? (
                <ul className="catalog-flags">
                  {plan.warnings.map((warning, index) => (
                    <li key={`${warning}-${index}`} className="is-warning"><AlertTriangle size={13} /><span>{warning}</span></li>
                  ))}
                </ul>
              ) : null}
              {nativeBlocked ? (
                <div className="catalog-notice is-info"><Info size={14} /><span>{NATIVE_ONLY_MESSAGE}</span></div>
              ) : null}
              {coreNpm && !canRemove ? (
                <p className="catalog-muted">Пакет входит в ядро сгенерированного приложения; каталог не удаляет его из ядра.</p>
              ) : null}
              <div className="catalog-plan-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleInstall()}
                  disabled={actionDisabled}
                  title={
                    nativeBlocked
                      ? NATIVE_ONLY_MESSAGE
                      : !plan.canExecute
                        ? plan.blockedReason ?? 'Действие заблокировано проверками.'
                        : plan.summary
                  }
                >
                  {executing ? <Loader2 size={14} className="catalog-spin" /> : <Download size={14} />} {actionLabel}
                </button>
                {canRemove ? (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => void handleRemove()}
                    disabled={executing}
                    title="Удалить зависимость/адаптер из проекта (с подтверждением)"
                  >
                    <Trash2 size={14} /> Удалить из проекта
                  </button>
                ) : null}
              </div>
              {actionError ? <div className="catalog-notice is-bad"><XCircle size={14} /> <span>{actionError}</span></div> : null}
              {outcome ? (
                <div className={`catalog-outcome ${outcome.ok ? 'is-ok' : 'is-bad'}`} role="status">
                  <header>
                    {outcome.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                    <strong>{outcome.ok ? 'Действие выполнено' : 'Действие не выполнено'}</strong>
                    {outcome.durationMs ? <span>{outcome.durationMs} мс</span> : null}
                    {outcome.workspace ? <span title={outcome.workspace}>папка: <code>{outcome.workspace}</code></span> : null}
                  </header>
                  {outcome.error ? <p>{outcome.error}</p> : null}
                  {outcome.commands.length ? <p className="catalog-outcome-commands">{outcome.commands.join(' · ')}</p> : null}
                  {outcome.log.length ? (
                    <details open={!outcome.ok}>
                      <summary>Журнал выполнения ({outcome.log.length})</summary>
                      <pre>{outcome.log.join('\n')}</pre>
                    </details>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}
