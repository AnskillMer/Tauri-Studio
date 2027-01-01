#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! Native backend of Tauri Studio 0.2.2.
//!
//! Commands:
//! * `read_text_file` / `write_text_file` — project files for the save/open flow.
//! * `project_sha256` — integrity hash of the project JSON.
//! * `inspect_build_environment` — real toolchain checks for a target platform.
//! * `run_platform_build` — generates a standalone Tauri 2 project from the
//!   current visual project and runs the real Tauri CLI build commands.
//! * `verify_signing_setup` — checks that the user's own signing material is
//!   reachable.
//! * `ensure_permanent_android_key` / `load_permanent_android_key` — one
//!   permanent Android upload key generated once in the app data folder and
//!   reused for every release, so updates keep the same signature.
//!
//! The Tauri Studio app itself is not released for macOS/iOS until 2032, but
//! generated projects can be built and signed for `macos` and `ios` targets
//! on a compatible host (macOS for macOS, macOS with Xcode for iOS).

use serde::{Deserialize, Serialize};
use tauri::Manager;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::time::Instant;

mod catalog;

const MAX_TEXT_FILE_BYTES: u64 = 64 * 1024 * 1024;
const MAX_ARTIFACTS: usize = 80;
const MAX_ARTIFACT_SCAN_DEPTH: usize = 9;

/* -------------------------------------------------------------------------- */
/*  Shared types                                                              */
/* -------------------------------------------------------------------------- */

#[derive(Serialize)]
struct Check {
    name: String,
    available: bool,
    detail: String,
}

