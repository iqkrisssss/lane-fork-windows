'use strict';
const T = window.__TAURI__;
const pickFile = T.dialog.open;
const $ = (s) => document.querySelector(s);

const invoke = async (cmd, args) => {
  const r = await T.core.invoke(cmd, args);
  if (cmd === 'get_status' && r && !(r.duration > 0)) {
    const t = curTrack();
    if (t && t.duration > 0) r.duration = t.duration;
  }
  return r;
};

const UNK = 'Неизвестный исполнитель';
const DEF = { accent: '#4fd1c5', shuffle: false, repeat: 'off', volume: 0.8, fx: true, tray: false, eq: [0, 0, 0] };
const PAL = [['#4fd1c5', '#ff8a73'], ['#ff7a6b', '#ffb347'], ['#8b7bff', '#4fd1c5'], ['#ffb347', '#ff6b9d'], ['#4aa8ff', '#8b7bff']];
const S = { tracks: [], playlists: [], folders: [], history: [], plays: {}, listen: {}, hours: new Array(24).fill(0), days: {}, likes: [], shist: [], coverUrl: {}, settings: { ...DEF } };
let view = { name: 'home' };
let queue = [];
let index = -1;
let playing = false;
let dragging = false;
let ended = false;
let lastPos = 0;
let lastDur = 0;
let libTab = 'all';
let libFilter = '';
let sq = '';
let tcache = null;

const tmap = () => tcache || (tcache = new Map(S.tracks.map((t) => [t.path, t])));
const setTracks = (l) => { S.tracks = l; tcache = null; };
const curPath = () => queue[index];
const curTrack = () => { const p = queue[index]; return p ? tmap().get(p) : null; };
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmtDur = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); return h ? h + ' ч ' + m + ' мин' : m + ' мин'; };
const baseName = (p) => p.split(String.fromCharCode(92)).join('/').split('/').pop();
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const cmp = (a, b) => (a.artist + a.album + a.title).localeCompare(b.artist + b.album + b.title);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const shuffled = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const save = () => invoke('save_state', { json: JSON.stringify(S) });
let _st;
const saveSoon = () => { clearTimeout(_st); _st = setTimeout(save, 1200); };
let _tt;
function notice(t) { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(_tt); _tt = setTimeout(() => e.classList.remove('show'), 3500); }

const IC = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  library: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  echo: '<path d="M3 12h3l2-6 4 12 3-9 2 3h4"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  heart: '<path d="M12 20.5s-8-4.9-8-11A4.7 4.7 0 0 1 12 7a4.7 4.7 0 0 1 8 2.5c0 6.1-8 11-8 11z"/>',
  play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5z"/>',
  pause: '<rect x="6" y="4" width="4.5" height="16" rx="1.2"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.2"/>',
  next: '<path d="M5 5v14l10-7z"/><rect x="16" y="5" width="3" height="14" rx="1"/>',
  prev: '<path d="M19 5v14L9 12z"/><rect x="5" y="5" width="3" height="14" rx="1"/>',
  shuffle: '<path d="M3 6h3.5c3.5 0 4 12 8 12H21M3 18h3.5c1.5 0 2.5-2 3.5-4M14 7.5c.8-1 1.7-1.5 2.5-1.5H21M18 3l3 3-3 3M18 15l3 3-3 3"/>',
  repeat: '<path d="M4 11V9a3 3 0 0 1 3-3h13M17 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H4M7 21l-3-3 3-3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  import: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
};
const icon = (n, cls) => '<svg viewBox="0 0 24 24" class="ic' + (cls ? ' ' + cls : '') + '">' + IC[n] + '</svg>';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}
function btn(text, fn, cls) { const b = el('button', cls || 'btn ghost', text); b.onclick = fn; return b; }
function ibtn(name, fn) { const b = el('button', 'ibtn'); b.innerHTML = icon(name); b.onclick = (e) => { e.stopPropagation(); fn(e); }; return b; }

const io = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) { io.unobserve(e.target); if (e.target._load) e.target._load(); }
}));
const covers = new Map();
let chain = Promise.resolve();
const onlineCover = (t) => {
  const p = chain.then(() => invoke('online_cover', { artist: t.artist || '', title: t.title || '', album: t.album || '' }).catch(() => null));
  chain = p.then(() => new Promise((r) => setTimeout(r, 150)));
  return p;
};
async function coverFor(path, node) {
  if (!covers.has(path)) {
    covers.set(path, (async () => {
      let c = await invoke('get_cover', { path }).catch(() => null);
      if (!c) {
        c = S.coverUrl[path] || null;
        if (!c) {
          const t = tmap().get(path);
          if (t) { c = await onlineCover(t); if (c) { S.coverUrl[path] = c; saveSoon(); } }
        }
      }
      return c;
    })());
  }
  const c = await covers.get(path);
  node.style.backgroundImage = c ? "url('" + c + "')" : '';
}
function lazyCover(node, path) { node._load = () => coverFor(path, node); io.observe(node); }
const firstPath = (paths) => paths.find((p) => tmap().has(p));

function artistsList() {
  const m = new Map();
  S.tracks.forEach((t) => { const n = t.artist || UNK; if (!m.has(n)) m.set(n, { name: n, tracks: [] }); m.get(n).tracks.push(t); });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}
function albumsList() {
  const m = new Map();
  S.tracks.forEach((t) => { if (!t.album) return; if (!m.has(t.album)) m.set(t.album, { name: t.album, artist: t.artist || '', tracks: [] }); m.get(t.album).tracks.push(t); });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}
