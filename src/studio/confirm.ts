import { isTauri } from '@tauri-apps/api/core';

export interface ConfirmDialogOptions {
  title?: string;
  okLabel?: string;
  cancelLabel?: string;
  kind?: 'info' | 'warning' | 'error';
}

/**
 * Спрашивает подтверждение действия и всегда возвращает Promise<boolean>.
 *
 * В настольной версии плагин dialog подменяет window.confirm асинхронной
 * функцией, возвращающей Promise. Синхронная проверка `if (!window.confirm(...))`
 * такой Promise не ждёт (Promise всегда истинный), поэтому подтверждение
 * показывалось одновременно со следующим диалогом. Здесь используется
 * нативный dialog.confirm с await; в браузере — обычный window.confirm.
 */
export async function confirmDialog(message: string, options: ConfirmDialogOptions = {}): Promise<boolean> {
  if (!isTauri()) return window.confirm(message);
  try {
    const dialog = await import('@tauri-apps/plugin-dialog');
    return await dialog.confirm(message, {
      title: options.title ?? 'Tauri Studio',
      kind: options.kind ?? 'warning',
      okLabel: options.okLabel ?? 'Продолжить',
      cancelLabel: options.cancelLabel ?? 'Отмена',
    });
  } catch {
    // Если нативный диалог недоступен, действие не подтверждено — безопаснее отменить его.
    return false;
  }
}