#[derive(Serialize)]
struct EnvironmentReport {
    host: String,
    checks: Vec<Check>,
    guidance: Vec<String>,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct BuildSigning {
    windows_thumbprint: Option<String>,
    macos_identity: Option<String>,
    apple_id: Option<String>,
    apple_password: Option<String>,
    apple_team_id: Option<String>,
    android_keystore: Option<String>,
    android_keystore_password: Option<String>,
    android_key_alias: Option<String>,
    android_key_password: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BuildFile {
    path: String,
    contents: String,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct NpmDependency {
    name: String,
    version: String,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct CargoDependency {
    name: String,
    #[serde(default)]
    version: String,
    #[serde(default)]
    features: Vec<String>,
    #[serde(default)]
    permissions: Vec<String>,
    #[serde(default)]
    plugin_init: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BuildRequest {
    target: String,
    format: String,
    project_name: String,
    identifier: String,
    app_version: String,
    #[serde(default)]
    author: String,
    #[serde(default)]
    description: String,
    window_width: u32,
    window_height: u32,
    #[serde(default)]
    debug: bool,
    #[serde(default)]
    clean: bool,
    files: Vec<BuildFile>,
    #[serde(default)]
    npm_dependencies: Vec<NpmDependency>,
    #[serde(default)]
    npm_imports: Vec<String>,
    #[serde(default)]
    cargo_dependencies: Vec<CargoDependency>,
    signing: Option<BuildSigning>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Artifact {
    name: String,
    path: String,
    relative: String,
    size_bytes: u64,
    is_directory: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BuildResult {
    success: bool,
    exit_code: Option<i32>,
    log: String,
    project_dir: String,
    artifacts_dir: String,
    artifacts: Vec<Artifact>,
    notes: Vec<String>,
    duration_ms: u64,
    target: String,
    format: String,
    incremental: bool,
}

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct SigningCheck {
    windows_thumbprint: Option<String>,
    macos_identity: Option<String>,
    android_keystore: Option<String>,
    android_keystore_password: Option<String>,
    android_key_alias: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SigningCheckResult {
    ok: bool,
    detail: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PermanentAndroidKey {
    keystore: String,
    alias: String,
    password: String,
    fingerprint: String,
    created: bool,
    created_at: u64,
}

/* -------------------------------------------------------------------------- */
/*  File commands                                                             */
/* -------------------------------------------------------------------------- */

#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if path.trim().is_empty() {
        return Err("Не указан путь для сохранения файла.".into());
    }
    if let Some(parent) = target.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent).map_err(|e| format!("Не удалось создать папку {}: {e}", parent.display()))?;
        }
    }
    std::fs::write(&target, contents).map_err(|e| format!("Не удалось записать файл {}: {e}", target.display()))
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    let target = PathBuf::from(&path);
    let meta = std::fs::metadata(&target).map_err(|e| format!("Не удалось открыть файл {}: {e}", target.display()))?;
    if !meta.is_file() {
        return Err("Выбранный путь не является файлом.".into());
    }
    if meta.len() > MAX_TEXT_FILE_BYTES {
        return Err("Файл больше 64 МБ — такой проект слишком велик для текстового редактора Tauri Studio.".into());
    }
    std::fs::read_to_string(&target).map_err(|e| format!("Не удалось прочитать файл {}: {e}", target.display()))
}

#[tauri::command]
fn list_project_folder(folder: String) -> Result<Vec<String>, String> {
    if folder.trim().is_empty() {
        return Err("Не указана папка проекта.".into());
    }
    let dir = PathBuf::from(&folder);
    let meta = std::fs::metadata(&dir).map_err(|e| format!("Не удалось открыть папку {}: {e}", dir.display()))?;
    if !meta.is_dir() {
        return Err("Выбранный путь не является папкой.".into());
    }
    let mut names: Vec<String> = Vec::new();
    for entry in std::fs::read_dir(&dir).map_err(|e| format!("Не удалось прочитать папку {}: {e}", dir.display()))? {
        let entry = entry.map_err(|e| format!("Не удалось прочитать содержимое папки: {e}"))?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if let Some(name) = path.file_name().and_then(|value| value.to_str()) {
            if name.to_ascii_lowercase().ends_with(".tauri-studio.json") {
                names.push(name.to_string());
            }
        }
    }
    names.sort();
    Ok(names)
}

#[tauri::command]
fn create_project_folder(parent: String, name: String) -> Result<String, String> {
    if parent.trim().is_empty() {
        return Err("Не указана папка, в которой создать проект.".into());
    }
    let clean = name.trim();
    if clean.is_empty() {
        return Err("Укажите название папки проекта.".into());
    }
    if clean == "." || clean == ".." || clean.contains('/') || clean.contains('\\') || clean.chars().any(|c| c.is_control()) {
        return Err("Название папки не должно содержать разделители пути и управляющие символы.".into());
    }
    if clean.chars().count() > 80 {
        return Err("Название папки длиннее 80 символов.".into());
    }
    let parent_dir = PathBuf::from(&parent);
    let parent_meta = std::fs::metadata(&parent_dir).map_err(|e| format!("Не удалось открыть папку {}: {e}", parent_dir.display()))?;
    if !parent_meta.is_dir() {
        return Err("Родительский путь не является папкой.".into());
    }
    let target = parent_dir.join(clean);
    if target.exists() {
        let meta = std::fs::metadata(&target).map_err(|e| format!("Не удалось проверить {}: {e}", target.display()))?;
        if !meta.is_dir() {
            return Err(format!("По пути {} уже есть файл с таким именем.", target.display()));
        }
        let mut entries = std::fs::read_dir(&target).map_err(|e| format!("Не удалось прочитать папку {}: {e}", target.display()))?;
        if entries.next().is_some() {
            return Err(format!(
                "Папка {} уже существует и не пуста. Выберите другое название или откройте её как папку проекта.",
                target.display()
            ));
        }
    }
    std::fs::create_dir_all(&target).map_err(|e| format!("Не удалось создать папку {}: {e}", target.display()))?;
    Ok(target.to_string_lossy().into_owned())
}

#[tauri::command]
fn project_sha256(contents: String) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(contents.as_bytes());
    format!("{:x}", digest)
}

/* -------------------------------------------------------------------------- */
/*  Environment inspection                                                    */
/* -------------------------------------------------------------------------- */

fn host_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    }
}

fn run_capture(program: &str, args: &[&str]) -> Result<(bool, String), std::io::Error> {
    let output = Command::new(program).args(args).output()?;
    let mut text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if text.is_empty() {
        text = stderr;
    } else if !stderr.is_empty() {
        text.push('\n');
        text.push_str(&stderr);
    }
    Ok((output.status.success(), text))
}

fn command_exists(program: &str, args: &[&str]) -> bool {
    run_capture(program, args).map(|(ok, _)| ok).unwrap_or(false)
}

fn first_line(text: &str) -> String {
    text.lines()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .unwrap_or("")
        .chars()
        .take(160)
        .collect()
}

fn tool_check(name: &str, program: &str, args: &[&str], purpose: &str) -> Check {
    match run_capture(program, args) {
        Ok((true, text)) => Check {
            name: name.into(),
            available: true,
            detail: format!("{} · {}", first_line(&text), purpose),
        },
        Ok((false, text)) => Check {
            name: name.into(),
            available: false,
            detail: format!("Команда `{program}` вернула ошибку: {}. {}", first_line(&text), purpose),
        },
        Err(_) => Check {
            name: name.into(),
            available: false,
            detail: format!("`{program}` не найден в PATH. {purpose}"),
        },
    }
}

fn env_path_check(name: &str, vars: &[&str], purpose: &str) -> (Check, Option<PathBuf>) {
    for var in vars {
        if let Ok(value) = std::env::var(var) {
            let trimmed = value.trim().to_string();
            if trimmed.is_empty() {
                continue;
            }
            let path = PathBuf::from(&trimmed);
            if path.exists() {
                return (
                    Check {
                        name: name.into(),
                        available: true,
                        detail: format!("{var}={trimmed}. {purpose}"),
                    },
                    Some(path),
                );
            }
            return (
                Check {
                    name: name.into(),
                    available: false,
                    detail: format!("{var}={trimmed}, но папка не существует. {purpose}"),
                },
                None,
            );
        }
    }
    (
        Check {
            name: name.into(),
            available: false,
            detail: format!("Переменная {} не задана. {purpose}", vars.join(" / ")),
        },
        None,
    )
}

fn inspect_environment(target: &str) -> EnvironmentReport {
    let mut checks = vec![
        tool_check("Node.js", "node", &["--version"], "Среда выполнения для Vite и сборки frontend."),
        tool_check("npm", "npm", &["--version"], "Установка зависимостей сгенерированного приложения."),
        tool_check("Rust / Cargo", "cargo", &["--version"], "Компиляция нативного приложения Tauri."),
        tool_check("rustc", "rustc", &["--version"], "Компилятор Rust."),
        tool_check("Tauri CLI", "cargo", &["tauri", "--version"], "Нужна команда `cargo tauri` (cargo install tauri-cli --version '^2')."),
    ];
    let mut guidance: Vec<String> = Vec::new();

    match target {
        "android" => {
            let (sdk_check, sdk_path) = env_path_check(
                "Android SDK",
                &["ANDROID_HOME", "ANDROID_SDK_ROOT"],
                "Укажите путь к Android SDK.",
            );
            checks.push(sdk_check);
            checks.push(tool_check("Java (JDK)", "java", &["-version"], "JDK, совместимый с Android Gradle Plugin."));
            let ndk_from_env = std::env::var("NDK_HOME").ok().filter(|v| !v.trim().is_empty())
                .or_else(|| std::env::var("ANDROID_NDK_HOME").ok().filter(|v| !v.trim().is_empty()));
            if let Some(ndk) = ndk_from_env {
                let exists = PathBuf::from(&ndk).exists();
                checks.push(Check {
                    name: "Android NDK".into(),
                    available: exists,
                    detail: if exists {
                        format!("NDK_HOME={ndk}. Установите NDK через Android SDK Manager. ")
                    } else {
                        format!("NDK_HOME={ndk}, но папка не существует.")
                    },
                });
            } else {
                // Tauri's Android Gradle build can pick the NDK bundled with the SDK;
                // report whether the SDK contains an ndk/ directory.
                let bundled = sdk_path.as_ref().map(|sdk| sdk.join("ndk").is_dir()).unwrap_or(false);
                checks.push(Check {
                    name: "Android NDK".into(),
                    available: bundled,
                    detail: if bundled {
                        "Папка ndk найдена внутри Android SDK. Убедитесь, что установлена версия NDK, совместимая с текущим Tauri.".into()
                    } else {
                        "NDK_HOME / ANDROID_NDK_HOME не заданы, а папка ndk внутри Android SDK не найдена. Установите NDK через Android SDK Manager.".into()
                    },
                });
            }
            checks.push(tool_check("adb", "adb", &["version"], "Необязательно: отладка и установка APK на устройство."));
            guidance.push("Установите Android Studio, Android SDK Platform, Build-Tools, NDK и JDK 17+; задайте ANDROID_HOME (или ANDROID_SDK_ROOT) и NDK_HOME.".into());
            guidance.push("Tauri Studio при первой сборке выполнит `cargo tauri android init` в папке сборки автоматически. Для подписи release-сборки укажите собственный keystore в менеджере подписей.".into());
        }
        "ios" => {
            if cfg!(target_os = "macos") {
                checks.push(Check { name: "macOS host".into(), available: true, detail: format!("Текущая ОС: macOS. Сборка iOS доступна только на macOS.") });
            } else {
                checks.push(Check { name: "macOS host".into(), available: false, detail: format!("Текущая ОС: {}. Сборка iOS возможна только на macOS с Xcode.", host_name()) });
            }
            checks.push(tool_check("Xcode", "xcodebuild", &["-version"], "Полная установка Xcode и Command Line Tools."));
            checks.push(tool_check("iOS SDK", "xcrun", &["--sdk", "iphoneos", "--show-sdk-path"], "Установленный iOS SDK."));
            guidance.push("Для iOS нужны macOS, Xcode, iOS SDK, действующий сертификат Apple Distribution и provisioning profile.".into());
            guidance.push("Tauri CLI компилирует и подписывает приложение. Экспорт IPA в App Store Connect / TestFlight / Ad Hoc выполняется через Xcode Organizer (Archive → Distribute App); если IPA не появился в каталоге результатов, откройте созданный Xcode-проект и завершите экспорт там.".into());
        }
        "windows" | "macos" | "linux" => {
            let matches = target == host_name();
            checks.push(Check {
                name: "Совпадение host/target".into(),
                available: matches,
                detail: format!("Текущая ОС: {}; запрошенная цель: {}. {}", host_name(), target, if matches { "Сборка может выполняться локально." } else { "Desktop-пакеты собираются только на целевой ОС — используйте соответствующую машину или CI runner." }),
            });
            if target == "windows" {
                let msvc_env = std::env::var("VCINSTALLDIR").is_ok() || std::env::var("VisualStudioVersion").is_ok();
                let cl = command_exists("where", &["cl.exe"]);
                checks.push(Check {
                    name: "MSVC Build Tools".into(),
                    available: msvc_env || cl,
                    detail: if msvc_env { "Обнаружены переменные среды Visual Studio (VCINSTALLDIR / VisualStudioVersion).".into() } else if cl { "cl.exe найден в PATH (окружение разработчика Visual Studio запущено).".into() } else { "Не найдены Visual Studio Build Tools с workload «Разработка классических приложений на C++» (проверялись переменные среды и cl.exe в PATH).".into() },
                });
                if cfg!(target_os = "windows") {
                    let webview2 = run_capture(
                        "reg",
                        &["query", r"HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}", "/v", "pv"],
                    )
                    .map(|(ok, text)| ok || text.contains("pv"))
                    .unwrap_or(false);
                    checks.push(Check {
                        name: "WebView2 Runtime".into(),
                        available: webview2,
                        detail: if webview2 { "WebView2 Runtime установлен (запись найдена в реестре).".into() } else { "Запись WebView2 Runtime в реестре не найдена. Установите Microsoft Edge WebView2 Runtime.".into() },
                    });
                }
                guidance.push("Для Windows установите Visual Studio Build Tools с workload «Разработка классических приложений на C++», WebView2 Runtime и Rust MSVC toolchain.".into());
                guidance.push("MSI и NSIS EXE собираются командой `cargo tauri build --bundles msi` / `nsis`. Для подписи укажите thumbprint собственного сертификата Code Signing из хранилища Windows.".into());
            }
            if target == "macos" {
                checks.push(tool_check("Xcode Command Line Tools", "xcodebuild", &["-version"], "Xcode и macOS SDK."));
                checks.push(tool_check("codesign", "codesign", &["--version"], "Подпись приложения (если используется собственный сертификат)."));
                guidance.push("Для macOS установите Xcode и Command Line Tools. Для распространения вне App Store подпишите приложение своим Developer ID Application сертификатом и при необходимости выполните notarization.".into());
                guidance.push("APP, DMG и PKG собираются командами `cargo tauri build --bundles app` / `dmg` / `pkg`. Формат PKG требует настроенного бандлера `pkg` и macOS-инструментов.".into());
            }
            if target == "linux" {
                checks.push(tool_check("pkg-config", "pkg-config", &["--version"], "Поиск системных библиотек при компиляции."));
                checks.push(Check {
                    name: "WebKitGTK 4.1".into(),
                    available: command_exists("pkg-config", &["--exists", "webkit2gtk-4.1"]),
                    detail: "Системный пакет webkit2gtk-4.1 (или webkit2gtk-4.0 для старых дистрибутивов).".into(),
                });
                checks.push(Check {
                    name: "GTK 3".into(),
                    available: command_exists("pkg-config", &["--exists", "gtk+-3.0"]),
                    detail: "Системный пакет libgtk-3-dev.".into(),
                });
                checks.push(tool_check("dpkg-deb", "dpkg-deb", &["--version"], "Сборка формата DEB."));
                checks.push(tool_check("rpmbuild", "rpmbuild", &["--version"], "Сборка формата RPM."));
                guidance.push("На Linux установите системные пакеты: libwebkit2gtk-4.1-dev, build-essential, curl, wget, file, libxdo-dev, libssl-dev, libayatana-appindicator3-dev, librsvg2-dev, а также patchelf.".into());
                guidance.push("AppImage собирается Tauri CLI автоматически (инструмент AppImage загружается CLI при необходимости). Для RPM нужен пакет rpm-build.".into());
            }
            if !matches {
                guidance.push("Tauri desktop bundle собирается на соответствующей целевой ОС. Используйте Windows для Windows, macOS для macOS и Linux для Linux либо настройте CI runner нужной ОС.".into());
            }
        }
        _ => {
            checks.push(Check { name: "Целевая платформа".into(), available: false, detail: format!("Неизвестная цель «{target}».") });
        }
    }

    if checks.iter().any(|check| !check.available) {
        guidance.push("Отсутствующие инструменты можно установить кнопкой «Умная установка» (для этого нужны права администратора/polkit или UAC) либо вручную; после установки перезапустите терминал/IDE при необходимости и повторите проверку.".into());
    }
    if target == "android" || target == "ios" {
        guidance.push("Мобильные цели также требуют Rust-таргеты для мобильных платформ; `cargo tauri android init` / `cargo tauri ios init` подскажут, какие `rustup target add` выполнить, если их нет.".into());
    }
    EnvironmentReport { host: host_name().into(), checks, guidance }
}

#[tauri::command]
async fn inspect_build_environment(target: String) -> Result<EnvironmentReport, String> {
    tauri::async_runtime::spawn_blocking(move || inspect_environment(&target))
        .await
        .map_err(|e| format!("Не удалось выполнить проверку окружения: {e}"))
}

/* -------------------------------------------------------------------------- */
/*  Smart environment installation                                            */
/* -------------------------------------------------------------------------- */

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct InstallStep {
    id: String,
    title: String,
    description: String,
    command: String,
    available: bool,
    reason: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallPlan {
    target: String,
    host: String,
    missing: Vec<String>,
    steps: Vec<InstallStep>,
    note: String,
}

struct StepCommand {
    program: String,
    args: Vec<String>,
}

struct PlannedStep {
    id: String,
    title: String,
    description: String,
    commands: Vec<StepCommand>,
    available: bool,
    reason: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallResult {
    success: bool,
    log: String,
    executed: Vec<String>,
    failed: Vec<String>,
    remaining: EnvironmentReport,
    notes: Vec<String>,
}

fn valid_build_target(target: &str) -> bool {
    matches!(target, "windows" | "macos" | "linux" | "android" | "ios")
}

fn missing_check_names(report: &EnvironmentReport) -> Vec<String> {
    report.checks.iter().filter(|check| !check.available).map(|check| check.name.clone()).collect()
}

fn missing_any(missing: &[String], names: &[&str]) -> bool {
    names.iter().any(|name| missing.iter().any(|item| item == name))
}

fn simple_command(program: &str, args: &[&str]) -> StepCommand {
    StepCommand {
        program: program.into(),
        args: args.iter().map(|arg| arg.to_string()).collect(),
    }
}

fn display_command(command: &StepCommand) -> String {
    let mut parts = vec![command.program.clone()];
    for arg in &command.args {
        if arg.chars().any(|c| c.is_whitespace() || c == '"' || c == '\'') {
            parts.push(format!("{:?}", arg));
        } else {
            parts.push(arg.clone());
        }
    }
    parts.join(" ")
}

fn display_commands(commands: &[StepCommand]) -> String {
    commands.iter().map(display_command).collect::<Vec<_>>().join(" && ")
}

#[derive(Clone, Copy)]
enum LinuxPackageManager {
    Apt,
    Dnf,
    Pacman,
    Zypper,
}

fn detect_linux_package_manager() -> Option<LinuxPackageManager> {
    let candidates: [(&str, LinuxPackageManager); 4] = [
        ("apt-get", LinuxPackageManager::Apt),
        ("dnf", LinuxPackageManager::Dnf),
        ("pacman", LinuxPackageManager::Pacman),
        ("zypper", LinuxPackageManager::Zypper),
    ];
    for (program, manager) in candidates {
        if command_exists(program, &["--version"]) {
            return Some(manager);
        }
    }
    None
}

fn is_root_user() -> bool {
    Command::new("id")
        .arg("-u")
        .output()
        .map(|output| output.status.success() && String::from_utf8_lossy(&output.stdout).trim() == "0")
        .unwrap_or(false)
}

fn linux_privilege_prefix() -> Result<Vec<String>, String> {
    if is_root_user() {
        return Ok(Vec::new());
    }
    if command_exists("pkexec", &["--version"]) {
        return Ok(vec!["pkexec".into()]);
    }
    let sudo_ok = Command::new("sudo")
        .args(["-n", "true"])
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false);
    if sudo_ok {
        return Ok(vec!["sudo".into()]);
    }
    Err("Нужны права администратора: запустите Tauri Studio от root, установите pkexec (polkit) или разрешите sudo без пароля. Пароль в Tauri Studio не запрашивается.".into())
}

fn package_install_command(prefix: &[String], manager: LinuxPackageManager, packages: &[&str]) -> StepCommand {
    let (program, mut args): (&str, Vec<String>) = match manager {
        LinuxPackageManager::Apt => (
            "env",
            vec![
                "DEBIAN_FRONTEND=noninteractive".into(),
                "apt-get".into(),
                "install".into(),
                "-y".into(),
            ],
        ),
        LinuxPackageManager::Dnf => ("dnf", vec!["install".into(), "-y".into()]),
        LinuxPackageManager::Pacman => ("pacman", vec!["-S".into(), "--needed".into(), "--noconfirm".into()]),
        LinuxPackageManager::Zypper => ("zypper", vec!["-n".into(), "install".into()]),
    };
    args.extend(packages.iter().map(|package| package.to_string()));
    if let Some(first) = prefix.first() {
        let mut full = prefix[1..].to_vec();
        full.push(program.into());
        full.extend(args);
        StepCommand { program: first.clone(), args: full }
    } else {
        StepCommand { program: program.into(), args }
    }
}

fn linux_system_packages(manager: LinuxPackageManager, missing: &[String]) -> Vec<&'static str> {
    let need_webkit = missing_any(missing, &["WebKitGTK 4.1", "GTK 3", "pkg-config"]);
    let need_rpm = missing_any(missing, &["rpmbuild"]);
    let need_deb = missing_any(missing, &["dpkg-deb"]);
    let mut packages: Vec<&'static str> = Vec::new();
    match manager {
        LinuxPackageManager::Apt => {
            if need_webkit {
                packages.extend([
                    "libwebkit2gtk-4.1-dev",
                    "build-essential",
                    "curl",
                    "wget",
                    "file",
                    "libxdo-dev",
                    "libssl-dev",
                    "libayatana-appindicator3-dev",
                    "librsvg2-dev",
                    "patchelf",
                    "pkg-config",
                ]);
            }
            if need_rpm {
                packages.push("rpm");
            }
            if need_deb {
                packages.push("dpkg-dev");
            }
        }
        LinuxPackageManager::Dnf => {
            if need_webkit {
                packages.extend([
                    "webkit2gtk4.1-devel",
                    "gcc",
                    "gcc-c++",
                    "make",
                    "openssl-devel",
                    "curl",
                    "wget",
                    "file",
                    "libxdo-devel",
                    "libappindicator-gtk3-devel",
                    "librsvg2-devel",
                    "patchelf",
                    "pkgconf-pkg-config",
                ]);
            }
            if need_rpm {
                packages.push("rpm-build");
            }
            if need_deb {
                packages.push("dpkg");
            }
        }
        LinuxPackageManager::Pacman => {
            if need_webkit {
                packages.extend([
                    "webkit2gtk-4.1",
                    "base-devel",
                    "curl",
                    "wget",
                    "file",
                    "openssl",
                    "xdotool",
                    "libayatana-appindicator",
                    "librsvg",
                    "patchelf",
                    "pkgconf",
                ]);
            }
            if need_rpm || need_deb {
                packages.push("rpm-tools");
            }
        }
        LinuxPackageManager::Zypper => {
            if need_webkit {
                packages.extend([
                    "webkit2gtk4.1-devel",
                    "gcc",
                    "gcc-c++",
                    "make",
                    "libopenssl-devel",
                    "curl",
                    "wget",
                    "file",
                    "libxdo-devel",
                    "libappindicator3-devel",
                    "librsvg-devel",
                    "patchelf",
                    "pkg-config",
                ]);
            }
            if need_rpm || need_deb {
                packages.push("rpm-build");
            }
        }
    }
    packages
}

fn linux_node_packages(manager: LinuxPackageManager) -> Vec<&'static str> {
    match manager {
        LinuxPackageManager::Zypper => vec!["nodejs", "npm"],
        _ => vec!["nodejs", "npm"],
    }
}

