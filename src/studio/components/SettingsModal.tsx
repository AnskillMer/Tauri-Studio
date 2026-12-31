import React, { useMemo, useState } from 'react';
import { RotateCcw, Search, Settings2, SlidersHorizontal, X } from 'lucide-react';
import {
  SETTINGS,
  SETTING_COUNT,
  SETTING_GROUPS,
  DEFAULT_SETTINGS,
  type SettingDef,
  type SettingGroupId,
  type SettingKey,
} from '../settings';
import { useStudio } from '../store';
import { DynamicIcon, Modal } from './ui';

type Filter = SettingGroupId | 'all';

function SettingControl({ def, value, onChange }: { def: SettingDef; value: boolean | number | string; onChange: (value: boolean | number | string) => void }) {
  const id = `setting-${def.key}`;
  if (def.type === 'toggle') {
    const checked = Boolean(value);
    return (
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={def.label}
        className={`toggle ${checked ? 'is-on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="toggle-thumb" />
      </button>
    );
  }
  if (def.type === 'number') {
    return (
      <div className="setting-number">
        <input
          id={id}
          type="range"
          min={def.min}
          max={def.max}
          step={def.step}
          value={Number(value)}
          aria-label={`${def.label}: ползунок`}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <span className="setting-number-field">
          <input
            type="number"
            min={def.min}
            max={def.max}
            step={def.step}
            value={Number(value)}
            aria-label={def.label}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (Number.isFinite(next)) onChange(next);
            }}
          />
          {def.unit ? <em>{def.unit}</em> : null}
        </span>
      </div>
    );
  }
  if (def.type === 'select') {
    return (
      <select id={id} className="select-input setting-select" value={String(value)} aria-label={def.label} onChange={(event) => onChange(event.target.value)}>
        {def.options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    );
  }
  return (
    <input
      id={id}
      className="text-input mono setting-text"
      value={String(value)}
      maxLength={def.maxLength}
      placeholder={def.placeholder}
      spellCheck={false}
      aria-label={def.label}
      onChange={(event) => {
        const raw = def.strip ? event.target.value.replace(def.strip, '') : event.target.value;
        onChange(raw.slice(0, def.maxLength));
      }}
    />
  );
}

export default function SettingsModal() {
  const settings = useStudio((state) => state.appSettings);
  const setAppSetting = useStudio((state) => state.setAppSetting);
  const resetAppSettings = useStudio((state) => state.resetAppSettings);
  const setUI = useStudio((state) => state.setUI);
  const log = useStudio((state) => state.log);

  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [confirmReset, setConfirmReset] = useState<'all' | SettingGroupId | null>(null);

  const close = () => setUI({ settingsOpen: false });

  const normalizedQuery = query.trim().toLowerCase();
  const visible = useMemo(() => {
    return SETTINGS.filter((def) => {
      if (filter !== 'all' && def.group !== filter) return false;
      if (!normalizedQuery) return true;
      const group = SETTING_GROUPS.find((item) => item.id === def.group);
      return `${def.label} ${def.hint} ${def.key} ${group?.label ?? ''}`.toLowerCase().includes(normalizedQuery);
    });
  }, [filter, normalizedQuery]);

  const grouped = useMemo(() => {
    return SETTING_GROUPS
      .map((group) => ({ group, defs: visible.filter((def) => def.group === group.id) }))
      .filter((section) => section.defs.length > 0);
  }, [visible]);

  const changedCount = useMemo(
    () => SETTINGS.filter((def) => settings[def.key as SettingKey] !== DEFAULT_SETTINGS[def.key as SettingKey]).length,
    [settings],
  );

  function isDefault(def: SettingDef): boolean {
    return settings[def.key as SettingKey] === DEFAULT_SETTINGS[def.key as SettingKey];
  }

  function doReset(scope: 'all' | SettingGroupId) {
    resetAppSettings(scope === 'all' ? undefined : scope);
    setConfirmReset(null);
    const label = scope === 'all' ? 'все настройки' : `раздел «${SETTING_GROUPS.find((group) => group.id === scope)?.label ?? scope}»`;
    log('info', `Сброшены к значениям по умолчанию: ${label}.`);
  }

  return (
    <Modal
      title="Настройки"
      subtitle={`${SETTING_COUNT} параметров в ${SETTING_GROUPS.length} разделах · изменения применяются сразу и сохраняются между запусками`}
      icon={<Settings2 size={17} />}
      size="xl"
      className="settings-modal"
      onClose={close}
      footer={(
        <>
          <span className="modal-foot-note">
            <SlidersHorizontal size={13} /> Изменено параметров: {changedCount} из {SETTING_COUNT}. Настройки хранятся локально в этом приложении и не попадают в файл проекта.
          </span>
          <div className="modal-foot-actions">
            {confirmReset ? (
              <>
                <span className="settings-confirm-text">
                  {confirmReset === 'all' ? 'Сбросить все 70 параметров?' : `Сбросить раздел «${SETTING_GROUPS.find((group) => group.id === confirmReset)?.label}»?`}
                </span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmReset(null)}>Отмена</button>
                <button type="button" className="btn btn-ghost danger btn-sm" onClick={() => doReset(confirmReset)}>Сбросить</button>
              </>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmReset('all')} disabled={changedCount === 0} title="Вернуть значения по умолчанию для всех параметров">
                <RotateCcw size={14} /> Сбросить всё
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={close}>Готово</button>
          </div>
        </>
      )}
    >
      <div className="settings-layout">
        <aside className="settings-sidebar" aria-label="Разделы настроек">
          <div className="settings-search">
            <Search size={14} />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Поиск по параметрам…"
              aria-label="Поиск по настройкам"
              spellCheck={false}
            />
            {query ? <button type="button" className="settings-search-clear" onClick={() => setQuery('')} aria-label="Очистить поиск"><X size={12} /></button> : null}
          </div>
          <div className="settings-groups" role="tablist" aria-label="Разделы настроек" aria-orientation="vertical">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`settings-group-btn ${filter === 'all' ? 'is-active' : ''}`}
              onClick={() => setFilter('all')}
            >
              <span className="settings-group-icon"><SlidersHorizontal size={15} /></span>
              <span className="settings-group-text"><strong>Все параметры</strong><small>{SETTING_COUNT} параметров</small></span>
            </button>
            {SETTING_GROUPS.map((group) => {
              const defs = SETTINGS.filter((def) => def.group === group.id);
              const changed = defs.filter((def) => !isDefault(def)).length;
              return (
                <button
                  key={group.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === group.id}
                  className={`settings-group-btn ${filter === group.id ? 'is-active' : ''}`}
                  onClick={() => setFilter(group.id)}
                  title={group.hint}
                >
                  <span className="settings-group-icon"><DynamicIcon name={group.icon} size={15} /></span>
                  <span className="settings-group-text"><strong>{group.label}</strong><small>{defs.length} параметров{changed ? ` · изменено ${changed}` : ''}</small></span>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="settings-content" aria-label="Параметры настроек">
          {grouped.length === 0 ? (
            <div className="settings-empty">
              <Search size={22} />
              <strong>Ничего не найдено</strong>
              <span>Попробуйте другой запрос или выберите раздел слева. Например: «сетка», «шрифт», «подпись».</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setQuery(''); setFilter('all'); }}>Сбросить фильтр</button>
            </div>
          ) : null}
          {grouped.map(({ group, defs }) => {
            const groupChanged = SETTINGS.filter((def) => def.group === group.id && !isDefault(def)).length;
            return (
              <section key={group.id} className="settings-section" id={`settings-group-${group.id}`}>
                <header className="settings-section-head">
                  <div className="settings-section-title">
                    <span className="settings-section-icon"><DynamicIcon name={group.icon} size={16} /></span>
                    <div>
                      <h3>{group.label}</h3>
                      <p>{group.hint}</p>
                    </div>
                  </div>
                  <div className="settings-section-actions">
                    <span className="settings-section-count">{defs.length} из {SETTINGS.filter((def) => def.group === group.id).length}</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => setConfirmReset(group.id)}
                      disabled={groupChanged === 0}
                      title={`Сбросить раздел «${group.label}» к значениям по умолчанию`}
                    >
                      <RotateCcw size={12} /> Сбросить раздел
                    </button>
                  </div>
                </header>
                <div className="settings-list">
                  {defs.map((def) => {
                    const key = def.key as SettingKey;
                    return (
                      <div key={def.key} className={`setting-row ${isDefault(def) ? '' : 'is-changed'}`} data-setting-key={def.key}>
                        <div className="setting-info">
                          <label htmlFor={`setting-${def.key}`} className="setting-label">
                            {def.label}
                            {!isDefault(def) ? <span className="setting-changed-dot" title="Отличается от значения по умолчанию" /> : null}
                          </label>
                          <p className="setting-hint">{def.hint}</p>
                        </div>
                        <div className="setting-control">
                          <SettingControl
                            def={def}
                            value={settings[key]}
                            onChange={(value) => setAppSetting(key, value as never)}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </section>
      </div>
    </Modal>
  );
}
