import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildSigningPayload,
  clearProfileSecrets,
  createPermanentSigningProfile,
  createSigningProfile,
  hasPermanentKey,
  hasStoredSecrets,
  isPlatformPostponed,
  isPermanentProfile,
  loadSigningProfiles,
  platformPostponedMessage,
  profileIssues,
  saveSigningProfiles,
  setProfileSecrets,
} from '../signing';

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

describe('профили подписи', () => {
  beforeEach(() => {
    (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  });

  it('требует обязательные поля для каждой платформы', () => {
    const windows = createSigningProfile('windows');
    expect(profileIssues(windows).join(' ')).toMatch(/thumbprint/i);
    expect(profileIssues({ ...windows, windowsThumbprint: 'ABC' }).join(' ')).toMatch(/40/);
    expect(profileIssues({ ...windows, windowsThumbprint: 'AA BB CC DD EE FF 00 11 22 33 44 55 66 77 88 99 AA BB CC DD' })).toEqual([]);

    const macos = createSigningProfile('macos');
    expect(profileIssues(macos).join(' ')).toMatch(/identity/i);
    expect(profileIssues({ ...macos, macosIdentity: 'Developer ID Application: Example', appleTeamId: 'short' }).join(' ')).toMatch(/Team ID/);
    const macosFilled = profileIssues({ ...macos, macosIdentity: 'Developer ID Application: Example', appleTeamId: 'AB12CD34EF' });
    expect(macosFilled).toHaveLength(1);
    expect(macosFilled.join(' ')).toMatch(/2032/);

    const android = createSigningProfile('android');
    expect(profileIssues(android)).toHaveLength(2);
    expect(profileIssues({ ...android, androidKeystore: '/keys/release.jks', androidKeyAlias: 'release' })).toEqual([]);
  });

  it('секреты живут только в памяти и не попадают в localStorage', () => {
    const profile = { ...createSigningProfile('android'), androidKeystore: '/keys/release.jks', androidKeyAlias: 'release' };
    saveSigningProfiles([profile]);
    setProfileSecrets(profile.id, { androidKeystorePassword: 'super-secret-password', androidKeyPassword: 'alias-password' });
    expect(hasStoredSecrets(profile.id)).toBe(true);

    const dumped = JSON.stringify(localStorage);
    expect(dumped).not.toContain('super-secret-password');
    expect(dumped).not.toContain('alias-password');

    const payload = buildSigningPayload(profile);
    expect(payload).toMatchObject({
      androidKeystore: '/keys/release.jks',
      androidKeyAlias: 'release',
      androidKeystorePassword: 'super-secret-password',
      androidKeyPassword: 'alias-password',
    });

    // Перезагрузка профилей из хранилища не восстанавливает пароли.
    const loaded = loadSigningProfiles();
    clearProfileSecrets(profile.id);
    expect(hasStoredSecrets(profile.id)).toBe(false);
    expect(loaded[0]).not.toHaveProperty('androidKeystorePassword');
    expect(JSON.stringify(loaded)).not.toContain('super-secret-password');
  });

  it('windows-профиль сериализует thumbprint без пробелов и в верхнем регистре', () => {
    const profile = { ...createSigningProfile('windows'), windowsThumbprint: 'aa bb cc dd ee ff 00 11 22 33 44 55 66 77 88 99 aa bb cc dd' };
    expect(buildSigningPayload(profile)).toEqual({ windowsThumbprint: 'AABBCCDDEEFF00112233445566778899AABBCCDD' });
  });

  it('appleId без пароля в сессии даёт payload без поля applePassword', () => {
    const profile = { ...createSigningProfile('ios'), macosIdentity: 'Apple Distribution: Example', appleId: 'dev@example.com', appleTeamId: 'AB12CD34EF' };
    const payload = buildSigningPayload(profile);
    expect(payload).toMatchObject({ macosIdentity: 'Apple Distribution: Example', appleId: 'dev@example.com', appleTeamId: 'AB12CD34EF' });
    expect(payload.applePassword).toBeUndefined();
  });
});

describe('постоянная подпись и отложенные платформы', () => {
  beforeEach(() => {
    (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  });

  it('macOS и iOS отложены до 2032 года, Android и Windows активны', () => {
    expect(isPlatformPostponed('macos')).toBe(true);
    expect(isPlatformPostponed('ios')).toBe(true);
    expect(isPlatformPostponed('android')).toBe(false);
    expect(isPlatformPostponed('windows')).toBe(false);
    expect(platformPostponedMessage('ios')).toMatch(/2032/);
    expect(platformPostponedMessage('ios')).toMatch(/Android, Windows и Linux/);
  });

  it('постоянный профиль Android требует созданный ключ и отпечаток', () => {
    const profile = createPermanentSigningProfile('release key!');
    expect(isPermanentProfile(profile)).toBe(true);
    expect(profile.permanent).toBe(true);
    expect(profile.androidKeyAlias).toBe('releasekey');
    expect(hasPermanentKey(profile)).toBe(false);

    const fresh = profileIssues(profile).join(' ');
    expect(fresh).toMatch(/не создан или не загружен/);
    expect(fresh).toMatch(/отпечатка SHA-256/);

    const ready = {
      ...profile,
      androidKeystore: '/home/user/.local/share/tauri-studio/signing/sign-perm-1.jks',
      androidFingerprint: 'AA:BB:CC',
    };
    expect(hasPermanentKey(ready)).toBe(true);
    expect(profileIssues(ready)).toEqual([]);
    expect(buildSigningPayload(ready)).toMatchObject({
      androidKeystore: ready.androidKeystore,
      androidKeyAlias: 'releasekey',
    });
  });

  it('признак постоянного ключа сохраняется только для Android', () => {
    const permanent = {
      ...createPermanentSigningProfile(),
      androidKeystore: '/data/signing/key.jks',
      androidFingerprint: 'AA:BB',
    };
    const windows = { ...createSigningProfile('windows'), windowsThumbprint: 'AA BB CC DD EE FF 00 11 22 33 44 55 66 77 88 99 AA BB CC DD', permanent: true } as unknown as typeof permanent;
    saveSigningProfiles([permanent, windows]);
    const loaded = loadSigningProfiles();
    expect(loaded.find((item) => item.platform === 'android')?.permanent).toBe(true);
    expect(loaded.find((item) => item.platform === 'android')?.androidFingerprint).toBe('AA:BB');
    expect(loaded.find((item) => item.platform === 'windows')?.permanent).toBeUndefined();
    expect(isPermanentProfile(loaded.find((item) => item.platform === 'windows')!)).toBe(false);
  });
});
