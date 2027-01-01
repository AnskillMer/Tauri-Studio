import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Package,
  Puzzle,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  BUNDLED_EXTENSION_CATALOG,
  extensionInstallReadiness,
  filterExtensionCatalog,
  installExtensionWithDependencies,
  validateExtensionManifest,
  type ExtensionPackage,
} from '../extensions';
import { useStudio } from '../store';
import { resolveProjectNpmPackages } from '../npmPackages';
import ProjectNpmPackages from './ProjectNpmPackages';
import { Badge, Modal } from './ui';
import { confirmDialog } from '../confirm';

interface UploadState {
  fileName: string;
  package?: ExtensionPackage;
  error?: string;
  checksum?: string;
  installing?: boolean;
  installed?: boolean;
}

function packageToInstalledShape(pkg: ExtensionPackage): ExtensionPackage {
  return { ...pkg, dependencies: pkg.dependencies ?? [] };
}

export default function ExtensionsManager() {
  const project = useStudio((state) => state.project);
  const setUI = useStudio((state) => state.setUI);
  const installExtension = useStudio((state) => state.installExtension);
  const uninstallExtension = useStudio((state) => state.uninstallExtension);
  const log = useStudio((state) => state.log);
  const appSettings = useStudio((state) => state.appSettings);

  const validateOptions = useMemo(() => ({
    checkVersion: appSettings.extCheckVersion,
    checkDependencies: appSettings.extCheckDependencies,
    checkConflicts: appSettings.extCheckConflicts,
    checkDangerousKeys: appSettings.extCheckDangerousKeys,
    checkChecksum: appSettings.extCheckChecksum,
    maxManifestKb: appSettings.extMaxManifestKb,
    maxComponents: appSettings.extMaxComponents,
  }), [appSettings.extCheckVersion, appSettings.extCheckDependencies, appSettings.extCheckConflicts, appSettings.extCheckDangerousKeys, appSettings.extCheckChecksum, appSettings.extMaxManifestKb, appSettings.extMaxComponents]);

  const npmResolution = useMemo(() => resolveProjectNpmPackages(project), [project]);
  const installed = project.extensions;
  const [catalog, setCatalog] = useState<ExtensionPackage[]>(() => BUNDLED_EXTENSION_CATALOG);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [catalogQuery, setCatalogQuery] = useState('');
  const [upload, setUpload] = useState<UploadState | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const installedIds = useMemo(() => new Set(installed.map((extension) => extension.id)), [installed]);
  const usageById = useMemo(() => {
    const counts = new Map<string, number>();
    for (const screen of project.screens) {
      for (const node of screen.nodes) {
        const id = node.extra?.extensionId;
        if (typeof id === 'string' && id) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    return counts;
  }, [project.screens]);

  // Packages uploaded from a file are shown in the same list as the bundled catalogue.
  const allPackages = useMemo(() => {
    const extra = upload?.package && !catalog.some((pkg) => pkg.id === upload.package!.id) && !installed.some((item) => item.id === upload.package!.id)
      ? [upload.package]
      : [];
    return [...catalog, ...extra];
  }, [catalog, installed, upload]);

  const filteredPackages = useMemo(() => filterExtensionCatalog(allPackages, catalogQuery), [allPackages, catalogQuery]);

  async function install(pkg: ExtensionPackage) {
    setErrors((previous) => ({ ...previous, [pkg.id]: '' }));
    const result = await installExtensionWithDependencies(packageToInstalledShape(pkg), installed, validateOptions, catalog);
    if (!result.ok) {
      setErrors((previous) => ({ ...previous, [pkg.id]: result.error }));
      log('error', `Расширение «${pkg.name}» не установлено: ${result.error}`);
      return;
    }
    const existing = installed.some((extension) => extension.id === result.extension.id);
    for (const extension of result.added) installExtension(extension);
    const autoDependencies = result.added.filter((extension) => extension.id !== pkg.id);
    const dependencyNote = autoDependencies.length
      ? ` Автоматически подключены зависимости: ${autoDependencies.map((extension) => `${extension.name} ${extension.version}`).join(', ')}.`
      : '';
    log('info', `${existing ? 'Обновлено' : 'Установлено'} расширение «${pkg.name}» ${pkg.version}.${dependencyNote} ${result.extension.checksum ? `Контрольная сумма SHA-256: ${result.extension.checksum.slice(0, 16)}…` : 'Контрольная сумма не считалась (отключено в настройках).'}`);
    if (upload?.package?.id === pkg.id) setUpload({ ...upload, installed: true, checksum: result.extension.checksum, installing: false });
  }

  async function uninstall(pkg: ExtensionPackage) {
    const used = usageById.get(pkg.id) ?? 0;
    if (used > 0) {
      setErrors((previous) => ({ ...previous, [pkg.id]: `Расширение используется в ${used} компонент(ах) на экранах. Сначала удалите эти компоненты с холста.` }));
      return;
    }
    if (!(await confirmDialog(`Удалить расширение «${pkg.name}» из проекта? Компоненты расширения исчезнут из палитры; JSON-проект и исходники будут обновлены.`, { title: 'Удаление расширения', okLabel: 'Удалить', cancelLabel: 'Отмена' }))) return;
    uninstallExtension(pkg.id);
    setErrors((previous) => ({ ...previous, [pkg.id]: '' }));
  }

  async function onFileSelected(file: File | undefined) {
    if (!file) return;
    setErrors({});
    if (file.size > validateOptions.maxManifestKb * 1024) {
      setUpload({ fileName: file.name, error: `Файл больше ${validateOptions.maxManifestKb} КБ — манифест расширения должен быть компактным JSON.` });
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const validated = validateExtensionManifest(parsed, validateOptions);
      if (!validated.ok) {
        setUpload({ fileName: file.name, error: validated.error });
        log('error', `Манифест «${file.name}» отклонён: ${validated.error}`);
        return;
      }
      const checksum = validateOptions.checkChecksum
        ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))).map((byte) => byte.toString(16).padStart(2, '0')).join('')
        : undefined;
      setUpload({ fileName: file.name, package: validated.package, checksum });
      log('info', `Манифест «${file.name}» прошёл проверку: ${validated.package.name} ${validated.package.version}, компонентов: ${validated.package.components.length}.`);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setUpload({ fileName: file.name, error: `Не удалось прочитать JSON: ${message}` });
      log('error', `Манифест «${file.name}» не прочитан: ${message}`);
    }
  }

  const close = () => setUI({ extensionsOpen: false });

  return (
    <Modal
      title="Маркетплейс расширений"
      subtitle="Локальный проверенный каталог и импорт манифестов из файла · расширения декларативны и не выполняют код"
      icon={<Puzzle size={17} />}
      size="xl"
      className="extensions-modal"
      onClose={close}
      footer={
        <>
          <span className="modal-foot-note"><ShieldCheck size={13} /> Установка проверяет версию Studio, зависимости, конфликты имён компонентов и небезопасные ключи JSON; для принятого манифеста считается SHA-256.</span>
          <div className="modal-foot-actions">
            <button type="button" className="btn btn-primary" onClick={close}>Готово</button>
          </div>
        </>
      }
    >
      <div className="extensions-layout">
        <section className="extensions-import">
          <div className="extensions-import-text">
            <FileJson size={16} />
            <div>
              <strong>Импорт манифеста расширения</strong>
              <small>JSON-файл до 200 КБ: id, name, version, minStudioVersion, components[] с baseKind из встроенных компонентов. Файл не исполняется — компоненты описываются данными.</small>
            </div>
          </div>
          <div className="extensions-import-actions">
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(event) => {
                void onFileSelected(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
            <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}><Upload size={14} /> Выбрать JSON-манифест</button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              title="Скачать пример манифеста, который проходит все проверки"
              onClick={() => {
                const sample = {
                  id: 'com.example.team-banner',
                  name: 'Team Banner Pack',
                  version: '1.0.0',
                  description: 'Пример пользовательского расширения: баннер-плашка на основе базового компонента Badge.',
                  author: 'Example Team',
                  minStudioVersion: '0.1.0',
                  dependencies: [],
                  tags: ['example', 'banner'],
                  components: [
                    {
                      kind: 'TeamBanner',
                      label: 'Баннер команды',
                      category: 'Расширения · Пример',
                      description: 'Плашка с акцентной заливкой для объявлений.',
                      tags: ['banner', 'notice'],
                      glyph: '★',
                      defaultSize: [280, 44],
                      baseKind: 'Badge',
                      defaults: { text: 'Мы запустились!', fill: { type: 'solid', color: '#2b2350' }, radius: { topLeft: 14, topRight: 14, bottomRight: 14, bottomLeft: 14, linked: true } },
                      fields: [{ key: 'text', label: 'Текст баннера', type: 'text' }],
                    },
                  ],
                };
                const blob = new Blob([JSON.stringify(sample, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement('a');
                anchor.href = url;
                anchor.download = 'team-banner.extension.json';
                anchor.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 1500);
              }}
            >
              <Download size={13} /> Пример манифеста
            </button>
          </div>
          {upload ? (
            <div className={`extensions-upload ${upload.error ? 'is-bad' : upload.installed ? 'is-ok' : 'is-pending'}`} role="status">
              {upload.error ? <XCircle size={15} /> : upload.installed ? <CheckCircle2 size={15} /> : <FileJson size={15} />}
              <div>
                <strong>{upload.fileName}</strong>
                {upload.error ? <small>{upload.error}</small> : null}
                {upload.package ? (
                  <small>
                    {upload.package.name} {upload.package.version} · {upload.package.author} · компонентов: {upload.package.components.length} · {upload.checksum ? <>SHA-256 файла: <code>{upload.checksum.slice(0, 24)}…</code></> : 'SHA-256 не считалась (отключено в настройках)'}
                  </small>
                ) : null}
              </div>
              {upload.package && !upload.installed ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void install(upload.package!)}>
                  <Package size={13} /> Установить
                </button>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="extensions-section">
          <div className="extensions-head">
            <h4><Puzzle size={15} /> Каталог <span className="meta-count">{catalogQuery.trim() ? `${filteredPackages.length}/${allPackages.length}` : allPackages.length}</span></h4>
            <small>Локальный каталог Tauri Studio 0.2.1: {catalog.length} проверенных пакета. Библиотеки каталога подключаются к новому проекту автоматически, а зависимости пакетов доустанавливаются сами. Удалённого реестра в этой версии нет — новые расширения подключаются импортом манифеста.</small>
          </div>
          <label className="extensions-search">
            <Search size={14} />
            <input
              className="text-input"
              value={catalogQuery}
              onChange={(event) => setCatalogQuery(event.target.value)}
              placeholder="Поиск по каталогу: название, компонент, тег, npm-пакет…"
              aria-label="Поиск по каталогу расширений"
              spellCheck={false}
            />
          </label>
          {filteredPackages.length === 0 ? (
            <p className="side-hint">По запросу «{catalogQuery}» расширения не найдены. Очистите поиск или подключите свой манифест выше.</p>
          ) : null}
          <div className="extensions-list">
            {filteredPackages.map((pkg) => {
              const readiness = extensionInstallReadiness(pkg, installed, validateOptions, catalog);
              const state = readiness.ready
                ? { ready: true, missing: readiness.missing, reason: readiness.missing.length ? `Зависимости подключатся автоматически: ${readiness.missing.join(', ')}` : undefined }
                : { ready: false, missing: readiness.missing, reason: readiness.reason };
              const autoDependencies = readiness.autoResolved;
              const installedExt = installed.find((extension) => extension.id === pkg.id) ?? null;
              const isInstalled = Boolean(installedExt);
              const needsUpdate = isInstalled && installedExt!.version !== pkg.version;
              const used = usageById.get(pkg.id) ?? 0;
              const conflict = errors[pkg.id];
              return (
                <article className={`extension-card ${isInstalled ? 'is-installed' : ''}`} key={pkg.id}>
                  <header className="extension-card-head">
                    <div className="extension-card-title">
                      <span className="extension-glyph"><Puzzle size={16} /></span>
                      <div>
                        <h5>{pkg.name} <span className="extension-version">v{pkg.version}</span> {pkg.bundled ? <Badge tone="accent">каталог</Badge> : <Badge tone="neutral">из файла</Badge>} {isInstalled ? <Badge tone="success">установлено</Badge> : null}</h5>
                        <small>{pkg.author} · {pkg.description}</small>
                      </div>
                    </div>
                    <div className="extension-card-actions">
                      {!isInstalled ? (
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => void install(pkg)} disabled={!state.ready} title={state.ready ? (autoDependencies.length ? `Установить; зависимости подключатся автоматически: ${autoDependencies.join(', ')}` : 'Проверить и установить расширение') : state.reason}>
                          <Download size={13} /> Установить
                        </button>
                      ) : (
                        <>
                          {needsUpdate ? <button type="button" className="btn btn-primary btn-sm" onClick={() => void install(pkg)}><Download size={13} /> Обновить до {pkg.version}</button> : null}
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void uninstall(pkg)} disabled={used > 0} title={used > 0 ? `Используется в ${used} компонент(ах) на экранах` : 'Удалить расширение из проекта'}>
                            <Trash2 size={13} /> Удалить
                          </button>
                        </>
                      )}
                    </div>
                  </header>
                  <div className="extension-tags">
                    {pkg.tags.map((tag) => <span className="extension-tag" key={tag}>#{tag}</span>)}
                    <span className="extension-dep">Зависимости: {pkg.dependencies.length ? pkg.dependencies.join(', ') : 'нет'}</span>
                    <span className="extension-dep">Мин. версия Studio: {pkg.minStudioVersion}</span>
                    {pkg.npmPackages?.length ? <span className="extension-dep">npm-пакеты: {pkg.npmPackages.map((item) => `${item.name}@${item.version}`).join(', ')}</span> : null}
                    {used > 0 ? <span className="extension-dep">На экранах: {used}</span> : null}
                  </div>
                  <ul className="extension-components">
                    {pkg.components.map((component) => (
                      <li key={component.kind}>
                        <span className="extension-component-glyph">{component.glyph}</span>
                        <span><strong>{component.label}</strong><small>{component.kind} · база: {component.baseKind} · {component.defaultSize[0]}×{component.defaultSize[1]}{component.container ? ' · контейнер' : ''}</small></span>
                      </li>
                    ))}
                  </ul>
                  {!isInstalled && autoDependencies.length ? <p className="extension-auto"><CheckCircle2 size={13} /> Зависимости подключатся автоматически: {autoDependencies.join(', ')}.</p> : null}
                  {!state.ready && !isInstalled ? <p className="extension-warn"><AlertTriangle size={13} /> {state.reason}</p> : null}
                  {isInstalled ? (
                    <p className="extension-checksum"><ShieldCheck size={13} /> Контрольная сумма установленного манифеста (SHA-256): <code>{installedExt!.checksum || 'не считалась (отключено в настройках)'}</code></p>
                  ) : null}
                  {conflict ? <p className="extension-warn"><AlertTriangle size={13} /> {conflict}</p> : null}
                </article>
              );
            })}
          </div>
        </section>

        <section className="extensions-section extensions-npm">
          <div className="extensions-head">
            <h4><Package size={15} /> npm-пакеты проекта <span className="meta-count">{npmResolution.dependencies.length}</span></h4>
            <small>Пакеты ядра и подключённых библиотек дополняются вашими npm-пакетами из реестра. Они попадают в package.json и src/main.tsx сгенерированного приложения и ставятся при сборке; предпросмотр Studio их не загружает.</small>
          </div>
          <ProjectNpmPackages showHeading={false} />
        </section>

        <p className="side-hint extensions-disclaimer">
          Расширения добавляют декларативные компоненты (базовый компонент, значения по умолчанию и поля инспектора) и попадают в модель проекта, предпросмотр, генерацию кода и сборку. Расширения не могут выполнять произвольный код, обращаться к сети или изменять файлы. Удаление расширения, компоненты которого уже стоят на экранах, блокируется — сначала удалите эти компоненты.
        </p>
      </div>
    </Modal>
  );
}
