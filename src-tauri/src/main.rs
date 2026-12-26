#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! Calendar: the month with Thai holidays, the user's own events and the calendars they already
//! have, and a word before something begins.

mod diary;
mod event;
mod feeds;
mod ics;
mod remind;
mod settings;

use chrono::{Datelike, Duration, Local, NaiveDateTime, Utc};
use diary::Diary;
use event::{Occurrence, Own};
use feeds::{Feeds, Trouble, View, Web};
use noah_kit::badge::{self, Bar, Mood};
use noah_kit::selfupdate::{self, After, SelfUpdate, State};
use noah_kit::together::{self, Order};
use noah_kit::{HIDDEN_ARG, autostart, card, files, window};
use serde::Serialize;
use settings::{Language, Settings};
use std::path::PathBuf;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{Mutex, MutexGuard, PoisonError};
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_notification::NotificationExt;

/// Windows starts the program under this name. Only what people see lost its "NOAH", so that copies from
/// before 1.1.0 keep what they have.
const PRODUCT: &str = "NOAH Calendar";
const TRAY: &str = "calendar";
/// Tells the window to read the overview and the events again.
const CHANGED: &str = "calendar://changed";
/// How often the calendars from elsewhere are read again.
const READ_AGAIN: std::time::Duration = std::time::Duration::from_secs(30 * 60);
/// A reminder missed while the program was closed is still said for this long.
const LOOK_BACK: Duration = Duration::hours(12);

/// What Tauri passes to the browser by itself, which goes missing once anything else is passed.
const BROWSER: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";

type Answer = Result<(), Trouble>;

struct App {
    data: PathBuf,
    settings: Mutex<Settings>,
    diary: Mutex<Diary>,
    feeds: Mutex<Feeds>,
    web: Web,
    /// Has the reminders worked out again.
    wake: Sender<()>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

impl App {
    fn settings(&self) -> Settings {
        lock(&self.settings).clone()
    }

