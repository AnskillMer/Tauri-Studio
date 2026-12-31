import React, { useMemo, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  AlertTriangle,
  CheckCircle2,
  Eraser,
  Hammer,
  KeyRound,
  Lock,
  Plus,
  ShieldCheck,
  Smartphone,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  buildSigningPayload,
  clearProfileSecrets,
  createPermanentSigningProfile,
  createSigningProfile,
  getProfileSecrets,
  hasPermanentKey,
  hasStoredSecrets,
  isPermanentProfile,
  isPlatformPostponed,
  loadActiveSigning,
  loadSigningProfiles,
  PLATFORM_POSTPONED_YEAR,
  PLATFORM_SIGNING_LABELS,
  platformPostponedMessage,
  profileIssues,
  saveActiveSigning,
  saveSigningProfiles,
  setProfileSecrets,
  type PermanentAndroidKey,
  type SigningPlatform,
  type SigningProfile,
  type SigningSecrets,
} from '../signing';
import { useStudio } from '../store';
import { Badge, Modal, Segmented } from './ui';
import { confirmDialog } from '../confirm';

interface CheckResult {
  ok: boolean;
  detail: string;
}

const PLATFORMS: SigningPlatform[] = ['windows', 'macos', 'ios', 'android'];

function ProfileEditor({
  draft,
  secrets,
  lockPermanent,
  onChange,
  onSecrets,
}: {
  draft: SigningProfile;
  secrets: SigningSecrets;
  lockPermanent: boolean;
  onChange: (patch: Partial<SigningProfile>) => void;
  onSecrets: (patch: Partial<SigningSecrets>) => void;
}) {
  const permanent = isPermanentProfile(draft);
  const postponed = isPlatformPostponed(draft.platform);
  return (
    <div className="signing-form">
      <label className="field">
        <span>Название профиля</span>
        <input className="text-input" value={draft.name} onChange={(event) => onChange({ name: event.target.value })} placeholder="Например: Windows — релизный сертификат" />
      </label>
      <label className="field">
        <span>Платформа профиля</span>
        <span className="select-static"><Badge tone="accent">{PLATFORM_SIGNING_LABELS[draft.platform]}</Badge> <em>создайте отдельный профиль для другой платформы</em></span>
      </label>

      {draft.platform === 'windows' ? (
        <>
          <label className="field">
            <span>Thumbprint сертификата Code Signing <em>SHA-1, 40 hex-символов</em></span>
            <input
              className="text-input mono"
              value={draft.windowsThumbprint ?? ''}
              onChange={(event) => onChange({ windowsThumbprint: event.target.value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 40) })}
              placeholder="A1B2C3D4E5F6…"
              spellCheck={false}
            />
          </label>
          <p className="side-hint">Thumbprint попадает в конфигурацию бандлера (<code>bundle.windows.certificateThumbprint</code>) при сборке. Сам сертификат и закрытый ключ должны быть заранее установлены в хранилище сертификатов Windows (CurrentUser\My или LocalMachine\My). Tauri Studio не создаёт сертификаты и не импортирует .pfx.</p>
        </>
      ) : null}

      {draft.platform === 'macos' || draft.platform === 'ios' ? (
        <>
          <div className="signing-postponed-note" role="note">
            <AlertTriangle size={15} />
            <span><strong>Отложено до {PLATFORM_POSTPONED_YEAR} года.</strong> {platformPostponedMessage(draft.platform)} Полей профиля недостаточно для сборки — платформа отклоняется и в интерфейсе, и в Rust-командах.</span>
          </div>
          <label className="field">
            <span>Signing identity <em>имя сертификата в связке ключей</em></span>
            <input
              className="text-input mono"
              value={draft.macosIdentity ?? ''}
              onChange={(event) => onChange({ macosIdentity: event.target.value })}
              placeholder={draft.platform === 'macos' ? 'Developer ID Application: Company (TEAMID)' : 'Apple Distribution: Company (TEAMID)'}
              disabled={postponed}
              spellCheck={false}
            />
          </label>
          <div className="field-grid-2">
            <label className="field">
              <span>Apple Team ID <em>10 символов</em></span>
              <input className="text-input mono" value={draft.appleTeamId ?? ''} onChange={(event) => onChange({ appleTeamId: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) })} placeholder="ABCDE12345" disabled={postponed} spellCheck={false} />
            </label>
            <label className="field">
              <span>Apple ID <em>для notarization / авто-подписи</em></span>
              <input className="text-input" value={draft.appleId ?? ''} onChange={(event) => onChange({ appleId: event.target.value })} placeholder="developer@example.com" disabled={postponed} spellCheck={false} autoComplete="off" />
            </label>
          </div>
          <label className="field">
            <span>App-specific password <em>только в памяти</em></span>
            <input type="password" className="text-input" value={secrets.applePassword ?? ''} onChange={(event) => onSecrets({ applePassword: event.target.value })} placeholder="xxxx-xxxx-xxxx-xxxx" disabled={postponed} autoComplete="new-password" />
          </label>
          <p className="side-hint">Сертификат и provisioning profile должны быть установлены в связке ключей и Xcode. Для notarization macOS нужны Apple ID и app-specific password; они передаются сборочной команде как переменные окружения <code>APPLE_ID</code> / <code>APPLE_PASSWORD</code> и стираются из памяти при перезагрузке приложения.</p>
        </>
      ) : null}

      {draft.platform === 'android' && permanent ? (
        <p className="side-hint">
          Это профиль постоянной подписи: keystore, alias и пароль создаются и загружаются кнопками ниже. Путь keystore и пароль всегда берутся из сохранённого ключа, а alias
          {lockPermanent ? ' заблокирован настройкой «Защищать поля постоянного ключа».' : ' можно изменить до создания ключа.'}
        </p>
      ) : null}

      {draft.platform === 'android' && !permanent ? (
        <>
          <label className="field">
            <span>Путь к вашему keystore <em>.jks / .keystore</em></span>
            <input className="text-input mono" value={draft.androidKeystore ?? ''} onChange={(event) => onChange({ androidKeystore: event.target.value })} placeholder="/home/user/keys/release.jks" spellCheck={false} />
          </label>
          <div className="field-grid-2">
            <label className="field">
              <span>Alias ключа</span>
              <input className="text-input mono" value={draft.androidKeyAlias ?? ''} onChange={(event) => onChange({ androidKeyAlias: event.target.value })} placeholder="upload" spellCheck={false} />
            </label>
            <label className="field">
              <span>Пароль хранилища <em>только в памяти</em></span>
              <input type="password" className="text-input" value={secrets.androidKeystorePassword ?? ''} onChange={(event) => onSecrets({ androidKeystorePassword: event.target.value })} autoComplete="new-password" />
            </label>
          </div>
          <label className="field">
            <span>Пароль ключа <em>если отличается от пароля хранилища</em></span>
            <input type="password" className="text-input" value={secrets.androidKeyPassword ?? ''} onChange={(event) => onSecrets({ androidKeyPassword: event.target.value })} autoComplete="new-password" />
          </label>
          <p className="side-hint">Keystore не копируется в проект Tauri Studio и не хранится в нём — профиль содержит только путь. Пароли передаются сборочной команде через переменные окружения <code>TAURI_ANDROID_KEYSTORE_PASSWORD</code> и <code>TAURI_ANDROID_KEY_PASSWORD</code>. Для release-сборки APK/AAB без своего ключа Tauri использует отладочную подпись — такой файл не подходит для публикации в Google Play.</p>
        </>
      ) : null}
    </div>
  );
}