function getCol(kind, id) {
  const m = tmap();
  if (kind === 'likes') { const tr = S.likes.map((p) => m.get(p)).filter(Boolean); return { kind, title: 'Любимые треки', sub: tr.length + ' треков', tracks: tr, label: 'Плейлист' }; }
  if (kind === 'album') { const a = albumsList().find((x) => x.name === id); return a && { kind, title: a.name, sub: a.artist + ' · ' + a.tracks.length + ' треков', tracks: a.tracks, label: 'Альбом' }; }
  if (kind === 'artist') { const a = artistsList().find((x) => x.name === id); return a && { kind, title: a.name, sub: a.tracks.length + ' треков', tracks: a.tracks, label: 'Исполнитель', round: true }; }
  if (kind === 'playlist') { const p = S.playlists.find((x) => x.id === id); if (!p) return null; const tr = p.paths.map((x) => m.get(x)).filter(Boolean); return { kind, title: p.name, sub: tr.length + ' треков', tracks: tr, label: 'Плейлист', pl: p }; }
  return null;
}

function go(name) { view = { name }; render(); }
function openCol(kind, id) { view = { name: 'col', kind, id }; render(); }

function render() {
  const root = { home: 'home', search: 'search', library: 'library', col: 'library', echo: 'echo', settings: 'settings' }[view.name] || '';
  document.querySelectorAll('.rbtn').forEach((b) => b.classList.toggle('on', b.dataset.v === root));
  const c = $('#view');
  c.innerHTML = '';
  c.classList.remove('fade');
  void c.offsetWidth;
  c.classList.add('fade');
  c.scrollTop = 0;
  ({ home: rHome, search: rSearch, library: rLibrary, col: rCol, now: rNow, echo: rEcho, settings: rSettings }[view.name])(c);
}

function topbar(title, sub, actions) {
  const h = el('div', 'top');
  const l = el('div');
  l.append(el('h1', null, title));
  if (sub) l.append(el('p', 'sub', sub));
  h.append(l);
  if (actions && actions.length) { const r = el('div', 'acts'); r.append(...actions); h.append(r); }
  return h;
}

function toggleLike(path) {
  const i = S.likes.indexOf(path);
  if (i >= 0) S.likes.splice(i, 1); else S.likes.unshift(path);
  saveSoon();
  const on = S.likes.includes(path);
  document.querySelectorAll('.trow').forEach((r) => {
    if (r.dataset.path === path) { const b = r.querySelector('.like'); if (b) b.classList.toggle('liked', on); }
  });
  updateDockLike();
}
function likeBtn(path) {
  const b = el('button', 'ibtn like' + (S.likes.includes(path) ? ' liked' : ''));
  b.innerHTML = icon('heart');
  b.onclick = (e) => { e.stopPropagation(); toggleLike(path); };
  return b;
}
function updateDockLike() { $('#dlike').classList.toggle('liked', !!curPath() && S.likes.includes(curPath())); }

function trackRow(t, list, i, remove) {
  const r = el('div', 'trow' + (curPath() === t.path ? ' on' : ''));
  r.dataset.path = t.path;
  const cv = el('div', 'tcover');
  lazyCover(cv, t.path);
  const meta = el('div', 'tmeta');
  meta.append(el('b', null, t.title), el('span', null, t.artist || UNK));
  r.append(cv, meta, el('span', 'tdur', fmt(t.duration)), likeBtn(t.path), ibtn('plus', () => pickPlaylist(t.path)));
  if (remove) r.append(ibtn('x', () => remove(t.path)));
  r.onclick = () => playList(list.map((x) => x.path), i);
  return r;
}
function trackRows(list, remove) {
  const cap = 400;
  const box = el('div', 'tlist');
  list.slice(0, cap).forEach((t, i) => box.append(trackRow(t, list, i, remove)));
  if (list.length > cap) box.append(el('p', 'muted', 'Показано ' + cap + ' из ' + list.length + '. Уточни фильтр.'));
  return box;
}
function entityRow(e) {
  const r = el('div', 'erow');
  const cv = el('div', 'tcover' + (e.round ? ' round' : ''));
  if (e.path) lazyCover(cv, e.path);
  const meta = el('div', 'tmeta');
  meta.append(el('b', null, e.title), el('span', null, e.sub || ''));
  r.append(cv, meta);
  if (e.right) r.append(e.right);
  r.onclick = e.onclick;
  return r;
}
function trackCard(t, list, i) {
  const card = el('div', 'hcard');
  const cv = el('div', 'hcover');
  lazyCover(cv, t.path);
  card.append(cv, el('b', null, t.title), el('span', null, t.artist || UNK));
  card.onclick = () => playList(list.map((x) => x.path), i);
  return card;
}
function hsection(title, list) {
  if (!list.length) return null;
  const box = el('div');
  box.append(el('h3', null, title));
  const row = el('div', 'hscroll');
  list.forEach((t, i) => row.append(trackCard(t, list, i)));
  box.append(row);
  return box;
}

