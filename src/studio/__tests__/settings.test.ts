import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  SETTINGS,
  SETTING_COUNT,
  SETTING_GROUPS,
  applySettingsToDocument,
  loadSettings,
  sanitizeSettings,
  saveSettings,
  settingDef,
  settingsByGroup,
} from '../settings';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => { data.delete(key); },
    setItem: (key, value) => { data.set(key, String(value)); },
  };
}

describe('настройки Tauri Studio', () => {
  beforeEach(() => {
    (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  });

  it('содержит ровно 70 параметров в 10 разделах по 7', () => {
    expect(SETTING_COUNT).toBe(70);
    expect(SETTINGS).toHaveLength(70);
    expect(SETTING_GROUPS).toHaveLength(10);
    for (const group of SETTING_GROUPS) {
      expect(settingsByGroup(group.id)).toHaveLength(7);
    }
    expect(new Set(SETTINGS.map((def) => def.key)).size).toBe(70);
    expect(Object.keys(DEFAULT_SETTINGS)).toHaveLength(70);
    const defaults = DEFAULT_SETTINGS as unknown as Record<string, boolean | number | string>;
    for (const def of SETTINGS) {
      expect(settingDef(def.key as never)).toBe(def);
      expect(defaults[def.key]).toBe(def.default);
      expect(def.label.length).toBeGreaterThan(2);
      expect(def.hint.length).toBeGreaterThan(5);
    }
  });

  it('каждый параметр имеет допустимое значение по умолчанию', () => {
    const defaults = DEFAULT_SETTINGS as unknown as Record<string, boolean | number | string>;
    for (const def of SETTINGS) {
      const value = defaults[def.key];
      if (def.type === 'toggle') expect(typeof value).toBe('boolean');
      else if (def.type === 'number') {
        expect(typeof value).toBe('number');
        expect(Number.isFinite(value)).toBe(true);
        expect(value as number).toBeGreaterThanOrEqual(def.min);
        expect(value as number).toBeLessThanOrEqual(def.max);
      } else if (def.type === 'select') {
        expect(def.options.some((option) => option.value === value)).toBe(true);
      } else {
        expect(typeof value).toBe('string');
      }
    }
  });

  it('sanitizeSettings приводит числа к шагу и диапазону, а строки — к допустимым значениям', () => {
    const cleaned = sanitizeSettings({
      uiFontSize: 999,
      uiRadius: 'abc',
      codeTabSize: '8',
      shape: 'nope',
      canvasArrowStep: 0.01,
      autosaveLimitMb: '3.3',
      signDefaultAlias: '  my alias!!  ',
      buildHistoryLimit: '30',
      unknownKey: true,
    });
    expect(cleaned.uiFontSize).toBe(15);
    expect(cleaned.uiRadius).toBe(DEFAULT_SETTINGS.uiRadius);
    expect(cleaned.codeTabSize).toBe('8');
    expect(cleaned.signDefaultAlias).toBe('myalias');
    expect(cleaned.canvasArrowStep).toBe(1);
    expect(cleaned.autosaveLimitMb).toBe(3.5);
    expect(cleaned.buildHistoryLimit).toBe(30);
    expect(Object.keys(cleaned)).toHaveLength(70);
    expect(cleaned).not.toHaveProperty('unknownKey');
    const invalid = sanitizeSettings(null);
    expect(invalid).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, codeTabSize: '3' }).codeTabSize).toBe(DEFAULT_SETTINGS.codeTabSize);
  });

  it('сохраняет и загружает настройки через localStorage', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    const next = sanitizeSettings({ ...DEFAULT_SETTINGS, uiFontSize: 16, uiCompactTopbar: true, canvasGridSize: 48, previewLogLimit: 250, extMaxComponents: 96 });
    saveSettings(next);
    const loaded = loadSettings();
    expect(loaded).toEqual(next);
    expect(loaded.uiFontSize).toBe(15);
    expect(loaded.uiCompactTopbar).toBe(true);
    expect(loaded.canvasGridSize).toBe(48);
    expect(loaded.previewLogLimit).toBe(250);
    expect(loaded.extMaxComponents).toBe(96);
  });

  it('повреждённые данные в localStorage не ломают загрузку', () => {
    localStorage.setItem('tauri-studio.settings.v1', '{not json');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('applySettingsToDocument выставляет CSS-переменные и data-атрибуты', () => {
    const props: Record<string, string> = {};
    const dataset: Record<string, string> = {};
    const root = {
      style: { setProperty: (name: string, value: string) => { props[name] = value; } },
      dataset,
    } as unknown as HTMLElement;

    applySettingsToDocument(
      sanitizeSettings({ ...DEFAULT_SETTINGS, uiFontSize: 15, uiRadius: 14, uiAnimations: false, uiCompactTopbar: true, uiFocusRing: false }),
      root,
    );
    expect(props['--ui-font-size']).toBe('15px');
    expect(props['--r-md']).toBe('14px');
    expect(props['--r-xs']).toBe('10px');
    expect(props['--r-xl']).toBe('21px');
    expect(props['--anim']).toBe('0ms linear');
    expect(props['--topbar-h']).toBe('42px');
    expect(props['--focus-ring']).toBe('none');
    expect(dataset.animations).toBe('off');
    expect(dataset.focusRing).toBe('off');
    expect(dataset.compactTopbar).toBe('true');

    applySettingsToDocument({ ...DEFAULT_SETTINGS, uiAnimations: true, uiCompactTopbar: false, uiFocusRing: true }, root);
    expect(props['--anim']).toContain('140ms');
    expect(props['--topbar-h']).toBe('52px');
    expect(props['--focus-ring']).toContain('var(--accent-soft-2)');
    expect(dataset.animations).toBe('on');
    expect(dataset.focusRing).toBe('on');
    expect(dataset.compactTopbar).toBe('false');
    expect(props['--ui-font-size']).toBe(`${DEFAULT_SETTINGS.uiFontSize}px`);
  });
});