export default function SigningManager() {
  const setUI = useStudio((state) => state.setUI);
  const log = useStudio((state) => state.log);
  const appSettings = useStudio((state) => state.appSettings);
  const [profiles, setProfiles] = useState<SigningProfile[]>(() => loadSigningProfiles());
  const [active, setActive] = useState<Partial<Record<SigningPlatform, string>>>(() => loadActiveSigning());
  const [selectedId, setSelectedId] = useState<string | null>(() => loadSigningProfiles()[0]?.id ?? null);
  const [draft, setDraft] = useState<SigningProfile | null>(() => loadSigningProfiles()[0] ?? null);
  const [secrets, setSecrets] = useState<SigningSecrets>(() => {
    const first = loadSigningProfiles()[0];
    return first ? getProfileSecrets(first.id) : {};
  });
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<CheckResult | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);

  const issues = useMemo(() => (draft ? profileIssues(draft) : []), [draft]);
  const secretsInMemory = draft ? hasStoredSecrets(draft.id) : false;

  function persistProfiles(next: SigningProfile[]) {
    setProfiles(next);
    saveSigningProfiles(next);
  }

  function select(id: string) {
    const found = profiles.find((profile) => profile.id === id) ?? null;
    setSelectedId(id);
    setDraft(found ? { ...found } : null);
    setSecrets(found ? getProfileSecrets(found.id) : {});
    setCheck(null);
    setNotice(null);
    setCreating(false);
  }

  function create(platform: SigningPlatform) {
    if (isPlatformPostponed(platform)) {
      const message = platformPostponedMessage(platform);
      setNotice(message);
      log('warn', message);
      return;
    }
    const profile = createSigningProfile(platform);
    const next = [...profiles, profile];
    persistProfiles(next);
    setSelectedId(profile.id);
    setDraft(profile);
    setSecrets({});
    setCheck(null);
    setNotice('Профиль создан. Заполните данные вашего сертификата или keystore — пароли сохраняются только в памяти до закрытия приложения. Для Android доступна постоянная подпись одним ключом.');
    setCreating(false);
    log('info', `Создан профиль подписи для ${PLATFORM_SIGNING_LABELS[platform]}.`);
    if (appSettings.signAutoSelectNewProfile) {
      const nextActive = { ...active, [platform]: profile.id };
      setActive(nextActive);
      saveActiveSigning(nextActive);
      log('info', `Профиль «${profile.name}» автоматически выбран активным для ${PLATFORM_SIGNING_LABELS[platform]}.`);
    }
  }

  function applyPermanentKey(profileId: string, key: PermanentAndroidKey) {
    const base = profiles.find((profile) => profile.id === profileId);
    if (!base) return;
    const updated: SigningProfile = {
      ...base,
      permanent: true,
      androidKeystore: key.keystore,
      androidKeyAlias: key.alias,
      androidFingerprint: key.fingerprint,
      updatedAt: new Date().toISOString(),
    };
    const next = profiles.map((profile) => (profile.id === profileId ? updated : profile));
    persistProfiles(next);
    setDraft(updated);
    setProfileSecrets(profileId, { androidKeystorePassword: key.password, androidKeyPassword: key.password });
    setSecrets(getProfileSecrets(profileId));
    if (!active.android && appSettings.signAutoSelectNewProfile) {
      const nextActive = { ...active, android: profileId };
      setActive(nextActive);
      saveActiveSigning(nextActive);
    }
  }

  function makePermanent() {
    if (!draft || draft.platform !== 'android') return;
    clearProfileSecrets(draft.id);
    setSecrets({});
    updateDraft({
      permanent: true,
      androidKeystore: '',
      androidFingerprint: '',
      androidKeyAlias: appSettings.signDefaultAlias || 'tauri-studio-release',
    });
    setNotice('Профиль переведён на постоянную подпись. Нажмите «Создать постоянный ключ»: Tauri Studio один раз выпустит keystore через keytool и будет использовать его во всех релизах Android.');
  }

  async function createPermanentKey() {
    if (!draft || !isPermanentProfile(draft) || keyBusy) return;
    if (!isTauri()) {
      const message = 'Создание постоянного ключа доступно только в desktop-оболочке Tauri Studio: там keystore выпускается через keytool и хранится в папке данных приложения. В браузере ключ не создаётся.';
      setNotice(message);
      log('warn', message);
      return;
    }
    setKeyBusy(true);
    setCheck(null);
    setNotice('Создаю постоянный ключ Android (RSA 4096, PKCS12) через keytool… Это может занять несколько секунд.');
    const alias = (draft.androidKeyAlias || appSettings.signDefaultAlias || 'tauri-studio-release').trim();
    const validityDays = Math.round(Math.min(100, Math.max(1, appSettings.signKeyValidityYears)) * 365);
    try {
      const key = await invoke<PermanentAndroidKey>('ensure_permanent_android_key', {
        profileId: draft.id,
        alias,
        dname: 'CN=Tauri Studio, O=Tauri Studio, C=RU',
        validityDays,
      });
      applyPermanentKey(draft.id, key);
      const message = key.created
        ? `Постоянный ключ создан: ${key.keystore} (alias «${key.alias}», SHA-256 ${key.fingerprint || 'не определён'}). Пароль сохранён рядом в secrets.json с правами 0600. Сделайте резервную копию keystore и secrets.json: без них обновления с той же подписью невозможны.`
        : 'Постоянный ключ уже был создан ранее — загружен существующий. Он будет автоматически использоваться во всех релизах Android.';
      setNotice(message);
      log('success', key.created ? `Создан постоянный ключ Android «${key.alias}» (SHA-256 ${key.fingerprint || '—'}).` : 'Постоянный ключ Android уже существует и загружен из папки данных Tauri Studio.');
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      setNotice(`Не удалось создать постоянный ключ: ${detail}`);
      log('error', `Постоянный ключ Android не создан: ${detail}`);
    } finally {
      setKeyBusy(false);
    }
  }

  async function loadPermanentKey() {
    if (!draft || !isPermanentProfile(draft) || keyBusy) return;
    if (!isTauri()) {
      const message = 'Загрузка постоянного ключа доступна только в desktop-оболочке Tauri Studio — в браузере нет доступа к папке данных приложения.';
      setNotice(message);
      log('warn', message);
      return;
    }
    setKeyBusy(true);
    setCheck(null);
    try {
      const key = await invoke<PermanentAndroidKey | null>('load_permanent_android_key', { profileId: draft.id });
      if (!key) {
        setNotice('Сохранённый постоянный ключ для этого профиля не найден. Нажмите «Создать постоянный ключ», чтобы выпустить его один раз.');
        setKeyBusy(false);
        return;
      }
      applyPermanentKey(draft.id, key);
      setNotice(`Постоянный ключ загружен из папки данных: ${key.keystore} (alias «${key.alias}», SHA-256 ${key.fingerprint || 'не определён'}).`);
      log('info', `Постоянный ключ Android загружен (alias «${key.alias}»).`);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      setNotice(`Не удалось загрузить постоянный ключ: ${detail}`);
      log('error', `Постоянный ключ Android не загружен: ${detail}`);
    } finally {
      setKeyBusy(false);
    }
  }

  function updateDraft(patch: Partial<SigningProfile>) {
    if (!draft) return;
    const updated: SigningProfile = { ...draft, ...patch, updatedAt: new Date().toISOString() };
    setDraft(updated);
    persistProfiles(profiles.map((profile) => (profile.id === updated.id ? updated : profile)));
    setNotice(null);
    setCheck(null);
  }

  function updateSecrets(patch: Partial<SigningSecrets>) {
    if (!draft) return;
    const next: SigningSecrets = { ...secrets, ...patch };
    setSecrets(next);
    setProfileSecrets(draft.id, next);
    setNotice(null);
    setCheck(null);
  }

  function forgetSecrets() {
    if (!draft) return;
    clearProfileSecrets(draft.id);
    setSecrets({});
    setCheck(null);
    setNotice('Пароли удалены из памяти. Метаданные профиля (пути, identity, thumbprint) остались сохранены.');
    log('info', 'Секреты профиля подписи удалены из памяти.');
  }

  async function removeProfile() {
    if (!draft) return;
    const label = draft.name;
    const permanent = isPermanentProfile(draft);
    if (appSettings.signConfirmDelete) {
      const question = permanent
        ? `Удалить профиль постоянной подписи «${label}»? Файлы keystore и secrets.json останутся в папке данных Tauri Studio, но новый профиль создаст ДРУГОЙ ключ — обновления уже опубликованного приложения не примут новую подпись.`
        : `Удалить профиль подписи «${label}»? Метаданные профиля и пароли из памяти будут удалены.`;
      if (!(await confirmDialog(question, { title: 'Удаление профиля подписи', okLabel: 'Удалить', cancelLabel: 'Отмена' }))) return;
    }
    const next = profiles.filter((profile) => profile.id !== draft.id);
    persistProfiles(next);
    clearProfileSecrets(draft.id);
    const nextActive = { ...active };
    for (const platform of PLATFORMS) if (nextActive[platform] === draft.id) delete nextActive[platform];
    setActive(nextActive);
    saveActiveSigning(nextActive);
    const first = next[0] ?? null;
    setSelectedId(first?.id ?? null);
    setDraft(first ? { ...first } : null);
    setSecrets(first ? getProfileSecrets(first.id) : {});
    setCheck(null);
    setNotice(`Профиль «${label}» удалён.`);
    log('info', `Профиль подписи «${label}» удалён.`);
  }

  function toggleActive() {
    if (!draft) return;
    if (isPlatformPostponed(draft.platform)) {
      setNotice(platformPostponedMessage(draft.platform));
      return;
    }
    const next = { ...active };
    if (next[draft.platform] === draft.id) {
      delete next[draft.platform];
      setNotice(`Профиль больше не используется для сборок ${PLATFORM_SIGNING_LABELS[draft.platform]}. Сборка пойдёт без пользовательской подписи.`);
    } else {
      next[draft.platform] = draft.id;
      setNotice(`Профиль «${draft.name}» будет автоматически применяться при сборке для ${PLATFORM_SIGNING_LABELS[draft.platform]}.`);
    }
    setActive(next);
    saveActiveSigning(next);
  }

  async function runCheck() {
    if (!draft) return;
    if (isPlatformPostponed(draft.platform)) {
      setCheck({ ok: false, detail: platformPostponedMessage(draft.platform) });
      return;
    }
    if (issues.length) {
      setCheck({ ok: false, detail: `Профиль заполнен не полностью: ${issues.join(' ')}` });
      return;
    }
    setChecking(true);
    setNotice(null);
    try {
      if (isTauri()) {
        const payload = buildSigningPayload(draft);
        const result = await invoke<CheckResult>('verify_signing_setup', {
          target: draft.platform,
          signing: {
            windowsThumbprint: payload.windowsThumbprint,
            macosIdentity: payload.macosIdentity,
            androidKeystore: payload.androidKeystore,
            androidKeystorePassword: payload.androidKeystorePassword,
            androidKeyAlias: payload.androidKeyAlias,
          },
        });
        setCheck(result);
        log(result.ok ? 'success' : 'warn', `Проверка подписи (${PLATFORM_SIGNING_LABELS[draft.platform]}): ${result.detail}`);
      } else {
        const result: CheckResult = {
          ok: true,
          detail: `Формальные поля профиля заполнены корректно (${PLATFORM_SIGNING_LABELS[draft.platform]}). Глубокая проверка сертификата в хранилище ОС или keystore через keytool выполняется в desktop-оболочке Tauri Studio.`,
        };
        setCheck(result);
        log('info', result.detail);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      setCheck({ ok: false, detail: `Не удалось выполнить проверку: ${detail}` });
      log('error', `Проверка подписи не выполнена: ${detail}`);
    } finally {
      setChecking(false);
    }
  }

  const close = () => setUI({ signingOpen: false });
  const openBuild = () => setUI({ signingOpen: false, buildOpen: true });

  return (
    <Modal
      title="Менеджер подписей"
      subtitle="Профили для ваших собственных сертификатов и ключей · для Android можно один раз создать постоянный ключ, чтобы все обновления имели ту же подпись"
      icon={<KeyRound size={17} />}
      size="xl"
      className="signing-modal"
      onClose={close}
      footer={(
        <>
          <span className="modal-foot-note"><Lock size={13} /> Пароли обычных профилей и app-specific password живут только в памяти сессии. Пароль постоянного ключа Android хранится локально в папке данных Tauri Studio (secrets.json, права 0600) и в проект не попадает.</span>
          <div className="modal-foot-actions">
            <button type="button" className="btn btn-ghost" onClick={openBuild}><Hammer size={14} /> Перейти к сборке</button>
            <button type="button" className="btn btn-primary" onClick={close}>Готово</button>
          </div>
        </>
      )}
    >
      <div className="signing-layout">
        <aside className="signing-sidebar">
          <div className="signing-sidebar-head">
            <strong>Профили подписи</strong>
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => setCreating((value) => !value)}><Plus size={13} /> Новый</button>
          </div>
          {creating ? (
            <div className="signing-create">
              <span className="side-hint">Выберите платформу профиля:</span>
              <div className="signing-create-grid">
                {PLATFORMS.map((platform) => {
                  const postponed = isPlatformPostponed(platform);
                  return (
                    <button
                      key={platform}
                      type="button"
                      className={`btn btn-ghost btn-sm ${postponed ? 'is-postponed' : ''}`}
                      onClick={() => create(platform)}
                      disabled={postponed}
                      title={postponed ? platformPostponedMessage(platform) : `Создать профиль для ${PLATFORM_SIGNING_LABELS[platform]}`}
                    >
                      {platform === 'android' || platform === 'ios' ? <Smartphone size={13} /> : <ShieldCheck size={13} />} {PLATFORM_SIGNING_LABELS[platform]}
                      {postponed ? <small>до {PLATFORM_POSTPONED_YEAR}</small> : null}
                    </button>
                  );
                })}
              </div>
              {appSettings.signAutoSelectNewProfile ? <span className="side-hint">Новый профиль сразу станет активным для своей платформы (настройка «Автовыбор нового профиля»).</span> : null}
            </div>
          ) : null}
          {profiles.length === 0 && !creating ? (
            <div className="empty-state">
              <KeyRound size={20} />
              <strong>Профилей пока нет</strong>
              <span>Создайте профиль для Windows или Android, чтобы подписывать сборки вашими сертификатами. macOS и iOS отложены до {PLATFORM_POSTPONED_YEAR} года.</span>
            </div>
          ) : null}
          <ul className="signing-profile-list">
            {profiles.map((profile) => {
              const isActive = active[profile.platform] === profile.id;
              const ready = profileIssues(profile).length === 0;
              return (
                <li key={profile.id}>
                  <button
                    type="button"
                    className={`signing-profile-item ${selectedId === profile.id ? 'is-active' : ''}`}
                    onClick={() => select(profile.id)}
                  >
                    <span className="signing-profile-icon">{profile.platform === 'android' || profile.platform === 'ios' ? <Smartphone size={15} /> : <ShieldCheck size={15} />}</span>
                    <span className="signing-profile-text">
                      <strong>{profile.name || 'Без названия'}</strong>
                      <small>
                        {PLATFORM_SIGNING_LABELS[profile.platform]} · {isPlatformPostponed(profile.platform) ? `отложена до ${PLATFORM_POSTPONED_YEAR}` : ready ? 'заполнен' : 'не заполнен'}
                      </small>
                    </span>
                    {isActive ? <Badge tone="success">активен</Badge> : null}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="signing-rules">
            <h5>Как это работает</h5>
            <ul>
              <li>Сертификаты, keystore и provisioning profile вы создаёте и устанавливаете сами средствами ОС и платформы.</li>
              <li>В профиле хранятся только thumbprint, имя identity, путь к keystore, alias и Apple Team ID — без паролей и закрытых ключей.</li>
              <li>Активный профиль платформы автоматически подставляется в менеджер сборки.</li>
              <li>Закрытый ключ Windows остаётся в хранилище ОС; обычный keystore Android читает Tauri CLI из указанного вами пути.</li>
              <li>Постоянный ключ Android создаётся один раз в папке данных Tauri Studio: Tauri CLI получает тот же keystore при каждой сборке, поэтому обновления сохраняют подпись. macOS и iOS отложены до {PLATFORM_POSTPONED_YEAR} года.</li>
            </ul>
          </div>
        </aside>

        <section className="signing-editor">
          {draft ? (
            <>
              <div className="signing-editor-head">
                <div>
                  <h3>{draft.name || 'Новый профиль'}</h3>
                  <small>Профиль для {PLATFORM_SIGNING_LABELS[draft.platform]} · изменён {new Date(draft.updatedAt).toLocaleString('ru-RU')}</small>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${active[draft.platform] === draft.id ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={toggleActive}
                  disabled={isPlatformPostponed(draft.platform)}
                  title={isPlatformPostponed(draft.platform) ? platformPostponedMessage(draft.platform) : 'Активный профиль автоматически используется менеджером сборки для этой платформы'}
                >
                  <CheckCircle2 size={14} /> {active[draft.platform] === draft.id ? 'Активен для сборок' : 'Сделать активным для сборок'}
                </button>
              </div>

              <ProfileEditor draft={draft} secrets={secrets} lockPermanent={appSettings.signLockPermanent} onChange={updateDraft} onSecrets={updateSecrets} />

              {draft.platform === 'android' && !isPermanentProfile(draft) ? (
                <div className="signing-permanent-cta">
                  <div>
                    <strong>Постоянная подпись для стабильных обновлений</strong>
                    <small>Один ключ Android, созданный в папке данных Tauri Studio, будет автоматически подписывать все будущие релизы. Это самый простой способ сохранить одинаковую подпись обновлений без ручного выбора keystore.</small>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={makePermanent}><KeyRound size={14} /> Сделать постоянным</button>
                </div>
              ) : null}

              {draft.platform === 'android' && isPermanentProfile(draft) ? (
                <div className={`signing-permanent ${hasPermanentKey(draft) ? 'is-ready' : ''}`}>
                  <div className="signing-permanent-head">
                    <div>
                      <strong><KeyRound size={15} /> Постоянный ключ Android</strong>
                      <small>Создаётся один раз и переиспользуется во всех сборках и релизах. Не пересоздавайте ключ без резервной копии: новая подпись не подойдёт для обновлений уже опубликованного приложения.</small>
                    </div>
                    <Badge tone={hasPermanentKey(draft) ? 'success' : 'warning'}>{hasPermanentKey(draft) ? 'ключ готов' : 'ключ не создан'}</Badge>
                  </div>
                  {!hasPermanentKey(draft) ? (
                    <div className="signing-permanent-alias">
                      <label className="field">
                        <span>Alias будущего ключа <em>латиница, цифры, точка, дефис, подчёркивание</em></span>
                        <input
                          className="text-input mono"
                          value={draft.androidKeyAlias ?? ''}
                          onChange={(event) => updateDraft({ androidKeyAlias: event.target.value.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 64) })}
                          placeholder={appSettings.signDefaultAlias || 'tauri-studio-release'}
                          disabled={keyBusy || appSettings.signLockPermanent}
                          spellCheck={false}
                        />
                      </label>
                      <small className="side-hint">
                        {appSettings.signLockPermanent
                          ? 'Alias зафиксирован настройкой «Защищать поля постоянного ключа». Чтобы задать другой alias, измените настройку «Alias постоянного ключа» и создайте новый профиль или отключите защиту.'
                          : `Alias можно изменить до создания ключа. Срок действия: ${appSettings.signKeyValidityYears} лет (настройка «Срок действия постоянного ключа»).`}
                      </small>
                    </div>
                  ) : (
                    <dl className="signing-permanent-info">
                      <div><dt>Keystore</dt><dd className="mono">{draft.androidKeystore}</dd></div>
                      <div><dt>Alias</dt><dd className="mono">{draft.androidKeyAlias}</dd></div>
                      <div><dt>Отпечаток SHA-256</dt><dd className="mono">{draft.androidFingerprint || '—'}</dd></div>
                    </dl>
                  )}
                  <div className="signing-permanent-actions">
                    {!hasPermanentKey(draft) ? (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => void createPermanentKey()} disabled={keyBusy}>
                          <KeyRound size={14} /> {keyBusy ? 'Работаю с ключом…' : 'Создать постоянный ключ'}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void loadPermanentKey()} disabled={keyBusy}>
                          Загрузить сохранённый ключ
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void loadPermanentKey()} disabled={keyBusy}>
                        <ShieldCheck size={14} /> {keyBusy ? 'Проверяю…' : 'Проверить и перезагрузить ключ из хранилища'}
                      </button>
                    )}
                  </div>
                  <p className="side-hint">
                    Keystore и пароль хранятся в папке данных Tauri Studio: файл <code>signing/{draft.id}.jks</code> и <code>signing/{draft.id}.secrets.json</code> с правами 0600. В проект, localStorage и git они не записываются. «Забыть пароли» стирает пароль только из памяти — при следующей сборке он снова загрузится из файла. Обязательно сделайте резервную копию обоих файлов.
                  </p>
                </div>
              ) : null}

              <div className="signing-checks">
                {profileIssues(draft).length === 0 ? (
                  <div className="signing-ready"><CheckCircle2 size={15} /> Все обязательные поля профиля заполнены.</div>
                ) : (
                  <ul className="signing-issue-list">
                    {issues.map((issue) => <li key={issue}><AlertTriangle size={14} /> {issue}</li>)}
                  </ul>
                )}
              </div>

              {check ? (
                <div className={`signing-result ${check.ok ? 'is-ok' : 'is-bad'}`} role="status">
                  {check.ok ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                  <span><strong>{check.ok ? 'Проверка пройдена' : 'Проверка не пройдена'}</strong>{check.detail}</span>
                </div>
              ) : null}
              {notice ? <div className="signing-notice" role="status">{notice}</div> : null}

              <div className="signing-actions">
                <button type="button" className="btn btn-primary" onClick={runCheck} disabled={checking}>
                  <ShieldCheck size={14} /> {checking ? 'Проверяю…' : 'Проверить сертификат / keystore'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={forgetSecrets} disabled={!secretsInMemory} title="Удалить пароли этого профиля из оперативной памяти">
                  <Eraser size={14} /> Забыть пароли
                </button>
                <button type="button" className="btn btn-ghost danger signing-delete" onClick={() => void removeProfile()}>
                  <Trash2 size={14} /> Удалить профиль
                </button>
              </div>

              <div className="signing-honesty">
                <h5>Честные ограничения</h5>
                <ul>
                  <li>Проверка Windows доступна только на Windows (через хранилище сертификатов), Android — при установленном <code>keytool</code> из JDK. macOS и iOS отложены до {PLATFORM_POSTPONED_YEAR} года: их профили создавать нельзя, а Rust-команды сборки и проверки отклоняют эти платформы.</li>
                  <li>Срок действия сертификата проверяйте в инструментах платформы: Tauri Studio показывает только базовую доступность.</li>
                  <li>Постоянный ключ Android создаётся через <code>keytool</code> (RSA 4096, PKCS12) и хранится в папке данных приложения. Пароль генерируется случайно, записывается в локальный <code>secrets.json</code> с правами 0600 (на Unix) и не шифруется средствами ОС. Без резервной копии keystore и secrets.json восстановить подпись невозможно.</li>
                  <li>Если активный профиль не выбран или не заполнен, сборка запускается без пользовательской подписи — Tauri CLI подпишет Android отладочным ключом, а desktop-пакеты останутся неподписанными.</li>
                  <li>Сгенерированный проект Tauri Studio никогда не содержит паролей и закрытых ключей: постоянный keystore остаётся в папке данных приложения.</li>
                </ul>
              </div>
            </>
          ) : (
            <div className="empty-state signing-empty">
              <KeyRound size={28} />
              <strong>Выберите профиль или создайте новый</strong>
              <span>Профиль описывает, каким сертификатом подписывать сборки выбранной платформы. Пароли вводятся отдельно и не сохраняются на диск.</span>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
}
