import { describe, expect, it } from 'vitest';
import {
  BUNDLED_EXTENSION_CATALOG,
  autoConnectExtensions,
  compareSemver,
  extensionDependencyState,
  extensionInstallReadiness,
  filterExtensionCatalog,
  installExtensionPackage,
  installExtensionWithDependencies,
  validateExtensionManifest,
  type ExtensionPackage,
} from '../extensions';

const manifest = {
  id: 'test.widgets',
  name: 'Тестовые виджеты',
  version: '1.0.0',
  description: 'Набор для тестов',
  author: 'QA',
  minStudioVersion: '0.1.0',
  dependencies: [],
  tags: ['test'],
  components: [
    {
      kind: 'TestBanner',
      label: 'Тестовый баннер',
      baseKind: 'Container',
      defaultSize: [240, 64],
      fields: [
        { key: 'caption', label: 'Подпись', type: 'text' },
        { key: 'tone', label: 'Тон', type: 'select', options: ['info', 'warn'] },
      ],
    },
  ],
};

describe('расширения и маркетплейс', () => {
  it('сравнение SemVer учитывает major/minor/patch', () => {
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.2.0', '1.10.0')).toBeLessThan(0);
    expect(compareSemver('2.0.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareSemver('0.1.0', '0.1.0')).toBe(0);
  });

  it('принимает корректный манифест и нормализует его', () => {
    const result = validateExtensionManifest(manifest);
    if (!result.ok) throw new Error(result.error);
    expect(result.package.id).toBe('test.widgets');
    expect(result.package.components[0]).toMatchObject({ kind: 'TestBanner', baseKind: 'Container', defaultSize: [240, 64] });
    expect(result.package.components[0].fields).toHaveLength(2);
  });

  it('отклоняет опасные, несовместимые и повреждённые манифесты', () => {
    const bad: Array<[unknown, RegExp]> = [
      [null, /JSON-объектом/],
      [{ ...manifest, id: 'X' }, /id расширения/],
      [{ ...manifest, version: '1.0' }, /SemVer/],
      [{ ...manifest, minStudioVersion: '9.0.0' }, /0\.1\.0/],
      [{ ...manifest, components: [] }, /хотя бы один компонент/],
      [{ ...manifest, components: [{ ...manifest.components[0], kind: 'bad-kind' }] }, /kind/],
      [{ ...manifest, components: [{ ...manifest.components[0], baseKind: 'Spaceship' }] }, /baseKind/],
      [{ ...manifest, components: [{ ...manifest.components[0], fields: [{ key: 'x', type: 'script' }] }] }, /fields\[0\]\.type/],
      [JSON.parse('{"__proto__":{"polluted":true}}'), /недопустимые ключи|id расширения/],
    ];
    for (const [input, pattern] of bad) {
      const result = validateExtensionManifest(input);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(pattern);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('принимает npm-пакеты в манифесте, сохраняет их и учитывает в контрольной сумме', async () => {
    const withNpm = { ...manifest, id: 'test.npm-lib', npmPackages: [{ name: 'lucide-react', version: '^0.460.0', importPath: 'lucide-react/dist/style.css' }] };
    const validation = validateExtensionManifest(withNpm);
    if (!validation.ok) throw new Error(validation.error);
    expect(validation.package.npmPackages).toEqual([{ name: 'lucide-react', version: '^0.460.0', importPath: 'lucide-react/dist/style.css' }]);

    const installed = await installExtensionPackage(validation.package, []);
    if (!installed.ok) throw new Error(installed.error);
    expect(installed.extension.npmPackages).toEqual(validation.package.npmPackages);

    const withoutNpm = validateExtensionManifest({ ...manifest, id: 'test.npm-lib' });
    if (!withoutNpm.ok) throw new Error(withoutNpm.error);
    const installedWithout = await installExtensionPackage(withoutNpm.package, []);
    if (!installedWithout.ok) throw new Error(installedWithout.error);
    expect(installed.extension.checksum).not.toBe(installedWithout.extension.checksum);

    const bad = validateExtensionManifest({ ...manifest, npmPackages: [{ name: '../evil', version: '1.0.0' }] });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/npm-пакет/i);

    const badVersion = validateExtensionManifest({ ...manifest, npmPackages: [{ name: 'react', version: '1.0.0; rm -rf /' }] });
    expect(badVersion.ok).toBe(false);
    if (!badVersion.ok) expect(badVersion.error).toMatch(/версия/i);
  });

  it('ищет расширения по названию, компонентам, тегам и npm-пакетам', () => {
    expect(filterExtensionCatalog(BUNDLED_EXTENSION_CATALOG, '')).toHaveLength(BUNDLED_EXTENSION_CATALOG.length);
    expect(filterExtensionCatalog(BUNDLED_EXTENSION_CATALOG, 'градиент').length).toBeGreaterThan(0);
    expect(filterExtensionCatalog(BUNDLED_EXTENSION_CATALOG, 'GradientButton').map((pkg) => pkg.id)).toContain('studio.ui.gradient-kit');
    expect(filterExtensionCatalog(BUNDLED_EXTENSION_CATALOG, 'social карточка').map((pkg) => pkg.id)).toContain('studio.ui.social-proof');
    expect(filterExtensionCatalog(BUNDLED_EXTENSION_CATALOG, 'совсем-нет-такого')).toEqual([]);
    const custom = validateExtensionManifest({ ...manifest, id: 'test.npm-lib', npmPackages: [{ name: 'lucide-react', version: '^0.460.0', importPath: 'lucide-react/dist/style.css' }] });
    if (!custom.ok) throw new Error(custom.error);
    expect(filterExtensionCatalog([custom.package], 'lucide-react')).toHaveLength(1);
  });

  it('все расширения встроенного каталога проходят проверку и не конфликтуют между собой', async () => {
    const installed: Awaited<ReturnType<typeof installExtensionPackage>> extends infer R
      ? R extends { ok: true; extension: infer E } ? E[] : never
      : never = [];
    const kinds = new Set<string>();
    for (const pkg of BUNDLED_EXTENSION_CATALOG as ExtensionPackage[]) {
      const validation = validateExtensionManifest(pkg);
      expect(validation.ok ? 'ok' : validation.error, pkg.id).toBe('ok');
      const state = extensionDependencyState(pkg, installed);
      expect(state.ready, `${pkg.id}: ${state.reason ?? ''}`).toBe(true);
      const result = await installExtensionPackage(pkg, installed);
      if (!result.ok) throw new Error(`${pkg.id}: ${result.error}`);
      installed.push(result.extension);
      for (const component of result.extension.components) {
        expect(kinds.has(component.kind), `дубликат ${component.kind}`).toBe(false);
        kinds.add(component.kind);
      }
      expect(result.extension.checksum).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(installed.length).toBe(BUNDLED_EXTENSION_CATALOG.length);
    expect(installed.length).toBeGreaterThan(0);
  });

  it('не даёт установить расширение с конфликтом kind или отсутствующей зависимостью', async () => {
    const first = validateExtensionManifest(manifest);
    if (!first.ok) throw new Error(first.error);
    expect((await installExtensionPackage(first.package, [])).ok).toBe(true);

    const duplicate = validateExtensionManifest({ ...manifest, id: 'another.widgets' });
    if (!duplicate.ok) throw new Error(duplicate.error);
    const dupResult = await installExtensionPackage(duplicate.package, [
      { id: 'test.widgets', name: 'Тестовые виджеты', version: '1.0.0', description: '', author: 'QA', installedAt: '', checksum: '', components: first.package.components },
    ]);
    expect(dupResult.ok).toBe(false);
    if (!dupResult.ok) expect(dupResult.error).toMatch(/TestBanner/);

    const withDependency = validateExtensionManifest({ ...manifest, id: 'dependent.widgets', dependencies: ['missing.pack'] });
    if (!withDependency.ok) throw new Error(withDependency.error);
    const depResult = await installExtensionPackage(withDependency.package, []);
    expect(depResult.ok).toBe(false);
    if (!depResult.ok) expect(depResult.error).toMatch(/missing\.pack/);
    expect(extensionDependencyState(withDependency.package, []).ready).toBe(false);
  });
});


describe('автоматическое подключение библиотек и зависимостей', () => {
  const gradient = BUNDLED_EXTENSION_CATALOG.find((pkg) => pkg.id === 'studio.ui.gradient-kit')!;
  const social = BUNDLED_EXTENSION_CATALOG.find((pkg) => pkg.id === 'studio.ui.social-proof')!;

  it('устанавливает зависимость из каталога раньше самого пакета', async () => {
    const result = await installExtensionWithDependencies(social, []);
    if (!result.ok) throw new Error(result.error);
    expect(result.extension.id).toBe('studio.ui.social-proof');
    expect(result.added.map((item) => item.id)).toEqual(['studio.ui.gradient-kit', 'studio.ui.social-proof']);
    expect(result.extensions.map((item) => item.id).sort()).toEqual(['studio.ui.gradient-kit', 'studio.ui.social-proof']);
    expect(result.extension.checksum).toMatch(/^[0-9a-f]{64}$/);
  });

  it('помечает зависимость из каталога как авторазрешимую, а неизвестную — нет', () => {
    const ready = extensionInstallReadiness(social, []);
    expect(ready.ready).toBe(true);
    expect(ready.autoResolved).toEqual(['studio.ui.gradient-kit']);

    const unknown: ExtensionPackage = { ...social, id: 'test.unknown-dep', dependencies: ['missing.pack'] };
    const blocked = extensionInstallReadiness(unknown, []);
    expect(blocked.ready).toBe(false);
    expect(blocked.reason).toMatch(/missing\.pack/);

    return expect(installExtensionWithDependencies(unknown, [])).resolves.toMatchObject({ ok: false });
  });

  it('подключает библиотеки каталога только по явному запросу и не перезаписывает установленные', async () => {
    const fresh = await autoConnectExtensions([], { includeCatalog: true });
    expect(fresh.added.map((item) => item.id)).toEqual(['studio.ui.gradient-kit', 'studio.ui.social-proof']);
    expect(fresh.errors).toEqual([]);

    const again = await autoConnectExtensions(fresh.installed, { includeCatalog: true });
    expect(again.added).toEqual([]);
    expect(again.installed).toHaveLength(fresh.installed.length);

    const partial = await autoConnectExtensions([], { includeCatalog: false });
    expect(partial.added).toEqual([]);
  });

  it('восстанавливает из каталога компонент, на который ссылается проект', async () => {
    const restored = await autoConnectExtensions([], {
      includeCatalog: false,
      referencedExtensionIds: ['studio.ui.social-proof'],
    });
    expect(restored.added.map((item) => item.id)).toEqual(['studio.ui.gradient-kit', 'studio.ui.social-proof']);
    expect(restored.errors).toEqual([]);

    const unknown = await autoConnectExtensions([], {
      includeCatalog: false,
      referencedExtensionIds: ['external.missing'],
    });
    expect(unknown.added).toEqual([]);
    expect(unknown.errors[0]).toMatch(/external\.missing/);
  });

  it('добавляет отсутствующую зависимость к уже установленному пакету из каталога', async () => {
    const socialOnly = await installExtensionPackage(social, [], { checkDependencies: false });
    if (!socialOnly.ok) throw new Error(socialOnly.error);
    expect(socialOnly.ok).toBe(true);
    const fixed = await autoConnectExtensions([socialOnly.extension], { includeCatalog: false });
    expect(fixed.added.map((item) => item.id)).toEqual(['studio.ui.gradient-kit']);
    expect(fixed.installed.map((item) => item.id).sort()).toEqual(['studio.ui.gradient-kit', 'studio.ui.social-proof']);
    expect(gradient.id).toBe('studio.ui.gradient-kit');
  });
});
