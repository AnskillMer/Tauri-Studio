import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatDownloadProgress,
  formatUpdateDate,
  humanizeUpdateError,
  notesToBlocks,
  parseUpdateNotes,
} from '../updateNotes';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { APP_LICENSE, APP_REPO, APP_UPDATE_MANIFEST_URL, APP_VERSION } from '../meta';

const NOTES = `# Tauri Studio 0.1.3

## Русский

Обновление с исправлениями.

### Что нового
- Исправлена вёрстка
- Улучшено обновление

## English

A bug-fix release.

### What's new
- Fixed layout
- Improved updater
`;

describe('parseUpdateNotes', () => {
  it('разделяет двуязычные заметки на русскую и английскую части', () => {
    const sections = parseUpdateNotes(NOTES);
    expect(sections.ru).toContain('Обновление с исправлениями.');
    expect(sections.ru).toContain('### Что нового');
    expect(sections.ru).not.toContain('A bug-fix release.');
    expect(sections.en).toContain('A bug-fix release.');
    expect(sections.en).toContain('- Fixed layout');
    expect(sections.en).not.toContain('Исправлена вёрстка');
    expect(sections.other).toContain('# Tauri Studio 0.1.3');
  });

  it('распознаёт заголовки Russian/English и не требует обеих частей', () => {
    const onlyEn = parseUpdateNotes('## English\nOnly English notes');
    expect(onlyEn.en).toBe('Only English notes');
    expect(onlyEn.ru).toBe('');

    const onlyRu = parseUpdateNotes('## Русский\nТолько русский текст');
    expect(onlyRu.ru).toBe('Только русский текст');
  });

  it('без заголовков языка возвращает весь текст в other, а пустой ввод — пустые секции', () => {
    expect(parseUpdateNotes('Просто текст без заголовков')).toEqual({ ru: '', en: '', other: 'Просто текст без заголовков' });
    expect(parseUpdateNotes(undefined)).toEqual({ ru: '', en: '', other: '' });
    expect(parseUpdateNotes('')).toEqual({ ru: '', en: '', other: '' });
  });
});

describe('notesToBlocks', () => {
  it('разбирает заголовки, пункты и абзацы, убирая лишние ** и пустые строки', () => {
    const blocks = notesToBlocks('### Что нового\n- **Важно**: исправление\n\nОбычный абзац\n* Ещё пункт');
    expect(blocks).toEqual([
      { kind: 'heading', text: 'Что нового' },
      { kind: 'bullet', text: 'Важно: исправление' },
      { kind: 'paragraph', text: 'Обычный абзац' },
      { kind: 'bullet', text: 'Ещё пункт' },
    ]);
  });

  it('обрабатывает пустой текст', () => {
    expect(notesToBlocks('')).toEqual([]);
    expect(notesToBlocks('\n \n')).toEqual([]);
  });
});

describe('formatUpdateDate', () => {
  it('форматирует ISO-дату как ДД.ММ.ГГГГ', () => {
    expect(formatUpdateDate('2026-12-31T10:00:00Z')).toMatch(/^\d{2}\.\d{2}\.2026$/);
    expect(formatUpdateDate('2026-01-05T10:00:00Z')).toBe('05.01.2026');
  });

  it('возвращает пустую строку без даты или при мусоре', () => {
    expect(formatUpdateDate(undefined)).toBe('');
    expect(formatUpdateDate(null)).toBe('');
    expect(formatUpdateDate('not-a-date')).toBe('');
  });
});

describe('formatBytes и formatDownloadProgress', () => {
  it('форматирует байты, килобайты и мегабайты с запятой', () => {
    expect(formatBytes(0)).toBe('0 Б');
    expect(formatBytes(512)).toBe('512 Б');
    expect(formatBytes(1536)).toBe('1,5 КБ');
    expect(formatBytes(7.4 * 1024 * 1024)).toBe('7,4 МБ');
    expect(formatBytes(-5)).toBe('0 Б');
  });

  it('собирает строку прогресса с общим размером и процентом', () => {
    expect(formatDownloadProgress(1024 * 1024, 2 * 1024 * 1024, 50)).toBe('1,0 МБ из 2,0 МБ (50%)');
    expect(formatDownloadProgress(1024 * 1024, null, null)).toBe('1,0 МБ');
    expect(formatDownloadProgress(0, 1024 * 1024, 0)).toBe('0 Б из 1,0 МБ (0%)');
  });
});

describe('humanizeUpdateError', () => {
  it('переводит сетевые ошибки, 404 и ошибку подписи в понятные сообщения', () => {
    expect(humanizeUpdateError(new Error('error sending request for url'))).toContain('GitHub Releases');
    expect(humanizeUpdateError('Request failed with status 404')).toContain('нет файла обновления');
    expect(humanizeUpdateError(new Error('Signature verification failed'))).toContain('Подпись обновления не совпала');
  });

  it('сообщает о правах и неподдерживаемом формате', () => {
    expect(humanizeUpdateError('Permission denied (os error 13)')).toContain('Нет прав');
    expect(humanizeUpdateError('unsupported bundle type')).toContain('не поддерживается автообновлением');
  });

  it('не теряет незнакомый текст и обрабатывает пустое значение', () => {
    expect(humanizeUpdateError('Something odd happened')).toBe('Ошибка обновления: Something odd happened');
    expect(humanizeUpdateError('')).toContain('неизвестная ошибка');
    expect(humanizeUpdateError(null)).toContain('неизвестная ошибка');
  });
});

describe('метаданные приложения', () => {
  it('содержат версию 0.2.1, лицензию MPL-2.0 и репозиторий AnskillMer/Tauri-Studio', () => {
    expect(APP_VERSION).toBe('0.2.1');
    expect(APP_LICENSE).toBe('MPL-2.0');
    expect(APP_REPO).toBe('AnskillMer/Tauri-Studio');
    expect(APP_UPDATE_MANIFEST_URL).toBe('https://github.com/AnskillMer/Tauri-Studio/releases/latest/download/latest.json');
  });
});

describe('заметки релиза docs/releases/v0.2.1.md', () => {
  const notes = readFileSync(resolve(process.cwd(), 'docs/releases/v0.2.1.md'), 'utf8');

  it('содержат русскую и английскую части и разбираются на блоки', () => {
    const sections = parseUpdateNotes(notes);
    expect(sections.ru.length).toBeGreaterThan(200);
    expect(sections.en.length).toBeGreaterThan(200);
    expect(sections.ru).toContain('MPL-2.0');
    expect(sections.en).toContain('MPL-2.0');
    expect(sections.ru).toContain('Автообновление');
    expect(sections.ru).toContain('npm-пакеты');
    expect(sections.ru).toContain('70 параметров');
    expect(sections.ru).toContain('Единый каталог');
    expect(sections.ru).toContain('Lucide');
    expect(sections.ru).toContain('Tauri-Studio_0.2.1_x64-setup.exe');
    expect(sections.en).toContain('Auto-update');
    expect(sections.en).toContain('npm packages');
    expect(sections.en).toContain('70 settings');
    expect(sections.en).toContain('Unified catalog');
    expect(sections.en).toContain('Lucide');
    expect(sections.en).toContain('Tauri-Studio_0.2.1_amd64.AppImage');
    expect(notesToBlocks(sections.ru).length).toBeGreaterThan(5);
    expect(notesToBlocks(sections.en).length).toBeGreaterThan(5);
  });
});
