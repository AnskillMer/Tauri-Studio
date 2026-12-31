import { describe, expect, it } from 'vitest';
import {
  folderProjectFileName,
  joinFolderPath,
  pickProjectFileFromFolder,
  PROJECT_FILE_SUFFIX,
  suggestedProjectFolderName,
  validateFolderName,
} from '../folderProject';

describe('folderProjectFileName', () => {
  it('добавляет суффикс проекта и очищает запрещённые символы', () => {
    expect(PROJECT_FILE_SUFFIX).toBe('.tauri-studio.json');
    expect(folderProjectFileName('Моё приложение')).toBe('Моё приложение.tauri-studio.json');
    expect(folderProjectFileName('a/b:c')).toBe('a-b-c.tauri-studio.json');
    expect(folderProjectFileName('   ')).toBe('tauri-studio-project.tauri-studio.json');
    expect(folderProjectFileName('x'.repeat(100)).length).toBe(80 + PROJECT_FILE_SUFFIX.length);
  });
});

describe('pickProjectFileFromFolder', () => {
  it('предпочитает файл с именем папки', () => {
    expect(pickProjectFileFromFolder(['alpha.tauri-studio.json', 'beta.tauri-studio.json', 'notes.txt'], 'beta')).toBe('beta.tauri-studio.json');
  });

  it('затем выбирает project.tauri-studio.json, затем первый по алфавиту', () => {
    expect(pickProjectFileFromFolder(['z.tauri-studio.json', 'project.tauri-studio.json', 'a.tauri-studio.json'], 'other')).toBe('project.tauri-studio.json');
    expect(pickProjectFileFromFolder(['z.tauri-studio.json', 'a.tauri-studio.json'], 'other')).toBe('a.tauri-studio.json');
  });

  it('регистронезависим к суффиксу и возвращает null, если подходящих файлов нет', () => {
    expect(pickProjectFileFromFolder(['App.Tauri-Studio.JSON'], 'app')).toBe('App.Tauri-Studio.JSON');
    expect(pickProjectFileFromFolder([], 'app')).toBeNull();
    expect(pickProjectFileFromFolder(['readme.md', 'data.json'], 'app')).toBeNull();
  });
});

describe('suggestedProjectFolderName', () => {
  it('делает из названия безопасное имя папки', () => {
    expect(suggestedProjectFolderName('  Моё приложение  ')).toBe('Моё-приложение');
    expect(suggestedProjectFolderName('a/b\\c:d')).toBe('a-b-c-d');
    expect(suggestedProjectFolderName('///')).toBe('tauri-studio-project');
    expect(suggestedProjectFolderName('x'.repeat(100)).length).toBeLessThanOrEqual(60);
  });
});

describe('validateFolderName', () => {
  it('пропускает обычные имена, включая кириллицу и пробелы', () => {
    expect(validateFolderName('Мой проект')).toBeNull();
    expect(validateFolderName('app-2')).toBeNull();
  });

  it('отклоняет пустые имена, точки, разделители пути и длинные строки', () => {
    expect(validateFolderName('   ')).toContain('Укажите');
    expect(validateFolderName('.')).toContain('«.»');
    expect(validateFolderName('..')).toContain('«..»');
    expect(validateFolderName('a/b')).toContain('разделители');
    expect(validateFolderName('a\\b')).toContain('разделители');
    expect(validateFolderName('bad\u0001name')).toContain('управляющие');
    expect(validateFolderName('x'.repeat(81))).toContain('80');
  });
});

describe('joinFolderPath', () => {
  it('соединяет путь с прямым или обратным разделителем и убирает лишние слэши на конце', () => {
    expect(joinFolderPath('/home/user/projects/app/', 'app.tauri-studio.json')).toBe('/home/user/projects/app/app.tauri-studio.json');
    expect(joinFolderPath('C:\\Users\\me\\app\\', 'app.tauri-studio.json')).toBe('C:\\Users\\me\\app\\app.tauri-studio.json');
    expect(joinFolderPath('/projects/app', 'app.tauri-studio.json')).toBe('/projects/app/app.tauri-studio.json');
  });
});
