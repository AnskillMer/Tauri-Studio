import React, { useEffect, useMemo, useRef, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  AlertTriangle,
  Apple,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileArchive,
  FolderOpen,
  Hammer,
  History,
  Info,
  KeyRound,
  Loader2,
  Monitor,
  Package,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { diagnoseProject } from '../diagnostics';
import { generateAppFiles, generateProjectJson } from '../generator';
import { loadActiveSigning, loadSigningProfiles, profileIssues, buildSigningPayload, saveSigningProfiles, setProfileSecrets, isPermanentProfile, PLATFORM_SIGNING_LABELS, type PermanentAndroidKey, type SigningPlatform, type SigningProfile, type SigningPayload } from '../signing';
import { sha256Hex } from '../persistence';
import { useStudio } from '../store';
import { Badge, Modal } from './ui';
import { confirmDialog } from '../confirm';
import { resolveProjectNpmPackages } from '../npmPackages';

type BuildTarget = 'windows' | 'macos' | 'linux' | 'android' | 'ios';

interface EnvCheck {
  name: string;
  available: boolean;
  detail: string;
}

interface EnvReport {
  host: string;
  checks: EnvCheck[];
  guidance: string[];
}

interface InstallStep {
  id: string;
  title: string;
  description: string;
  command: string;
  available: boolean;
  reason?: string | null;
}

interface InstallPlan {
  target: string;
  host: string;
  missing: string[];
  steps: InstallStep[];
  note: string;
}

interface InstallResult {
  success: boolean;
  log: string;
  executed: string[];
  failed: string[];
  remaining: EnvReport;
  notes: string[];
}

interface BuildArtifact {
  name: string;
  path: string;
  relative: string;
  sizeBytes: number;
  isDirectory: boolean;
}

interface BuildResult {
  success: boolean;
  exitCode: number | null;
  log: string;
  projectDir: string;
  artifactsDir: string;
  artifacts: BuildArtifact[];
  notes: string[];
  durationMs: number;
  target: string;
  format: string;
  incremental: boolean;
}

interface HistoryEntry {
  id: string;
  at: string;
  target: BuildTarget;
  format: string;
  success: boolean;
  durationMs: number;
  incremental: boolean;
  artifactCount: number;
  artifacts: { name: string; relative: string; sizeLabel: string }[];
  notes: string[];
  projectDir: string;
  log: string;
}

const HISTORY_KEY = 'tauri-studio.build-history.v1';
const HISTORY_LIMIT = 12;
const LOG_LIMIT = 8000;

const TARGETS: {
  id: BuildTarget;
  label: string;
  icon: React.ReactNode;
  hostNote: string;
  formats: { value: string; label: string; hint: string }[];
}[] = [
  {
    id: 'windows',
    label: 'Windows',
    icon: <Monitor size={15} />,
    hostNote: 'Сборка MSI/NSIS выполняется только на Windows с установленным Rust MSVC toolchain и WiX/NSIS (Tauri CLI скачивает их сам).',
    formats: [
      { value: 'msi', label: 'MSI', hint: 'Установочный пакет Windows Installer' },
      { value: 'nsis', label: 'NSIS EXE', hint: 'Установщик setup.exe' },
    ],
  },
  {
    id: 'macos',
    label: 'macOS',
    icon: <Apple size={15} />,
    hostNote: 'APP/DMG/PKG собираются только на macOS с Xcode Command Line Tools и macOS SDK; для подписи и notarization нужен Developer ID Application.',
    formats: [
      { value: 'app', label: 'APP', hint: 'Скомпилированное приложение .app' },
      { value: 'dmg', label: 'DMG', hint: 'Образ диска для распространения' },
      { value: 'pkg', label: 'PKG', hint: 'Пакет установщика macOS' },
    ],
  },
  {
    id: 'linux',
    label: 'Linux',
    icon: <Terminal size={15} />,
    hostNote: 'DEB/RPM/AppImage собираются на Linux; для AppImage и RPM нужны соответствующие системные утилиты (linuxdeploy, rpmbuild).',
    formats: [
      { value: 'deb', label: 'DEB', hint: 'Пакет Debian/Ubuntu' },
      { value: 'rpm', label: 'RPM', hint: 'Пакет Fedora/RHEL/openSUSE' },
      { value: 'appimage', label: 'AppImage', hint: 'Переносимый исполняемый образ' },
    ],
  },
  {
    id: 'android',
    label: 'Android',
    icon: <Smartphone size={15} />,
    hostNote: 'APK/AAB собираются на любой ОС при установленных Android SDK, NDK, JDK и Rust-таргетах Android.',
    formats: [
      { value: 'apk', label: 'APK', hint: 'Пакет для установки и тестирования' },
      { value: 'aab', label: 'AAB', hint: 'App Bundle для Google Play' },
    ],
  },
  {
    id: 'ios',
    label: 'iOS',
    icon: <Smartphone size={15} />,
    hostNote: 'IPA собирается только на macOS с Xcode и установленным iOS SDK; для подписи нужен Apple Distribution и provisioning profile.',
    formats: [{ value: 'ipa', label: 'IPA', hint: 'Архив приложения для iOS' }],
  },
];

const TARGET_LABELS: Record<BuildTarget, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  android: 'Android',
  ios: 'iOS',
};

function hostLabel(host: string): string {
  const value = host.toLowerCase();
  if (value.includes('win')) return 'Windows';
  if (value.includes('mac') || value.includes('darwin')) return 'macOS';
  if (value.includes('linux')) return 'Linux';
  return host || 'неизвестно';
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Б';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} ГБ`;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} мс`;
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes ? `${minutes} мин ${seconds} с` : `${seconds} с`;
}

