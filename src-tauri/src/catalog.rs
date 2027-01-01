//! Native catalog operations: real npm / Cargo installs and removals inside the
//! same per-application workspace that `run_platform_build` uses.
//!
//! Rules:
//! * package names, versions and features are strictly validated; commands are
//!   always spawned without a shell (Windows uses `cmd /C npm` only because npm
//!   is a .cmd shim);
//! * npm installs pass `--ignore-scripts --no-audit --no-fund`;
//! * the build workspace and its minimal skeleton (`package.json`,
//!   `src-tauri/Cargo.toml`) are created on demand so installs work before the
//!   first build;
//! * every result returns the real exit code and combined stdout/stderr log.

use serde::Serialize;
use std::fs::File;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const WORKSPACE_ROOT: &str = "tauri-studio-builds";
const INSTALL_TIMEOUT_SECS: u64 = 300;
const REMOVE_TIMEOUT_SECS: u64 = 180;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainReport {
    #[serde(skip_serializing_if = "Option::is_none")]
    node: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    npm: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    cargo: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    rustc: Option<String>,
    os: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogCommandResult {
    success: bool,
    exit_code: Option<i32>,
    log: String,
    command: String,
    workspace: String,
    duration_ms: u64,
}

fn valid_crate_name(name: &str) -> bool {
    let mut chars = name.chars();
    match chars.next() {
        Some(first) if first.is_ascii_alphabetic() => {}
        _ => return false,
    }
    name.len() <= 64 && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

fn valid_feature(feature: &str) -> bool {
    !feature.is_empty()
        && feature.len() <= 64
        && feature
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '+' | '.' | '/'))
}

fn workspace_dir(identifier: &str) -> Result<PathBuf, String> {
    let id = identifier.trim();
    if !crate::valid_identifier(id) || !id.contains('.') {
        return Err("Идентификатор приложения должен выглядеть как com.example.app.".into());
    }
    let dir = std::env::temp_dir()
        .join(WORKSPACE_ROOT)
        .join(crate::slugify(id, "tauri-app"));
    std::fs::create_dir_all(&dir).map_err(|e| format!("Не удалось создать рабочую папку {}: {e}", dir.display()))?;
    Ok(dir)
}

fn ensure_workspace_skeleton(dir: &Path) -> Result<(), String> {
    let package_json = dir.join("package.json");
    if !package_json.is_file() {
        let skeleton = serde_json::json!({
            "name": "tauri-studio-generated-app",
            "private": true,
            "version": "0.1.0",
            "type": "module",
            "dependencies": {}
        });
        std::fs::write(
            &package_json,
            format!("{}\n", serde_json::to_string_pretty(&skeleton).map_err(|e| e.to_string())?),
        )
        .map_err(|e| format!("Не удалось создать package.json: {e}"))?;
    }
    let src_tauri = dir.join("src-tauri");
    let cargo_toml = src_tauri.join("Cargo.toml");
    if !cargo_toml.is_file() {
        std::fs::create_dir_all(src_tauri.join("src"))
            .map_err(|e| format!("Не удалось создать папку src-tauri: {e}"))?;
        std::fs::write(
            &cargo_toml,
            "[package]\nname = \"tauri-studio-app\"\nversion = \"0.1.0\"\nedition = \"2021\"\n\n[lib]\nname = \"tauri_studio_app_lib\"\ncrate-type = [\"staticlib\", \"cdylib\", \"rlib\"]\n\n[dependencies]\n",
        )
        .map_err(|e| format!("Не удалось создать Cargo.toml: {e}"))?;
        let lib_rs = src_tauri.join("src").join("lib.rs");
        if !lib_rs.is_file() {
            let _ = std::fs::write(&lib_rs, "");
        }
    }
    Ok(())
}

fn temp_log_path(dir: &Path, suffix: &str) -> PathBuf {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    dir.join(".catalog-logs").join(format!("{}-{}-{suffix}.log", std::process::id(), stamp))
}

