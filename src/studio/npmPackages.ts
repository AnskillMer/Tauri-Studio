/**
 * npm packages of a generated Tauri project.
 *
 * The generated application always needs a small set of core packages
 * (React and the Tauri API). Component libraries (extensions) and the user can
 * add more registry packages; they are written into the generated package.json
 * and imported into the generated entry point, then installed by `npm install`
 * during the build. Only registry package names and version ranges are
 * accepted — file paths, git URLs and shell characters are rejected.
 */
import type { Project } from './model';

export interface NpmPackageRequirement {
  name: string;
  version: string;
  /** Import specifier in the generated entry point; defaults to the package name. */
  importPath?: string;
}

export interface NpmPackageSource extends NpmPackageRequirement {
  source: string;
}

export interface ResolvedNpmPackages {
  dependencies: { name: string; version: string }[];
  imports: string[];
  entries: NpmPackageSource[];
  errors: string[];
}

export const CORE_NPM_PACKAGES: { name: string; version: string; reason: string }[] = [
  { name: 'react', version: '^19.0.0', reason: 'UI-компоненты сгенерированного приложения' },
  { name: 'react-dom', version: '^19.0.0', reason: 'Монтирование приложения в окно Tauri' },
  { name: '@tauri-apps/api', version: '^2', reason: 'Доступ к нативным API Tauri 2' },
];

export interface NpmCatalogEntry extends NpmPackageRequirement {
  description: string;
  tags: string[];
}

/**
 * Curated registry packages that are useful as side-effect imports in a
 * generated app (CSS themes, fonts, global styles). Components of arbitrary
 * npm libraries are not rendered by the declarative constructor/preview — a
 * library can expose constructor components only through an extension manifest.
 * Icons are the exception: the built-in Icon component renders any Lucide icon
 * through the lucide-react dependency that the runtime adds automatically.
 */
export const NPM_PACKAGE_CATALOG: NpmCatalogEntry[] = [
  { name: 'animate.css', version: '^4.1.1', importPath: 'animate.css/animate.min.css', description: 'CSS-анимации: классы animate__animated и готовые эффекты появления.', tags: ['css', 'анимации', 'стили'] },
  { name: 'normalize.css', version: '^8.0.1', importPath: 'normalize.css/normalize.css', description: 'Современный CSS-reset для одинакового отображения в разных браузерах.', tags: ['css', 'reset', 'стили'] },
  { name: 'bootstrap', version: '^5.3.3', importPath: 'bootstrap/dist/css/bootstrap.min.css', description: 'CSS и сетка Bootstrap 5; JavaScript-плагины не подключаются.', tags: ['css', 'ui', 'сетка'] },
  { name: '@fontsource/inter', version: '^5.0.0', importPath: '@fontsource/inter/400.css', description: 'Локальный шрифт Inter (400) без внешнего CDN.', tags: ['шрифты', 'css', 'типографика'] },
  { name: '@fontsource/roboto', version: '^5.0.0', importPath: '@fontsource/roboto/400.css', description: 'Локальный шрифт Roboto (400) без внешнего CDN.', tags: ['шрифты', 'css', 'типографика'] },
  { name: 'leaflet', version: '^1.9.4', importPath: 'leaflet/dist/leaflet.css', description: 'Стили карт Leaflet; JS-API подключается только в коде приложения.', tags: ['карты', 'css', 'гео'] },
  { name: 'prismjs', version: '^1.29.0', importPath: 'prismjs/themes/prism.css', description: 'Тема подсветки синтаксиса Prism; требует разметки с классами language-*.', tags: ['код', 'подсветка', 'css'] },
];

const PACKAGE_NAME_RE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const VERSION_RE = /^[A-Za-z0-9*^~<>=|.+ -]+$/;

export function isValidNpmPackageName(name: string): boolean {
  return name.length >= 1 && name.length <= 214 && PACKAGE_NAME_RE.test(name) && !name.startsWith('.') && !name.startsWith('_');
}

export function isValidNpmVersionRange(version: string): boolean {
  const value = version.trim();
  return value.length >= 1 && value.length <= 64 && VERSION_RE.test(value) && /[A-Za-z0-9*]/.test(value);
}

/** Validate an optional import specifier: it may only point inside its own package. */
export function normalizeImportPath(importPath: string | undefined, packageName: string): string | undefined {
  if (importPath === undefined) return undefined;
  const value = importPath.trim();
  if (!value) return undefined;
  if (value.length > 200) throw new Error('путь импорта длиннее 200 символов');
  if (!/^[A-Za-z0-9@][A-Za-z0-9._/@-]*$/.test(value)) throw new Error('путь импорта содержит недопустимые символы');
  if (value.includes('..') || value.includes('//')) throw new Error('путь импорта не должен содержать «..» или «//»');
  if (value !== packageName && !value.startsWith(`${packageName}/`)) {
    throw new Error(`путь импорта «${value}» должен относиться к пакету «${packageName}»`);
  }
  return value;
}

