//! Moodflow Hub 的 Tauri 外壳（17 第 2 节的接口层）：组装基础层与领域服务、注册命令与事件、管理窗口。
//!
//! 领域逻辑都在 `moodflow-hub-core`，这里只做参数校验 → 调用领域服务 → 转成 `UiError`（ADR 0007）。

mod args;
mod capture;
mod chat;
mod cleanup;
mod comfort;
mod commands;
mod diagnostics;
mod diary;
mod error;
mod evening;
mod events;
mod focus;
mod fullscreen;
mod gateway;
mod hotkeys;
mod ime_client;
mod ime_events;
mod letter;
#[cfg(windows)]
mod mfp_pipe;
mod notify;
mod paths;
mod pets;
mod private_fs;
mod procs;
mod pulse;
mod research;
mod rest;
mod rewrite;
mod runlog;
mod schedule;
mod secrets;
mod sensing;
mod sim;
#[cfg(windows)]
mod startup_gate;
mod state;
mod sync;
mod tool_data;
#[cfg(windows)]
mod tray;
mod vault;
mod vault_platform;
mod windows;
mod workspace;

use std::path::Path;

use moodflow_hub_core::domain::consent::{self, ConsentState};
use specta_typescript::Typescript;
use tauri::Manager;
use tauri_specta::{Builder, collect_commands, collect_events};

pub use args::LaunchArgs;
pub use error::UiError;
pub use windows::WindowTarget;

const BINDINGS_HEADER: &str =
    "// 本文件由 `cargo run -p moodflow-hub --bin export-bindings` 生成，请勿手改。";

/// 命令与事件的唯一登记处：`invoke_handler` 与 TypeScript 绑定都从这里生成，两边不会走样。
pub fn specta_builder() -> Builder<tauri::Wry> {
    Builder::<tauri::Wry>::new()
        .commands(collect_commands![
            commands::get_status,
            commands::workspace::workspace_request,
            commands::sync::sync_request,
            commands::tools::tools_request,
            commands::market::market_request,
            commands::data_export,
            commands::state_explain,
            commands::submit_feedback,
            commands::self_report_set,
            commands::self_report_list,
            commands::baseline_reset,
            commands::get_routine,
            commands::demo_status,
            commands::research_dismiss,
            commands::research_clear,
            commands::pause_set,
            commands::settings_schema,
            commands::settings_get,
            commands::settings_set,
            commands::consent_get,
            commands::consent_set,
            commands::open_window,
            commands::hotkey_status,
            commands::db_rebuilt_take,
            commands::data_delete_all,
            commands::data_delete_mood,
            commands::data_import,
            commands::app_restart,
            commands::collection_get,
            commands::collection_equip,
            commands::running_apps,
            pets::pet_list,
            pets::pet_sheet,
            pets::pet_import,
            pets::pet_discover,
            pets::pet_remove,
            commands::focus_start,
            commands::focus_stop,
            commands::focus_status,
            commands::autostart_get,
            commands::diagnostics_preview,
            commands::diagnostics_export,
            commands::autostart_set,
            commands::rest_action,
            commands::ai::ai_config_get,
            commands::ai::secrets_set,
            commands::ai::ai_test_connection,
            commands::ai::ai_usage_today,
            commands::ai::ai_gateway_metrics,
            commands::ai::ai_net_log_recent,
            commands::comfort::comfort_feedback,
            commands::dashboard::comfort_list,
            commands::dashboard::day_stats,
            commands::dashboard::month_moods,
            commands::dashboard::week_stats,
            commands::practice::practice_score,
            commands::letter::letters_list,
            commands::letter::letter_read,
            commands::letter::letter_delete,
            commands::chat::chat_list_sessions,
            commands::chat::chat_get_messages,
            commands::chat::chat_set_mode,
            commands::chat::chat_search,
            commands::chat::memory_list,
            commands::chat::memory_add,
            commands::chat::memory_update,
            commands::chat::memory_delete,
            commands::chat::chat_send,
            commands::chat::chat_retry,
            commands::chat::chat_stop,
            commands::chat::chat_copy,
            commands::chat::chat_delete,
            commands::chat::chat_delete_all,
            commands::chat::safety_dismiss,
            commands::chat::safety_open,
            commands::diary::diary_generate,
            commands::diary::diary_save,
            commands::diary::diary_list,
            commands::diary::diary_delete,
            commands::schedule::schedule_list,
            commands::schedule::schedule_confirm,
            commands::schedule::schedule_ignore,
            commands::schedule::schedule_create,
            commands::schedule::schedule_update,
            commands::schedule::schedule_delete,
            commands::schedule::schedule_export_ics,
            commands::schedule::reminder_action,
            commands::schedule::reminder_missed_take,
            commands::schedule::todo_list,
            commands::schedule::todo_confirm,
            commands::schedule::todo_ignore,
            commands::schedule::todo_create,
            commands::schedule::todo_update,
            commands::schedule::todo_complete,
            commands::schedule::todo_delete,
            commands::ime::ime_schema,
            commands::ime::ime_schemes,
            commands::ime::ime_active_scheme,
            commands::ime::ime_switch_scheme,
            commands::ime::ime_config_get,
            commands::ime::ime_config_defaults,
            commands::ime::ime_config_set,
            commands::ime::ime_tools,
            commands::library::library_request,
            commands::citation::citation_request,
            commands::capture::capture_request,
            commands::vault::vault_request,
            commands::ime::plugins_list,
            commands::ime::plugins_inspect,
            commands::ime::plugins_install,
            commands::ime::plugins_uninstall,
            commands::ime::plugins_reenable,
            commands::ime::plugins_settings,
            commands::ime::plugins_save_settings,
        ])
        .events(collect_events![
            events::StatusChanged,
            events::SettingsChanged,
            events::SelfReportChanged,
            events::GatewayHealthChanged,
            events::ComfortNew,
            events::CareReduced,
            events::RestDue,
            events::CollectionChanged,
            events::FocusTick,
            events::FocusDone,
            events::ResearchInvite,
            events::ImeConfigChanged,
            events::ChatDelta,
            events::ChatDone,
            events::ChatErrorEvent,
            events::SafetyTriggered,
            events::SafetyInvite,
            events::ReviewEvening,
            events::LetterNew,
            events::ScheduleDetected,
            events::ScheduleReady,
            events::TodoDetected,
            events::TodoReady,
            events::ReminderDue,
            events::ReminderMissed,
            events::MoodTypo,
            events::TypingPulse,
        ])
}

