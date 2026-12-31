/**
 * Signing profiles. Only non-secret metadata (certificate thumbprints,
 * identity names, keystore paths and aliases) is persisted in localStorage.
 * Passwords and app-specific passwords live in memory for the current app
 * session only, are never written to the project file or localStorage and are
 * handed to the build command through environment variables.
 */

export type SigningPlatform = 'windows' | 'macos' | 'ios' | 'android';

export interface SigningProfile {
  id: string;
  name: string;
  platform: SigningPlatform;
  windowsThumbprint?: string;
  macosIdentity?: string;
  appleId?: string;
  appleTeamId?: string;
  androidKeystore?: string;
  androidKeyAlias?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SigningSecrets {
  applePassword?: string;
  androidKeystorePassword?: string;
  androidKeyPassword?: string;
}

export interface SigningPayload {
  windowsThumbprint?: string;
  macosIdentity?: string;
  appleId?: string;
  applePassword?: string;
  appleTeamId?: string;
  androidKeystore?: string;
  androidKeystorePassword?: string;
  androidKeyAlias?: string;
  androidKeyPassword?: string;
}

const PROFILES_KEY = 'tauri-studio.signing-profiles.v1';
const ACTIVE_KEY = 'tauri-studio.signing-active.v1';

/** In-memory only. Lost on reload by design. */
const secretStore = new Map<string, SigningSecrets>();

export const PLATFORM_SIGNING_LABELS: Record<SigningPlatform, string> = {
  windows: 'Windows',
  macos: 'macOS',
  ios: 'iOS',
  android: 'Android',
};

function isPlatform(value: unknown): value is SigningPlatform {
  return value === 'windows' || value === 'macos' || value === 'ios' || value === 'android';
}

function cleanString(value: unknown, max = 400): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function sanitizeProfile(raw: unknown): SigningProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const input = raw as Record<string, unknown>;
  if (typeof input.id !== 'string' || typeof input.name !== 'string' || !isPlatform(input.platform)) return null;
  const now = new Date().toISOString();
  return {
    id: input.id,
    name: input.name.trim().slice(0, 80) || 'Профиль подписи',
    platform: input.platform,
    windowsThumbprint: cleanString(input.windowsThumbprint, 64),
    macosIdentity: cleanString(input.macosIdentity, 200),
    appleId: cleanString(input.appleId, 200),
    appleTeamId: cleanString(input.appleTeamId, 32),
    androidKeystore: cleanString(input.androidKeystore, 500),
    androidKeyAlias: cleanString(input.androidKeyAlias, 120),
    createdAt: typeof input.createdAt === 'string' ? input.createdAt : now,
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : now,
  };
}

export function loadSigningProfiles(): SigningProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeProfile).filter((item): item is SigningProfile => Boolean(item));
  } catch {
    return [];
  }
}

export function saveSigningProfiles(profiles: SigningProfile[]): void {
  try {
    // Strip anything that is not part of the explicit non-secret schema.
    const safe = profiles.map((profile) => sanitizeProfile(profile)).filter((item): item is SigningProfile => Boolean(item));
    localStorage.setItem(PROFILES_KEY, JSON.stringify(safe));
  } catch {
    // Storage may be unavailable; profiles simply won't persist between sessions.
  }
}

export function loadActiveSigning(): Partial<Record<SigningPlatform, string>> {
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: Partial<Record<SigningPlatform, string>> = {};
    for (const platform of ['windows', 'macos', 'ios', 'android'] as SigningPlatform[]) {
      if (typeof parsed[platform] === 'string') result[platform] = parsed[platform] as string;
    }
    return result;
  } catch {
    return {};
  }
}

export function saveActiveSigning(active: Partial<Record<SigningPlatform, string>>): void {
  try {
    localStorage.setItem(ACTIVE_KEY, JSON.stringify(active));
  } catch {
    // ignore
  }
}

