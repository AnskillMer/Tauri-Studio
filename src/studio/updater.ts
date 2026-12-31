/**
 * Автообновление Tauri Studio из GitHub Releases.
 * Работает только в настольной оболочке Tauri: плагин updater проверяет
 * latest.json последнего релиза, скачивает подписанный пакет и устанавливает его.
 */
import { isTauri } from '@tauri-apps/api/core';
import { getVersion } from '@tauri-apps/api/app';
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { APP_VERSION } from './meta';
import { humanizeUpdateError } from './updateNotes';

export interface UpdateInfo {
  currentVersion: string;
  version: string;
  date?: string;
  body?: string;
}

export type CheckOutcome =
  | { status: 'desktop-only' }
  | { status: 'up-to-date'; currentVersion: string }
  | { status: 'available'; info: UpdateInfo }
  | { status: 'error'; message: string };

export interface InstallProgress {
  phase: 'downloading' | 'installing' | 'relaunching';
  downloaded: number;
  total: number | null;
  percent: number | null;
}

let pendingUpdate: Update | null = null;

/** Доступно ли автообновление в текущей среде (только настольное приложение Tauri). */
export function updatesSupported(): boolean {
  return isTauri();
}

async function currentAppVersion(): Promise<string> {
  try {
    return await getVersion();
  } catch {
    return APP_VERSION;
  }
}

/** Проверяет последний релиз на GitHub. В браузере честно возвращает `desktop-only`. */
export async function checkForUpdates(): Promise<CheckOutcome> {
  if (!isTauri()) return { status: 'desktop-only' };
  if (pendingUpdate) {
    try {
      await pendingUpdate.close();
    } catch {
      /* ресурс мог быть уже освобождён */
    }
    pendingUpdate = null;
  }
  try {
    const update = await check({ timeout: 20000 });
    if (!update) return { status: 'up-to-date', currentVersion: await currentAppVersion() };
    pendingUpdate = update;
    return {
      status: 'available',
      info: {
        currentVersion: update.currentVersion,
        version: update.version,
        date: update.date,
        body: update.body,
      },
    };
  } catch (error) {
    return { status: 'error', message: humanizeUpdateError(error) };
  }
}

/**
 * Скачивает и устанавливает найденное обновление, затем перезапускает приложение.
 * На Windows установщик NSIS сам перезапускает приложение (режим passive);
 * на Linux после установки вызывается relaunch из плагина process.
 */
export async function installPendingUpdate(onProgress: (progress: InstallProgress) => void): Promise<void> {
  const update = pendingUpdate;
  if (!update) throw new Error('Обновление ещё не найдено. Нажмите «Проверить снова».');
  let downloaded = 0;
  let total: number | null = null;
  onProgress({ phase: 'downloading', downloaded: 0, total: null, percent: null });
  await update.downloadAndInstall((event) => {
    if (event.event === 'Started') {
      downloaded = 0;
      total = event.data.contentLength ?? null;
      onProgress({ phase: 'downloading', downloaded, total, percent: total ? 0 : null });
    } else if (event.event === 'Progress') {
      downloaded += event.data.chunkLength;
      onProgress({
        phase: 'downloading',
        downloaded,
        total,
        percent: total ? Math.min(100, Math.round((downloaded / total) * 100)) : null,
      });
    } else {
      onProgress({ phase: 'installing', downloaded, total, percent: 100 });
    }
  });
  try {
    await update.close();
  } catch {
    /* ресурс уже освобождён после установки */
  }
  pendingUpdate = null;
  onProgress({ phase: 'relaunching', downloaded, total, percent: 100 });
  await relaunch();
}