/// Runs a command with stdout/stderr redirected to files (no pipe deadlock),
/// kills it after `timeout`, and returns exit code + combined log.
fn run_catalog_command(
    program: &str,
    args: &[&str],
    cwd: &Path,
    display: &str,
    workspace: &Path,
    timeout: Duration,
) -> CatalogCommandResult {
    let started = Instant::now();
    let mut command = Command::new(program);
    command.args(args).current_dir(cwd).stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    let out_path = temp_log_path(workspace, "out");
    let err_path = temp_log_path(workspace, "err");
    if let Some(parent) = out_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let out_file = match File::create(&out_path) {
        Ok(file) => file,
        Err(error) => {
            return CatalogCommandResult {
                success: false,
                exit_code: None,
                log: format!("Не удалось создать файл журнала команды: {error}"),
                command: display.to_string(),
                workspace: workspace.display().to_string(),
                duration_ms: started.elapsed().as_millis() as u64,
            };
        }
    };
    let err_file = match out_file.try_clone() {
        Ok(file) => file,
        Err(error) => {
            return CatalogCommandResult {
                success: false,
                exit_code: None,
                log: format!("Не удалось подготовить журнал команды: {error}"),
                command: display.to_string(),
                workspace: workspace.display().to_string(),
                duration_ms: started.elapsed().as_millis() as u64,
            };
        }
    };
    command.stdout(Stdio::from(out_file)).stderr(Stdio::from(err_file));
    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            let _ = std::fs::remove_file(&out_path);
            let _ = std::fs::remove_file(&err_path);
            return CatalogCommandResult {
                success: false,
                exit_code: None,
                log: format!(
                    "Не удалось запустить `{program}`: {error}. Убедитесь, что инструмент установлен и доступен в PATH."
                ),
                command: display.to_string(),
                workspace: workspace.display().to_string(),
                duration_ms: started.elapsed().as_millis() as u64,
            };
        }
    };
    let mut timed_out = false;
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Some(status),
            Ok(None) => {
                if started.elapsed() >= timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    timed_out = true;
                    break None;
                }
                std::thread::sleep(Duration::from_millis(80));
            }
            Err(_) => break None,
        }
    };
    let mut log = String::new();
    if let Ok(text) = std::fs::read_to_string(&out_path) {
        log.push_str(&text);
    }
    if let Ok(text) = std::fs::read_to_string(&err_path) {
        if !text.trim().is_empty() {
            if !log.is_empty() && !log.ends_with('\n') {
                log.push('\n');
            }
            log.push_str(&text);
        }
    }
    let _ = std::fs::remove_file(&out_path);
    let _ = std::fs::remove_file(&err_path);
    if timed_out {
        if !log.is_empty() && !log.ends_with('\n') {
            log.push('\n');
        }
        log.push_str(&format!(
            "Команда остановлена по таймауту ({} с).",
            timeout.as_secs()
        ));
    }
    let exit_code = status.and_then(|value| value.code());
    let success = !timed_out && status.map(|value| value.success()).unwrap_or(false);
    if log.trim().is_empty() {
        log = if success {
            "Команда завершилась успешно (вывод пуст).".to_string()
        } else if exit_code.is_some() {
            format!("Команда завершилась с кодом {}.", exit_code.unwrap_or(-1))
        } else {
            "Команда не была выполнена.".to_string()
        };
    }
    CatalogCommandResult {
        success,
        exit_code,
        log,
        command: display.to_string(),
        workspace: workspace.display().to_string(),
        duration_ms: started.elapsed().as_millis() as u64,
    }
}

fn npm_command<'a>(args: &'a [&'a str]) -> (String, Vec<&'a str>, String) {
    if cfg!(target_os = "windows") {
        let mut full = vec!["/C", "npm"];
        full.extend_from_slice(args);
        ("cmd".to_string(), full, format!("npm {}", args.join(" ")))
    } else {
        ("npm".to_string(), args.to_vec(), format!("npm {}", args.join(" ")))
    }
}

fn npm_version() -> Option<String> {
    let (program, args, _) = npm_command(&["--version"]);
    crate::run_capture(&program, &args)
        .ok()
        .filter(|(ok, _)| *ok)
        .map(|(_, text)| crate::first_line(&text))
        .filter(|line| !line.is_empty())
}

fn version_of(program: &str, args: &[&str]) -> Option<String> {
    crate::run_capture(program, args)
        .ok()
        .filter(|(ok, _)| *ok)
        .map(|(_, text)| crate::first_line(&text))
        .filter(|line| !line.is_empty())
}

#[tauri::command]
pub async fn catalog_toolchain_report() -> Result<ToolchainReport, String> {
    tauri::async_runtime::spawn_blocking(|| {
        crate::append_cargo_to_path();
        ToolchainReport {
            node: version_of("node", &["--version"]),
            npm: npm_version(),
            cargo: version_of("cargo", &["--version"]),
            rustc: version_of("rustc", &["--version"]),
            os: std::env::consts::OS.to_string(),
        }
    })
    .await
    .map_err(|e| format!("Не удалось собрать отчёт о тулчейне: {e}"))
}