function rHome(c) {
  const h = new Date().getHours();
  const part = h < 5 ? ['Доброй ночи', 'НОЧИ'] : h < 12 ? ['Доброе утро', 'УТРА'] : h < 18 ? ['Добрый день', 'ДНЯ'] : ['Добрый вечер', 'ВЕЧЕРА'];
  c.append(topbar(part[0], 'Lane Fork'));
  if (!S.tracks.length) {
    const e = el('div', 'empty');
    e.append(el('h2', null, 'Здесь пока тихо'), el('p', 'sub', 'Добавь папку с музыкой, и здесь появятся твои подборки.'), btn('Добавить папку', addFolder, 'btn primary'));
    c.append(e);
    return;
  }
  const mix = shuffled(S.tracks).slice(0, 30);
  const spots = [[88, 58, 72], [77, 83, 84], [50, 94, 66], [23, 83, 80], [12, 58, 70], [23, 33, 86], [50, 22, 74], [77, 33, 78]];
  const orbit = el('div', 'orbit');
  mix.slice(0, spots.length).forEach((t, i) => {
    const [x, y, s] = spots[i];
    const d = el('div', 'orb');
    d.style.left = x + '%';
    d.style.top = y + '%';
    d.style.width = s + 'px';
    d.style.height = s + 'px';
    d.style.animationDelay = (-i * 0.9) + 's';
    d.title = t.title;
    lazyCover(d, t.path);
    d.onclick = () => playList(mix.map((z) => z.path), i);
    orbit.append(d);
  });
  const cp = el('button', 'orbplay');
  cp.innerHTML = icon('play', 'fill');
  cp.onclick = () => playList(mix.map((z) => z.path), 0);
  const lb = el('div', 'orblabel');
  lb.innerHTML = 'ЗВУКИ<br>ВАШЕГО<br><em>' + part[1] + '</em>';
  orbit.append(cp, lb);
  c.append(orbit);
  const m = tmap();
  const recent = S.history.map((p) => m.get(p)).filter(Boolean).slice(0, 12);
  const top = Object.entries(S.plays).sort((a, b) => b[1] - a[1]).map(([p]) => m.get(p)).filter(Boolean).slice(0, 12);
  const liked = S.likes.map((p) => m.get(p)).filter(Boolean).slice(0, 12);
  [hsection('Недавно слушали', recent), hsection('Любимые треки', liked), hsection('Часто слушаете', top), hsection('Случайная подборка', shuffled(S.tracks).slice(0, 12))]
    .filter(Boolean).forEach((s) => c.append(s));
}

function remember(e) {
  S.shist = [e, ...S.shist.filter((x) => !(x.kind === e.kind && x.id === e.id))].slice(0, 15);
  saveSoon();
}
function openEntity(e, list) {
  if (e.kind === 'track') { if (list) playList(list.map((t) => t.path), list.findIndex((t) => t.path === e.id)); else playList([e.id], 0); }
  else openCol(e.kind, e.id);
}
const KIND = { track: 'Трек', album: 'Альбом', artist: 'Исполнитель', playlist: 'Плейлист' };

function rSearch(c) {
  c.append(topbar('Поиск'));
  const bar = el('div', 'searchbar');
  bar.innerHTML = icon('search');
  const inp = el('input');
  inp.placeholder = 'Поиск треков, исполнителей, альбомов';
  inp.value = sq;
  bar.append(inp);
  c.append(bar);
  const box = el('div');
  c.append(box);
  const draw = () => {
    box.innerHTML = '';
    const f = norm(sq);
    const list = el('div', 'elist');
    if (!f) {
      if (!S.shist.length) { box.append(el('p', 'muted', 'Начни вводить название, исполнителя или альбом.')); return; }
      S.shist.forEach((e) => {
        const rm = ibtn('x', () => { S.shist = S.shist.filter((x) => x !== e); saveSoon(); draw(); });
        list.append(entityRow({ title: e.title, sub: KIND[e.kind] + ' · ' + e.sub, path: e.path, round: e.kind === 'artist', right: rm, onclick: () => openEntity(e) }));
      });
      box.append(list);
      return;
    }
    const tracks = S.tracks.filter((t) => norm(t.title + ' ' + t.artist + ' ' + t.album).includes(f)).slice(0, 30);
    const albums = albumsList().filter((a) => norm(a.name + ' ' + a.artist).includes(f)).slice(0, 8);
    const artists = artistsList().filter((a) => norm(a.name).includes(f)).slice(0, 8);
    const pls = S.playlists.filter((p) => norm(p.name).includes(f));
    artists.forEach((a) => { const e = { kind: 'artist', id: a.name, title: a.name, sub: a.tracks.length + ' треков', path: a.tracks[0].path }; list.append(entityRow({ ...e, sub: 'Исполнитель', round: true, onclick: () => { remember(e); openEntity(e); } })); });
    albums.forEach((a) => { const e = { kind: 'album', id: a.name, title: a.name, sub: a.artist, path: a.tracks[0].path }; list.append(entityRow({ ...e, sub: 'Альбом · ' + a.artist, onclick: () => { remember(e); openEntity(e); } })); });
    pls.forEach((p) => { const e = { kind: 'playlist', id: p.id, title: p.name, sub: p.paths.length + ' треков', path: firstPath(p.paths) }; list.append(entityRow({ ...e, sub: 'Плейлист · ' + p.paths.length + ' треков', onclick: () => { remember(e); openEntity(e); } })); });
    tracks.forEach((t) => { const e = { kind: 'track', id: t.path, title: t.title, sub: t.artist || UNK, path: t.path }; list.append(entityRow({ ...e, sub: 'Трек · ' + (t.artist || UNK), onclick: () => { remember(e); openEntity(e, tracks); } })); });
    box.append(list.children.length ? list : el('p', 'muted', 'Ничего не найдено.'));
  };
  inp.oninput = () => { sq = inp.value; draw(); };
  draw();
  setTimeout(() => inp.focus(), 0);
}