fn linux_java_packages(manager: LinuxPackageManager) -> Vec<&'static str> {
    match manager {
        LinuxPackageManager::Apt => vec!["openjdk-17-jdk"],
        LinuxPackageManager::Dnf => vec!["java-17-openjdk-devel"],
        LinuxPackageManager::Pacman => vec!["jdk17-openjdk"],
        LinuxPackageManager::Zypper => vec!["java-17-openjdk-devel"],
    }
}

fn linux_adb_packages(manager: LinuxPackageManager) -> Vec<&'static str> {
    match manager {
        LinuxPackageManager::Apt => vec!["adb"],
        _ => vec!["android-tools"],
    }
}

fn winget_available() -> bool {
    command_exists("winget", &["--version"])
}

fn winget_command(package_id: &str, extra: &[&str]) -> StepCommand {
    let mut args = vec![
        "install".to_string(),
        "--id".to_string(),
        package_id.to_string(),
        "-e".to_string(),
        "--accept-package-agreements".to_string(),
        "--accept-source-agreements".to_string(),
    ];
    args.extend(extra.iter().map(|value| value.to_string()));
    StepCommand { program: "winget".into(), args }
}

fn brew_available() -> bool {
    command_exists("brew", &["--version"])
}

fn make_step(
    id: &str,
    title: &str,
    description: &str,
    commands: Vec<StepCommand>,
    available: bool,
    reason: Option<String>,
) -> PlannedStep {
    PlannedStep {
        id: id.into(),
        title: title.into(),
        description: description.into(),
        commands,
        available,
        reason,
    }
}

fn build_install_steps(target: &str, report: &EnvironmentReport) -> Vec<PlannedStep> {
    let host = host_name();
    let missing = missing_check_names(report);
    let mut steps: Vec<PlannedStep> = Vec::new();

    // Base toolchain checks shared by every target. Installation method is
    // chosen for the current host, while Android/iOS SDK notes depend on target.
    let need_node = missing_any(&missing, &["Node.js", "npm"]);
    let need_rust = missing_any(&missing, &["Rust / Cargo", "rustc"]);
    let need_tauri_cli = missing_any(&missing, &["Tauri CLI"]);
    let need_java = missing_any(&missing, &["Java (JDK)"]);
    let need_adb = missing_any(&missing, &["adb"]);

    let mut rust_step_available = false;

    match host {
        "linux" => {
            let manager = detect_linux_package_manager();
            let privilege = linux_privilege_prefix();
            let pm_reason = match (manager, &privilege) {
                (None, _) => Some("Не найден поддерживаемый пакетный менеджер (apt-get, dnf, pacman или zypper). Установите зависимости вручную.".to_string()),
                (Some(_), Err(error)) => Some(error.clone()),
                (Some(_), Ok(_)) => None,
            };

            if target == "linux" {
                if let Some(manager) = manager {
                    let packages = linux_system_packages(manager, &missing);
                    if !packages.is_empty() {
                        let available = pm_reason.is_none();
                        let commands = if available {
                            vec![package_install_command(privilege.as_ref().unwrap_or(&Vec::new()), manager, &packages)]
                        } else {
                            Vec::new()
                        };
                        steps.push(make_step(
                            "linux-system",
                            "Системные библиотеки Linux",
                            "WebKitGTK 4.1, GTK 3, pkg-config, компилятор и инструменты упаковки DEB/RPM для сборки Tauri.",
                            commands,
                            available,
                            pm_reason.clone(),
                        ));
                    }
                } else if !linux_system_packages(LinuxPackageManager::Apt, &missing).is_empty() {
                    steps.push(make_step(
                        "linux-system",
                        "Системные библиотеки Linux",
                        "WebKitGTK 4.1, GTK 3, pkg-config, компилятор и инструменты упаковки DEB/RPM для сборки Tauri.",
                        Vec::new(),
                        false,
                        pm_reason.clone(),
                    ));
                }
            }

            if need_node {
                let available = manager.is_some() && pm_reason.is_none();
                let commands = match (available, manager) {
                    (true, Some(manager)) => vec![package_install_command(privilege.as_ref().unwrap_or(&Vec::new()), manager, &linux_node_packages(manager))],
                    _ => Vec::new(),
                };
                steps.push(make_step(
                    "node",
                    "Node.js и npm",
                    "Нужны для Vite, установки npm-зависимостей и сборки frontend сгенерированного приложения.",
                    commands,
                    available,
                    if available { None } else { pm_reason.clone() },
                ));
            }

            if need_java {
                let available = manager.is_some() && pm_reason.is_none();
                let commands = match (available, manager) {
                    (true, Some(manager)) => vec![package_install_command(privilege.as_ref().unwrap_or(&Vec::new()), manager, &linux_java_packages(manager))],
                    _ => Vec::new(),
                };
                steps.push(make_step(
                    "java",
                    "JDK 17",
                    "Нужен для Android Gradle Plugin и keytool при сборке под Android.",
                    commands,
                    available,
                    if available { None } else { pm_reason.clone() },
                ));
            }

            if need_adb {
                let available = manager.is_some() && pm_reason.is_none();
                let commands = match (available, manager) {
                    (true, Some(manager)) => vec![package_install_command(privilege.as_ref().unwrap_or(&Vec::new()), manager, &linux_adb_packages(manager))],
                    _ => Vec::new(),
                };
                steps.push(make_step(
                    "adb",
                    "adb (Android Platform Tools)",
                    "Необязательный инструмент отладки и установки APK на устройство.",
                    commands,
                    available,
                    if available { None } else { pm_reason.clone() },
                ));
            }

            if need_rust {
                let curl_available = command_exists("curl", &["--version"]);
                let system_installs_curl = steps.iter().any(|step| step.id == "linux-system" && step.available);
                rust_step_available = curl_available || system_installs_curl;
                let commands = if rust_step_available {
                    vec![StepCommand {
                        program: "sh".into(),
                        args: vec![
                            "-c".into(),
                            "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --no-modify-path".into(),
                        ],
                    }]
                } else {
                    Vec::new()
                };
                steps.push(make_step(
                    "rust",
                    "Rust (rustup, cargo, rustc)",
                    "Устанавливает стабильный Rust и Cargo в ~/.cargo. После установки Tauri Studio добавит ~/.cargo/bin в PATH текущего процесса; для терминала может понадобиться перезапуск.",
                    commands,
                    rust_step_available,
                    if rust_step_available { None } else { Some("Не найден curl — установите его вручную и повторите умную установку.".into()) },
                ));
            }

            if need_tauri_cli {
                let cargo_available = !need_rust || rust_step_available;
                let commands = if cargo_available {
                    vec![simple_command("cargo", &["install", "tauri-cli", "--version", "^2", "--locked"])]
                } else {
                    Vec::new()
                };
                steps.push(make_step(
                    "tauri-cli",
                    "Tauri CLI 2",
                    "Команда `cargo tauri` для сборки пакетов. Ставится из crates.io через Cargo (сборка может занять несколько минут).",
                    commands,
                    cargo_available,
                    if cargo_available { None } else { Some("Сначала нужен Rust/Cargo — установите его вручную.".into()) },
                ));
            }
        }
        "windows" => {
            let winget_ok = winget_available();
            let winget_reason = if winget_ok {
                None
            } else {
                Some("winget не найден. Установите App Installer из Microsoft Store или поставьте зависимости вручную.".to_string())
            };

            if need_node {
                steps.push(make_step(
                    "node",
                    "Node.js LTS и npm",
                    "Нужны для Vite и npm install при сборке сгенерированного приложения.",
                    if winget_ok { vec![winget_command("OpenJS.NodeJS.LTS", &[])] } else { Vec::new() },
                    winget_ok,
                    winget_reason.clone(),
                ));
            }

            if need_java {
                steps.push(make_step(
                    "java",
                    "JDK 17 (Temurin)",
                    "Нужен для Android Gradle Plugin и keytool при сборке под Android.",
                    if winget_ok { vec![winget_command("EclipseAdoptium.Temurin.17.JDK", &[])] } else { Vec::new() },
                    winget_ok,
                    winget_reason.clone(),
                ));
            }

            if need_adb {
                steps.push(make_step(
                    "adb",
                    "adb (Android Platform Tools)",
                    "Необязательный инструмент отладки и установки APK на устройство.",
                    if winget_ok { vec![winget_command("Google.PlatformTools", &[])] } else { Vec::new() },
                    winget_ok,
                    winget_reason.clone(),
                ));
            }

            if need_rust {
                rust_step_available = winget_ok;
                steps.push(make_step(
                    "rust",
                    "Rust (rustup)",
                    "Ставит rustup и стабильный MSVC-тулчейн Rust. После установки откройте новый терминал, если cargo не найдётся сразу.",
                    if winget_ok { vec![winget_command("Rustlang.Rustup", &[])] } else { Vec::new() },
                    winget_ok,
                    winget_reason.clone(),
                ));
            }

            if need_tauri_cli {
                let cargo_available = !need_rust || rust_step_available;
                steps.push(make_step(
                    "tauri-cli",
                    "Tauri CLI 2",
                    "Команда `cargo tauri` для сборки MSI/NSIS. Ставится из crates.io через Cargo.",
                    if cargo_available { vec![simple_command("cargo", &["install", "tauri-cli", "--version", "^2", "--locked"])] } else { Vec::new() },
                    cargo_available,
                    if cargo_available { None } else { Some("Сначала нужен Rust/Cargo.".into()) },
                ));
            }

            if missing_any(&missing, &["MSVC Build Tools"]) {
                steps.push(make_step(
                    "msvc",
                    "Visual Studio Build Tools (C++)",
                    "Workload «Разработка классических приложений на C++» для компиляции Rust на Windows. winget может запросить права администратора (UAC), установка занимает несколько минут.",
                    if winget_ok {
                        vec![winget_command(
                            "Microsoft.VisualStudio.2022.BuildTools",
                            &[
                                "--override",
                                "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended",
                            ],
                        )]
                    } else {
                        Vec::new()
                    },
                    winget_ok,
                    winget_reason.clone(),
                ));
            }

            if missing_any(&missing, &["WebView2 Runtime"]) {
                steps.push(make_step(
                    "webview2",
                    "Microsoft Edge WebView2 Runtime",
                    "Системный компонент, в котором работает интерфейс Tauri-приложения.",
                    if winget_ok { vec![winget_command("Microsoft.EdgeWebView2Runtime", &[])] } else { Vec::new() },
                    winget_ok,
                    winget_reason.clone(),
                ));
            }
        }
        "macos" => {
            let brew_ok = brew_available();
            let brew_reason = if brew_ok {
                None
            } else {
                Some("Homebrew не найден. Установите Homebrew с brew.sh или поставьте зависимости вручную.".to_string())
            };

            if need_node {
                steps.push(make_step(
                    "node",
                    "Node.js и npm",
                    "Нужны для Vite и npm install при сборке сгенерированного приложения.",
                    if brew_ok { vec![simple_command("brew", &["install", "node"])] } else { Vec::new() },
                    brew_ok,
                    brew_reason.clone(),
                ));
            }

            if need_java {
                steps.push(make_step(
                    "java",
                    "OpenJDK 17",
                    "Нужен для Android Gradle Plugin и keytool при сборке под Android.",
                    if brew_ok { vec![simple_command("brew", &["install", "openjdk@17"])] } else { Vec::new() },
                    brew_ok,
                    brew_reason.clone(),
                ));
            }

            if need_adb {
                steps.push(make_step(
                    "adb",
                    "adb (Android Platform Tools)",
                    "Необязательный инструмент отладки и установки APK на устройство.",
                    if brew_ok { vec![simple_command("brew", &["install", "android-platform-tools"])] } else { Vec::new() },
                    brew_ok,
                    brew_reason.clone(),
                ));
            }

            if need_rust {
                let curl_available = command_exists("curl", &["--version"]);
                rust_step_available = curl_available;
                steps.push(make_step(
                    "rust",
                    "Rust (rustup, cargo, rustc)",
                    "Устанавливает стабильный Rust и Cargo в ~/.cargo. После установки Tauri Studio добавит ~/.cargo/bin в PATH текущего процесса.",
                    if curl_available {
                        vec![StepCommand {
                            program: "sh".into(),
                            args: vec![
                                "-c".into(),
                                "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --no-modify-path".into(),
                            ],
                        }]
                    } else {
                        Vec::new()
                    },
                    curl_available,
                    if curl_available { None } else { Some("Не найден curl — установите его вручную и повторите умную установку.".into()) },
                ));
            }

            if need_tauri_cli {
                let cargo_available = !need_rust || rust_step_available;
                steps.push(make_step(
                    "tauri-cli",
                    "Tauri CLI 2",
                    "Команда `cargo tauri` для сборки APP/DMG/PKG. Ставится из crates.io через Cargo.",
                    if cargo_available { vec![simple_command("cargo", &["install", "tauri-cli", "--version", "^2", "--locked"])] } else { Vec::new() },
                    cargo_available,
                    if cargo_available { None } else { Some("Сначала нужен Rust/Cargo.".into()) },
                ));
            }

            if missing_any(&missing, &["Xcode Command Line Tools", "Xcode", "codesign"]) {
                steps.push(make_step(
                    "xcode",
                    "Xcode и Command Line Tools",
                    "Xcode и macOS SDK нельзя установить без диалога Apple: выполните `xcode-select --install` и установите Xcode из App Store (для iOS — полную версию Xcode с iOS SDK).",
                    Vec::new(),
                    false,
                    Some("Требуется ручная установка через Apple: xcode-select --install / App Store.".into()),
                ));
            }
        }
        _ => {}
    }

    if target == "android" {
        let sdk_missing = missing_any(&missing, &["Android SDK", "Android NDK"]);
        if sdk_missing {
            steps.push(make_step(
                "android-sdk",
                "Android SDK и NDK",
                "Установите Android Studio, затем через SDK Manager — Android SDK Platform, Build-Tools и NDK. Задайте переменные ANDROID_HOME (или ANDROID_SDK_ROOT) и NDK_HOME. Автоматическая установка SDK требует принятия лицензий Google и не выполняется без вашего участия.",
                Vec::new(),
                false,
                Some("Android SDK/NDK и переменные путей устанавливаются вручную через Android Studio / sdkmanager.".into()),
            ));
        }
    }

    if target == "ios" && missing_any(&missing, &["iOS SDK", "Xcode", "macOS host"]) {
        if host != "macos" {
            steps.push(make_step(
                "ios-host",
                "Хост macOS для iOS",
                "Сборка iOS возможна только на macOS с Xcode. На текущем хосте автоматическая установка невозможна — используйте Mac или macOS CI runner.",
                Vec::new(),
                false,
                Some("iOS собирается только на macOS с Xcode.".into()),
            ));
        } else {
            steps.push(make_step(
                "ios-sdk",
                "Xcode и iOS SDK",
                "Установите полную версию Xcode из App Store и один раз запустите её, чтобы принять лицензию и скачать iOS SDK.",
                Vec::new(),
                false,
                Some("Xcode и iOS SDK устанавливаются вручную из App Store.".into()),
            ));
        }
    }

    if missing_any(&missing, &["Совпадение host/target"]) {
        steps.push(make_step(
            "host-mismatch",
            "Подходящий хост для целевой ОС",
            &format!(
                "Текущая ОС — {}, а цель сборки — {}. Desktop-пакеты собираются только на целевой ОС (Windows на Windows, macOS на macOS, Linux на Linux); автоматически перенести окружение нельзя — используйте соответствующую машину или CI runner.",
                host,
                target
            ),
            Vec::new(),
            false,
            Some("Хост не совпадает с целевой ОС — выберите подходящую машину или CI runner.".into()),
        ));
    }

    steps
}

