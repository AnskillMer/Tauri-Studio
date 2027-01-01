/**
 * Планирование установки, обновления и удаления.
 *
 * План показывает пользователю, что именно будет установлено, какие
 * зависимости подтянет пакетный менеджер, какие файлы изменятся, какие
 * разрешения Tauri понадобятся и какие есть предупреждения. Никаких фиктивных
 * статусов: если пакет нельзя установить штатным менеджером, план это честно
 * сообщает через blockedReason.
 */
import {
  CORE_NPM_PACKAGES,
  resolveProjectNpmPackages,
  type NpmPackageRequirement,
} from '../../studio/npmPackages';
import type { Project } from '../../studio/model';
import { validateCargoDependency } from '../../studio/model';
import type {
  CatalogCargoDependency,
  CatalogDependencyRef,
  CatalogEnvironment,
  CatalogInstallState,
  CatalogItem,
  CatalogItemDetails,
  CompatibilityReport,
  InstallAction,
  InstallPlan,
  InstallPlanFile,
  SecurityReport,
} from '../types';

export interface InstalledDependencyRecord {
  name: string;
  version: string;
  ecosystem: 'npm' | 'cargo' | 'adapter';
  source: string;
  itemId?: string;
}

/** Все зависимости, которые сейчас записаны в проект (npm, Cargo, адаптеры). */
export function listInstalledDependencies(project: Project): InstalledDependencyRecord[] {
  const records: InstalledDependencyRecord[] = [];
  const seen = new Set<string>();
  const push = (record: InstalledDependencyRecord) => {
    const key = `${record.ecosystem}:${record.name.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    records.push(record);
  };
  for (const core of CORE_NPM_PACKAGES) push({ name: core.name, version: core.version, ecosystem: 'npm', source: 'ядро Tauri Studio' });
  let resolution: ReturnType<typeof resolveProjectNpmPackages> | null = null;
  try {
    resolution = resolveProjectNpmPackages(project);
  } catch {
    resolution = null;
  }
  if (resolution) {
    for (const entry of resolution.entries) push({ name: entry.name, version: entry.version, ecosystem: 'npm', source: entry.source });
  }
  for (const requirement of project.npmPackages ?? []) {
    push({ name: requirement.name, version: requirement.version, ecosystem: 'npm', source: 'пакет проекта' });
  }
  for (const dependency of project.cargoDependencies ?? []) {
    push({
      name: dependency.name,
      version: dependency.version,
      ecosystem: 'cargo',
      source: dependency.pluginInit || dependency.permissions?.length ? 'Tauri-интеграция' : 'Rust-крейт',
    });
  }
  for (const extension of project.extensions ?? []) {
    for (const component of extension.components ?? []) {
      if (component.adapterId) {
        push({ name: component.adapterId, version: extension.version, ecosystem: 'adapter', source: `адаптер «${extension.name}»` });
      }
    }
  }
  return records;
}

function adapterIdOf(item: CatalogItem): string | null {
  if (item.kind !== 'adapter') return null;
  if (item.id.startsWith('adapter:')) return item.id.slice('adapter:'.length);
  return item.name;
}

/** Проверяет, установлен ли элемент каталога в проект. */
export function detectInstallState(project: Project, item: CatalogItem): CatalogInstallState {
  const adapterId = adapterIdOf(item);
  if (adapterId) {
    const extension = project.extensions.find((entry) => entry.components.some((component) => component.adapterId === adapterId) || entry.id === `studio.adapter.${adapterId}`);
    if (extension) return { installed: true, version: extension.version, source: item.source };
    return { installed: false, source: item.source };
  }
  const integration = item.integration;
  if (integration && item.source === 'tauri') {
    const cargo = integration.cargoPackage ? project.cargoDependencies.find((entry) => entry.name === integration.cargoPackage) : undefined;
    const npm = integration.npmPackage ? project.npmPackages.find((entry) => entry.name === integration.npmPackage) : undefined;
    const hasCargo = !integration.cargoPackage || Boolean(cargo);
    const hasNpm = !integration.npmPackage || Boolean(npm);
    const hasAnyPackage = Boolean(integration.cargoPackage || integration.npmPackage);
    if (hasAnyPackage && hasCargo && hasNpm && (cargo || npm)) {
      const versions = [cargo?.version, npm?.version].filter((value): value is string => Boolean(value));
      return { installed: true, version: versions[0] ?? item.version, source: 'проект', latestVersion: item.version };
    }
    return { installed: false, source: 'проект' };
  }
  if (item.kind === 'npm') {
    const direct = project.npmPackages.find((entry) => entry.name === item.name);
    if (direct) return { installed: true, version: direct.version, source: 'npmPackages проекта', latestVersion: item.version };
    const fromExtension = project.extensions.flatMap((extension) => extension.npmPackages ?? []).find((entry) => entry.name === item.name);
    if (fromExtension) return { installed: true, version: fromExtension.version, source: 'библиотека расширения', latestVersion: item.version };
    const core = CORE_NPM_PACKAGES.find((entry) => entry.name === item.name);
    if (core) return { installed: true, version: core.version, source: 'ядро Tauri Studio', latestVersion: item.version };
    return { installed: false, source: 'проект' };
  }
  if (item.kind === 'crate') {
    const direct = project.cargoDependencies.find((entry) => entry.name === item.name);
    if (direct) return { installed: true, version: direct.version, source: 'cargoDependencies проекта', latestVersion: item.version };
    return { installed: false, source: 'проект' };
  }
  return { installed: false, source: 'проект' };
}

function isValidVersion(version: string | undefined): version is string {
  return Boolean(version && version.trim() && version !== '—' && /^[A-Za-z0-9*^~<>=|.,+ -]{1,64}$/.test(version.trim()));
}

export interface BuildPlanArgs {
  project: Project;
  item: CatalogItem;
  details?: CatalogItemDetails | null;
  environment: CatalogEnvironment;
  security: SecurityReport;
  compatibility: CompatibilityReport;
}

const ADAPTER_FILES: InstallPlanFile[] = [
  { path: '.tauri-studio.json', description: 'В проект добавляется расширение с компонентами адаптера (палитра, холст, инспектор).' },
  { path: 'localStorage Studio', description: 'Адаптер сохраняется в локальном реестре адаптеров.' },
];

/** Строит подробный план установки для элемента каталога. */
export function buildInstallPlan(args: BuildPlanArgs): InstallPlan {
  const { project, item, details, security, compatibility } = args;
  const merged = (details ?? item) as CatalogItemDetails;
  const state = detectInstallState(project, item);
  const version = merged.version && merged.version !== '—' ? merged.version : item.version;
  const warnings: string[] = [];
  const files: InstallPlanFile[] = [];
  const commands: string[] = [];
  const permissions = [...(merged.integration?.permissions ?? [])];
  const dependencies: CatalogDependencyRef[] = [];
  let manager: InstallPlan['manager'] = 'npm';
  let blockedReason: string | undefined;
  let canExecute = true;
  let action: InstallAction = 'install';
  const replaces: { name: string; from: string; to: string }[] = [];

  for (const note of merged.providerNotes ?? []) warnings.push(note);

  if (compatibility.status === 'incompatible') {
    const errors = compatibility.issues.filter((issue) => issue.severity === 'error').map((issue) => issue.message);
    blockedReason = `Проверка совместимости не пройдена: ${errors.join(' ')}`;
    canExecute = false;
  }

  const adapterId = adapterIdOf(item);
  if (adapterId) {
    manager = 'adapter';
    files.push(...ADAPTER_FILES);
    commands.push('Регистрация адаптера в проекте (описание компонентов, без выполнения кода библиотеки)');
    const extension = project.extensions.find((entry) => entry.id === `studio.adapter.${adapterId}`);
    if (extension) {
      action = extension.version !== version ? 'update' : 'install';
      if (extension.version === version) warnings.push('Адаптер уже подключён к проекту — повторная установка обновит его описание.');
      replaces.push({ name: adapterId, from: extension.version, to: version });
    }
    if (item.raw?.npmPackage) {
      const pkg = item.raw.npmPackage as NpmPackageRequirement;
      if (pkg?.name) {
        dependencies.push({ name: pkg.name, version: pkg.version ?? version, ecosystem: 'npm', kind: 'normal' });
        files.push({ path: 'package.json', description: `Библиотека адаптера ${pkg.name}@${pkg.version ?? version} будет добавлена в зависимости проекта.` });
      }
    }
  } else if (item.source === 'github') {
    manager = 'npm';
    canExecute = false;
    blockedReason = blockedReason ?? 'GitHub-репозиторий не устанавливается напрямую пакетными менеджерами. Если проект публикует npm-пакет или крейт, найдите его в разделах npm/crates.';
    warnings.push('Каталог не скачивает и не собирает произвольные репозитории с GitHub.');
  } else if (item.source === 'tauri' && item.integration) {
    const integration = item.integration;
    const hasCargo = Boolean(integration.cargoPackage);
    const hasNpm = Boolean(integration.npmPackage);
    if (!hasCargo && !hasNpm) {
      manager = 'npm';
      canExecute = false;
      blockedReason = blockedReason ?? 'Встроенная возможность Tauri 2 не требует установки пакетов: она доступна через @tauri-apps/api и ядро Tauri. Проверьте разрешения capabilities и пример подключения.';
    } else {
      manager = hasCargo && hasNpm ? 'npm+cargo' : hasCargo ? 'cargo' : 'npm';
      if (hasCargo) {
        const cargoVersion = integration.cargoVersion ?? '2';
        commands.push(`cargo add ${integration.cargoPackage}@${cargoVersion}${integration.cargoFeatures?.length ? ` --features ${integration.cargoFeatures.join(',')}` : ''}`);
        files.push({ path: 'src-tauri/Cargo.toml', description: `Добавляется крейт ${integration.cargoPackage} ${cargoVersion}.` });
        files.push({ path: 'src-tauri/Cargo.lock', description: 'Обновляется lock-файл Cargo.' });
        dependencies.push({ name: integration.cargoPackage!, version: cargoVersion, ecosystem: 'cargo', kind: 'normal' });
        const existingCargo = project.cargoDependencies.find((entry) => entry.name === integration.cargoPackage);
        if (existingCargo && existingCargo.version !== cargoVersion) replaces.push({ name: integration.cargoPackage!, from: existingCargo.version, to: cargoVersion });
        if (integration.pluginInit) {
          files.push({ path: 'src-tauri/src/lib.rs', description: `Плагин инициализируется автоматически: .plugin(${integration.pluginInit}::init()).` });
        } else {
          warnings.push('Для этого плагина автоматическая инициализация через ::init() не подходит: добавьте подключение вручную в src-tauri/src/lib.rs (см. пример на странице пакета).');
        }
        if (integration.permissions.length) {
          files.push({ path: 'src-tauri/capabilities/default.json', description: `Добавляются разрешения: ${integration.permissions.join(', ')}.` });
        }
      }
      if (hasNpm) {
        const npmVersion = integration.npmVersion ?? '^2';
        commands.push(`npm install --ignore-scripts --no-audit --no-fund ${integration.npmPackage}@${npmVersion}`);
        files.push({ path: 'package.json', description: `Добавляется пакет ${integration.npmPackage} ${npmVersion}.` });
        files.push({ path: 'package-lock.json', description: 'Обновляется lock-файл npm.' });
        dependencies.push({ name: integration.npmPackage!, version: npmVersion, ecosystem: 'npm', kind: 'normal' });
        const existingNpm = project.npmPackages.find((entry) => entry.name === integration.npmPackage);
        if (existingNpm && existingNpm.version !== npmVersion) replaces.push({ name: integration.npmPackage!, from: existingNpm.version, to: npmVersion });
      }
      if (integration.cargoPackage || integration.npmPackage) {
        action = state.installed && state.version !== version ? 'update' : 'install';
        if (state.installed && state.version && state.version !== version) action = 'update';
      }
    }
  } else {
    const ecosystem: 'npm' | 'cargo' = item.kind === 'crate' ? 'cargo' : 'npm';
    manager = ecosystem;
    if (!isValidVersion(version)) {
      canExecute = false;
      blockedReason = blockedReason ?? 'Не удалось определить корректную версию пакета в реестре.';
    }
    if (ecosystem === 'npm') {
      if (item.name === 'react' || item.name === 'react-dom' || item.name === '@tauri-apps/api') {
        warnings.push(`Пакет ${item.name} входит в ядро сгенерированного приложения (React 19 / @tauri-apps/api 2). Замена версии может конфликтовать со сборкой.`);
        if ((item.name === 'react' || item.name === 'react-dom') && !/^(\^|~)?19(\.|$)/.test(version)) {
          canExecute = false;
          blockedReason = blockedReason ?? `Ядро Tauri Studio использует React 19; версия ${version} несовместима со сборкой.`;
        }
      }
      for (const dependency of merged.dependencies ?? []) {
        if (dependency.kind === 'peer' && (dependency.name === 'react' || dependency.name === 'react-dom')) {
          const required = dependency.version;
          if (!/19/.test(required) && !/>=?\s*(1[0-8]|0)\./.test(required) && !required.includes('*')) {
            warnings.push(`peerDependency ${dependency.name} «${required}» может не подойти к React 19 в сгенерированном приложении.`);
          }
        }
      }
      commands.push(`npm install --ignore-scripts --no-audit --no-fund ${item.name}@${version}`);
      files.push({ path: 'package.json', description: `Добавляется пакет ${item.name} ${version}.` });
      files.push({ path: 'package-lock.json', description: 'Обновляется lock-файл npm.' });
      files.push({ path: 'node_modules/', description: 'Пакет скачивается в рабочую папку сборки реальным npm.' });
      if (merged.raw?.hasInstallScript) warnings.push('У пакета есть install-скрипты: при установке каталогом они отключены (--ignore-scripts). При обычном npm install они могут выполниться.');
      const existing = project.npmPackages.find((entry) => entry.name === item.name);
      if (existing) {
        if (existing.version === version) warnings.push(`Пакет ${item.name}@${existing.version} уже указан в проекте — команда переустановит его в рабочей папке.`);
        else {
          action = 'update';
          replaces.push({ name: item.name, from: existing.version, to: version });
        }
      }
    } else {
      commands.push(`cargo add ${item.name}@${version}`);
      files.push({ path: 'src-tauri/Cargo.toml', description: `Добавляется крейт ${item.name} ${version}.` });
      files.push({ path: 'src-tauri/Cargo.lock', description: 'Обновляется lock-файл Cargo.' });
      files.push({ path: 'src-tauri/target/', description: 'Крейт собирается в рабочей папке реальным Cargo.' });
      const existing = project.cargoDependencies.find((entry) => entry.name === item.name);
      if (existing) {
        if (existing.version === version) warnings.push(`Крейт ${item.name}@${existing.version} уже указан в проекте — команда переустановит его в рабочей папке.`);
        else {
          action = 'update';
          replaces.push({ name: item.name, from: existing.version, to: version });
        }
      }
      const existingCargo = project.cargoDependencies.find((entry) => entry.name === item.name);
      if (existingCargo && (existingCargo.permissions?.length || existingCargo.pluginInit)) {
        permissions.push(...(existingCargo.permissions ?? []));
      }
    }
  }

  if (state.installed && state.source && !adapterId && item.source !== 'tauri' && action === 'install') {
    // Установлено в проект и версии совпадают — это переустановка/проверка.
  }

  for (const dependency of merged.dependencies ?? []) {
    if (!dependencies.some((entry) => entry.name === dependency.name && entry.ecosystem === dependency.ecosystem)) {
      dependencies.push(dependency);
    }
  }

  if (security.risk === 'high') warnings.push('Проверка безопасности выявила признаки высокого риска: внимательно просмотрите отчёт перед установкой.');
  if (security.vulnerabilities.ids.length) warnings.push(`Известные уязвимости: ${security.vulnerabilities.ids.join(', ')}.`);
  if (security.license.warning) warnings.push(security.license.warning);
  if (security.vulnerabilities.status === 'unavailable' && !adapterId) warnings.push(security.vulnerabilities.note);

  const summaryParts: string[] = [];
  if (manager === 'adapter') summaryParts.push(`Подключить адаптер компонентов «${merged.title}» ${version}`);
  else if (manager === 'npm+cargo') summaryParts.push(`Установить Tauri-плагин «${merged.title}»: ${item.integration?.cargoPackage} (Cargo) и ${item.integration?.npmPackage} (npm)`);
  else if (manager === 'cargo') summaryParts.push(`Установить Rust-крейт ${item.name}@${version} через Cargo`);
  else summaryParts.push(`Установить npm-пакет ${item.name}@${version} через npm`);
  if (action === 'update') summaryParts.push('(обновление существующей записи в проекте)');

  return {
    action,
    itemId: item.id,
    name: adapterId ?? (item.source === 'tauri' ? (item.integration?.cargoPackage ?? item.integration?.npmPackage ?? item.name) : item.name),
    title: merged.title,
    version,
    manager,
    summary: summaryParts.join(' '),
    dependencies,
    files,
    permissions: [...new Set(permissions)],
    compatibility,
    security,
    warnings: [...new Set(warnings)],
    commands: canExecute ? commands : [],
    canExecute: canExecute && !blockedReason,
    ...(blockedReason ? { blockedReason } : {}),
    ...(replaces.length ? { replaces } : {}),
  };
}

/** Преобразует запись плана в сохраняемую зависимость Cargo. */
export function toCargoDependency(item: CatalogItem, version: string): CatalogCargoDependency | null {
  const integration = item.integration;
  if (integration?.cargoPackage) {
    const dependency = {
      name: integration.cargoPackage,
      version: integration.cargoVersion ?? '2',
      ...(integration.cargoFeatures?.length ? { features: integration.cargoFeatures } : {}),
      ...(integration.permissions.length ? { permissions: integration.permissions } : {}),
      ...(integration.pluginInit ? { pluginInit: integration.pluginInit } : {}),
    };
    // Проверяем тем же валидатором, что и модель проекта.
    validateCargoDependency(dependency, 'cargoDependencies[0]');
    return dependency;
  }
  if (item.kind === 'crate') {
    const dependency = { name: item.name, version };
    validateCargoDependency(dependency, 'cargoDependencies[0]');
    return dependency;
  }
  return null;
}

/** Редактирует проект: добавляет/заменяет npm-пакет. Чистая функция для store. */
export function withNpmPackage(project: Project, requirement: NpmPackageRequirement): Project {
  const next: NpmPackageRequirement[] = (project.npmPackages ?? []).filter((entry) => entry.name !== requirement.name);
  next.push(requirement);
  return { ...project, npmPackages: next };
}

/** Редактирует проект: удаляет npm-пакет. */
export function withoutNpmPackage(project: Project, name: string): Project {
  return { ...project, npmPackages: (project.npmPackages ?? []).filter((entry) => entry.name !== name) };
}

/** Редактирует проект: добавляет/заменяет Cargo-зависимость. */
export function withCargoDependency(project: Project, dependency: CatalogCargoDependency): Project {
  const validated = validateCargoDependency(dependency, 'cargoDependencies');
  const existing = (project.cargoDependencies ?? []).find((entry) => entry.name === validated.name);
  const merged: CatalogCargoDependency = existing
    ? {
        ...existing,
        ...validated,
        ...(validated.features?.length ? { features: validated.features } : existing.features?.length ? { features: existing.features } : {}),
        ...(validated.permissions?.length ? { permissions: validated.permissions } : existing.permissions?.length ? { permissions: existing.permissions } : {}),
        ...(validated.pluginInit ? { pluginInit: validated.pluginInit } : existing.pluginInit ? { pluginInit: existing.pluginInit } : {}),
      }
    : validated;
  const next = (project.cargoDependencies ?? []).filter((entry) => entry.name !== validated.name);
  next.push(merged);
  return { ...project, cargoDependencies: next };
}

/** Редактирует проект: удаляет Cargo-зависимость. */
export function withoutCargoDependency(project: Project, name: string): Project {
  return { ...project, cargoDependencies: (project.cargoDependencies ?? []).filter((entry) => entry.name !== name) };
}