pub fn export_bindings(path: &Path) -> anyhow::Result<()> {
    specta_builder().export(Typescript::default().header(BINDINGS_HEADER), path)?;
    Ok(())
}

fn prepare_data(launch: &LaunchArgs) -> std::io::Result<()> {
    // 删除全部数据（FR-DAT-04，ADR 0037）：上次确认删除后重启到这里，任何东西打开数据库之前先删
    if let Ok(dir) = paths::hub_data_dir() {
        let result = paths::tool_data_dir()
            .map_err(std::io::Error::other)
            .and_then(|tools| tool_data::apply_pending(&dir, &tools));
        match result {
            Ok(Some(r)) => {
                // Hub 的日志文件也一并删掉（FR-DAT-04）；输入法核心的日志归核心管
                if let Ok(logs) = paths::log_dir() {
                    runlog::remove_files(&logs);
                }
                crate::hlog!("已删除全部 Moodflow 数据（{} 个文件）", r.removed.len())
            }
            Ok(None) => {}
            // 删不掉（文件被占用）时标记留着，下次启动接着删
            Err(e) => {
                crate::hlog!("删除全部数据未完成，下次启动重试：{e}");
                return Err(e);
            }
        }
    }
    // 演示模式要在任何服务取时钟之前定下来：`--demo` 或真实库里的 `dev.demo`（ADR 0023、0025）
    let demo_key = paths::hub_data_dir().is_ok_and(|d| sim::demo_setting(&d));
    sim::set_demo(launch.demo || demo_key);
    Ok(())
}