function rLibrary(c) {
  c.append(topbar('Медиатека', '', [btn('Добавить папку', addFolder, 'btn primary'), btn('Обновить', rescan, 'btn ghost')]));
  const chips = el('div', 'chips');
  [['all', 'Все'], ['tracks', 'Треки'], ['playlists', 'Плейлисты'], ['artists', 'Исполнители'], ['albums', 'Альбомы']].forEach(([k, n]) => {
    const b = el('button', 'chip' + (libTab === k ? ' on' : ''), n);
    b.onclick = () => { libTab = k; render(); };
    chips.append(b);
  });
  c.append(chips);
  if (libTab === 'all') {
    const imp = el('div', 'bigcard');
    imp.innerHTML = icon('import', 'lead');
    const im = el('div', 'tmeta');
    im.append(el('b', null, 'Импорт музыки'), el('span', null, 'Плейлисты из файлов M3U, CSV, TXT, JSON'));
    imp.append(im);
    imp.insertAdjacentHTML('beforeend', icon('chevron', 'lead'));
    imp.onclick = importPlaylist;
    c.append(imp);
  }
  if (libTab === 'all' || libTab === 'playlists') {
    const lk = el('div', 'bigcard');
    const lm = el('div', 'tmeta');
    lm.append(el('b', null, 'Любимые треки'), el('span', null, S.likes.length + ' треков'));
    const hb = el('button', 'likebtn');
    hb.innerHTML = icon('heart');
    hb.onclick = (e) => { e.stopPropagation(); const col = getCol('likes'); if (col.tracks.length) playList(col.tracks.map((t) => t.path), 0); };
    lk.append(lm, hb);
    lk.onclick = () => openCol('likes');
    c.append(lk);
  }
  const q = el('input', 'field');
  q.placeholder = 'Фильтр';
  q.value = libFilter;
  c.append(q);
  if (libTab === 'playlists') {
    const name = el('input', 'field');
    name.placeholder = 'Название нового плейлиста';
    const row = el('div', 'inline');
    row.append(name, btn('Создать', () => {
      const n = name.value.trim();
      if (!n) return;
      S.playlists.push({ id: uid(), name: n, paths: [] });
      save();
      render();
    }, 'btn primary'));
    c.append(row);
  }
  const box = el('div');
  c.append(box);
  const draw = () => {
    box.innerHTML = '';
    const f = norm(libFilter);
    const mt = (s) => !f || norm(s).includes(f);
    const plRows = S.playlists.filter((p) => mt(p.name)).map((p) => entityRow({ title: p.name, sub: 'Плейлист · ' + p.paths.length + ' треков', path: firstPath(p.paths), onclick: () => openCol('playlist', p.id) }));
    const arRows = artistsList().filter((a) => mt(a.name)).map((a) => entityRow({ title: a.name, sub: 'Исполнитель', path: a.tracks[0].path, round: true, onclick: () => openCol('artist', a.name) }));
    const alRows = albumsList().filter((a) => mt(a.name + ' ' + a.artist)).map((a) => entityRow({ title: a.name, sub: 'Альбом · ' + a.artist, path: a.tracks[0].path, onclick: () => openCol('album', a.name) }));
    if (libTab === 'tracks') {
      const trs = S.tracks.filter((t) => mt(t.title + ' ' + t.artist + ' ' + t.album));
      box.append(trs.length ? trackRows(trs) : el('p', 'muted', S.tracks.length ? 'Ничего не найдено.' : 'Добавь папку с музыкой.'));
      return;
    }
    const rows = libTab === 'playlists' ? plRows : libTab === 'artists' ? arRows : libTab === 'albums' ? alRows : [...plRows, ...arRows, ...alRows].slice(0, 150);
    if (!rows.length) { box.append(el('p', 'muted', S.tracks.length ? 'Ничего не найдено.' : 'Добавь папку с музыкой кнопкой сверху.')); return; }
    const l = el('div', 'elist');
    rows.forEach((r) => l.append(r));
    box.append(l);
  };
  q.oninput = () => { libFilter = q.value; draw(); };
  draw();
}

function rCol(c) {
  const col = getCol(view.kind, view.id);
  if (!col) { go('library'); return; }
  c.append(btn('← Медиатека', () => go('library'), 'btn ghost small'));
  const head = el('div', 'colhead');
  const cv = el('div', 'colcover' + (col.round ? ' round' : ''));
  if (col.tracks[0]) lazyCover(cv, col.tracks[0].path);
  const info = el('div', 'colinfo');
  info.append(el('small', null, col.label), el('h1', null, col.title), el('p', 'sub', col.sub));
  const acts = el('div', 'acts');
  acts.append(
    btn('Слушать', () => col.tracks.length && playList(col.tracks.map((t) => t.path), 0), 'btn primary'),
    btn('Перемешать', () => { if (!col.tracks.length) return; S.settings.shuffle = true; updateModes(); saveSoon(); playList(shuffled(col.tracks.map((t) => t.path)), 0); }, 'btn ghost')
  );
  if (col.pl) acts.append(btn('Удалить плейлист', () => { S.playlists = S.playlists.filter((x) => x.id !== col.pl.id); save(); go('library'); }, 'btn ghost'));
  info.append(acts);
  head.append(cv, info);
  c.append(head);
  const rm = col.pl ? (path) => { col.pl.paths = col.pl.paths.filter((x) => x !== path); save(); render(); } : null;
  c.append(col.tracks.length ? trackRows(col.tracks, rm) : el('p', 'muted', 'Здесь пока пусто.'));
}

const lcache = new Map();
function parseLrc(txt) {
  const synced = [];
  const plain = [];
  for (const raw of txt.split(String.fromCharCode(10))) {
    let line = raw.split(String.fromCharCode(13)).join('').trim();
    if (!line) continue;
    const stamps = [];
    let meta = false;
    while (line.startsWith('[')) {
      const e = line.indexOf(']');
      if (e < 0) break;
      const p = line.slice(1, e).split(':');
      if (p.length >= 2 && p[0].trim() !== '' && !isNaN(Number(p[0]))) stamps.push(Number(p[0]) * 60 + parseFloat(p.length === 3 ? p[1] + '.' + p[2] : p[1]));
      else meta = true;
      line = line.slice(e + 1).trim();
    }
    if (stamps.length) { if (line) stamps.forEach((t) => synced.push({ t, text: line })); }
    else if (!meta && line) plain.push({ t: 0, text: line });
  }
  synced.sort((a, b) => a.t - b.t);
  return synced.length ? { synced: true, lines: synced } : { synced: false, lines: plain };
}
function loadLyrics(path) {
  if (!lcache.has(path)) {
    const dot = path.lastIndexOf('.');
    lcache.set(path, invoke('read_text', { path: (dot > 0 ? path.slice(0, dot) : path) + '.lrc' }).then(parseLrc).catch(() => null));
  }
  return lcache.get(path);
}

