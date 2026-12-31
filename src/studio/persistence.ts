/**
 * Persistence adapters. The IDE works in a regular browser (File System Access
 * API / download + file input) and in the Tauri desktop shell (native dialog
 * plugin + Rust file commands). Passwords and signing secrets never come here.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import { normalizeProject, type Project } from './model';
import { joinFolderPath, pickProjectFileFromFolder, PROJECT_FILE_SUFFIX } from './folderProject';

const AUTOSAVE_KEY = 'tauri-studio.autosave.v1';
const WORKSPACE_KEY = 'tauri-studio.workspace.v1';
const LAYOUT_KEY = 'tauri-studio.layout.v1';
const FILE_HANDLE_KEY = 'tauri-studio.file-handle.v1';
const MAX_AUTOSAVE_BYTES = 4_500_000;

export interface LayoutState {
  leftOpen: boolean;
  rightOpen: boolean;
  bottomOpen: boolean;
  leftWidth: number;
  rightWidth: number;
  bottomHeight: number;
}

/** Panel sizes and visibility remembered between launches (when enabled in settings). */
export function loadLayoutState(): Partial<LayoutState> | null {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: Partial<LayoutState> = {};
    if (typeof parsed.leftOpen === 'boolean') result.leftOpen = parsed.leftOpen;
    if (typeof parsed.rightOpen === 'boolean') result.rightOpen = parsed.rightOpen;
    if (typeof parsed.bottomOpen === 'boolean') result.bottomOpen = parsed.bottomOpen;
    if (typeof parsed.leftWidth === 'number' && Number.isFinite(parsed.leftWidth)) result.leftWidth = parsed.leftWidth;
    if (typeof parsed.rightWidth === 'number' && Number.isFinite(parsed.rightWidth)) result.rightWidth = parsed.rightWidth;
    if (typeof parsed.bottomHeight === 'number' && Number.isFinite(parsed.bottomHeight)) result.bottomHeight = parsed.bottomHeight;
    return result;
  } catch {
    return null;
  }
}

export function saveLayoutState(layout: LayoutState): void {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // Layout memory is a convenience; the IDE keeps working without it.
  }
}

export interface AutosaveEnvelope {
  savedAt: string;
  project: Project;
  activeScreenId: string;
  selectedIds: string[];
}

export interface RecentProject {
  name: string;
  fileName: string;
  savedAt: string;
  path?: string;
}

export interface WorkspacePreferences {
  theme: 'dark' | 'light';
  density: 'comfortable' | 'compact';
  favorites: string[];
  recentComponents: string[];
  recentProjects: RecentProject[];
}

export const DEFAULT_PREFERENCES: WorkspacePreferences = {
  theme: 'dark',
  density: 'comfortable',
  favorites: [],
  recentComponents: [],
  recentProjects: [],
};

export function loadPreferences(): WorkspacePreferences {
  try {
    const raw = localStorage.getItem(WORKSPACE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<WorkspacePreferences>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      density: parsed.density === 'compact' ? 'compact' : 'comfortable',
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites.filter((item): item is string => typeof item === 'string') : [],
      recentComponents: Array.isArray(parsed.recentComponents) ? parsed.recentComponents.filter((item): item is string => typeof item === 'string').slice(0, 12) : [],
      recentProjects: Array.isArray(parsed.recentProjects)
        ? parsed.recentProjects.filter((item): item is RecentProject => Boolean(item) && typeof item.name === 'string' && typeof item.fileName === 'string')
        : [],
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(preferences: WorkspacePreferences): void {
  try {
    localStorage.setItem(WORKSPACE_KEY, JSON.stringify(preferences));
  } catch {
    // Storage might be unavailable (private mode / quota). The IDE remains usable.
  }
}

export function loadAutosave(): AutosaveEnvelope | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AutosaveEnvelope>;
    if (!parsed.project) return null;
    const project = normalizeProject(parsed.project);
    return {
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      project,
      activeScreenId: typeof parsed.activeScreenId === 'string' && project.screens.some((screen) => screen.id === parsed.activeScreenId) ? parsed.activeScreenId : project.startScreenId,
      selectedIds: Array.isArray(parsed.selectedIds) ? parsed.selectedIds.filter((id): id is string => typeof id === 'string') : [],
    };
  } catch {
    return null;
  }
}

export function writeAutosave(envelope: AutosaveEnvelope, maxBytes = MAX_AUTOSAVE_BYTES): boolean {
  try {
    const payload = JSON.stringify(envelope);
    // Keep the latest valid autosave if embedded resources make the project too large.
    const limit = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : MAX_AUTOSAVE_BYTES;
    if (payload.length > limit) return false;
    localStorage.setItem(AUTOSAVE_KEY, payload);
    return true;
  } catch {
    return false;
  }
}

export function clearAutosave(): void {
  try {
    localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    // ignore
  }
}

export interface SaveResult {
  fileName: string;
  path?: string;
  method: 'tauri' | 'fs-access' | 'download';
  needsPermission?: boolean;
  handleKey?: string;
}

interface FilePickerWindow extends Window {
  showSaveFilePicker?: (options: Record<string, unknown>) => Promise<FileSystemFileHandleLike>;
  showOpenFilePicker?: (options: Record<string, unknown>) => Promise<FileSystemFileHandleLike[]>;
  showDirectoryPicker?: (options?: Record<string, unknown>) => Promise<FileSystemDirectoryHandleLike>;
}

interface FileSystemDirectoryHandleLike {
  name: string;
  entries: () => AsyncIterable<[string, { kind: 'file' | 'directory' }]>;
  getFileHandle: (name: string) => Promise<FileSystemFileHandleLike>;
}

interface FileSystemFileHandleLike {
  name: string;
  createWritable: () => Promise<{ write: (data: string | Blob) => Promise<void>; close: () => Promise<void> }>;
  getFile: () => Promise<File>;
}

const fileHandleCache = new Map<string, FileSystemFileHandleLike>();

function safeFileName(name: string): string {
  const cleaned = name.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 80);
  return cleaned || 'tauri-app';
}

