/**
 * Провайдер официальных возможностей Tauri 2.
 *
 * Здесь собраны только проверяемые сведения из документации Tauri 2:
 * имена плагинов (`tauri-plugin-*` и `@tauri-apps/plugin-*`), разрешения
 * capabilities и ссылки на разделы docs. Установка выполняется реальными
 * пакетными менеджерами, а не этим провайдером.
 */
import type {
  CatalogItem,
  CatalogItemDetails,
  CatalogProvider,
  IntegrationCategory,
  ProviderSearchOptions,
  ProviderSearchResult,
  TauriIntegrationInfo,
} from '../types';
import { catalogCache, CatalogCache } from '../cache/cache';

const DOCS = 'https://v2.tauri.app';
const REPO_PLUGINS = 'https://github.com/tauri-apps/plugins-workspace';

interface IntegrationSeed {
  id: string;
  title: string;
  name: string;
  description: string;
  category: IntegrationCategory;
  keywords: string[];
  cargoPackage?: string;
  npmPackage?: string;
  pluginInit?: string;
  permissions: string[];
  platforms: TauriIntegrationInfo['platforms'];
  setup: string;
  docsUrl: string;
  cargoFeatures?: string[];
  kind?: CatalogItem['kind'];
  cargoVersion?: string;
  npmVersion?: string;
}

const ALL_PLATFORMS: TauriIntegrationInfo['platforms'] = ['windows', 'macos', 'linux', 'android', 'ios'];
const DESKTOP: TauriIntegrationInfo['platforms'] = ['windows', 'macos', 'linux'];
const MOBILE: TauriIntegrationInfo['platforms'] = ['android', 'ios'];

