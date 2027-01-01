/**
 * Выполнение установки и удаления.
 *
 * Пакеты npm и Rust-крейты ставятся только настоящими npm и Cargo через
 * нативные команды оболочки Tauri Studio. В браузере эти действия честно
 * недоступны. Адаптеры компонентов — декларативные описания: они не
 * исполняют код и подключаются к проекту как расширения.
 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { InstalledExtension, Project } from '../../studio/model';
import { isValidNpmPackageName, isValidNpmVersionRange } from '../../studio/npmPackages';
import type { CatalogCargoDependency, CatalogItem, CatalogItemDetails, InstallPlan } from '../types';
import {
  toCargoDependency,
  withCargoDependency,
  withNpmPackage,
  withoutCargoDependency,
  withoutNpmPackage,
} from './DependencyManager';
import { adapterRegistry, type AdapterRegistry } from '../adapters/AdapterRegistry';

export interface CatalogCommandResult {
  success: boolean;
  exitCode: number | null;
  log: string;
  command: string;
  workspace: string;
  durationMs: number;
}

export interface InstallOutcome {
  ok: boolean;
  error?: string;
  log: string[];
  commands: string[];
  durationMs?: number;
  workspace?: string;
  projectChanged: boolean;
}

export interface ExecutionCallbacks {
  getProject: () => Project;
  updateProject: (updater: (project: Project) => Project) => void;
  installExtension?: (extension: InstalledExtension) => void;
}

export interface RemoveTarget {
  ecosystem: 'npm' | 'cargo' | 'adapter';
  name: string;
  /** id расширения проекта для адаптера. */
  extensionId?: string;
}

const NATIVE_ONLY_MESSAGE =
  'Нативная установка пакетов доступна только в настольной оболочке Tauri Studio: npm и Cargo запускаются в рабочей папке сборки. В браузере каталог работает для поиска, просмотра, проверки и планирования.';

function splitLog(log: string | undefined): string[] {
  return (log ?? '').split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.length > 0);
}

function failure(error: unknown): InstallOutcome {
  return { ok: false, error: error instanceof Error ? error.message : String(error), log: [], commands: [], projectChanged: false };
}

export class InstallManager {
  constructor(private readonly adapters: AdapterRegistry = adapterRegistry) {}

  private async invokeNpmInstall(identifier: string, pkg: string, version: string): Promise<CatalogCommandResult> {
    return invoke<CatalogCommandResult>('catalog_install_npm', { identifier, package: pkg, version });
  }

  private async invokeNpmRemove(identifier: string, pkg: string): Promise<CatalogCommandResult> {
    return invoke<CatalogCommandResult>('catalog_remove_npm', { identifier, package: pkg });
  }

  private async invokeCrateInstall(identifier: string, pkg: string, version: string, features: string[]): Promise<CatalogCommandResult> {
    return invoke<CatalogCommandResult>('catalog_install_crate', { identifier, package: pkg, version, features });
  }

  private async invokeCrateRemove(identifier: string, pkg: string): Promise<CatalogCommandResult> {
    return invoke<CatalogCommandResult>('catalog_remove_crate', { identifier, package: pkg });
  }

  private async runCommand(
    result: CatalogCommandResult,
    log: string[],
    commands: string[],
    label: string,
  ): Promise<{ ok: boolean; error?: string; durationMs: number; workspace?: string }> {
    commands.push(result.command || label);
    log.push(`$ ${result.command || label}`);
    log.push(...splitLog(result.log));
    if (!result.success) {
      log.push(`${label}: команда завершилась с ошибкой${result.exitCode !== null ? ` (код ${result.exitCode})` : ''}.`);
      return { ok: false, error: `${label}: пакетный менеджер завершился с ошибкой${result.exitCode !== null ? ` (код ${result.exitCode})` : ''}.`, durationMs: result.durationMs, workspace: result.workspace };
    }
    log.push(`${label}: выполнено за ${result.durationMs} мс.`);
    return { ok: true, durationMs: result.durationMs, workspace: result.workspace };
  }

