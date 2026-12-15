//! Essence Desktop: native core.
//!
//! What exists in this version: the window lifecycle (close to tray, start minimised, single instance), the Windows tray icon
//! and menu, the Windows startup registration, persisted settings, and a pause/resume flag for the future sync engine.
//! What does not exist yet: sign-in, the local queue, broker connectors and the updater. The status the UI shows is built
//! from real state only, so those parts report as "not connected" / "unavailable" rather than inventing values.

use std::{
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};

use serde::{Deserialize, Serialize};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as _};
use tauri_plugin_opener::OpenerExt;

const WEB_URL: &str = "https://tradesentinel.co";
const MAIN_WINDOW: &str = "main";

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase", default)]
struct Settings {
    launch_at_startup: bool,
    start_minimized: bool,
    close_to_tray: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self { launch_at_startup: false, start_minimized: false, close_to_tray: true }
    }
}

struct AppState {
    settings: Mutex<Settings>,
    paused: AtomicBool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AppStatus {
    version: String,
    os: String,
    arch: String,
    /// "idle" (no connector is running) or "paused" (the user paused synchronisation)
    engine: &'static str,
    signed_in: bool,
    settings: Settings,
    /// whether Windows really has the startup entry right now
    autostart_enabled: bool,
    settings_path: String,
    settings_file_exists: bool,
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}

fn load_settings(app: &AppHandle) -> Settings {
    settings_path(app)
        .ok()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

/// Write to a temp file and rename it over the old one, so a crash can never leave half a settings file.
fn save_settings(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let path = settings_path(app)?;
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

fn build_status(app: &AppHandle, state: &AppState) -> AppStatus {
    let settings = state.settings.lock().map(|s| s.clone()).unwrap_or_default();
    let path = settings_path(app).unwrap_or_default();
    AppStatus {
        version: env!("CARGO_PKG_VERSION").to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        engine: if state.paused.load(Ordering::SeqCst) { "paused" } else { "idle" },
        signed_in: false,
        settings,
        autostart_enabled: app.autolaunch().is_enabled().unwrap_or(false),
        settings_file_exists: path.exists(),
        settings_path: path.to_string_lossy().into_owned(),
    }
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[tauri::command]
fn get_app_status(app: AppHandle, state: State<AppState>) -> AppStatus {
    build_status(&app, &state)
}

#[tauri::command]
fn set_settings(app: AppHandle, state: State<AppState>, settings: Settings) -> Result<AppStatus, String> {
    // Windows startup first: if it fails, nothing is saved and the UI shows the real state.
    let autolaunch = app.autolaunch();
    if settings.launch_at_startup {
        autolaunch.enable().map_err(|e| e.to_string())?;
    } else {
        autolaunch.disable().map_err(|e| e.to_string())?;
    }
    save_settings(&app, &settings)?;
    if let Ok(mut current) = state.settings.lock() {
        *current = settings;
    }
    Ok(build_status(&app, &state))
}

#[tauri::command]
fn set_sync_paused(app: AppHandle, state: State<AppState>, paused: bool) -> AppStatus {
    state.paused.store(paused, Ordering::SeqCst);
    let _ = app.emit("engine-changed", ());
    build_status(&app, &state)
}

#[tauri::command]
fn open_essence_web(app: AppHandle) -> Result<(), String> {
    app.opener().open_url(WEB_URL, None::<&str>).map_err(|e| e.to_string())
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Essence Desktop", true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "Pause synchronization", true, None::<&str>)?;
    let web = MenuItem::with_id(app, "web", "Open Essence Web", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Exit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &toggle, &web, &separator, &quit])?;

    let toggle_item = toggle.clone();
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("Essence Desktop")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "open" => show_main(app),
            "toggle" => {
                let state = app.state::<AppState>();
                let now_paused = !state.paused.load(Ordering::SeqCst);
                state.paused.store(now_paused, Ordering::SeqCst);
                let _ = toggle_item.set_text(if now_paused { "Resume synchronization" } else { "Pause synchronization" });
                let _ = app.emit("engine-changed", ());
            }
            "web" => {
                let _ = app.opener().open_url(WEB_URL, None::<&str>);
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        // a second launch just brings the running app to the front
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--minimized"])))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let settings = load_settings(&handle);
            let launched_minimized = std::env::args().any(|a| a == "--minimized");
            let hide_at_start = settings.start_minimized || launched_minimized;
            app.manage(AppState { settings: Mutex::new(settings), paused: AtomicBool::new(false) });
            build_tray(&handle)?;
            if !hide_at_start {
                show_main(&handle);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() != MAIN_WINDOW {
                    return;
                }
                let state = window.app_handle().state::<AppState>();
                let close_to_tray = match state.settings.lock() {
                    Ok(settings) => settings.close_to_tray,
                    Err(_) => true,
                };
                if close_to_tray {
                    // hiding is not exiting: the app and its tray icon keep running
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![get_app_status, set_settings, set_sync_paused, open_essence_web])
        .run(tauri::generate_context!())
        .expect("error while running Essence Desktop");
}
