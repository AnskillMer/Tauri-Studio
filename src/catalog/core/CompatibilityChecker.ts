/**
 * Проверка совместимости пакета со средой Tauri Studio и сгенерированного
 * приложения: React 19, TypeScript, Tauri 2, версии Node/Rust из отчёта
 * инструментов, peerDependencies, engines, rust_version и платформы Tauri.
 */
import type {
  CatalogEnvironment,
  CatalogItem,
  CatalogItemDetails,
  CompatibilityIssue,
  CompatibilityReport,
} from '../types';
import { parseVersion, rangeAllows } from '../search/SearchEngine';

export const STUDIO_REACT_MAJOR = '19.0.0';
export const STUDIO_TAURI_MAJOR = '2.0.0';

/** Среда браузерного предпросмотра/IDE без нативного отчёта о тулчейне. */
export function detectCatalogEnvironment(native = false, report?: Partial<CatalogEnvironment>): CatalogEnvironment {
  let os: string | undefined;
  try {
    if (typeof navigator !== 'undefined') {
      const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || '';
      os = platform ? platform.toLowerCase() : undefined;
    }
  } catch {
    os = undefined;
  }
  return {
    react: '19.0.0',
    typescript: '5.x',
    tauri: '2.x',
    studio: '0.2.0',
    native,
    toolchainChecked: Boolean(report?.toolchainChecked),
    ...(os ? { os } : {}),
    ...(report ?? {}),
  };
}

function compareSemverLoose(a: string, b: string): number | null {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] > right[index] ? 1 : -1;
  }
  return 0;
}

function nodeSatisfies(range: string, nodeVersion: string): boolean | null {
  const clean = nodeVersion.trim().replace(/^v/i, '');
  if (!clean || !parseVersion(clean)) return null;
  if (/^[A-Za-z0-9*^~<>=|. -]+$/.test(range.trim())) return rangeAllows(range.trim(), clean);
  return null;
}

function normalizeOs(os: string | undefined): 'windows' | 'macos' | 'linux' | 'android' | 'ios' | undefined {
  const value = (os ?? '').toLowerCase();
  if (!value) return undefined;
  if (value.includes('win')) return 'windows';
  if (value.includes('mac') || value.includes('darwin')) return 'macos';
  if (value.includes('linux') && !value.includes('android')) return 'linux';
  if (value.includes('android')) return 'android';
  if (value.includes('iphone') || value.includes('ipad') || value.includes('ios')) return 'ios';
  return undefined;
}

export interface CompatibilityOptions {
  /** Целевая платформа проекта (desktop/mobile), если известна. */
  target?: 'desktop' | 'mobile';
}

