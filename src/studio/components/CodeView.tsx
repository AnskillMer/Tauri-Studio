import React, { useEffect, useMemo, useRef, useState } from 'react';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import {
  Braces,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileCode2,
  FileJson2,
  Paintbrush,
  RotateCcw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { ProjectValidationError, describeProjectError, normalizeProject } from '../model';
import { generateReactSource, generateRuntimeSource } from '../generator';
import { downloadTextFile } from '../persistence';
import { useStudio, type CodeTab } from '../store';

/* ----------------------------- Monaco workers ----------------------------- */

type MonacoEnvironmentLike = { getWorker: (moduleId: string, label: string) => Worker };

(globalThis as unknown as { MonacoEnvironment?: MonacoEnvironmentLike }).MonacoEnvironment = {
  getWorker(_moduleId, label) {
    if (label === 'json') return new jsonWorker();
    if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker();
    if (label === 'typescript' || label === 'javascript') return new tsWorker();
    return new editorWorker();
  },
};

// Use the locally bundled monaco-editor instead of downloading it from a CDN.
loader.config({ monaco });

// Generated App.tsx imports `react` and `./runtime`, which do not exist in the
// editor's virtual file system. Semantic checks are therefore off, while syntax
// errors (broken braces, invalid JSX and so on) are still highlighted.
monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
  noSemanticValidation: true,
  noSyntaxValidation: false,
});
monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
  jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
  target: monaco.languages.typescript.ScriptTarget.ES2020,
  allowNonTsExtensions: true,
  noLib: true,
});

const EDITOR_OPTIONS: monaco.editor.IStandaloneEditorConstructionOptions = {
  minimap: { enabled: false },
  fontSize: 13,
  lineHeight: 20,
  fontFamily: '"JetBrains Mono", "SF Mono", "Cascadia Code", Consolas, "Liberation Mono", monospace',
  fontLigatures: true,
  scrollBeyondLastLine: false,
  smoothScrolling: true,
  automaticLayout: true,
  tabSize: 2,
  padding: { top: 12, bottom: 12 },
  renderLineHighlight: 'gutter',
  scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10, useShadows: false },
  contextmenu: true,
  fixedOverflowWidgets: true,
};

const TAB_META: Record<CodeTab, { label: string; icon: React.ReactNode }> = {
  tsx: { label: 'React TSX', icon: <FileCode2 size={14} /> },
  json: { label: 'JSON проекта', icon: <FileJson2 size={14} /> },
  css: { label: 'Custom CSS', icon: <Paintbrush size={14} /> },
  runtime: { label: 'Runtime', icon: <ShieldCheck size={14} /> },
};

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path below.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function safeName(name: string): string {
  return name.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 60) || 'app';
}

