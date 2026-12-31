# Сборка и цифровая подпись

## Как работает менеджер сборки

Сборка запускается из desktop-оболочки Tauri Studio (кнопка «Сборка» или меню «Сборка → Менеджер сборки…»). В браузере запуск команд заблокирован с пояснением: доступны только проверка проекта, диагностика и SHA-256.

1. **Проверка окружения** (`inspect_build_environment`) — Node.js, npm, Cargo, Tauri CLI, для Android: JDK, Android SDK, NDK, для iOS/macOS: Xcode.
2. **Изолированная папка** `%TEMP%/tauri-studio-builds/<slug(identifier)>` (на Linux/macOS — системная временная папка). В неё записывается отдельный Tauri-проект: `src/App.tsx` и `src/runtime.tsx` из генератора, `index.html`, конфигурация Vite и TypeScript, `package.json`, `src-tauri/` с `tauri.conf.json`, `Cargo.toml`, `build.rs` и исходниками. Настройки берутся из текущего проекта: имя, идентификатор, версия, автор, иконка, цель, пользовательский CSS.
3. **Команды** (реальный вывод пишется в журнал, код возврата проверяется):
   - `cargo tauri icon app-icon.png`;
   - `npm install --no-audit --no-fund`;
   - для Android при отсутствии `src-tauri/gen/android` — `cargo tauri android init`;
   - `cargo tauri build --bundles <формат>` для Windows (nsis/msi), macOS (app/dmg), Linux (deb/rpm/appimage);
   - `cargo tauri android build --apk` или `--aab`;
   - `cargo tauri ios build`.
4. **Результат.** Сборка считается успешной только при коде возврата 0 и наличии файлов в каталоге артефактов (`src-tauri/target/<profile>/bundle`, `src-tauri/gen/android/app/build/outputs`, `src-tauri/gen/apple`). Иначе показывается реальный код возврата и журнал.
5. **Очистка** удаляет `src-tauri/target`, `dist` и `src-tauri/gen` в папке сборки. История последних сборок (до 12 записей, журнал до 8000 символов) хранится в `localStorage` IDE.

Если хост не совпадает с целевой ОС, сборка отклоняется с объяснением: Windows-пакет собирается на Windows, macOS — на macOS, Linux — на Linux. Для остальных целей используйте CI runner соответствующей ОС.

## Ограничения платформ

- **Windows:** Visual Studio Build Tools с workload «Разработка классических приложений на C++», WebView2 Runtime; для MSI — WiX Toolset.
- **macOS:** Xcode и Command Line Tools; для распространения вне App Store — Developer ID и notarization.
- **Linux:** GTK3/WebKitGTK development-пакеты, pkg-config, build-essential, librsvg и зависимости выбранного формата (DEB/RPM/AppImage).
- **Android:** Android Studio, SDK Platform, Build-Tools, NDK, JDK 17+; переменные `ANDROID_HOME` (или `ANDROID_SDK_ROOT`) и `NDK_HOME`/`ANDROID_NDK_HOME` (либо NDK внутри Android SDK).
- **iOS:** только macOS с Xcode, iOS SDK, Apple Developer Team, provisioning profile и сертификат подписи.

### iOS и IPA

`cargo tauri ios build` компилирует iOS-приложение. Tauri Studio **не имитирует IPA**: если файл `.ipa` не появился в каталоге результатов, в журнал и заметки сборки добавляется инструкция открыть `src-tauri/gen/apple` в Xcode и выполнить Archive → Distribute App. Экспорт IPA на Windows/Linux невозможен.

## Сертификаты и ключи

Tauri Studio не выпускает сертификаты, не генерирует приватные ключи и не может подтвердить владение сертификатом. Пользователь предоставляет собственные материалы. Метаданные профилей хранятся в `localStorage` IDE (`tauri-studio.signing-profiles.v1`, активные — `tauri-studio.signing-active.v1`); **пароли хранятся только в памяти** до конца сеанса и не записываются ни в проект, ни в localStorage. Кнопка «Проверить подпись» (`verify_signing_setup`) проверяет наличие инструментов и файлов, а не подлинность сертификата.

- **Windows:** thumbprint сертификата Code Signing (40 hex-символов). В сгенерированную конфигурацию записываются `bundle.windows.certificateThumbprint`, `digestAlgorithm = sha256` и timestamp URL; сертификат должен быть установлен в хранилище Windows.
- **macOS:** signing identity и (необязательно) Apple ID, app-specific password, Team ID (10 символов). В окружение процесса сборки передаются `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`; сертификат Developer ID Application / Apple Distribution должен быть установлен в Keychain.
- **iOS:** те же поля, что для macOS; identity — Apple Distribution / Apple Development.
- **Android:** путь к собственному JKS/keystore, alias и пароли. Передаются как `TAURI_ANDROID_KEYSTORE`, `TAURI_ANDROID_KEYSTORE_PASSWORD`, `TAURI_ANDROID_KEY_ALIAS`, `TAURI_ANDROID_KEY_PASSWORD`.
- **Tauri updater:** отдельный ключ подписи updater через `TAURI_SIGNING_PRIVATE_KEY` и `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` — это не то же самое, что подпись установщика.

Не передавайте приватные ключи в чат, не добавляйте их в Git и не храните пароли в исходном коде. В CI используйте secret store. Успешная компиляция не означает, что пакет подписан или прошёл notarization.
