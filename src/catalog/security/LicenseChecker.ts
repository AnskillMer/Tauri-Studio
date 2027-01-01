/**
 * Классификация лицензий. Это справочная оценка по SPDX-идентификаторам,
 * а не юридическая консультация. Неизвестные лицензии честно помечаются
 * предупреждением.
 */
import type { SecurityReport } from '../types';

export type LicenseCategory = SecurityReport['license']['category'];

export interface LicenseInfo {
  id: string;
  category: LicenseCategory;
  summary: string;
  warning?: string;
}

interface LicenseRule {
  id: string;
  category: LicenseCategory;
  summary: string;
}

const RULES: LicenseRule[] = [
  { id: 'MIT', category: 'permissive', summary: 'Разрешительная лицензия: можно использовать, изменять и распространять, сохраняя уведомление об авторских правах.' },
  { id: 'Apache-2.0', category: 'permissive', summary: 'Разрешительная лицензия с явной патентной оговоркой и требованием сохранять уведомления.' },
  { id: 'BSD-2-Clause', category: 'permissive', summary: 'Разрешительная лицензия BSD (2 пункта).' },
  { id: 'BSD-3-Clause', category: 'permissive', summary: 'Разрешительная лицензия BSD (3 пункта).' },
  { id: 'ISC', category: 'permissive', summary: 'Разрешительная лицензия, упрощённый аналог MIT/BSD.' },
  { id: 'Unlicense', category: 'permissive', summary: 'Отказ от авторских прав, свободное использование.' },
  { id: 'CC0-1.0', category: 'permissive', summary: 'Общественное достояние, свободное использование.' },
  { id: 'Zlib', category: 'permissive', summary: 'Разрешительная лицензия zlib.' },
  { id: '0BSD', category: 'permissive', summary: 'Разрешительная лицензия без условия указания авторства.' },
  { id: 'BSL-1.0', category: 'permissive', summary: 'Boost Software License, разрешительная лицензия.' },
  { id: 'MPL-2.0', category: 'weak-copyleft', summary: 'Слабое копилефт: изменения файлов под MPL нужно раскрывать, остальной код можно оставить закрытым.' },
  { id: 'LGPL-2.1', category: 'weak-copyleft', summary: 'Слабое копилефт: динамическая линковка обычно допустима, изменения библиотеки нужно раскрывать.' },
  { id: 'LGPL-3.0', category: 'weak-copyleft', summary: 'Слабое копилефт: динамическая линковка обычно допустима, изменения библиотеки нужно раскрывать.' },
  { id: 'EPL-2.0', category: 'weak-copyleft', summary: 'Eclipse Public License, слабое копилефт.' },
  { id: 'GPL-2.0', category: 'strong-copyleft', summary: 'Сильное копилефт: распространение производной работы требует раскрытия исходников под GPL.' },
  { id: 'GPL-3.0', category: 'strong-copyleft', summary: 'Сильное копилефт: распространение производной работы требует раскрытия исходников под GPL.' },
  { id: 'AGPL-3.0', category: 'strong-copyleft', summary: 'Сетевое сильное копилефт: раскрытие исходников требуется и при предоставлении доступа по сети.' },
];

function normalizeToken(token: string): string | null {
  const cleaned = token.trim().replace(/^\(|\)$/g, '').replace(/\+$/, '').replace(/-only$/i, '');
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();
  for (const rule of RULES) {
    if (rule.id.toLowerCase() === lower) return rule.id;
    const short = rule.id.toLowerCase().split('-')[0];
    if (lower === short || lower === `${short} license` || lower === `${short} license 2.0` || lower === `${short} license 3.0`) {
      // «GPL» без версии: выбираем более осторожную 3.0.
      if (rule.id === 'GPL-3.0' || rule.id === 'LGPL-3.0' || rule.id === 'AGPL-3.0') {
        if (!/2\.1/.test(lower) && !/2\.0/.test(lower)) return rule.id;
      }
      if (!/\d/.test(lower)) {
        if (lower === 'lgpl') return 'LGPL-3.0';
        if (lower === 'gpl') return 'GPL-3.0';
        if (lower === 'agpl') return 'AGPL-3.0';
        if (lower === 'mpl') return 'MPL-2.0';
        if (lower === 'bsd') return 'BSD-3-Clause';
        if (lower === 'apache') return 'Apache-2.0';
        return rule.id;
      }
    }
  }
  return null;
}

