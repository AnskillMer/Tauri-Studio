import { AlertTriangle, CheckCircle2, Download, Info, Loader2, RefreshCw } from 'lucide-react';
import { Modal } from './ui';
import type { UpdaterState } from '../useUpdater';
import { formatDownloadProgress, formatUpdateDate, notesToBlocks, parseUpdateNotes } from '../updateNotes';
import { APP_RELEASES_URL, APP_VERSION } from '../meta';

function NotesSection({ title, text }: { title: string; text: string }) {
  const blocks = notesToBlocks(text);
  if (blocks.length === 0) return null;
  return (
    <section className="update-notes-section" lang={title === 'English' ? 'en' : 'ru'}>
      <h4>{title}</h4>
      {blocks.map((block, index) =>
        block.kind === 'heading' ? (
          <h5 key={index}>{block.text}</h5>
        ) : block.kind === 'bullet' ? (
          <div key={index} className="update-note-bullet">{block.text}</div>
        ) : (
          <p key={index}>{block.text}</p>
        ),
      )}
    </section>
  );
}

export default function UpdateModal({
  state,
  onCheck,
  onInstall,
  onClose,
}: {
  state: UpdaterState;
  onCheck: () => void;
  onInstall: () => void;
  onClose: () => void;
}) {
  const status = state.status;
  const info = state.info;
  const progress = state.progress;
  const checking = status === 'checking';
  const installing = status === 'installing';
  const busy = checking || installing;
  const notes = parseUpdateNotes(info?.body);
  const hasNotes = Boolean(notes.ru || notes.en || notes.other);
  const dateLabel = formatUpdateDate(info?.date);
  const canClose = !installing;
  const close = canClose ? onClose : undefined;

  return (
    <Modal
      title="Обновления Tauri Studio"
      subtitle="Автопроверка и установка новых версий из GitHub Releases"
      icon={<RefreshCw size={17} />}
      size="md"
      className="update-modal"
      onClose={close}
      footer={
        <div className="update-foot">
          <button type="button" className="btn btn-ghost" onClick={onCheck} disabled={busy}>
            <RefreshCw size={13} /> Проверить снова
          </button>
          <div className="modal-foot-actions">
            {status === 'available' ? (
              <>
                <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Позже</button>
                <button type="button" className="btn btn-primary" onClick={onInstall}>
                  <Download size={14} /> Установить и перезапустить
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-primary" onClick={onClose} disabled={installing}>Закрыть</button>
            )}
          </div>
        </div>
      }
    >
      <div className="update-body" data-update-status={status}>
        {(status === 'idle' || checking) && (
          <div className="update-status">
            <Loader2 size={18} className="update-spin" />
            <div>
              <strong>Проверяем GitHub Releases…</strong>
              <small>Последний релиз и файл обновления для вашей платформы.</small>
            </div>
          </div>
        )}

        {status === 'desktop-only' && (
          <div className="update-status">
            <Info size={18} />
            <div>
              <strong>Доступно только в настольной версии</strong>
              <small>
                В браузере автообновление не работает. Установите Tauri Studio из раздела релизов{' '}
                <code>{APP_RELEASES_URL}</code> — настольное приложение само проверит обновления при запуске.
              </small>
            </div>
          </div>
        )}

        {status === 'up-to-date' && (
          <div className="update-status is-ok">
            <CheckCircle2 size={18} />
            <div>
              <strong>У вас последняя версия — {state.currentVersion || APP_VERSION}</strong>
              <small>При следующем запуске Tauri Studio снова проверит GitHub Releases.</small>
            </div>
          </div>
        )}

        {status === 'available' && info && (
          <>
            <div className="update-status is-available">
              <Download size={18} />
              <div>
                <strong>Доступно обновление {info.version}</strong>
                <small>
                  Установлена версия {info.currentVersion}.{dateLabel ? ` Обновление опубликовано ${dateLabel}.` : ''} После установки приложение перезапустится.
                </small>
              </div>
            </div>
            {hasNotes ? (
              <div className="update-notes">
                <NotesSection title="Русский" text={notes.ru} />
                <NotesSection title="English" text={notes.en} />
                <NotesSection title="Заметки релиза" text={notes.other} />
              </div>
            ) : (
              <p className="update-empty-notes">Заметки к релизу не опубликованы.</p>
            )}
          </>
        )}

        {installing && (
          <div className="update-install">
            <div className="update-status">
              <Loader2 size={18} className="update-spin" />
              <div>
                <strong>
                  {progress?.phase === 'relaunching'
                    ? 'Перезапуск приложения…'
                    : progress?.phase === 'installing'
                      ? 'Установка обновления…'
                      : `Загрузка обновления ${info?.version ?? ''}…`}
                </strong>
                <small>
                  {progress?.phase === 'downloading'
                    ? formatDownloadProgress(progress.downloaded, progress.total, progress.percent)
                    : progress?.phase === 'installing'
                      ? 'Пакет загружен и устанавливается. Не закрывайте приложение.'
                      : 'Tauri Studio сейчас откроется заново.'}
                </small>
              </div>
            </div>
            <div
              className={`update-progress ${progress?.percent === null || progress?.percent === undefined ? 'is-indeterminate' : ''}`}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress?.percent ?? undefined}
            >
              <span style={{ width: `${progress?.percent ?? 35}%` }} />
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="update-status is-error">
            <AlertTriangle size={18} />
            <div>
              <strong>Не удалось обновить приложение</strong>
              <small>{state.message || 'Неизвестная ошибка обновления.'}</small>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