function rNow(c) {
  const t = curTrack();
  if (!t) { c.append(topbar('Сейчас играет'), el('p', 'muted', 'Ничего не играет. Выбери трек в медиатеке.')); return; }
  const wrap = el('div', 'nowview');
  const big = el('div', 'bigcover');
  coverFor(t.path, big);
  const info = el('div', 'nowinfo');
  info.append(el('h1', null, t.title), el('p', 'sub', (t.artist || UNK) + (t.album ? ' · ' + t.album : '')));
  const lyr = el('div', 'lyrics');
  lyr.textContent = 'Ищу текст...';
  info.append(lyr);
  loadLyrics(t.path).then((l) => {
    lyr.innerHTML = '';
    if (!l || !l.lines.length) { lyr.append(el('p', null, 'Текст не найден. Положи рядом с треком файл с таким же именем и расширением .lrc.')); return; }
    l.lines.forEach((x) => { const p = el('p', null, x.text); p.dataset.t = x.t; lyr.append(p); });
    lyr.dataset.synced = l.synced ? '1' : '';
  });
  const m = tmap();
  const up = queue.slice(index + 1, index + 16).map((p) => m.get(p)).filter(Boolean);
  info.append(el('h3', null, 'Далее'), up.length ? trackRows(up) : el('p', 'muted', 'Очередь закончилась.'));
  wrap.append(big, info);
  c.append(wrap);
}
setInterval(() => {
  const box = document.querySelector('.lyrics');
  if (!box || !box.dataset.synced) return;
  const ps = [...box.querySelectorAll('p')];
  let cur = -1;
  ps.forEach((p, i) => { if (parseFloat(p.dataset.t) <= lastPos + 0.25) cur = i; });
  ps.forEach((p, i) => p.classList.toggle('on', i === cur));
  if (cur >= 0 && box._cur !== cur) { box._cur = cur; box.scrollTop = ps[cur].offsetTop - box.clientHeight / 2 + ps[cur].clientHeight / 2; }
}, 200);

function pickPlaylist(path) {
  const m = el('div', 'modal');
  const box = el('div', 'box');
  box.append(el('h3', null, 'Добавить в плейлист'));
  S.playlists.forEach((p) => box.append(btn(p.name + ' (' + p.paths.length + ')', () => { if (!p.paths.includes(path)) p.paths.push(path); save(); m.remove(); notice('Добавлено в «' + p.name + '»'); }, 'btn ghost wide')));
  const inp = el('input', 'field');
  inp.placeholder = 'Новый плейлист';
  box.append(inp, btn('Создать и добавить', () => {
    const n = inp.value.trim();
    if (!n) return;
    S.playlists.push({ id: uid(), name: n, paths: [path] });
    save();
    m.remove();
    notice('Плейлист создан');
  }, 'btn primary wide'), btn('Отмена', () => m.remove(), 'btn ghost wide'));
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
  setTracks([...all.values()].sort(cmp));
  await save();
  notice('Треков в библиотеке: ' + S.tracks.length);
  render();
}
async function addFolder() {
  const d = await pickFile({ directory: true, multiple: false });
  if (!d) return;
  if (!S.folders.includes(d)) S.folders.push(d);
  await scanAll([d]);
}
async function rescan() { setTracks([]); await scanAll(S.folders); }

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
  const lines = text.split(String.fromCharCode(10)).map((l) => l.split(String.fromCharCode(13)).join('').trim()).filter(Boolean);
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
  const f = await pickFile({ multiple: false, filters: [{ name: 'Playlist', extensions: ['m3u', 'm3u8', 'csv', 'txt', 'json'] }] });
  if (!f) return;
  let entries;
  try { entries = parseEntries(f, await invoke('read_text', { path: f })); }
  catch (err) { notice('Не удалось прочитать файл: ' + err); return; }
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
  for (const e of entries) { const t = matchTrack(e, idx); if (t && !found.includes(t.path)) found.push(t.path); }
  const nm = baseName(f);
  const dot = nm.lastIndexOf('.');
  const name = dot > 0 ? nm.slice(0, dot) : nm;
  const id = uid();
  S.playlists.push({ id, name, paths: found });
  await save();
  notice('Импорт «' + name + '»: найдено ' + found.length + ' из ' + entries.length);
  openCol('playlist', id);
}

function updateModes() {
  $('#bshuffle').classList.toggle('on', S.settings.shuffle);
  $('#brepeat').classList.toggle('on', S.settings.repeat !== 'off');
  $('#brepeat').innerHTML = icon('repeat') + (S.settings.repeat === 'one' ? '<b class="one">1</b>' : '');
}
function setPlayIcon() { $('#bplay').innerHTML = icon(playing ? 'pause' : 'play', 'fill'); }

