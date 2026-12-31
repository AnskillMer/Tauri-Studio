import { useCallback, useEffect, useRef, useState } from 'react';
import { checkForUpdates, installPendingUpdate, updatesSupported, type InstallProgress, type UpdateInfo } from './updater';
import { humanizeUpdateError } from './updateNotes';

export type UpdateStatus = 'idle' | 'checking' | 'up-to-date' | 'available' | 'installing' | 'error' | 'desktop-only';

export interface UpdaterState {
  status: UpdateStatus;
  info: UpdateInfo | null;
  currentVersion: string;
  message: string | null;
  progress: InstallProgress | null;
}

const INITIAL_STATE: UpdaterState = {
  status: 'idle',
  info: null,
  currentVersion: '',
  message: null,
  progress: null,
};

/**
 * Состояние автообновления для оболочки IDE.
 * При запуске настольной версии один раз тихо проверяет GitHub Releases;
 * ручная проверка показывает результат или ошибку в окне обновлений.
 */
export function useUpdater() {
  const [state, setState] = useState<UpdaterState>(INITIAL_STATE);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const check = useCallback(async (manual: boolean) => {
    if (busyRef.current) return;
    if (!updatesSupported()) {
      if (manual) setState((s) => ({ ...s, status: 'desktop-only', message: null, progress: null }));
      return;
    }
    busyRef.current = true;
    setState((s) => ({ ...s, status: 'checking', message: null, progress: null }));
    const result = await checkForUpdates();
    busyRef.current = false;
    if (!mountedRef.current) return;
    if (result.status === 'available') {
      setState({ status: 'available', info: result.info, currentVersion: result.info.currentVersion, message: null, progress: null });
      return;
    }
    if (result.status === 'up-to-date') {
      setState({ status: 'up-to-date', info: null, currentVersion: result.currentVersion, message: null, progress: null });
      return;
    }
    if (result.status === 'error') {
      // Тихая автопроверка при запуске не должна беспокоить ошибками сети.
      if (manual) setState((s) => ({ ...s, status: 'error', message: result.message, progress: null }));
      else setState((s) => (s.status === 'checking' ? { ...s, status: 'idle', message: null, progress: null } : s));
      return;
    }
    setState((s) => ({ ...s, status: 'desktop-only', message: null, progress: null }));
  }, []);

  const install = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setState((s) => ({
      ...s,
      status: 'installing',
      message: null,
      progress: { phase: 'downloading', downloaded: 0, total: null, percent: null },
    }));
    try {
      await installPendingUpdate((progress) => {
        if (mountedRef.current) setState((s) => ({ ...s, status: 'installing', progress }));
      });
    } catch (error) {
      if (mountedRef.current) {
        setState((s) => ({ ...s, status: 'error', message: humanizeUpdateError(error), progress: null }));
      }
    } finally {
      busyRef.current = false;
    }
  }, []);

  // Тихая автопроверка при запуске настольного приложения.
  useEffect(() => {
    if (!updatesSupported()) return;
    const timer = window.setTimeout(() => {
      void check(false);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [check]);

  return { state, check, install };
}