#[tauri::command]
pub async fn catalog_install_npm(
    identifier: String,
    package: String,
    version: String,
) -> Result<CatalogCommandResult, String> {
    let name = package.trim().to_string();
    let range = version.trim().to_string();
    if !crate::valid_npm_package_name(&name) {
        return Err(format!("Некорректное имя npm-пакета «{name}»."));
    }
    if !crate::valid_npm_version(&range) {
        return Err(format!("Некорректная версия «{range}» для npm-пакета {name}."));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let workspace = workspace_dir(&identifier)?;
        ensure_workspace_skeleton(&workspace)?;
        let spec = format!("{name}@{range}");
        let args = [
            "install",
            "--ignore-scripts",
            "--no-audit",
            "--no-fund",
            spec.as_str(),
        ];
        let (program, full_args, display) = npm_command(&args);
        Ok(run_catalog_command(
            &program,
            &full_args,
            &workspace,
            &display,
            &workspace,
            Duration::from_secs(INSTALL_TIMEOUT_SECS),
        ))
    })
    .await
    .map_err(|e| format!("Установка npm завершилась аварийно: {e}"))?
}

#[tauri::command]
pub async fn catalog_remove_npm(identifier: String, package: String) -> Result<CatalogCommandResult, String> {
    let name = package.trim().to_string();
    if !crate::valid_npm_package_name(&name) {
        return Err(format!("Некорректное имя npm-пакета «{name}»."));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let workspace = workspace_dir(&identifier)?;
        ensure_workspace_skeleton(&workspace)?;
        let args = ["uninstall", "--no-audit", "--no-fund", name.as_str()];
        let (program, full_args, display) = npm_command(&args);
        Ok(run_catalog_command(
            &program,
            &full_args,
            &workspace,
            &display,
            &workspace,
            Duration::from_secs(REMOVE_TIMEOUT_SECS),
        ))
    })
    .await
    .map_err(|e| format!("Удаление npm-пакета завершилось аварийно: {e}"))?
}

#[tauri::command]
pub async fn catalog_install_crate(
    identifier: String,
    package: String,
    version: String,
    features: Option<Vec<String>>,
) -> Result<CatalogCommandResult, String> {
    let name = package.trim().to_string();
    let range = version.trim().to_string();
    if !valid_crate_name(&name) {
        return Err(format!("Некорректное имя Rust-крейта «{name}»."));
    }
    if name == "tauri" || name == "serde" || name == "serde_json" {
        return Err(format!("Крейт {name} входит в ядро сгенерированного приложения и не добавляется каталогом."));
    }
    if !crate::valid_npm_version(&range) {
        return Err(format!("Некорректная версия «{range}» для крейта {name}."));
    }
    let mut clean_features: Vec<String> = Vec::new();
    for feature in features.unwrap_or_default() {
        let value = feature.trim().to_string();
        if value.is_empty() {
            continue;
        }
        if !valid_feature(&value) {
            return Err(format!("Некорректное имя feature «{value}» для крейта {name}."));
        }
        if !clean_features.contains(&value) {
            clean_features.push(value);
        }
    }
    if clean_features.len() > 32 {
        return Err("Слишком много features (максимум 32).".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        crate::append_cargo_to_path();
        let workspace = workspace_dir(&identifier)?;
        ensure_workspace_skeleton(&workspace)?;
        let src_tauri = workspace.join("src-tauri");
        let spec = format!("{name}@{range}");
        let feature_list = clean_features.join(",");
        let mut args: Vec<&str> = vec!["add", spec.as_str()];
        if !feature_list.is_empty() {
            args.push("--features");
            args.push(feature_list.as_str());
        }
        let display = format!(
            "cargo add {}{}",
            spec,
            if feature_list.is_empty() {
                String::new()
            } else {
                format!(" --features {feature_list}")
            }
        );
        Ok(run_catalog_command(
            "cargo",
            &args,
            &src_tauri,
            &display,
            &workspace,
            Duration::from_secs(INSTALL_TIMEOUT_SECS),
        ))
    })
    .await
    .map_err(|e| format!("Установка крейта завершилась аварийно: {e}"))?
}

#[tauri::command]
pub async fn catalog_remove_crate(identifier: String, package: String) -> Result<CatalogCommandResult, String> {
    let name = package.trim().to_string();
    if !valid_crate_name(&name) {
        return Err(format!("Некорректное имя Rust-крейта «{name}»."));
    }
    if name == "tauri" || name == "serde" || name == "serde_json" {
        return Err(format!("Крейт {name} входит в ядро сгенерированного приложения и не удаляется каталогом."));
    }
    tauri::async_runtime::spawn_blocking(move || {
        crate::append_cargo_to_path();
        let workspace = workspace_dir(&identifier)?;
        ensure_workspace_skeleton(&workspace)?;
        let src_tauri = workspace.join("src-tauri");
        let display = format!("cargo remove {name}");
        Ok(run_catalog_command(
            "cargo",
            &["remove", name.as_str()],
            &src_tauri,
            &display,
            &workspace,
            Duration::from_secs(REMOVE_TIMEOUT_SECS),
        ))
    })
    .await
    .map_err(|e| format!("Удаление крейта завершилось аварийно: {e}"))?
}