async function playList(paths, i) { queue = paths; await playAt(i); }
async function playAt(i) {
  if (i < 0 || i >= queue.length) return;
  index = i;
  ended = false;
  const path = queue[i];
  await invoke('play', { path });
  S.history = [path, ...S.history.filter((p) => p !== path)].slice(0, 100);
  S.plays[path] = (S.plays[path] || 0) + 1;
  saveSoon();
  const t = curTrack();
  $('#dtitle').textContent = t ? t.title : baseName(path);
  $('#dartist').textContent = t ? (t.artist || UNK) : '';
  playing = true;
  setPlayIcon();
  updateDockLike();
  coverFor(path, $('#dcover'));
  coverFor(path, $('#ambient'));
  if (view.name === 'now') render();
  else document.querySelectorAll('.trow').forEach((r) => r.classList.toggle('on', r.dataset.path === path));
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
    if (auto && S.settings.repeat === 'off') { playing = false; setPlayIcon(); return; }
    return playAt(0);
  }
  return playAt(i);
}
function prev() {
  if (!queue.length) return;
  if (lastPos > 3) return invoke('seek', { position: 0 });
  return playAt((index - 1 + queue.length) % queue.length);
}
async function toggle() {
  if (index < 0) return;
  if (playing) { await invoke('pause'); playing = false; } else { await invoke('resume'); playing = true; }
  setPlayIcon();
}
const setP = (inp) => { const mx = parseFloat(inp.max) || 1; inp.style.setProperty('--p', (parseFloat(inp.value) / mx) * 100 + '%'); };

setInterval(async () => {
  if (index < 0) return;
  let st;
  try { st = await invoke('get_status'); } catch (e) { return; }
  if (st.error) { $('#dtitle').textContent = 'Ошибка: ' + st.error; return; }
  lastPos = st.position;
  lastDur = st.duration;
  $('#tdur').textContent = fmt(st.duration);
  const sk = $('#seek');
  sk.max = st.duration || 1;
  if (!dragging) { sk.value = st.position; $('#tcur').textContent = fmt(st.position); setP(sk); }
  if (st.finished && !ended) {
    ended = true;
    if (S.settings.repeat === 'one') playAt(index); else next(true);
  }
}, 250);

const dayKey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
let lastTick = Date.now();
let ticks = 0;
setInterval(() => {
  const now = Date.now();
  const dt = Math.min((now - lastTick) / 1000, 2);
  lastTick = now;
  if (!playing || index < 0) return;
  const p = queue[index];
  if (!p) return;
  S.listen[p] = (S.listen[p] || 0) + dt;
  const d = new Date();
  S.hours[d.getHours()] += dt;
  const k = dayKey(d);
  S.days[k] = (S.days[k] || 0) + dt;
  ticks++;
  if (ticks % 30 === 0) save();
}, 1000);

function listCard(title, rows) {
  const card = el('div', 'echo-card');
  card.append(el('h3', null, title));
  if (!rows.length) card.append(el('p', 'muted', 'Пока нет данных.'));
  rows.forEach((r, i) => {
    const row = el('div', 'echo-row' + (r.click ? ' click' : ''));
    const mid = el('div');
    mid.append(el('b', null, r.name));
    if (r.sub) mid.append(el('span', 's', r.sub));
    row.append(el('span', 'n', String(i + 1)), mid, el('span', 'v', r.val));
    if (r.click) row.onclick = r.click;
    card.append(row);
  });
  return card;
}
function rEcho(c) {
  const m = tmap();
  const tracks = [];
  const artists = new Map();
  const albums = new Map();
  let total = 0;
  for (const [p, sec] of Object.entries(S.listen)) {
    total += sec;
    const t = m.get(p);
    if (!t) continue;
    tracks.push({ t, sec });
    artists.set(t.artist || UNK, (artists.get(t.artist || UNK) || 0) + sec);
    if (t.album) albums.set(t.album, (albums.get(t.album) || 0) + sec);
  }
  const top = (mp) => [...mp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  tracks.sort((a, b) => b.sec - a.sec);
  const topT = tracks.slice(0, 5);
  const topA = top(artists);
  let peak = 0;
  S.hours.forEach((v, i) => { if (v > S.hours[peak]) peak = i; });
  const activeDays = Object.values(S.days).filter((v) => v > 60).length;
  let streak = 0;
  const d = new Date();
  if (!(S.days[dayKey(d)] > 0)) d.setDate(d.getDate() - 1);
  while (S.days[dayKey(d)] > 0) { streak++; d.setDate(d.getDate() - 1); }
  const summary = () => 'Моё Эхо в Lane Fork: ' + fmtDur(total) + ' музыки, треков: ' + tracks.length + ', активных дней: ' + activeDays + (topA[0] ? ', главный исполнитель: ' + topA[0][0] : '') + (topT[0] ? ', главный трек: ' + topT[0].t.title : '') + '.';
  c.append(topbar('Эхо', 'Твоя статистика прослушивания', [btn('Копировать итоги', () => { navigator.clipboard.writeText(summary()).then(() => notice('Итоги скопированы')).catch(() => notice('Не удалось скопировать')); }, 'btn ghost')]));
  if (total < 60) { c.append(el('p', 'muted', 'Пока мало данных. Слушай музыку, и здесь появятся твои итоги.')); return; }
  const hero = el('div', 'echo-hero');
  hero.append(el('small', null, 'Ты слушал'), el('h1', null, fmtDur(total)), el('p', null, 'Треков: ' + tracks.length + ' · Активных дней: ' + activeDays));
  c.append(hero);
  const grid = el('div', 'echo-grid');
  grid.append(
    listCard('Топ треков', topT.map((x) => ({ name: x.t.title, sub: x.t.artist, val: fmtDur(x.sec), click: () => playList([x.t.path], 0) }))),
    listCard('Топ исполнителей', topA.map(([n, s]) => ({ name: n, val: fmtDur(s) }))),
    listCard('Топ альбомов', top(albums).map(([n, s]) => ({ name: n, val: fmtDur(s) })))
  );
  const when = el('div', 'echo-card');
  when.append(el('h3', null, 'Когда ты слушаешь'));
  const bars = el('div', 'bars');
  const mx = Math.max(...S.hours, 1);
  S.hours.forEach((v, i) => { const b = el('i'); b.style.height = Math.max(2, (v / mx) * 100) + '%'; b.title = i + ':00'; bars.append(b); });
  when.append(bars, el('p', 'muted', 'Пик: ' + String(peak).padStart(2, '0') + ':00. Слева полночь, справа 23:00.'));
  const st = el('div', 'echo-card');
  st.append(el('h3', null, 'Серия'), el('div', 'bigstat', streak + ' дн.'), el('p', 'muted', 'слушаешь музыку подряд'));
  grid.append(when, st);
  c.append(grid);
}

function setAccent(a) {
  const p = PAL.find((x) => x[0] === a) || PAL[0];
  const r = document.documentElement.style;
  r.setProperty('--accent', p[0]);
  r.setProperty('--accent2', p[1]);
  S.settings.accent = p[0];
}
function switchRow(label, get, set) {
  const r = el('div', 'srow');
  r.append(el('span', null, label));
  const b = el('button', 'switch');
  const upd = () => b.classList.toggle('on', get());
  upd();
  b.onclick = () => { set(!get()); upd(); };
  r.append(b);
  return r;
}
const applyEq = () => { const e = S.settings.eq || [0, 0, 0]; invoke('set_eq', { low: e[0], mid: e[1], high: e[2] }); };
const PRESETS = { 'Плоский': [0, 0, 0], 'Бас+': [6, 0, -1], 'Вокал': [-2, 4, 2], 'Яркий': [-1, 1, 6] };
const REPO = 'iqkrisssss/lane-fork-windows';
async function currentVersion() { try { return await T.app.getVersion(); } catch (e) { return '0.1.0'; } }
const newer = (a, b) => { const pa = a.split('.').map(Number); const pb = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((pa[i] || 0) > (pb[i] || 0)) return true; if ((pa[i] || 0) < (pb[i] || 0)) return false; } return false; };
async function checkUpdate(manual) {
  try {
    const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest');
    if (!r.ok) { if (manual) notice('Релизов пока нет'); return null; }
    const j = await r.json();
    const raw = j.tag_name || '';
    const tag = raw.startsWith('v') ? raw.slice(1) : raw;
    const v = await currentVersion();
    if (tag && newer(tag, v)) { notice('Доступна версия ' + tag); return { tag, url: j.html_url }; }
    if (manual) notice('У вас последняя версия ' + v);
  } catch (e) { if (manual) notice('Не удалось проверить обновления'); }
  return null;
}

