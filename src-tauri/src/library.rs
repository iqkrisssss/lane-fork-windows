use base64::{engine::general_purpose::STANDARD, Engine};
use lofty::prelude::*;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::{AppHandle, Manager};
use walkdir::WalkDir;

const EXTS: [&str; 7] = ["mp3", "flac", "ogg", "wav", "m4a", "aac", "opus"];

#[derive(Serialize)]
pub struct Track {
    path: String,
    title: String,
    artist: String,
    album: String,
    duration: f64,
}

fn is_audio(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| EXTS.contains(&e.to_lowercase().as_str()))
        .unwrap_or(false)
}

fn read_track(p: &Path) -> Track {
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("").to_string();
    let mut t = Track {
        path: p.to_string_lossy().to_string(),
        title: stem,
        artist: String::new(),
        album: String::new(),
        duration: 0.0,
    };
    if let Ok(tf) = lofty::read_from_path(p) {
        t.duration = tf.properties().duration().as_secs_f64();
        if let Some(tag) = tf.primary_tag().or_else(|| tf.first_tag()) {
            if let Some(v) = tag.title() {
                if !v.trim().is_empty() {
                    t.title = v.to_string();
                }
            }
            if let Some(v) = tag.artist() {
                t.artist = v.to_string();
            }
            if let Some(v) = tag.album() {
                t.album = v.to_string();
            }
        }
    }
    t
}

#[tauri::command]
pub async fn scan_folder(path: String) -> Result<Vec<Track>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        WalkDir::new(path)
            .into_iter()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_type().is_file() && is_audio(e.path()))
            .map(|e| read_track(e.path()))
            .collect::<Vec<_>>()
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_cover(path: String) -> Option<String> {
    let tf = lofty::read_from_path(&path).ok()?;
    let tag = tf.primary_tag().or_else(|| tf.first_tag())?;
    let pic = tag.pictures().first()?;
    let mime = pic
        .mime_type()
        .map(|m| m.as_str().to_string())
        .unwrap_or_else(|| "image/jpeg".to_string());
    Some(format!("data:{};base64,{}", mime, STANDARD.encode(pic.data())))
}

fn enc(s: &str) -> String {
    let mut o = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => o.push(b as char),
            _ => o.push_str(&format!("%{:02X}", b)),
        }
    }
    o
}

fn get_json(url: &str) -> Option<serde_json::Value> {
    let r = ureq::get(url)
        .set("User-Agent", "LaneFork/0.1")
        .timeout(Duration::from_secs(6))
        .call()
        .ok()?;
    r.into_json().ok()
}

fn deezer_cover(q: &str) -> Option<String> {
    let url = format!("https://api.deezer.com/search?q={}&limit=1", enc(q));
    let j = get_json(&url)?;
    let c = j["data"][0]["album"]["cover_xl"].as_str()?;
    if c.is_empty() {
        None
    } else {
        Some(c.to_string())
    }
}

#[tauri::command]
pub async fn online_cover(artist: String, title: String, album: String) -> Option<String> {
    let _ = album;
    tauri::async_runtime::spawn_blocking(move || {
        let artist = artist.trim().to_string();
        let title = title.trim().to_string();
        if title.is_empty() {
            return None;
        }
        if !artist.is_empty() {
            let adv = format!("artist:\"{}\" track:\"{}\"", artist, title);
            if let Some(c) = deezer_cover(&adv) {
                return Some(c);
            }
        }
        let plain = format!("{} {}", artist, title).trim().to_string();
        if let Some(c) = deezer_cover(&plain) {
            return Some(c);
        }
        let url = format!("https://itunes.apple.com/search?term={}&entity=song&limit=1", enc(&plain));
        let j = get_json(&url)?;
        let c = j["results"][0]["artworkUrl100"].as_str()?;
        Some(c.replace("100x100", "600x600"))
    })
    .await
    .ok()
    .flatten()
}

fn state_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("library.json"))
}

#[tauri::command]
pub fn load_state(app: AppHandle) -> Result<String, String> {
    let p = state_path(&app)?;
    Ok(fs::read_to_string(p).unwrap_or_else(|_| "{}".to_string()))
}

#[tauri::command]
pub fn save_state(app: AppHandle, json: String) -> Result<(), String> {
    fs::write(state_path(&app)?, json).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn read_text(path: String) -> Result<String, String> {
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&bytes).to_string())
}
