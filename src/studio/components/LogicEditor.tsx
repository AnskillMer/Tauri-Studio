import React, { useState } from 'react';
import {
  Braces,
  Copy,
  GitBranch,
  Plus,
  Trash2,
  Variable as VariableIcon,
  Zap,
} from 'lucide-react';
import {
  type EventType,
  type LogicAction,
  type LogicBlock,
  type LogicRule,
  type Project,
} from '../model';
import { getComponentDef } from '../registry';
import { useActiveScreen, useStudio } from '../store';
import {
  ACTION_CATALOG,
  EVENT_DESCRIPTIONS,
  EVENT_LABELS,
  NODE_EVENTS,
  SCREEN_EVENTS,
  createAction,
} from '../logicHelpers';
import { ActionCard, ConditionEditor, collectNodes } from './LogicFields';
import { Badge, IconButton, Segmented, Tip } from './ui';
import { confirmDialog } from '../confirm';
import BlockLogicEditor from './BlockLogicEditor';

/* -------------------------------------------------------------------------- */
/*  Block editor                                                              */
/* -------------------------------------------------------------------------- */

function BlockCard({ project, rule, block, blockIndex, blockCount, onUpdate, onRemove }: {
  project: Project;
  rule: LogicRule;
  block: LogicBlock;
  blockIndex: number;
  blockCount: number;
  onUpdate: (recipe: (block: LogicBlock) => void) => void;
  onRemove: () => void;
}) {
  const [adding, setAdding] = useState<LogicAction['type']>('alert');
  const context = {
    firstNodeId: project.screens[0]?.nodes[0]?.id ?? '',
    secondNodeId: project.screens[0]?.nodes[1]?.id ?? project.screens[0]?.nodes[0]?.id ?? '',
    firstScreenId: project.screens[0]?.id ?? '',
    variableName: project.variables[0]?.name ?? 'counter',
  };
  const addAction = () => {
    onUpdate((draft) => { draft.actions.push(createAction(adding, context)); });
  };
  const categories = [...new Set(ACTION_CATALOG.map((item) => item.category))];
  return (
    <div className="logic-block">
      <div className="logic-block-head">
        <div className="logic-block-title">
          <span className="logic-block-index">Блок {blockIndex + 1}</span>
          <ConditionEditor
            project={project}
            condition={block.condition}
            onChange={(next) => onUpdate((draft) => { draft.condition = next; })}
            hint="Блок выполняется, только если условие истинно; пустое условие — всегда."
          />
        </div>
        <IconButton icon={<Trash2 size={14} />} title={blockCount <= 1 ? 'В правиле должен остаться хотя бы один блок' : 'Удалить блок'} danger disabled={blockCount <= 1} onClick={onRemove} size={14} />
      </div>
      <div className="logic-block-actions">
        {block.actions.length === 0 ? <p className="block-empty">В блоке пока нет действий. Выберите действие ниже и нажмите «Добавить».</p> : null}
        {block.actions.map((action, actionIndex) => (
          <ActionCard
            key={action.id}
            project={project}
            action={action}
            index={actionIndex}
            total={block.actions.length}
            onChange={(next) => onUpdate((draft) => { draft.actions[actionIndex] = next; })}
            onMove={(direction) => onUpdate((draft) => {
              const target = actionIndex + direction;
              if (target < 0 || target >= draft.actions.length) return;
              [draft.actions[actionIndex], draft.actions[target]] = [draft.actions[target], draft.actions[actionIndex]];
            })}
            onDuplicate={() => onUpdate((draft) => {
              const copy = { ...draft.actions[actionIndex], id: `${action.id}-copy-${Date.now().toString(36)}` } as LogicAction;
              draft.actions.splice(actionIndex + 1, 0, copy);
            })}
            onRemove={() => onUpdate((draft) => { draft.actions.splice(actionIndex, 1); })}
          />
        ))}
      </div>
      <div className="logic-add-action">
        <select className="select-input" value={adding} onChange={(event) => setAdding(event.target.value as LogicAction['type'])} aria-label="Тип нового действия">
          {categories.map((category) => (
            <optgroup key={category} label={category}>
              {ACTION_CATALOG.filter((item) => item.category === category).map((item) => <option key={item.type} value={item.type}>{item.label}</option>)}
            </optgroup>
          ))}
        </select>
        <button type="button" className="btn btn-primary btn-sm" onClick={addAction}><Plus size={14} /> Добавить действие</button>
      </div>
      <span className="sr-only">{rule.id}</span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Rule editor                                                               */
/* -------------------------------------------------------------------------- */

function RuleEditor({ rule, project }: { rule: LogicRule; project: Project }) {
  const activeScreen = useActiveScreen();
  const updateRule = useStudio((state) => state.updateRule);
  const removeRule = useStudio((state) => state.removeRule);
  const duplicateRule = useStudio((state) => state.duplicateRule);
  const log = useStudio((state) => state.log);
  const [renaming, setRenaming] = useState<string | null>(null);
  const sourceIsScreen = rule.sourceId.startsWith('screen:');
  const eventOptions = sourceIsScreen ? SCREEN_EVENTS : NODE_EVENTS;
  const screenSourceId = `screen:${activeScreen.id}`;
  const activeScreenNodes = activeScreen.nodes;

  // Known sources: screens of the project + nodes of the active screen + nodes
  // referenced by this rule from any screen (so the select never loses a value).
  const referenced = collectNodes(project).filter((node) => node.id === rule.sourceId);

  const changeSource = (nextSource: string) => {
    const nextIsScreen = nextSource.startsWith('screen:');
    updateRule(rule.id, (draft) => {
      draft.sourceId = nextSource;
      if (nextIsScreen && !SCREEN_EVENTS.includes(draft.event)) draft.event = 'onOpen';
      if (!nextIsScreen && !NODE_EVENTS.includes(draft.event)) draft.event = 'onClick';
    });
  };

  const addBlock = () => {
    updateRule(rule.id, (draft) => {
      draft.blocks.push({ id: `block-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, condition: null, actions: [] });
    });
  };

  return (
    <div className="rule-editor">
      <div className="rule-editor-head">
        <div className="rule-editor-title">
          <span className="rule-editor-icon"><Zap size={16} /></span>
          <div className="rule-editor-name">
            {renaming !== null ? (
              <input
                autoFocus
                className="text-input"
                value={renaming}
                onChange={(event) => setRenaming(event.target.value)}
                onBlur={() => { if (renaming.trim()) updateRule(rule.id, (draft) => { draft.name = renaming.trim(); }); setRenaming(null); }}
                onKeyDown={(event) => { if (event.key === 'Enter') (event.target as HTMLInputElement).blur(); if (event.key === 'Escape') setRenaming(null); }}
                aria-label="Название правила"
              />
            ) : (
              <button type="button" className="rule-editor-name-btn" title="Нажмите, чтобы переименовать правило" onClick={() => setRenaming(rule.name)}>{rule.name}</button>
            )}
            <small>Правило логики · {EVENT_LABELS[rule.event]}</small>
          </div>
        </div>
        <div className="rule-editor-actions">
          <label className="switch-check" title="Выключенное правило не выполняется в предпросмотре и приложении">
            <input type="checkbox" checked={rule.enabled !== false} onChange={(event) => updateRule(rule.id, (draft) => { draft.enabled = event.target.checked; })} />
            <span>{rule.enabled !== false ? 'Включено' : 'Выключено'}</span>
          </label>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => duplicateRule(rule.id)}><Copy size={13} /> Дублировать</button>
          <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => { void confirmDialog(`Удалить правило «${rule.name}»?`, { title: 'Удаление правила', okLabel: 'Удалить', cancelLabel: 'Отмена' }).then((ok) => { if (ok) removeRule(rule.id); }); }}><Trash2 size={13} /> Удалить</button>
        </div>
      </div>

      <div className="rule-trigger">
        <div className="rule-trigger-grid">
          <label className="field">
            <span>Источник события</span>
            <select className="select-input" value={rule.sourceId} onChange={(event) => changeSource(event.target.value)} aria-label="Источник события">
              <optgroup label="Экраны">
                {project.screens.map((screen) => <option key={screen.id} value={`screen:${screen.id}`}>Экран: {screen.name}</option>)}
                {sourceIsScreen && !project.screens.some((screen) => `screen:${screen.id}` === rule.sourceId) ? <option value={rule.sourceId}>Экран (не найден)</option> : null}
              </optgroup>
              <optgroup label={`Компоненты экрана «${activeScreen.name}»`}>
                {activeScreenNodes.map((node) => <option key={node.id} value={node.id}>{node.name} · {getComponentDef(node.kind, project.extensions).label}</option>)}
              </optgroup>
              {referenced.length && !activeScreenNodes.some((node) => node.id === rule.sourceId) ? (
                <optgroup label="Другой экран">
                  {referenced.map((node) => <option key={node.id} value={node.id}>{node.name} · экран «${node.screenName}»</option>)}
                </optgroup>
              ) : null}
            </select>
          </label>
          <label className="field">
            <span>Событие</span>
            <select
              className="select-input"
              value={rule.event}
              onChange={(changeEvent) => {
                const nextEvent = changeEvent.target.value as EventType;
                updateRule(rule.id, (draft) => { draft.event = nextEvent; if (nextEvent === 'onTimer' && !draft.timerMs) draft.timerMs = 1000; });
              }}
              aria-label="Событие"
            >
              {eventOptions.map((event) => <option key={event} value={event}>{EVENT_LABELS[event]} ({event})</option>)}
              {!eventOptions.includes(rule.event) ? <option value={rule.event}>{EVENT_LABELS[rule.event]} (несовместимо с источником)</option> : null}
            </select>
          </label>
          {rule.event === 'onTimer' ? (
            <label className="field">
              <span>Интервал таймера, мс</span>
              <input
                className="text-input mono"
                type="number"
                min={50}
                max={3600000}
                step={50}
                value={rule.timerMs ?? 1000}
                onChange={(event) => updateRule(rule.id, (draft) => { draft.timerMs = Math.max(50, Math.min(3600000, Number(event.target.value) || 50)); })}
              />
            </label>
          ) : null}
        </div>
        <p className="rule-trigger-hint">{EVENT_DESCRIPTIONS[rule.event]}{rule.event === 'onTimer' ? ` Таймер перезапускается каждые ${rule.timerMs ?? 1000} мс, пока экран-источник активен.` : ''}</p>
        {!eventOptions.includes(rule.event) ? (
          <div className="inline-warning">
            Событие «{EVENT_LABELS[rule.event]}» недопустимо для выбранного источника и не сработает. Выберите событие из списка.
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => { updateRule(rule.id, (draft) => { draft.event = sourceIsScreen ? 'onOpen' : 'onClick'; }); log('info', 'Событие правила приведено в соответствие источнику.'); }}>Исправить</button>
          </div>
        ) : null}
      </div>

      <section className="rule-condition-section">
        <h4><GitBranch size={14} /> Общее условие правила</h4>
        <ConditionEditor
          project={project}
          condition={rule.condition}
          onChange={(next) => updateRule(rule.id, (draft) => { draft.condition = next; })}
          hint="Если общее условие ложно, ни один блок не выполняется."
        />
      </section>

      <section className="rule-blocks-section">
        <h4><Braces size={14} /> Блоки действий <Badge>{rule.blocks.length}</Badge></h4>
        {rule.blocks.map((block, blockIndex) => (
          <BlockCard
            key={block.id}
            project={project}
            rule={rule}
            block={block}
            blockIndex={blockIndex}
            blockCount={rule.blocks.length}
            onUpdate={(recipe) => updateRule(rule.id, (draft) => { const target = draft.blocks[blockIndex]; if (target) recipe(target); })}
            onRemove={() => updateRule(rule.id, (draft) => { if (draft.blocks.length > 1) draft.blocks.splice(blockIndex, 1); })}
          />
        ))}
        <button type="button" className="btn btn-ghost btn-block add-block-btn" onClick={addBlock}><Plus size={14} /> Добавить блок действий</button>
        <Tip>Блоки выполняются сверху вниз. Внутри блока действия выполняются по порядку; действие «Пауза» приостанавливает выполнение правила на указанное время.</Tip>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Screen                                                                    */
/* -------------------------------------------------------------------------- */

export default function LogicEditor() {
  const project = useStudio((state) => state.project);
  const activeScreen = useActiveScreen();
  const activeRuleId = useStudio((state) => state.ui.logicRuleId);
  const setUI = useStudio((state) => state.setUI);
  const addRule = useStudio((state) => state.addRule);
  const selectedIds = useStudio((state) => state.selectedIds);
  const addVariable = useStudio((state) => state.addVariable);
  const updateVariable = useStudio((state) => state.updateVariable);
  const removeVariable = useStudio((state) => state.removeVariable);
  const log = useStudio((state) => state.log);
  const logicMode = useStudio((state) => state.ui.logicMode);
  const setLogicMode = (mode: 'rules' | 'blocks') => setUI({ logicMode: mode });

  const activeRule = project.logic.find((rule) => rule.id === activeRuleId) ?? project.logic[0] ?? null;
  const selectedNode = activeScreen.nodes.find((node) => node.id === selectedIds[0]) ?? null;
  const screenRules = project.logic.filter((rule) => rule.sourceId.startsWith('screen:'));
  const nodeRules = project.logic.filter((rule) => !rule.sourceId.startsWith('screen:'));
  const sourceName = (rule: LogicRule): string => {
    if (rule.sourceId.startsWith('screen:')) {
      const screen = project.screens.find((item) => item.id === rule.sourceId.slice(7));
      return screen ? `Экран «${screen.name}»` : 'Экран';
    }
    return collectNodes(project).find((node) => node.id === rule.sourceId)?.name ?? 'Удалённый компонент';
  };

  const create = (sourceId: string | undefined, event: EventType) => {
    const id = addRule(sourceId, event);
    if (!id) log('warn', 'Не удалось создать правило: выберите компонент или добавьте экран.');
  };

  return (
    <div className="logic-shell">
      <div className="logic-mode-bar">
        <Segmented
          value={logicMode}
          ariaLabel="Режим редактора логики"
          onChange={(value) => setLogicMode(value)}
          options={[
            { value: 'rules', label: 'Правила', icon: <Braces size={14} />, title: 'Правила: события, условия и последовательные блоки действий' },
            { value: 'blocks', label: 'Блоки', icon: <GitBranch size={14} />, title: 'Блоки: визуальная цепочка из соединённых блоков' },
          ]}
        />
        <span className="logic-mode-hint">
          {logicMode === 'blocks'
            ? 'Соединяйте блоки: событие → условия → действия. Цепочки выполняются в предпросмотре и сгенерированном приложении.'
            : 'Правила и блочная логика работают вместе: при событии выполняются оба вида логики.'}
        </span>
      </div>
      {logicMode === 'blocks' ? <BlockLogicEditor /> : (
    <div className="logic-view">
      <aside className="logic-sidebar">
        <div className="logic-sidebar-head">
          <div>
            <h3><Zap size={15} /> Правила</h3>
            <small>{project.logic.length} в проекте</small>
          </div>
        </div>
        <div className="logic-create">
          <span className="logic-create-label">Новое правило для выбранного компонента</span>
          <div className="logic-create-buttons">
            {NODE_EVENTS.map((event) => (
              <button key={event} type="button" className="btn btn-ghost btn-xs" disabled={!selectedNode} title={selectedNode ? `Правило «${EVENT_LABELS[event]}» для «${selectedNode.name}»` : 'Сначала выберите компонент'} onClick={() => create(selectedNode!.id, event)}><Plus size={12} /> {EVENT_LABELS[event]}</button>
            ))}
          </div>
          <span className="logic-create-label">Новое правило экрана «{activeScreen.name}»</span>
          <div className="logic-create-buttons">
            {SCREEN_EVENTS.map((event) => (
              <button key={event} type="button" className="btn btn-ghost btn-xs" title={`Правило «${EVENT_LABELS[event]}» для активного экрана`} onClick={() => create(`screen:${activeScreen.id}`, event)}><Plus size={12} /> {EVENT_LABELS[event]}</button>
            ))}
          </div>
        </div>
        <div className="logic-rule-list">
          {project.logic.length === 0 ? (
            <div className="empty-state">
              <Zap size={20} />
              <strong>Правил пока нет</strong>
              <span>Создайте первое правило: выберите компонент на холсте и нажмите «Клик», «Наведение» или «Изменение».</span>
            </div>
          ) : null}
          {screenRules.length ? <h5 className="logic-group-title">События экранов <em>{screenRules.length}</em></h5> : null}
          {screenRules.map((rule) => (
            <button key={rule.id} type="button" className={`logic-rule-item ${activeRule?.id === rule.id ? 'is-active' : ''} ${!rule.enabled ? 'is-disabled' : ''}`} onClick={() => setUI({ logicRuleId: rule.id })} title={rule.name}>
              <span className="logic-rule-dot" />
              <span className="logic-rule-text">
                <strong>{rule.name}</strong>
                <small>{sourceName(rule)} · {EVENT_LABELS[rule.event]}</small>
              </span>
              <em>{rule.blocks.reduce((sum, block) => sum + block.actions.length, 0)}</em>
            </button>
          ))}
          {nodeRules.length ? <h5 className="logic-group-title">События компонентов <em>{nodeRules.length}</em></h5> : null}
          {nodeRules.map((rule) => (
            <button key={rule.id} type="button" className={`logic-rule-item ${activeRule?.id === rule.id ? 'is-active' : ''} ${!rule.enabled ? 'is-disabled' : ''}`} onClick={() => setUI({ logicRuleId: rule.id })} title={rule.name}>
              <span className="logic-rule-dot" />
              <span className="logic-rule-text">
                <strong>{rule.name}</strong>
                <small>{sourceName(rule)} · {EVENT_LABELS[rule.event]}</small>
              </span>
              <em>{rule.blocks.reduce((sum, block) => sum + block.actions.length, 0)}</em>
            </button>
          ))}
        </div>
        <div className="logic-variables">
          <div className="logic-variables-head">
            <h4><VariableIcon size={14} /> Переменные</h4>
            <IconButton icon={<Plus size={14} />} title="Добавить переменную" onClick={() => addVariable()} size={14} />
          </div>
          {project.variables.length === 0 ? <p className="side-hint">Переменных нет. Добавьте её, чтобы строить условия и счётчики.</p> : null}
          {project.variables.map((variable) => (
            <div className="logic-variable-row" key={variable.name}>
              <span className="mono">{variable.name}</span>
              <span className="logic-variable-value">
                {variable.type === 'boolean' ? (
                  <select className="select-input compact" value={String(variable.initial === true)} onChange={(event) => updateVariable(variable.name, { initial: event.target.value === 'true' })} aria-label={`Начальное значение ${variable.name}`}>
                    <option value="false">false</option><option value="true">true</option>
                  </select>
                ) : (
                  <input
                    className="text-input compact mono"
                    type={variable.type === 'number' ? 'number' : 'text'}
                    value={String(variable.initial ?? '')}
                    onChange={(event) => updateVariable(variable.name, { initial: variable.type === 'number' ? Number(event.target.value) || 0 : event.target.value })}
                    aria-label={`Начальное значение ${variable.name}`}
                  />
                )}
              </span>
              <small>{variable.type}</small>
              <IconButton icon={<Trash2 size={12} />} title="Удалить переменную (если она не используется)" danger disabled={variable.name === 'counter'} onClick={() => removeVariable(variable.name)} size={12} />
            </div>
          ))}
        </div>
      </aside>
      <div className="logic-main">
        {activeRule ? <RuleEditor key={activeRule.id} rule={activeRule} project={project} /> : (
          <div className="empty-state logic-empty">
            <Zap size={28} />
            <strong>Визуальная логика без кода</strong>
            <span>Правило связывает событие (клик, наведение, изменение значения, открытие экрана, таймер) с условиями и последовательностью действий.</span>
            <button type="button" className="btn btn-primary" onClick={() => create(selectedNode?.id ?? `screen:${activeScreen.id}`, selectedNode ? 'onClick' : 'onOpen')}><Plus size={14} /> Создать первое правило</button>
          </div>
        )}
      </div>
    </div>
      )}
    </div>
  );
}
