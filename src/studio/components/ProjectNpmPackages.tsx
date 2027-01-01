import React, { useMemo, useState } from 'react';
import { AlertTriangle, Package, Plus, Trash2 } from 'lucide-react';
import { useStudio } from '../store';
import { CORE_NPM_PACKAGES, parseNpmPackageInput, resolveProjectNpmPackages } from '../npmPackages';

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
  const [name, setName] = useState('');
  const [version, setVersion] = useState('');
  const [importPath, setImportPath] = useState('');
  const [error, setError] = useState<string | null>(null);
  const resolution = useMemo(() => resolveProjectNpmPackages(project), [project]);

  function addPackage() {
    const parsed = parseNpmPackageInput(name, version, importPath);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    if ((project.npmPackages ?? []).some((item) => item.name === parsed.requirement.name)) {
      setError(`Пакет ${parsed.requirement.name} уже добавлен в проект.`);
      return;
    }
    setError(null);
    mutate((draft) => {
      if (!draft.npmPackages) draft.npmPackages = [];
      draft.npmPackages.push(parsed.requirement);
    });
    setName('');
    setVersion('');
    setImportPath('');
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
      <div className="pc-npm-add">
        <input className="text-input mono" value={name} onChange={(event) => setName(event.target.value)} placeholder="имя пакета, например lucide-react" aria-label="Имя npm-пакета" spellCheck={false} />
        <input className="text-input mono" value={version} onChange={(event) => setVersion(event.target.value)} placeholder="версия, например ^0.460.0" aria-label="Версия npm-пакета" spellCheck={false} />
        <input className="text-input mono" value={importPath} onChange={(event) => setImportPath(event.target.value)} placeholder="импорт (необязательно), например lucide-react/dist/style.css" aria-label="Путь импорта" spellCheck={false} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={addPackage}><Plus size={13} /> Добавить</button>
      </div>
      <p className="side-hint">Ядро проекта ({CORE_NPM_PACKAGES.map((item) => item.name).join(', ')}) и пакеты подключённых библиотек добавляются автоматически. Ваши пакеты попадают в <code>package.json</code> сгенерированного приложения и ставятся через <code>npm install</code> при сборке, а в <code>src/main.tsx</code> добавляются импорты побочного действия (<code>import '…'</code>) — подходит для CSS и глобальных библиотек. Произвольный код в сгенерированное приложение не вставляется, предпросмотр Studio npm-пакеты не загружает.</p>
    </div>
  );
}
