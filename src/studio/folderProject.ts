/**
 * Чистые помощники для проектов-папок: папка проекта хранит файл
 * `*.tauri-studio.json` в корне. Не зависят от Tauri и покрыты unit-тестами.
 */

export const PROJECT_FILE_SUFFIX = '.tauri-studio.json';

/** Имя файла проекта, которое создаётся для папки: `<папка>.tauri-studio.json`. */
export function folderProjectFileName(folderName: string): string {
  const base = folderName.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 80) || 'tauri-studio-project';
  return `${base}${PROJECT_FILE_SUFFIX}`;
}

/**
 * Выбирает файл проекта среди файлов в корне папки:
 * 1) `<папка>.tauri-studio.json`, 2) `project.tauri-studio.json`,
 * 3) первый по алфавиту `*.tauri-studio.json`. Возвращает null, если подходящих нет.
 */
export function pickProjectFileFromFolder(fileNames: string[], folderName: string): string | null {
  const candidates = fileNames.filter((name) => name.toLowerCase().endsWith(PROJECT_FILE_SUFFIX));
  if (candidates.length === 0) return null;
  const normalizedFolder = folderName.trim().toLowerCase();
  const lower = (value: string) => value.toLowerCase();
  const preferred = candidates.find((name) => lower(name) === lower(`${folderName.trim()}${PROJECT_FILE_SUFFIX}`));
  if (preferred && normalizedFolder) return preferred;
  const projectNamed = candidates.find((name) => lower(name) === lower(`project${PROJECT_FILE_SUFFIX}`));
  if (projectNamed) return projectNamed;
  return [...candidates].sort((a, b) => a.localeCompare(b, 'ru'))[0];
}

/** Название проекта-папки по названию приложения (латиница/кириллица, цифры, дефис). */
export function suggestedProjectFolderName(projectName: string): string {
  const cleaned = projectName
    .trim()
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || 'tauri-studio-project';
}

/** Проверяет название новой папки перед созданием. Возвращает текст ошибки или null. */
export function validateFolderName(folderName: string): string | null {
  const name = folderName.trim();
  if (!name) return 'Укажите название папки проекта.';
  if (name === '.' || name === '..') return 'Название папки не может быть «.» или «..».';
  if (/[\\/]/.test(name)) return 'Название папки не должно содержать разделители пути.';
  if (/[\u0000-\u001f]/.test(name)) return 'Название папки не должно содержать управляющие символы.';
  if (name.length > 80) return 'Название папки длиннее 80 символов.';
  return null;
}

/** Соединяет путь к папке и имя файла, сохраняя стиль разделителей исходного пути. */
export function joinFolderPath(folder: string, fileName: string): string {
  const trimmed = folder.replace(/[\\/]+$/, '');
  const separator = folder.includes('\\') && !folder.includes('/') ? '\\' : '/';
  return `${trimmed}${separator}${fileName}`;
}