fn append_cargo_to_path() {
    let home = std::env::var_os("HOME").or_else(|| std::env::var_os("USERPROFILE"));
    let Some(home) = home else { return };
    let cargo_bin = PathBuf::from(home).join(".cargo").join("bin");
    if !cargo_bin.is_dir() {
        return;
    }
    let current = std::env::var("PATH").unwrap_or_default();
    let bin = cargo_bin.display().to_string();
    let already = std::env::split_paths(&current).any(|path| path == cargo_bin);
    if !already {
        let separator = if cfg!(target_os = "windows") { ";" } else { ":" };
        let updated = format!("{bin}{separator}{current}");
        std::env::set_var("PATH", updated);
    }
}

fn plan_for(target: &str) -> Result<(InstallPlan, Vec<PlannedStep>), String> {
    if !valid_build_target(target) {
        return Err(format!("Неизвестная цель сборки «{target}»."));
    }
    let report = inspect_environment(target);
    let missing = missing_check_names(&report);
    let steps = build_install_steps(target, &report);
    let exposed: Vec<InstallStep> = steps
        .iter()
        .map(|step| InstallStep {
            id: step.id.clone(),
            title: step.title.clone(),
            description: step.description.clone(),
            command: if step.commands.is_empty() {
                "вручную".into()
            } else {
                display_commands(&step.commands)
            },
            available: step.available,
            reason: step.reason.clone(),
        })
        .collect();
    let note = if missing.is_empty() {
        "Все проверяемые зависимости уже установлены — устанавливать нечего.".to_string()
    } else if steps.is_empty() {
        "Для этой цели нет автоматически устанавливаемых зависимостей; следуйте подсказкам проверки окружения.".to_string()
    } else {
        "Умная установка выполняет реальные системные команды только для отсутствующих инструментов. Для действий с правами администратора может понадобиться подтверждение polkit/UAC; пароль внутри Tauri Studio не запрашивается и не сохраняется.".to_string()
    };
    Ok((
        InstallPlan {
            target: target.into(),
            host: host_name().into(),
            missing,
            steps: exposed,
            note,
        },
        steps,
    ))
}

#[tauri::command]
async fn plan_environment_install(target: String) -> Result<InstallPlan, String> {
    tauri::async_runtime::spawn_blocking(move || plan_for(&target).map(|(plan, _)| plan))
        .await
        .map_err(|e| format!("Не удалось построить план установки: {e}"))?
}

fn install_dependencies(target: &str) -> Result<InstallResult, String> {
    let (_, steps) = plan_for(target)?;
    let mut log = format!(
        "Tauri Studio {} · умная установка зависимостей\nЦель: {} · хост: {}\n",
        env!("CARGO_PKG_VERSION"),
        target,
        host_name()
    );
    let mut executed: Vec<String> = Vec::new();
    let mut failed: Vec<String> = Vec::new();
    let mut notes: Vec<String> = Vec::new();
    let workdir = std::env::temp_dir();

    let runnable: Vec<&PlannedStep> = steps.iter().filter(|step| step.available && !step.commands.is_empty()).collect();
    if runnable.is_empty() {
        log.push_str("\nАвтоматически устанавливаемых отсутствующих зависимостей нет.\n");
        for step in &steps {
            if let Some(reason) = &step.reason {
                log.push_str(&format!("• {}: {}\n", step.title, reason));
            }
        }
    }

    for step in steps.iter().filter(|step| step.available && !step.commands.is_empty()) {
        append_cargo_to_path();
        log.push_str(&format!("\n=== {} ===\n{}\n", step.title, step.description));
        let mut step_failed = false;
        for command in &step.commands {
            let args: Vec<&str> = command.args.iter().map(String::as_str).collect();
            match run_logged(&command.program, &args, &workdir, &mut log, None) {
                Ok(0) => {}
                Ok(code) => {
                    log.push_str(&format!("\nОШИБКА: команда завершилась с кодом {code}.\n"));
                    step_failed = true;
                    break;
                }
                Err(error) => {
                    log.push_str(&format!("\nОШИБКА: {error}\n"));
                    step_failed = true;
                    break;
                }
            }
        }
        if step_failed {
            failed.push(step.title.clone());
        } else {
            executed.push(step.title.clone());
            append_cargo_to_path();
        }
    }

    // For steps that always require manual work (Xcode, Android SDK, host mismatch)
    // keep their reasons visible in the result as notes.
    for step in &steps {
        if !step.available {
            if let Some(reason) = &step.reason {
                notes.push(format!("{}: {}", step.title, reason));
            }
        }
    }
    if steps.iter().any(|step| matches!(step.id.as_str(), "node" | "rust") && executed.iter().any(|title| title == &step.title)) {
        notes.push("Новые инструменты могут не попасть в PATH уже открытых терминалов и других приложений — перезапустите их при необходимости.".into());
    }
    notes.push("Повторная проверка окружения выполнена ниже; если инструмент всё ещё не найден, перезапустите Tauri Studio или терминал.".into());

    append_cargo_to_path();
    let remaining = inspect_environment(target);
    let success = failed.is_empty();
    let passed = remaining.checks.iter().filter(|check| check.available).count();
    log.push_str(&format!(
        "\n=== Итог ===\nВыполнено шагов: {} · с ошибками: {} · проверок пройдено: {}/{}\n",
        executed.len(),
        failed.len(),
        passed,
        remaining.checks.len()
    ));
    if !failed.is_empty() {
        log.push_str(&format!("Не удалось выполнить: {}\n", failed.join(", ")));
    }
    if !remaining.checks.iter().all(|check| check.available) {
        let left = missing_check_names(&remaining);
        if !left.is_empty() {
            log.push_str(&format!("Осталось установить вручную: {}\n", left.join(", ")));
        }
    }

    Ok(InstallResult {
        success,
        log,
        executed,
        failed,
        remaining,
        notes,
    })
}

