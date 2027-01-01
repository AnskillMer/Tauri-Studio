import { describe, expect, it } from 'vitest';
import { classifyLicense } from '../security/LicenseChecker';
import { checkCompatibility, detectCatalogEnvironment } from '../core/CompatibilityChecker';
import { riskLabel, typosquatMatch, verifyPackage } from '../core/PackageVerifier';
import type { CatalogItem, CatalogItemDetails } from '../types';
import type { VulnerabilityChecker } from '../security/VulnerabilityChecker';

function makeItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: 'npm:demo',
    name: 'demo',
    title: 'Demo',
    description: 'Пакет',
    kind: 'npm',
    source: 'npm',
    version: '1.0.0',
    license: 'MIT',
    repository: 'https://github.com/example/demo',
    keywords: [],
    categories: [],
    technologies: ['npm'],
    ...overrides,
  };
}

function fakeChecker(result: Awaited<ReturnType<VulnerabilityChecker['check']>>): VulnerabilityChecker {
  return { check: async () => result } as unknown as VulnerabilityChecker;
}

const checked = { status: 'checked' as const, ids: [], summaries: [], note: 'Проверено через OSV.' };

describe('классификация лицензий', () => {
  it('распознаёт разрешительные и копилефт-лицензии', () => {
    expect(classifyLicense('MIT')).toMatchObject({ category: 'permissive', id: 'MIT' });
    expect(classifyLicense('Apache-2.0')).toMatchObject({ category: 'permissive' });
    expect(classifyLicense('GPL-3.0-only')).toMatchObject({ category: 'strong-copyleft' });
    expect(classifyLicense('LGPL-2.1')).toMatchObject({ category: 'weak-copyleft' });
    expect(classifyLicense('AGPL-3.0')).toMatchObject({ category: 'strong-copyleft' });
    expect(classifyLicense('MIT').warning).toBeUndefined();
  });

  it('для выражений OR выбирает более разрешительную, для AND — более строгую', () => {
    expect(classifyLicense('MIT OR Apache-2.0')).toMatchObject({ category: 'permissive' });
    expect(classifyLicense('MIT AND GPL-3.0-only')).toMatchObject({ category: 'strong-copyleft' });
  });

  it('честно помечает неизвестную лицензию предупреждением', () => {
    const unknown = classifyLicense(undefined);
    expect(unknown.category).toBe('unknown');
    expect(unknown.warning).toMatch(/неизвестна/i);
    expect(classifyLicense('Кастомная-лицензия').category).toBe('unknown');
  });
});

describe('проверка источника и признаков подмены', () => {
  it('находит опечатки в именах популярных пакетов', () => {
    expect(typosquatMatch('lodas', 'npm')).toBe('lodash');
    expect(typosquatMatch('reactt', 'npm')).toBe('react');
    expect(typosquatMatch('serdee', 'crates')).toBe('serde');
    expect(typosquatMatch('recharts', 'npm')).toBeNull();
    expect(typosquatMatch('ab', 'npm')).toBeNull();
  });

  it('формирует отчёт с честным дисклеймером и флагами риска', async () => {
    const report = await verifyPackage(
      makeItem({
        name: 'lodas',
        raw: { hasInstallScript: true, peerDependencies: { react: '^19.0.0' } },
      }),
      null,
      { checker: fakeChecker(checked) },
    );
    expect(report.risk).toBe('high');
    expect(report.flags.some((flag) => flag.severity === 'error' && /lodash/.test(flag.message))).toBe(true);
    expect(report.flags.some((flag) => /install-скрипт/i.test(flag.message))).toBe(true);
    expect(report.disclaimer).toMatch(/Полная проверка безопасности не проводилась/);
    expect(report.source.trustedRegistry).toBe(true);
    expect(report.vulnerabilities.status).toBe('checked');
    expect(riskLabel(report.risk)).toMatch(/высокий/);
  });

  it('показывает уязвимости OSV как высокий риск', async () => {
    const report = await verifyPackage(makeItem(), null, {
      checker: fakeChecker({ status: 'checked', ids: ['GHSA-1234'], summaries: ['Проблема'], note: 'Проверено через OSV.' }),
    });
    expect(report.risk).toBe('high');
    expect(report.flags.some((flag) => flag.message.includes('GHSA-1234'))).toBe(true);
  });

  it('при недоступности OSV честно пишет, что проверка не выполнялась', async () => {
    const report = await verifyPackage(makeItem(), null, {
      checker: fakeChecker({ status: 'unavailable', ids: [], summaries: [], note: 'OSV недоступен — известные уязвимости не проверялись.' }),
    });
    expect(report.risk).toBe('medium');
    expect(report.flags.some((flag) => /OSV недоступен/.test(flag.message))).toBe(true);
  });

  it('отмечает GitHub-репозитории и пользовательские адаптеры отдельными предупреждениями', async () => {
    const github = await verifyPackage(makeItem({ source: 'github', kind: 'github', license: 'MIT' }), null, { checker: fakeChecker(checked) });
    expect(github.flags.some((flag) => /GitHub/.test(flag.message))).toBe(true);
    const adapter = await verifyPackage(makeItem({ source: 'adapter', kind: 'adapter', name: 'custom-ui', keywords: ['custom'], license: undefined }), null, { checker: fakeChecker(checked) });
    expect(adapter.flags.some((flag) => /адаптер/i.test(flag.message))).toBe(true);
    expect(adapter.vulnerabilities.status).toBe('checked');
  });
});

