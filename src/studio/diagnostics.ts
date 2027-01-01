import { APP_VERSION, deviceSize, normalizeProject, type Project } from './model';
import { blockNodeTitle, incomingWire, outgoingWire } from './blockLogic';
import type { Problem } from './store';

/**
 * Non-destructive diagnostics shown in the Problems tab. Hard schema errors
 * come from normalizeProject; warnings highlight issues the runtime tolerates.
 */
export function diagnoseProject(project: Project): Problem[] {
  const problems: Problem[] = [];
  let normalized: Project;
  try {
    normalized = normalizeProject(project);
  } catch (error) {
    return [{ id: 'schema-error', severity: 'error', message: error instanceof Error ? error.message : String(error) }];
  }

  const { width, height } = deviceSize(normalized, normalized.target);
  const allNodeIds = new Set(normalized.screens.flatMap((screen) => screen.nodes.map((node) => node.id)));
  const variables = new Set(normalized.variables.map((variable) => variable.name));

  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(normalized.settings.appVersion)) {
    problems.push({ id: 'app-version', severity: 'error', message: 'Версия приложения в настройках проекта должна иметь формат SemVer, например 1.0.0.' });
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9.-]+$/.test(normalized.settings.identifier)) {
    problems.push({ id: 'identifier', severity: 'error', message: 'Идентификатор приложения должен выглядеть как com.example.app.' });
  }

  for (const screen of normalized.screens) {
    screen.nodes.forEach((node) => {
      const { x, y, width: w, height: h } = node.props;
      if (x + w <= 0 || y + h <= 0 || x >= width || y >= height) {
        problems.push({ id: `outside-${node.id}`, severity: 'warning', message: `«${node.name}» полностью за пределами холста ${width}×${height} и не будет виден.`, nodeId: node.id, screenId: screen.id });
      } else if (x < 0 || y < 0 || x + w > width || y + h > height) {
        problems.push({ id: `partial-out-${node.id}`, severity: 'info', message: `«${node.name}» частично выходит за границы холста ${width}×${height} и будет обрезан.`, nodeId: node.id, screenId: screen.id });
      }
      if (node.kind === 'Image' && !node.props.resourceId && !node.props.src) {
        problems.push({ id: `image-empty-${node.id}`, severity: 'info', message: `У изображения «${node.name}» не выбран ресурс или URL — будет показана заглушка.`, nodeId: node.id, screenId: screen.id });
      }
      if ((node.kind === 'Video' || node.kind === 'Audio') && !node.props.resourceId && !node.props.src) {
        problems.push({ id: `media-empty-${node.id}`, severity: 'info', message: `У медиаэлемента «${node.name}» не выбран источник.`, nodeId: node.id, screenId: screen.id });
      }
    });
    if (screen.nodes.length === 0) {
      problems.push({ id: `empty-${screen.id}`, severity: 'info', message: `Экран «${screen.name}» пуст.`, screenId: screen.id });
    }
  }

  for (const rule of normalized.logic) {
    if (!rule.enabled) continue;
    if (rule.event === 'onTimer' && (!rule.timerMs || rule.timerMs < 50)) {
      problems.push({ id: `timer-${rule.id}`, severity: 'warning', message: `Правило «${rule.name}»: интервал таймера меньше 50 мс.` });
    }
    const conditions = [rule.condition, ...rule.blocks.map((block) => block.condition)].filter(Boolean);
    for (const condition of conditions) {
      if (condition && !variables.has(condition.variable)) {
        problems.push({ id: `var-${rule.id}-${condition.variable}`, severity: 'warning', message: `Правило «${rule.name}» использует переменную «${condition.variable}», которой нет в списке переменных.` });
      }
    }
    for (const block of rule.blocks) {
      for (const action of block.actions) {
        if ((action.type === 'setVariable' || action.type === 'math') && !variables.has(action.name)) {
          problems.push({ id: `action-var-${rule.id}-${action.id}`, severity: 'warning', message: `Правило «${rule.name}» изменяет переменную «${action.name}», не объявленную в проекте.` });
        }
        if ('targetId' in action && !allNodeIds.has(action.targetId)) {
          problems.push({ id: `target-${rule.id}-${action.id}`, severity: 'error', message: `Правило «${rule.name}» ссылается на удалённый компонент.` });
        }
        if (action.type === 'navigate' && !normalized.screens.some((screen) => screen.id === action.screenId)) {
          problems.push({ id: `nav-${rule.id}-${action.id}`, severity: 'error', message: `Правило «${rule.name}» ведёт на несуществующий экран.` });
        }
      }
      if (block.actions.length === 0) {
        problems.push({ id: `empty-block-${rule.id}-${block.id}`, severity: 'info', message: `В правиле «${rule.name}» есть пустой блок действий.` });
      }
    }
  }

  // Block logic graph diagnostics: detached blocks, empty branches, unknown variables/targets.
  const graph = normalized.logicGraph;
  for (const node of graph.nodes) {
    const title = blockNodeTitle(node, normalized);
    if (node.kind === 'event' && !outgoingWire(graph, node.id, 'flow')) {
      problems.push({ id: `graph-detached-${node.id}`, severity: 'warning', message: `Блок-событие «${title}» ни к чему не подключён и ничего не делает.` });
    }
    if (node.kind === 'condition') {
      if (!outgoingWire(graph, node.id, 'true')) {
        problems.push({ id: `graph-no-true-${node.id}`, severity: 'info', message: `Условие «${title}»: ветвь «Истина» не соединена.` });
      }
      if (!outgoingWire(graph, node.id, 'false')) {
        problems.push({ id: `graph-no-false-${node.id}`, severity: 'info', message: `Условие «${title}»: ветвь «Ложь» не соединена.` });
      }
      if (node.condition && !variables.has(node.condition.variable)) {
        problems.push({ id: `graph-var-${node.id}`, severity: 'warning', message: `Блок «${title}» использует переменную «${node.condition.variable}», которой нет в списке переменных.` });
      }
    }
    if (node.kind === 'action' && node.action) {
      const action = node.action;
      if ((action.type === 'setVariable' || action.type === 'math') && !variables.has(action.name)) {
        problems.push({ id: `graph-action-var-${node.id}`, severity: 'warning', message: `Блок «${title}» изменяет переменную «${action.name}», не объявленную в проекте.` });
      }
      if ('targetId' in action && !allNodeIds.has(action.targetId)) {
        problems.push({ id: `graph-target-${node.id}`, severity: 'error', message: `Блок «${title}» ссылается на удалённый компонент.` });
      }
      if (action.type === 'navigate' && !normalized.screens.some((screen) => screen.id === action.screenId)) {
        problems.push({ id: `graph-nav-${node.id}`, severity: 'error', message: `Блок «${title}» ведёт на несуществующий экран.` });
      }
    }
    if (node.kind !== 'event' && !incomingWire(graph, node.id)) {
      problems.push({ id: `graph-orphan-${node.id}`, severity: 'warning', message: `Блок «${title}» не подключён к событию и не выполняется.` });
    }
    if (node.kind === 'event' && node.event === 'onTimer' && (node.timerMs ?? 1000) < 50) {
      problems.push({ id: `graph-timer-${node.id}`, severity: 'warning', message: `Блок «${title}»: интервал таймера меньше 50 мс.` });
    }
  }

  for (const extension of normalized.extensions) {
    if (!/^\d+\.\d+\.\d+$/.test(extension.version)) {
      problems.push({ id: `ext-version-${extension.id}`, severity: 'warning', message: `Расширение «${extension.name}» имеет версию не по SemVer.` });
    }
    if (!extension.components.length) {
      problems.push({ id: `ext-empty-${extension.id}`, severity: 'info', message: `Расширение «${extension.name}» не содержит компонентов.` });
    }
  }

  if (normalized.version !== APP_VERSION) {
    problems.push({ id: 'format-version', severity: 'error', message: 'Версия формата проекта не совпадает с Tauri Studio 0.1.0.' });
  }
  return problems;
}