#[tauri::command]
async fn install_environment_dependencies(target: String) -> Result<InstallResult, String> {
    tauri::async_runtime::spawn_blocking(move || install_dependencies(&target))
        .await
        .map_err(|e| format!("Умная установка завершилась аварийно: {e}"))?
}

/* -------------------------------------------------------------------------- */
/*  Signing verification                                                      */
/* -------------------------------------------------------------------------- */

fn verify_signing(target: &str, signing: &SigningCheck) -> SigningCheckResult {
    match target {
        "windows" => {
            let thumbprint = signing.windows_thumbprint.as_deref().unwrap_or("").trim().to_ascii_uppercase();
            if thumbprint.is_empty() {
                return SigningCheckResult { ok: false, detail: "Не указан thumbprint сертификата Code Signing.".into() };
            }
            if thumbprint.len() != 40 || !thumbprint.chars().all(|c| c.is_ascii_hexdigit()) {
                return SigningCheckResult { ok: false, detail: "Thumbprint сертификата должен состоять из 40 шестнадцатеричных символов (SHA-1 отпечаток сертификата Windows).".into() };
            }
            if !cfg!(target_os = "windows") {
                return SigningCheckResult { ok: false, detail: format!("Проверка хранилища сертификатов Windows возможна только на Windows (текущая ОС: {}). Формат thumbprint корректен.", host_name()) };
            }
            let script = format!(
                "$c = Get-Item -Path 'Cert:\\CurrentUser\\My\\{t}' -ErrorAction SilentlyContinue; if (-not $c) {{ $c = Get-Item -Path 'Cert:\\LocalMachine\\My\\{t}' -ErrorAction SilentlyContinue }}; if ($c) {{ Write-Output ($c.Subject + '|' + $c.NotAfter.ToString('yyyy-MM-dd') + '|' + $c.HasPrivateKey) }} else {{ exit 3 }}",
                t = thumbprint
            );
            match run_capture("powershell", &["-NoProfile", "-NonInteractive", "-Command", &script]) {
                Ok((true, text)) if !text.trim().is_empty() => {
                    let parts: Vec<&str> = text.trim().split('|').collect();
                    let subject = parts.first().copied().unwrap_or("");
                    let not_after = parts.get(1).copied().unwrap_or("?");
                    let has_key = parts.get(2).copied().unwrap_or("False").eq_ignore_ascii_case("true");
                    SigningCheckResult {
                        ok: has_key,
                        detail: if has_key {
                            format!("Сертификат найден в хранилище Windows: {subject}; действует до {not_after}; закрытый ключ доступен.")
                        } else {
                            format!("Сертификат найден ({subject}, до {not_after}), но закрытый ключ недоступен для подписи.")
                        },
                    }
                }
                Ok((_, text)) => SigningCheckResult { ok: false, detail: format!("Сертификат с thumbprint {thumbprint} не найден в хранилищах CurrentUser\\My и LocalMachine\\My. {}", first_line(&text)) },
                Err(error) => SigningCheckResult { ok: false, detail: format!("Не удалось запустить PowerShell: {error}") },
            }
        }
        "macos" | "ios" => {
            let identity = signing.macos_identity.as_deref().unwrap_or("").trim();
            if identity.is_empty() {
                return SigningCheckResult { ok: false, detail: "Не указано имя identity для подписи (например «Developer ID Application: …» или «Apple Distribution: …»).".into() };
            }
            if !cfg!(target_os = "macos") {
                return SigningCheckResult { ok: false, detail: format!("Проверка связки ключей macOS возможна только на macOS (текущая ОС: {}).", host_name()) };
            }
            match run_capture("security", &["find-identity", "-v", "-p", "codesigning"]) {
                Ok((true, text)) => {
                    if text.contains(identity) {
                        SigningCheckResult { ok: true, detail: format!("Identity найден в связке ключей и действителен: {identity}. Срок действия сертификата проверьте в приложении «Связка ключей».") }
                    } else {
                        SigningCheckResult { ok: false, detail: format!("В связке ключей нет действительного identity «{identity}». Установите сертификат (.p12) и убедитесь, что он не истёк.") }
                    }
                }
                Ok((_, text)) => SigningCheckResult { ok: false, detail: format!("Не удалось получить список identity: {}", first_line(&text)) },
                Err(error) => SigningCheckResult { ok: false, detail: format!("Не удалось запустить `security`: {error}") },
            }
        }
        "android" => {
            let keystore = signing.android_keystore.as_deref().unwrap_or("").trim();
            let password = signing.android_keystore_password.as_deref().unwrap_or("");
            let alias = signing.android_key_alias.as_deref().unwrap_or("").trim();
            if keystore.is_empty() {
                return SigningCheckResult { ok: false, detail: "Не указан путь к вашему keystore (.jks / .keystore).".into() };
            }
            let path = PathBuf::from(keystore);
            if !path.is_file() {
                return SigningCheckResult { ok: false, detail: format!("Файл keystore не найден: {}", path.display()) };
            }
            if password.is_empty() || alias.is_empty() {
                return SigningCheckResult { ok: false, detail: "Для проверки keystore укажите пароль хранилища и alias ключа (они не сохраняются).".into() };
            }
            // Password is passed as a command argument, never logged or echoed back.
            match run_capture(
                "keytool",
                &["-list", "-keystore", keystore, "-storepass", password, "-alias", alias],
            ) {
                Ok((true, _)) => SigningCheckResult { ok: true, detail: format!("Keystore доступен, alias «{alias}» найден. Срок действия ключа проверьте командой `keytool -list -v -keystore <путь> -alias {alias}`.") },
                Ok((false, text)) => {
                    let safe = first_line(&text).replace(password, "***");
                    SigningCheckResult { ok: false, detail: format!("keytool не подтвердил alias «{alias}»: {safe}") }
                }
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => SigningCheckResult { ok: false, detail: "Утилита keytool не найдена в PATH. Она входит в состав JDK (папка bin).".into() },
                Err(error) => SigningCheckResult { ok: false, detail: format!("Не удалось запустить keytool: {error}") },
            }
        }
        _ => SigningCheckResult { ok: false, detail: "Неизвестная платформа для проверки подписи.".into() },
    }
}

#[tauri::command]
async fn verify_signing_setup(target: String, signing: SigningCheck) -> Result<SigningCheckResult, String> {
    tauri::async_runtime::spawn_blocking(move || verify_signing(&target, &signing))
        .await
        .map_err(|e| format!("Не удалось выполнить проверку подписи: {e}"))
}

/* -------------------------------------------------------------------------- */
/*  Permanent Android signing key                                             */
/* -------------------------------------------------------------------------- */

fn safe_profile_id(profile_id: &str) -> Result<String, String> {
    let cleaned: String = profile_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if cleaned.is_empty() || cleaned.len() > 80 || cleaned != profile_id {
        return Err("Некорректный идентификатор профиля подписи. Допустимы латинские буквы, цифры, дефис и подчёркивание.".into());
    }
    Ok(cleaned)
}

fn signing_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Не удалось определить папку данных приложения: {e}"))?;
    let dir = base.join("signing");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать папку {}: {e}", dir.display()))?;
    Ok(dir)
}

fn permanent_secret_path(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!("{id}.secrets.json"))
}

/// Strong random password made of unambiguous alphanumerics. The value is
/// generated once, stored only in the app data folder (mode 0600) and reused
/// together with the same keystore for every release.
fn random_password() -> String {
    use sha2::{Digest, Sha256};
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let mut secret = format!("{:?}-{}-{}", now, std::process::id(), &now as *const u128 as usize);
    let mut out = String::with_capacity(44);
    let mut round = 0u32;
    while out.len() < 44 {
        let mut hasher = Sha256::new();
        hasher.update(secret.as_bytes());
        hasher.update(round.to_le_bytes());
        hasher.update(now.to_le_bytes());
        let digest = hasher.finalize();
        for byte in digest.iter() {
            let index = (*byte as usize + round as usize) % ALPHABET.len();
            out.push(ALPHABET[index] as char);
            if out.len() >= 44 {
                break;
            }
        }
        round = round.wrapping_add(1);
        secret = format!("{:016x}{:016x}{}", now, round, secret.len());
    }
    out
}

fn write_secret_file(path: &Path, contents: &str) -> Result<(), String> {
    std::fs::write(path, contents).map_err(|e| format!("Не удалось записать {}: {e}", path.display()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))
            .map_err(|e| format!("Не удалось ограничить права на {}: {e}", path.display()))?;
    }
    Ok(())
}

fn keytool_sha256(keystore: &Path, password: &str, alias: &str) -> String {
    let path = keystore.to_string_lossy().to_string();
    match run_capture("keytool", &["-list", "-v", "-keystore", &path, "-storepass", password, "-alias", alias]) {
        Ok((true, text)) => {
            for line in text.lines() {
                let upper = line.trim().to_ascii_uppercase();
                if let Some(position) = upper.find("SHA256:") {
                    return upper[position + 7..].trim().to_string();
                }
            }
            String::new()
        }
        _ => String::new(),
    }
}

fn read_permanent_key(dir: &Path, id: &str) -> Result<Option<PermanentAndroidKey>, String> {
    let path = permanent_secret_path(dir, id);
    if !path.is_file() {
        return Ok(None);
    }
    let raw = std::fs::read_to_string(&path).map_err(|e| format!("Не удалось прочитать {}: {e}", path.display()))?;
    let mut key: PermanentAndroidKey = serde_json::from_str(&raw)
        .map_err(|e| format!("Файл постоянного ключа {} повреждён: {e}", path.display()))?;
    if !Path::new(&key.keystore).is_file() {
        return Err(format!(
            "Keystore постоянного ключа не найден: {}. Не пересоздавайте ключ без резервной копии: новая подпись не подойдёт для обновлений уже опубликованного приложения. Восстановите keystore и файл {}.secrets.json из резервной копии.",
            key.keystore, id
        ));
    }
    key.created = false;
    Ok(Some(key))
}

