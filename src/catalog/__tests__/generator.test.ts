import { describe, expect, it } from 'vitest';
import { createStarterProject } from '../../studio/model';
import { generateAppFiles, generateReactSource } from '../../studio/generator';
import { BUILTIN_ADAPTERS } from '../adapters/builtinAdapters';
import { AdapterRegistry } from '../adapters/AdapterRegistry';
import { generateAdaptersSource } from '../adapters/generateAdapters';

describe('интеграция адаптеров с генератором приложения', () => {
  it('обычный проект без внешних адаптеров по-прежнему генерирует ровно два файла', () => {
    const project = createStarterProject('Обычный проект');
    const files = generateAppFiles(project);
    expect(files.map((file) => file.path)).toEqual(['src/App.tsx', 'src/runtime.tsx']);
    expect(generateAdaptersSource(project)).toBeNull();
    expect(files[0].contents).not.toContain("./adapters");
    expect(files[0].contents).not.toContain('adapters={adapters}');
  });

  it('проект с компонентом Recharts на экране получает src/adapters.tsx и импорт в App.tsx', async () => {
    const registry = new AdapterRegistry(false);
    const project = createStarterProject('С графиком');
    const recharts = BUILTIN_ADAPTERS.find((adapter) => adapter.id === 'recharts')!;
    const installed = await registry.install(recharts, []);
    expect(installed.ok).toBe(true);
    if (!installed.ok) return;
    project.extensions.push(installed.extension);
    project.screens[0].nodes.push({ ...project.screens[0].nodes[0], id: 'node-chart', kind: 'RechartsPieChart' });

    const files = generateAppFiles(project);
    expect(files.map((file) => file.path)).toEqual(['src/App.tsx', 'src/runtime.tsx', 'src/adapters.tsx']);
    expect(files[0].contents).toContain("import { adapters } from './adapters';");
    expect(files[0].contents).toContain('adapters={adapters}');
    const adapters = files.find((file) => file.path === 'src/adapters.tsx')!.contents;
    expect(adapters).toContain("from 'recharts'");
    expect(adapters).toContain('export function RechartsPieChart');
    expect(adapters).not.toContain("from './runtime'");
    // runtime остаётся self-contained: импортирует только React и lucide-react.
    expect(files[1].contents).not.toContain('recharts');
    expect(files[1].contents).not.toContain("./adapters");
  });

  it('компонент base-адаптера Lucide генерируется без adapters.tsx', async () => {
    const registry = new AdapterRegistry(false);
    const project = createStarterProject('С иконкой');
    const lucide = BUILTIN_ADAPTERS.find((adapter) => adapter.id === 'lucide-react')!;
    const installed = await registry.install(lucide, []);
    expect(installed.ok).toBe(true);
    if (!installed.ok) return;
    project.extensions.push(installed.extension);
    project.screens[0].nodes.push({ ...project.screens[0].nodes[0], id: 'node-icon', kind: 'LucideIcon' });

    const files = generateAppFiles(project);
    expect(files.map((file) => file.path)).toEqual(['src/App.tsx', 'src/runtime.tsx']);
    expect(generateAdaptersSource(project)).toBeNull();
    // Base-адаптер рисуется встроенным Icon-рендерером runtime, а не внешним модулем.
    expect(files[1].contents).toContain('resolveKind');
    expect(generateReactSource(project)).toContain('LucideIcon');
  });
});
