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

#[derive(Default)]
struct EqParams {
    g: [AtomicU32; 3],
}

#[derive(Clone, Copy)]
struct Biquad {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
}

#[derive(Clone, Copy, Default)]
struct BandState {
    x1: f32,
    x2: f32,
    y1: f32,
    y2: f32,
}

impl Biquad {
    const FLAT: Biquad = Biquad { b0: 1.0, b1: 0.0, b2: 0.0, a1: 0.0, a2: 0.0 };

    fn norm(b0: f32, b1: f32, b2: f32, a0: f32, a1: f32, a2: f32) -> Biquad {
        Biquad { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 }
    }

    fn low_shelf(fs: f32, f0: f32, db: f32) -> Biquad {
        let a = 10f32.powf(db / 40.0);
        let w = 2.0 * std::f32::consts::PI * f0 / fs;
        let (s, c) = (w.sin(), w.cos());
        let alpha = s / 2.0 * 2f32.sqrt();
        let sa = 2.0 * a.sqrt() * alpha;
        Biquad::norm(
            a * ((a + 1.0) - (a - 1.0) * c + sa),
            2.0 * a * ((a - 1.0) - (a + 1.0) * c),
            a * ((a + 1.0) - (a - 1.0) * c - sa),
            (a + 1.0) + (a - 1.0) * c + sa,
            -2.0 * ((a - 1.0) + (a + 1.0) * c),
            (a + 1.0) + (a - 1.0) * c - sa,
        )
    }

    fn high_shelf(fs: f32, f0: f32, db: f32) -> Biquad {
        let a = 10f32.powf(db / 40.0);
        let w = 2.0 * std::f32::consts::PI * f0 / fs;
        let (s, c) = (w.sin(), w.cos());
        let alpha = s / 2.0 * 2f32.sqrt();
        let sa = 2.0 * a.sqrt() * alpha;
        Biquad::norm(
            a * ((a + 1.0) + (a - 1.0) * c + sa),
            -2.0 * a * ((a - 1.0) + (a + 1.0) * c),
            a * ((a + 1.0) + (a - 1.0) * c - sa),
            (a + 1.0) - (a - 1.0) * c + sa,
            2.0 * ((a - 1.0) - (a + 1.0) * c),
            (a + 1.0) - (a - 1.0) * c - sa,
        )
    }

    fn peak(fs: f32, f0: f32, db: f32, q: f32) -> Biquad {
        let a = 10f32.powf(db / 40.0);
        let w = 2.0 * std::f32::consts::PI * f0 / fs;
        let (s, c) = (w.sin(), w.cos());
        let alpha = s / (2.0 * q);
        Biquad::norm(1.0 + alpha * a, -2.0 * c, 1.0 - alpha * a, 1.0 + alpha / a, -2.0 * c, 1.0 - alpha / a)
    }
}

fn make_coefs(fs: f32, g: [f32; 3]) -> [Biquad; 3] {
    [
        Biquad::low_shelf(fs, 120.0, g[0]),
        Biquad::peak(fs, 1000.0, g[1], 0.8),
        Biquad::high_shelf(fs, 8000.0, g[2]),
    ]
}

struct Equalizer<S: Source<Item = f32>> {
    inner: S,
    params: Arc<EqParams>,
    gains: [f32; 3],
    coefs: [Biquad; 3],
    st: Vec<[BandState; 3]>,
    ch: usize,
    idx: usize,
    fs: f32,
    tick: u32,
    flat: bool,
}

impl<S: Source<Item = f32>> Equalizer<S> {
    fn new(inner: S, params: Arc<EqParams>) -> Self {
        let ch = (inner.channels() as usize).max(1);
        let fs = inner.sample_rate() as f32;
        let mut e = Equalizer {
            inner,
            params,
            gains: [f32::NAN; 3],
            coefs: [Biquad::FLAT; 3],
            st: vec![[BandState::default(); 3]; ch],
            ch,
            idx: 0,
            fs,
            tick: 0,
            flat: true,
        };
        e.refresh();
        e
    }

    fn refresh(&mut self) {
        let g = [
            f32::from_bits(self.params.g[0].load(Ordering::Relaxed)),
            f32::from_bits(self.params.g[1].load(Ordering::Relaxed)),
            f32::from_bits(self.params.g[2].load(Ordering::Relaxed)),
        ];
        if g != self.gains {
            self.gains = g;
            self.coefs = make_coefs(self.fs, g);
            self.flat = g.iter().all(|x| x.abs() < 0.05);
        }
    }
}

impl<S: Source<Item = f32>> Iterator for Equalizer<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        let x = self.inner.next()?;
        self.tick += 1;
        if self.tick >= 1024 {
            self.tick = 0;
            self.refresh();
        }
        let c = self.idx;
        self.idx = (self.idx + 1) % self.ch;
        if self.flat {
            return Some(x);
        }
        let mut y = x;
        for b in 0..3 {
            let k = self.coefs[b];
            let s = &mut self.st[c][b];
            let out = k.b0 * y + k.b1 * s.x1 + k.b2 * s.x2 - k.a1 * s.y1 - k.a2 * s.y2;
            s.x2 = s.x1;
            s.x1 = y;
            s.y2 = s.y1;
            s.y1 = out;
            y = out;
        }
        Some(y.clamp(-1.0, 1.0))
    }
}

impl<S: Source<Item = f32>> Source for Equalizer<S> {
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
        self.idx = 0;
        self.inner.try_seek(pos)
    }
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
    eq: Arc<EqParams>,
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

fn spawn_audio(
    status: Arc<Mutex<Status>>,
    levels: Arc<Levels>,
    eq: Arc<EqParams>,
) -> mpsc::Sender<Cmd> {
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
                                    let eqd = Equalizer::new(dec.convert_samples::<f32>(), eq.clone());
                                    s.append(Tap::new(eqd, levels.clone()));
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
fn set_eq(low: f32, mid: f32, high: f32, a: State<Audio>) {
    let v = [low, mid, high];
    for i in 0..3 {
        a.eq.g[i].store(v[i].clamp(-12.0, 12.0).to_bits(), Ordering::Relaxed);
    }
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
    let eq = Arc::new(EqParams::default());
    let tx = spawn_audio(status.clone(), levels.clone(), eq.clone());
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .manage(Audio { tx: Mutex::new(tx), status, levels, eq })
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
            set_eq,
            set_close_to_tray,
            library::scan_folder,
            library::get_cover,
            library::online_cover,
            library::load_state,
            library::save_state,
            library::read_text
        ])
        .run(tauri::generate_context!())
        .expect("error while running app");
}
