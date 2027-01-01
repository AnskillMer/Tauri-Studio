/**
 * Базовая проверка пакета: источник, лицензия, признаки риска и известные
 * уязвимости. Код пакета при этом не скачивается, не исполняется и не
 * анализируется — это явно указано в отчёте.
 */
import type { CatalogItem, CatalogItemDetails, SecurityReport } from '../types';
import { classifyLicense } from '../security/LicenseChecker';
import { vulnerabilityChecker, type VulnerabilityChecker } from '../security/VulnerabilityChecker';

const TRUSTED_SOURCES = new Set(['npm', 'crates', 'tauri']);
const SOURCE_URLS: Record<string, string> = {
  npm: 'https://registry.npmjs.org',
  crates: 'https://crates.io',
  tauri: 'https://v2.tauri.app',
  github: 'https://github.com',
  adapter: 'локальный адаптер Studio',
};

/** Популярные имена, с которыми сравниваются похожие (опечатки/подмена). */
const POPULAR_NAMES: Record<string, string[]> = {
  npm: [
    'react', 'react-dom', 'lodash', 'axios', 'express', 'typescript', 'vite', 'vue', 'next', 'webpack',
    'moment', 'chalk', 'commander', 'debug', 'dotenv', 'zustand', 'recharts', 'lucide-react', 'chart.js',
    'tailwindcss', 'eslint', 'prettier', 'zod', 'uuid', 'dayjs', 'three', 'd3', 'rxjs', 'immer',
    'electron', 'jest', 'vitest', 'rollup', 'esbuild', 'postcss', 'sass', 'styled-components', 'framer-motion',
  ],
  crates: [
    'serde', 'tokio', 'rand', 'regex', 'anyhow', 'thiserror', 'clap', 'log', 'env_logger', 'reqwest',
    'futures', 'chrono', 'uuid', 'serde_json', 'once_cell', 'lazy_static', 'tracing', 'hyper', 'axum', 'actix-web',
    'tauri', 'tauri-build', 'wasm-bindgen', 'libc', 'syn', 'quote', 'proc-macro2', 'parking_lot', 'crossbeam', 'rayon',
  ],
};

/** Расстояние Левенштейна для поиска близких по написанию имён. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const previous = new Array<number>(cols);
  for (let col = 0; col < cols; col += 1) previous[col] = col;
  for (let row = 1; row < rows; row += 1) {
    let diagonal = previous[0];
    previous[0] = row;
    for (let col = 1; col < cols; col += 1) {
      const temp = previous[col];
      const cost = a[row - 1] === b[col - 1] ? 0 : 1;
      previous[col] = Math.min(previous[col] + 1, previous[col - 1] + 1, diagonal + cost);
      diagonal = temp;
    }
  }
  return previous[cols - 1];
}

/** Возвращает популярный пакет, на который подозрительно похоже имя, если он есть. */
export function typosquatMatch(name: string, source: string): string | null {
  const ecosystem = source === 'crates' || source === 'tauri' ? 'crates' : source === 'npm' ? 'npm' : null;
  if (!ecosystem) return null;
  const normalized = name.toLowerCase();
  const base = normalized.includes('/') ? normalized.split('/').pop() ?? normalized : normalized;
  if (base.length < 4) return null;
  for (const popular of POPULAR_NAMES[ecosystem]) {
    if (popular === normalized || popular === base) return null;
    const distance = levenshtein(base, popular);
    const allowed = popular.length >= 8 ? 2 : 1;
    if (distance > 0 && distance <= allowed) return popular;
  }
  return null;
}

export interface VerifyPackageOptions {
  signal?: AbortSignal;
  offline?: boolean;
  checker?: VulnerabilityChecker;
}

const DISCLAIMER =
  'Полная проверка безопасности не проводилась: код пакета не скачивался и не исполнялся, автоматический аудит исходников не выполнялся. Проверены только метаданные (лицензия, источник, признаки риска) и известные уязвимости через OSV.';

