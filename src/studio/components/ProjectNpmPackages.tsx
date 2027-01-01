import React, { useMemo, useState } from 'react';
import { AlertTriangle, Package, Plus, Search, Trash2 } from 'lucide-react';
import { useStudio } from '../store';
import { CORE_NPM_PACKAGES, NPM_PACKAGE_CATALOG, parseNpmPackageInput, resolveProjectNpmPackages, searchNpmCatalog, type NpmCatalogEntry } from '../npmPackages';

interface ProjectNpmPackagesProps {
  /** Render the section heading (off when the parent already provides one). */
  showHeading?: boolean;
}

/**
 * Editor for registry npm packages of the current project. Shared by Project
 * Center settings and the Extensions manager so both stay in sync.
 */
export default function ProjectNpmPackages({ showHeading = true }: ProjectNpmPackagesProps) {
  const project = useStudio((state) => state.project);
  const mutate = useStudio((state) => state.mutate);
  const log = useStudio((state) => state.log);
  const [name, setName] = useState('');
  const [version, setVersion] = useState('');
  const [importPath, setImportPath] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [catalogQuery, setCatalogQuery] = useState('');
  const resolution = useMemo(() => resolveProjectNpmPackages(project), [project]);
  const catalogResults = useMemo(() => searchNpmCatalog(catalogQuery), [catalogQuery]);
  const projectPackageNames = useMemo(() => new Set((project.npmPackages ?? []).map((item) => item.name)), [project.npmPackages]);
  const projectEntries = useMemo(() => resolution.entries.filter((entry) => entry.source === 'пакет проекта'), [resolution.entries]);

  function addRequirement(requirement: { name: string; version: string; importPath?: string }, sourceLabel: string) {
    if (projectPackageNames.has(requirement.name)) {
      setError(`Пакет ${requirement.name} уже добавлен в проект.`);
      return;
    }
    setError(null);
    mutate((draft) => {
      if (!draft.npmPackages) draft.npmPackages = [];
      draft.npmPackages.push(requirement);
    });
    log('info', `npm-пакет ${requirement.name}@${requirement.version} добавлен в проект (${sourceLabel}).`);
  }

  function addFromCatalog(entry: NpmCatalogEntry) {
    addRequirement({ name: entry.name, version: entry.version, ...(entry.importPath ? { importPath: entry.importPath } : {}) }, 'каталог');
  }

  function addFromForm() {
    const parsed = parseNpmPackageInput(name, version, importPath);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    addRequirement(parsed.requirement, 'ручное добавление');
    if (!projectPackageNames.has(parsed.requirement.name)) {
      setName('');
      setVersion('');
      setImportPath('');
    }
  }

  function removePackage(packageName: string) {
    setError(null);
    mutate((draft) => {
      draft.npmPackages = (draft.npmPackages ?? []).filter((item) => item.name !== packageName);
    });
  }

  return (
    <div className="pc-npm">
      {showHeading ? (
        <h5><Package size={13} /> npm-библиотеки проекта <span className="meta-count">{resolution.dependencies.length}</span></h5>
      ) : null}
      <ul className="pc-npm-list">
        {resolution.entries.map((entry) => (
          <li key={entry.name}>
            <code>{entry.name}</code>
            <span className="pc-npm-version">{entry.version}</span>
            {entry.importPath && entry.importPath !== entry.name ? <small>импорт: {entry.importPath}</small> : null}
            <small>{entry.source}</small>
            {entry.source === 'пакет проекта' ? (
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => removePackage(entry.name)} title="Убрать пакет из проекта"><Trash2 size={12} /></button>
            ) : null}
          </li>
        ))}
      </ul>
      {resolution.errors.length ? (
        <div className="field-error" role="alert"><AlertTriangle size={13} /> {resolution.errors.map((message) => <span key={message}>{message}</span>)}</div>
      ) : null}
      {error ? <p className="field-error" role="alert"><AlertTriangle size={13} /> {error}</p> : null}

      <div className="pc-npm-block">
        <h6>Каталог npm-пакетов (CSS и глобальные стили) <span className="meta-count">{catalogResults.length}/{NPM_PACKAGE_CATALOG.length}</span></h6>
        <label className="pc-npm-search">
          <Search size={13} />
          <input
            className="text-input"
            value={catalogQuery}
            onChange={(event) => setCatalogQuery(event.target.value)}
            placeholder="Поиск по каталогу: шрифты, анимации, css…"
            aria-label="Поиск по каталогу npm-пакетов"
            spellCheck={false}
          />
        </label>
        {catalogResults.length ? (
          <ul className="pc-npm-catalog">
            {catalogResults.map((entry) => {
              const added = projectPackageNames.has(entry.name);
              return (
                <li key={entry.name}>
                  <div>
                    <strong>{entry.name} <span className="pc-npm-version">{entry.version}</span></strong>
                    <small>{entry.description}</small>
                    {entry.importPath ? <small>импорт: <code>{entry.importPath}</code></small> : null}
                  </div>
                  <button
                    type="button"
                    className={`btn btn-sm ${added ? 'btn-ghost' : 'btn-primary'}`}
                    onClick={() => (added ? removePackage(entry.name) : addFromCatalog(entry))}
                  >
                    {added ? <><Trash2 size={12} /> Убрать</> : <><Plus size={12} /> Добавить</>}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="side-hint">По запросу «{catalogQuery}» в каталоге ничего не найдено. Добавьте пакет вручную ниже.</p>
        )}
      </div>

      <div className="pc-npm-block">
        <h6>Ручное добавление <span className="meta-count">в проекте: {projectEntries.length}</span></h6>
        <div className="pc-npm-add">
          <input className="text-input mono" value={name} onChange={(event) => setName(event.target.value)} placeholder="имя пакета, например zustand" aria-label="Имя npm-пакета" spellCheck={false} />
          <input className="text-input mono" value={version} onChange={(event) => setVersion(event.target.value)} placeholder="версия, например ^5.0.0" aria-label="Версия npm-пакета" spellCheck={false} />
          <input className="text-input mono" value={importPath} onChange={(event) => setImportPath(event.target.value)} placeholder="импорт (необязательно), например zustand/index.css" aria-label="Путь импорта" spellCheck={false} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={addFromForm}><Plus size={13} /> Добавить</button>
        </div>
      </div>

      <p className="side-hint">Ядро проекта ({CORE_NPM_PACKAGES.map((item) => item.name).join(', ')}), иконки Lucide (<code>lucide-react</code>) и пакеты подключённых библиотек добавляются автоматически. Ваши пакеты попадают в <code>package.json</code> сгенерированного приложения и ставятся через <code>npm install</code> при сборке, а в <code>src/main.tsx</code> добавляются импорты побочного действия (<code>import '…'</code>) — подходит для CSS и глобальных библиотек. Произвольный код и React-компоненты из npm в конструктор и предпросмотр Studio не загружаются: компоненты в палитре дают только встроенный набор и расширения. Иконки Lucide выбираются в компоненте «Иконка» — любое имя из набора, например <code>Rocket</code> или <code>arrow-right</code>.</p>
    </div>
  );
}