export function createSigningProfile(platform: SigningPlatform): SigningProfile {
  const now = new Date().toISOString();
  return {
    id: `sign-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: `${PLATFORM_SIGNING_LABELS[platform]} — профиль ${new Date().toLocaleDateString('ru-RU')}`,
    platform,
    createdAt: now,
    updatedAt: now,
  };
}

/** Problems that prevent a profile from producing a signing payload. */
export function profileIssues(profile: SigningProfile): string[] {
  const issues: string[] = [];
  if (!profile.name.trim()) issues.push('Укажите название профиля.');
  if (profile.platform === 'windows') {
    const thumbprint = (profile.windowsThumbprint ?? '').replace(/\s+/g, '').toUpperCase();
    if (!thumbprint) issues.push('Укажите thumbprint сертификата Code Signing (40 hex-символов).');
    else if (!/^[0-9A-F]{40}$/.test(thumbprint)) issues.push('Thumbprint должен состоять из 40 шестнадцатеричных символов.');
  }
  if (profile.platform === 'macos' || profile.platform === 'ios') {
    if (!profile.macosIdentity?.trim()) issues.push('Укажите identity сертификата (Developer ID Application или Apple Distribution).');
    if (profile.appleTeamId && !/^[A-Z0-9]{10}$/.test(profile.appleTeamId.trim())) issues.push('Apple Team ID состоит из 10 латинских букв и цифр.');
  }
  if (profile.platform === 'android') {
    if (!profile.androidKeystore?.trim()) issues.push('Укажите путь к вашему keystore (.jks / .keystore).');
    if (!profile.androidKeyAlias?.trim()) issues.push('Укажите alias ключа в keystore.');
  }
  return issues;
}

export function getProfileSecrets(id: string): SigningSecrets {
  return secretStore.get(id) ?? {};
}

export function setProfileSecrets(id: string, secrets: SigningSecrets): void {
  secretStore.set(id, { ...secrets });
}

export function clearProfileSecrets(id: string): void {
  secretStore.delete(id);
}

export function hasStoredSecrets(id: string): boolean {
  const secrets = secretStore.get(id);
  if (!secrets) return false;
  return Boolean(secrets.applePassword || secrets.androidKeystorePassword || secrets.androidKeyPassword);
}

/** Combines profile metadata with session secrets into the payload expected by Rust. */
export function buildSigningPayload(profile: SigningProfile): SigningPayload {
  const secrets = getProfileSecrets(profile.id);
  if (profile.platform === 'windows') {
    return { windowsThumbprint: (profile.windowsThumbprint ?? '').replace(/\s+/g, '').toUpperCase() };
  }
  if (profile.platform === 'macos' || profile.platform === 'ios') {
    return {
      macosIdentity: profile.macosIdentity?.trim(),
      appleId: profile.appleId?.trim() || undefined,
      appleTeamId: profile.appleTeamId?.trim() || undefined,
      applePassword: secrets.applePassword || undefined,
    };
  }
  return {
    androidKeystore: profile.androidKeystore?.trim(),
    androidKeystorePassword: secrets.androidKeystorePassword || undefined,
    androidKeyAlias: profile.androidKeyAlias?.trim(),
    androidKeyPassword: secrets.androidKeyPassword || secrets.androidKeystorePassword || undefined,
  };
}

/** Human-readable checklist for the signing manager (what is missing / configured). */
export function profileChecklist(profile: SigningProfile): { label: string; ok: boolean; hint: string }[] {
  if (profile.platform === 'windows') {
    const thumbprint = (profile.windowsThumbprint ?? '').replace(/\s+/g, '');
    return [
      { label: 'Thumbprint сертификата', ok: /^[0-9A-Fa-f]{40}$/.test(thumbprint), hint: '40 hex-символов SHA-1 отпечатка сертификата из хранилища Windows.' },
      { label: 'Сертификат и ключ в хранилище ОС', ok: false, hint: 'Проверяется кнопкой «Проверить» на Windows: наличие сертификата и закрытого ключа.' },
    ];
  }
  if (profile.platform === 'macos' || profile.platform === 'ios') {
    return [
      { label: 'Signing identity', ok: Boolean(profile.macosIdentity?.trim()), hint: 'Например: Developer ID Application: Company (TEAMID) или Apple Distribution: Company (TEAMID).' },
      { label: 'Apple Team ID', ok: Boolean(profile.appleTeamId?.trim()), hint: '10-символьный идентификатор команды Apple Developer.' },
      { label: 'Apple ID и app-specific password', ok: Boolean(profile.appleId?.trim() && secretStore.get(profile.id)?.applePassword), hint: 'Нужны для notarization (macOS) и автоматической подписи через Apple ID. Пароль хранится только в памяти.' },
    ];
  }
  return [
    { label: 'Путь к keystore', ok: Boolean(profile.androidKeystore?.trim()), hint: 'Укажите путь к вашему .jks / .keystore. Файл не копируется в проект.' },
    { label: 'Alias ключа', ok: Boolean(profile.androidKeyAlias?.trim()), hint: 'Имя ключа внутри keystore.' },
    { label: 'Пароли хранилища и ключа', ok: Boolean(secretStore.get(profile.id)?.androidKeystorePassword), hint: 'Пароли вводятся на время сессии и не сохраняются на диск.' },
  ];
}
