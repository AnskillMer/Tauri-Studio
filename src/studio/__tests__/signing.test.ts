import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildSigningPayload,
  clearProfileSecrets,
  createSigningProfile,
  hasStoredSecrets,
  loadSigningProfiles,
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
    expect(profileIssues({ ...macos, macosIdentity: 'Developer ID Application: Example', appleTeamId: 'AB12CD34EF' })).toEqual([]);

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
