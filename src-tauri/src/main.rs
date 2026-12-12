#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod library;

use rodio::{Decoder, OutputStream, Sink, Source};
use serde::Serialize;
use std::fs::File;
use std::io::BufReader;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::State;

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

struct Audio {
    tx: Mutex<mpsc::Sender<Cmd>>,
    status: Arc<Mutex<Status>>,
}

impl Audio {
    fn send(&self, c: Cmd) {
        let _ = self.tx.lock().unwrap().send(c);
    }
}

fn set_error(status: &Arc<Mutex<Status>>, e: String) {
    let mut st = status.lock().unwrap();
    st.error = Some(e);
    st.playing = false;
}

fn spawn_audio(status: Arc<Mutex<Status>>) -> mpsc::Sender<Cmd> {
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
                                    s.append(dec);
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

fn main() {
    let status = Arc::new(Mutex::new(Status::default()));
    let tx = spawn_audio(status.clone());
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Audio { tx: Mutex::new(tx), status })
        .invoke_handler(tauri::generate_handler![
            play,
            pause,
            resume,
            stop,
            set_volume,
            seek,
            get_status,
            library::scan_folder,
            library::get_cover,
            library::load_state,
            library::save_state,
            library::read_text
        ])
        .run(tauri::generate_context!())
        .expect("error while running app");
}