function projectFileName(project: Project): string {
  return `${safeFileName(project.name)}.tauri-studio.json`;
}

function downloadBlob(content: string, fileName: string, mime = 'application/json'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Save the project using the best available mechanism for the current shell. */
export async function saveProjectFile(project: Project, options: { saveAs?: boolean; handleKey?: string } = {}): Promise<SaveResult> {
  const contents = JSON.stringify(project, null, 2);
  const defaultName = projectFileName(project);

  if (isTauri()) {
    const dialog = await import('@tauri-apps/plugin-dialog');
    let path = options.saveAs ? null : options.handleKey ?? null;
    if (!path) {
      path = await dialog.save({
        title: options.saveAs ? 'Сохранить копию проекта' : 'Сохранить проект Tauri Studio',
        defaultPath: defaultName,
        filters: [{ name: 'Tauri Studio Project', extensions: ['json'] }],
      });
    }
    if (!path) throw new Error('Сохранение отменено пользователем');
    const finalPath = path.endsWith('.json') ? path : `${path}.tauri-studio.json`;
    await invoke('write_text_file', { path: finalPath, contents });
    return { fileName: finalPath.split(/[\\/]/).pop() || defaultName, path: finalPath, method: 'tauri', handleKey: finalPath };
  }

  const picker = (window as FilePickerWindow).showSaveFilePicker;
  if (typeof picker === 'function') {
    try {
      let handle = !options.saveAs && options.handleKey ? fileHandleCache.get(options.handleKey) : undefined;
      if (!handle) {
        handle = await picker.call(window, {
          suggestedName: defaultName,
          types: [{ description: 'Tauri Studio Project', accept: { 'application/json': ['.json'] } }],
        });
        const key = `fs:${handle.name}:${Date.now()}`;
        fileHandleCache.set(key, handle);
        const writable = await handle.createWritable();
        await writable.write(contents);
        await writable.close();
        return { fileName: handle.name, method: 'fs-access', handleKey: key };
      }
      const writable = await handle.createWritable();
      await writable.write(contents);
      await writable.close();
      return { fileName: handle.name, method: 'fs-access', handleKey: options.handleKey };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw new Error('Сохранение отменено пользователем');
      // Permission denied / API failure: fall back to a normal download.
    }
  }

  downloadBlob(contents, defaultName);
  return { fileName: defaultName, method: 'download' };
}

export interface OpenedProjectFile {
  project: Project;
  fileName: string;
  path?: string;
  handleKey?: string;
}

/** Open and validate a project file using native dialog, FS Access API or <input type=file>. */
export async function openProjectFile(): Promise<OpenedProjectFile | null> {
  if (isTauri()) {
    const dialog = await import('@tauri-apps/plugin-dialog');
    const selected = await dialog.open({
      title: 'Открыть проект Tauri Studio',
      multiple: false,
      directory: false,
      filters: [{ name: 'Tauri Studio Project', extensions: ['json'] }],
    });
    if (!selected || Array.isArray(selected)) return null;
    const contents = await invoke<string>('read_text_file', { path: selected });
    const project = normalizeProject(JSON.parse(contents));
    return { project, fileName: selected.split(/[\\/]/).pop() || projectFileName(project), path: selected, handleKey: selected };
  }

  const picker = (window as FilePickerWindow).showOpenFilePicker;
  if (typeof picker === 'function') {
    try {
      const [handle] = await picker.call(window, {
        multiple: false,
        types: [{ description: 'Tauri Studio Project', accept: { 'application/json': ['.json'] } }],
      });
      const file = await handle.getFile();
      const project = normalizeProject(JSON.parse(await file.text()));
      const key = `fs:${handle.name}:${Date.now()}`;
      fileHandleCache.set(key, handle);
      return { project, fileName: handle.name, handleKey: key };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return null;
      throw error;
    }
  }

  return new Promise<OpenedProjectFile | null>((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    document.body.appendChild(input);
    let settled = false;
    const cleanup = () => {
      window.removeEventListener('focus', onFocus);
      input.remove();
    };
    const onFocus = () => {
      window.setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) {
          settled = true;
          cleanup();
          resolve(null);
        }
      }, 350);
    };
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      settled = true;
      cleanup();
      try {
        const project = normalizeProject(JSON.parse(await file.text()));
        resolve({ project, fileName: file.name });
      } catch (error) {
        reject(error);
      }
    });
    window.addEventListener('focus', onFocus);
    input.click();
  });
}