function rSettings(c) {
  c.append(topbar('Настройки'));
  c.append(el('h3', null, 'Цвет акцента'));
  const sw = el('div', 'swatches');
  PAL.forEach(([a, b]) => {
    const s = el('button', 'sw' + (S.settings.accent === a ? ' on' : ''));
    s.style.background = 'linear-gradient(135deg,' + a + ',' + b + ')';
    s.onclick = () => { setAccent(a); saveSoon(); render(); };
    sw.append(s);
  });
  c.append(sw);
  c.append(el('h3', null, 'Оформление'));
  c.append(switchRow('3D-фон, реагирующий на музыку', () => S.settings.fx !== false, (v) => { S.settings.fx = v; saveSoon(); }));

  c.append(el('h3', null, 'Эквалайзер'));
  if (!S.settings.eq) S.settings.eq = [0, 0, 0];
  const e = S.settings.eq;
  ['Басы', 'Середина', 'Верха'].forEach((n, i) => {
    const row = el('div', 'eqrow');
    const sl = el('input');
    sl.type = 'range';
    sl.min = -12;
    sl.max = 12;
    sl.step = 1;
    sl.value = e[i];
    const upd = () => sl.style.setProperty('--p', ((e[i] + 12) / 24) * 100 + '%');
    upd();
    const val = el('b', null, e[i] + ' дБ');
    sl.oninput = () => { e[i] = parseFloat(sl.value); val.textContent = e[i] + ' дБ'; upd(); applyEq(); saveSoon(); };
    row.append(el('span', null, n), sl, val);
    c.append(row);
  });
  const pr = el('div', 'acts');
  Object.entries(PRESETS).forEach(([n, v]) => pr.append(btn(n, () => { S.settings.eq = v.slice(); applyEq(); saveSoon(); render(); })));
  c.append(pr);

  c.append(el('h3', null, 'Папки библиотеки'));
  if (!S.folders.length) c.append(el('p', 'muted', 'Папок пока нет.'));
  S.folders.forEach((fo) => {
    const r = el('div', 'frow');
    r.append(el('span', null, fo), btn('Убрать', () => {
      S.folders = S.folders.filter((x) => x !== fo);
      setTracks(S.tracks.filter((t) => !t.path.startsWith(fo)));
      save();
      render();
    }));
    c.append(r);
  });

  c.append(el('h3', null, 'Windows'));
  const auto = el('div', 'srow');
  auto.append(el('span', null, 'Запускать вместе с Windows'));
  const ab = el('button', 'switch');
  const refresh = async () => { try { ab.classList.toggle('on', await T.autostart.isEnabled()); } catch (err) { ab.disabled = true; } };
  ab.onclick = async () => { try { if (await T.autostart.isEnabled()) await T.autostart.disable(); else await T.autostart.enable(); } catch (err) { notice('Автозапуск: ' + err); } refresh(); };
  refresh();
  auto.append(ab);
  c.append(auto);
  c.append(switchRow('Крестик сворачивает в трей', () => !!S.settings.tray, (v) => { S.settings.tray = v; invoke('set_close_to_tray', { on: v }); saveSoon(); }));

  c.append(el('h3', null, 'Обновления'));
  const info = el('p', 'muted', '');
  currentVersion().then((v) => { info.textContent = 'Текущая версия: ' + v; });
  const ur = el('div', 'acts');
  ur.append(btn('Проверить обновления', async () => {
    const u = await checkUpdate(true);
    if (!u) return;
    info.textContent = 'Новая версия ' + u.tag + ': ' + u.url;
    ur.append(btn('Скопировать ссылку', () => { navigator.clipboard.writeText(u.url).then(() => notice('Ссылка скопирована')); }));
  }));
  c.append(info, ur);

  c.append(el('h3', null, 'История'));
  c.append(btn('Очистить историю и статистику', () => {
    S.history = [];
    S.plays = {};
    S.listen = {};
    S.hours = new Array(24).fill(0);
    S.days = {};
    S.shist = [];
    save();
    notice('История очищена');
  }));
  c.append(el('h3', null, 'Горячие клавиши'));
  c.append(el('p', 'muted', 'Пробел — пауза, N — следующий, P — предыдущий, стрелки влево и вправо — перемотка на 5 секунд. Медиа-клавиши клавиатуры работают и в свёрнутом виде.'));
}

