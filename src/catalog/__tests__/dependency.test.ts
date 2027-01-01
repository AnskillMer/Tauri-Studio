import { describe, expect, it } from 'vitest';
import { createStarterProject, normalizeProject, validateCargoDependency } from '../../studio/model';
import { BUILTIN_ADAPTERS } from '../adapters/builtinAdapters';
import { adapterToCatalogItems } from '../adapters/AdapterRegistry';
import { collectUsedExternalAdapters, generateAdaptersSource } from '../adapters/generateAdapters';
import {
  buildInstallPlan,
  detectInstallState,
  listInstalledDependencies,
  toCargoDependency,
  withCargoDependency,
  withoutCargoDependency,
  withNpmPackage,
} from '../dependency/DependencyManager';
import { CatalogCache } from '../cache/cache';
import { TauriProvider } from '../providers/TauriProvider';
import type { CatalogItem, CatalogItemDetails, CompatibilityReport, SecurityReport } from '../types';

function makeItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: 'npm:demo',
    name: 'demo',
    title: 'Demo',
    description: 'Пакет',
    kind: 'npm',
    source: 'npm',
    version: '2.0.0',
    license: 'MIT',
    repository: 'https://github.com/example/demo',
    keywords: [],
    categories: [],
    technologies: ['npm'],
    ...overrides,
  };
}

const okCompatibility: CompatibilityReport = { status: 'compatible', issues: [], checkedAgainst: [], notes: [] };
const safeSecurity: SecurityReport = {
  risk: 'low',
  license: { id: 'MIT', category: 'permissive', summary: '' },
  source: { provider: 'npm', trustedRegistry: true },
  flags: [],
  vulnerabilities: { status: 'checked', ids: [], summaries: [], note: '' },
  disclaimer: '',
};

function plan(project: ReturnType<typeof createStarterProject>, item: CatalogItem, options: Partial<{ details: CatalogItemDetails; compatibility: CompatibilityReport; security: SecurityReport }> = {}) {
  const environment = {
    react: '19.0.0',
    typescript: '5.x',
    tauri: '2.x',
    studio: '0.2.0',
    node: '22.11.0',
    native: true,
    toolchainChecked: true,
  };
  return buildInstallPlan({
    project,
    item,
    details: options.details ?? null,
    environment,
    security: options.security ?? safeSecurity,
    compatibility: options.compatibility ?? okCompatibility,
  });
}