export interface CreatedProjectFolder {
  folderPath: string;
  filePath: string;
  fileName: string;
}

/**
 * Открывает проект из папки: в корне папки ищется файл `*.tauri-studio.json`.
 * В настольной версии используется нативный диалог выбора папки, в браузере — File System Access API.
 */
export async function openProjectFolder(): Promise<OpenedProjectFile | null> {
  if (isTauri()) {
    const dialog = await import('@tauri-apps/plugin-dialog');
    const selected = await dialog.open({
      title: 'Открыть папку проекта Tauri Studio',
      multiple: false,
      directory: true,
    });
    if (!selected || Array.isArray(selected)) return null;
    const names = await invoke<string[]>('list_project_folder', { folder: selected });
    const folderName = selected.split(/[\\/]/).filter(Boolean).pop() || '';
    const fileName = pickProjectFileFromFolder(names, folderName);
    if (!fileName) {
      throw new Error(`В папке ${selected} нет файла проекта *${PROJECT_FILE_SUFFIX}. Сохраните проект в эту папку или создайте папку проекта в Tauri Studio.`);
    }
    const filePath = joinFolderPath(selected, fileName);
    const contents = await invoke<string>('read_text_file', { path: filePath });
    const project = normalizeProject(JSON.parse(contents));
    return { project, fileName, path: filePath, handleKey: filePath };
  }

  const picker = (window as FilePickerWindow).showDirectoryPicker;
  if (typeof picker !== 'function') {
    throw new Error('Этот браузер не умеет открывать папки. Откройте файл проекта *.tauri-studio.json или используйте настольную версию Tauri Studio.');
  }
  try {
    const directory = await picker.call(window, { mode: 'readwrite' });
    const names: string[] = [];
    for await (const [name, handle] of directory.entries()) {
      if (handle.kind === 'file' && name.toLowerCase().endsWith(PROJECT_FILE_SUFFIX)) names.push(name);
    }
    const fileName = pickProjectFileFromFolder(names, directory.name);
    if (!fileName) throw new Error(`В папке «${directory.name}» нет файла проекта *${PROJECT_FILE_SUFFIX}.`);
    const fileHandle = await directory.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    const project = normalizeProject(JSON.parse(await file.text()));
    const key = `fs:${fileName}:${Date.now()}`;
    fileHandleCache.set(key, fileHandle);
    return { project, fileName, handleKey: key };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}

/**
 * Создаёт папку проекта внутри выбранного каталога и сохраняет в неё файл `*.tauri-studio.json`.
 * Доступно только в настольной версии: браузер не может создавать папки на диске.
 */
export async function createProjectFolderProject(project: Project, folderName: string): Promise<CreatedProjectFolder> {
  if (!isTauri()) {
    throw new Error('Создание папки проекта доступно только в настольной версии Tauri Studio. В браузере проект можно сохранить только в файл.');
  }
  const dialog = await import('@tauri-apps/plugin-dialog');
  const parent = await dialog.open({
    title: 'Выберите папку, в которой создать папку проекта',
    multiple: false,
    directory: true,
  });
  if (!parent || Array.isArray(parent)) throw new Error('Создание папки отменено пользователем');
  const folderPath = await invoke<string>('create_project_folder', { parent, name: folderName });
  const fileName = projectFileName(project);
  const filePath = joinFolderPath(folderPath, fileName);
  await invoke('write_text_file', { path: filePath, contents: JSON.stringify(project, null, 2) });
  return { folderPath, filePath, fileName };
}

/** Ask the browser to keep an exported file (used for TSX, JSON and build reports). */
export function downloadTextFile(content: string, fileName: string, mime = 'text/plain'): void {
  downloadBlob(content, fileName, mime);
}

export async function sha256Hex(contents: string): Promise<string> {
  if (isTauri()) {
    try {
      return await invoke<string>('project_sha256', { contents });
    } catch {
      // Fall through to Web Crypto.
    }
  }
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contents));
  return Array.from(new Uint8Array(bytes)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function rememberRecentProject(preferences: WorkspacePreferences, recent: RecentProject, limit = 8): WorkspacePreferences {
  const max = Number.isFinite(limit) ? Math.min(30, Math.max(1, Math.round(limit))) : 8;
  const next = [recent, ...preferences.recentProjects.filter((item) => item.fileName !== recent.fileName || item.path !== recent.path)].slice(0, max);
  return { ...preferences, recentProjects: next };
}

export function isNativeShell(): boolean {
  return isTauri();
}