function sanitizeHistory(raw: unknown, historyLimit = HISTORY_LIMIT, logLimit = LOG_LIMIT): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: HistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const value = item as Record<string, unknown>;
    if (typeof value.id !== 'string' || typeof value.at !== 'string') continue;
    if (!(value.target as string in TARGET_LABELS)) continue;
    entries.push({
      id: value.id,
      at: value.at,
      target: value.target as BuildTarget,
      format: typeof value.format === 'string' ? value.format : '',
      success: Boolean(value.success),
      durationMs: Number(value.durationMs) || 0,
      incremental: Boolean(value.incremental),
      artifactCount: Number(value.artifactCount) || 0,
      artifacts: Array.isArray(value.artifacts)
        ? value.artifacts
            .filter((artifact): artifact is Record<string, unknown> => Boolean(artifact) && typeof artifact === 'object')
            .map((artifact) => ({
              name: String(artifact.name ?? ''),
              relative: String(artifact.relative ?? ''),
              sizeLabel: String(artifact.sizeLabel ?? ''),
            }))
        : [],
      notes: Array.isArray(value.notes) ? value.notes.map(String).slice(0, 12) : [],
      projectDir: typeof value.projectDir === 'string' ? value.projectDir : '',
      log: typeof value.log === 'string' ? value.log.slice(-logLimit) : '',
    });
  }
  return entries.slice(0, historyLimit);
}

function loadHistory(historyLimit = HISTORY_LIMIT, logLimit = LOG_LIMIT): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? sanitizeHistory(JSON.parse(raw), historyLimit, logLimit) : [];
  } catch {
    return [];
  }
}

function saveHistory(entries: HistoryEntry[], historyLimit = HISTORY_LIMIT): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, historyLimit)));
  } catch {
    // History is a convenience; build results remain visible in the dialog and log.
  }
}

function targetForProfile(target: BuildTarget): SigningPlatform | null {
  return target === 'windows' || target === 'macos' || target === 'ios' || target === 'android' ? target : null;
}