describe('планирование установки', () => {
  it('строит реальный план npm-установки с командой, файлами и предупреждением о скриптах', () => {
    const project = createStarterProject('План npm');
    const item = makeItem({ raw: { hasInstallScript: true, dependencies: { left: '^1.0.0' } } });
    const details: CatalogItemDetails = {
      ...item,
      versions: [{ version: '2.0.0' }, { version: '1.5.0' }],
      dependencies: [{ name: 'left-pad', version: '^1.0.0', ecosystem: 'npm' }],
    };
    const result = plan(project, item, { details });
    expect(result.manager).toBe('npm');
    expect(result.action).toBe('install');
    expect(result.canExecute).toBe(true);
    expect(result.commands).toEqual(['npm install --ignore-scripts --no-audit --no-fund demo@2.0.0']);
    expect(result.files.map((file) => file.path)).toContain('package.json');
    expect(result.dependencies.map((dep) => dep.name)).toContain('left-pad');
    expect(result.warnings.some((warning) => /install-скрипт/i.test(warning))).toBe(true);
  });

  it('строит план Cargo-установки и показывает замену версии', () => {
    let project = createStarterProject('План cargo');
    project = withCargoDependency(project, { name: 'serde', version: '1.0.100' });
    const item = makeItem({ id: 'crates:serde', name: 'serde', title: 'serde', kind: 'crate', source: 'crates', version: '1.0.210', license: 'MIT OR Apache-2.0' });
    const result = plan(project, item);
    expect(result.manager).toBe('cargo');
    expect(result.action).toBe('update');
    expect(result.commands).toEqual(['cargo add serde@1.0.210']);
    expect(result.replaces).toEqual([{ name: 'serde', from: '1.0.100', to: '1.0.210' }]);
    expect(result.files.map((file) => file.path)).toContain('src-tauri/Cargo.toml');
  });

  it('для Tauri-плагина ставит и crate, и npm, добавляя разрешения и pluginInit', async () => {
    const project = createStarterProject('План плагина');
    const provider = new TauriProvider(new CatalogCache('test-tauri-v1', null));
    const fs = (await provider.search({ query: 'файловая система' })).items.find((item) => item.name === 'fs');
    expect(fs).toBeTruthy();
    const result = plan(project, fs!);
    expect(result.manager).toBe('npm+cargo');
    expect(result.commands.some((command) => command.includes('cargo add tauri-plugin-fs@2'))).toBe(true);
    expect(result.commands.some((command) => command.includes('npm install --ignore-scripts --no-audit --no-fund @tauri-apps/plugin-fs@'))).toBe(true);
    expect(result.permissions).toContain('fs:default');
    expect(result.files.some((file) => file.path === 'src-tauri/capabilities/default.json')).toBe(true);
    expect(result.files.some((file) => /lib\.rs/.test(file.path))).toBe(true);
    expect(result.canExecute).toBe(true);
  });

  it('для special-init плагина предупреждает о ручной инициализации', async () => {
    const project = createStarterProject('План single-instance');
    const provider = new TauriProvider(new CatalogCache('test-tauri-v2', null));
    const single = (await provider.search({ query: 'single-instance' })).items.find((item) => item.name === 'single-instance');
    expect(single).toBeTruthy();
    const result = plan(project, single!);
    expect(result.manager).toBe('cargo');
    expect(result.warnings.some((warning) => /ручную|вручную/i.test(warning))).toBe(true);
  });

  it('для встроенной возможности Tauri без пакетов честно блокирует установку', async () => {
    const project = createStarterProject('План core');
    const provider = new TauriProvider(new CatalogCache('test-tauri-v3', null));
    const core = (await provider.search({ query: '' })).items.find((item) => item.kind === 'tauri-api' && !item.integration?.cargoPackage && !item.integration?.npmPackage);
    expect(core).toBeTruthy();
    const result = plan(project, core!);
    expect(result.canExecute).toBe(false);
    expect(result.blockedReason).toMatch(/не требует установки пакетов/i);
    expect(result.commands).toEqual([]);
  });

  it('GitHub-элементы не устанавливаются пакетными менеджерами', () => {
    const project = createStarterProject('План github');
    const item = makeItem({ id: 'github:a/b', name: 'a/b', kind: 'github', source: 'github' });
    const result = plan(project, item);
    expect(result.canExecute).toBe(false);
    expect(result.blockedReason).toMatch(/GitHub/);
    expect(result.commands).toEqual([]);
  });

  it('блокирует установку при несовместимости и при несовместимой версии React', () => {
    const project = createStarterProject('План блок');
    const incompatible = plan(project, makeItem(), {
      compatibility: { ...okCompatibility, status: 'incompatible', issues: [{ severity: 'error', message: 'Нужен React 18' }] },
    });
    expect(incompatible.canExecute).toBe(false);
    expect(incompatible.blockedReason).toMatch(/Нужен React 18/);

    const react = plan(project, makeItem({ id: 'npm:react', name: 'react', title: 'React', version: '18.2.0' }));
    expect(react.canExecute).toBe(false);
    expect(react.blockedReason).toMatch(/React 19/);
    expect(react.commands).toEqual([]);
  });

  it('для адаптера планирует подключение расширения и библиотеки npm без выполнения кода', () => {
    const project = createStarterProject('План адаптер');
    const rechartsItem = adapterToCatalogItems(BUILTIN_ADAPTERS.find((adapter) => adapter.id === 'recharts')!)[0];
    const result = plan(project, rechartsItem);
    expect(result.manager).toBe('adapter');
    expect(result.action).toBe('install');
    expect(result.canExecute).toBe(true);
    expect(result.files.some((file) => file.path === '.tauri-studio.json')).toBe(true);
    expect(result.files.some((file) => file.path === 'package.json')).toBe(true);
    expect(result.dependencies.some((dep) => dep.name === 'recharts' && dep.ecosystem === 'npm')).toBe(true);
    expect(result.commands.join(' ')).toMatch(/без выполнения кода/);
  });
});

