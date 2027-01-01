import { describe, expect, it } from 'vitest';
import { createStudioCommands, filterCommands, type CommandContext } from '../commands';

function makeContext() {
  const calls: string[] = [];
  const ui: Record<string, any> = {
    leftOpen: true,
    rightOpen: true,
    bottomOpen: true,
    showGrid: true,
    snapEnabled: true,
  };
  const state: any = {
    ui,
    selectedIds: [],
    preferences: { density: 'comfortable' },
    setTheme: (theme: string) => calls.push(`theme:${theme}`),
    setPreferences: (patch: any) => calls.push(`prefs:${JSON.stringify(patch)}`),
    addScreen: (type: string) => calls.push(`addScreen:${type}`),
    undo: () => calls.push('undo'),
    redo: () => calls.push('redo'),
    groupSelection: () => calls.push('group'),
    ungroupSelection: () => calls.push('ungroup'),
    duplicateNodes: () => calls.push('duplicate'),
  };
  const ctx: CommandContext = {
    getState: () => state,
    setUI: (patch) => {
      calls.push('setUI');
      Object.assign(ui, patch);
    },
    saveProject: (saveAs) => { calls.push(`save:${Boolean(saveAs)}`); },
    openProject: () => { calls.push('open'); },
    openUpdates: () => { calls.push('updates'); },
    showAbout: () => { calls.push('about'); },
    mod: 'Ctrl',
  };
  return { ctx, state, calls, ui };
}

describe('палитра команд', () => {
  it('создаёт полный каталог с уникальными ID и категориями', () => {
    const { ctx } = makeContext();
    const commands = createStudioCommands(ctx);
    expect(commands.length).toBeGreaterThanOrEqual(35);
    expect(new Set(commands.map((command) => command.id)).size).toBe(commands.length);
    const ids = new Set(commands.map((command) => command.id));
    for (const id of ['view.logic.blocks', 'view.design', 'view.code', 'code.runtime', 'file.save', 'project.screen.add', 'tools.settings', 'tools.about', 'view.theme.light']) {
      expect(ids.has(id)).toBe(true);
    }
    const categories = new Set(commands.map((command) => command.category));
    for (const category of ['Вид', 'Код', 'Панели', 'Файл', 'Проект', 'Правка', 'Инструменты', 'Справка', 'Оформление']) {
      expect(categories.has(category)).toBe(true);
    }
  });

  it('команды меняют состояние через переданный контекст', () => {
    const { ctx, calls, ui } = makeContext();
    const commands = createStudioCommands(ctx);
    const byId = new Map(commands.map((command) => [command.id, command]));
    byId.get('view.logic.blocks')?.run();
    expect(ui.view).toBe('logic');
    expect(ui.logicMode).toBe('blocks');
    byId.get('code.runtime')?.run();
    expect(ui.view).toBe('code');
    expect(ui.codeTab).toBe('runtime');
    byId.get('panel.left')?.run();
    expect(ui.leftOpen).toBe(false);
    byId.get('view.theme.dark')?.run();
    byId.get('file.save')?.run();
    byId.get('file.saveAs')?.run();
    byId.get('tools.about')?.run();
    expect(calls).toContain('theme:dark');
    expect(calls).toContain('save:false');
    expect(calls).toContain('save:true');
    expect(calls).toContain('about');
  });

  it('учитывает живое состояние для подписей переключателей', () => {
    const { ctx, ui } = makeContext();
    ui.leftOpen = false;
    ui.showGrid = false;
    const commands = createStudioCommands(ctx);
    expect(commands.find((command) => command.id === 'panel.left')?.title).toBe('Показать левую панель');
    expect(commands.find((command) => command.id === 'view.grid')?.title).toBe('Показать сетку на холсте');
  });

  it('фильтрует по словам, категории и префиксу > без учёта регистра', () => {
    const { ctx } = makeContext();
    const commands = createStudioCommands(ctx);
    expect(filterCommands(commands, '')).toBe(commands);
    expect(filterCommands(commands, '   >  ')).toBe(commands);
    const runtime = filterCommands(commands, 'RUNTIME');
    expect(runtime[0].id).toBe('code.runtime');
    const blocks = filterCommands(commands, 'блоки');
    expect(blocks.some((command) => command.id === 'view.logic.blocks')).toBe(true);
    const category = filterCommands(commands, 'сборка');
    expect(category.some((command) => command.id === 'tools.build')).toBe(true);
    expect(filterCommands(commands, 'нет-такой-команды-xyz')).toEqual([]);
    // Несколько слов сужают выдачу и не ломают порядок.
    const multi = filterCommands(commands, 'код runtime');
    expect(multi[0]?.id).toBe('code.runtime');
  });
});
