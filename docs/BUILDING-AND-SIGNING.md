# Сборка и цифровая подпись

## Платформы сборки и подписи проектов

Tauri Studio 0.2.0 поддерживает цели **Windows, Linux, Android, macOS и iOS**. Ограничение до 2032 года относится только к самому приложению Tauri Studio: его собственные сборки и релизы (`.github/workflows/build.yml` и `.github/workflows/release.yml`) выходят только для Linux x64 и Windows x64. Сборка и подпись **проектов** под macOS и iOS при этом включены в интерфейсе и в Rust-командах.

macOS-пакеты (APP/DMG/PKG) собираются только на хосте macOS, iOS (IPA) — только на macOS с Xcode и iOS SDK. При несовпадении хоста `inspect_build_environment`, `verify_signing_setup` и `run_platform_build` возвращают понятную ошибку с требованием подходящей ОС.

## Как работает менеджер сборки

Сборка запускается из desktop-оболочки Tauri Studio (кнопка «Сборка» или меню «Сборка → Менеджер сборки…»). В браузере запуск команд заблокирован с пояснением: доступны только проверка проекта, диагностика и SHA-256.

1. **Проверка окружения** (`inspect_build_environment`) — Node.js, npm, Cargo, Tauri CLI; для Android — JDK, Android SDK, NDK. Для macOS проверяются Xcode Command Line Tools и codesign, для iOS — хост macOS, Xcode и iOS SDK; при несовпадении хоста выдаётся понятное сообщение.
2. **Изолированная папка** `%TEMP%/tauri-studio-builds/<slug(identifier)>` (на Linux — системная временная папка). В неё записывается отдельный Tauri-проект: `src/App.tsx` и `src/runtime.tsx` из генератора, `index.html`, конфигурация Vite и TypeScript, `package.json`, `src/main.tsx` (импорт приложения, стилей и импорты побочного действия npm-пакетов), `src-tauri/` с `tauri.conf.json`, `Cargo.toml`, `build.rs` и исходниками. Настройки берутся из текущего проекта: имя, идентификатор, версия, автор, иконка, цель, пользовательский CSS.

   **npm-пакеты.** В `package.json` попадают ядро (`react`, `react-dom`, `@tauri-apps/api`), пакеты подключённых библиотек (манифест расширения, поле `npmPackages`) и пользовательские пакеты из центра проектов. Разрешены только имена пакетов реестра и диапазоны версий npm; файловые пути, git-URL, `..`, кавычки и символы оболочки отклоняются на стороне интерфейса и повторно проверяются в Rust. Конфликт версии или пути импорта с ядром/другим пакетом блокирует сборку до исправления. Импорты в `src/main.tsx` имеют вид `import '<specifier>';` и подходят для CSS и глобальных библиотек; произвольный код приложения не генерируется, а предпросмотр Studio npm-пакеты не загружает.
3. **Команды** (реальный вывод пишется в журнал, код возврата проверяется):
   - `cargo tauri icon app-icon.png`;
   - `npm install --no-audit --no-fund`;
   - для Android при отсутствии `src-tauri/gen/android` — `cargo tauri android init`;
   - `cargo tauri build --bundles <формат>` для Windows (nsis/msi), Linux (deb/rpm/appimage) и macOS (app/dmg/pkg);
   - `cargo tauri android build --apk` или `--aab`;
   - `cargo tauri ios build` для iOS.
4. **Результат.** Сборка считается успешной только при коде возврата 0 и наличии файлов в каталоге артефактов (`src-tauri/target/<profile>/bundle`, `src-tauri/gen/android/app/build/outputs`). Иначе показывается реальный код возврата и журнал.
5. **Очистка** удаляет `src-tauri/target`, `dist` и `src-tauri/gen` в папке сборки. История сборок (по умолчанию до 12 записей, журнал до 8000 символов; лимиты меняются в настройках раздела «Сборка») хранится в `localStorage` IDE.

Если хост не совпадает с целевой ОС, сборка отклоняется с объяснением: Windows-пакет собирается на Windows, macOS — на macOS, iOS — на macOS с Xcode, Android — на хосте с Android SDK/NDK/JDK, Linux — на Linux.

### Настройки сборки