fn ensure_permanent_key(app: &tauri::AppHandle, profile_id: &str, alias: &str, dname: &str, validity_days: u32) -> Result<PermanentAndroidKey, String> {
    let id = safe_profile_id(profile_id)?;
    let dir = signing_dir(app)?;
    if let Some(existing) = read_permanent_key(&dir, &id)? {
        return Ok(existing);
    }
    let alias = alias.trim();
    if alias.is_empty()
        || alias.len() > 64
        || !alias.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-')
    {
        return Err("Alias постоянного ключа: латинские буквы, цифры, точка, дефис и подчёркивание, до 64 символов.".into());
    }
    let dname = dname.trim();
    let dname = if dname.is_empty() { "CN=Tauri Studio, O=Tauri Studio, C=RU" } else { dname };
    if dname.len() > 200 || dname.chars().any(|c| c.is_control()) {
        return Err("Некорректное имя владельца ключа (dname).".into());
    }
    let keystore = dir.join(format!("{id}.jks"));
    if keystore.exists() {
        return Err(format!(
            "Файл {} уже существует, но данные о постоянном ключе не найдены. Tauri Studio не перезаписывает существующий keystore, чтобы не потерять прежнюю подпись. Восстановите файл {}.secrets.json из резервной копии или создайте другой профиль.",
            keystore.display(),
            id
        ));
    }
    let days = validity_days.clamp(365, 36500).to_string();
    let password = random_password();
    let keystore_path = keystore.to_string_lossy().to_string();
    let result = run_capture(
        "keytool",
        &[
            "-genkeypair",
            "-keystore",
            &keystore_path,
            "-storetype",
            "PKCS12",
            "-storepass",
            &password,
            "-keypass",
            &password,
            "-alias",
            alias,
            "-keyalg",
            "RSA",
            "-keysize",
            "4096",
            "-validity",
            &days,
            "-dname",
            dname,
        ],
    );
    match result {
        Ok((true, _)) => {}
        Ok((false, text)) => {
            let safe = first_line(&text).replace(&password, "***");
            let _ = std::fs::remove_file(&keystore);
            return Err(format!("keytool не создал постоянный ключ: {safe}"));
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err("Утилита keytool не найдена в PATH. Она входит в состав JDK 17+ (папка bin); установите JDK и перезапустите Tauri Studio.".into());
        }
        Err(error) => return Err(format!("Не удалось запустить keytool: {error}")),
    }
    let fingerprint = keytool_sha256(&keystore, &password, alias);
    let created_at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let record = PermanentAndroidKey {
        keystore: keystore_path,
        alias: alias.to_string(),
        password,
        fingerprint,
        created: true,
        created_at,
    };
    let json = serde_json::to_string_pretty(&record).map_err(|e| format!("Не удалось сериализовать данные ключа: {e}"))?;
    write_secret_file(&permanent_secret_path(&dir, &id), &json)?;
    Ok(record)
}

#[tauri::command]
async fn ensure_permanent_android_key(
    app: tauri::AppHandle,
    profile_id: String,
    alias: String,
    dname: String,
    validity_days: u32,
) -> Result<PermanentAndroidKey, String> {
    tauri::async_runtime::spawn_blocking(move || ensure_permanent_key(&app, &profile_id, &alias, &dname, validity_days))
        .await
        .map_err(|e| format!("Не удалось создать постоянный ключ: {e}"))?
}

#[tauri::command]
async fn load_permanent_android_key(app: tauri::AppHandle, profile_id: String) -> Result<Option<PermanentAndroidKey>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let id = safe_profile_id(&profile_id)?;
        let dir = signing_dir(&app)?;
        read_permanent_key(&dir, &id)
    })
    .await
    .map_err(|e| format!("Не удалось загрузить постоянный ключ: {e}"))?
}

/* -------------------------------------------------------------------------- */
/*  Build helpers                                                             */
/* -------------------------------------------------------------------------- */

fn slugify(value: &str, fallback: &str) -> String {
    let slug: String = value
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' })
        .collect();
    let slug = slug.split('-').filter(|part| !part.is_empty()).collect::<Vec<_>>().join("-");
    if slug.is_empty() { fallback.to_string() } else { slug.chars().take(64).collect() }
}

/// Writes a file relative to `root`, rejecting absolute paths, parent traversal
/// and weird prefixes so generated content can never escape the build folder.
fn write_safe_file(root: &Path, relative: &str, contents: &str) -> Result<(), String> {
    let rel = Path::new(relative);
    if relative.trim().is_empty() || rel.is_absolute() {
        return Err(format!("Недопустимый путь файла сборки: «{relative}»."));
    }
    for component in rel.components() {
        match component {
            Component::Normal(_) => {}
            _ => return Err(format!("Путь файла сборки выходит за пределы папки проекта: «{relative}».")),
        }
    }
    let target = root.join(rel);
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Не удалось создать папку {}: {e}", parent.display()))?;
    }
    std::fs::write(&target, contents).map_err(|e| format!("Не удалось записать {}: {e}", target.display()))
}

/// Runs a command, streaming stdout/stderr into the log. Secrets are passed via
/// environment variables only and are never written to the log.
fn run_logged(
    program: &str,
    args: &[&str],
    cwd: &Path,
    log: &mut String,
    signing: Option<&BuildSigning>,
) -> Result<i32, String> {
    log.push_str(&format!("\n$ {} {}\n", program, args.join(" ")));
    let mut command = Command::new(program);
    command.args(args).current_dir(cwd);
    if let Some(s) = signing {
        for (key, value) in [
            ("TAURI_ANDROID_KEYSTORE", s.android_keystore.as_ref()),
            ("TAURI_ANDROID_KEYSTORE_PASSWORD", s.android_keystore_password.as_ref()),
            ("TAURI_ANDROID_KEY_ALIAS", s.android_key_alias.as_ref()),
            ("TAURI_ANDROID_KEY_PASSWORD", s.android_key_password.as_ref()),
            ("APPLE_SIGNING_IDENTITY", s.macos_identity.as_ref()),
            ("APPLE_ID", s.apple_id.as_ref()),
            ("APPLE_PASSWORD", s.apple_password.as_ref()),
            ("APPLE_TEAM_ID", s.apple_team_id.as_ref()),
        ] {
            if let Some(v) = value.as_deref().filter(|v| !v.is_empty()) {
                command.env(key, v);
            }
        }
    }
    let output = command
        .output()
        .map_err(|e| format!("Не удалось запустить `{program}`: {e}. Убедитесь, что инструмент установлен и доступен в PATH."))?;
    log.push_str(&String::from_utf8_lossy(&output.stdout));
    if !output.stderr.is_empty() {
        log.push_str(&String::from_utf8_lossy(&output.stderr));
    }
    if !log.ends_with('\n') {
        log.push('\n');
    }
    Ok(output.status.code().unwrap_or(-1))
}

fn artifact_extension_ok(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref() {
        Some("exe") | Some("msi") | Some("dmg") | Some("pkg") | Some("deb") | Some("rpm") | Some("apk") | Some("aab") | Some("ipa") | Some("appimage") => true,
        Some("app") => path.is_dir(),
        _ => false,
    }
}

fn collect_artifacts(root: &Path, dir: &Path, depth: usize, out: &mut Vec<Artifact>) {
    if depth > MAX_ARTIFACT_SCAN_DEPTH || out.len() >= MAX_ARTIFACTS || !dir.is_dir() {
        return;
    }
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        if out.len() >= MAX_ARTIFACTS {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let meta = match entry.metadata() {
            Ok(meta) => meta,
            Err(_) => continue,
        };
        if meta.is_dir() {
            if artifact_extension_ok(&path) {
                out.push(make_artifact(root, &path, &name, 0, true));
                continue;
            }
            // Skip intermediate/cache folders that cannot contain final bundles.
            if name == "deps" || name == "build" && depth > 4 || name == ".fingerprint" || name == "incremental" {
                continue;
            }
            collect_artifacts(root, &path, depth + 1, out);
        } else if meta.is_file() && artifact_extension_ok(&path) {
            out.push(make_artifact(root, &path, &name, meta.len(), false));
        }
    }
}

fn make_artifact(root: &Path, path: &Path, name: &str, size_bytes: u64, is_directory: bool) -> Artifact {
    Artifact {
        name: name.to_string(),
        path: path.display().to_string(),
        relative: path.strip_prefix(root).map(|p| p.display().to_string()).unwrap_or_else(|_| path.display().to_string()),
        size_bytes,
        is_directory,
    }
}

fn valid_identifier(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 120
        && !value.starts_with('.')
        && !value.ends_with('.')
        && !value.contains("..")
        && value.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_')
}

fn valid_version(value: &str) -> bool {
    let core = value.split(|c| c == '-' || c == '+').next().unwrap_or("");
    let parts: Vec<&str> = core.split('.').collect();
    parts.len() == 3
        && parts.iter().all(|part| !part.is_empty() && part.chars().all(|c| c.is_ascii_digit()))
        && value.len() <= 40
        && value.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '+')
}

fn formats_for(target: &str) -> &'static [&'static str] {
    match target {
        "windows" => &["msi", "nsis"],
        "macos" => &["app", "dmg", "pkg"],
        "linux" => &["deb", "rpm", "appimage"],
        "android" => &["apk", "aab"],
        "ios" => &["ipa"],
        _ => &[],
    }
}

/// Registry package name: lowercase letters, digits, dot, dash; optional @scope/name.
fn valid_npm_package_name(name: &str) -> bool {
    if name.is_empty() || name.len() > 214 || name.starts_with('.') || name.starts_with('_') || name.contains("..") {
        return false;
    }
    let (scope, rest) = match name.strip_prefix('@') {
        Some(value) => match value.split_once('/') {
            Some((scope, rest)) => (Some(scope), rest),
            None => return false,
        },
        None => (None, name),
    };
    let valid_segment = |value: &str, allow_upper: bool| -> bool {
        let mut chars = value.chars();
        match chars.next() {
            Some(first) if first.is_ascii_lowercase() || first.is_ascii_digit() => {}
            _ => return false,
        }
        chars.all(|c| {
            c.is_ascii_lowercase() || c.is_ascii_digit() || c == '.' || c == '_' || c == '-' || (allow_upper && c.is_ascii_uppercase())
        })
    };
    if let Some(scope) = scope {
        if !valid_segment(scope, false) {
            return false;
        }
    }
    valid_segment(rest, false)
}

/// Version range: only JSON-safe characters accepted by npm ranges (^1.2.3, ~2.0.0, latest, >=1 <2).
fn valid_npm_version(version: &str) -> bool {
    let value = version.trim();
    if value.is_empty() || value.len() > 64 {
        return false;
    }
    let allowed = value
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '*' | '^' | '~' | '<' | '>' | '=' | '|' | '.' | '+' | '-' | ' '));
    allowed && value.chars().any(|c| c.is_ascii_alphanumeric() || c == '*')
}

/// Side-effect import specifier: must start with a registry package and stay inside it.
fn valid_npm_import_specifier(specifier: &str) -> bool {
    if specifier.is_empty() || specifier.len() > 200 || specifier.contains("..") || specifier.contains("//") {
        return false;
    }
    let allowed = specifier
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '@' | '.' | '_' | '/' | '-'));
    if !allowed {
        return false;
    }
    let package = if let Some(rest) = specifier.strip_prefix('@') {
        match rest.split_once('/') {
            Some((scope, after)) => format!("@{scope}/{}", after.split('/').next().unwrap_or("")),
            None => return false,
        }
    } else {
        specifier.split('/').next().unwrap_or("").to_string()
    };
    valid_npm_package_name(&package) && (specifier == package || specifier.starts_with(&format!("{package}/")))
}

