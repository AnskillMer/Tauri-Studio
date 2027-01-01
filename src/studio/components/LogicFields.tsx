import React, { useMemo } from 'react';
import { ChevronDown, ChevronUp, Copy, GitBranch, Trash2 } from 'lucide-react';
import {
  type ConditionOperator,
  type LogicAction,
  type LogicCondition,
  type Project,
} from '../model';
import { getComponentDef } from '../registry';
import {
  ACTION_CATALOG,
  OPERATOR_LABELS,
  actionSummary,
  createAction,
  createCondition,
} from '../logicHelpers';
import { IconButton } from './ui';

const PROPERTY_LABELS: Record<string, string> = {
  opacity: 'Прозрачность (0–100)',
  rotation: 'Поворот (°)',
  x: 'Позиция X',
  y: 'Позиция Y',
  width: 'Ширина',
  height: 'Высота',
  fillColor: 'Цвет заливки',
};

export interface NodeRef {
  id: string;
  name: string;
  kind: string;
  screenId: string;
  screenName: string;
}

export function collectNodes(project: Project): NodeRef[] {
  return project.screens.flatMap((screen) => screen.nodes.map((node) => ({ id: node.id, name: node.name, kind: node.kind, screenId: screen.id, screenName: screen.name })));
}

export function NodeSelect({ project, value, onChange, excludeId, ariaLabel }: { project: Project; value: string; onChange: (id: string) => void; excludeId?: string; ariaLabel: string }) {
  const nodes = collectNodes(project);
  const grouped = useMemo(() => {
    const map = new Map<string, { name: string; nodes: NodeRef[] }>();
    for (const node of nodes) {
      const group = map.get(node.screenId) ?? { name: node.screenName, nodes: [] };
      group.nodes.push(node);
      map.set(node.screenId, group);
    }
    return [...map.values()];
  }, [nodes]);
  const missing = value && !nodes.some((node) => node.id === value);
  return (
    <select className="select-input" value={value} onChange={(event) => onChange(event.target.value)} aria-label={ariaLabel}>
      <option value="">— выберите компонент —</option>
      {missing ? <option value={value}>Удалённый компонент</option> : null}
      {grouped.map((group) => (
        <optgroup key={group.name} label={group.name}>
          {group.nodes.filter((node) => node.id !== excludeId).map((node) => (
            <option key={node.id} value={node.id}>{node.name} · {getComponentDef(node.kind, project.extensions).label}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

export function VariableSelect({ project, value, onChange, ariaLabel }: { project: Project; value: string; onChange: (name: string) => void; ariaLabel: string }) {
  const names = project.variables.map((variable) => variable.name);
  const missing = value && !names.includes(value);
  return (
    <select className="select-input" value={value} onChange={(event) => onChange(event.target.value)} aria-label={ariaLabel}>
      <option value="">— переменная —</option>
      {missing ? <option value={value}>{value} (не объявлена)</option> : null}
      {names.map((name) => <option key={name} value={name}>{name}</option>)}
    </select>
  );
}

/* -------------------------------------------------------------------------- */
/*  Condition editor                                                          */
/* -------------------------------------------------------------------------- */

export function ConditionEditor({ project, condition, onChange, hint, required = false }: { project: Project; condition: LogicCondition | null; onChange: (next: LogicCondition | null) => void; hint: string; required?: boolean }) {
  if (!condition) {
    return (
      <div className="condition-off">
        <span className="muted-text">{required ? 'Условие блока не задано — задайте его.' : 'Условие не задано — выполняется всегда.'}</span>
        <button type="button" className="btn btn-ghost btn-xs" onClick={() => onChange(createCondition(project.variables[0]?.name ?? ''))}><GitBranch size={12} /> Добавить условие</button>
      </div>
    );
  }
  return (
    <div className="condition-editor">
      <div className="condition-badge"><GitBranch size={12} /> Если</div>
      <VariableSelect project={project} value={condition.variable} onChange={(variable) => onChange({ ...condition, variable })} ariaLabel="Переменная условия" />
      <select className="select-input compact" value={condition.operator} onChange={(event) => onChange({ ...condition, operator: event.target.value as ConditionOperator })} aria-label="Оператор сравнения">
        {(Object.keys(OPERATOR_LABELS) as ConditionOperator[]).map((operator) => <option key={operator} value={operator}>{operator} — {OPERATOR_LABELS[operator]}</option>)}
      </select>
      <input className="text-input" value={condition.value} placeholder="значение" onChange={(event) => onChange({ ...condition, value: event.target.value })} aria-label="Значение для сравнения" />
      {!required ? <IconButton icon={<Trash2 size={13} />} title="Убрать условие" danger onClick={() => onChange(null)} size={13} /> : null}
      <p className="condition-hint">{hint}</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Action editor                                                             */
/* -------------------------------------------------------------------------- */

export function ActionCard({ project, action, index, total, onChange, onMove, onDuplicate, onRemove, minimal = false }: {
  project: Project;
  action: LogicAction;
  index: number;
  total: number;
  onChange: (next: LogicAction) => void;
  onMove: (direction: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
  minimal?: boolean;
}) {
  const catalog = ACTION_CATALOG.find((item) => item.type === action.type);
  const patch = (next: Record<string, unknown>) => onChange({ ...action, ...next } as LogicAction);
  const changeType = (type: LogicAction['type']) => {
    const replacement = createAction(type, {
      firstNodeId: project.screens[0]?.nodes.find((node) => node.id !== ('targetId' in action ? action.targetId : ''))?.id ?? '',
      firstScreenId: project.screens[0]?.id ?? '',
      variableName: project.variables[0]?.name ?? 'counter',
    });
    // Preserve shared fields when switching between compatible action types.
    if ((type === 'setVariable' || type === 'math') && 'name' in action) replacement.id = action.id;
    replacement.id = action.id;
    if (type === 'setVariable' || type === 'math') {
      if ('name' in action && (action as { name?: string }).name) (replacement as { name: string }).name = (action as { name: string }).name;
    }
    if (type === 'setText' || type === 'setVisible' || type === 'setProperty' || type === 'toggleChecked') {
      if ('targetId' in action && action.targetId) (replacement as { targetId: string }).targetId = action.targetId;
    }
    onChange(replacement);
  };

  return (
    <div className={`action-card action-${action.type}`}>
      <div className="action-card-head">
        {!minimal ? <span className="action-index">{index + 1}</span> : null}
        <select className="select-input action-type-select" value={action.type} onChange={(event) => changeType(event.target.value as LogicAction['type'])} aria-label="Тип действия" title={catalog?.description}>
          {ACTION_CATALOG.map((item) => <option key={item.type} value={item.type}>{item.label}</option>)}
        </select>
        {!minimal ? <span className="action-summary" title={actionSummary(action)}>{actionSummary(action)}</span> : null}
        {!minimal ? (
          <div className="action-buttons">
            <IconButton icon={<ChevronUp size={13} />} title="Переместить выше" disabled={index === 0} onClick={() => onMove(-1)} size={13} />
            <IconButton icon={<ChevronDown size={13} />} title="Переместить ниже" disabled={index === total - 1} onClick={() => onMove(1)} size={13} />
            <IconButton icon={<Copy size={13} />} title="Дублировать действие" onClick={onDuplicate} size={13} />
            <IconButton icon={<Trash2 size={13} />} title="Удалить действие" danger onClick={onRemove} size={13} />
          </div>
        ) : null}
      </div>
      <div className="action-card-body">
        {catalog ? <p className="action-description">{catalog.description}</p> : null}
        {action.type === 'alert' ? (
          <label className="field"><span>Текст сообщения <em>поддерживает {'{{переменные}}'}</em></span>
            <input className="text-input" value={action.message} onChange={(event) => patch({ message: event.target.value })} placeholder="Например: Привет, {{name}}!" />
          </label>
        ) : null}
        {action.type === 'log' ? (
          <label className="field"><span>Сообщение в журнал</span>
            <input className="text-input" value={action.message} onChange={(event) => patch({ message: event.target.value })} />
          </label>
        ) : null}
        {action.type === 'setText' ? (
          <>
            <label className="field"><span>Компонент, которому меняем текст</span><NodeSelect project={project} value={action.targetId} onChange={(targetId) => patch({ targetId })} ariaLabel="Целевой компонент для изменения текста" /></label>
            <label className="field"><span>Новый текст <em>поддерживает {'{{переменные}}'}</em></span><input className="text-input" value={action.value} onChange={(event) => patch({ value: event.target.value })} /></label>
          </>
        ) : null}
        {action.type === 'setVisible' ? (
          <>
            <label className="field"><span>Компонент</span><NodeSelect project={project} value={action.targetId} onChange={(targetId) => patch({ targetId })} ariaLabel="Целевой компонент видимости" /></label>
            <label className="field"><span>Действие</span>
              <select className="select-input" value={action.mode} onChange={(event) => patch({ mode: event.target.value })}>
                <option value="toggle">Переключить видимость</option>
                <option value="show">Показать</option>
                <option value="hide">Скрыть</option>
              </select>
            </label>
          </>
        ) : null}
        {action.type === 'setProperty' ? (
          <>
            <label className="field"><span>Компонент</span><NodeSelect project={project} value={action.targetId} onChange={(targetId) => patch({ targetId })} ariaLabel="Целевой компонент свойства" /></label>
            <div className="field-grid-2">
              <label className="field"><span>Свойство</span>
                <select className="select-input" value={action.property} onChange={(event) => patch({ property: event.target.value })}>
                  {Object.entries(PROPERTY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="field"><span>Значение</span>
                {action.property === 'fillColor' ? (
                  <span className="color-row">
                    <input type="color" className="color-swatch" value={/^#[0-9a-f]{6}/i.test(action.value) ? action.value.slice(0, 7) : '#7c6cff'} onChange={(event) => patch({ value: event.target.value })} aria-label="Цвет заливки" />
                    <input className="text-input mono" value={action.value} onChange={(event) => patch({ value: event.target.value })} />
                  </span>
                ) : (
                  <input className="text-input mono" value={action.value} onChange={(event) => patch({ value: event.target.value })} placeholder="100" />
                )}
              </label>
            </div>
            <p className="action-note">Значение вычисляется как число, если это возможно; для прозрачности используйте 0–100, для поворота — градусы.</p>
          </>
        ) : null}
        {action.type === 'toggleChecked' ? (
          <label className="field"><span>Checkbox, Switch или RadioButton</span><NodeSelect project={project} value={action.targetId} onChange={(targetId) => patch({ targetId })} ariaLabel="Целевой переключатель" /></label>
        ) : null}
        {action.type === 'navigate' ? (
          <label className="field"><span>Экран назначения</span>
            <select className="select-input" value={action.screenId} onChange={(event) => patch({ screenId: event.target.value })}>
              <option value="">— выберите экран —</option>
              {project.screens.map((screen) => <option key={screen.id} value={screen.id}>{screen.type === 'window' ? 'Окно' : 'Экран'}: {screen.name}</option>)}
            </select>
          </label>
        ) : null}
        {action.type === 'setVariable' ? (
          <div className="field-grid-2">
            <label className="field"><span>Переменная</span><VariableSelect project={project} value={action.name} onChange={(name) => patch({ name })} ariaLabel="Переменная" /></label>
            <label className="field"><span>Значение</span><input className="text-input" value={action.value} onChange={(event) => patch({ value: event.target.value })} /></label>
          </div>
        ) : null}
        {action.type === 'math' ? (
          <div className="math-row">
            <label className="field"><span>Переменная</span><VariableSelect project={project} value={action.name} onChange={(name) => patch({ name })} ariaLabel="Переменная для математики" /></label>
            <label className="field math-operator"><span>Операция</span>
              <select className="select-input" value={action.operator} onChange={(event) => patch({ operator: event.target.value })}>
                <option value="+">+ прибавить</option>
                <option value="-">− вычесть</option>
                <option value="*">× умножить</option>
                <option value="/">÷ разделить</option>
                <option value="%">% остаток</option>
                <option value="=">= присвоить</option>
              </select>
            </label>
            <label className="field math-value"><span>Операнд</span><input className="text-input mono" value={action.value} onChange={(event) => patch({ value: event.target.value })} placeholder="1 или {{шаг}}" /></label>
          </div>
        ) : null}
        {action.type === 'wait' ? (
          <label className="field"><span>Задержка, миллисекунды (1000 = 1 секунда)</span>
            <input className="text-input mono" type="number" min={0} max={600000} step={50} value={action.ms} onChange={(event) => patch({ ms: Math.max(0, Math.min(600000, Number(event.target.value) || 0)) })} />
          </label>
        ) : null}
        {action.type === 'goBack' ? <p className="action-note">Переход на предыдущий экран из истории. Если история пуста, действие ничего не делает.</p> : null}
      </div>
    </div>
  );
}

