# Lane Fork (Windows)

Лёгкий музыкальный плеер для Windows на Rust + Tauri 2.

## Статус
- Этап 1: каркас, сборка exe через GitHub Actions
- Этап 2: аудиоядро (mp3, flac, ogg, wav), очередь, громкость, перемотка

## Сборка
Открой вкладку Actions, запусти workflow `build-windows` и скачай артефакт `lane-fork-windows` (exe).

Локально: установить Rust и Node, затем `npx @tauri-apps/cli@2 dev`.

## План
Библиотека и теги, экраны, лёгкий 3D-фон (three.js), интеграция с Windows, статистика.
