#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod library;

use rodio::source::SeekError;
use rodio::{Decoder, OutputStream, Sink, Source};
use serde::Serialize;
use std::fs::File;
use std::io::BufReader;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, State, WindowEvent};

enum Cmd {
    Play(String),
    Pause,
    Resume,
    Stop,
    Volume(f32),
    Seek(f64),
}

#[derive(Default, Clone, Serialize)]
struct Status {
    position: f64,
    duration: f64,
    playing: bool,
    finished: bool,
    error: Option<String>,
}

#[derive(Default)]
struct Levels {
    rms: AtomicU32,
    bass: AtomicU32,
}

fn zero_levels(l: &Levels) {
    l.rms.store(0, Ordering::Relaxed);
    l.bass.store(0, Ordering::Relaxed);
}

struct Tap<S: Source<Item = f32>> {
    inner: S,
    levels: Arc<Levels>,
    acc: f32,
    accb: f32,
    lp: f32,
    n: u32,
}

impl<S: Source<Item = f32>> Tap<S> {
    fn new(inner: S, levels: Arc<Levels>) -> Self {
        Tap { inner, levels, acc: 0.0, accb: 0.0, lp: 0.0, n: 0 }
    }
}

impl<S: Source<Item = f32>> Iterator for Tap<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        let v = self.inner.next()?;
        self.lp += 0.03 * (v - self.lp);
        self.acc += v * v;
        self.accb += self.lp * self.lp;
        self.n += 1;
        if self.n >= 2048 {
            let n = self.n as f32;
            self.levels.rms.store((self.acc / n).sqrt().to_bits(), Ordering::Relaxed);
            self.levels.bass.store((self.accb / n).sqrt().to_bits(), Ordering::Relaxed);
            self.acc = 0.0;
            self.accb = 0.0;
            self.n = 0;
        }
        Some(v)
    }
}

impl<S: Source<Item = f32>> Source for Tap<S> {
    fn current_frame_len(&self) -> Option<usize> {
        self.inner.current_frame_len()
    }
    fn channels(&self) -> u16 {
        self.inner.channels()
    }
    fn sample_rate(&self) -> u32 {
        self.inner.sample_rate()
    }
    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }
    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.inner.try_seek(pos)
    }
}

struct Audio {
    tx: Mutex<mpsc::Sender<Cmd>>,
    status: Arc<Mutex<Status>>,
    levels: Arc<Levels>,
}

impl Audio {
    fn send(&self, c: Cmd) {
        let _ = self.tx.lock().unwrap().send(c);
    }
}

struct TrayState {
    hide_on_close: AtomicBool,
}

fn set_error(status: &Arc<Mutex<Status>>, e: String) {
    let mut st = status.lock().unwrap();
    st.error = Some(e);
    st.playing = false;
}

