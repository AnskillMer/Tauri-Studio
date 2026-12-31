import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createStarterProject } from '../model';
import { generateAppFiles, generateManifest, generateProjectJson, generateReactSource } from '../generator';

const root = process.cwd();
const tscBin = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');

/**
 * Настоящая проверка типов сгенерированного приложения: файлы пишутся во
 * временную папку внутри проекта (чтобы `react` находился в node_modules) и
 * компилируются тем же `tsc`, что и сам Tauri Studio.
 */
function typecheckGenerated(files: Record<string, string>): { ok: boolean; output: string } {
  const dir = mkdtempSync(path.join(root, '.generated-typecheck-'));
  try {
    for (const [name, contents] of Object.entries(files)) writeFileSync(path.join(dir, name), contents);
    execFileSync(
      tscBin,
      ['--ignoreConfig', '--noEmit', '--strict', '--jsx', 'react-jsx', '--target', 'ES2020', '--module', 'ESNext', '--moduleResolution', 'Bundler', '--skipLibCheck', '--esModuleInterop', ...Object.keys(files)],
      { cwd: dir, encoding: 'utf8', stdio: 'pipe' },
    );
    return { ok: true, output: '' };
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string };
    return { ok: false, output: `${failure.stdout ?? ''}${failure.stderr ?? ''}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('генерация приложения', () => {
  it('создаёт App.tsx и self-contained runtime.tsx', () => {
    const project = createStarterProject('Генератор');
    const files = generateAppFiles(project);
    expect(files.map((file) => file.path)).toEqual(['src/App.tsx', 'src/runtime.tsx']);
    const app = files[0].contents;
    expect(app).toContain("import { GeneratedApp, type AnyProject } from './runtime';");
    expect(app).toContain('export default function App()');
    expect(app).toContain(project.name);
    expect(app).toContain('Начать работу');
    expect(app).not.toContain('</script');
    const runtime = files[1].contents;
    expect(runtime).toContain('export function GeneratedApp');
    expect(runtime).not.toMatch(/^import .*\.css/m);
    expect(runtime).not.toContain('?raw');
  });

  it('экранирует закрывающий тег script и разделители комментария в данных проекта', () => {
    const project = createStarterProject('Имя */ с <script>');
    project.screens[0].name = '</script><script>alert(1)</script>';
    const source = generateReactSource(project);
    expect(source).toContain('\\u003c/script>');
    expect(source).not.toContain('</script><script>alert(1)');
  });

  it('сгенерированные App.tsx и runtime.tsx проходят строгую проверку типов TypeScript', () => {
    const project = createStarterProject('Проверка типов');
    const files = generateAppFiles(project);
    const result = typecheckGenerated({
      'App.tsx': files[0].contents,
      'runtime.tsx': files[1].contents,
    });
    if (process.env.DEBUG_GEN) console.log(result.output.slice(0, 1500));
    expect(result.output).toBe('');
    expect(result.ok).toBe(true);
  }, 90_000);

  it('проверка типов действительно ловит ошибку в сгенерированном коде', () => {
    const project = createStarterProject();
    const [app, runtime] = generateAppFiles(project);
    const broken = app.contents.replace('project={project}', 'project={project} brokenProp={42}');
    const result = typecheckGenerated({ 'App.tsx': broken, 'runtime.tsx': runtime.contents });
    expect(result.ok).toBe(false);
    expect(result.output).toMatch(/brokenProp/);
  }, 90_000);

  it('generateProjectJson и generateManifest отражают живой проект', () => {
    const project = createStarterProject('Манифест');
    const parsed = JSON.parse(generateProjectJson(project));
    expect(parsed.name).toBe('Манифест');
    const manifest = JSON.parse(generateManifest(project));
    expect(manifest.generator).toMatch(/Tauri Studio 0\.1\.0/);
    expect(manifest.project).toBe('Манифест');
    expect(manifest.screens).toHaveLength(2);
    expect(manifest.screens[1].name).toBe('Второй экран');
    expect(manifest.logicRules).toBe(3);
  });
});