describe('состояние установки и зависимости проекта', () => {
  it('определяет установленные пакеты и обновления по версии', () => {
    let project = createStarterProject('Состояние');
    const item = makeItem({ name: 'demo', version: '2.0.0' });
    expect(detectInstallState(project, item).installed).toBe(false);
    project = withNpmPackage(project, { name: 'demo', version: '1.0.0' });
    const state = detectInstallState(project, item);
    expect(state.installed).toBe(true);
    expect(state.version).toBe('1.0.0');
    expect(listInstalledDependencies(project).some((record) => record.name === 'demo' && record.ecosystem === 'npm')).toBe(true);
    project = withNpmPackage(project, { name: 'demo', version: '2.0.0' });
    expect(detectInstallState(project, item).installed).toBe(true);
  });

  it('при обновлении Cargo-зависимости сохраняет features, permissions и pluginInit', () => {
    let project = createStarterProject('Cargo merge');
    project = withCargoDependency(project, {
      name: 'tauri-plugin-fs',
      version: '2.0.0',
      features: ['watch'],
      permissions: ['fs:default'],
      pluginInit: 'tauri_plugin_fs',
    });
    project = withCargoDependency(project, { name: 'tauri-plugin-fs', version: '2.1.0' });
    const merged = project.cargoDependencies.find((entry) => entry.name === 'tauri-plugin-fs');
    expect(merged).toMatchObject({
      version: '2.1.0',
      features: ['watch'],
      permissions: ['fs:default'],
      pluginInit: 'tauri_plugin_fs',
    });
    project = withoutCargoDependency(project, 'tauri-plugin-fs');
    expect(project.cargoDependencies).toEqual([]);
  });

  it('преобразует Tauri-плагин в сохраняемую Cargo-зависимость и валидирует её', async () => {
    const provider = new TauriProvider(new CatalogCache('test-tauri-v4', null));
    const download = (await provider.search({ query: 'upload' })).items.find((item) => item.name === 'upload');
    expect(download).toBeTruthy();
    const dependency = toCargoDependency(download!, '2');
    expect(dependency?.name).toBe('tauri-plugin-upload');
    expect(dependency?.pluginInit).toBe('tauri_plugin_upload');
    expect(dependency?.permissions?.length).toBeGreaterThan(0);
    expect(() => validateCargoDependency({ name: 'Bad Name', version: '1.0.0' })).toThrow();
    expect(toCargoDependency(makeItem(), '1.0.0')).toBeNull();
  });

  it('нормализация проекта сохраняет cargoDependencies и поля адаптеров расширений', () => {
    let project = createStarterProject('Раундтрип');
    project = withCargoDependency(project, {
      name: 'tauri-plugin-fs',
      version: '2',
      features: ['watch'],
      permissions: ['fs:default'],
      pluginInit: 'tauri_plugin_fs',
    });
    const normalized = normalizeProject(JSON.parse(JSON.stringify(project)));
    expect(normalized.cargoDependencies).toEqual(project.cargoDependencies);

    // Старый проект без cargoDependencies получает пустой список без потери данных.
    const legacy = JSON.parse(JSON.stringify(project)) as Record<string, unknown>;
    delete legacy.cargoDependencies;
    expect(normalizeProject(legacy).cargoDependencies).toEqual([]);
  });
});

describe('генерация внешних адаптеров', () => {
  it('без использованных внешних компонентов адаптеры не генерируются', () => {
    const project = createStarterProject('Без графиков');
    expect(collectUsedExternalAdapters(project)).toEqual([]);
    expect(generateAdaptersSource(project)).toBeNull();
  });

  it('генерирует src/adapters.tsx с реальным импортом recharts только для добавленного компонента', async () => {
    const project = createStarterProject('С графиком');
    const adapter = BUILTIN_ADAPTERS.find((entry) => entry.id === 'recharts')!;
    const node = { ...project.screens[0].nodes[0], id: 'chart-node', kind: 'RechartsAreaChart' };
    project.screens[0].nodes.push(node);
    // Компонент появляется в проекте только после установки расширения адаптера.
    const { adapterToExtensionPackage } = await import('../adapters/AdapterRegistry');
    const pkg = adapterToExtensionPackage(adapter);
    const { installExtensionPackage } = await import('../../studio/extensions');
    const installed = await installExtensionPackage(pkg, project.extensions);
    expect(installed.ok).toBe(true);
    if (installed.ok) project.extensions.push(installed.extension);

    const used = collectUsedExternalAdapters(project);
    expect(used.map((entry) => entry.exportName)).toEqual(['RechartsAreaChart']);
    const source = generateAdaptersSource(project);
    expect(source).toBeTruthy();
    expect(source).toContain("import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';");
    expect(source).toContain('export function RechartsAreaChart');
    expect(source).toContain('export const adapters');
    expect(source).not.toContain('RechartsBarChart');
    expect(source).not.toContain('eval(');
    // Предпросмотр без adapters использует честную заглушку, а не фиктивные данные.
    expect(source).toContain('chartData');
  });
});