    /// Everything on the days from `from` until `to`, each with the minutes at which to remind.
    fn events(&self, from: NaiveDateTime, to: NaiveDateTime) -> Vec<(Occurrence, Option<i32>)> {
        let settings = self.settings();
        let mut all = lock(&self.diary).within(from, to);
        let others = lock(&self.feeds).within(from, to, &settings);
        all.extend(others.into_iter().map(|one| {
            let remind = settings.remind_others.filter(|_| !one.all_day);
            (one, remind)
        }));
        all
    }
}

/// The window and the reminders have to look again.
fn changed(app: &AppHandle) {
    let _ = app.state::<App>().wake.send(());
    let _ = app.emit(CHANGED, ());
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Overview {
    settings: Settings,
    calendars: Vec<View>,
    holiday_trouble: Option<Trouble>,
    start_with_windows: bool,
    version: String,
}

#[tauri::command(async)]
fn overview(app: AppHandle, state: tauri::State<'_, App>) -> Overview {
    let feeds = lock(&state.feeds);
    Overview {
        settings: state.settings(),
        calendars: feeds.view(),
        holiday_trouble: feeds.holiday_trouble(),
        start_with_windows: autostart::is_on(PRODUCT),
        version: app.package_info().version.to_string(),
    }
}

/// By day. On each day what it is off for comes first, then whole days, then by time, and at the end the
/// days that are only good to know.
#[tauri::command(async)]
fn events(state: tauri::State<'_, App>, from: NaiveDateTime, to: NaiveDateTime) -> Vec<Occurrence> {
    let found = state.events(from, to).into_iter().map(|(one, _)| one);
    let mut found: Vec<Occurrence> = found.collect();
    found.sort_by(|a, b| {
        let place = |one: &Occurrence| {
            let only_known = one.feed.as_deref() == Some(feeds::HOLIDAYS) && !one.day_off;
            (only_known, !one.day_off, !one.all_day, one.start)
        };
        place(a).cmp(&place(b)).then_with(|| a.title.cmp(&b.title))
    });
    found
}

#[tauri::command(async)]
fn own_event(state: tauri::State<'_, App>, id: String) -> Option<Own> {
    lock(&state.diary).get(&id).cloned()
}

#[tauri::command(async)]
fn save_event(app: AppHandle, state: tauri::State<'_, App>, event: Own) -> Answer {
    let saved = lock(&state.diary).save(event);
    changed(&app);
    saved.map_err(|_| Trouble::Disk)
}

#[tauri::command(async)]
fn remove_event(
    app: AppHandle,
    state: tauri::State<'_, App>,
    id: String,
    start: Option<NaiveDateTime>,
) -> Answer {
    let removed = lock(&state.diary).remove(&id, start);
    changed(&app);
    removed.map_err(|_| Trouble::Disk)
}

#[tauri::command]
async fn add_calendar(app: AppHandle, state: tauri::State<'_, App>, url: String) -> Answer {
    let url = feeds::address(&url)?;
    let text = state.web.get(&url).await?;
    let added = lock(&state.feeds).add(url, text, Utc::now().timestamp_millis());
    changed(&app);
    added
}

#[tauri::command]
async fn switch_calendar(
    app: AppHandle,
    state: tauri::State<'_, App>,
    id: String,
    on: bool,
) -> Answer {
    let switched = lock(&state.feeds).switch(&id, on);
    changed(&app);
    if on {
        read_calendars(&app).await;
    }
    switched
}

#[tauri::command(async)]
fn remove_calendar(app: AppHandle, state: tauri::State<'_, App>, id: String) -> Answer {
    let removed = lock(&state.feeds).remove(&id);
    changed(&app);
    removed
}

#[tauri::command]
async fn refresh(app: AppHandle) {
    read_calendars(&app).await;
}

#[tauri::command]
async fn save_settings(app: AppHandle, state: tauri::State<'_, App>, settings: Settings) -> Answer {
    files::save(&state.data.join("settings.json"), &settings).map_err(|_| Trouble::Disk)?;
    let before = std::mem::replace(&mut *lock(&state.settings), settings.clone());
    if let (Some(tray), Ok(menu)) = (app.tray_by_id(TRAY), tray_menu(&app, settings.language)) {
        let _ = tray.set_menu(Some(menu));
    }
    changed(&app);
    // The holidays have names in both languages, each at its own address.
    if (before.language, before.holidays) != (settings.language, settings.holidays) {
        read_calendars(&app).await;
    }
    Ok(())
}

#[tauri::command(async)]
fn set_start_with_windows(on: bool) -> Answer {
    autostart::set(PRODUCT, on).map_err(|_| Trouble::Disk)
}

#[tauri::command]
fn self_update_state(updater: tauri::State<'_, SelfUpdate>) -> State {
    updater.state()
}

#[tauri::command]
async fn self_update_check(app: AppHandle, updater: tauri::State<'_, SelfUpdate>) -> Answer {
    let download = app.state::<App>().settings().auto_update;
    updater.check(&app, download).await;
    Ok(())
}

#[tauri::command]
async fn self_update_install(app: AppHandle, updater: tauri::State<'_, SelfUpdate>) -> Answer {
    updater.check(&app, true).await;
    updater.install(&app, After::Show);
    Ok(())
}

/// Reads every calendar from elsewhere again.
async fn read_calendars(app: &AppHandle) {
    let state = app.state::<App>();
    let wanted = lock(&state.feeds).wanted(&state.settings());
    for (id, url) in wanted {
        let answer = state.web.get(&url).await;
        let mut feeds = lock(&state.feeds);
        // It may have been removed or renamed while it was read.
        let still = feeds.wanted(&state.settings()).contains(&(id.clone(), url));
        if still {
            let _ = feeds.take(&id, answer, Utc::now().timestamp_millis());
        }
        drop(feeds);
        changed(app);
    }
}

/// Speaks up when it is time, for as long as the program runs.
fn watch(app: &AppHandle, wake: &Receiver<()>) {
    let state = app.state::<App>();
    let file = state.data.join("reminded.json");
    let mut last = Local::now().naive_local();
    // What was said before the program closed is not said again.
    let said: Option<NaiveDateTime> = files::load(&file);
    last = (last - LOOK_BACK).max(said.unwrap_or_default()).min(last);
    loop {
        let now = Local::now().naive_local();
        let events = state.events(last - remind::AHEAD, now + remind::AHEAD);
        let due = remind::due(events, last, now);
        if !due.is_empty() {
            let _ = files::save(&file, &Some(now));
        }
        let language = state.settings().language;
        for event in due {
            let text = remind::words(&event, now, language);
            let _ = (app.notification().builder().title(event.title).body(text)).show();
        }
        last = now;
        show_in_tray(app, now);
        // Reminders are at whole minutes, so nothing happens in between.
        let second = Local::now().timestamp_millis().rem_euclid(60_000) as u64;
        let next = std::time::Duration::from_millis(60_050 - second);
        match wake.recv_timeout(next) {
            // A few at once are one.
            Ok(()) => while wake.try_recv().is_ok() {},
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
    }
}

/// Today's date on the icon, and what is still to come today in the text below it.
fn show_in_tray(app: &AppHandle, now: NaiveDateTime) {
    let Some(tray) = app.tray_by_id(TRAY) else {
        return;
    };
    let _ = tray.set_icon(Some(today(now)));
    let tomorrow = (now.date() + Duration::days(1)).into();
    let mut events: Vec<_> = (app.state::<App>().events(now, tomorrow).into_iter())
        .map(|(event, _)| event)
        .collect();
    events.sort_by_key(|event| (!event.all_day, event.start));
    let text = remind::today(&events);
    together::say(&text);
    let _ = tray.set_tooltip(Some(text));
}

fn today(now: NaiveDateTime) -> Image<'static> {
    badge::draw(&now.day().to_string(), Mood::Plain, Bar::Sheet)
}

fn show_window(app: &AppHandle) {
    let app = app.clone();
    // Not on the thread that handles events: making a webview there would wait for itself.
    tauri::async_runtime::spawn(async move {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
            return;
        }
        // The fields for days and times are written the way this language does it.
        let language = match app.state::<App>().settings().language {
            Language::Th => "th",
            Language::En => "en-GB",
        };
        let _ = window::open(|| {
            WebviewWindowBuilder::new(&app, "main", WebviewUrl::default())
                .title("Calendar")
                .additional_browser_args(&format!("{BROWSER} --lang={language}"))
                .inner_size(1040.0, 700.0)
                .min_inner_size(760.0, 560.0)
                .zoom_hotkeys_enabled(true)
                .center()
                .build()
        });
    });
}

fn quit(app: &AppHandle) {
    if app.state::<App>().settings().auto_update {
        app.state::<SelfUpdate>().install_quietly(app, After::Quit);
    }
    app.exit(0);
}

fn tray_menu(app: &AppHandle, language: Language) -> tauri::Result<Menu<tauri::Wry>> {
    let (open, quit) = match language {
        Language::Th => ("เปิดหน้าต่าง", "ออกจากโปรแกรม"),
        Language::En => ("Open window", "Quit"),
    };
    Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "open", open, true, None::<&str>)?,
            &MenuItem::with_id(app, "quit", quit, true, None::<&str>)?,
        ],
    )
}

