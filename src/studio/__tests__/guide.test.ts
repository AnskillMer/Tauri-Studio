import { describe, expect, it } from 'vitest';
import { createEmptyProject, createStarterProject, type InstalledExtension } from '../model';
import { BUNDLED_EXTENSION_CATALOG } from '../extensions';
import { buildGuideSteps, loadGuideProgress, projectHasStyledNode } from '../guide';

function bundledAsInstalled(): InstalledExtension[] {
  return BUNDLED_EXTENSION_CATALOG.map((pkg) => ({
    id: pkg.id,
    name: pkg.name,
    version: pkg.version,
    description: pkg.description,
    author: pkg.author,
    installedAt: '2027-01-01T00:00:00.000Z',
    checksum: '',
    components: pkg.components,
  }));
}

describe('обучение для новичков', () => {
  it('строит шаги по реальному состоянию проекта', () => {
    const empty = createEmptyProject('Черновик', 'desktop');
    const initial = buildGuideSteps(empty, loadGuideProgress());
    expect(initial).toHaveLength(8);
    expect(initial.find((step) => step.id === 'project')?.done).toBe(true);
    expect(initial.find((step) => step.id === 'components')?.done).toBe(false);
    expect(initial.find((step) => step.id === 'libraries')?.done).toBe(false);
    expect(initial.find((step) => step.id === 'styles')?.done).toBe(false);
    expect(initial.find((step) => step.id === 'preview')?.done).toBe(false);
    expect(initial.find((step) => step.id === 'signing')?.optional).toBe(true);
    expect(projectHasStyledNode(empty)).toBe(false);
  });

  it('отмечает шаги стартового проекта и ручной прогресс', () => {
    const starter = createStarterProject('Моё приложение', 'desktop');
    const steps = buildGuideSteps(starter, { previewed: true, buildOpened: true, signingOpened: false });
    const doneIds = steps.filter((step) => step.done).map((step) => step.id);
    expect(doneIds).toEqual(['project', 'components', 'styles', 'logic', 'preview', 'build']);
    expect(steps.find((step) => step.id === 'libraries')?.done).toBe(false);
    expect(steps.find((step) => step.id === 'signing')?.done).toBe(false);
  });

  it('считает библиотеки подключёнными, когда расширения есть в проекте', () => {
    const project = { ...createStarterProject('С библиотеками', 'desktop'), extensions: bundledAsInstalled() };
    const steps = buildGuideSteps(project, { previewed: true, buildOpened: true, signingOpened: true });
    expect(steps.every((step) => step.done)).toBe(true);
    const libraryStep = steps.find((step) => step.id === 'libraries');
    expect(libraryStep?.summary).toContain(`библиотек: ${BUNDLED_EXTENSION_CATALOG.length}`);
  });
});