function buildChrome() {
  const rail = $('#rail');
  const brand = el('div', 'brand');
  brand.innerHTML = '<i></i><i></i><i></i>';
  rail.append(brand);
  [['home', 'Главная'], ['search', 'Поиск'], ['library', 'Медиатека'], ['echo', 'Эхо'], ['settings', 'Настройки']].forEach(([v, t]) => {
    const b = el('button', 'rbtn');
    b.dataset.v = v;
    b.title = t;
    b.innerHTML = icon(v);
    b.onclick = () => go(v);
    if (v === 'settings') b.style.marginTop = 'auto';
    rail.append(b);
  });
  $('#dlike').innerHTML = icon('heart');
  $('#bshuffle').innerHTML = icon('shuffle');
  $('#bprev').innerHTML = icon('prev', 'fill');
  $('#bnext').innerHTML = icon('next', 'fill');
  setPlayIcon();
  updateModes();
  $('#bplay').onclick = toggle;
  $('#bnext').onclick = () => next(false);
  $('#bprev').onclick = () => prev();
  $('#bshuffle').onclick = () => { S.settings.shuffle = !S.settings.shuffle; updateModes(); saveSoon(); };
  $('#brepeat').onclick = () => { const o = ['off', 'all', 'one']; S.settings.repeat = o[(o.indexOf(S.settings.repeat) + 1) % 3]; updateModes(); saveSoon(); };
  $('#dlike').onclick = (e) => { e.stopPropagation(); if (curPath()) toggleLike(curPath()); };
  $('#dockinfo').onclick = () => { view = { name: 'now' }; render(); };
  const vol = $('#vol');
  vol.oninput = () => { const v = parseFloat(vol.value); S.settings.volume = v; invoke('set_volume', { value: v }); setP(vol); saveSoon(); };
  const sk = $('#seek');
  sk.addEventListener('pointerdown', () => { dragging = true; });
  sk.addEventListener('input', () => { $('#tcur').textContent = fmt(sk.value); setP(sk); });
  sk.addEventListener('change', async () => { await invoke('seek', { position: parseFloat(sk.value) }); dragging = false; sk.blur(); });
}

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.target.blur) e.target.blur();
  if (e.code === 'Space') { e.preventDefault(); toggle(); }
  else if (e.code === 'ArrowRight') invoke('seek', { position: Math.min(lastPos + 5, lastDur) });
  else if (e.code === 'ArrowLeft') invoke('seek', { position: Math.max(lastPos - 5, 0) });
  else if (e.key === 'n' || e.key === 'N') next(false);
  else if (e.key === 'p' || e.key === 'P') prev();
});

function initWindows() {
  const keys = { MediaPlayPause: () => toggle(), MediaNextTrack: () => next(false), MediaPrevTrack: () => prev() };
  if (T.globalShortcut) {
    Object.entries(keys).forEach(([k, fn]) => {
      T.globalShortcut.register(k, (ev) => { if (!ev || !ev.state || ev.state === 'Pressed') fn(); }).catch(() => {});
    });
  }
  if (T.event) {
    T.event.listen('tray-action', (ev) => {
      if (ev.payload === 'toggle') toggle();
      else if (ev.payload === 'next') next(false);
      else if (ev.payload === 'prev') prev();
    });
  }
  invoke('set_close_to_tray', { on: !!S.settings.tray });
}

(async () => {
  try {
    const L = JSON.parse(await invoke('load_state'));
    Object.assign(S, L);
    S.settings = { ...DEF, ...(L.settings || {}) };
  } catch (e) {}
  S.tracks = S.tracks || [];
  tcache = null;
  S.playlists = S.playlists || [];
  S.folders = S.folders || [];
  S.history = S.history || [];
  S.plays = S.plays || {};
  S.listen = S.listen || {};
  S.hours = S.hours && S.hours.length === 24 ? S.hours : new Array(24).fill(0);
  S.days = S.days || {};
  S.likes = S.likes || [];
  S.shist = S.shist || [];
  S.coverUrl = S.coverUrl || {};
  setAccent(S.settings.accent);
  const vol = $('#vol');
  vol.value = S.settings.volume;
  buildChrome();
  setP(vol);
  setP($('#seek'));
  invoke('set_volume', { value: S.settings.volume });
  applyEq();
  initWindows();
  render();
  setTimeout(() => checkUpdate(false), 5000);
})();