function findRule(id: string): LicenseRule | undefined {
  return RULES.find((rule) => rule.id === id);
}

const CATEGORY_ORDER: Record<LicenseCategory, number> = {
  permissive: 0,
  'weak-copyleft': 1,
  'strong-copyleft': 2,
  unknown: 3,
};

/** Определяет категорию лицензии, в том числе для выражений SPDX через OR/AND. */
export function classifyLicense(rawLicense: string | undefined): LicenseInfo {
  const raw = (rawLicense ?? '').trim();
  if (!raw || raw === 'UNKNOWN' || raw === 'NOASSERTION' || raw === '—') {
    return {
      id: raw || 'не указана',
      category: 'unknown',
      summary: 'Лицензия не указана в метаданных пакета.',
      warning: 'Лицензия неизвестна — перед использованием в продукте проверьте условия в репозитории пакета.',
    };
  }

  // Выражения вида «MIT OR Apache-2.0» и «MIT AND GPL-3.0-only».
  const hasOr = /\s+OR\s+/i.test(raw);
  const hasAnd = /\s+AND\s+/i.test(raw);
  if (hasOr || hasAnd) {
    const tokens = raw
      .replace(/[()]/g, ' ')
      .split(/\s+(?:OR|AND)\s+|,|\//i)
      .map((part) => part.trim())
      .filter(Boolean);
    const resolved = tokens.map((token) => normalizeToken(token)).filter((value): value is string => Boolean(value));
    if (resolved.length) {
      const rules = resolved.map((id) => findRule(id)!).filter(Boolean);
      if (!rules.length) {
        return {
          id: raw,
          category: 'unknown',
          summary: 'Составная лицензия не распознана автоматически.',
          warning: 'Проверьте условия составной лицензии вручную.',
        };
      }
      // Для OR можно выбрать более разрешительную; для AND действуют все условия,
      // поэтому берём самую строгую категорию.
      const chosen = hasAnd
        ? rules.reduce((worst, rule) => (CATEGORY_ORDER[rule.category] > CATEGORY_ORDER[worst.category] ? rule : worst), rules[0])
        : rules.reduce((best, rule) => (CATEGORY_ORDER[rule.category] < CATEGORY_ORDER[best.category] ? rule : best), rules[0]);
      return {
        id: raw,
        category: chosen.category,
        summary: `${hasOr && !hasAnd ? 'Можно выбрать одну из лицензий' : 'Действуют условия всех лицензий'}: ${rules.map((rule) => rule.id).join(', ')}. ${chosen.summary}`,
        ...(chosen.category === 'strong-copyleft' ? { warning: 'Сильное копилефт: проверьте совместимость с лицензией вашего продукта.' } : {}),
      };
    }
  }

  // Ключевые слова в свободном тексте (npm иногда хранит «MIT License» и т.п.).
  const lower = raw.toLowerCase();
  const direct = RULES.find((rule) => lower.includes(rule.id.toLowerCase()));
  if (direct) {
    return {
      id: direct.id,
      category: direct.category,
      summary: direct.summary,
      ...(direct.category === 'strong-copyleft' ? { warning: 'Сильное копилефт: проверьте совместимость с лицензией вашего продукта.' } : {}),
    };
  }
  const normalized = normalizeToken(raw);
  const rule = normalized ? findRule(normalized) : undefined;
  if (rule) return { id: rule.id, category: rule.category, summary: rule.summary };
  return {
    id: raw,
    category: 'unknown',
    summary: 'Лицензия не распознана автоматически.',
    warning: 'Проверьте лицензию вручную: автоматическая классификация не сработала.',
  };
}
