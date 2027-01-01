import { describe, expect, it } from 'vitest';
import { createEmptyProject, normalizeProject } from '../model';
import {
  CORE_NPM_PACKAGES,
  NPM_PACKAGE_CATALOG,
  isValidNpmPackageName,
  isValidNpmVersionRange,
  normalizeImportPath,
  normalizeNpmPackageList,
  parseNpmPackageInput,
  resolveProjectNpmPackages,
  searchNpmCatalog,
  validateNpmPackageRequirement,
} from '../npmPackages';

describe('npm-пакеты проекта', () => {
  it('проверяет имена пакетов и версии', () => {
    expect(isValidNpmPackageName('react-router-dom')).toBe(true);
    expect(isValidNpmPackageName('@tauri-apps/api')).toBe(true);
    expect(isValidNpmPackageName('@scope/pkg.js')).toBe(true);
    expect(isValidNpmPackageName('../evil')).toBe(false);
    expect(isValidNpmPackageName('file:./local')).toBe(false);
    expect(isValidNpmPackageName('git+https://example.com/x.git')).toBe(false);
    expect(isValidNpmPackageName('React')).toBe(false);
    expect(isValidNpmPackageName('')).toBe(false);
    expect(isValidNpmPackageName('@scope/')).toBe(false);

    expect(isValidNpmVersionRange('^1.0.0')).toBe(true);
    expect(isValidNpmVersionRange('~2.1.0')).toBe(true);
    expect(isValidNpmVersionRange('>=1.0.0 <2.0.0')).toBe(true);
    expect(isValidNpmVersionRange('latest')).toBe(true);
    expect(isValidNpmVersionRange('')).toBe(false);
    expect(isValidNpmVersionRange('1.0.0; rm -rf /')).toBe(false);
    expect(isValidNpmVersionRange('$(whoami)')).toBe(false);
    expect(isValidNpmVersionRange('"1.0.0"')).toBe(false);
  });

  it('проверяет путь импорта: только внутри своего пакета', () => {
    expect(normalizeImportPath(undefined, 'lucide-react')).toBeUndefined();
    expect(normalizeImportPath('', 'lucide-react')).toBeUndefined();
    expect(normalizeImportPath('lucide-react', 'lucide-react')).toBe('lucide-react');
    expect(normalizeImportPath('lucide-react/dist/style.css', 'lucide-react')).toBe('lucide-react/dist/style.css');
    expect(() => normalizeImportPath('react-dom/client', 'lucide-react')).toThrow(/должен относиться/);
    expect(() => normalizeImportPath('lucide-react/../secret', 'lucide-react')).toThrow(/\.\./);
    expect(() => normalizeImportPath('lucide-react/style.css; calc', 'lucide-react')).toThrow(/недопустимые символы/);
  });

  it('разбирает ввод формы и отклоняет ошибки', () => {
    const ok = parseNpmPackageInput(' zustand ', ' ^5.0.0 ', '');
    expect(ok).toEqual({ ok: true, requirement: { name: 'zustand', version: '^5.0.0' } });
    const withImport = parseNpmPackageInput('@scope/ui', '1.2.3', '@scope/ui/styles.css');
    expect(withImport.ok && withImport.requirement.importPath).toBe('@scope/ui/styles.css');
    const bad = parseNpmPackageInput('zustand', '');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/версия/i);
    const badName = parseNpmPackageInput('file:../local', '1.0.0');
    expect(badName.ok).toBe(false);
  });

  it('нормализует список и отклоняет дубликаты и не-массивы', () => {
    expect(normalizeNpmPackageList(undefined)).toEqual([]);
    expect(normalizeNpmPackageList([{ name: 'zustand', version: '^5.0.0' }])).toHaveLength(1);
    expect(() => normalizeNpmPackageList('zustand')).toThrow(/массив/);
    expect(() => normalizeNpmPackageList([{ name: 'zustand', version: '^5' }, { name: 'zustand', version: '^5' }])).toThrow(/дважды/);
  });

  it('объединяет пакеты ядра, библиотек и проекта', () => {
    const project = createEmptyProject('Тест');
    project.extensions = [{
      id: 'lib.foo', name: 'Foo Library', version: '1.0.0', description: '', author: 'QA', installedAt: '', checksum: '',
      components: [],
      npmPackages: [{ name: 'lucide-react', version: '^0.460.0', importPath: 'lucide-react/dist/style.css' }],
    }];
    project.npmPackages = [{ name: 'zustand', version: '^5.0.0' }];
    const resolved = resolveProjectNpmPackages(project);
    expect(resolved.errors).toEqual([]);
    expect(resolved.dependencies.map((item) => item.name)).toEqual([
      ...CORE_NPM_PACKAGES.map((item) => item.name),
      'lucide-react',
      'zustand',
    ]);
    expect(resolved.imports).toContain('lucide-react/dist/style.css');
    expect(resolved.imports).toContain('zustand');
    expect(resolved.entries.find((entry) => entry.name === 'lucide-react')?.source).toBe('библиотека «Foo Library»');
    expect(resolved.entries.find((entry) => entry.name === 'zustand')?.source).toBe('пакет проекта');
  });

  it('добавляет lucide-react для иконок runtime и не конфликтует с версией проекта', () => {
    const project = createEmptyProject('Иконки');
    const base = resolveProjectNpmPackages(project);
    expect(base.errors).toEqual([]);
    expect(base.entries.find((entry) => entry.name === 'lucide-react')?.source).toBe('runtime иконок Studio');
    expect(base.dependencies.find((item) => item.name === 'lucide-react')?.version).toBe('^0.468.0');

    project.npmPackages = [{ name: 'lucide-react', version: '^0.400.0' }];
    const pinned = resolveProjectNpmPackages(project);
    expect(pinned.errors).toEqual([]);
    expect(pinned.dependencies.find((item) => item.name === 'lucide-react')?.version).toBe('^0.400.0');
    expect(pinned.entries.find((entry) => entry.name === 'lucide-react')?.source).toBe('пакет проекта');
  });

  it('ловит конфликты версий и импортов', () => {
    const project = createEmptyProject('Конфликт');
    project.extensions = [{
      id: 'lib.foo', name: 'Foo', version: '1.0.0', description: '', author: '', installedAt: '', checksum: '', components: [],
      npmPackages: [{ name: 'react', version: '^18.0.0' }, { name: 'shared', version: '1.0.0', importPath: 'shared/a.css' }],
    }];
    project.npmPackages = [
      { name: 'shared', version: '2.0.0' },
      { name: 'shared2', version: '1.0.0', importPath: 'shared2/a.css' },
      { name: 'badimport', version: '1.0.0', importPath: 'other/a.css' },
    ];
    const errors = resolveProjectNpmPackages(project).errors;
    expect(errors.some((message) => /react/.test(message) && /конфликт/.test(message))).toBe(true);
    expect(errors.some((message) => /shared.*конфликт/.test(message))).toBe(true);
    expect(errors.some((message) => /должен относиться.*badimport/.test(message))).toBe(true);
  });

  it('каталог npm-пакетов содержит только корректные записи и ищется по токенам', () => {
    expect(NPM_PACKAGE_CATALOG.length).toBeGreaterThan(0);
    for (const entry of NPM_PACKAGE_CATALOG) {
      expect(() => validateNpmPackageRequirement(entry, entry.name)).not.toThrow();
      expect(entry.description.length).toBeGreaterThan(10);
    }
    expect(searchNpmCatalog('')).toHaveLength(NPM_PACKAGE_CATALOG.length);
    expect(searchNpmCatalog('шрифты').map((entry) => entry.name)).toContain('@fontsource/inter');
    expect(searchNpmCatalog('animate анимации').map((entry) => entry.name)).toEqual(['animate.css']);
    expect(searchNpmCatalog('css bootstrap').map((entry) => entry.name)).toEqual(['bootstrap']);
    expect(searchNpmCatalog('несуществующий-токен')).toEqual([]);
  });

  it('сохраняет npmPackages в проекте и поддерживает старые файлы без поля', () => {
    const project = createEmptyProject('Формат');
    expect(project.npmPackages).toEqual([]);
    project.npmPackages = [{ name: 'zustand', version: '^5.0.0' }];
    const normalized = normalizeProject(JSON.parse(JSON.stringify(project)));
    expect(normalized.npmPackages).toEqual([{ name: 'zustand', version: '^5.0.0' }]);
    expect(normalized.version).toBe('0.1.0');

    const legacy = JSON.parse(JSON.stringify(project)) as Record<string, unknown>;
    delete legacy.npmPackages;
    expect(normalizeProject(legacy).npmPackages).toEqual([]);

    const broken = JSON.parse(JSON.stringify(project)) as Record<string, unknown>;
    broken.npmPackages = [{ name: '../evil', version: '1.0.0' }];
    expect(() => normalizeProject(broken)).toThrow(/npm-пакет/i);
  });
});
