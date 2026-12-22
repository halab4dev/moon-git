// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // git starts this same program as its credential helper
    // ("moongit --git-credential get"): answer it, and don't open a window.
    let args: Vec<String> = std::env::args().collect();
    if args
        .iter()
        .any(|arg| arg == moongit_lib::CREDENTIAL_HELPER_ARG)
    {
        std::process::exit(moongit_lib::credential_helper(&args));
    }
    #[cfg(target_os = "linux")]
    prefer_x11_on_wayland();
    moongit_lib::run()
}

/// On a Wayland session, run GTK through XWayland instead.
///
/// Why: right-click menus pop up "at the mouse", and GTK finds the mouse by
/// asking for its position on the whole screen. Wayland doesn't tell apps
/// that, so the menu appeared in the wrong place, or could not be shown at
/// all ("doesn't have a parent") and the app froze waiting for it.
/// Under X11 it is exact.
///
/// Some desktops export GDK_BACKEND=wayland for every app, so we override
/// it too. MOONGIT_WAYLAND=1 keeps native Wayland (e.g. to test it).
#[cfg(target_os = "linux")]
fn prefer_x11_on_wayland() {
    let on_wayland = std::env::var_os("WAYLAND_DISPLAY").is_some();
    let has_x11 = std::env::var_os("DISPLAY").is_some(); // XWayland running
    let keep_wayland = std::env::var_os("MOONGIT_WAYLAND").is_some();
    if on_wayland && has_x11 && !keep_wayland {
        // SAFETY: called first thing in main, before any other thread exists.
        unsafe { std::env::set_var("GDK_BACKEND", "x11") };
    }
}
