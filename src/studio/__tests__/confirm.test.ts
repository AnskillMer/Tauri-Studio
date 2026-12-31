import { afterEach, describe, expect, it, vi } from 'vitest';

const nativeConfirm = vi.fn();

vi.mock('@tauri-apps/plugin-dialog', () => ({
  confirm: (...args: unknown[]) => nativeConfirm(...args),
}));

import { confirmDialog } from '../confirm';

afterEach(() => {
  vi.unstubAllGlobals();
  nativeConfirm.mockReset();
});

describe('confirmDialog', () => {
  it('в браузере использует синхронный window.confirm и возвращает его результат', async () => {
    const browserConfirm = vi.fn(() => false);
    vi.stubGlobal('isTauri', false);
    vi.stubGlobal('window', { confirm: browserConfirm });
    expect(await confirmDialog('Удалить?')).toBe(false);
    expect(browserConfirm).toHaveBeenCalledWith('Удалить?');
    expect(nativeConfirm).not.toHaveBeenCalled();
  });

  it('в Tauri ждёт нативный асинхронный dialog.confirm и возвращает false при отмене', async () => {
    vi.stubGlobal('isTauri', true);
    nativeConfirm.mockResolvedValue(false);
    const answer = await confirmDialog('Открыть другую папку?', { title: 'Несохранённые изменения', okLabel: 'Открыть папку' });
    expect(answer).toBe(false);
    expect(nativeConfirm).toHaveBeenCalledWith('Открыть другую папку?', {
      title: 'Несохранённые изменения',
      kind: 'warning',
      okLabel: 'Открыть папку',
      cancelLabel: 'Отмена',
    });
  });

  it('в Tauri возвращает true только после подтверждения и не подтверждает при ошибке диалога', async () => {
    vi.stubGlobal('isTauri', true);
    nativeConfirm.mockResolvedValueOnce(true);
    expect(await confirmDialog('Продолжить?')).toBe(true);
    nativeConfirm.mockRejectedValueOnce(new Error('нет разрешения'));
    expect(await confirmDialog('Продолжить?')).toBe(false);
  });
});
