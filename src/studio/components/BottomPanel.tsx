import React, { useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Eraser,
  Info,
  ListChecks,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useStudio, type BottomTab, type LogEntry } from '../store';
import { IconButton } from './ui';

const LEVEL_META: Record<LogEntry['level'], { label: string; icon: React.ReactNode }> = {
  info: { label: 'ИНФО', icon: <Info size={13} /> },
  success: { label: 'ГОТОВО', icon: <CheckCircle2 size={13} /> },
  warn: { label: 'ВНИМАНИЕ', icon: <AlertTriangle size={13} /> },
  error: { label: 'ОШИБКА', icon: <XCircle size={13} /> },
};

export default function BottomPanel() {
  const logs = useStudio((state) => state.logs);
  const problems = useStudio((state) => state.problems);
  const bottomTab = useStudio((state) => state.ui.bottomTab);
  const setUI = useStudio((state) => state.setUI);
  const clearLogs = useStudio((state) => state.clearLogs);
  const appSettings = useStudio((state) => state.appSettings);

  const visibleLogs = useMemo(() => logs.filter((entry) => {
    if (entry.level === 'info') return appSettings.logShowInfo;
    if (entry.level === 'success') return appSettings.logShowSuccess;
    if (entry.level === 'warn') return appSettings.logShowWarnings;
    return appSettings.logShowErrors;
  }), [logs, appSettings.logShowInfo, appSettings.logShowSuccess, appSettings.logShowWarnings, appSettings.logShowErrors]);

  const formatTime = (time: string) => {
    if (appSettings.logTimeFormat === 'none') return '';
    if (appSettings.logTimeFormat === 'short') return time.slice(0, 5);
    return time;
  };

  const counts = useMemo(() => {
    let errors = 0;
    let warnings = 0;
    let infos = 0;
    for (const problem of problems) {
      if (problem.severity === 'error') errors += 1;
      else if (problem.severity === 'warning') warnings += 1;
      else infos += 1;
    }
    return { errors, warnings, infos };
  }, [problems]);

  const logCounts = useMemo(() => {
    let errors = 0;
    let warnings = 0;
    for (const entry of logs) {
      if (entry.level === 'error') errors += 1;
      else if (entry.level === 'warn') warnings += 1;
    }
    return { errors, warnings };
  }, [logs]);

  function focusProblem(problem: (typeof problems)[number]) {
    const store = useStudio.getState();
    if (problem.nodeId) {
      const owner = store.project.screens.find((screen) => screen.nodes.some((node) => node.id === problem.nodeId));
      if (owner) {
        if (owner.id !== store.activeScreenId) store.setActiveScreen(owner.id);
        store.select(problem.nodeId);
        store.setUI({ view: 'design', rightOpen: true, rightTab: 'inspector' });
        store.log('info', `Показан компонент из замечания: «${owner.nodes.find((node) => node.id === problem.nodeId)?.name ?? problem.nodeId}».`);
        return;
      }
      store.log('warn', 'Компонент из замечания больше не существует — замечание устарело.');
      return;
    }
    if (problem.screenId) {
      if (!store.project.screens.some((screen) => screen.id === problem.screenId)) {
        store.log('warn', 'Экран из замечания больше не существует — замечание устарело.');
        return;
      }
      store.setActiveScreen(problem.screenId);
      return;
    }
    store.setUI({ view: 'design', rightOpen: true });
  }

  const tabs: { id: BottomTab; label: string; icon: React.ReactNode; badge?: React.ReactNode }[] = [
    {
      id: 'console',
      label: 'Консоль',
      icon: <Terminal size={13} />,
      badge: logCounts.errors ? <em className="panel-tab-count is-danger">{logCounts.errors}</em> : logCounts.warnings ? <em className="panel-tab-count is-warn">{logCounts.warnings}</em> : undefined,
    },
    {
      id: 'problems',
      label: 'Проблемы',
      icon: <ListChecks size={13} />,
      badge: counts.errors || counts.warnings ? (
        <em className={`panel-tab-count ${counts.errors ? 'is-danger' : 'is-warn'}`}>{counts.errors + counts.warnings}</em>
      ) : undefined,
    },
  ];

  return (
    <div className="bottom-panel-inner">
      <div className="bottom-head">
        <div className="panel-tabs bottom-tabs" role="tablist" aria-label="Нижняя панель">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={bottomTab === tab.id}
              className={`panel-tab ${bottomTab === tab.id ? 'is-active' : ''}`}
              onClick={() => setUI({ bottomTab: tab.id })}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.badge}
            </button>
          ))}
        </div>
        <div className="bottom-head-actions">
          {bottomTab === 'console' ? (
            <button type="button" className="btn btn-ghost btn-xs" onClick={clearLogs} disabled={!logs.length} title="Очистить журнал консоли"><Eraser size={13} /> Очистить</button>
          ) : (
            <span className="bottom-summary">
              {counts.errors} ошибок · {counts.warnings} предупреждений · {counts.infos} советов
            </span>
          )}
          <IconButton icon={<ChevronDown size={15} />} title="Свернуть нижнюю панель" onClick={() => setUI({ bottomOpen: false })} size={15} />
        </div>
      </div>
      <div className="bottom-body">
        {bottomTab === 'console' ? (
          logs.length === 0 ? (
            <div className="bottom-empty"><Terminal size={18} /><span>Консоль пуста. Здесь появляются сообщения редактора, предпросмотра и менеджера сборки.</span></div>
          ) : visibleLogs.length === 0 ? (
            <div className="bottom-empty"><Terminal size={18} /><span>Все записи скрыты фильтрами уровней в настройках («Логи и консоль»). Записей в журнале: {logs.length}.</span></div>
          ) : (
            <ul className="console-list">
              {visibleLogs.map((entry) => (
                <li key={entry.id} className={`console-row level-${entry.level}`}>
                  {appSettings.logTimeFormat !== 'none' ? <time>{formatTime(entry.time)}</time> : null}
                  <span className="console-level">{LEVEL_META[entry.level].icon}{LEVEL_META[entry.level].label}</span>
                  <span className="console-message">{entry.message}</span>
                </li>
              ))}
            </ul>
          )
        ) : problems.length === 0 ? (
          <div className="bottom-empty is-ok"><CheckCircle2 size={18} /><span>Проблем не найдено: проект проходит проверку схемы, ссылок логики и настроек сборки.</span></div>
        ) : (
          <ul className="problems-list">
            {problems.map((problem) => (
              <li key={problem.id} className={`problem-row severity-${problem.severity}`}>
                <span className="problem-icon">
                  {problem.severity === 'error' ? <AlertCircle size={14} /> : problem.severity === 'warning' ? <AlertTriangle size={14} /> : <CircleDot size={14} />}
                </span>
                <span className="problem-severity">{problem.severity === 'error' ? 'Ошибка' : problem.severity === 'warning' ? 'Предупреждение' : 'Совет'}</span>
                <span className="problem-message">{problem.message}</span>
                {problem.nodeId || problem.screenId ? (
                  <button type="button" className="btn btn-ghost btn-xs" onClick={() => focusProblem(problem)}>
                    {problem.nodeId ? 'Показать компонент' : 'Открыть экран'}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