fn tauri_cli_package_json(app_version: &str, dependencies: &[NpmDependency]) -> Result<String, String> {
    let mut deps = serde_json::Map::new();
    for (name, version) in [
        ("react", "^19.0.0"),
        ("react-dom", "^19.0.0"),
        ("@tauri-apps/api", "^2"),
        // The generated runtime renders the built-in Icon component with lucide-react.
        ("lucide-react", "^0.468.0"),
    ] {
        deps.insert(name.to_string(), serde_json::Value::String(version.to_string()));
    }
    for dependency in dependencies {
        let name = dependency.name.trim();
        let version = dependency.version.trim();
        if !valid_npm_package_name(name) {
            return Err(format!("Некорректное имя npm-пакета «{name}» в запросе сборки."));
        }
        if !valid_npm_version(version) {
            return Err(format!("Некорректная версия «{version}» для npm-пакета {name}."));
        }
        if name == "lucide-react" {
            // A version pinned by the project or an extension wins over the runtime default.
            deps.insert(name.to_string(), serde_json::Value::String(version.to_string()));
            continue;
        }
        if let Some(core) = deps.get(name) {
            let core_version = core.as_str().unwrap_or("");
            if core_version != version {
                return Err(format!("npm-пакет {name} версии {version} конфликтует с версией ядра {core_version}."));
            }
            continue;
        }
        deps.insert(name.to_string(), serde_json::Value::String(version.to_string()));
    }
    let package = serde_json::json!({
        "name": "tauri-studio-generated-app",
        "private": true,
        "version": app_version,
        "type": "module",
        "scripts": {
            "dev": "vite --host 0.0.0.0",
            "build": "tsc --noEmit && vite build",
            "preview": "vite preview"
        },
        "dependencies": serde_json::Value::Object(deps),
        "devDependencies": {
            "@types/react": "^19.0.0",
            "@types/react-dom": "^19.0.0",
            "@vitejs/plugin-react": "^4.3.4",
            "typescript": "^5.6.3",
            "vite": "^6.0.0"
        }
    });
    let mut text = serde_json::to_string_pretty(&package).map_err(|e| e.to_string())?;
    text.push('\n');
    Ok(text)
}

fn index_html(title: &str) -> String {
    let escaped = title.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;");
    format!(
        "<!doctype html>\n<html lang=\"ru\">\n  <head>\n    <meta charset=\"UTF-8\" />\n    <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\n    <title>{escaped}</title>\n  </head>\n  <body>\n    <div id=\"root\"></div>\n    <script type=\"module\" src=\"/src/main.tsx\"></script>\n  </body>\n</html>\n"
    )
}

fn vite_config_js() -> &'static str {
    "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({\n  plugins: [react()],\n  clearScreen: false,\n  server: { port: 1420, strictPort: true },\n});\n"
}

fn tsconfig_json() -> &'static str {
    r#"{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "Bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true
  },
  "include": ["src"]
}
"#
}

fn main_tsx(imports: &[String]) -> Result<String, String> {
    let mut lines = vec![
        "import React from 'react';".to_string(),
        "import { createRoot } from 'react-dom/client';".to_string(),
    ];
    let mut seen = std::collections::BTreeSet::new();
    for specifier in imports {
        let value = specifier.trim();
        if value.is_empty() {
            continue;
        }
        if !valid_npm_import_specifier(value) {
            return Err(format!("Недопустимый путь импорта npm-пакета «{value}» в запросе сборки."));
        }
        if seen.insert(value.to_string()) {
            lines.push(format!("import '{value}';"));
        }
    }
    lines.push("import App from './App';".to_string());
    lines.push("import './style.css';".to_string());
    lines.push(String::new());
    lines.push("createRoot(document.getElementById('root')!).render(".to_string());
    lines.push("  <React.StrictMode>".to_string());
    lines.push("    <App />".to_string());
    lines.push("  </React.StrictMode>,".to_string());
    lines.push(");".to_string());
    lines.push(String::new());
    Ok(lines.join("\n"))
}

fn base_css() -> &'static str {
    "*, *::before, *::after { box-sizing: border-box; }\nhtml, body, #root { margin: 0; width: 100%; height: 100%; overflow: hidden; }\nbody { font-family: Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background: #080b14; -webkit-font-smoothing: antialiased; }\nbutton, input, select, textarea { font: inherit; color: inherit; }\n"
}

fn valid_crate_dependency_name(name: &str) -> bool {
    let mut chars = name.chars();
    match chars.next() {
        Some(first) if first.is_ascii_alphabetic() => {}
        _ => return false,
    }
    name.len() <= 64 && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn valid_cargo_feature(feature: &str) -> bool {
    !feature.is_empty()
        && feature.len() <= 64
        && feature
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '+' | '.' | '/'))
}

fn valid_plugin_init(name: &str) -> bool {
    name.starts_with("tauri_plugin_")
        && name.len() <= 80
        && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

fn valid_capability_permission(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 80
        && name
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '_' | '-' | ':'))
}

fn build_cargo_toml(dependencies: &[CargoDependency]) -> Result<String, String> {
    let mut seen = std::collections::BTreeSet::new();
    let mut extra_lines: Vec<String> = Vec::new();
    for dependency in dependencies {
        let name = dependency.name.trim();
        if !valid_crate_dependency_name(name) {
            return Err(format!("Некорректное имя Rust-крейта «{name}» в запросе сборки."));
        }
        if ["tauri", "serde", "serde_json", "tauri-build"].contains(&name) {
            return Err(format!("Крейт {name} входит в ядро сгенерированного приложения и не может быть переопределён каталогом."));
        }
        if !seen.insert(name.to_string()) {
            return Err(format!("Крейт {name} указан в зависимостях дважды."));
        }
        let version = dependency.version.trim();
        if version.is_empty() || !valid_npm_version(version) {
            return Err(format!("Некорректная версия «{version}» для крейта {name}."));
        }
        let mut features: Vec<String> = Vec::new();
        for feature in &dependency.features {
            let value = feature.trim();
            if value.is_empty() {
                continue;
            }
            if !valid_cargo_feature(value) {
                return Err(format!("Некорректное имя feature «{value}» для крейта {name}."));
            }
            if !features.contains(&value.to_string()) {
                features.push(value.to_string());
            }
        }
        if let Some(plugin_init) = dependency.plugin_init.as_deref().map(str::trim).filter(|value| !value.is_empty()) {
            if !valid_plugin_init(plugin_init) {
                return Err(format!("Некорректное имя инициализации плагина «{plugin_init}» для крейта {name}."));
            }
        }
        for permission in &dependency.permissions {
            let value = permission.trim();
            if value.is_empty() {
                continue;
            }
            if !valid_capability_permission(value) {
                return Err(format!("Некорректное имя разрешения Tauri «{value}» для крейта {name}."));
            }
        }
        let features_part = if features.is_empty() {
            String::new()
        } else {
            format!(
                ", features = [{}]",
                features.iter().map(|value| format!("\"{value}\"")).collect::<Vec<_>>().join(", ")
            )
        };
        extra_lines.push(format!("{name} = {{ version = \"{version}\"{features_part} }}"));
    }
    let mut deps_block = String::from("tauri = { version = \"2\", features = [] }\nserde = { version = \"1\", features = [\"derive\"] }\nserde_json = \"1\"\n");
    for line in extra_lines {
        deps_block.push_str(&line);
        deps_block.push('\n');
    }
    Ok(format!(
        r#"[package]
name = "tauri-studio-app"
version = "{version}"
description = "Generated by Tauri Studio 0.2.2"
authors = ["Tauri Studio"]
edition = "2021"

[lib]
name = "tauri_studio_app_lib"
crate-type = ["staticlib", "cdylib", "rlib"]

[build-dependencies]
tauri-build = {{ version = "2", features = [] }}

[dependencies]
{deps_block}
[features]
custom-protocol = ["tauri/custom-protocol"]
"#,
        version = "0.1.0",
        deps_block = deps_block
    ))
}

fn build_lib_rs(plugin_inits: &[String]) -> Result<String, String> {
    let mut seen = std::collections::BTreeSet::new();
    let mut lines: Vec<String> = vec![
        "#[cfg_attr(mobile, tauri::mobile_entry_point)]".to_string(),
        "pub fn run() {".to_string(),
        "    tauri::Builder::default()".to_string(),
    ];
    for plugin in plugin_inits {
        let name = plugin.trim();
        if name.is_empty() {
            continue;
        }
        if !valid_plugin_init(name) {
            return Err(format!("Некорректное имя инициализации плагина «{name}»."));
        }
        if !seen.insert(name.to_string()) {
            continue;
        }
        lines.push(format!("        .plugin({name}::init())"));
    }
    lines.push("        .run(tauri::generate_context!())".to_string());
    lines.push("        .expect(\"error while running Tauri application\");".to_string());
    lines.push("}".to_string());
    lines.push(String::new());
    Ok(lines.join("\n"))
}

fn build_capabilities_json(permissions: &[String]) -> Result<String, String> {
    let mut list: Vec<String> = vec!["core:default".to_string()];
    for permission in permissions {
        let value = permission.trim();
        if value.is_empty() {
            continue;
        }
        if !valid_capability_permission(value) {
            return Err(format!("Некорректное имя разрешения Tauri «{value}»."));
        }
        if !list.iter().any(|entry| entry == value) {
            list.push(value.to_string());
        }
    }
    let value = serde_json::json!({
        "$schema": "../gen/schemas/desktop-schema.json",
        "identifier": "default",
        "description": "Capabilities generated by Tauri Studio catalog",
        "windows": ["main"],
        "permissions": list
    });
    let mut text = serde_json::to_string_pretty(&value).map_err(|e| e.to_string())?;
    text.push('\n');
    Ok(text)
}

fn build_main_rs() -> &'static str {
    "#![cfg_attr(not(debug_assertions), windows_subsystem = \"windows\")]\n\nfn main() {\n    tauri_studio_app_lib::run();\n}\n"
}

fn app_display_name(project_name: &str) -> String {
    let trimmed = project_name.trim();
    if trimmed.is_empty() { "Tauri App".to_string() } else { trimmed.chars().take(80).collect() }
}