  /** Устанавливает элемент каталога по подготовленному плану. */
  async install(
    item: CatalogItem,
    details: CatalogItemDetails | null | undefined,
    plan: InstallPlan,
    callbacks: ExecutionCallbacks,
  ): Promise<InstallOutcome> {
    if (!plan.canExecute) {
      return { ok: false, error: plan.blockedReason ?? 'Установка заблокирована проверками каталога.', log: [], commands: [], projectChanged: false };
    }
    const project = callbacks.getProject();
    const adapterId = item.kind === 'adapter'
      ? (item.id.startsWith('adapter:') ? item.id.slice('adapter:'.length) : item.name)
      : null;

    if (adapterId) {
      const adapter = this.adapters.get(adapterId) ?? (details?.raw?.adapter as ReturnType<AdapterRegistry['get']>);
      if (!adapter) return { ok: false, error: `Адаптер «${adapterId}» не найден в реестре адаптеров Studio.`, log: [], commands: [], projectChanged: false };
      const result = await this.adapters.install(adapter, project.extensions);
      if (!result.ok) return { ok: false, error: result.error, log: [], commands: [], projectChanged: false };
      const extension = result.extension;
      if (callbacks.installExtension) {
        callbacks.installExtension(extension);
      } else {
        callbacks.updateProject((current) => ({
          ...current,
          extensions: [...current.extensions.filter((entry) => entry.id !== extension.id), extension],
        }));
      }
      const log = [
        `Адаптер «${adapter.name}» ${adapter.version} подключён к проекту как расширение ${extension.id}.`,
        `Компоненты: ${adapter.components.map((component) => component.kind).join(', ')}.`,
        adapter.npmPackage
          ? `Библиотека ${adapter.npmPackage.name}@${adapter.npmPackage.version} добавлена в зависимости проекта и будет установлена npm при сборке.`
          : 'Дополнительные npm-пакеты не требуются.',
        'Код библиотеки при подключении не выполнялся.',
      ];
      return { ok: true, log, commands: [`Регистрация адаптера ${adapter.id} в проекте (декларативное расширение)`], projectChanged: true };
    }

    if (!isTauri()) {
      return { ok: false, error: NATIVE_ONLY_MESSAGE, log: [], commands: [], projectChanged: false };
    }

    const identifier = project.settings.identifier.trim();
    if (!identifier) return { ok: false, error: 'В настройках проекта не указан идентификатор приложения.', log: [], commands: [], projectChanged: false };

    const log: string[] = [];
    const commands: string[] = [];
    let durationMs = 0;
    let workspace: string | undefined;
    let projectChanged = false;

    if (item.source === 'tauri' && item.integration) {
      const integration = item.integration;
      if (integration.cargoPackage) {
        const version = integration.cargoVersion ?? '2';
        const features = integration.cargoFeatures ?? [];
        let result: CatalogCommandResult;
        try {
          result = await this.invokeCrateInstall(identifier, integration.cargoPackage, version, features);
        } catch (error) {
          return { ...failure(error), log, commands, projectChanged };
        }
        const outcome = await this.runCommand(result, log, commands, `cargo add ${integration.cargoPackage}`);
        durationMs += outcome.durationMs;
        workspace = outcome.workspace ?? workspace;
        if (!outcome.ok) return { ok: false, error: outcome.error, log, commands, durationMs, workspace, projectChanged };
        const dependency = toCargoDependency(item, version);
        if (dependency) {
          callbacks.updateProject((current) => withCargoDependency(current, dependency));
          projectChanged = true;
        }
      }
      if (integration.npmPackage) {
        const version = integration.npmVersion ?? '^2';
        let result: CatalogCommandResult;
        try {
          result = await this.invokeNpmInstall(identifier, integration.npmPackage, version);
        } catch (error) {
          return { ...failure(error), log, commands, projectChanged };
        }
        const outcome = await this.runCommand(result, log, commands, `npm install ${integration.npmPackage}`);
        durationMs += outcome.durationMs;
        workspace = outcome.workspace ?? workspace;
        if (!outcome.ok) return { ok: false, error: outcome.error, log, commands, durationMs, workspace, projectChanged };
        callbacks.updateProject((current) => withNpmPackage(current, { name: integration.npmPackage!, version }));
        projectChanged = true;
      }
      return { ok: true, log, commands, durationMs, workspace, projectChanged };
    }

    if (item.kind === 'npm') {
      const version = plan.version;
      if (!isValidNpmPackageName(item.name)) return { ok: false, error: `Некорректное имя npm-пакета «${item.name}».`, log, commands, projectChanged };
      if (!isValidNpmVersionRange(version)) return { ok: false, error: `Некорректная версия «${version}» для npm-пакета ${item.name}.`, log, commands, projectChanged };
      let result: CatalogCommandResult;
      try {
        result = await this.invokeNpmInstall(identifier, item.name, version);
      } catch (error) {
        return { ...failure(error), log, commands, projectChanged };
      }
      const outcome = await this.runCommand(result, log, commands, `npm install ${item.name}`);
      if (!outcome.ok) return { ok: false, error: outcome.error, log, commands, durationMs: outcome.durationMs, workspace: outcome.workspace, projectChanged };
      callbacks.updateProject((current) => withNpmPackage(current, { name: item.name, version }));
      return { ok: true, log, commands, durationMs: outcome.durationMs, workspace: outcome.workspace, projectChanged: true };
    }

    if (item.kind === 'crate') {
      const version = plan.version;
      let result: CatalogCommandResult;
      try {
        result = await this.invokeCrateInstall(identifier, item.name, version, []);
      } catch (error) {
        return { ...failure(error), log, commands, projectChanged };
      }
      const outcome = await this.runCommand(result, log, commands, `cargo add ${item.name}`);
      if (!outcome.ok) return { ok: false, error: outcome.error, log, commands, durationMs: outcome.durationMs, workspace: outcome.workspace, projectChanged };
      const existing = project.cargoDependencies.find((entry) => entry.name === item.name);
      const dependency: CatalogCargoDependency = {
        name: item.name,
        version,
        ...(existing?.features?.length ? { features: existing.features } : {}),
        ...(existing?.permissions?.length ? { permissions: existing.permissions } : {}),
        ...(existing?.pluginInit ? { pluginInit: existing.pluginInit } : {}),
      };
      callbacks.updateProject((current) => withCargoDependency(current, dependency));
      return { ok: true, log, commands, durationMs: outcome.durationMs, workspace: outcome.workspace, projectChanged: true };
    }

    return { ok: false, error: 'Этот элемент каталога нельзя установить пакетным менеджером напрямую.', log, commands, projectChanged };
  }