pub fn run() {
    let launch = LaunchArgs::parse(std::env::args().skip(1));
    // The upstream Windows plugin falls through when its mutex already exists
    // but its WM_COPYDATA receiver has not been created yet. Serialize that
    // short interval across launches, including the core watchdog.
    #[cfg(windows)]
    let startup_gate = match startup_gate::StartupGate::acquire() {
        Ok(gate) => gate,
        Err(error) => {
            eprintln!("Hub startup failed: {error}");
            std::process::exit(1);
        }
    };
    let builder = specta_builder();
    let (window_requests, window_rx) = std::sync::mpsc::sync_channel::<WindowTarget>(32);

    tauri::Builder::default()
        .manage(window_requests)
        // 单实例（17 第 2.2 节第 1 步）：第二个实例把参数转交给已运行的实例后退出
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let again = LaunchArgs::parse(argv.into_iter().skip(1));
            let Some(target) = again.reopen_target() else {
                return;
            };
            // Windows delivers this callback inside WM_COPYDATA, including while
            // WebView2 pumps COM messages for the first window. Do not construct
            // another WebView inline on that reentrant window procedure.
            if let Err(error) = app
                .state::<std::sync::mpsc::SyncSender<WindowTarget>>()
                .try_send(target)
            {
                crate::hlog!("窗口请求未排队：{error}");
            }
        }))
        // 系统“另存为”对话框：设置页“导出我的数据”选保存位置（FR-DAT-03）；权限只给设置窗口，见 capabilities/settings.json
        .plugin(tauri_plugin_dialog::init())
        // 全局快捷键 Ctrl+Alt+Q / W / D（FR-ENT-04）：组合键从设置读，setup 里注册（ADR 0036）
        .plugin(hotkeys::plugin())
        // 登录 Windows 时在后台启动（FR-OPS-03，默认关闭）：写 HKCU Run 键，以 `--background` 启动。值名与安装器
        // 卸载时清理的一致；调试构建另用一个名字，免得开发机上的开发版顶掉正式版的启动项
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .app_name(if cfg!(debug_assertions) {
                    "MoodflowHubDev"
                } else {
                    "MoodflowHub"
                })
                .arg("--background")
                .build(),
        )
        .invoke_handler(builder.invoke_handler())
        .setup(move |app| {
            #[cfg(windows)]
            drop(startup_gate);
            // Only the primary instance may apply pending deletion or read the
            // persisted demo setting. Secondary launches exit in the plugin.
            prepare_data(&launch)?;
            // 日志文件（NFR-LOG-02/03）：到这里才是唯一的那个实例（第二个实例在单实例插件里就退出了，
            // 不能去滚动正在写的文件）；前面记在内存里的行会补写进去
            if let Ok(dir) = paths::log_dir() {
                runlog::open_file(&dir);
            }
            builder.mount_events(app);
            let data_dir = paths::hub_data_dir()?;
            let state = if sim::demo() {
                sim::open_demo_state(&data_dir)?
            } else {
                state::AppState::init(&data_dir)?
            };
            let needs_onboarding = state.needs_onboarding()?;
            let cfg = consent::mfp_cfg(&ConsentState::load(&state.db())?);
            app.manage(state);
            app.manage(commands::market::Runtime::default());
            vault::start(app.handle());
            capture::start(app.handle());
            // 第 4 步：AI 网关（无配置时为离线模式）
            app.manage(gateway::start(app.handle(), &data_dir));
            // 第 5 步：MFP 客户端与实时感知。Hub 是同意状态的唯一真相源，握手后立即下发 cfg
            let sensing = sensing::start(app.handle(), cfg);
            app.manage(sensing);
            cleanup::start(app.handle());
            // 暖心话：订阅总线，主动关怀与自评回应（C-04）
            comfort::start(app.handle());
            // 休息提醒：使用时长计时与四类提醒（B-08）
            notify::start(app.handle());
            rest::start(app.handle());
            focus::start(app.handle());
            // 打错字“晃一下”、打字心电图（DS-MOTION-02、FR-DSH-02，ADR 0036）
            pulse::start(app.handle());
            // 研究模式：定时自评邀请（FR-DMO-04）
            research::start(app.handle());
            // 对话与对话里的危机安全（C-07、C-08）
            chat::start(app.handle());
            workspace::start(app.handle());
            diary::start(app.handle());
            rewrite::start(app.handle());
            evening::start(app.handle());
            letter::start(app.handle());
            // 日程与待办识别、提醒调度（C-05、C-06）
            schedule::start(app.handle());

            let show_widget =
                !needs_onboarding && app.state::<state::AppState>().widget_visible()?;
            app.manage(hotkeys::Hotkeys::default());
            hotkeys::apply(app.handle());
            // 前台全屏时自动隐藏小组件（FR-WGT-01）
            fullscreen::start(app.handle());
            // 输入法配置变更：设置中心跟着刷新（ADR 0017）
            ime_events::start(app.handle());
            #[cfg(windows)]
            if let Err(error) = tray::install(app.handle()) {
                crate::hlog!("无法创建通知区域图标：{error}");
            }
            // Finish setup before WebView2 can call back into native commands.
            // Window creation pumps COM messages on Windows; creating the first
            // WebView inline can re-enter a partially initialized application.
            // A separate thread queues construction onto the running event loop.
            let handle = app.handle().clone();
            std::thread::Builder::new()
                .name("hub-startup-windows".into())
                .spawn(move || {
                    let initial = if needs_onboarding {
                        Some(WindowTarget::Onboarding)
                    } else if show_widget {
                        Some(WindowTarget::Widget)
                    } else {
                        None
                    };
                    // Second-instance requests wait behind the initial windows;
                    // they cannot reenter a first WebView still being constructed.
                    let initial = initial.into_iter().chain(launch.open).map(|t| (t, true));
                    let requests = window_rx.into_iter().map(|t| (t, false));
                    for (target, startup) in initial.chain(requests) {
                        crate::hlog!("打开窗口：{}", target.label());
                        if let Err(error) = windows::open(&handle, target) {
                            crate::hlog!("打开窗口失败：{error}");
                            if startup {
                                handle.exit(1);
                                return;
                            }
                            continue;
                        }
                        crate::hlog!("窗口已就绪：{}", target.label());
                    }
                })?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Moodflow Hub 启动失败")
        .run(|app, event| match event {
            // Hub 是常驻后台进程（03 第 3.1 节）：关掉最后一个窗口不退出，只有显式退出才结束
            tauri::RunEvent::ExitRequested {
                code: None, api, ..
            } => api.prevent_exit(),
            // 托管状态在退出时不一定会被析构，这里把排队中的写入提交掉（ADR 0020）
            tauri::RunEvent::Exit => {
                if let Some(workspace) = app.try_state::<std::sync::Arc<workspace::Runtime>>() {
                    workspace.stop_all();
                }
                if let Some(capture) = app.try_state::<std::sync::Arc<capture::Runtime>>() {
                    capture.cancel(true);
                    capture.sweep_clipboard(false);
                }
                if let Some(vault) = app.try_state::<std::sync::Arc<vault::Runtime>>() {
                    vault.lock();
                }
                if let Some(state) = app.try_state::<state::AppState>() {
                    state.writer().flush();
                }
            }
            _ => {}
        });
}
