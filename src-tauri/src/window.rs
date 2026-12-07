//! "Light mode while playing": when the game starts, the launcher destroys its
//! WebView2 window (the part that costs ~300 MB of RAM) and keeps only this
//! small Rust process, which still pipes larp's output to logs\play.log and
//! waits for the game to exit. When the game exits, the window is rebuilt and
//! shows the session result (crash diagnosis included).

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager, WebviewWindowBuilder};

static UI_HIDDEN_FOR_GAME: AtomicBool = AtomicBool::new(false);

/// True while the window is closed because the game is running. Used to keep
/// the process alive when its last window closes.
pub fn ui_hidden_for_game() -> bool {
    UI_HIDDEN_FOR_GAME.load(Ordering::SeqCst)
}

pub fn hide_ui_for_game(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        UI_HIDDEN_FOR_GAME.store(true, Ordering::SeqCst);
        if w.destroy().is_err() {
            UI_HIDDEN_FOR_GAME.store(false, Ordering::SeqCst);
        }
    }
}

pub fn restore_ui(app: &AppHandle) {
    if !UI_HIDDEN_FOR_GAME.swap(false, Ordering::SeqCst) {
        return;
    }
    let app2 = app.clone();
    // Window creation must happen on the main thread.
    let _ = app.run_on_main_thread(move || {
        if app2.get_webview_window("main").is_some() {
            return;
        }
        if let Some(cfg) = app2.config().app.windows.first().cloned() {
            if let Ok(builder) = WebviewWindowBuilder::from_config(&app2, &cfg) {
                if let Ok(w) = builder.build() {
                    let _ = w.set_focus();
                }
            }
        }
    });
}