export default function CodeView() {
  const project = useStudio((state) => state.project);
  const codeTab = useStudio((state) => state.ui.codeTab);
  const theme = useStudio((state) => state.preferences.theme);
  const setUI = useStudio((state) => state.setUI);
  const replaceProject = useStudio((state) => state.replaceProject);
  const updateSettings = useStudio((state) => state.updateSettings);
  const log = useStudio((state) => state.log);
  const appSettings = useStudio((state) => state.appSettings);

  const editorOptions = useMemo<monaco.editor.IStandaloneEditorConstructionOptions>(() => ({
    ...EDITOR_OPTIONS,
    minimap: { enabled: appSettings.codeMinimap },
    fontSize: appSettings.codeFontSize,
    lineHeight: appSettings.codeLineHeight,
    fontLigatures: appSettings.codeLigatures,
    tabSize: Number(appSettings.codeTabSize) || 2,
    wordWrap: appSettings.codeWordWrap ? 'on' : 'off',
    lineNumbers: appSettings.codeLineNumbers as 'on' | 'relative' | 'off',
  }), [appSettings.codeMinimap, appSettings.codeFontSize, appSettings.codeLineHeight, appSettings.codeLigatures, appSettings.codeTabSize, appSettings.codeWordWrap, appSettings.codeLineNumbers]);

  const jsonFromProject = useMemo(() => JSON.stringify(project, null, 2), [project]);
  const tsxSource = useMemo(() => generateReactSource(project, project.target), [project]);
  const runtimeSource = useMemo(() => generateRuntimeSource(), []);
  const cssFromProject = project.settings.customCss;

  const [jsonDraft, setJsonDraft] = useState(jsonFromProject);
  const [jsonDirty, setJsonDirty] = useState(false);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [cssDraft, setCssDraft] = useState(cssFromProject);
  const [cssDirty, setCssDirty] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const jsonEditorRef = useRef<Parameters<OnMount>[0] | null>(null);

  // External changes (canvas edits, undo, opening another project) refresh the
  // JSON draft only when the user has no unapplied edits in the JSON tab.
  useEffect(() => {
    if (!jsonDirty) {
      setJsonDraft(jsonFromProject);
      setJsonError(null);
    }
  }, [jsonFromProject, jsonDirty]);

  // Custom CSS is a project setting, so it can change on undo/redo or project switch.
  useEffect(() => {
    if (!cssDirty) setCssDraft(cssFromProject);
  }, [cssFromProject, cssDirty]);

  useEffect(() => {
    setNotice(null);
  }, [codeTab]);

  const monacoTheme = theme === 'light' ? 'light' : 'vs-dark';

  async function handleCopy(text: string, label: string) {
    const ok = await copyText(text);
    if (ok) {
      setNotice(`${label} скопирован в буфер обмена.`);
      log('info', `${label} скопирован в буфер обмена.`);
    } else {
      setNotice('Браузер запретил доступ к буферу обмена. Скачайте файл или выделите текст вручную.');
      log('warn', 'Не удалось скопировать в буфер обмена.');
    }
  }

  function handleDownload(content: string, fileName: string, mime: string, label: string) {
    downloadTextFile(content, fileName, mime);
    setNotice(`Файл ${fileName} отправлен на скачивание.`);
    log('info', `${label}: файл ${fileName} скачан.`);
  }

  function applyJson() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonDraft);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setJsonError(`Синтаксическая ошибка JSON: ${message}`);
      return;
    }
    try {
      const normalized = normalizeProject(parsed);
      replaceProject(normalized, { markSaved: false });
      setJsonDirty(false);
      setJsonError(null);
      setNotice('JSON проверен и применён к проекту. Несохранённые правки можно отменить кнопкой «Отменить» после первой же операции.');
      log('success', 'Изменения из JSON-редактора применены к проекту.');
    } catch (error) {
      const message = error instanceof ProjectValidationError ? error.message : describeProjectError(error);
      setJsonError(message);
      log('error', `JSON не применён: ${message}`);
    }
  }

  function resetJson() {
    setJsonDraft(jsonFromProject);
    setJsonDirty(false);
    setJsonError(null);
    setNotice('JSON-редактор синхронизирован с текущим проектом.');
  }

  function formatJson() {
    try {
      setJsonDraft(JSON.stringify(JSON.parse(jsonDraft), null, 2));
      setJsonError(null);
    } catch (error) {
      setJsonError(`Синтаксическая ошибка JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  function applyCss() {
    updateSettings({ customCss: cssDraft });
    setCssDirty(false);
    setNotice('Пользовательский CSS сохранён в настройках проекта. Он применяется в предпросмотре и сгенерированном приложении.');
    log('success', 'Пользовательский CSS применён.');
  }

  function resetCss() {
    setCssDraft(cssFromProject);
    setCssDirty(false);
    setNotice('CSS-редактор синхронизирован с настройками проекта.');
  }

  const onJsonMount: OnMount = (editor) => {
    jsonEditorRef.current = editor;
  };

  function focusJsonError() {
    const marker = monaco.editor.getModelMarkers({ owner: 'json' })[0];
    if (!marker || !jsonEditorRef.current) return;
    jsonEditorRef.current.revealLineInCenter(marker.startLineNumber);
    jsonEditorRef.current.setPosition({ lineNumber: marker.startLineNumber, column: marker.startColumn });
    jsonEditorRef.current.focus();
  }

  return (
    <div className="code-view">
      <div className="code-view-head">
        <div className="code-tabs" role="tablist" aria-label="Редактор кода">
          {(Object.keys(TAB_META) as CodeTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={codeTab === tab}
              className={`code-tab ${codeTab === tab ? 'is-active' : ''}`}
              onClick={() => setUI({ codeTab: tab })}
            >
              {TAB_META[tab].icon}
              <span>{TAB_META[tab].label}</span>
              {tab === 'json' && jsonDirty ? <i className="code-tab-dot" title="Есть неприменённые изменения" /> : null}
              {tab === 'css' && cssDirty ? <i className="code-tab-dot" title="Есть неприменённые изменения" /> : null}
            </button>
          ))}
        </div>
        <div className="code-view-actions">
          {codeTab === 'tsx' ? (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleCopy(tsxSource, 'App.tsx')}><Copy size={14} /> Копировать</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleDownload(tsxSource, 'App.tsx', 'text/plain', 'React TSX')}><Download size={14} /> Скачать App.tsx</button>
              <button type="button" className="btn btn-ghost btn-sm" title="Скачать src/runtime.tsx — self-contained runtime, который импортирует App.tsx" onClick={() => handleDownload(runtimeSource, 'runtime.tsx', 'text/plain', 'Runtime')}><Download size={14} /> Скачать runtime.tsx</button>
            </>
          ) : null}
          {codeTab === 'runtime' ? (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleCopy(runtimeSource, 'Runtime')}><Copy size={14} /> Копировать</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleDownload(runtimeSource, 'runtime.tsx', 'text/plain', 'Runtime')}><Download size={14} /> Скачать runtime.tsx</button>
            </>
          ) : null}
          {codeTab === 'json' ? (
            <>
              <button type="button" className="btn btn-ghost btn-sm" title="Отформатировать JSON с отступом 2 пробела" onClick={formatJson}><Braces size={14} /> Форматировать</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={!jsonDirty} onClick={resetJson}><RotateCcw size={14} /> Сбросить</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleCopy(jsonDraft, 'JSON')}><Copy size={14} /> Копировать</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleDownload(jsonFromProject, `${safeName(project.name)}.tauri-studio.json`, 'application/json', 'JSON проекта')}><Download size={14} /> Скачать</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={!jsonDirty} onClick={applyJson}><ShieldCheck size={14} /> Применить JSON</button>
            </>
          ) : null}
          {codeTab === 'css' ? (
            <>
              <button type="button" className="btn btn-ghost btn-sm" disabled={!cssDirty} onClick={resetCss}><RotateCcw size={14} /> Сбросить</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleCopy(cssDraft, 'Custom CSS')}><Copy size={14} /> Копировать</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={!cssDirty} onClick={applyCss}><CheckCircle2 size={14} /> Применить CSS</button>
            </>
          ) : null}
        </div>
      </div>

      {codeTab === 'tsx' ? (
        <div className="code-banner">
          <Code2 size={14} />
          <span>Файл генерируется из живого проекта: компоненты, экраны, переменные и правила логики. Он только для чтения. Для сборки приложения нужны оба файла — <code>App.tsx</code> и <code>runtime.tsx</code>; менеджер сборки подставляет их автоматически.</span>
        </div>
      ) : null}
      {codeTab === 'json' ? (
        <div className="code-banner">
          <FileJson2 size={14} />
          <span>Редактируйте структуру проекта и нажмите «Применить JSON». Перед применением проверяются формат, версия, типы компонентов, ссылки логики и уникальность ID. Применение заменяет текущий документ — автосохранение сохранит его через мгновение.</span>
        </div>
      ) : null}
      {codeTab === 'css' ? (
        <div className="code-banner">
          <Paintbrush size={14} />
          <span>CSS подключается тегом <code>&lt;style&gt;</code> в предпросмотре и сгенерированном приложении. Каждый компонент получает атрибуты <code>data-node-kind</code> (например <code>[data-node-kind="Button"]</code>) и <code>data-node-id</code> — по ним можно точечно переопределять оформление.</span>
        </div>
      ) : null}
      {codeTab === 'runtime' ? (
        <div className="code-banner">
          <ShieldCheck size={14} />
          <span>Файл <code>src/runtime.tsx</code> — самодостаточный runtime предпросмотра и сгенерированного приложения: рендер компонентов, правила логики и выполнение соединённых блоков. Только для чтения; менеджер сборки копирует его автоматически.</span>
        </div>
      ) : null}

      {jsonError ? (
        <div className="code-error" role="alert">
          <TriangleAlert size={15} />
          <div>
            <strong>JSON не применён</strong>
            <span>{jsonError}</span>
          </div>
          {codeTab === 'json' ? <button type="button" className="btn btn-ghost btn-xs" onClick={focusJsonError}>К ошибке</button> : null}
        </div>
      ) : null}
      {notice && !jsonError ? (
        <div className="code-notice" role="status"><CheckCircle2 size={14} /> {notice}</div>
      ) : null}

      <div className="code-editor-wrap">
        {codeTab === 'tsx' ? (
          <Editor
            key="tsx"
            language="typescript"
            path="file:///App.tsx"
            theme={monacoTheme}
            value={tsxSource}
            options={{ ...editorOptions, readOnly: true, domReadOnly: true }}
          />
        ) : null}
        {codeTab === 'runtime' ? (
          <Editor
            key="runtime"
            language="typescript"
            path="file:///runtime.tsx"
            theme={monacoTheme}
            value={runtimeSource}
            options={{ ...editorOptions, readOnly: true, domReadOnly: true }}
          />
        ) : null}
        {codeTab === 'json' ? (
          <Editor
            key="json"
            language="json"
            path="file:///project.tauri-studio.json"
            theme={monacoTheme}
            value={jsonDraft}
            onMount={onJsonMount}
            onChange={(value) => {
              const next = value ?? '';
              setJsonDraft(next);
              setJsonDirty(next !== jsonFromProject);
              setJsonError(null);
              setNotice(null);
            }}
            options={{ ...editorOptions, formatOnPaste: true, formatOnType: false }}
          />
        ) : null}
        {codeTab === 'css' ? (
          <Editor
            key="css"
            language="css"
            path="file:///custom.css"
            theme={monacoTheme}
            value={cssDraft}
            onChange={(value) => {
              const next = value ?? '';
              setCssDraft(next);
              setCssDirty(next !== cssFromProject);
              setNotice(null);
            }}
            options={{ ...editorOptions }}
          />
        ) : null}
      </div>

      <div className="code-status">
        {codeTab === 'tsx' ? (
          <>
            <span><CheckCircle2 size={12} /> Сгенерировано из проекта · {project.screens.length} экран(ов) · {project.logic.length} правил(о)</span>
            <span>src/App.tsx → import {'{ GeneratedApp }'} from './runtime'</span>
          </>
        ) : null}
        {codeTab === 'json' ? (
          <>
            <span className={jsonDirty ? 'is-dirty' : ''}>{jsonDirty ? 'Есть неприменённые изменения' : 'Синхронизировано с проектом'}</span>
            <span>{(jsonDraft.length / 1024).toFixed(1)} КБ · формат {project.format} {project.version}</span>
          </>
        ) : null}
        {codeTab === 'css' ? (
          <>
            <span className={cssDirty ? 'is-dirty' : ''}>{cssDirty ? 'Есть неприменённые изменения' : cssFromProject.trim() ? 'CSS сохранён в проекте' : 'CSS не задан'}</span>
            <span>{cssDraft.split('\n').length} строк</span>
          </>
        ) : null}
        {codeTab === 'runtime' ? (
          <>
            <span><CheckCircle2 size={12} /> Самодостаточный runtime · сгенерирован генератором</span>
            <span>{runtimeSource.split('\n').length} строк</span>
          </>
        ) : null}
      </div>
    </div>
  );
}