В разделе «Сборка» (7 параметров): лимит истории, лимит журнала, очистка перед сборкой по умолчанию, debug-сборка по умолчанию, автопроверка окружения при открытии менеджера (только desktop-оболочка), автопрокрутка журнала, подтверждение очистки истории.

## Умная установка окружения

В менеджере сборки рядом с «Проверить окружение» находится кнопка **«Умная установка»**. Она вызывает Rust-команду `plan_environment_install(target)`, которая заново проверяет окружение и строит план из реальных шагов: автоматических и только ручных.

- **Linux:** системные пакеты через `apt-get`, `dnf`, `pacman` или `zypper` (права root, `pkexec` или `sudo` без пароля), Rust через `rustup`, Tauri CLI через `cargo install tauri-cli --version ^2 --locked`. Android SDK/NDK и несовпадение хоста остаются ручными шагами.
- **Windows:** `winget` для Node.js LTS, Temurin JDK 17, Android Platform Tools, rustup, Visual Studio Build Tools с workload C++ и WebView2; Tauri CLI через `cargo install`. Для `winget` нужен UAC.
- **macOS:** недостающие пакеты через `brew`, Rust через скрипт `rustup`, Tauri CLI через `cargo install`. Xcode/Command Line Tools и iOS SDK устанавливаются вручную.

План показывается до запуска: для каждого автоматического шага видна команда, для ручного — пояснение. Кнопка «Установить недостающее» после подтверждения вызывает `install_environment_dependencies(target)`, выполняет шаги по порядку, пишет реальный журнал, затем повторно проверяет окружение и возвращает `success`, `log`, `executed`, `failed`, `remaining`, `notes`. Пароль администратора Studio не запрашивает и не сохраняет: при нехватке прав шаг завершается ошибкой с понятным текстом. В браузерной версии умная установка недоступна и честно сообщает об этом.

## Требования платформ

- **Windows:** Visual Studio Build Tools с workload «Разработка классических приложений на C++», WebView2 Runtime; для MSI — WiX Toolset. Подпись — сертификат Code Signing в хранилище Windows.
- **Linux:** GTK3/WebKitGTK development-пакеты, pkg-config, build-essential, librsvg и зависимости выбранного формата (DEB/RPM/AppImage). Подпись пакетов в менеджере подписей не настраивается.
- **Android:** Android Studio, SDK Platform, Build-Tools, NDK, JDK 17+ (включая `keytool` в PATH); переменные `ANDROID_HOME` (или `ANDROID_SDK_ROOT`) и `NDK_HOME`/`ANDROID_NDK_HOME` (либо NDK внутри Android SDK). Для релиза в Google Play нужен постоянный ключ подписи.
- **macOS:** хост macOS, Xcode и Command Line Tools; для распространения вне App Store — Developer ID Application сертификат в связке ключей и при необходимости notarization (Apple ID и app-specific password).
- **iOS:** хост macOS, полная установка Xcode с iOS SDK, Apple Distribution сертификат и provisioning profile; IPA можно экспортировать через Xcode Organizer (Archive → Distribute App).

## Постоянная подпись Android

Чтобы обновления приложения принимались с той же подписью, ключ Android должен оставаться неизменным от релиза к релизу. В менеджере подписей:

1. Создайте профиль **Android**.
2. Нажмите **«Сделать постоянным»**, при необходимости укажите alias (по умолчанию берётся из настройки «Alias постоянного ключа», `tauri-studio-release`), затем **«Создать постоянный ключ»**.
3. Tauri Studio вызывает Rust-команду `ensure_permanent_android_key`: она через `keytool` выпускает ключ RSA 4096 в хранилище PKCS12 и кладёт его в папку данных приложения:
   - keystore: `<app_data_dir>/signing/<profile-id>.jks`;
   - пароль, alias, отпечаток и время создания: `<app_data_dir>/signing/<profile-id>.secrets.json` с правами `0600` на Unix.
