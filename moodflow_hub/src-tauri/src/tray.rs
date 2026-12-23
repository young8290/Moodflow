//! Windows 通知区域是隐藏桌宠之后重新打开它的入口。
use std::sync::mpsc::SyncSender;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

use crate::{WindowTarget, state::AppState};

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    let widget = MenuItem::with_id(app, "tray-widget", "显示晴晴", true, None::<&str>)?;
    let dashboard = MenuItem::with_id(app, "tray-dashboard", "打开看板", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "tray-settings", "设置", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&widget, &dashboard, &settings])?;
    let mut tray = TrayIconBuilder::with_id("moodflow")
        .tooltip("Moodflow · 晴晴")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let target = match event.id().as_ref() {
                "tray-widget" => WindowTarget::Widget,
                "tray-dashboard" => WindowTarget::Dashboard,
                "tray-settings" => WindowTarget::Settings,
                _ => return,
            };
            request(app, target);
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                request(tray.app_handle(), WindowTarget::Dashboard);
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

fn request(app: &AppHandle, target: WindowTarget) {
    let target = if app.state::<AppState>().needs_onboarding().unwrap_or(false) {
        WindowTarget::Onboarding
    } else {
        target
    };
    // 托盘回调在系统消息处理期间执行，和单实例回调一样走窗口队列。
    if let Err(error) = app.state::<SyncSender<WindowTarget>>().try_send(target) {
        crate::hlog!("托盘窗口请求未排队：{error}");
    }
}