/** Формирует честный отчёт о рисках для элемента каталога. */
export async function verifyPackage(
  item: CatalogItem,
  details?: CatalogItemDetails | null,
  options: VerifyPackageOptions = {},
): Promise<SecurityReport> {
  const merged = details ?? item;
  const license = classifyLicense(merged.license);
  const flags: SecurityReport['flags'] = [];
  const trustedRegistry = TRUSTED_SOURCES.has(item.source);
  const addFlag = (severity: 'info' | 'warning' | 'error', message: string) => flags.push({ severity, message });

  if (merged.raw?.yanked) addFlag('error', 'Версия или пакет помечены как yanked (отозваны) в реестре.');
  if (merged.deprecated) addFlag('warning', 'Пакет помечен автором как устаревший (deprecated).');
  if (merged.raw?.hasInstallScript) addFlag('warning', 'Пакет содержит install-скрипты (preinstall/install/postinstall). Установка из каталога выполняется с флагом --ignore-scripts, но при обычном npm install они могут выполниться.');
  if (!merged.repository && (item.source === 'npm' || item.source === 'crates')) addFlag('warning', 'В метаданных не указан репозиторий с исходным кодом.');
  if (merged.updatedAt) {
    const updated = Date.parse(merged.updatedAt);
    if (Number.isFinite(updated) && Date.now() - updated > 730 * 24 * 60 * 60 * 1000) {
      addFlag('warning', 'Последнее обновление было более двух лет назад — пакет может быть заброшен.');
    }
  }
  const suspicious = typosquatMatch(item.name, item.source);
  if (suspicious) addFlag('error', `Имя похоже на популярный пакет «${suspicious}» (возможна опечатка или подмена имени). Проверьте точное имя перед установкой.`);
  if (item.source === 'github') {
    addFlag('warning', 'GitHub-репозиторий не является пакетным реестром: каталог не устанавливает такие элементы напрямую.');
  }
  if (item.source === 'adapter') {
    addFlag('info', 'Пользовательский адаптер компонентов: он не выполняет код, но его описание загружено из локального JSON или хранилища Studio.');
  }
  if (license.warning) addFlag('warning', license.warning);

  const ecosystem: 'npm' | 'cargo' | null = item.kind === 'npm' ? 'npm' : item.kind === 'crate' ? 'cargo' : null;
  const version = merged.version && merged.version !== '—' ? merged.version : item.version;
  const checker = options.checker ?? vulnerabilityChecker;
  let vulnerabilities: SecurityReport['vulnerabilities'];
  if (ecosystem) {
    const result = await checker.check(item.name, version, ecosystem, options);
    vulnerabilities = { status: result.status, ids: result.ids, summaries: result.summaries, note: result.note };
  } else {
    vulnerabilities = await checker.check(item.name, version, null, options);
  }
  if (vulnerabilities.ids.length) addFlag('error', `Известные уязвимости: ${vulnerabilities.ids.join(', ')}.`);
  if (vulnerabilities.status === 'unavailable') addFlag('warning', vulnerabilities.note);

  let risk: SecurityReport['risk'];
  if (flags.some((flag) => flag.severity === 'error') || vulnerabilities.ids.length) {
    risk = 'high';
  } else if (flags.some((flag) => flag.severity === 'warning') || license.category === 'unknown' || item.source === 'adapter' && item.keywords.includes('custom')) {
    risk = 'medium';
  } else if (!trustedRegistry && item.source !== 'adapter') {
    risk = 'medium';
  } else if (vulnerabilities.status !== 'checked' && ecosystem) {
    risk = 'unknown';
  } else {
    risk = 'low';
  }

  return {
    risk,
    license: { id: license.id, category: license.category, summary: license.summary, warning: license.warning },
    source: {
      provider: item.source,
      trustedRegistry,
      url: merged.repository || merged.homepage || SOURCE_URLS[item.source],
    },
    flags,
    vulnerabilities,
    disclaimer: DISCLAIMER,
  };
}

/** Короткая человекочитаемая метка риска для интерфейса. */
export function riskLabel(risk: SecurityReport['risk']): string {
  switch (risk) {
    case 'low': return 'низкий риск по метаданным';
    case 'medium': return 'есть замечания';
    case 'high': return 'высокий риск';
    default: return 'риск не определён';
  }
}
