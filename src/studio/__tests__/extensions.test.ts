import { describe, expect, it } from 'vitest';
import {
  BUNDLED_EXTENSION_CATALOG,
  compareSemver,
  extensionDependencyState,
  installExtensionPackage,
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
