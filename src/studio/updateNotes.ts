/**
 * Чистые помощники для окна обновлений: разбор двуязычных заметок релиза
 * (русский + английский), форматирование даты, размера и ошибок.
 * Не зависят от Tauri, поэтому покрыты обычными unit-тестами.
 */

export interface UpdateNoteSections {
  ru: string;
  en: string;
  other: string;
}

const RU_HEADING = /^#{1,2}\s+(русский|russian|ru)\s*:?\s*$/i;
const EN_HEADING = /^#{1,2}\s+(english|английский|en)\s*:?\s*$/i;

/**
 * Разделяет заметки релиза на русскую и английскую части по заголовкам
 * `## Русский` и `## English`. Если заголовков нет, весь текст попадает в `other`.
 */
export function parseUpdateNotes(body?: string | null): UpdateNoteSections {
  const sections: UpdateNoteSections = { ru: '', en: '', other: '' };
  if (!body) return sections;
  let current: keyof UpdateNoteSections = 'other';
  const buckets: Record<keyof UpdateNoteSections, string[]> = { ru: [], en: [], other: [] };
  for (const line of body.replace(/\r\n?/g, '\n').split('\n')) {
    if (RU_HEADING.test(line)) {
      current = 'ru';
      continue;
    }
    if (EN_HEADING.test(line)) {
      current = 'en';
      continue;
    }
    buckets[current].push(line);
  }
  sections.ru = buckets.ru.join('\n').trim();
  sections.en = buckets.en.join('\n').trim();
  sections.other = buckets.other.join('\n').trim();
  return sections;
}

export type NoteBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'bullet'; text: string }
  | { kind: 'paragraph'; text: string };

function cleanInline(text: string): string {
  // В заметках релиза не используется полноценный Markdown; убираем только парные ** для жирного текста.
  return text.replace(/\*\*(.+?)\*\*/g, '$1').trim();
}

/** Преобразует простой Markdown заметок (`###`, `-`, абзацы) в блоки для отрисовки. */
export function notesToBlocks(text: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#{1,6}\s+/.test(line)) {
      blocks.push({ kind: 'heading', text: cleanInline(line.replace(/^#{1,6}\s+/, '')) });
    } else if (/^[-*]\s+/.test(line)) {
      blocks.push({ kind: 'bullet', text: cleanInline(line.replace(/^[-*]\s+/, '')) });
    } else {
      blocks.push({ kind: 'paragraph', text: cleanInline(line) });
    }
  }
  return blocks;
}

/** Дата релиза в формате ДД.ММ.ГГГГ; при отсутствии или ошибке — пустая строка. */
export function formatUpdateDate(date?: string | null): string {
  if (!date) return '';
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return '';
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${parsed.getFullYear()}`;
}

/** Размер в человекочитаемом виде: «7,4 МБ». */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 Б';
  if (bytes < 1024) return `${Math.round(bytes)} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} МБ`;
}

/** Строка прогресса загрузки: «3,1 из 7,4 МБ (42%)» или «3,1 МБ» без известного размера. */
export function formatDownloadProgress(downloaded: number, total: number | null, percent: number | null): string {
  const size = total ? `${formatBytes(downloaded)} из ${formatBytes(total)}` : formatBytes(downloaded);
  return percent === null ? size : `${size} (${percent}%)`;
}

/** Понятное сообщение об ошибке обновления на русском языке. */
export function humanizeUpdateError(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : String(error ?? '');
  const text = raw.trim();
  const lower = text.toLowerCase();
  if (!text) return 'Не удалось выполнить обновление: неизвестная ошибка.';
  if (lower.includes('signature')) {
    return 'Подпись обновления не совпала с ключом, встроенным в приложение. Обновление не установлено.';
  }
  if (lower.includes('404') || lower.includes('not found') || lower.includes('could not find')) {
    return 'В последнем релизе GitHub нет файла обновления для вашей платформы (Linux — AppImage, Windows — установщик NSIS).';
  }
  if (
    lower.includes('error sending request') ||
    lower.includes('dns') ||
    lower.includes('connect') ||
    lower.includes('network') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('fetch') ||
    lower.includes('request failed')
  ) {
    return 'Не удалось связаться с GitHub Releases. Проверьте подключение к интернету и повторите попытку.';
  }
  if (lower.includes('permission') || lower.includes('access denied') || lower.includes('read-only') || lower.includes('not writable')) {
    return 'Нет прав на замену файла приложения. Запустите обновление из папки, доступной для записи.';
  }
  if (lower.includes('unsupported') || lower.includes('not supported')) {
    return 'Этот формат установки не поддерживается автообновлением. Для Linux используйте AppImage, для Windows — установщик NSIS.';
  }
  return `Ошибка обновления: ${text}`;
}
