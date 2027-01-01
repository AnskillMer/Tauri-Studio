/**
 * Real code generation: the App entry embeds the current project document and
 * imports the self-contained runtime that powers the IDE preview. Nothing here
 * is sample code — every generated value comes from the live project.
 */
import runtimeSource from '../runtime/generatedRuntime.tsx?raw';
import { normalizeProject, type Project } from './model';
import { resolveProjectNpmPackages } from './npmPackages';
import { generateAdaptersSource } from '../catalog/adapters/generateAdapters';

export interface GeneratedFile {
  /** Path relative to the generated application root. */
  path: string;
  contents: string;
}

function safeJson(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(/</g, '\\u003c');
}

/** Serialize the project into the generated app, stripping editor-only comments. */
export function serializableProject(project: Project): Project {
  const normalized = normalizeProject(project);
  return {
    ...normalized,
    updatedAt: new Date().toISOString(),
  };
}

/** Entry component (`src/App.tsx`) of the generated application. */
export function generateReactSource(project: Project, device?: 'desktop' | 'mobile'): string {
  const data = serializableProject(project);
  const comment = `${data.name.replace(/[\r\n*/]/g, ' ')} · Tauri Studio ${data.version}`;
  const deviceLine = device ? `\n      device=${JSON.stringify(device)}` : '';
  const hasAdapters = generateAdaptersSource(project) !== null;
  const adapterImport = hasAdapters ? "import { adapters } from './adapters';\n" : '';
  const adapterProp = hasAdapters ? '\n      adapters={adapters}' : '';
  return `// Сгенерировано Tauri Studio ${data.version}. Не редактируйте вручную:
// измените проект в визуальном конструкторе и пересоберите приложение.
// Проект: ${comment}
${adapterImport}import { GeneratedApp, type AnyProject } from './runtime';

// Документ проекта из визуального конструктора. Тип AnyProject описывает
// структуру, которую ожидает runtime; данные полностью статические.
const project: AnyProject = ${safeJson(data)};

export default function App() {
  return (
    <GeneratedApp
      project={project}${deviceLine}${adapterProp}
    />
  );
}
`;
}

/** Self-contained runtime (`src/runtime.tsx`) copied into generated apps. */
export function generateRuntimeSource(): string {
  return `// Tauri Studio runtime 0.2.1 — shared by preview and generated apps.\n${runtimeSource}`;
}

/** Complete set of application-specific source files handed to the build manager. */
export function generateAppFiles(project: Project, device?: 'desktop' | 'mobile'): GeneratedFile[] {
  const files: GeneratedFile[] = [
    { path: 'src/App.tsx', contents: generateReactSource(project, device) },
    { path: 'src/runtime.tsx', contents: generateRuntimeSource() },
  ];
  const adapters = generateAdaptersSource(project);
  if (adapters) files.push({ path: 'src/adapters.tsx', contents: adapters });
  return files;
}

export function generateProjectJson(project: Project): string {
  return JSON.stringify(normalizeProject(project), null, 2);
}

/** Compact human-readable manifest used in build reports and exported archives. */
export function generateManifest(project: Project): string {
  const nodes = project.screens.reduce((sum, screen) => sum + screen.nodes.length, 0);
  return JSON.stringify(
    {
      generator: `Tauri Studio ${project.version}`,
      project: project.name,
      identifier: project.settings.identifier,
      appVersion: project.settings.appVersion,
      target: project.target,
      screens: project.screens.map((screen) => ({ id: screen.id, name: screen.name, type: screen.type, components: screen.nodes.length })),
      components: nodes,
      resources: project.resources.length,
      variables: project.variables.length,
      logicRules: project.logic.length,
      logicBlocks: project.logicGraph.nodes.length,
      logicWires: project.logicGraph.wires.length,
      extensions: project.extensions.map((extension) => `${extension.id}@${extension.version}`),
      npmPackages: resolveProjectNpmPackages(project).entries.map((entry) => `${entry.name}@${entry.version} (${entry.source})`),
    },
    null,
    2,
  );
}
