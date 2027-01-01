import React, { useMemo, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  AlertTriangle,
  Clock,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  History,
  Monitor,
  Package,
  Palette,
  Plus,
  Rocket,
  Settings2,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { normalizeProject, type DeviceTarget, type Project } from '../model';
import { createProjectFolderProject, openProjectFile, openProjectFolder, type RecentProject } from '../persistence';
import { suggestedProjectFolderName, validateFolderName } from '../folderProject';
import { confirmDialog } from '../confirm';
import { newProjectInStore, useStudio } from '../store';
import { CORE_NPM_PACKAGES, parseNpmPackageInput, resolveProjectNpmPackages } from '../npmPackages';
import { Badge, Modal, Segmented } from './ui';

interface CreateOptions {
  name: string;
  target: DeviceTarget;
  starter: boolean;
}

function defaultProjectName(): string {
  return `Моё приложение ${new Date().toLocaleDateString('ru-RU')}`;
}

export default function ProjectCenter() {
  const project = useStudio((state) => state.project);
  const dirty = useStudio((state) => state.dirty);
  const autosavedAt = useStudio((state) => state.autosavedAt);
  const lastSavedAt = useStudio((state) => state.lastSavedAt);
  const fileName = useStudio((state) => state.fileName);
  const activeScreenId = useStudio((state) => state.activeScreenId);
  const preferences = useStudio((state) => state.preferences);
  const replaceProject = useStudio((state) => state.replaceProject);
  const addRecentProject = useStudio((state) => state.addRecentProject);
  const forgetAutosave = useStudio((state) => state.forgetAutosave);
  const mutate = useStudio((state) => state.mutate);
  const updateSettings = useStudio((state) => state.updateSettings);
  const setStartScreen = useStudio((state) => state.setStartScreen);
  const setActiveScreen = useStudio((state) => state.setActiveScreen);
  const setUI = useStudio((state) => state.setUI);
  const autosaveNow = useStudio((state) => state.autosaveNow);
  const log = useStudio((state) => state.log);

  const [options, setOptions] = useState<CreateOptions>({ name: defaultProjectName(), target: project.target, starter: true });
  const [notice, setNotice] = useState<{ tone: 'ok' | 'bad' | 'info'; text: string } | null>(null);
  const [folderName, setFolderName] = useState('');
  const [busy, setBusy] = useState(false);
  const [npmName, setNpmName] = useState('');
  const [npmVersion, setNpmVersion] = useState('');
  const [npmImport, setNpmImport] = useState('');
  const [npmError, setNpmError] = useState<string | null>(null);
  const npmResolution = useMemo(() => resolveProjectNpmPackages(project), [project]);

  const stats = useMemo(() => ({
    screens: project.screens.length,
    nodes: project.screens.reduce((sum, screen) => sum + screen.nodes.length, 0),
    resources: project.resources.length,
    variables: project.variables.length,
    rules: project.logic.length,
    extensions: project.extensions.length,
  }), [project]);

  function addNpmPackage() {
    const parsed = parseNpmPackageInput(npmName, npmVersion, npmImport);
    if (!parsed.ok) {
      setNpmError(parsed.error);
      return;
    }
    if (project.npmPackages.some((item) => item.name === parsed.requirement.name)) {
      setNpmError(`Пакет ${parsed.requirement.name} уже добавлен в проект.`);
      return;
    }
    setNpmError(null);
    mutate((draft) => {
      if (!draft.npmPackages) draft.npmPackages = [];
      draft.npmPackages.push(parsed.requirement);
    });
    setNpmName('');
    setNpmVersion('');
    setNpmImport('');
  }

  function removeNpmPackage(name: string) {
    setNpmError(null);
    mutate((draft) => {
      draft.npmPackages = (draft.npmPackages ?? []).filter((item) => item.name !== name);
    });
  }

  const identifierValid = /^[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z0-9.-]+$/.test(project.settings.identifier.trim()) && !/\.\./.test(project.settings.identifier);
  const versionValid = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(project.settings.appVersion.trim());

  async function confirmDiscard(action: string): Promise<boolean> {
    if (!dirty) return true;
    return confirmDialog(`В текущем проекте есть несохранённые изменения (${fileName}). ${action}? Автосохранение будет перезаписано новой версией, а несохранённые правки в файл — потеряны.`, { title: 'Несохранённые изменения', okLabel: 'Продолжить', cancelLabel: 'Отмена' });
  }

  async function createProject(starter: boolean) {
    const name = options.name.trim() || 'Новое приложение';
    if (!(await confirmDiscard('Создать новый проект'))) return;
    const next = newProjectInStore(name, options.target, starter);
    replaceProject(next, { markSaved: false, autoConnectCatalog: true });
    setNotice({ tone: 'ok', text: `Создан проект «${next.name}» (${options.target === 'mobile' ? 'Mobile' : 'Desktop'}, ${starter ? 'со стартовым контентом' : 'пустой'}). Не забудьте сохранить его в файл.` });
    log('success', `Создан новый проект «${next.name}» (${options.target === 'mobile' ? 'Mobile' : 'Desktop'}).`);
  }

  async function openFile() {
    if (busy) return;
    if (!(await confirmDiscard('Открыть другой проект из файла'))) return;
    setBusy(true);
    setNotice(null);
    try {
      const opened = await openProjectFile();
      if (!opened) {
        setNotice({ tone: 'info', text: 'Открытие отменено: файл не выбран.' });
        return;
      }
      replaceProject(opened.project, { fileName: opened.fileName, handleKey: opened.handleKey ?? null, markSaved: true });
      addRecentProject({ name: opened.project.name, fileName: opened.fileName, savedAt: new Date().toISOString(), ...(opened.path ? { path: opened.path } : {}) });
      setNotice({ tone: 'ok', text: `Проект «${opened.project.name}» открыт из файла ${opened.fileName}.` });
      log('success', `Открыт проект «${opened.project.name}» (${opened.fileName}).`);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      setNotice({ tone: 'bad', text: `Не удалось открыть проект: ${detail}` });
      log('error', `Не удалось открыть проект: ${detail}`);
    } finally {
      setBusy(false);
    }
  }

  async function openFolder() {
    if (busy) return;
    if (!(await confirmDiscard('Открыть проект из папки'))) return;
    setBusy(true);
    setNotice(null);
    try {
      const opened = await openProjectFolder();
      if (!opened) {
        setNotice({ tone: 'info', text: 'Открытие отменено: папка не выбрана.' });
        return;
      }
      replaceProject(opened.project, { fileName: opened.fileName, handleKey: opened.handleKey ?? null, markSaved: true });
      addRecentProject({ name: opened.project.name, fileName: opened.fileName, savedAt: new Date().toISOString(), ...(opened.path ? { path: opened.path } : {}) });
      setNotice({ tone: 'ok', text: `Проект «${opened.project.name}» открыт из папки: ${opened.path ?? opened.fileName}.` });
      log('success', `Открыт проект «${opened.project.name}» из папки (${opened.path ?? opened.fileName}).`);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      setNotice({ tone: 'bad', text: `Не удалось открыть папку проекта: ${detail}` });
      log('error', `Не удалось открыть папку проекта: ${detail}`);
    } finally {
      setBusy(false);
    }
  }

  async function createFolderProject(starter: boolean) {
    if (busy) return;
    const name = options.name.trim() || 'Новое приложение';
    const folder = folderName.trim() || suggestedProjectFolderName(name);
    const folderError = validateFolderName(folder);
    if (folderError) {
      setNotice({ tone: 'bad', text: folderError });
      return;
    }
    if (!(await confirmDiscard('Создать новый проект в папке'))) return;
    setBusy(true);
    setNotice(null);
    try {
      const next = newProjectInStore(name, options.target, starter);
      const created = await createProjectFolderProject(next, folder);
      replaceProject(next, { fileName: created.fileName, handleKey: created.filePath, markSaved: true, autoConnectCatalog: true });
      addRecentProject({ name: next.name, fileName: created.fileName, savedAt: new Date().toISOString(), path: created.filePath });
      setNotice({ tone: 'ok', text: `Создана папка проекта «${created.folderPath}» с файлом ${created.fileName} (${options.target === 'mobile' ? 'Mobile' : 'Desktop'}, ${starter ? 'со стартовым контентом' : 'пустой'}).` });
      log('success', `Создана папка проекта «${created.folderPath}» (${created.fileName}).`);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      if (/отменено пользователем/i.test(detail)) {
        setNotice({ tone: 'info', text: 'Создание папки проекта отменено: папка не выбрана.' });
      } else {
        setNotice({ tone: 'bad', text: `Не удалось создать папку проекта: ${detail}` });
        log('error', `Не удалось создать папку проекта: ${detail}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function openRecent(recent: RecentProject) {
    if (busy) return;
    if (!recent.path || !isTauri()) {
      setNotice({ tone: 'info', text: `Файл «${recent.fileName}» сохранён как «${recent.name}», но браузерная версия не имеет постоянного доступа к пути на диске. Нажмите «Открыть файл» и выберите его вручную.` });
      return;
    }
    if (!(await confirmDiscard('Открыть проект из недавних'))) return;
    setBusy(true);
    setNotice(null);
    try {
      const contents = await invoke<string>('read_text_file', { path: recent.path });
      const opened = normalizeProject(JSON.parse(contents) as unknown);
      replaceProject(opened, { fileName: recent.fileName, handleKey: recent.path, markSaved: true });
      addRecentProject({ name: opened.name, fileName: recent.fileName, savedAt: new Date().toISOString(), path: recent.path });
      setNotice({ tone: 'ok', text: `Проект «${opened.name}» открыт из ${recent.path}.` });
      log('success', `Открыт недавний проект «${opened.name}» (${recent.path}).`);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      setNotice({ tone: 'bad', text: `Не удалось открыть «${recent.fileName}»: ${detail}` });
      log('error', `Не удалось открыть недавний проект: ${detail}`);
    } finally {
      setBusy(false);
    }
  }

  async function forgetAutosaveNow() {
    if (!(await confirmDialog('Удалить автосохранение из локального хранилища? Текущий проект останется открытым, но при следующем запуске он не восстановится автоматически.', { title: 'Удаление автосохранения', okLabel: 'Удалить', cancelLabel: 'Отмена' }))) return;
    forgetAutosave();
    setNotice({ tone: 'info', text: 'Автосохранение удалено. Текущий проект остаётся открытым; новое автосохранение появится после следующего изменения.' });
    log('info', 'Автосохранение удалено пользователем.');
  }

  function saveAutosaveNow() {
    const ok = autosaveNow();
    setNotice(ok ? { tone: 'ok', text: `Автосохранение записано: ${new Date().toLocaleTimeString('ru-RU')}.` } : { tone: 'bad', text: 'Не удалось записать автосохранение: проект слишком большой (встроенные ресурсы) или хранилище недоступно.' });
  }

  const close = () => setUI({ projectCenterOpen: false });

  return (
    <Modal
      title="Центр проектов"
      subtitle={`Текущий проект: ${project.name} · ${dirty ? 'есть несохранённые изменения' : 'изменения сохранены'} · файл ${fileName}`}
      icon={<FolderOpen size={17} />}
      size="xl"
      className="project-center-modal"
      onClose={close}
      footer={
        <>
          <span className="modal-foot-note"><Settings2 size={13} /> Настройки ниже применяются к открытому проекту сразу и попадают в генерацию кода, предпросмотр и сборку.</span>
          <div className="modal-foot-actions">
            <button type="button" className="btn btn-primary" onClick={close}>Готово</button>
          </div>
        </>
      }
    >
      {notice ? (
        <div className={`project-notice is-${notice.tone}`} role="status">
          {notice.tone === 'bad' ? <AlertTriangle size={15} /> : notice.tone === 'ok' ? <Sparkles size={15} /> : <Clock size={15} />}
          <span>{notice.text}</span>
        </div>
      ) : null}

      <div className="project-center-layout">
        <div className="project-center-side">
          <section className="pc-section">
            <h4><FilePlus2 size={15} /> Новый проект</h4>
            <label className="field">
              <span>Название</span>
              <input className="text-input" value={options.name} onChange={(event) => setOptions({ ...options, name: event.target.value })} placeholder="Например: Панель аналитики" maxLength={80} />
            </label>
            <div className="field">
              <span>Целевое устройство</span>
              <Segmented<DeviceTarget>
                value={options.target}
                onChange={(target) => setOptions({ ...options, target })}
                ariaLabel="Целевое устройство нового проекта"
                options={[
                  { value: 'desktop', label: 'Desktop', icon: <Monitor size={14} />, title: 'Окно приложения 1280 × 800' },
                  { value: 'mobile', label: 'Mobile', icon: <Smartphone size={14} />, title: 'Экран смартфона 390 × 844' },
                ]}
              />
            </div>
            <div className="project-create-actions">
              <button type="button" className="btn btn-primary" onClick={() => void createProject(true)}><Rocket size={14} /> Со стартовым контентом</button>
              <button type="button" className="btn btn-ghost" onClick={() => void createProject(false)}><Plus size={14} /> Пустой проект</button>
            </div>
            <p className="side-hint">Стартовый проект содержит готовый экран с примерами компонентов, переменной и правилом логики — удобно, чтобы сразу увидеть предпросмотр и генерацию. Пустой проект — один чистый экран.</p>
          </section>

          <section className="pc-section">
            <h4><FolderPlus size={15} /> Проект в папке</h4>
            <label className="field">
              <span>Название папки для нового проекта</span>
              <input className="text-input" value={folderName} onChange={(event) => setFolderName(event.target.value)} placeholder={suggestedProjectFolderName(options.name)} maxLength={80} />
            </label>
            <div className="project-create-actions">
              <button type="button" className="btn btn-ghost" onClick={() => void createFolderProject(true)} disabled={busy}><FolderPlus size={14} /> Создать папку проекта</button>
              <button type="button" className="btn btn-ghost" onClick={() => void openFolder()} disabled={busy}><FolderOpen size={14} /> Открыть папку проекта</button>
            </div>
            <p className="side-hint">«Создать папку проекта» создаст выбранную папку внутри указанного каталога и сразу сохранит в неё файл <code>*.tauri-studio.json</code> с новым проектом (параметры названия, цели и наполнения взяты из блока «Новый проект»). «Открыть папку проекта» ищет файл <code>*.tauri-studio.json</code> в корне выбранной папки; последующие сохранения идут в тот же файл. Создание папки доступно только в настольной версии, открытие папки в браузере работает через системный выбор папки (Chrome/Edge).</p>
          </section>

          <section className="pc-section">
            <h4><FolderOpen size={15} /> Открыть проект из файла</h4>
            <button type="button" className="btn btn-ghost" onClick={() => void openFile()} disabled={busy}><FolderOpen size={14} /> {busy ? 'Открываю…' : 'Открыть файл *.tauri-studio.json'}</button>
            <p className="side-hint">Файл проекта — обычный JSON. Перед открытием он нормализуется и проверяется: неизвестные поля отбрасываются, отсутствующие заполняются значениями по умолчанию, ошибки формата показываются в сообщении.</p>
            {preferences.recentProjects.length ? (
              <div className="recent-projects">
                <h5><History size={14} /> Недавние проекты</h5>
                <ul className="recent-list">
                  {preferences.recentProjects.map((recent, index) => {
                    const canOpen = Boolean(recent.path) && isTauri();
                    return (
                      <li key={`${recent.fileName}-${recent.path ?? index}`}>
                        <button type="button" className="recent-item" onClick={() => void openRecent(recent)} disabled={busy} title={canOpen ? `Открыть ${recent.path}` : 'В браузере путь недоступен — откройте файл вручную'}>
                          <span className="recent-item-icon"><FolderOpen size={14} /></span>
                          <span className="recent-item-text">
                            <strong>{recent.name}</strong>
                            <small>{recent.fileName} · {new Date(recent.savedAt).toLocaleString('ru-RU')}{recent.path ? ` · ${recent.path}` : ''}</small>
                          </span>
                          {canOpen ? <Badge tone="accent">открыть</Badge> : <Badge tone="neutral">вручную</Badge>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <p className="side-hint">Список недавних проектов появится после первого сохранения в файл.</p>
            )}
          </section>

          <section className="pc-section">
            <h4><Clock size={15} /> Автосохранение</h4>
            <div className="autosave-card">
              <span className={`autosave-dot ${autosavedAt ? 'is-on' : ''}`} />
              <div>
                <strong>{autosavedAt ? `Последнее автосохранение: ${new Date(autosavedAt).toLocaleString('ru-RU')}` : 'Автосохранений ещё не было'}</strong>
                <small>Рабочая копия хранится в localStorage этого устройства и автоматически поднимается при следующем запуске Tauri Studio. Последнее сохранение в файл: {lastSavedAt ? new Date(lastSavedAt).toLocaleString('ru-RU') : 'ещё не выполнялось'}.</small>
              </div>
            </div>
            <div className="project-create-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={saveAutosaveNow}><Clock size={13} /> Сохранить автосохранение сейчас</button>
              <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => void forgetAutosaveNow()} disabled={!autosavedAt} title="Удалить рабочую копию из localStorage"><Trash2 size={13} /> Удалить автосохранение</button>
            </div>
            <p className="side-hint">Автосохранение не заменяет сохранение в файл: оно живёт только в этом браузере/окне и ограничено размером около 4,5 МБ (встроенные ресурсы быстро увеличивают проект).</p>
          </section>
        </div>

        <div className="project-center-main">
          <section className="pc-section">
            <h4><Settings2 size={15} /> Настройки текущего проекта</h4>
            <div className="field-grid-2">
              <label className="field">
                <span>Название проекта</span>
                <input className="text-input" value={project.name} onChange={(event) => mutate((draft) => { draft.name = event.target.value.slice(0, 80); })} placeholder="Название приложения" />
              </label>
              <label className="field">
                <span>Автор / издатель</span>
                <input className="text-input" value={project.settings.author} onChange={(event) => updateSettings({ author: event.target.value })} placeholder="Компания или разработчик" />
              </label>
            </div>
            <label className="field">
              <span>Описание <em>используется в сгенерированном проекте Tauri</em></span>
              <textarea className="text-area" rows={2} value={project.description} onChange={(event) => mutate((draft) => { draft.description = event.target.value.slice(0, 400); })} placeholder="Коротко о приложении" />
            </label>
            <div className="field-grid-2">
              <label className="field">
                <span>Идентификатор <em>reverse-DNS</em></span>
                <input className={`text-input mono ${identifierValid ? '' : 'is-invalid'}`} value={project.settings.identifier} onChange={(event) => updateSettings({ identifier: event.target.value.replace(/\s+/g, '') })} placeholder="com.example.app" spellCheck={false} />
              </label>
              <label className="field">
                <span>Версия приложения <em>SemVer</em></span>
                <input className={`text-input mono ${versionValid ? '' : 'is-invalid'}`} value={project.settings.appVersion} onChange={(event) => updateSettings({ appVersion: event.target.value.trim() })} placeholder="1.0.0" spellCheck={false} />
              </label>
            </div>
            {!identifierValid ? <p className="field-error"><AlertTriangle size={13} /> Идентификатор должен содержать точку и допустимые символы: com.example.app.</p> : null}
            {!versionValid ? <p className="field-error"><AlertTriangle size={13} /> Версия должна быть в формате SemVer: 1.0.0, 0.1.0-beta.1.</p> : null}

            <div className="field-grid-2">
              <div className="pc-size-card">
                <span className="pc-size-head"><Monitor size={14} /> Desktop-окно</span>
                <div className="pair-inputs">
                  <label className="field"><span>Ширина</span><input type="number" className="text-input" min={320} max={3840} value={project.settings.desktop.width} onChange={(event) => updateSettings({ desktop: { ...project.settings.desktop, width: Math.max(320, Math.min(3840, Number(event.target.value) || 0)) } })} /></label>
                  <label className="field"><span>Высота</span><input type="number" className="text-input" min={240} max={2160} value={project.settings.desktop.height} onChange={(event) => updateSettings({ desktop: { ...project.settings.desktop, height: Math.max(240, Math.min(2160, Number(event.target.value) || 0)) } })} /></label>
                </div>
              </div>
              <div className="pc-size-card">
                <span className="pc-size-head"><Smartphone size={14} /> Mobile-экран</span>
                <div className="pair-inputs">
                  <label className="field"><span>Ширина</span><input type="number" className="text-input" min={240} max={1440} value={project.settings.mobile.width} onChange={(event) => updateSettings({ mobile: { ...project.settings.mobile, width: Math.max(240, Math.min(1440, Number(event.target.value) || 0)) } })} /></label>
                  <label className="field"><span>Высота</span><input type="number" className="text-input" min={320} max={2560} value={project.settings.mobile.height} onChange={(event) => updateSettings({ mobile: { ...project.settings.mobile, height: Math.max(320, Math.min(2560, Number(event.target.value) || 0)) } })} /></label>
                </div>
              </div>
            </div>

            <div className="field-grid-2">
              <label className="field">
                <span><Palette size={12} /> Акцентный цвет <em>--accent в сгенерированном приложении</em></span>
                <div className="color-row">
                  <input type="color" className="color-swatch" value={/^#[0-9a-f]{6}$/i.test(project.settings.accent) ? project.settings.accent : '#7c6cff'} onChange={(event) => updateSettings({ accent: event.target.value })} aria-label="Акцентный цвет" />
                  <input className="text-input mono color-hex" value={project.settings.accent} onChange={(event) => updateSettings({ accent: event.target.value })} placeholder="#7c6cff" spellCheck={false} />
                </div>
              </label>
              <label className="field">
                <span>Стартовый экран <em>открывается первым в приложении</em></span>
                <select className="select-input" value={project.startScreenId} onChange={(event) => setStartScreen(event.target.value)}>
                  {project.screens.map((screen) => <option key={screen.id} value={screen.id}>{screen.type === 'window' ? 'Окно' : 'Экран'}: {screen.name}</option>)}
                </select>
              </label>
            </div>

            <div className="pc-npm">
              <h5><Package size={13} /> npm-библиотеки проекта <span className="meta-count">{npmResolution.dependencies.length}</span></h5>
              <ul className="pc-npm-list">
                {npmResolution.entries.map((entry) => (
                  <li key={entry.name}>
                    <code>{entry.name}</code>
                    <span className="pc-npm-version">{entry.version}</span>
                    {entry.importPath && entry.importPath !== entry.name ? <small>импорт: {entry.importPath}</small> : null}
                    <small>{entry.source}</small>
                    {entry.source === 'пакет проекта' ? (
                      <button type="button" className="btn btn-ghost btn-xs" onClick={() => removeNpmPackage(entry.name)} title="Убрать пакет из проекта"><Trash2 size={12} /></button>
                    ) : null}
                  </li>
                ))}
              </ul>
              {npmResolution.errors.length ? (
                <div className="field-error" role="alert"><AlertTriangle size={13} /> {npmResolution.errors.map((message) => <span key={message}>{message}</span>)}</div>
              ) : null}
              {npmError ? <p className="field-error" role="alert"><AlertTriangle size={13} /> {npmError}</p> : null}
              <div className="pc-npm-add">
                <input className="text-input mono" value={npmName} onChange={(event) => setNpmName(event.target.value)} placeholder="имя пакета, например lucide-react" aria-label="Имя npm-пакета" spellCheck={false} />
                <input className="text-input mono" value={npmVersion} onChange={(event) => setNpmVersion(event.target.value)} placeholder="версия, например ^0.460.0" aria-label="Версия npm-пакета" spellCheck={false} />
                <input className="text-input mono" value={npmImport} onChange={(event) => setNpmImport(event.target.value)} placeholder="импорт (необязательно), например lucide-react/dist/style.css" aria-label="Путь импорта" spellCheck={false} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={addNpmPackage}><Plus size={13} /> Добавить</button>
              </div>
              <p className="side-hint">Ядро проекта ({CORE_NPM_PACKAGES.map((item) => item.name).join(', ')}) и пакеты подключённых библиотек добавляются автоматически. Ваши пакеты попадают в <code>package.json</code> сгенерированного приложения и ставятся через <code>npm install</code> при сборке, а в <code>src/main.tsx</code> добавляются импорты побочного действия (<code>import '…'</code>) — подходит для CSS и глобальных библиотек. Произвольный код в сгенерированное приложение не вставляется, предпросмотр Studio npm-пакеты не загружает.</p>
            </div>

            <div className="pc-screens">
              <h5>Экраны и окна <span className="meta-count">{project.screens.length}</span></h5>
              <ul className="pc-screen-list">
                {project.screens.map((screen) => (
                  <li key={screen.id} className={screen.id === activeScreenId ? 'is-active' : ''}>
                    <span className="pc-screen-type">{screen.type === 'window' ? 'Окно' : 'Экран'}</span>
                    <span className="pc-screen-name">{screen.name}</span>
                    <small>{screen.nodes.length} комп.</small>
                    {screen.id === project.startScreenId ? <Badge tone="accent">старт</Badge> : null}
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setActiveScreen(screen.id); setUI({ projectCenterOpen: false }); }}>Открыть</button>
                    {screen.id !== project.startScreenId ? <button type="button" className="btn btn-ghost btn-xs" onClick={() => setStartScreen(screen.id)}>Сделать стартовым</button> : null}
                  </li>
                ))}
              </ul>
            </div>

            <div className="pc-stats">
              <span><strong>{stats.screens}</strong> экранов</span>
              <span><strong>{stats.nodes}</strong> компонентов</span>
              <span><strong>{stats.rules}</strong> правил логики</span>
              <span><strong>{stats.variables}</strong> переменных</span>
              <span><strong>{stats.resources}</strong> ресурсов</span>
              <span><strong>{stats.extensions}</strong> расширений</span>
            </div>
            <p className="side-hint">Идентификатор приложения <code>{project.id}</code> и дата создания {new Date(project.createdAt).toLocaleString('ru-RU')} не меняются при переименовании. Формат проекта: Tauri Studio {project.version}.</p>
          </section>
        </div>
      </div>
    </Modal>
  );
}
