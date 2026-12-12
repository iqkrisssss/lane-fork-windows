const { invoke } = window.__TAURI__.core;
const { open } = window.__TAURI__.dialog;

const $ = (id) => document.getElementById(id);
const DEFAULTS = { accent: '#7c5cff', shuffle: false, repeat: 'off', volume: 0.8 };
const S = { tracks: [], playlists: [], folders: [], history: [], plays: {}, settings: { ...DEFAULTS } };
let view = 'home';
let sel = null;
let filter = '';
let query = '';
let queue = [];
let index = -1;
let playing = false;
let dragging = false;
let ended = false;
let lastPos = 0;
let lastDur = 0;
const covers = new Map();

const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
const baseName = (p) => p.split(String.fromCharCode(92)).join('/').split('/').pop();
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const cmp = (a, b) => (a.artist + a.album + a.title).localeCompare(b.artist + b.album + b.title);
const tmap = () => new Map(S.tracks.map((t) => [t.path, t]));
const save = () => invoke('save_state', { json: JSON.stringify(S) });
const saveSoon = () => { clearTimeout(saveSoon.t); saveSoon.t = setTimeout(save, 1500); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const shuffled = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function btn(text, fn, cls) {
  const b = el('button', cls, text);
  b.onclick = fn;
  return b;
}
function notice(t) {
  $('notice').textContent = t;
  clearTimeout(notice.t);
  notice.t = setTimeout(() => ($('notice').textContent = ''), 5000);
}

const io = new IntersectionObserver((es) =>
  es.forEach((e) => {
    if (e.isIntersecting) {
      io.unobserve(e.target);
      if (e.target._load) e.target._load();
    }
  })
);

async function coverFor(path, node) {
  if (!covers.has(path)) covers.set(path, await invoke('get_cover', { path }).catch(() => null));
  const c = covers.get(path);
  node.style.backgroundImage = c ? "url('" + c + "')" : '';
}

function groupAlbums() {
  const m = new Map();
  for (const t of S.tracks) {
    const name = t.album || 'Без альбома';
    if (!m.has(name)) m.set(name, { name, artist: t.album ? t.artist : '', tracks: [] });
    m.get(name).tracks.push(t);
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function trackList(list, remove) {
  const ul = el('ul');
  list.forEach((t, i) => {
    const li = el('li', 'row' + (queue[index] === t.path ? ' active' : ''));
    li.dataset.path = t.path;
    li.append(el('span', 't', t.title), el('span', 'a', t.artist), el('span', 'd', fmt(t.duration)));
    const add = el('button', 'mini', '+');
    add.title = 'В плейлист';
    add.onclick = (e) => { e.stopPropagation(); pickPlaylist(t.path); };
    li.append(add);
    if (remove) {
      const rm = el('button', 'mini', '×');
      rm.onclick = (e) => { e.stopPropagation(); remove(t.path); };
      li.append(rm);
    }
    li.onclick = () => playList(list.map((x) => x.path), i);
    ul.append(li);
  });
  return ul;
}

function trackCard(t, list, i) {
  const card = el('div', 'card');
  const cv = el('div', 'cover');
  cv._load = () => coverFor(t.path, cv);
  io.observe(cv);
  card.append(cv, el('b', null, t.title), el('span', 'muted', t.artist || ''));
  card.onclick = () => playList(list.map((x) => x.path), i);
  return card;
}

function albumCard(a) {
  const card = el('div', 'card');
  const cv = el('div', 'cover');
  cv._load = () => coverFor(a.tracks[0].path, cv);
  io.observe(cv);
  card.append(cv, el('b', null, a.name), el('span', 'muted', a.artist || ''));
  card.onclick = () => { view = 'album'; sel = a.name; render(); };
  return card;
}

function section(title, list) {
  if (!list.length) return null;
  const box = el('div');
  box.append(el('h3', null, title));
  const grid = el('div', 'grid');
  list.forEach((t, i) => grid.append(trackCard(t, list, i)));
  box.append(grid);
  return box;
}

function header(title, ...btns) {
  const h = el('div', 'head');
  h.append(el('h2', null, title));
  const r = el('div', 'btns');
  r.append(...btns);
  h.append(r);
  return h;
}

function render() {
  const root = view === 'album' ? 'albums' : view === 'playlist' ? 'playlists' : view;
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.v === root));
  const c = $('content');
  c.innerHTML = '';
  c.classList.remove('fade');
  void c.offsetWidth;
  c.classList.add('fade');
  if (view === 'home') return renderHome(c);
  if (view === 'search') return renderSearch(c);
  if (view === 'library') return renderLibrary(c);
  if (view === 'albums') return renderAlbums(c);
  if (view === 'album') return renderAlbum(c);
  if (view === 'playlists') return renderPlaylists(c);
  if (view === 'playlist') return renderPlaylist(c);
  if (view === 'now') return renderNow(c);
  if (view === 'settings') return renderSettings(c);
}

function renderHome(c) {
  const h = new Date().getHours();
  const greet = h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
  c.append(header(greet, btn('Перемешать всё', shuffleAll)));
  if (!S.tracks.length) {
    c.append(el('p', 'muted', 'Добавь папку с музыкой в разделе «Библиотека», чтобы начать.'));
    return;
  }
  const m = tmap();
  const recent = [];
  for (const p of S.history) {
    const t = m.get(p);
    if (t && !recent.includes(t)) recent.push(t);
    if (recent.length >= 8) break;
  }
  const top = Object.entries(S.plays)
    .sort((a, b) => b[1] - a[1])
    .map(([p]) => m.get(p))
    .filter(Boolean)
    .slice(0, 8);
  const mix = shuffled(S.tracks).slice(0, 8);
  [section('Недавно играли', recent), section('Часто слушаете', top), section('Случайная подборка', mix)]
    .filter(Boolean)
    .forEach((s) => c.append(s));
}

function renderSearch(c) {
  const q = el('input', 'search');
  q.placeholder = 'Что хочешь послушать?';
  q.value = query;
  const box = el('div');
  const draw = () => {
    box.innerHTML = '';
    const f = norm(query);
    if (!f) { box.append(el('p', 'muted', 'Начни вводить название, исполнителя или альбом.')); return; }
    const tracks = S.tracks.filter((t) => norm(t.title + ' ' + t.artist + ' ' + t.album).includes(f)).slice(0, 50);
    const albums = groupAlbums().filter((a) => norm(a.name + ' ' + a.artist).includes(f)).slice(0, 12);
    const pls = S.playlists.filter((p) => norm(p.name).includes(f));
    if (!tracks.length && !albums.length && !pls.length) { box.append(el('p', 'muted', 'Ничего не найдено.')); return; }
    if (albums.length) {
      box.append(el('h3', null, 'Альбомы'));
      const g = el('div', 'grid');
      albums.forEach((a) => g.append(albumCard(a)));
      box.append(g);
    }
    if (pls.length) {
      box.append(el('h3', null, 'Плейлисты'));
      const ul = el('ul');
      pls.forEach((p) => {
        const li = el('li', 'row');
        li.append(el('span', 't', p.name), el('span', 'a', p.paths.length + ' треков'));
        li.onclick = () => { view = 'playlist'; sel = p.id; render(); };
        ul.append(li);
      });
      box.append(ul);
    }
    if (tracks.length) {
      box.append(el('h3', null, 'Треки'));
      box.append(trackList(tracks));
    }
  };
  q.oninput = () => { query = q.value; draw(); };
  c.append(header('Поиск'), q, box);
  draw();
  setTimeout(() => q.focus(), 0);
}

function renderLibrary(c) {
  const q = el('input', 'search');
  q.placeholder = 'Фильтр по названию, исполнителю, альбому';
  q.value = filter;
  const box = el('div');
  const draw = () => {
    box.innerHTML = '';
    const f = norm(filter);
    const list = S.tracks.filter((t) => !f || norm(t.title + ' ' + t.artist + ' ' + t.album).includes(f));
    box.append(list.length ? trackList(list) : el('p', 'muted', S.tracks.length ? 'Ничего не найдено.' : 'Добавь папку с музыкой, чтобы начать.'));
  };
  q.oninput = () => { filter = q.value; draw(); };
  c.append(header('Библиотека', btn('Добавить папку', addFolder), btn('Обновить', rescan)), q, box);
  draw();
}

function renderAlbums(c) {
  const grid = el('div', 'grid');
  groupAlbums().forEach((a) => grid.append(albumCard(a)));
  c.append(header('Альбомы'));
  c.append(S.tracks.length ? grid : el('p', 'muted', 'Пока пусто.'));
}

function renderAlbum(c) {
  const a = groupAlbums().find((x) => x.name === sel);
  if (!a) { view = 'albums'; return render(); }
  c.append(header(a.name, btn('← Назад', () => { view = 'albums'; render(); }), btn('Играть всё', () => playList(a.tracks.map((t) => t.path), 0))));
  c.append(trackList(a.tracks));
}

function renderPlaylists(c) {
  const name = el('input', 'search');
  name.placeholder = 'Название нового плейлиста';
  const row = el('div', 'inline');
  row.append(name, btn('Создать', () => {
    const n = name.value.trim();
    if (!n) return;
    S.playlists.push({ id: uid(), name: n, paths: [] });
    save();
    render();
  }));
  c.append(header('Плейлисты', btn('Импорт из файла', importPlaylist)), row);
  const ul = el('ul');
  S.playlists.forEach((p) => {
    const li = el('li', 'row');
    li.append(el('span', 't', p.name), el('span', 'a', p.paths.length + ' треков'));
    li.onclick = () => { view = 'playlist'; sel = p.id; render(); };
    ul.append(li);
  });
  c.append(S.playlists.length ? ul : el('p', 'muted', 'Плейлистов пока нет.'));
}

function renderPlaylist(c) {
  const p = S.playlists.find((x) => x.id === sel);
  if (!p) { view = 'playlists'; return render(); }
  const m = tmap();
  const tracks = p.paths.map((x) => m.get(x)).filter(Boolean);
  c.append(header(p.name,
    btn('← Назад', () => { view = 'playlists'; render(); }),
    btn('Играть всё', () => tracks.length && playList(tracks.map((t) => t.path), 0)),
    btn('Удалить', () => { S.playlists = S.playlists.filter((x) => x.id !== p.id); save(); view = 'playlists'; render(); })));
  c.append(tracks.length ? trackList(tracks, (path) => { p.paths = p.paths.filter((x) => x !== path); save(); render(); }) : el('p', 'muted', 'Плейлист пуст. Добавляй треки кнопкой + в библиотеке.'));
}

function renderNow(c) {
  const path = queue[index];
  const t = path && tmap().get(path);
  if (!t) {
    c.append(header('Сейчас играет'), el('p', 'muted', 'Ничего не играет. Выбери трек в библиотеке.'));
    return;
  }
  const wrap = el('div', 'nowview');
  const big = el('div', 'bigcover');
  coverFor(path, big);
  const info = el('div', 'nowinfo');
  info.append(el('h1', null, t.title), el('p', 'muted', (t.artist || '') + (t.album ? ' · ' + t.album : '')));
  const m = tmap();
  const up = queue.slice(index + 1, index + 21).map((p) => m.get(p)).filter(Boolean);
  info.append(el('h3', null, 'Далее'), up.length ? trackList(up) : el('p', 'muted', 'Очередь закончилась.'));
  wrap.append(big, info);
  c.append(wrap);
}

function setAccent(color) {
  document.documentElement.style.setProperty('--accent', color);
  S.settings.accent = color;
}

function renderSettings(c) {
  c.append(header('Настройки'));
  c.append(el('h3', null, 'Цвет акцента'));
  const sw = el('div', 'swatches');
  ['#7c5cff', '#ff5c8a', '#22c1a1', '#ff9f43', '#4aa8ff'].forEach((col) => {
    const b = el('button', 'sw' + (S.settings.accent === col ? ' on' : ''));
    b.style.background = col;
    b.onclick = () => { setAccent(col); saveSoon(); render(); };
    sw.append(b);
  });
  c.append(sw);
  c.append(el('h3', null, 'Папки библиотеки'));
  if (!S.folders.length) c.append(el('p', 'muted', 'Папок пока нет.'));
  S.folders.forEach((fo) => {
    const r = el('div', 'frow');
    r.append(el('span', null, fo), btn('Убрать', () => {
      S.folders = S.folders.filter((x) => x !== fo);
      S.tracks = S.tracks.filter((t) => !t.path.startsWith(fo));
      save();
      render();
    }));
    c.append(r);
  });
  c.append(el('h3', null, 'История'));
  c.append(btn('Очистить историю и статистику', () => {
    S.history = [];
    S.plays = {};
    save();
    notice('История очищена');
  }));
  c.append(el('h3', null, 'Горячие клавиши'));
  c.append(el('p', 'muted', 'Пробел — пауза, N — следующий, P — предыдущий, стрелки влево и вправо — перемотка на 5 секунд.'));
}

function pickPlaylist(path) {
  const m = el('div', 'modal');
  const box = el('div', 'box');
  box.append(el('h3', null, 'Добавить в плейлист'));
  S.playlists.forEach((p) => {
    box.append(btn(p.name + ' (' + p.paths.length + ')', () => {
      if (!p.paths.includes(path)) p.paths.push(path);
      save();
      m.remove();
    }, 'wide'));
  });
  const inp = el('input', 'search');
  inp.placeholder = 'Новый плейлист';
  box.append(inp, btn('Создать и добавить', () => {
    const n = inp.value.trim();
    if (!n) return;
    S.playlists.push({ id: uid(), name: n, paths: [path] });
    save();
    m.remove();
  }, 'wide'), btn('Отмена', () => m.remove(), 'wide'));
  m.append(box);
  m.onclick = (e) => { if (e.target === m) m.remove(); };
  document.body.append(m);
}

async function scanAll(folders) {
  const all = new Map(S.tracks.map((t) => [t.path, t]));
  for (const f of folders) {
    notice('Сканирую: ' + baseName(f));
    const list = await invoke('scan_folder', { path: f });
    list.forEach((t) => all.set(t.path, t));
  }
  S.tracks = [...all.values()].sort(cmp);
  await save();
  notice('Треков в библиотеке: ' + S.tracks.length);
  render();
}

async function addFolder() {
  const d = await open({ directory: true, multiple: false });
  if (!d) return;
  if (!S.folders.includes(d)) S.folders.push(d);
  await scanAll([d]);
}

async function rescan() {
  S.tracks = [];
  await scanAll(S.folders);
}

function parseCsv(s) {
  const nl = String.fromCharCode(10);
  const cr = String.fromCharCode(13);
  const first = s.split(nl)[0];
  const d = first.includes(';') && !first.includes(',') ? ';' : ',';
  const rows = [];
  let row = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === d) { row.push(cur); cur = ''; }
    else if (ch === nl || ch === cr) {
      if (ch === cr && s[i + 1] === nl) i++;
      row.push(cur);
      cur = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

function parseEntries(file, raw) {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const ext = file.split('.').pop().toLowerCase();
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out = [];
  if (ext === 'm3u' || ext === 'm3u8') {
    let info = '';
    for (const l of lines) {
      if (l.startsWith('#EXTINF')) info = l.slice(l.indexOf(',') + 1);
      else if (!l.startsWith('#')) { out.push({ path: l, text: info }); info = ''; }
    }
  } else if (ext === 'json') {
    const j = JSON.parse(text);
    const arr = Array.isArray(j) ? j : j.tracks || j.items || [];
    for (let x of arr) {
      x = x.track || x;
      if (typeof x === 'string') out.push({ text: x });
      else {
        const artist = x.artist || x.artist_name || (x.artists && x.artists[0] && (x.artists[0].name || x.artists[0])) || '';
        out.push({ text: artist + ' - ' + (x.title || x.name || x.track_name || '') });
      }
    }
  } else if (ext === 'csv') {
    const rows = parseCsv(text);
    if (rows.length) {
      const h = rows[0].map((x) => x.toLowerCase());
      let ti = h.findIndex((x) => /track name|title|name|название|трек/.test(x));
      let ai = h.findIndex((x) => /artist|исполнитель/.test(x));
      let body = rows.slice(1);
      if (ti < 0) { ti = 1; ai = 0; body = rows; }
      for (const r of body) out.push({ text: (ai >= 0 ? r[ai] || '' : '') + ' - ' + (r[ti] || '') });
    }
  } else {
    for (const l of lines) out.push({ text: l });
  }
  return out;
}

function matchTrack(e, idx) {
  if (e.path) {
    const t = idx.byPath.get(e.path.toLowerCase()) || idx.byFile.get(baseName(e.path).toLowerCase());
    if (t) return t;
  }
  if (e.text) {
    const parts = e.text.split(' - ');
    const a = parts.length > 1 ? parts[0] : '';
    const t = parts.length > 1 ? parts.slice(1).join(' - ') : e.text;
    const hit = idx.byKey.get(norm(e.text)) || idx.byKey.get(norm(a + ' ' + t)) || idx.byKey.get(norm(t + ' ' + a));
    if (hit) return hit;
    const cands = idx.byTitle.get(norm(t)) || [];
    if (cands.length === 1) return cands[0];
    const na = norm(a);
    if (na) return cands.find((x) => norm(x.artist).includes(na) || na.includes(norm(x.artist)));
  }
  return null;
}

async function importPlaylist() {
  const f = await open({ multiple: false, filters: [{ name: 'Playlist', extensions: ['m3u', 'm3u8', 'csv', 'txt', 'json'] }] });
  if (!f) return;
  let entries;
  try {
    entries = parseEntries(f, await invoke('read_text', { path: f }));
  } catch (err) {
    notice('Не удалось прочитать файл: ' + err);
    return;
  }
  const idx = { byPath: new Map(), byFile: new Map(), byKey: new Map(), byTitle: new Map() };
  for (const t of S.tracks) {
    idx.byPath.set(t.path.toLowerCase(), t);
    idx.byFile.set(baseName(t.path).toLowerCase(), t);
    idx.byKey.set(norm(t.artist + ' ' + t.title), t);
    const k = norm(t.title);
    if (!idx.byTitle.has(k)) idx.byTitle.set(k, []);
    idx.byTitle.get(k).push(t);
  }
  const found = [];
  for (const e of entries) {
    const t = matchTrack(e, idx);
    if (t && !found.includes(t.path)) found.push(t.path);
  }
  const name = baseName(f).replace(/\.[^.]+$/, '');
  S.playlists.push({ id: uid(), name, paths: found });
  await save();
  notice('Импорт «' + name + '»: найдено ' + found.length + ' из ' + entries.length);
  render();
}

function updateModes() {
  $('shuffle').classList.toggle('on', S.settings.shuffle);
  $('repeat').classList.toggle('on', S.settings.repeat !== 'off');
  $('repeat').textContent = S.settings.repeat === 'one' ? '↻1' : '↻';
}

async function shuffleAll() {
  if (!S.tracks.length) return;
  S.settings.shuffle = true;
  updateModes();
  saveSoon();
  await playList(shuffled(S.tracks.map((t) => t.path)), 0);
}

async function playList(paths, i) {
  queue = paths;
  await playAt(i);
}

async function playAt(i) {
  if (i < 0 || i >= queue.length) return;
  index = i;
  ended = false;
  const path = queue[i];
  await invoke('play', { path });
  S.history.unshift(path);
  S.history = S.history.filter((p, k, a) => a.indexOf(p) === k).slice(0, 100);
  S.plays[path] = (S.plays[path] || 0) + 1;
  saveSoon();
  const t = tmap().get(path);
  $('title').textContent = t ? t.title : baseName(path);
  $('artist').textContent = t ? t.artist : '';
  playing = true;
  $('toggle').textContent = '⏸';
  coverFor(path, $('ncover'));
  coverFor(path, $('ambient'));
  if (view === 'now') render();
  else document.querySelectorAll('li.row').forEach((li) => li.classList.toggle('active', li.dataset.path === path));
}

function next(auto) {
  if (!queue.length) return;
  if (S.settings.shuffle && queue.length > 1) {
    let j = index;
    while (j === index) j = Math.floor(Math.random() * queue.length);
    return playAt(j);
  }
  const i = index + 1;
  if (i >= queue.length) {
    if (auto && S.settings.repeat === 'off') {
      playing = false;
      $('toggle').textContent = '▶';
      return;
    }
    return playAt(0);
  }
  return playAt(i);
}

function prev() {
  if (!queue.length) return;
  if (lastPos > 3) return invoke('seek', { position: 0 });
  return playAt((index - 1 + queue.length) % queue.length);
}

$('toggle').onclick = async () => {
  if (index < 0) return;
  if (playing) { await invoke('pause'); playing = false; $('toggle').textContent = '▶'; }
  else { await invoke('resume'); playing = true; $('toggle').textContent = '⏸'; }
};
$('next').onclick = () => next(false);
$('prev').onclick = () => prev();
$('shuffle').onclick = () => { S.settings.shuffle = !S.settings.shuffle; updateModes(); saveSoon(); };
$('repeat').onclick = () => {
  const order = ['off', 'all', 'one'];
  S.settings.repeat = order[(order.indexOf(S.settings.repeat) + 1) % 3];
  updateModes();
  saveSoon();
};
$('vol').oninput = (e) => {
  const v = parseFloat(e.target.value);
  S.settings.volume = v;
  invoke('set_volume', { value: v });
  saveSoon();
};
$('pos').onmousedown = () => (dragging = true);
$('pos').onchange = async (e) => {
  await invoke('seek', { position: parseFloat(e.target.value) });
  dragging = false;
  e.target.blur();
};
$('nowbtn').onclick = () => { view = 'now'; render(); };
document.querySelectorAll('nav button').forEach((b) => {
  b.onclick = () => { view = b.dataset.v; render(); };
});

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.target.blur) e.target.blur();
  if (e.code === 'Space') { e.preventDefault(); $('toggle').click(); }
  else if (e.code === 'ArrowRight') invoke('seek', { position: Math.min(lastPos + 5, lastDur) });
  else if (e.code === 'ArrowLeft') invoke('seek', { position: Math.max(lastPos - 5, 0) });
  else if (e.key === 'n' || e.key === 'N') next(false);
  else if (e.key === 'p' || e.key === 'P') prev();
});

setInterval(async () => {
  if (index < 0) return;
  const st = await invoke('get_status');
  if (st.error) { $('title').textContent = 'Ошибка: ' + st.error; return; }
  lastPos = st.position;
  lastDur = st.duration;
  $('dur').textContent = fmt(st.duration);
  $('pos').max = st.duration || 1;
  if (!dragging) { $('pos').value = st.position; $('cur').textContent = fmt(st.position); }
  if (st.finished && !ended) {
    ended = true;
    if (S.settings.repeat === 'one') playAt(index);
    else next(true);
  }
}, 250);

(async () => {
  try {
    const L = JSON.parse(await invoke('load_state'));
    Object.assign(S, L);
    S.settings = { ...DEFAULTS, ...(L.settings || {}) };
  } catch (e) {}
  S.tracks = S.tracks || [];
  S.playlists = S.playlists || [];
  S.folders = S.folders || [];
  S.history = S.history || [];
  S.plays = S.plays || {};
  setAccent(S.settings.accent);
  $('vol').value = S.settings.volume;
  invoke('set_volume', { value: S.settings.volume });
  updateModes();
  render();
})();