fn spawn_audio(status: Arc<Mutex<Status>>, levels: Arc<Levels>) -> mpsc::Sender<Cmd> {
    let (tx, rx) = mpsc::channel::<Cmd>();
    thread::spawn(move || {
        let (_stream, handle) = match OutputStream::try_default() {
            Ok(v) => v,
            Err(e) => {
                set_error(&status, e.to_string());
                return;
            }
        };
        let mut sink: Option<Sink> = None;
        let mut volume = 0.8f32;
        let mut active = false;
        loop {
            match rx.recv_timeout(Duration::from_millis(150)) {
                Ok(Cmd::Play(path)) => {
                    if let Some(s) = sink.take() {
                        s.stop();
                    }
                    let dec = File::open(&path)
                        .map_err(|e| e.to_string())
                        .and_then(|f| Decoder::new(BufReader::new(f)).map_err(|e| e.to_string()));
                    match dec {
                        Ok(dec) => {
                            let dur = dec.total_duration().map(|d| d.as_secs_f64()).unwrap_or(0.0);
                            match Sink::try_new(&handle) {
                                Ok(s) => {
                                    s.set_volume(volume);
                                    s.append(Tap::new(dec.convert_samples::<f32>(), levels.clone()));
                                    sink = Some(s);
                                    active = true;
                                    let mut st = status.lock().unwrap();
                                    st.duration = dur;
                                    st.playing = true;
                                }
                                Err(e) => set_error(&status, e.to_string()),
                            }
                        }
                        Err(e) => set_error(&status, e),
                    }
                }
                Ok(Cmd::Pause) => {
                    if let Some(s) = &sink {
                        s.pause();
                    }
                    zero_levels(&levels);
                }
                Ok(Cmd::Resume) => {
                    if let Some(s) = &sink {
                        s.play();
                    }
                }
                Ok(Cmd::Stop) => {
                    if let Some(s) = sink.take() {
                        s.stop();
                    }
                    active = false;
                    zero_levels(&levels);
                    let mut st = status.lock().unwrap();
                    st.playing = false;
                    st.position = 0.0;
                }
                Ok(Cmd::Volume(v)) => {
                    volume = v.clamp(0.0, 1.0);
                    if let Some(s) = &sink {
                        s.set_volume(volume);
                    }
                }
                Ok(Cmd::Seek(p)) => {
                    if let Some(s) = &sink {
                        let _ = s.try_seek(Duration::from_secs_f64(p.max(0.0)));
                    }
                }
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => break,
            }
            if let Some(s) = &sink {
                let mut st = status.lock().unwrap();
                st.position = s.get_pos().as_secs_f64();
                if s.empty() && active {
                    active = false;
                    st.finished = true;
                    st.playing = false;
                    zero_levels(&levels);
                } else if active {
                    st.playing = !s.is_paused();
                }
            }
        }
    });
    tx
}

#[tauri::command]
fn play(path: String, a: State<Audio>) {
    {
        let mut st = a.status.lock().unwrap();
        *st = Status::default();
    }
    a.send(Cmd::Play(path));
}

#[tauri::command]
fn pause(a: State<Audio>) {
    a.send(Cmd::Pause);
}

#[tauri::command]
fn resume(a: State<Audio>) {
    a.send(Cmd::Resume);
}

#[tauri::command]
fn stop(a: State<Audio>) {
    a.send(Cmd::Stop);
}

#[tauri::command]
fn set_volume(value: f32, a: State<Audio>) {
    a.send(Cmd::Volume(value));
}

#[tauri::command]
fn seek(position: f64, a: State<Audio>) {
    a.send(Cmd::Seek(position));
}

#[tauri::command]
fn get_status(a: State<Audio>) -> Status {
    a.status.lock().unwrap().clone()
}

#[tauri::command]
fn get_levels(a: State<Audio>) -> (f32, f32) {
    (
        f32::from_bits(a.levels.rms.load(Ordering::Relaxed)),
        f32::from_bits(a.levels.bass.load(Ordering::Relaxed)),
    )
}

#[tauri::command]
fn set_close_to_tray(on: bool, t: State<TrayState>) {
    t.hide_on_close.store(on, Ordering::Relaxed);
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn main() {
    let status = Arc::new(Mutex::new(Status::default()));
    let levels = Arc::new(Levels::default());
    let tx = spawn_audio(status.clone(), levels.clone());
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .manage(Audio { tx: Mutex::new(tx), status, levels })
        .manage(TrayState { hide_on_close: AtomicBool::new(false) })
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Открыть", true, None::<&str>)?;
            let toggle = MenuItem::with_id(app, "toggle", "Пауза / играть", true, None::<&str>)?;
            let prev = MenuItem::with_id(app, "prev", "Предыдущий", true, None::<&str>)?;
            let next = MenuItem::with_id(app, "next", "Следующий", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Выход", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &toggle, &prev, &next, &quit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .tooltip("Lane Fork")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main(app),
                    "quit" => app.exit(0),
                    id => {
                        let _ = app.emit("tray-action", id.to_string());
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let t = window.state::<TrayState>();
                if t.hide_on_close.load(Ordering::Relaxed) {
                    let _ = window.hide();
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            play,
            pause,
            resume,
            stop,
            set_volume,
            seek,
            get_status,
            get_levels,
            set_close_to_tray,
            library::scan_folder,
            library::get_cover,
            library::load_state,
            library::save_state,
            library::read_text
        ])
        .run(tauri::generate_context!())
        .expect("error while running app");
}