fn tray(app: &AppHandle, language: Language) -> tauri::Result<()> {
    TrayIconBuilder::with_id(TRAY)
        .icon(today(Local::now().naive_local()))
        .tooltip("Calendar")
        .menu(&tray_menu(app, language)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_window(app),
            "quit" => quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                rect,
                ..
            } = event
            {
                card::toggle(tray.app_handle(), rect);
            }
        })
        .build(app)?;
    Ok(())
}

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(
            |app, args, _| match together::order(&args) {
                Order::Window => show_window(app),
                Order::Card(icon) => card::toggle(app, icon),
                Order::Quit => quit(app),
            },
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(SelfUpdate::default())
        .invoke_handler(tauri::generate_handler![
            card::card_fit,
            card::card_close,
            overview,
            events,
            own_event,
            save_event,
            remove_event,
            add_calendar,
            switch_calendar,
            remove_calendar,
            refresh,
            save_settings,
            set_start_with_windows,
            self_update_state,
            self_update_check,
            self_update_install
        ])
        .setup(|app| {
            let app = app.handle();
            let data = app.path().app_local_data_dir()?;
            let settings: Settings = files::load(&data.join("settings.json"));
            let language = settings.language;
            let (wake, woken) = channel();
            app.manage(App {
                settings: Mutex::new(settings),
                diary: Mutex::new(Diary::load(data.join("events.json"))),
                feeds: Mutex::new(Feeds::load(&data)),
                web: Web::new(),
                data,
                wake,
            });
            tray(app, language)?;
            together::follow(app, TRAY, "calendar");
            let handle = app.clone();
            std::thread::spawn(move || watch(&handle, &woken));
            let handle = app.clone();
            tauri::async_runtime::spawn_blocking(move || {
                loop {
                    tauri::async_runtime::block_on(read_calendars(&handle));
                    std::thread::sleep(READ_AGAIN);
                }
            });
            let hidden = std::env::args().any(|arg| arg == HIDDEN_ARG);
            if !(selfupdate::came_back_hidden(app) || hidden) {
                show_window(app);
            }
            selfupdate::watch(app, |app| app.state::<App>().settings().auto_update);
            Ok(())
        })
        .on_window_event(|window, event| {
            if card::on_window_event(window, event) {
                return;
            }
            if let WindowEvent::Destroyed = event {
                let app = window.app_handle();
                let settings = app.state::<App>().settings();
                if !settings.keep_running {
                    quit(app);
                } else if settings.auto_update {
                    app.state::<SelfUpdate>().install_quietly(app, After::Hide);
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("Calendar could not start");
    app.run(|_, event| {
        // The last window closing is not the end: the reminders go on until "Quit".
        if let RunEvent::ExitRequested {
            code: None, api, ..
        } = event
        {
            api.prevent_exit();
        }
    });
}