export function validateNpmPackageRequirement(raw: unknown, path = 'npmPackages'): NpmPackageRequirement {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${path}: ожидается объект { name, version }`);
  const record = raw as Record<string, unknown>;
  const name = typeof record.name === 'string' ? record.name.trim() : '';
  if (!isValidNpmPackageName(name)) {
    throw new Error(`${path}: некорректное имя npm-пакета «${name}» (только строчные латинские буквы, цифры, точка, дефис; допускается область @scope/name)`);
  }
  const version = typeof record.version === 'string' ? record.version.trim() : '';
  if (!isValidNpmVersionRange(version)) {
    throw new Error(`${path}: некорректная версия «${version}» для пакета ${name} (примеры: ^1.0.0, ~2.1.0, 3.0.0, latest)`);
  }
  const importPath = normalizeImportPath(typeof record.importPath === 'string' ? record.importPath : undefined, name);
  return { name, version, ...(importPath ? { importPath } : {}) };
}

/** Normalize a persisted list of project packages, rejecting duplicates. */
export function normalizeNpmPackageList(raw: unknown, path = 'npmPackages'): NpmPackageRequirement[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error(`${path}: ожидается массив npm-пакетов`);
  if (raw.length > 64) throw new Error(`${path}: не более 64 npm-пакетов на проект`);
  const seen = new Set<string>();
  const result: NpmPackageRequirement[] = [];
  for (const [index, item] of raw.entries()) {
    const requirement = validateNpmPackageRequirement(item, `${path}[${index}]`);
    if (seen.has(requirement.name)) throw new Error(`${path}: пакет ${requirement.name} указан дважды`);
    seen.add(requirement.name);
    result.push(requirement);
  }
  return result;
}

/** Filter the curated npm catalog by tokens across name, description, tags and import path. */
export function searchNpmCatalog(query: string): NpmCatalogEntry[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return NPM_PACKAGE_CATALOG;
  return NPM_PACKAGE_CATALOG.filter((entry) => {
    const haystack = [entry.name, entry.version, entry.importPath ?? '', entry.description, ...entry.tags].join(' ').toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

/** Parse one line from the "add package" form. */
export function parseNpmPackageInput(
  nameInput: string,
  versionInput: string,
  importInput = '',
): { ok: true; requirement: NpmPackageRequirement } | { ok: false; error: string } {
  try {
    return {
      ok: true,
      requirement: validateNpmPackageRequirement({ name: nameInput, version: versionInput, importPath: importInput }),
    };
  } catch (cause) {
    return { ok: false, error: cause instanceof Error ? cause.message : String(cause) };
  }
}

/**
 * Collect the package.json dependencies of a generated project:
 * core packages, packages declared by connected libraries, and project packages.
 */
export function resolveProjectNpmPackages(project: Pick<Project, 'extensions' | 'npmPackages'>): ResolvedNpmPackages {
  const entries: NpmPackageSource[] = CORE_NPM_PACKAGES.map((item) => ({ name: item.name, version: item.version, source: 'ядро Tauri Studio' }));
  const errors: string[] = [];
  const byName = new Map<string, NpmPackageSource>();
  for (const entry of entries) byName.set(entry.name, entry);

  const add = (requirement: NpmPackageRequirement, source: string) => {
    let importPath: string | undefined;
    try {
      importPath = normalizeImportPath(requirement.importPath, requirement.name);
    } catch (cause) {
      errors.push(`${source}: ${cause instanceof Error ? cause.message : String(cause)}`);
      return;
    }
    const existing = byName.get(requirement.name);
    if (existing) {
      if (existing.version !== requirement.version) {
        errors.push(`Пакет ${requirement.name}: версия ${requirement.version} (${source}) конфликтует с версией ${existing.version} (${existing.source}).`);
        return;
      }
      if ((existing.importPath ?? existing.name) !== (importPath ?? requirement.name)) {
        errors.push(`Пакет ${requirement.name}: путь импорта «${importPath ?? requirement.name}» (${source}) конфликтует с «${existing.importPath ?? existing.name}» (${existing.source}).`);
      }
      return;
    }
    const next: NpmPackageSource = { name: requirement.name, version: requirement.version, ...(importPath ? { importPath } : {}), source };
    byName.set(requirement.name, next);
    entries.push(next);
  };

  for (const extension of project.extensions) {
    for (const requirement of extension.npmPackages ?? []) add(requirement, `библиотека «${extension.name}»`);
  }
  for (const requirement of project.npmPackages ?? []) add(requirement, 'пакет проекта');

  // The generated runtime renders the built-in Icon component with lucide-react,
  // so every generated app depends on it. A version pinned by the project or an
  // extension wins; otherwise the runtime default is added without conflicts.
  if (!byName.has('lucide-react')) {
    const iconRuntime: NpmPackageSource = { name: 'lucide-react', version: '^0.468.0', source: 'runtime иконок Studio' };
    byName.set(iconRuntime.name, iconRuntime);
    entries.push(iconRuntime);
  }

  const dependencies = entries.map((entry) => ({ name: entry.name, version: entry.version }));
  const imports = [...new Set(entries.map((entry) => entry.importPath ?? entry.name))];
  return { dependencies, imports, entries, errors };
}