4. Пароль генерируется случайно (44 символа) и известен только Tauri Studio. Он не попадает в проект, `localStorage`, git или сгенерированные файлы.
5. Профиль становится активным для Android (при включённой настройке «Автовыбор нового профиля»). При каждой сборке менеджер сборки вызывает `load_permanent_android_key`, подставляет путь, alias и пароль в переменные `TAURI_ANDROID_KEYSTORE`, `TAURI_ANDROID_KEYSTORE_PASSWORD`, `TAURI_ANDROID_KEY_ALIAS`, `TAURI_ANDROID_KEY_PASSWORD`. Если сохранённого ключа нет, сборка останавливается с понятным сообщением.
6. Кнопка **«Загрузить постоянный ключ»** / **«Проверить и перезагрузить ключ из хранилища»** перечитывает файлы и обновляет метаданные профиля (полезно после переустановки или переноса папки данных).

Поведение регулируется настройками раздела «Подпись»: автозагрузка постоянного ключа перед сборкой, предупреждение об отсутствии профиля, блокировка полей постоянного ключа, alias по умолчанию, срок действия ключа (5–30 лет), автовыбор нового профиля, подтверждение удаления профиля.

**Важно:**

- Существующий keystore Tauri Studio не перезаписывает: если файл `<id>.jks` есть, а `secrets.json` потерян, команда вернёт ошибку и предложит восстановить файл из резервной копии или создать другой профиль (новый ключ).
- Удаление профиля не удаляет файлы keystore из папки данных, но новый профиль получит новый идентификатор и создаст **другой** ключ. Обновления уже опубликованного приложения с ним не совпадут.
- Сделайте резервную копию `<id>.jks` и `<id>.secrets.json` и храните её в защищённом месте. Без них восстановить подпись невозможно.
- Файл `secrets.json` не шифруется средствами ОС: он защищён правами файла `0600` и вашей учётной записью. Это локальное хранилище Tauri Studio, а не облако и не репозиторий.
- Кнопка «Забыть пароли» стирает пароль постоянного ключа только из оперативной памяти; при следующей сборке он снова загрузится из `secrets.json`.
- Отпечаток SHA-256 показывается в карточке ключа; сверяйте его в Google Play Console при загрузке обновлений.
- Постоянный ключ Android и ключ подписи обновлений Tauri — разные сущности. Постоянный ключ подписывает APK/AAB, а ключ updater (`TAURI_SIGNING_PRIVATE_KEY` в секретах GitHub) подписывает пакеты обновлений и `latest.json` для настольных версий Windows и Linux; подробности — в [`UPDATES.md`](UPDATES.md).

## Обычные профили подписи

Tauri Studio не выпускает сертификаты для Windows и не импортирует чужие keystore. Для обычных профилей пользователь предоставляет собственные материалы. Метаданные профилей хранятся в `localStorage` IDE (`tauri-studio.signing-profiles.v1`, активные — `tauri-studio.signing-active.v1`); **пароли обычных профилей хранятся только в памяти** до конца сеанса и не записываются ни в проект, ни в `localStorage`. Кнопка «Проверить подпись» (`verify_signing_setup`) проверяет наличие инструментов и файлов, а не подлинность сертификата.

- **Windows:** thumbprint сертификата Code Signing (40 hex-символов). В сгенерированную конфигурацию записываются `bundle.windows.certificateThumbprint`, `digestAlgorithm = sha256` и timestamp URL; сертификат должен быть установлен в хранилище Windows (CurrentUser\My или LocalMachine\My).
- **Android (обычный профиль):** путь к собственному JKS/keystore, alias и пароли. Передаются как `TAURI_ANDROID_KEYSTORE`, `TAURI_ANDROID_KEYSTORE_PASSWORD`, `TAURI_ANDROID_KEY_ALIAS`, `TAURI_ANDROID_KEY_PASSWORD`. Без своего ключа Tauri CLI подписывает APK/AAB отладочным ключом — такой файл не подходит для публикации.
- **macOS / iOS:** signing identity (Developer ID Application для macOS или Apple Distribution для iOS), Apple Team ID (10 символов), Apple ID и app-specific password для notarization/авто-подписи. Данные передаются команде сборки через `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`; identity также записывается в `bundle.macOS.signingIdentity`. Проверка профиля через `security find-identity` доступна только на macOS.

Не передавайте приватные ключи в чат, не добавляйте их в Git и не храните пароли в исходном коде. В CI используйте secret store. Успешная компиляция не означает, что пакет подписан.