/// Runs the whole generation + build pipeline. Returns `Err` only for invalid
/// requests or host mismatches; tool failures are reported in `BuildResult`.
fn run_build(request: BuildRequest) -> Result<BuildResult, String> {
    let started = Instant::now();
    let target = request.target.as_str();
    let format = request.format.as_str();
    let host = host_name();

    let allowed = formats_for(target);
    if allowed.is_empty() {
        return Err(format!("Неизвестная целевая платформа «{target}». Допустимы: windows, macos, linux, android, ios."));
    }
    if !allowed.contains(&format) {
        return Err(format!("Формат «{format}» не поддерживается для платформы {target}. Допустимые форматы: {}.", allowed.join(", ")));
    }
    if target == "ios" && host != "macos" {
        return Err(format!("Сборка iOS возможна только на macOS с Xcode. Текущая ОС: {host}."));
    }
    if ["windows", "macos", "linux"].contains(&target) && target != host {
        return Err(format!("Нельзя достоверно собрать {target}-пакет на хосте {host}. Запустите сборку на целевой ОС или используйте CI runner с этой ОС."));
    }
    if request.files.is_empty() {
        return Err("Не переданы исходные файлы приложения (App.tsx и runtime.tsx).".into());
    }

    let project_name = app_display_name(&request.project_name);
    let identifier = request.identifier.trim().to_string();
    if !valid_identifier(&identifier) || !identifier.contains('.') {
        return Err("Идентификатор приложения должен выглядеть как com.example.app (латинские буквы, цифры, точки, дефис; минимум одна точка).".into());
    }
    let app_version = request.app_version.trim().to_string();
    if !valid_version(&app_version) {
        return Err("Версия приложения должна иметь формат SemVer, например 1.0.0.".into());
    }
    let width = request.window_width.clamp(320, 7680);
    let height = request.window_height.clamp(320, 4320);

    // Stable per-application folder so repeated builds reuse Cargo and npm caches.
    let builds_root = std::env::temp_dir().join("tauri-studio-builds");
    let dir = builds_root.join(slugify(&identifier, "tauri-app"));
    std::fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать папку сборки {}: {e}", dir.display()))?;

    let incremental = dir.join("src-tauri").join("Cargo.toml").is_file();
    let mut log = String::new();
    log.push_str(&format!(
        "Tauri Studio 0.2.2 · менеджер сборки\nПриложение: {project_name} ({identifier}) версии {app_version}\nЦель: {target} · формат: {format} · профиль: {} · хост: {host}\nПапка сборки: {}\nРежим: {}\n",
        if request.debug { "debug" } else { "release" },
        dir.display(),
        if incremental { "повторная сборка в существующей папке" } else { "первичная генерация проекта" }
    ));

    if request.clean {
        log.push_str("\nОчистка перед сборкой:\n");
        for relative in ["src-tauri/target", "dist", "src-tauri/gen"] {
            let path = dir.join(relative);
            if path.exists() {
                match std::fs::remove_dir_all(&path) {
                    Ok(_) => log.push_str(&format!("  удалено: {relative}\n")),
                    Err(error) => log.push_str(&format!("  не удалось удалить {relative}: {error}\n")),
                }
            }
        }
    }

    /* ------------------------- 1. Generated sources ------------------------- */
    let package_json = tauri_cli_package_json(&app_version, &request.npm_dependencies)?;
    let main_tsx = main_tsx(&request.npm_imports)?;
    write_safe_file(&dir, "package.json", &package_json)?;
    write_safe_file(&dir, "index.html", &index_html(&project_name))?;
    write_safe_file(&dir, "vite.config.ts", vite_config_js())?;
    write_safe_file(&dir, "tsconfig.json", tsconfig_json())?;
    write_safe_file(&dir, "src/main.tsx", &main_tsx)?;
    write_safe_file(&dir, "src/style.css", base_css())?;
    for file in &request.files {
        write_safe_file(&dir, &file.path, &file.contents)?;
    }
    log.push_str(&format!(
        "\nЗаписаны исходники приложения: {}.\n",
        request.files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>().join(", ")
    ));
    if request.npm_dependencies.is_empty() {
        log.push_str("npm-пакеты: только ядро (react, react-dom, @tauri-apps/api, lucide-react).\n");
    } else {
        log.push_str(&format!(
            "npm-пакеты: {}.\nИмпорты побочного действия в src/main.tsx: {}.\n",
            request.npm_dependencies.iter().map(|d| format!("{}@{}", d.name, d.version)).collect::<Vec<_>>().join(", "),
            if request.npm_imports.is_empty() { "нет".to_string() } else { request.npm_imports.join(", ") }
        ));
    }

    /* --------------------------- 2. Tauri config ---------------------------- */
    let mut config = serde_json::json!({
        "$schema": "https://schema.tauri.app/config/2",
        "productName": project_name,
        "version": app_version,
        "identifier": identifier,
        "build": {
            "beforeDevCommand": "npm run dev",
            "devUrl": "http://localhost:1420",
            "beforeBuildCommand": "npm run build",
            "frontendDist": "../dist"
        },
        "app": {
            "windows": [{
                "title": project_name,
                "width": width,
                "height": height,
                "minWidth": width.min(960),
                "minHeight": height.min(640),
                "resizable": true
            }],
            "security": { "csp": null }
        },
        "bundle": {
            "active": true,
            "targets": "all",
            "category": "DeveloperTool",
            "shortDescription": if request.description.trim().is_empty() { project_name.clone() } else { request.description.trim().chars().take(120).collect() },
            "icon": ["icons/32x32.png", "icons/128x128.png", "icons/128x128@2x.png", "icons/icon.icns", "icons/icon.ico"]
        }
    });
    if !request.author.trim().is_empty() {
        config["bundle"]["publisher"] = serde_json::Value::String(request.author.trim().chars().take(80).collect());
    }
    if let Some(signing) = request.signing.as_ref() {
        if let Some(value) = signing.windows_thumbprint.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
            config["bundle"]["windows"] = serde_json::json!({
                "certificateThumbprint": value,
                "digestAlgorithm": "sha256",
                "timestampUrl": "http://timestamp.digicert.com"
            });
        }
        if target == "macos" || target == "ios" {
            if let Some(value) = signing.macos_identity.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
                config["bundle"]["macOS"] = serde_json::json!({ "signingIdentity": value });
            }
        }
    }
    let cargo_toml = build_cargo_toml(&request.cargo_dependencies)?;
    let plugin_inits: Vec<String> = request
        .cargo_dependencies
        .iter()
        .filter_map(|dependency| dependency.plugin_init.clone())
        .collect();
    let lib_rs = build_lib_rs(&plugin_inits)?;
    let permissions: Vec<String> = request
        .cargo_dependencies
        .iter()
        .flat_map(|dependency| dependency.permissions.clone())
        .collect();
    let capabilities_json = build_capabilities_json(&permissions)?;
    write_safe_file(&dir, "src-tauri/tauri.conf.json", &serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?)?;
    write_safe_file(&dir, "src-tauri/Cargo.toml", &cargo_toml)?;
    write_safe_file(&dir, "src-tauri/build.rs", "fn main() {\n    tauri_build::build()\n}\n")?;
    write_safe_file(&dir, "src-tauri/src/lib.rs", &lib_rs)?;
    write_safe_file(&dir, "src-tauri/src/main.rs", build_main_rs())?;
    write_safe_file(&dir, "src-tauri/capabilities/default.json", &capabilities_json)?;
    if !request.cargo_dependencies.is_empty() {
        log.push_str(&format!(
            "\nCargo-зависимости каталога: {}.\nПлагины инициализированы в src-tauri/src/lib.rs: {}.\nРазрешения в capabilities/default.json: {}.\n",
            request
                .cargo_dependencies
                .iter()
                .map(|dependency| format!("{}@{}", dependency.name, dependency.version))
                .collect::<Vec<_>>()
                .join(", "),
            if plugin_inits.is_empty() { "нет".to_string() } else { plugin_inits.join(", ") },
            if permissions.is_empty() { "core:default".to_string() } else { ["core:default".to_string(), permissions.join(", ")].join(", ") }
        ));
    }

    let icon_source = dir.join("app-icon.png");
    std::fs::write(&icon_source, include_bytes!("../resources/app-icon.png")).map_err(|e| format!("Не удалось записать иконку приложения: {e}"))?;

    let finish = |log: String, success: bool, exit_code: Option<i32>, incremental: bool| -> BuildResult {
        let artifacts_dir = match target {
            "android" => dir.join("src-tauri/gen/android/app/build/outputs"),
            "ios" => dir.join("src-tauri/gen/apple"),
            _ => dir.join("src-tauri/target").join(if request.debug { "debug" } else { "release" }).join("bundle"),
        };
        let mut artifacts = Vec::new();
        if artifacts_dir.is_dir() {
            collect_artifacts(&artifacts_dir, &artifacts_dir, 0, &mut artifacts);
        }
        let mut notes: Vec<String> = Vec::new();
        if target == "ios" {
            let has_ipa = artifacts.iter().any(|a| a.name.to_ascii_lowercase().ends_with(".ipa"));
            if success && !has_ipa {
                notes.push("iOS-приложение скомпилировано, но файл IPA не появился в каталоге результатов. Tauri Studio не имитирует IPA: откройте созданный Xcode-проект (src-tauri/gen/apple) и выполните Archive → Distribute App в Xcode, либо настройте экспорт в Tauri CLI вручную.".into());
            }
        }
        if success && artifacts.is_empty() {
            notes.push(format!("Команда завершилась успешно, но файлы результатов не найдены в {}. Проверьте журнал сборки.", artifacts_dir.display()));
        }
        BuildResult {
            success,
            exit_code,
            log,
            project_dir: dir.display().to_string(),
            artifacts_dir: artifacts_dir.display().to_string(),
            artifacts,
            notes,
            duration_ms: started.elapsed().as_millis() as u64,
            target: target.to_string(),
            format: format.to_string(),
            incremental,
        }
    };

    /* ------------------------------ 3. Icons -------------------------------- */
    let icon_code = match run_logged("cargo", &["tauri", "icon", "app-icon.png"], &dir, &mut log, None) {
        Ok(code) => code,
        Err(error) => {
            log.push_str(&format!("\nОШИБКА: {error}\n"));
            return Ok(finish(log, false, None, incremental));
        }
    };
    if icon_code != 0 {
        log.push_str("\nНе удалось сгенерировать иконки приложения (cargo tauri icon). Проверьте установку Tauri CLI.\n");
        return Ok(finish(log, false, Some(icon_code), incremental));
    }

    /* --------------------------- 4. npm install ------------------------------ */
    let npm_code = if cfg!(target_os = "windows") {
        run_logged("cmd", &["/C", "npm", "install", "--no-audit", "--no-fund"], &dir, &mut log, None)
    } else {
        run_logged("npm", &["install", "--no-audit", "--no-fund"], &dir, &mut log, None)
    };
    let npm_code = match npm_code {
        Ok(code) => code,
        Err(error) => {
            log.push_str(&format!("\nОШИБКА: {error}\n"));
            return Ok(finish(log, false, None, incremental));
        }
    };
    if npm_code != 0 {
        log.push_str("\nУстановка npm-зависимостей завершилась с ошибкой.\n");
        return Ok(finish(log, false, Some(npm_code), incremental));
    }

    /* ---------------------- 5. Mobile project init -------------------------- */
    if target == "android" || target == "ios" {
        let platform = target;
        let gen_dir = dir.join("src-tauri").join("gen").join(platform);
        if gen_dir.is_dir() {
            log.push_str(&format!("\nМобильный проект {platform} уже инициализирован — пропускаю init.\n"));
        } else {
            let init_code = match run_logged("cargo", &["tauri", platform, "init"], &dir, &mut log, None) {
                Ok(code) => code,
                Err(error) => {
                    log.push_str(&format!("\nОШИБКА: {error}\n"));
                    return Ok(finish(log, false, None, incremental));
                }
            };
            if init_code != 0 {
                log.push_str(&format!("\nИнициализация мобильного проекта ({platform}) завершилась с ошибкой.\n"));
                return Ok(finish(log, false, Some(init_code), incremental));
            }
        }
    }

    /* ---------------------------- 6. Tauri build ----------------------------- */
    let mut args: Vec<&str> = Vec::new();
    match target {
        "windows" => args.extend(["tauri", "build", "--bundles", format]),
        "macos" => args.extend(["tauri", "build", "--bundles", format]),
        "linux" => args.extend(["tauri", "build", "--bundles", format]),
        "android" => {
            args.extend(["tauri", "android", "build", if format == "aab" { "--aab" } else { "--apk" }]);
        }
        "ios" => args.extend(["tauri", "ios", "build"]),
        _ => unreachable!(),
    }
    if request.debug {
        args.push("--debug");
    }
    log.push_str("\nЗапуск сборочной команды Tauri CLI…\n");
    let code = match run_logged("cargo", &args, &dir, &mut log, request.signing.as_ref()) {
        Ok(code) => code,
        Err(error) => {
            log.push_str(&format!("\nОШИБКА: {error}\n"));
            return Ok(finish(log, false, None, incremental));
        }
    };
    let success = code == 0;
    log.push_str(&format!(
        "\n{} (код завершения: {code})\nДлительность: {:.1} с\n",
        if success { "СБОРКА УСПЕШНА" } else { "СБОРКА ЗАВЕРШИЛАСЬ С ОШИБКОЙ" },
        started.elapsed().as_secs_f64()
    ));
    Ok(finish(log, success, Some(code), incremental))
}

#[tauri::command]
async fn run_platform_build(request: BuildRequest) -> Result<BuildResult, String> {
    tauri::async_runtime::spawn_blocking(move || run_build(request))
        .await
        .map_err(|e| format!("Сборочный поток завершился аварийно: {e}"))?
}

/* -------------------------------------------------------------------------- */
/*  Entry point                                                               */
/* -------------------------------------------------------------------------- */

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            read_text_file,
            write_text_file,
            project_sha256,
            inspect_build_environment,
            plan_environment_install,
            install_environment_dependencies,
            verify_signing_setup,
            ensure_permanent_android_key,
            load_permanent_android_key,
            list_project_folder,
            create_project_folder,
            run_platform_build,
            catalog::catalog_toolchain_report,
            catalog::catalog_install_npm,
            catalog::catalog_remove_npm,
            catalog::catalog_install_crate,
            catalog::catalog_remove_crate
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tauri application");
}