describe('проверка совместимости', () => {
  const env = detectCatalogEnvironment(true, { node: '22.11.0', rustc: '1.82.0', os: 'linux', toolchainChecked: true });

  it('блокирует несовместимый peer React 18 с React 19', () => {
    const item = makeItem({ raw: { peerDependencies: { react: '^18.0.0' } } });
    const report = checkCompatibility(item, null, env);
    expect(report.status).toBe('incompatible');
    expect(report.issues.some((issue) => issue.severity === 'error' && /React 19/.test(issue.message))).toBe(true);
  });

  it('принимает совместимый peer React 19 и пишет, с чем сверялось', () => {
    const item = makeItem({ raw: { peerDependencies: { react: '^19.0.0' } } });
    const report = checkCompatibility(item, null, env);
    expect(report.status).toBe('compatible');
    expect(report.issues).toEqual([]);
    expect(report.checkedAgainst.join(' ')).toContain('React 19.0.0');
    expect(report.notes.some((note) => /совместим/.test(note))).toBe(true);
  });

  it('сообщает о несовместимой версии Rust и yanked-версии', () => {
    const details: CatalogItemDetails = {
      ...makeItem({ kind: 'crate', source: 'crates', name: 'demo-crate', raw: { rustVersion: '1.90', yanked: false } }),
      versions: [],
      dependencies: [],
    };
    const report = checkCompatibility(details, null, env);
    expect(report.status).toBe('incompatible');
    expect(report.issues.some((issue) => /Rust 1\.90/.test(issue.message))).toBe(true);

    const yanked = checkCompatibility(makeItem({ raw: { yanked: true } }), null, env);
    expect(yanked.status).toBe('incompatible');
  });

  it('предупреждает о платформенных ограничениях Tauri-интеграции и ручной инициализации', () => {
    const item = makeItem({
      kind: 'tauri-plugin',
      source: 'tauri',
      name: 'single-instance',
      technologies: ['tauri', 'rust'],
      integration: {
        id: 'single-instance',
        cargoPackage: 'tauri-plugin-single-instance',
        cargoVersion: '2',
        permissions: [],
        platforms: ['windows', 'macos', 'linux'],
        setup: '',
        docsUrl: 'https://tauri.app',
        category: 'Операционная система',
      },
    });
    const report = checkCompatibility(item, null, env, { target: 'mobile' });
    expect(report.status).toBe('warning');
    expect(report.issues.some((issue) => /mobile/.test(issue.message))).toBe(true);
    expect(report.issues.some((issue) => /ручная инициализация/i.test(issue.message))).toBe(true);
  });

  it('для GitHub без проверяемых требований честно возвращает unknown', () => {
    const report = checkCompatibility(makeItem({ kind: 'github', source: 'github' }), null, env);
    expect(report.status).toBe('unknown');
    expect(report.notes.some((note) => /GitHub/.test(note))).toBe(true);
  });
});
