import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Info,
  Monitor,
  Play,
  RotateCcw,
  Smartphone,
  Terminal,
  Trash2,
} from 'lucide-react';
import { deviceSize, type DeviceTarget } from '../model';
import { GeneratedApp } from '../../runtime/generatedRuntime';
import { useStudio } from '../store';
import { Modal, Segmented } from './ui';

interface RuntimeLogItem {
  id: number;
  time: string;
  message: string;
}

/**
 * Live preview of the current project. Renders the exact same `GeneratedApp`
 * runtime that is written into generated applications, so rules, variables,
 * navigation and custom CSS behave identically to the built app.
 */
export function PreviewStage({
  device,
  runKey = 0,
  onRuntimeEvent,
}: {
  device?: DeviceTarget;
  runKey?: number;
  onRuntimeEvent?: (message: string) => void;
}) {
  const project = useStudio((state) => state.project);
  const previewMaxScale = useStudio((state) => state.appSettings.previewMaxScale);
  const previewScaleBadge = useStudio((state) => state.appSettings.previewScaleBadge);
  const target = device ?? project.target;
  const { width, height } = deviceSize(project, target);
  const hostRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  const measure = useCallback(() => {
    const host = hostRef.current;
    if (!host) return;
    const styles = window.getComputedStyle(host);
    const padX = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
    const padY = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
    const availableW = Math.max(120, host.clientWidth - padX);
    const availableH = host.clientHeight > 160 ? host.clientHeight - padY : Number.POSITIVE_INFINITY;
    const maxScale = Math.max(0.5, previewMaxScale / 100);
    const next = Math.min(availableW / width, availableH / height, maxScale);
    setScale(Math.max(0.2, Math.round(next * 1000) / 1000));
  }, [height, previewMaxScale, width]);

  useEffect(() => {
    measure();
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const scaledWidth = Math.round(width * scale);
  const scaledHeight = Math.round(height * scale);

  return (
    <div ref={hostRef} className={`preview-stage-host ${target === 'mobile' ? 'is-mobile' : ''}`}>
      <div className="preview-stage-sizer" style={{ width: scaledWidth, height: scaledHeight }}>
        <div
          className={`preview-frame ${target === 'mobile' ? 'is-mobile' : 'is-desktop'}`}
          style={{ width, height, transform: `scale(${scale})` }}
        >
          <GeneratedApp key={`${runKey}-${target}-${project.id}`} project={project} device={target} onRuntimeEvent={onRuntimeEvent} />
        </div>
      </div>
      {previewScaleBadge ? <span className="preview-scale-badge">{Math.round(scale * 100)}% · {width} × {height}</span> : null}
    </div>
  );
}

export default function PreviewModal() {
  const previewDevice = useStudio((state) => state.ui.previewDevice);
  const projectTarget = useStudio((state) => state.project.target);
  const projectName = useStudio((state) => state.project.name);
  const rulesCount = useStudio((state) => state.project.logic.length);
  const targetSize = useStudio((state) => (state.project.target === 'mobile' ? state.project.settings.mobile : state.project.settings.desktop));
  const setUI = useStudio((state) => state.setUI);
  const log = useStudio((state) => state.log);
  const appSettings = useStudio((state) => state.appSettings);
  const [runKey, setRunKey] = useState(0);
  const preferredDevice: DeviceTarget = appSettings.previewDefaultDevice === 'project' ? projectTarget : appSettings.previewDefaultDevice === 'mobile' ? 'mobile' : 'desktop';
  const [device, setDevice] = useState<DeviceTarget>(previewDevice ?? preferredDevice);
  const [runtimeLog, setRuntimeLog] = useState<RuntimeLogItem[]>([]);
  const [logOpen, setLogOpen] = useState(appSettings.previewLogOpen);
  const counter = useRef(0);
  const logLimit = Math.max(20, appSettings.previewLogLimit);

  useEffect(() => {
    setRuntimeLog([]);
  }, [runKey, device]);

  const onRuntimeEvent = useCallback((message: string) => {
    counter.current += 1;
    const item: RuntimeLogItem = {
      id: counter.current,
      time: new Date().toLocaleTimeString('ru-RU'),
      message,
    };
    setRuntimeLog((current) => [...current.slice(-(logLimit - 1)), item]);
    if (appSettings.previewLogToConsole) log('info', `Предпросмотр: ${message}`);
  }, [appSettings.previewLogToConsole, log, logLimit]);

  const close = () => setUI({ previewOpen: false });

  function restart() {
    setRunKey((value) => value + 1);
    if (appSettings.previewClearLogOnRestart) setRuntimeLog([]);
    log('info', 'Предпросмотр перезапущен: состояние экранов и переменных сброшено к начальному.');
  }

  return (
    <Modal
      title="Предпросмотр приложения"
      subtitle={`${projectName} · тот же runtime, что и в собранном приложении · правил логики: ${rulesCount}`}
      icon={<Play size={17} />}
      size="xl"
      className="preview-modal"
      onClose={close}
      footer={(
        <>
          <span className="modal-foot-note"><Info size={13} /> Клики, ввод, переходы между экранами, условия, переменные и таймеры работают вживую. Действия «Сообщение» показывают системный диалог браузера, «Журнал» пишет в консоль IDE.</span>
          <button type="button" className="btn btn-ghost" onClick={close}>Закрыть предпросмотр</button>
        </>
      )}
    >
      <div className="preview-layout">
        <div className="preview-toolbar">
          <Segmented<DeviceTarget>
            value={device}
            ariaLabel="Устройство предпросмотра"
            onChange={(next) => {
              setDevice(next);
              setUI({ previewDevice: next });
            }}
            options={[
              { value: 'desktop', label: 'Desktop', icon: <Monitor size={14} />, title: 'Окно приложения в desktop-размере' },
              { value: 'mobile', label: 'Mobile', icon: <Smartphone size={14} />, title: 'Экран мобильного приложения' },
            ]}
          />
          {device !== projectTarget ? (
            <span className="preview-device-note" title="Компоненты хранятся с абсолютными координатами под размер проекта. Другой размер показывает, как они помещаются в него.">
              <Info size={13} /> Макет собран под {projectTarget === 'mobile' ? 'Mobile' : 'Desktop'} {targetSize.width}×{targetSize.height}: в другом размере часть компонентов может обрезаться.
            </span>
          ) : null}
          <div className="preview-toolbar-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={restart} title="Сбросить состояние предпросмотра и запустить заново"><RotateCcw size={14} /> Перезапустить</button>
            <button type="button" className={`btn btn-ghost btn-sm ${logOpen ? 'is-active' : ''}`} onClick={() => setLogOpen((value) => !value)} title="Показать или скрыть журнал событий предпросмотра"><Terminal size={14} /> Журнал <em className="btn-count">{runtimeLog.length}</em></button>
          </div>
        </div>
        <div className="preview-body">
          <PreviewStage device={device} runKey={runKey} onRuntimeEvent={onRuntimeEvent} />
          {logOpen ? (
            <aside className="preview-log">
              <div className="preview-log-head">
                <strong><Terminal size={13} /> Журнал предпросмотра</strong>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setRuntimeLog([])} disabled={!runtimeLog.length} title="Очистить журнал предпросмотра"><Trash2 size={12} /></button>
              </div>
              {runtimeLog.length === 0 ? (
                <p className="preview-log-empty">События появятся здесь: срабатывания правил, действия «Записать в журнал», переходы по экранам и предупреждения runtime.</p>
              ) : (
                <ul className="preview-log-list">
                  {runtimeLog.map((item) => (
                    <li key={item.id}><time>{item.time}</time><span>{item.message}</span></li>
                  ))}
                </ul>
              )}
            </aside>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