export function checkCompatibility(
  item: CatalogItem,
  details?: CatalogItemDetails | null,
  env: CatalogEnvironment = detectCatalogEnvironment(),
  options: CompatibilityOptions = {},
): CompatibilityReport {
  const merged = details ?? item;
  const issues: CompatibilityIssue[] = [];
  const notes: string[] = [];
  const checkedAgainst: string[] = [];
  const add = (severity: CompatibilityIssue['severity'], message: string) => {
    if (!issues.some((issue) => issue.message === message)) issues.push({ severity, message });
  };

  if (merged.raw?.yanked) add('error', 'Версия отозвана (yanked) в реестре — устанавливать её не рекомендуется.');
  if (merged.deprecated) add('warning', 'Пакет помечен как устаревший.');

  if (item.kind === 'npm') {
    checkedAgainst.push(`React ${env.react}`);
    checkedAgainst.push('Node.js / engines');
    const peers = merged.raw?.peerDependencies ?? {};
    for (const peerName of ['react', 'react-dom']) {
      const range = peers[peerName];
      if (!range) continue;
      const ok = rangeAllows(range, env.react);
      if (!ok) {
        add('error', `Пакет требует ${peerName} ${range}, а сгенерированное приложение использует React ${env.react.split('.')[0]}. Установка не обеспечит совместимость.`);
      } else {
        notes.push(`${peerName}: диапазон ${range} совместим с React ${env.react.split('.')[0]}.`);
      }
    }
    const engines = merged.raw?.engines ?? {};
    if (engines.node) {
      if (!env.node) {
        add('warning', `Пакет требует Node.js ${engines.node}, но версия Node.js не проверена (нет отчёта инструментов).`);
      } else {
        const ok = nodeSatisfies(engines.node, env.node);
        if (ok === false) add('warning', `Пакет требует Node.js ${engines.node}, установлена версия ${env.node}.`);
        else if (ok === true) notes.push(`Node.js ${env.node} удовлетворяет требованию ${engines.node}.`);
        else add('warning', `Не удалось разобрать требование engines.node «${engines.node}».`);
      }
    }
    if (engines.npm && env.npm) notes.push(`Требование npm: ${engines.npm}; установлен npm ${env.npm}.`);
    if (env.typescript) checkedAgainst.push(`TypeScript ${env.typescript}`);
  }

  if (item.kind === 'crate') {
    checkedAgainst.push('Rust / rust_version');
    const rustVersion = merged.raw?.rustVersion;
    if (rustVersion) {
      if (!env.rustc) {
        add('warning', `Крейт требует Rust ${rustVersion}, но версия rustc не проверена (нет отчёта инструментов).`);
      } else {
        const cmp = compareSemverLoose(env.rustc, rustVersion);
        if (cmp !== null && cmp < 0) add('error', `Крейт требует Rust ${rustVersion} или новее, установлен rustc ${env.rustc}.`);
        else if (cmp !== null) notes.push(`rustc ${env.rustc} удовлетворяет требованию ${rustVersion}.`);
        else add('warning', `Не удалось сравнить версию rustc «${env.rustc}» с требованием «${rustVersion}».`);
      }
    } else {
      notes.push('Минимальная версия Rust в метаданных не указана.');
    }
    checkedAgainst.push(`Tauri ${env.tauri}`);
    if (item.technologies.includes('tauri') && !env.tauri.startsWith('2')) {
      add('warning', `Пакет связан с Tauri, а среда Studio рассчитана на Tauri ${env.tauri}.`);
    }
  }

  const integration = merged.integration;
  if (integration) {
    checkedAgainst.push('Платформы Tauri 2');
    const hostPlatform = normalizeOs(env.os);
    const targetPlatforms = integration.platforms;
    if (targetPlatforms.length && targetPlatforms.length < 5) {
      const label = targetPlatforms.join(', ');
      if (hostPlatform && !targetPlatforms.includes(hostPlatform)) {
        add('warning', `Интеграция доступна только на платформах: ${label}. Текущая ОС: ${hostPlatform}.`);
      }
      if (options.target === 'mobile' && !targetPlatforms.some((platform) => platform === 'android' || platform === 'ios')) {
        add('warning', `Проект нацелен на mobile, но интеграция работает только на: ${label}.`);
      }
      if (options.target === 'desktop' && !targetPlatforms.some((platform) => platform === 'windows' || platform === 'macos' || platform === 'linux')) {
        add('warning', `Проект нацелен на desktop, но интеграция работает только на: ${label}.`);
      }
    }
    if (!integration.cargoPackage && !integration.npmPackage) {
      notes.push('Встроенная возможность Tauri: отдельные пакеты устанавливать не нужно, проверьте разрешения capabilities.');
    }
    if (integration.cargoPackage && !integration.pluginInit) {
      add('warning', 'Для этого плагина требуется ручная инициализация в Rust (автоматическая .plugin(::init()) не подходит).');
    }
  }

  if (item.source === 'github') {
    notes.push('GitHub-репозиторий не устанавливается пакетным менеджером напрямую.');
  }
  if (item.source === 'adapter') {
    checkedAgainst.push(`Studio ${env.studio}`);
    notes.push('Адаптер компонентов совместим с текущей версией Studio, если его манифест прошёл валидацию.');
  }

  let status: CompatibilityReport['status'] = 'compatible';
  if (issues.some((issue) => issue.severity === 'error')) status = 'incompatible';
  else if (issues.some((issue) => issue.severity === 'warning')) status = 'warning';
  else if (!checkedAgainst.length) status = 'unknown';

  return { status, issues, checkedAgainst, notes };
}