const PLUGIN_SEEDS: IntegrationSeed[] = [
  {
    id: 'fs', title: 'Файловая система', name: 'fs', category: 'Файлы',
    description: 'Чтение и запись файлов, работа с каталогами и ресурсами приложения через tauri-plugin-fs.',
    keywords: ['файлы', 'файловая система', 'filesystem', 'fs', 'файл', 'папка', 'каталог', 'диск', 'file'],
    cargoPackage: 'tauri-plugin-fs', npmPackage: '@tauri-apps/plugin-fs', pluginInit: 'tauri_plugin_fs',
    permissions: ['fs:default'], platforms: ALL_PLATFORMS,
    setup: 'Добавьте плагин в tauri::Builder и разрешение fs:default в capabilities; в JS: import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs".',
    docsUrl: `${DOCS}/plugin/file-system/`,
  },
  {
    id: 'dialog', title: 'Диалоги', name: 'dialog', category: 'Диалоги',
    description: 'Системные окна выбора файлов, папок, сохранения и сообщений.',
    keywords: ['диалог', 'диалоги', 'dialog', 'открыть файл', 'сохранить файл', 'выбор файла', 'message'],
    cargoPackage: 'tauri-plugin-dialog', npmPackage: '@tauri-apps/plugin-dialog', pluginInit: 'tauri_plugin_dialog',
    permissions: ['dialog:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-dialog и разрешение dialog:default; в JS: import { open, save, message } from "@tauri-apps/plugin-dialog".',
    docsUrl: `${DOCS}/plugin/dialog/`,
  },
  {
    id: 'notification', title: 'Уведомления', name: 'notification', category: 'Уведомления',
    description: 'Системные уведомления операционной системы, в том числе Windows и macOS, через tauri-plugin-notification.',
    keywords: ['уведомления', 'уведомление', 'notification', 'notifications', 'windows', 'системные уведомления', 'тост', 'toast'],
    cargoPackage: 'tauri-plugin-notification', npmPackage: '@tauri-apps/plugin-notification', pluginInit: 'tauri_plugin_notification',
    permissions: ['notification:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-notification и разрешение notification:default; в JS: import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification".',
    docsUrl: `${DOCS}/plugin/notification/`,
  },
  {
    id: 'opener', title: 'Открытие ссылок и файлов', name: 'opener', category: 'Операционная система',
    description: 'Открытие URL и файлов системными приложениями через tauri-plugin-opener.',
    keywords: ['ссылка', 'url', 'opener', 'открыть', 'браузер', 'open'],
    cargoPackage: 'tauri-plugin-opener', npmPackage: '@tauri-apps/plugin-opener', pluginInit: 'tauri_plugin_opener',
    permissions: ['opener:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-opener и разрешение opener:default; в JS: import { openUrl, openPath } from "@tauri-apps/plugin-opener".',
    docsUrl: `${DOCS}/plugin/opener/`,
  },
  {
    id: 'shell', title: 'Shell-команды', name: 'shell', category: 'Операционная система',
    description: 'Безопасный запуск внешних команд и открытие приложений по разрешённым правилам capabilities.',
    keywords: ['shell', 'команды', 'терминал', 'процесс', 'command', 'cli'],
    cargoPackage: 'tauri-plugin-shell', npmPackage: '@tauri-apps/plugin-shell', pluginInit: 'tauri_plugin_shell',
    permissions: ['shell:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-shell. Команды надо явно разрешить в capabilities (shell:allow-execute или область видимости); без разрешений запуск заблокирован.',
    docsUrl: `${DOCS}/plugin/shell/`,
  },
  {
    id: 'os', title: 'Сведения об ОС', name: 'os', category: 'Операционная система',
    description: 'Платформа, версия ОС, архитектура и семейство устройства.',
    keywords: ['ос', 'операционная система', 'os', 'платформа', 'версия', 'архитектура', 'platform'],
    cargoPackage: 'tauri-plugin-os', npmPackage: '@tauri-apps/plugin-os', pluginInit: 'tauri_plugin_os',
    permissions: ['os:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-os и разрешение os:default; в JS: import { platform, version, arch } from "@tauri-apps/plugin-os".',
    docsUrl: `${DOCS}/plugin/os-info/`,
  },
  {
    id: 'process', title: 'Текущий процесс', name: 'process', category: 'Операционная система',
    description: 'Перезапуск и завершение приложения через tauri-plugin-process.',
    keywords: ['процесс', 'process', 'перезапуск', 'restart', 'exit', 'выход'],
    cargoPackage: 'tauri-plugin-process', npmPackage: '@tauri-apps/plugin-process', pluginInit: 'tauri_plugin_process',
    permissions: ['process:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-process и разрешение process:default; в JS: import { relaunch, exit } from "@tauri-apps/plugin-process".',
    docsUrl: `${DOCS}/plugin/process/`,
  },
  {
    id: 'updater', title: 'Автообновление приложения', name: 'updater', category: 'Сеть',
    description: 'Проверка и установка обновлений Tauri-приложения по подписанному манифесту.',
    keywords: ['обновление', 'updater', 'автообновление', 'update', 'обновить'],
    cargoPackage: 'tauri-plugin-updater', npmPackage: '@tauri-apps/plugin-updater', pluginInit: 'tauri_plugin_updater',
    permissions: ['updater:default'], platforms: DESKTOP,
    setup: 'Подключите tauri-plugin-updater и разрешение updater:default, настройте pubkey и endpoints в tauri.conf.json; в JS: import { check } from "@tauri-apps/plugin-updater".',
    docsUrl: `${DOCS}/plugin/updater/`,
  },
  {
    id: 'clipboard-manager', title: 'Буфер обмена', name: 'clipboard-manager', category: 'Операционная система',
    description: 'Чтение и запись текста и файлов в системный буфер обмена.',
    keywords: ['буфер обмена', 'clipboard', 'копировать', 'вставить', 'copy', 'paste'],
    cargoPackage: 'tauri-plugin-clipboard-manager', npmPackage: '@tauri-apps/plugin-clipboard-manager', pluginInit: 'tauri_plugin_clipboard_manager',
    permissions: ['clipboard-manager:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-clipboard-manager и разрешение clipboard-manager:default; в JS: import { writeText, readText } from "@tauri-apps/plugin-clipboard-manager".',
    docsUrl: `${DOCS}/plugin/clipboard/`,
  },
  {
    id: 'global-shortcut', title: 'Глобальные горячие клавиши', name: 'global-shortcut', category: 'Горячие клавиши',
    description: 'Регистрация глобальных сочетаний клавиш, работающих даже когда окно приложения не в фокусе.',
    keywords: ['горячие клавиши', 'сочетания клавиш', 'shortcut', 'hotkey', 'global shortcut', 'клавиатура', 'клавиши'],
    cargoPackage: 'tauri-plugin-global-shortcut', npmPackage: '@tauri-apps/plugin-global-shortcut', pluginInit: 'tauri_plugin_global_shortcut',
    permissions: ['global-shortcut:default'], platforms: DESKTOP,
    setup: 'Подключите tauri-plugin-global-shortcut и разрешение global-shortcut:default; в JS: import { register } from "@tauri-apps/plugin-global-shortcut". Глобальные клавиши доступны только на desktop.',
    docsUrl: `${DOCS}/plugin/global-shortcut/`,
  },
  {
    id: 'http', title: 'HTTP-клиент', name: 'http', category: 'Сеть',
    description: 'HTTP-запросы из Rust-ядра Tauri в обход CORS веб-вью с контролем через capabilities.',
    keywords: ['сеть', 'http', 'запросы', 'api', 'клиент', 'network', 'fetch', 'rest'],
    cargoPackage: 'tauri-plugin-http', npmPackage: '@tauri-apps/plugin-http', pluginInit: 'tauri_plugin_http',
    permissions: ['http:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-http и разрешение http:default с нужными URL в capabilities; в JS: import { fetch } from "@tauri-apps/plugin-http".',
    docsUrl: `${DOCS}/plugin/http-client/`,
  },
  {
    id: 'sql', title: 'SQL-базы данных', name: 'sql', category: 'Базы данных',
    description: 'SQLite, MySQL и PostgreSQL через tauri-plugin-sql (в сборке по умолчанию включается SQLite).',
    keywords: ['база данных', 'бд', 'sql', 'sqlite', 'mysql', 'postgres', 'данные', 'database'],
    cargoPackage: 'tauri-plugin-sql', npmPackage: '@tauri-apps/plugin-sql', pluginInit: 'tauri_plugin_sql',
    cargoFeatures: ['sqlite'],
    permissions: ['sql:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-sql с feature sqlite и разрешение sql:default; в JS: import Database from "@tauri-apps/plugin-sql"; const db = await Database.load("sqlite:app.db").',
    docsUrl: `${DOCS}/plugin/sql/`,
  },
  {
    id: 'store', title: 'Хранилище «ключ — значение»', name: 'store', category: 'Базы данных',
    description: 'Локальное персистентное хранилище JSON-пар ключ-значение через tauri-plugin-store.',
    keywords: ['хранилище', 'store', 'key-value', 'настройки', 'json', 'persist', 'ключ значение'],
    cargoPackage: 'tauri-plugin-store', npmPackage: '@tauri-apps/plugin-store', pluginInit: 'tauri_plugin_store',
    permissions: ['store:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-store и разрешение store:default; в JS: import { load } from "@tauri-apps/plugin-store"; const store = await load("settings.json").',
    docsUrl: `${DOCS}/plugin/store/`,
  },
  {
    id: 'log', title: 'Журналирование', name: 'log', category: 'Операционная система',
    description: 'Логи Rust и фронтенда в консоль, файл или системный журнал.',
    keywords: ['логи', 'журнал', 'log', 'logging', 'отладка', 'debug'],
    cargoPackage: 'tauri-plugin-log', npmPackage: '@tauri-apps/plugin-log', pluginInit: 'tauri_plugin_log',
    permissions: ['log:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-log и разрешение log:default; в JS: import { info, error } from "@tauri-apps/plugin-log".',
    docsUrl: `${DOCS}/plugin/logging/`,
  },
  {
    id: 'upload', title: 'Загрузка файлов', name: 'upload', category: 'Сеть',
    description: 'Потоковая загрузка файлов на сервер с прогрессом.',
    keywords: ['загрузка', 'upload', 'файл', 'сервер', 'прогресс'],
    cargoPackage: 'tauri-plugin-upload', npmPackage: '@tauri-apps/plugin-upload', pluginInit: 'tauri_plugin_upload',
    permissions: ['upload:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-upload и разрешение upload:default; в JS: import { upload } from "@tauri-apps/plugin-upload".',
    docsUrl: `${DOCS}/plugin/upload/`,
  },
  {
    id: 'websocket', title: 'WebSocket', name: 'websocket', category: 'Сеть',
    description: 'WebSocket-соединения из нативного ядра через tauri-plugin-websocket.',
    keywords: ['websocket', 'сеть', 'сокет', 'соединение', 'realtime', 'ws'],
    cargoPackage: 'tauri-plugin-websocket', npmPackage: '@tauri-apps/plugin-websocket', pluginInit: 'tauri_plugin_websocket',
    permissions: ['websocket:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-websocket и разрешение websocket:default; в JS: import WebSocket from "@tauri-apps/plugin-websocket".',
    docsUrl: `${DOCS}/plugin/websocket/`,
  },
  {
    id: 'autostart', title: 'Автозапуск приложения', name: 'autostart', category: 'Операционная система',
    description: 'Запуск приложения при входе в систему (Windows, macOS, Linux).',
    keywords: ['автозапуск', 'autostart', 'автозагрузка', 'старт системы'],
    cargoPackage: 'tauri-plugin-autostart', npmPackage: '@tauri-apps/plugin-autostart', pluginInit: 'tauri_plugin_autostart',
    permissions: ['autostart:default'], platforms: DESKTOP,
    setup: 'Подключите tauri-plugin-autostart и разрешение autostart:default; в JS: import { enable, isEnabled } from "@tauri-apps/plugin-autostart".',
    docsUrl: `${DOCS}/plugin/autostart/`,
  },
  {
    id: 'single-instance', title: 'Один экземпляр приложения', name: 'single-instance', category: 'Операционная система',
    description: 'Запрет второго экземпляра приложения; повторный запуск передаёт аргументы первому.',
    keywords: ['один экземпляр', 'single instance', 'single-instance', 'запуск', 'второй экземпляр'],
    cargoPackage: 'tauri-plugin-single-instance',
    permissions: [], platforms: DESKTOP,
    setup: 'Rust-only плагин: .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| { ... })). npm-пакет не требуется.',
    docsUrl: `${DOCS}/plugin/single-instance/`,
  },
  {
    id: 'window-state', title: 'Сохранение состояния окна', name: 'window-state', category: 'Окно и события',
    description: 'Запоминание размера и позиции окна между запусками.',
    keywords: ['окно', 'состояние окна', 'window state', 'размер окна', 'позиция'],
    cargoPackage: 'tauri-plugin-window-state',
    permissions: [], platforms: DESKTOP,
    setup: 'Rust-only плагин: .plugin(tauri_plugin_window_state::Builder::default().build()).',
    docsUrl: `${DOCS}/plugin/window-state/`,
  },
  {
    id: 'deep-link', title: 'Deep-link и пользовательские схемы', name: 'deep-link', category: 'Операционная система',
    description: 'Открытие приложения по URL собственной схемы (myapp://) на desktop и mobile.',
    keywords: ['deep link', 'схема', 'url', 'deeplink', 'ссылка', 'протокол'],
    cargoPackage: 'tauri-plugin-deep-link', npmPackage: '@tauri-apps/plugin-deep-link', pluginInit: 'tauri_plugin_deep_link',
    permissions: ['deep-link:default'], platforms: ALL_PLATFORMS,
    setup: 'Подключите tauri-plugin-deep-link, опишите schemes в tauri.conf.json и разрешение deep-link:default; в JS: import { onOpenUrl } from "@tauri-apps/plugin-deep-link".',
    docsUrl: `${DOCS}/plugin/deep-link/`,
  },
  {
    id: 'barcode-scanner', title: 'Сканер штрихкодов', name: 'barcode-scanner', category: 'Камера',
    description: 'Сканирование QR и штрихкодов камерой мобильного устройства.',
    keywords: ['камера', 'qr', 'штрихкод', 'barcode', 'scanner', 'сканер', 'camera'],
    cargoPackage: 'tauri-plugin-barcode-scanner', npmPackage: '@tauri-apps/plugin-barcode-scanner', pluginInit: 'tauri_plugin_barcode_scanner',
    permissions: ['barcode-scanner:default'], platforms: MOBILE,
    setup: 'Доступно только на Android и iOS. Подключите tauri-plugin-barcode-scanner и разрешение barcode-scanner:default; требуется разрешение камеры ОС.',
    docsUrl: `${DOCS}/plugin/barcode-scanner/`,
  },
  {
    id: 'haptics', title: 'Вибрация и тактильный отклик', name: 'haptics', category: 'Операционная система',
    description: 'Тактильная обратная связь на мобильных устройствах.',
    keywords: ['вибрация', 'haptics', 'тактильный', 'mobile', 'android', 'ios'],
    cargoPackage: 'tauri-plugin-haptics', npmPackage: '@tauri-apps/plugin-haptics', pluginInit: 'tauri_plugin_haptics',
    permissions: ['haptics:default'], platforms: MOBILE,
    setup: 'Доступно на Android и iOS. Подключите tauri-plugin-haptics и разрешение haptics:default; в JS: import { vibrate } from "@tauri-apps/plugin-haptics".',
    docsUrl: `${DOCS}/plugin/haptics/`,
  },
  {
    id: 'biometric', title: 'Биометрия', name: 'biometric', category: 'Операционная система',
    description: 'Аутентификация по отпечатку или лицу на мобильных устройствах.',
    keywords: ['биометрия', 'biometric', 'отпечаток', 'лицо', 'аутентификация', 'mobile'],
    cargoPackage: 'tauri-plugin-biometric', npmPackage: '@tauri-apps/plugin-biometric', pluginInit: 'tauri_plugin_biometric',
    permissions: ['biometric:default'], platforms: MOBILE,
    setup: 'Доступно на Android и iOS. Подключите tauri-plugin-biometric и разрешение biometric:default; требуется настройка разрешений в манифесте платформы.',
    docsUrl: `${DOCS}/plugin/biometric/`,
  },
];

const CORE_SEEDS: IntegrationSeed[] = [
  {
    id: 'tray', title: 'Системный трей', name: 'tray', category: 'Трей', kind: 'tauri-api',
    description: 'Значок и контекстное меню в системном трее. Входит в ядро Tauri 2 (feature tray-icon), отдельный плагин не нужен.',
    keywords: ['трей', 'системный трей', 'tray', 'иконка в трее', 'меню трея'],
    permissions: ['core:tray:default'], platforms: DESKTOP,
    setup: 'Используйте tauri::tray::TrayIconBuilder в Rust. Убедитесь, что у зависимости tauri включена feature "tray-icon" в Cargo.toml; плагин и npm-пакет не требуются.',
    docsUrl: `${DOCS}/learn/system-tray/`,
  },
  {
    id: 'window', title: 'Окно приложения', name: 'window', category: 'Окно и события', kind: 'tauri-api',
    description: 'Управление окнами: размер, позиция, заголовок, полноэкранный режим, несколько окон.',
    keywords: ['окно', 'window', 'размер', 'позиция', 'заголовок', 'fullscreen'],
    permissions: ['core:window:default'], platforms: ALL_PLATFORMS,
    setup: 'Доступно через встроенный пакет @tauri-apps/api (уже в зависимостях): import { getCurrentWindow } from "@tauri-apps/api/window".',
    docsUrl: `${DOCS}/reference/javascript/api/namespacewindow/`,
  },
  {
    id: 'events', title: 'События приложения', name: 'events', category: 'Окно и события', kind: 'tauri-api',
    description: 'Обмен событиями между Rust и фронтендом: emit, listen, once.',
    keywords: ['события', 'events', 'emit', 'listen', 'шина событий', 'обмен'],
    permissions: ['core:event:default'], platforms: ALL_PLATFORMS,
    setup: 'Доступно через @tauri-apps/api/event: import { emit, listen } from "@tauri-apps/api/event".',
    docsUrl: `${DOCS}/reference/javascript/api/namespaceevent/`,
  },
  {
    id: 'paths', title: 'Пути приложения', name: 'paths', category: 'Файлы', kind: 'tauri-api',
    description: 'Каталоги данных, конфигурации, кэша и ресурсов приложения для всех платформ.',
    keywords: ['пути', 'paths', 'каталог данных', 'appdata', 'конфигурация', 'кэш'],
    permissions: ['core:path:default'], platforms: ALL_PLATFORMS,
    setup: 'Доступно через @tauri-apps/api/path: import { appDataDir, appConfigDir } from "@tauri-apps/api/path".',
    docsUrl: `${DOCS}/reference/javascript/api/namespacepath/`,
  },
  {
    id: 'invoke', title: 'Rust-команды (invoke)', name: 'invoke', category: 'Окно и события', kind: 'tauri-api',
    description: 'Вызов собственных #[tauri::command] из фронтенда через invoke.',
    keywords: ['команды', 'invoke', 'rust', 'ipc', 'tauri command'],
    permissions: ['core:default'], platforms: ALL_PLATFORMS,
    setup: 'Опишите #[tauri::command] в Rust и вызовите invoke("имя", { args }) из @tauri-apps/api/core.',
    docsUrl: `${DOCS}/develop/calling-rust/`,
  },
  {
    id: 'camera', title: 'Камера (WebView)', name: 'camera', category: 'Камера', kind: 'integration',
    description: 'Доступ к камере через веб-API getUserMedia в WebView. Специального плагина Tauri нет; поддержка зависит от WebView и разрешений ОС.',
    keywords: ['камера', 'camera', 'видео', 'фото', 'getusermedia', 'webcam'],
    permissions: [], platforms: ALL_PLATFORMS,
    setup: 'Используйте navigator.mediaDevices.getUserMedia({ video: true }) в коде приложения. На desktop нужны разрешения ОС и поддержка WebView; для мобильного сканирования используйте плагин barcode-scanner. Универсального Tauri-плагина камеры нет.',
    docsUrl: 'https://developer.mozilla.org/ru/docs/Web/API/MediaDevices/getUserMedia',
  },
  {
    id: 'microphone', title: 'Микрофон (WebView)', name: 'microphone', category: 'Микрофон', kind: 'integration',
    description: 'Запись звука через getUserMedia/MediaRecorder в WebView. Требует разрешения ОС и поддержки WebView.',
    keywords: ['микрофон', 'microphone', 'звук', 'аудио', 'запись', 'getusermedia'],
    permissions: [], platforms: ALL_PLATFORMS,
    setup: 'Используйте navigator.mediaDevices.getUserMedia({ audio: true }) и MediaRecorder. На macOS/Windows потребуется разрешение ОС; поведение зависит от системного WebView.',
    docsUrl: 'https://developer.mozilla.org/ru/docs/Web/API/MediaDevices/getUserMedia',
  },
  {
    id: 'bluetooth', title: 'Bluetooth (Web Bluetooth)', name: 'bluetooth', category: 'Bluetooth', kind: 'integration',
    description: 'Web Bluetooth в WebView: поддержка не гарантирована всеми платформами (в частности, зависит от WebView2/WebKit).',
    keywords: ['bluetooth', 'блютуз', 'ble', 'устройства', 'web bluetooth'],
    permissions: [], platforms: ['windows', 'macos', 'linux', 'android'],
    setup: 'Используйте navigator.bluetooth.requestDevice() там, где WebView поддерживает Web Bluetooth. На Linux/WebKitGTK и в некоторых WebView API может отсутствовать; проверяйте наличие navigator.bluetooth.',
    docsUrl: 'https://developer.mozilla.org/ru/docs/Web/API/Web_Bluetooth_API',
  },
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^a-zа-я0-9+#.-]+/i)
    .map((token) => token.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((token) => token.length >= 2);
}

function seedToItem(seed: IntegrationSeed): CatalogItem {
  const tauriPlugin = Boolean(seed.cargoPackage || seed.npmPackage);
  const kind: CatalogItem['kind'] = seed.kind ?? (tauriPlugin ? 'tauri-plugin' : 'tauri-api');
  const integration: TauriIntegrationInfo = {
    id: seed.id,
    cargoPackage: seed.cargoPackage,
    cargoVersion: seed.cargoPackage ? (seed.cargoVersion ?? '2') : undefined,
    cargoFeatures: seed.cargoFeatures,
    npmPackage: seed.npmPackage,
    npmVersion: seed.npmPackage ? (seed.npmVersion ?? '^2') : undefined,
    pluginInit: seed.pluginInit,
    permissions: seed.permissions,
    platforms: seed.platforms,
    setup: seed.setup,
    docsUrl: seed.docsUrl,
    category: seed.category,
  };
  const version = seed.npmPackage ? '2.x' : seed.cargoPackage ? '2.x' : 'Tauri 2';
  return {
    id: `tauri:${seed.id}`,
    name: seed.name,
    title: seed.title,
    description: seed.description,
    kind,
    source: 'tauri',
    version,
    license: tauriPlugin ? 'MIT OR Apache-2.0' : 'MIT OR Apache-2.0',
    homepage: seed.docsUrl,
    repository: seed.cargoPackage ? REPO_PLUGINS : 'https://github.com/tauri-apps/tauri',
    documentation: seed.docsUrl,
    keywords: seed.keywords,
    categories: [seed.category],
    technologies: ['tauri', 'rust', ...(seed.npmPackage ? (['npm', 'typescript'] as const) : [])] as CatalogItem['technologies'],
    raw: {},
    integration,
  };
}

export class TauriProvider implements CatalogProvider {
  readonly id = 'tauri' as const;
  readonly label = 'Tauri 2';
  readonly description = 'Официальные плагины и системные возможности Tauri 2 из документации';
  readonly sections = ['packages', 'integrations'] as CatalogProvider['sections'];
  readonly supportsBrowse = true;

  private readonly items: CatalogItem[] = [...PLUGIN_SEEDS, ...CORE_SEEDS].map(seedToItem);

  constructor(private readonly cache: CatalogCache = catalogCache) {}

  async search(options: ProviderSearchOptions): Promise<ProviderSearchResult> {
    const rawQuery = options.query.trim();
    if (!rawQuery) return { items: this.items, total: this.items.length, hasMore: false };
    const tokens = [...new Set([...tokenize(rawQuery), ...tokenize(options.providerQuery ?? '')])];
    const cacheKey = CatalogCache.searchKey('tauri', rawQuery, 1, 50);
    if (options.offline) {
      const cached = this.cache.get<ProviderSearchResult>(cacheKey, { allowStale: true });
      if (cached) return { ...cached.value, fromCache: true };
    }
    const scored: { item: CatalogItem; score: number }[] = [];
    for (const item of this.items) {
      const title = `${item.title} ${item.name} ${item.description} ${item.keywords.join(' ')} ${item.categories.join(' ')}`.toLowerCase().replace(/ё/g, 'е');
      let score = 0;
      let matched = 0;
      for (const token of tokens) {
        if (!token) continue;
        if (title.includes(token)) {
          matched += 1;
          score += item.title.toLowerCase().includes(token) || item.name === token ? 6 : item.keywords.some((keyword) => keyword.toLowerCase().includes(token)) ? 4 : 2;
        } else if (token.length >= 5) {
          const stem = token.slice(0, Math.max(4, token.length - 2));
          if (title.includes(stem)) {
            matched += 1;
            score += 1;
          }
        }
      }
      if (matched > 0) scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title, 'ru'));
    const result: ProviderSearchResult = { items: scored.map((entry) => entry.item), total: scored.length, hasMore: false };
    this.cache.set(cacheKey, result);
    return result;
  }

  async details(item: CatalogItem, options: { signal?: AbortSignal; offline?: boolean } = {}): Promise<CatalogItemDetails> {
    const integration = item.integration;
    const examples: CatalogItemDetails['examples'] = [];
    if (integration?.npmPackage) {
      examples.push({
        title: 'Установка пакетов',
        code: `cargo add ${integration.cargoPackage ?? ''}${integration.cargoVersion ? `@${integration.cargoVersion}` : ''}\nnpm install ${integration.npmPackage}@${integration.npmVersion ?? '^2'}`.trim(),
      });
    }
    if (integration?.setup) examples.push({ title: 'Подключение', code: integration.setup });
    const details: CatalogItemDetails = {
      ...item,
      versions: integration ? [{ version: item.version }] : [],
      dependencies: [
        ...(integration?.cargoPackage ? [{ name: integration.cargoPackage, version: integration.cargoVersion ?? '2', ecosystem: 'cargo' as const, kind: 'normal' as const }] : []),
        ...(integration?.npmPackage ? [{ name: integration.npmPackage, version: integration.npmVersion ?? '^2', ecosystem: 'npm' as const, kind: 'normal' as const }] : []),
      ],
      examples,
      providerNotes: [
        'Сведения взяты из официальной документации Tauri 2; актуальные версии плагинов проверяются пакетными менеджерами при установке.',
        ...(integration?.platforms.length && integration.platforms.length < 5 ? [`Доступно не на всех платформах: ${integration.platforms.join(', ')}.`] : []),
      ],
    };
    return details;
  }
}

/** Проверяет, является ли элемент интеграцией Tauri. */
export function isTauriIntegrationItem(item: CatalogItem): boolean {
  return item.source === 'tauri' && Boolean(item.integration);
}