export default function BuildManager() {
  const project = useStudio((state) => state.project);
  const updateSettings = useStudio((state) => state.updateSettings);
  const setUI = useStudio((state) => state.setUI);
  const log = useStudio((state) => state.log);
  const signingOpen = useStudio((state) => state.ui.signingOpen);
  const appSettings = useStudio((state) => state.appSettings);
  const historyLimit = appSettings.buildHistoryLimit;
  const buildLogLimit = appSettings.buildLogLimit;

  const initialTarget: BuildTarget = project.target === 'mobile' ? 'android' : 'windows';
  const [target, setTarget] = useState<BuildTarget>(initialTarget);
  const [format, setFormat] = useState<string>(TARGETS.find((item) => item.id === initialTarget)!.formats[0].value);
  const [debug, setDebug] = useState(appSettings.buildDebugByDefault);
  const [clean, setClean] = useState(appSettings.buildCleanByDefault);
  const [env, setEnv] = useState<EnvReport | null>(null);
  const [checkingEnv, setCheckingEnv] = useState(false);
  const [installPlan, setInstallPlan] = useState<InstallPlan | null>(null);
  const [planningInstall, setPlanningInstall] = useState(false);
  const [installingEnv, setInstallingEnv] = useState(false);
  const [installMessage, setInstallMessage] = useState<{ tone: 'ok' | 'bad' | 'info'; text: string } | null>(null);
  const [building, setBuilding] = useState(false);
  const [result, setResult] = useState<BuildResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logText, setLogText] = useState('');
  const [digest, setDigest] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory(historyLimit, buildLogLimit));
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const [logOpen, setLogOpen] = useState(true);
  const [profilesVersion, setProfilesVersion] = useState(0);
  const logRef = useRef<HTMLPreElement>(null);

  // Profiles live in localStorage; refresh when the signing manager closes.
  useEffect(() => {
    setProfilesVersion((value) => value + 1);
  }, [signingOpen]);

  const activeProfile: SigningProfile | null = useMemo(() => {
    void profilesVersion;
    const platform = targetForProfile(target);
    if (!platform) return null;
    const activeId = loadActiveSigning()[platform];
    if (!activeId) return null;
    return loadSigningProfiles().find((profile) => profile.id === activeId && profile.platform === platform) ?? null;
  }, [target, profilesVersion]);

  const profileProblems = activeProfile ? profileIssues(activeProfile) : [];
  const targetInfo = TARGETS.find((item) => item.id === target)!;
  const formatInfo = targetInfo.formats.find((item) => item.value === format) ?? targetInfo.formats[0];
  const isMobileTarget = target === 'android' || target === 'ios';
  const windowSize = isMobileTarget ? project.settings.mobile : project.settings.desktop;
  const problems = useMemo(() => diagnoseProject(project), [project]);
  const errorCount = problems.filter((problem) => problem.severity === 'error').length;
  const npmResolution = useMemo(() => resolveProjectNpmPackages(project), [project]);

  const identifierValid = /^[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z0-9.-]+$/.test(project.settings.identifier.trim()) && !/\.\./.test(project.settings.identifier);
  const versionValid = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(project.settings.appVersion.trim());

  const hostMatches = env ? targetHostCompatible(env.host, target) : null;

  function chooseTarget(next: BuildTarget) {
    if (building) return;
    const candidate = TARGETS.find((item) => item.id === next)!;
    setTarget(next);
    const nextInfo = candidate;
    setFormat(nextInfo.formats[0].value);
    setError(null);
    setResult(null);
    setLogText('');
    setDigest(null);
    setSelectedHistoryId(null);
    setInstallPlan(null);
    setInstallMessage(null);
  }

  async function checkEnvironment() {
    if (checkingEnv || building) return;
    setCheckingEnv(true);
    setError(null);
    setLogText(`Проверка окружения для цели ${TARGET_LABELS[target]}…`);
    try {
      if (isTauri()) {
        const report = await invoke<EnvReport>('inspect_build_environment', { target });
        setEnv(report);
        const passed = report.checks.filter((check) => check.available).length;
        const summary = `Хост: ${report.host} · проверок пройдено ${passed}/${report.checks.length}.`;
        setLogText(`${summary}\n${report.checks.map((check) => `${check.available ? '✓' : '✗'} ${check.name}: ${check.detail}`).join('\n')}${report.guidance.length ? `\n\n${report.guidance.join('\n')}` : ''}`);
        log(passed === report.checks.length ? 'success' : 'info', `Проверка окружения (${TARGET_LABELS[target]}): ${summary}`);
      } else {
        const report: EnvReport = {
          host: 'browser',
          checks: [
            { name: 'Нативная оболочка Tauri Studio', available: false, detail: 'Открыта браузерная версия интерфейса — системные команды Cargo и Tauri CLI недоступны.' },
            { name: 'Проверка проекта и генерация исходников', available: true, detail: 'Выполняются и в браузере: диагностика, генерация App.tsx/runtime.tsx, SHA-256.' },
          ],
          guidance: ['Запустите Tauri Studio как desktop-приложение (npm run tauri dev или собранную версию), чтобы проверять окружение и запускать реальные сборки.'],
        };
        setEnv(report);
        setLogText(`Хост: браузер. Проверок пройдено 1/2.\n${report.guidance[0]}`);
        log('info', 'Проверка окружения выполнена в браузере: нативные сборочные команды недоступны.');
      }
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      setError(`Не удалось проверить окружение: ${detail}`);
      setLogText(`Ошибка проверки окружения: ${detail}`);
      log('error', `Ошибка проверки окружения: ${detail}`);
    } finally {
      setCheckingEnv(false);
    }
  }

  async function loadInstallPlan() {
    if (planningInstall || installingEnv || checkingEnv || building) return;
    setError(null);
    setInstallMessage(null);
    if (!isTauri()) {
      const message = 'Умная установка недоступна в браузере: у браузерной версии нет доступа к установке системных инструментов. Откройте desktop-приложение Tauri Studio.';
      setError(message);
      setInstallPlan(null);
      setLogText(message);
      log('warn', message);
      return;
    }
    setPlanningInstall(true);
    setLogText(`Построение плана умной установки для цели ${TARGET_LABELS[target]}…`);
    try {
      const plan = await invoke<InstallPlan>('plan_environment_install', { target });
      setInstallPlan(plan);
      const autoSteps = plan.steps.filter((step) => step.available);
      const planText = [
        `Цель: ${TARGET_LABELS[target]} · хост: ${hostLabel(plan.host)}.`,
        plan.note,
        plan.missing.length ? `Отсутствует: ${plan.missing.join(', ')}.` : '',
        '',
        ...plan.steps.map((step) => `${step.available ? '▶' : '✋'} ${step.title}${step.available ? '' : ' (вручную)'}\n   ${step.available ? step.command : step.description}${step.reason ? `\n   ${step.reason}` : ''}`),
      ].filter((line, index, list) => line !== '' || index === 0 || list[index - 1] !== '').join('\n');
      setLogText(planText);
      log('info', `Умная установка (${TARGET_LABELS[target]}): шагов ${plan.steps.length}, автоматически выполнимых ${autoSteps.length}${plan.missing.length ? `, отсутствует: ${plan.missing.join(', ')}` : ', всё установлено'}.`);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      setError(`Не удалось построить план умной установки: ${detail}`);
      setLogText(`Ошибка планирования умной установки: ${detail}`);
      log('error', `Ошибка планирования умной установки: ${detail}`);
    } finally {
      setPlanningInstall(false);
    }
  }

  async function installEnvironment() {
    if (planningInstall || installingEnv || checkingEnv || building) return;
    setError(null);
    if (!isTauri()) {
      setError('Умная установка недоступна в браузере: системные команды можно выполнять только в desktop-приложении Tauri Studio.');
      return;
    }
    const autoSteps = installPlan ? installPlan.steps.filter((step) => step.available).length : 0;
    setInstallingEnv(true);
    try {
      const confirmed = await confirmDialog(
        `Tauri Studio выполнит реальные команды установки отсутствующих зависимостей для цели ${TARGET_LABELS[target]}${autoSteps ? ` (шагов: ${autoSteps})` : ''}. Может потребоваться подтверждение прав администратора (polkit/UAC); установка скачивает пакеты из сети. Продолжить?`,
        { title: 'Умная установка зависимостей', okLabel: 'Установить', cancelLabel: 'Отмена' },
      );
      if (!confirmed) return;
      setInstallMessage({ tone: 'info', text: 'Установка выполняется…' });
      setLogText(`Умная установка окружения для цели ${TARGET_LABELS[target]}…`);
      const result = await invoke<InstallResult>('install_environment_dependencies', { target });
      setEnv(result.remaining);
      setLogText(result.log);
      setInstallPlan(null);
      const remainingMissing = result.remaining.checks.filter((check) => !check.available).map((check) => check.name);
      const summary = result.success
        ? remainingMissing.length
          ? `Установка завершена. Осталось вручную: ${remainingMissing.join(', ')}.`
          : 'Все проверяемые зависимости установлены.'
        : `Не удалось установить: ${result.failed.join(', ')}. Подробности в журнале.`;
      setInstallMessage({
        tone: result.success ? (remainingMissing.length ? 'info' : 'ok') : 'bad',
        text: `${summary}${result.notes.length ? ` ${result.notes.join(' ')}` : ''}`,
      });
      log(result.success ? (remainingMissing.length ? 'info' : 'success') : 'error', `Умная установка (${TARGET_LABELS[target]}): ${summary}`);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      setError(`Умная установка не выполнена: ${detail}`);
      setLogText((text) => `${text}\nОшибка умной установки: ${detail}\n`);
      log('error', `Ошибка умной установки: ${detail}`);
    } finally {
      setInstallingEnv(false);
    }
  }

  async function runBuild() {
    if (building) return;
    setError(null);
    setDigest(null);
    if (errorCount > 0) {
      setError('Сборка не запущена: в проекте есть ошибки. Исправьте их (вкладка «Проблемы») и повторите.');
      return;
    }
    if (!identifierValid) {
      setError('Сборка не запущена: идентификатор приложения должен содержать точку и допустимые символы, например com.example.app.');
      return;
    }
    if (!versionValid) {
      setError('Сборка не запущена: версия приложения должна быть в формате SemVer, например 1.0.0.');
      return;
    }
    if (npmResolution.errors.length) {
      setError(`Сборка не запущена: конфликт или ошибка npm-пакетов проекта. ${npmResolution.errors.join(' ')}`);
      setLogText(`Сборка не запускалась: npm-пакеты проекта содержат ошибки.\n${npmResolution.errors.map((message) => `• ${message}`).join('\n')}`);
      log('error', `Сборка ${TARGET_LABELS[target]} не запущена: ошибки npm-пакетов проекта (${npmResolution.errors.length}).`);
      return;
    }
    if (!isTauri()) {
      setError('Нативная сборка недоступна в браузере: у браузерной версии нет доступа к Cargo, Tauri CLI и SDK платформ. Откройте проект в desktop-приложении Tauri Studio и повторите сборку.');
      setLogText('Сборка не запускалась: браузерный режим. Вы можете проверить проект (кнопка «Проверить проект») и скачать сгенерированные исходники во вкладке «Код».');
      log('warn', `Сборка ${TARGET_LABELS[target]} (${formatInfo.label}) не запущена: браузерный режим не имеет доступа к системным инструментам.`);
      return;
    }
    const signingWarnings = activeProfile && profileProblems.length ? ` Профиль подписи «${activeProfile.name}» заполнен не полностью (${profileProblems.length}) — подпись может не примениться.` : '';
    setBuilding(true);
    setResult(null);
    setSelectedHistoryId(null);
    const startedAt = Date.now();
    setLogText(`Tauri Studio 0.2.2 · подготовка сборки ${TARGET_LABELS[target]} (${formatInfo.label}, ${debug ? 'debug' : 'release'})…\nПроект «${project.name}» ${project.settings.appVersion} · ${project.settings.identifier}${activeProfile ? `\nПрофиль подписи: ${activeProfile.name}` : '\nПрофиль подписи не выбран — сборка без пользовательской подписи.'}${signingWarnings}\nnpm-пакеты: ${npmResolution.dependencies.map((item) => `${item.name}@${item.version}`).join(', ')}\n`);
    try {
      let signing: SigningPayload | null = activeProfile ? buildSigningPayload(activeProfile) : null;
      if (activeProfile && isPermanentProfile(activeProfile) && !appSettings.signAutoLoadPermanent) {
        setError('Автозагрузка постоянного ключа отключена в настройках (раздел «Подпись»). Включите её, чтобы сборка Android автоматически подписывалась сохранённым ключом, или выберите обычный профиль.');
        setLogText(`Сборка ${TARGET_LABELS[target]} не запущена: постоянный профиль «${activeProfile.name}» требует автозагрузки ключа, а она отключена в настройках.`);
        log('warn', 'Постоянный ключ Android не загружен: автозагрузка отключена в настройках.');
        return;
      }
      // Permanent Android profile: the same stored keystore is injected into every build.
      if (activeProfile && isPermanentProfile(activeProfile) && appSettings.signAutoLoadPermanent) {
        const stored = await invoke<PermanentAndroidKey | null>('load_permanent_android_key', { profileId: activeProfile.id });
        if (!stored) {
          setError('Постоянный ключ ещё не создан. Откройте «Менеджер подписей» → «Создать постоянный ключ», после этого сборка Android будет автоматически подписываться одним и тем же ключом.');
          setLogText(`Сборка ${TARGET_LABELS[target]} не запущена: для постоянного профиля «${activeProfile.name}» нет сохранённого ключа.`);
          log('error', 'Постоянный ключ Android не найден: создайте его в менеджере подписей.');
          return;
        }
        signing = {
          androidKeystore: stored.keystore,
          androidKeystorePassword: stored.password,
          androidKeyAlias: stored.alias,
          androidKeyPassword: stored.password,
        };
        setProfileSecrets(activeProfile.id, { androidKeystorePassword: stored.password, androidKeyPassword: stored.password });
        const synced = loadSigningProfiles().map((profile) => profile.id === activeProfile.id
          ? { ...profile, androidKeystore: stored.keystore, androidKeyAlias: stored.alias, androidFingerprint: stored.fingerprint }
          : profile);
        saveSigningProfiles(synced);
        setProfilesVersion((value) => value + 1);
        setLogText((text) => `${text}Постоянный ключ загружен: ${stored.keystore} (alias «${stored.alias}», SHA-256 ${stored.fingerprint || '—'}).
`);
      }
      const files = generateAppFiles(project, isMobileTarget ? 'mobile' : 'desktop');
      const response = await invoke<BuildResult>('run_platform_build', {
        request: {
          target,
          format: formatInfo.value,
          projectName: project.name,
          identifier: project.settings.identifier.trim(),
          appVersion: project.settings.appVersion.trim(),
          author: project.settings.author,
          description: project.description,
          windowWidth: windowSize.width,
          windowHeight: windowSize.height,
          debug,
          clean,
          files,
          npmDependencies: npmResolution.dependencies,
          npmImports: npmResolution.imports,
          cargoDependencies: project.cargoDependencies ?? [],
          signing,
        },
      });
      setResult(response);
      setLogText(`${response.success ? 'СБОРКА УСПЕШНА' : 'СБОРКА ЗАВЕРШИЛАСЬ С ОШИБКОЙ'} · код выхода: ${response.exitCode ?? '—'} · ${formatDuration(response.durationMs)}${response.incremental ? ' · инкрементальная' : ' · чистая папка'}\nПапка сборки: ${response.projectDir}\nАртефакты: ${response.artifactsDir}\n\n${response.log}`);
      const entry: HistoryEntry = {
        id: `build-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        at: new Date().toISOString(),
        target,
        format: formatInfo.value,
        success: response.success,
        durationMs: response.durationMs || Date.now() - startedAt,
        incremental: response.incremental,
        artifactCount: response.artifacts.length,
        artifacts: response.artifacts.map((artifact) => ({ name: artifact.name, relative: artifact.relative, sizeLabel: artifact.isDirectory ? 'папка' : formatBytes(artifact.sizeBytes) })),
        notes: response.notes.slice(0, 12),
        projectDir: response.projectDir,
        log: (response.log ?? '').slice(-buildLogLimit),
      };
      setHistory((previous) => {
        const next = [entry, ...previous].slice(0, historyLimit);
        saveHistory(next, historyLimit);
        return next;
      });
      log(response.success ? 'success' : 'error', `Сборка ${TARGET_LABELS[target]} (${formatInfo.label}) ${response.success ? 'завершена успешно' : `завершилась с ошибкой (код ${response.exitCode ?? '—'})`} за ${formatDuration(entry.durationMs)}; артефактов: ${response.artifacts.length}.`);
      for (const note of response.notes) log('warn', `Сборка: ${note}`);
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause);
      setError(`Сборка не выполнена: ${detail}`);
      log('error', `Сборка ${TARGET_LABELS[target]} не выполнена: ${detail}`);
    } finally {
      setBuilding(false);
    }
  }

  async function computeDigest() {
    try {
      setDigest(await sha256Hex(generateProjectJson(project)));
      log('info', 'Рассчитан SHA-256 текущего JSON проекта.');
    } catch (cause) {
      setDigest(`Ошибка: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  function checkProject() {
    const lines = [
      `Проект «${project.name}» ${project.settings.appVersion} (${project.settings.identifier})`,
      `Экранов: ${project.screens.length}, компонентов: ${project.screens.reduce((sum, screen) => sum + screen.nodes.length, 0)}, правил логики: ${project.logic.length}, ресурсов: ${project.resources.length}, расширений: ${project.extensions.length}.`,
      `Ошибок: ${errorCount}, предупреждений: ${problems.filter((problem) => problem.severity === 'warning').length}, советов: ${problems.filter((problem) => problem.severity === 'info').length}.`,
      ...problems.slice(0, 12).map((problem) => `• [${problem.severity === 'error' ? 'ошибка' : problem.severity === 'warning' ? 'предупреждение' : 'совет'}] ${problem.message}`),
      problems.length > 12 ? `…и ещё ${problems.length - 12}.` : '',
      `Файлы для сборки: ${generateAppFiles(project, isMobileTarget ? 'mobile' : 'desktop').map((file) => file.path).join(', ')}.`,
      `npm-пакеты (${npmResolution.dependencies.length}): ${npmResolution.dependencies.map((item) => `${item.name}@${item.version}`).join(', ')}.`,
      ...npmResolution.errors.map((message) => `• [ошибка npm] ${message}`),
    ].filter(Boolean);
    setLogText(lines.join('\n'));
    setLogOpen(true);
    log(errorCount === 0 ? 'success' : 'warn', `Проверка проекта перед сборкой: ошибок ${errorCount}, замечаний ${problems.length}.`);
  }

  function selectHistory(entry: HistoryEntry) {
    setSelectedHistoryId(entry.id);
    setLogText(`История сборки · ${new Date(entry.at).toLocaleString('ru-RU')} · ${TARGET_LABELS[entry.target]} (${entry.format}) · ${entry.success ? 'успешно' : 'ошибка'} · ${formatDuration(entry.durationMs)}\nПапка сборки: ${entry.projectDir || '—'}\n\n${entry.log}`);
    setLogOpen(true);
  }

  async function clearHistory() {
    if (appSettings.buildConfirmClearHistory && !(await confirmDialog('Очистить историю сборок в этом рабочем пространстве? Файлы на диске не удаляются.', { title: 'Очистка истории сборок', okLabel: 'Очистить', cancelLabel: 'Отмена' }))) return;
    setHistory([]);
    saveHistory([], historyLimit);
    setSelectedHistoryId(null);
    log('info', 'История сборок очищена.');
  }

  // Auto-scroll the log to the bottom while building (can be disabled in settings).
  useEffect(() => {
    if (building && appSettings.buildLogAutoScroll && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [logText, building, appSettings.buildLogAutoScroll]);

  // Automatic environment check when the manager opens (desktop shell only).
  const autoCheckedRef = useRef(false);
  useEffect(() => {
    if (autoCheckedRef.current || !appSettings.buildAutoEnvCheck || !isTauri()) return;
    autoCheckedRef.current = true;
    void checkEnvironment();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => setUI({ buildOpen: false });
  const openSigning = () => setUI({ signingOpen: true });

  return (
    <Modal
      title="Менеджер сборки"
      subtitle="Реальные команды Tauri CLI в изолированной папке сборки · успех отмечается только по коду возврата процесса"
      icon={<Hammer size={17} />}
      size="xl"
      className="build-modal"
      onClose={close}
      footer={
        <>
          <span className="modal-foot-note">
            <Info size={13} /> {isTauri() ? 'Desktop-оболочка: нативные команды доступны.' : 'Браузерный режим: нативная сборка недоступна, проверка проекта и генерация исходников работают.'}
          </span>
          <div className="modal-foot-actions">
            <button type="button" className="btn btn-ghost" onClick={close}>Закрыть</button>
            <button type="button" className="btn btn-primary" onClick={runBuild} disabled={building || !isTauri()}>
              {building ? <Loader2 size={14} className="spin" /> : <Hammer size={14} />} {building ? 'Сборка…' : `Собрать ${formatInfo.label}`}
            </button>
          </div>
        </>
      }
    >
      <div className="build-layout">
        <div className="build-config">
          <section className="build-section">
            <h4>1 · Целевая платформа</h4>
            <div className="build-targets" role="group" aria-label="Целевая платформа">
              {TARGETS.map((item) => {
                const compatible = env ? targetHostCompatible(env.host, item.id) : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`build-target ${target === item.id ? 'is-active' : ''}`}
                    onClick={() => chooseTarget(item.id)}
                    disabled={building}
                    title={item.hostNote}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {compatible === false ? <small className="build-target-warn">не на этом хосте</small> : null}
                    {compatible === true ? <small className="build-target-ok">этот хост</small> : null}
                  </button>
                );
              })}
            </div>
            <p className="side-hint">{targetInfo.hostNote}</p>
            <p className="build-policy-note"><Info size={13} /> Доступны цели Windows, Linux, Android, macOS и iOS. Само приложение Tauri Studio не выпускается для macOS и iOS до 2032 года, но проекты можно собирать и подписывать под эти платформы на подходящем хосте.</p>
            <div className="build-format-row">
              <div className="build-format-options" role="group" aria-label="Формат пакета">
                {targetInfo.formats.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className={`chip ${formatInfo.value === item.value ? 'is-accent' : ''}`}
                    onClick={() => setFormat(item.value)}
                    disabled={building}
                    title={item.hint}
                  >
                    <Package size={13} /> {item.label}
                  </button>
                ))}
              </div>
              <span className="side-hint">{formatInfo.hint}</span>
            </div>
          </section>

          <section className="build-section">
            <h4>2 · Параметры приложения</h4>
            <div className="field-grid-2">
              <label className="field">
                <span>Идентификатор <em>reverse-DNS</em></span>
                <input
                  className={`text-input mono ${identifierValid ? '' : 'is-invalid'}`}
                  value={project.settings.identifier}
                  onChange={(event) => updateSettings({ identifier: event.target.value.replace(/\s+/g, '') })}
                  placeholder="com.example.app"
                  spellCheck={false}
                  disabled={building}
                />
              </label>
              <label className="field">
                <span>Версия приложения <em>SemVer</em></span>
                <input
                  className={`text-input mono ${versionValid ? '' : 'is-invalid'}`}
                  value={project.settings.appVersion}
                  onChange={(event) => updateSettings({ appVersion: event.target.value.trim() })}
                  placeholder="1.0.0"
                  spellCheck={false}
                  disabled={building}
                />
              </label>
            </div>
            <label className="field">
              <span>Автор / издатель</span>
              <input className="text-input" value={project.settings.author} onChange={(event) => updateSettings({ author: event.target.value })} placeholder="Название компании или разработчика" disabled={building} />
            </label>
            <div className="build-facts">
              <span><Box size={13} /> Окно приложения: {windowSize.width} × {windowSize.height} px ({isMobileTarget ? 'Mobile' : 'Desktop'})</span>
              <span><FileArchive size={13} /> Файлы: src/App.tsx, src/runtime.tsx + конфигурация Tauri 2</span>
              <span><Package size={13} /> npm-пакеты: {npmResolution.dependencies.length} ({npmResolution.dependencies.map((item) => item.name).join(', ')})</span>
              {npmResolution.errors.length ? <span className="is-warn"><AlertTriangle size={13} /> Ошибки npm-пакетов: {npmResolution.errors.length} — сборка заблокирована до исправления</span> : null}
              {clean ? <span className="is-warn"><Trash2 size={13} /> Перед сборкой будет очищена папка target/dist/gen в папке сборки</span> : <span><RefreshCw size={13} /> Инкрементальная сборка: повторные сборки быстрее</span>}
            </div>
            <div className="check-row">
              <label className="check-field">
                <input type="checkbox" checked={debug} onChange={(event) => setDebug(event.target.checked)} disabled={building} />
                Debug-профиль (быстрее, без оптимизаций)
              </label>
              <label className="check-field">
                <input type="checkbox" checked={clean} onChange={(event) => setClean(event.target.checked)} disabled={building} />
                Очистить перед сборкой
              </label>
            </div>
          </section>

          <section className="build-section">
            <h4>3 · Подпись</h4>
            {activeProfile ? (
              <div className="build-signing-card">
                <span className="build-signing-icon"><KeyRound size={16} /></span>
                <div>
                  <strong>{activeProfile.name}</strong>
                  <small>{PLATFORM_SIGNING_LABELS[activeProfile.platform]} · активный профиль платформы{isPermanentProfile(activeProfile) ? ' · постоянная подпись' : ''}</small>
                  {profileProblems.length ? (
                    <span className="build-signing-issues"><AlertTriangle size={12} /> Профиль заполнен не полностью: {profileProblems[0]}{profileProblems.length > 1 ? ` (+${profileProblems.length - 1})` : ''}</span>
                  ) : (
                    <span className="build-signing-ok"><CheckCircle2 size={12} /> Обязательные поля профиля заполнены</span>
                  )}
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={openSigning}>Изменить</button>
              </div>
            ) : (
              <div className="build-signing-card is-empty">
                <span className="build-signing-icon"><KeyRound size={16} /></span>
                <div>
                  <strong>{appSettings.signWarnNoProfile ? 'Пользовательская подпись не выбрана' : 'Сборка без пользовательской подписи'}</strong>
                  <small>{targetForProfile(target) ? 'Сборка пройдёт без вашего сертификата или keystore: desktop-пакеты останутся неподписанными, Android — с отладочным ключом. Для стабильных обновлений создайте постоянный ключ Android в менеджере подписей.' : 'Для Linux подпись пакетов зависит от дистрибутива и здесь не настраивается.'}</small>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={openSigning}>Профили</button>
              </div>
            )}
          </section>

          <section className="build-section">
            <h4>4 · Проверка окружения</h4>
            <div className="build-actions">
              <button type="button" className="btn btn-ghost" onClick={checkEnvironment} disabled={checkingEnv || planningInstall || installingEnv || building}>
                {checkingEnv ? <Loader2 size={14} className="spin" /> : <RefreshCw size={14} />} {checkingEnv ? 'Проверяю…' : 'Проверить окружение'}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void loadInstallPlan()} disabled={checkingEnv || planningInstall || installingEnv || building}>
                {planningInstall ? <Loader2 size={14} className="spin" /> : <Download size={14} />} {planningInstall ? 'Планирую…' : 'Умная установка'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={checkProject} disabled={building}>
                <ShieldCheck size={14} /> Проверить проект
              </button>
              <button type="button" className="btn btn-ghost" onClick={computeDigest} disabled={building}>
                <ShieldCheck size={14} /> SHA-256
              </button>
            </div>
            {digest ? <code className="build-digest">{digest}</code> : null}
            {installMessage ? (
              <div className={`build-banner ${installMessage.tone === 'ok' ? 'is-ok' : installMessage.tone === 'bad' ? 'is-bad' : ''}`} role="status">
                {installMessage.tone === 'ok' ? <CheckCircle2 size={16} /> : installMessage.tone === 'bad' ? <XCircle size={16} /> : <Info size={16} />}
                <span>{installMessage.text}</span>
              </div>
            ) : null}
            {installPlan ? (
              <div className="smart-install">
                <div className="smart-install-head">
                  <div>
                    <strong>План умной установки · {TARGET_LABELS[target]}</strong>
                    <small>{installPlan.note}</small>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void installEnvironment()}
                    disabled={installingEnv || building || installPlan.steps.every((step) => !step.available)}
                  >
                    {installingEnv ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                    {installingEnv ? 'Устанавливаю…' : `Установить недостающее (${installPlan.steps.filter((step) => step.available).length})`}
                  </button>
                </div>
                {installPlan.steps.length === 0 ? (
                  <p className="side-hint">{installPlan.missing.length ? `Без автоматической установки: ${installPlan.missing.join(', ')}.` : 'Все проверяемые зависимости уже установлены — устанавливать нечего.'}</p>
                ) : (
                  <ul className="smart-install-steps">
                    {installPlan.steps.map((step) => (
                      <li key={step.id} className={step.available ? 'is-auto' : 'is-manual'}>
                        {step.available ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
                        <span>
                          <strong>
                            {step.title}{' '}
                            {step.available ? <Badge tone="success">автоматически</Badge> : <Badge tone="warning">вручную</Badge>}
                          </strong>
                          <small>{step.description}</small>
                          {step.available ? <code>{step.command}</code> : null}
                          {step.reason ? <em>{step.reason}</em> : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setInstallPlan(null); setInstallMessage(null); }} disabled={installingEnv}>Скрыть план</button>
              </div>
            ) : null}
            {env ? (
              <div className="build-checks">
                <div className="build-host">
                  <span>Хост: <strong>{hostLabel(env.host)}</strong></span>
                  <span>{env.checks.filter((check) => check.available).length}/{env.checks.length} проверок пройдено</span>
                </div>
                {env.checks.map((check) => (
                  <div className={`build-check ${check.available ? 'is-ok' : 'is-bad'}`} key={check.name}>
                    {check.available ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                    <span><strong>{check.name}</strong><small>{check.detail}</small></span>
                  </div>
                ))}
                {env.guidance.map((line) => <p className="build-guidance" key={line}><AlertTriangle size={13} /> {line}</p>)}
              </div>
            ) : (
              <p className="side-hint">Нажмите «Проверить окружение», чтобы получить реальные результаты проверки Node.js, npm, Cargo, Rust, Tauri CLI и платформенных SDK на этом компьютере.</p>
            )}
          </section>
        </div>

        <div className="build-output">
          {error ? <div className="build-banner is-bad" role="alert"><XCircle size={16} /><span>{error}</span></div> : null}

          {result ? (
            <div className={`build-banner ${result.success ? 'is-ok' : 'is-bad'}`} role="status">
              {result.success ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
              <span>
                <strong>{result.success ? 'Сборка завершена успешно' : 'Сборка завершилась с ошибкой'}</strong>
                {TARGET_LABELS[target]} · {result.format.toUpperCase()} · {debug ? 'debug' : 'release'} · код выхода {result.exitCode ?? '—'} · {formatDuration(result.durationMs)}{result.incremental ? ' · инкрементальная' : ''}
              </span>
            </div>
          ) : null}

          {result ? (
            <>
              <div className="build-paths">
                <span><FolderOpen size={13} /> Папка сборки: <code>{result.projectDir}</code></span>
                <span><FolderOpen size={13} /> Артефакты: <code>{result.artifactsDir}</code></span>
              </div>
              {result.notes.map((note) => <div className="build-note" key={note}><AlertTriangle size={14} /><span>{note}</span></div>)}
              <div className="build-artifacts">
                <h5>Артефакты <Badge tone={result.artifacts.length ? 'success' : 'warning'}>{result.artifacts.length}</Badge></h5>
                {result.artifacts.length === 0 ? (
                  <p className="side-hint">Файлы результатов не найдены. Проверьте журнал сборки ниже{target === 'ios' ? ' или соберите IPA через Xcode Archive → Distribute App' : ''}.</p>
                ) : (
                  <ul className="build-artifact-list">
                    {result.artifacts.map((artifact) => (
                      <li key={artifact.path}>
                        <FileArchive size={14} />
                        <span className="build-artifact-text">
                          <strong>{artifact.name}</strong>
                          <small title={artifact.path}>{artifact.relative}</small>
                        </span>
                        <span className="build-artifact-size">{artifact.isDirectory ? 'папка' : formatBytes(artifact.sizeBytes)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : !error ? (
            <div className="build-placeholder">
              <Hammer size={22} />
              <strong>Сборка ещё не запускалась</strong>
              <span>Выберите платформу и формат, проверьте окружение и нажмите «Собрать». Tauri Studio создаст изолированный проект в системной временной папке, запустит <code>cargo tauri build</code> и покажет реальный журнал, код возврата и найденные артефакты.</span>
              {errorCount > 0 ? <span className="build-placeholder-warn"><AlertTriangle size={13} /> В проекте есть ошибки ({errorCount}) — сборка будет заблокирована до их исправления.</span> : null}
            </div>
          ) : null}

          <section className="build-log-section">
            <button type="button" className="build-log-toggle" onClick={() => setLogOpen((value) => !value)} aria-expanded={logOpen}>
              {logOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <Terminal size={14} /> Журнал сборки
              {building ? <Loader2 size={13} className="spin" /> : null}
            </button>
            {logOpen ? (
              <pre className="build-log" ref={logRef} aria-label="Журнал сборки" aria-live="polite">{logText || 'Журнал пуст.'}</pre>
            ) : null}
          </section>

          <section className="build-history">
            <div className="build-history-head">
              <h5><History size={14} /> История сборок <span className="meta-count">{history.length}/{historyLimit}</span></h5>
              <button type="button" className="btn btn-ghost btn-xs" onClick={clearHistory} disabled={!history.length || building}><Trash2 size={12} /> Очистить</button>
            </div>
            {history.length === 0 ? (
              <p className="side-hint">Завершённые сборки появятся здесь: цель, формат, длительность, код возврата и последние строки журнала. Хранятся в этом рабочем пространстве, файлы на диске не удаляются.</p>
            ) : (
              <ul className="build-history-list">
                {history.map((entry) => (
                  <li key={entry.id}>
                    <button type="button" className={`build-history-item ${selectedHistoryId === entry.id ? 'is-active' : ''}`} onClick={() => selectHistory(entry)}>
                      {entry.success ? <CheckCircle2 size={14} className="is-ok" /> : <XCircle size={14} className="is-bad" />}
                      <span className="build-history-text">
                        <strong>{TARGET_LABELS[entry.target]} · {entry.format.toUpperCase()} {entry.incremental ? '· инкрементальная' : ''}</strong>
                        <small>{new Date(entry.at).toLocaleString('ru-RU')} · {formatDuration(entry.durationMs)} · артефактов: {entry.artifactCount}{entry.notes.length ? ` · примечаний: ${entry.notes.length}` : ''}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="side-hint build-disclaimer">
            Сборка требует целевую ОС и SDK: Windows-пакеты — на Windows, macOS — на macOS, iOS — на macOS с Xcode, Android — с Android SDK/NDK/JDK, Linux — на Linux. Само приложение Tauri Studio не выпускается для macOS и iOS до 2032 года, но сборка и подпись проектов под эти платформы доступны. Tauri Studio не эмулирует отсутствующие платформы и не подписывает приложения без ваших ключей. Журнал обрезается до {Math.round(buildLogLimit / 1000)} тыс. символов на запись.
          </p>
        </div>
      </div>
    </Modal>
  );
}

/** Whether the build target can be produced on the given host. Unknown hosts are optimistic. */
function targetHostCompatible(host: string, target: BuildTarget): boolean {
  const value = host.toLowerCase();
  if (!value) return true;
  const isWindows = value.includes('win');
  const isMac = value.includes('mac') || value.includes('darwin');
  const isLinux = value.includes('linux') && !value.includes('android');
  if (!isWindows && !isMac && !isLinux) return true;
  if (target === 'windows') return isWindows;
  if (target === 'macos' || target === 'ios') return isMac;
  return true;
}