  /** Удаляет установленную зависимость или адаптер. */
  async remove(target: RemoveTarget, callbacks: ExecutionCallbacks): Promise<InstallOutcome> {
    const project = callbacks.getProject();
    if (target.ecosystem === 'adapter') {
      const extension = project.extensions.find((entry) =>
        (target.extensionId && entry.id === target.extensionId)
        || entry.components.some((component) => component.adapterId === target.name),
      );
      if (!extension) return { ok: false, error: 'Адаптер не подключён к проекту.', log: [], commands: [], projectChanged: false };
      const kinds = new Set(extension.components.map((component) => component.kind));
      const used = project.screens.some((screen) =>
        screen.nodes.some((node) => kinds.has(node.kind) || node.extra?.extensionId === extension.id),
      );
      if (used) {
        return {
          ok: false,
          error: 'Нельзя удалить адаптер: его компоненты используются на экранах. Сначала удалите эти компоненты с холста.',
          log: [],
          commands: [],
          projectChanged: false,
        };
      }
      callbacks.updateProject((current) => ({
        ...current,
        extensions: current.extensions.filter((entry) => entry.id !== extension.id),
      }));
      return {
        ok: true,
        log: [`Адаптер «${extension.name}» ${extension.version} удалён из проекта. Компоненты больше не доступны в палитре.`],
        commands: [`Удаление расширения ${extension.id} из проекта`],
        projectChanged: true,
      };
    }

    if (target.ecosystem === 'npm') {
      const direct = (project.npmPackages ?? []).some((entry) => entry.name === target.name);
      const fromExtension = project.extensions.some((entry) => (entry.npmPackages ?? []).some((pkg) => pkg.name === target.name));
      if (!direct) {
        return {
          ok: false,
          error: fromExtension
            ? `Пакет ${target.name} подключён библиотекой расширения. Удалите соответствующее расширение или адаптер.`
            : `Пакет ${target.name} не указан среди пакетов проекта (возможно, это пакет ядра Tauri Studio).`,
          log: [],
          commands: [],
          projectChanged: false,
        };
      }
      if (!isTauri()) return { ok: false, error: NATIVE_ONLY_MESSAGE, log: [], commands: [], projectChanged: false };
      const identifier = project.settings.identifier.trim();
      if (!identifier) return { ok: false, error: 'В настройках проекта не указан идентификатор приложения.', log: [], commands: [], projectChanged: false };
      const log: string[] = [];
      const commands: string[] = [];
      let result: CatalogCommandResult;
      try {
        result = await this.invokeNpmRemove(identifier, target.name);
      } catch (error) {
        return { ...failure(error), log, commands, projectChanged: false };
      }
      const outcome = await this.runCommand(result, log, commands, `npm uninstall ${target.name}`);
      if (!outcome.ok) return { ok: false, error: outcome.error, log, commands, durationMs: outcome.durationMs, workspace: outcome.workspace, projectChanged: false };
      callbacks.updateProject((current) => withoutNpmPackage(current, target.name));
      return { ok: true, log, commands, durationMs: outcome.durationMs, workspace: outcome.workspace, projectChanged: true };
    }

    const existing = (project.cargoDependencies ?? []).find((entry) => entry.name === target.name);
    if (!existing) return { ok: false, error: `Крейт ${target.name} не указан в зависимостях проекта.`, log: [], commands: [], projectChanged: false };
    if (!isTauri()) return { ok: false, error: NATIVE_ONLY_MESSAGE, log: [], commands: [], projectChanged: false };
    const identifier = project.settings.identifier.trim();
    if (!identifier) return { ok: false, error: 'В настройках проекта не указан идентификатор приложения.', log: [], commands: [], projectChanged: false };
    const log: string[] = [];
    const commands: string[] = [];
    let result: CatalogCommandResult;
    try {
      result = await this.invokeCrateRemove(identifier, target.name);
    } catch (error) {
      return { ...failure(error), log, commands, projectChanged: false };
    }
    const outcome = await this.runCommand(result, log, commands, `cargo remove ${target.name}`);
    if (!outcome.ok) return { ok: false, error: outcome.error, log, commands, durationMs: outcome.durationMs, workspace: outcome.workspace, projectChanged: false };
    callbacks.updateProject((current) => withoutCargoDependency(current, target.name));
    return { ok: true, log, commands, durationMs: outcome.durationMs, workspace: outcome.workspace, projectChanged: true };
  }
}

export const installManager = new InstallManager();
