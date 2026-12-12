'use strict';
const T = window.__TAURI__;
const inv = (c, a) => T.core.invoke(c, a);
const $ = (s, r = document) => r.querySelector(s);
const BS = String.fromCharCode(92);
const NL = String.fromCharCode(10);
const CR = String.fromCharCode(13);
const UNK = 'Неизвестный исполнитель';
const GR = {
  lib: 'linear-gradient(90deg,#34e8b0,#2a9df4 55%,#7b52e0)',
  playlist: 'linear-gradient(90deg,#27e0b3,#2a9df4 55%,#6b4fd6)',
  album: 'linear-gradient(90deg,#ffb36b,#ff5f8f 55%,#9a5bff)',
  likes: 'linear-gradient(90deg,#ff8ac0,#ff4d6d 60%,#ffb36b)',
};
const PRESETS = { 'Плоский': [0, 0, 0], 'Бас+': [6, 0, -1], 'Вокал': [-2, 4, 2], 'Яркий': [-1, 1, 6] };

const S = {
  tracks: [], folders: [], playlists: [], likes: [], plays: {}, history: [], coverUrl: {},
  settings: { volume: 0.8, shuffle: false, repeat: 'off', eq: [0, 0, 0], tray: false },
};
const P = { queue: [], i: -1, playing: false, pos: 0, dur: 0, ended: false, drag: false, from: '' };
const ui = {};
const dw = { bt: null, n: -1 };
let view = { name: 'home' };
let tcache = null;
let query = '';
let libTab = 'tracks';
let libFilter = '';
let bgPath = null;
let bgSet = false;
let remain = false;

const tmap = () => tcache || (tcache = new Map(S.tracks.map((t) => [t.path, t])));
const setTracks = (l) => { S.tracks = l; tcache = null; };
const curPath = () => P.queue[P.i];
const cur = () => { const p = curPath(); return p ? tmap().get(p) : null; };
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const hm = (s) => { s = Math.floor(s || 0); const hh = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); return hh ? hh + ' ч ' + m + ' мин' : m + ' мин'; };
const base = (p) => p.split(BS).join('/').split('/').pop();
const NRE = new RegExp('[^' + BS + 'p{L}' + BS + 'p{N}]+', 'gu');
const norm = (s) => String(s || '').toLowerCase().replace(NRE, ' ').trim();
const plural = (n) => { const a = n % 100; const b = n % 10; return a > 10 && a < 20 ? 'треков' : b === 1 ? 'трек' : b > 1 && b < 5 ? 'трека' : 'треков'; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const shuffled = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sum = (list) => list.reduce((s, t) => s + (t.duration || 0), 0);

function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) {
    for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') Object.assign(e.style, v);
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return e;
}

const TX = (t, size) => '<text x="12" y="15.6" font-size="' + size + '" text-anchor="middle" fill="currentColor" stroke="none" font-weight="800">' + t + '</text>';
const IC = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>',
  disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.4"/>',
  deck: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.6"/><circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"/>',
  note: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.6"/><path d="M10.5 16.6V8.8l4.8-1.2v7.6"/><circle cx="9" cy="16.8" r="1.6"/><circle cx="13.8" cy="15.4" r="1.6"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14c2.6.2 5 2 5 5"/>',
  plist: '<path d="M4 6h10M4 11h10M4 16h6"/><path d="M19 8v8.2a2.4 2.4 0 1 1-1.6-2.3"/>',
  heart: '<path d="M12 20.4s-8-4.8-8-10.8A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8 2.6c0 6-8 10.8-8 10.8z"/>',
  play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5z"/>',
  pause: '<rect x="6" y="4" width="4.5" height="16" rx="1.2"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.2"/>',
  next: '<path d="M5 5v14l10-7z"/><rect x="16" y="5" width="3" height="14" rx="1"/>',
  prev: '<path d="M19 5v14L9 12z"/><rect x="5" y="5" width="3" height="14" rx="1"/>',
  shuffle: '<path d="M3 6h3.5c3.5 0 4 12 8 12H21M3 18h3.5c1.5 0 2.5-2 3.5-4M14 7.5c.8-1 1.7-1.5 2.5-1.5H21M18 3l3 3-3 3M18 15l3 3-3 3"/>',
  repeat: '<path d="M4 11V9a3 3 0 0 1 3-3h13M17 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H4M7 21l-3-3 3-3"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  fwd: '<path d="M9 5l7 7-7 7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  dots: '<circle cx="6" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="18" cy="12" r="1.6" fill="currentColor"/>',
  send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  queue: '<path d="M4 6h12M4 11h12M4 16h7M16 14l5 3-5 3z"/>',
  timer: '<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.5 2M9 3h6"/>',
  vol: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>',
  ab: TX('A-B', 9),
  back10: '<path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4"/>' + TX('10', 7),
  fwd10: '<path d="M20 12a8 8 0 1 1-3-6.2M20 4v4h-4"/>' + TX('10', 7),
  eq: '<path d="M5 4v16M12 4v16M19 4v16"/><circle cx="5" cy="14" r="2.2"/><circle cx="12" cy="8" r="2.2"/><circle cx="19" cy="15" r="2.2"/>',
  pladd: '<path d="M4 6h12M4 11h8M4 16h6M17 13v8M13 17h8"/>',
};
const ico = (n, f) => '<svg class="i' + (f ? ' f' : '') + '" viewBox="0 0 24 24">' + IC[n] + '</svg>';
const icon = (n, f) => h('span', { class: 'ic', html: ico(n, f) });
const ibtn = (n, title, fn, cls, f) => h('button', { class: 'ib ' + (cls || ''), title, 'aria-label': title, onclick: (e) => { e.stopPropagation(); fn(e); }, html: ico(n, f) });
const pill = (text, fn, ghost) => h('button', { class: 'pill' + (ghost ? ' ghost' : ''), onclick: fn }, text);
const eqEl = () => h('span', { class: 'eq', html: '<i></i><i></i><i></i><i></i>' });

const save = () => inv('save_state', { json: JSON.stringify(S) });
let saveT;
const later = () => { clearTimeout(saveT); saveT = setTimeout(save, 1000); };
let toastT;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), 3500); }

const covers = new Map();
let chain = Promise.resolve();
const online = (t) => {
  const p = chain.then(() => inv('online_cover', { artist: t.artist || '', title: t.title || '', album: t.album || '' }).catch(() => null));
  chain = p.then(() => new Promise((r) => setTimeout(r, 150)));
  return p;
};
function coverOf(path) {
  if (!covers.has(path)) {
    covers.set(path, (async () => {
      let c = await inv('get_cover', { path }).catch(() => null);
      if (!c) {
        c = S.coverUrl[path] || null;
        if (!c) {
          const t = tmap().get(path);
          if (t) { c = await online(t); if (c) { S.coverUrl[path] = c; later(); } }
        }
      }
      return c;
    })());
  }
  return covers.get(path);
}
async function paint(node, path) {
  const c = await coverOf(path);
  node.style.backgroundImage = c ? 'url("' + c + '")' : '';
}
const io = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) { io.unobserve(e.target); if (e.target._p) e.target._p(); }
}), { rootMargin: '200px' });
function lazy(node, path) { if (path) { node._p = () => paint(node, path); io.observe(node); } return node; }
function setBg(path) {
  bgSet = true;
  const b = $('#bg');
  if (!path) { b.style.backgroundImage = ''; bgPath = null; return; }
  if (path !== bgPath) { bgPath = path; paint(b, path); }
}

function artistList() {
  const m = new Map();
  S.tracks.forEach((t) => { const n = t.artist || UNK; if (!m.has(n)) m.set(n, { name: n, tracks: [] }); m.get(n).tracks.push(t); });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}
function albumList() {
  const m = new Map();
  S.tracks.forEach((t) => { if (!t.album) return; if (!m.has(t.album)) m.set(t.album, { name: t.album, artist: t.artist || '', tracks: [] }); m.get(t.album).tracks.push(t); });
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}
function col(kind, id) {
  const m = tmap();
  if (kind === 'likes') return { kind, id, label: 'Плейлист', title: 'Любимые треки', tracks: S.likes.map((p) => m.get(p)).filter(Boolean), grad: GR.likes };
  if (kind === 'album') { const a = albumList().find((x) => x.name === id); return a ? { kind, id, label: 'Альбом', title: a.name, tracks: a.tracks, grad: GR.album } : null; }
  if (kind === 'artist') { const a = artistList().find((x) => x.name === id); return a ? { kind, id, label: 'Исполнитель', title: a.name, tracks: a.tracks } : null; }
  if (kind === 'playlist') { const p = S.playlists.find((x) => x.id === id); return p ? { kind, id, label: 'Плейлист', title: p.name, tracks: p.paths.map((x) => m.get(x)).filter(Boolean), pl: p, grad: GR.playlist } : null; }
  return null;
}

const tabs = [];
let activeKey = '';
let hist = [];
let hpos = -1;
let navigating = false;
const keyOf = (v) => (v.name === 'col' ? 'col:' + v.kind + ':' + v.id : v.name);
function show(v) { view = v; render(); }
const openCol = (kind, id) => show({ name: 'col', kind, id });

function meta(v) {
  if (v.name === 'col') {
    const k = col(v.kind, v.id);
    const map = { artist: ['ИСПОЛНИТЕЛЬ', 'users', true], album: ['АЛЬБОМ', 'deck', true], playlist: ['ПЛЕЙЛИСТ', 'plist', false], likes: ['ЛЮБИМЫЕ', 'heart', true] };
    const m = map[v.kind] || ['РАЗДЕЛ', 'disc', false];
    return { label: m[0], title: k ? k.title : '...', icon: m[1], up: m[2] };
  }
  const P2 = { home: ['РАЗДЕЛ', 'Главная', 'disc'], search: ['РАЗДЕЛ', 'Поиск', 'search'], library: ['РАЗДЕЛ', 'Медиатека', 'deck'], artists: ['РАЗДЕЛ', 'Исполнители', 'mic'], playlists: ['РАЗДЕЛ', 'Плейлисты', 'note'], settings: ['РАЗДЕЛ', 'Настройки', 'eq'] };
  const p = P2[v.name] || P2.home;
  return { label: p[0], title: p[1], icon: p[2], up: false };
}
function playingIn(v) {
  const p = curPath();
  const t = cur();
  if (!p || !t || v.name !== 'col') return false;
  if (v.kind === 'artist') return (t.artist || UNK) === v.id;
  if (v.kind === 'album') return t.album === v.id;
  if (v.kind === 'likes') return S.likes.includes(p);
  if (v.kind === 'playlist') { const pl = S.playlists.find((x) => x.id === v.id); return !!pl && pl.paths.includes(p); }
  return false;
}
function closeTab(k) {
  if (tabs.length <= 1) return;
  const i = tabs.findIndex((x) => x.key === k);
  if (i < 0) return;
  tabs.splice(i, 1);
  if (k === activeKey) show({ ...tabs[Math.min(i, tabs.length - 1)].view });
  else drawTabs();
}
function drawTabs() {
  const box = $('#tabs');
  box.replaceChildren();
  for (const t of tabs) {
    const m = meta(t.view);
    const on = t.key === activeKey;
    box.append(h('div', { class: 'tab' + (on ? ' on' : ''), title: m.title, onclick: () => { if (!on) show({ ...t.view }); }, onauxclick: (e) => { if (e.button === 1) closeTab(t.key); } },
      icon(m.icon),
      h('div', { class: 'tt' }, h('small', null, m.label), h('b', { class: m.up ? 'up' : '' }, m.title)),
      playingIn(t.view) ? eqEl() : null,
      h('button', { class: 'tx', title: 'Закрыть вкладку', onclick: (e) => { e.stopPropagation(); closeTab(t.key); }, html: ico('x') }),
      on ? h('span', { class: 'bar' }) : null));
  }
  $('#back').disabled = hpos <= 0;
  $('#fwd').disabled = hpos >= hist.length - 1;
  const a = box.querySelector('.tab.on');
  if (a) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function syncTabs() {
  const k = keyOf(view);
  for (let i = tabs.length - 1; i >= 0; i--) { const t = tabs[i]; if (t.view.name === 'col' && t.key !== k && !col(t.view.kind, t.view.id)) tabs.splice(i, 1); }
  let t = tabs.find((x) => x.key === k);
  if (!t) {
    const ai = tabs.findIndex((x) => x.key === activeKey);
    t = { key: k, view: { ...view } };
    tabs.splice(ai + 1, 0, t);
    if (tabs.length > 12) { const di = tabs.findIndex((x) => x.key !== k); tabs.splice(di, 1); }
  } else t.view = { ...view };
  activeKey = k;
  if (!navigating && (!hist.length || keyOf(hist[hpos]) !== k)) { hist = hist.slice(0, hpos + 1); hist.push({ ...view }); hpos = hist.length - 1; }
  drawTabs();
}
function navGo(d) {
  const np = hpos + d;
  if (np < 0 || np >= hist.length) return;
  hpos = np;
  navigating = true;
  show({ ...hist[np] });
  navigating = false;
}
function railOf(v) {
  if (v.name !== 'col') return v.name;
  if (v.kind === 'artist') return 'artists';
  if (v.kind === 'album') return 'library';
  return 'playlists';
}
function render(keep) {
  const root = $('#view');
  const y = root.scrollTop;
  root.replaceChildren();
  bgSet = false;
  const pages = { home: pHome, search: pSearch, library: pLibrary, artists: pArtists, playlists: pPlaylists, col: pCol, settings: pSettings };
  (pages[view.name] || pHome)(root);
  if (!bgSet) setBg(curPath());
  root.scrollTop = keep ? y : 0;
  document.body.dataset.page = view.name === 'col' ? 'col-' + view.kind : view.name;
  document.querySelectorAll('.rb').forEach((b) => b.classList.toggle('on', b.dataset.v === railOf(view)));
  syncTabs();
}

function likeBtn(path) {
  return h('button', { class: 'ib sm like' + (S.likes.includes(path) ? ' on' : ''), title: 'В любимые', onclick: (e) => { e.stopPropagation(); toggleLike(path); }, html: ico('heart') });
}
function toggleLike(path) {
  const i = S.likes.indexOf(path);
  if (i >= 0) S.likes.splice(i, 1); else S.likes.unshift(path);
  later();
  const on = S.likes.includes(path);
  document.querySelectorAll('[data-path]').forEach((r) => { if (r.dataset.path === path) { const b = r.querySelector('.like'); if (b) b.classList.toggle('on', on); } });
  syncPlayer();
}
function markCur() {
  const p = curPath();
  document.querySelectorAll('.row,.prow').forEach((r) => {
    const on = r.dataset.path === p;
    r.classList.toggle('cur', on);
    const s = r.querySelector('.slot');
    if (s) s.replaceChildren(...(on ? [eqEl()] : []));
  });
}
function row(t, i, list, rm, from) {
  const on = curPath() === t.path;
  return h('div', { class: 'row' + (on ? ' cur' : ''), 'data-path': t.path, onclick: () => playList(list.map((x) => x.path), i, from) },
    h('span', { class: 'n' }, String(i + 1)),
    h('span', { class: 'ttl' }, t.title),
    h('span', { class: 'art' }, t.artist || UNK),
    h('span', { class: 'slot' }, on ? eqEl() : null),
    h('span', { class: 'du' }, fmt(t.duration)),
    likeBtn(t.path),
    rm ? ibtn('x', 'Убрать из плейлиста', () => rm(t.path), 'sm') : h('span'),
    h('span', { class: 'ln' }));
}
function table(list, rm, from) {
  const box = h('div', { class: 'table' });
  list.slice(0, 500).forEach((t, i) => box.append(row(t, i, list, rm, from)));
  if (list.length > 500) box.append(h('p', { class: 'muted' }, 'Показано 500 из ' + list.length + '. Уточни фильтр.'));
  return box;
}
function tile(path, title, sub, round, fn) {
  return h('div', { class: 'tile' + (round ? ' round' : ''), onclick: fn }, lazy(h('div', { class: 'tc' }), path), h('b', null, title), h('span', null, sub));
}
const trackTile = (t, list, i, from) => tile(t.path, t.title, t.artist || UNK, false, () => playList(list.map((x) => x.path), i, from));
function shelf(title, list, from) {
  if (!list.length) return null;
  return h('div', { class: 'shelf' }, h('h2', null, title), h('div', { class: 'shelf-row' }, list.map((t, i) => trackTile(t, list, i, from))));
}
function listHead(o) {
  return h('div', { class: 'lh' },
    h('div', { class: 'kick' }, h('div', null, o.kicker, o.by ? h('span', null, o.by) : null), h('div', null, o.live ? h('b', { class: 'live' }, 'СЕЙЧАС ИГРАЕТ') : null, o.side)),
    h('h1', { class: 'big', style: { backgroundImage: o.grad } }, o.title),
    h('div', { class: 'lrow' }, h('p', { class: 'ldesc' }, o.desc), h('div', { class: 'acts' }, o.actions)));
}
function empty() {
  return h('div', { class: 'empty' }, h('h2', null, 'Здесь пока тихо'), h('p', null, 'Добавь папку с музыкой, и здесь появится твоя витрина DAWINE.'), pill('Добавить папку', addFolder));
}
function shufflePlay(list, from) {
  if (!list.length) return;
  S.settings.shuffle = true;
  later();
  syncModes();
  playList(shuffled(list.map((t) => t.path)), 0, from);
}
const tagOf = (a) => '#' + norm(a || 'dawine').split(' ').join('');

function bubbles(m) {
  const cl = h('div', { class: 'cluster' });
  const u = 6.6;
  [[0.30, 0.22, 26], [0.10, 0.12, 16], [0.62, 0.07, 20], [0.93, 0.52, 42], [0.88, 0.90, 22], [0.63, 0.97, 34], [0.38, 0.97, 30], [0.04, 0.62, 22], [0.90, 0.14, 18], [0.60, 0.50, 16], [0.47, 0.86, 24], [0.20, 0.92, 14]].forEach(([x, y, s]) => {
    cl.append(h('div', { class: 'dot', style: { left: x * 100 + '%', top: y * 100 + '%', width: s / u + 'cqw', height: s / u + 'cqw' } }));
  });
  if (!dw.bt || dw.n !== S.tracks.length) {
    const seen = new Set();
    const arr = [];
    for (const t of shuffled(S.tracks)) {
      const k = (t.album || t.title) + '|' + (t.artist || '');
      if (seen.has(k)) continue;
      seen.add(k);
      arr.push(t.path);
      if (arr.length >= 9) break;
    }
    dw.bt = arr;
    dw.n = S.tracks.length;
  }
  const bts = dw.bt.map((p) => m.get(p)).filter(Boolean);
  const spots = [[0.34, 0.10, 70, 'grey'], [0.50, 0.30, 130, 'pink'], [0.16, 0.28, 52, 'orange'], [0.80, 0.28, 56, 'green'], [0.20, 0.52, 150, 'lime'], [0.72, 0.50, 108, 'grey'], [0.48, 0.64, 104, 'blue'], [0.78, 0.78, 126, 'pink'], [0.10, 0.80, 42, 'orange']];
  bts.slice(0, spots.length).forEach((t, i) => {
    const [x, y, s, ring] = spots[i];
    const b = h('div', { class: 'bub r-' + ring, title: t.title + ' — ' + (t.artist || UNK), style: { left: x * 100 + '%', top: y * 100 + '%', width: s / u + 'cqw', height: s / u + 'cqw' }, onclick: () => playList(bts.map((z) => z.path), i, 'Подборка') }, lazy(h('div', { class: 'in' }), t.path));
    if (S.likes.includes(t.path)) b.append(h('span', { class: 'emo e-heart' }, '❤️'));
    else if ((S.plays[t.path] || 0) >= 3) b.append(h('span', { class: 'emo e-clap' }, '👏'));
    else if (curPath() === t.path) b.append(h('span', { class: 'emo e-thumb' }, '👍'));
    cl.append(b);
  });
  const topP = Object.entries(S.plays).sort((a, b) => b[1] - a[1]).map(([p]) => m.get(p)).find(Boolean);
  const sa = topP || bts[0];
  const sb = bts[1] || S.tracks[S.tracks.length - 1];
  const say = (txt, tag, pos) => h('div', { class: 'say', style: pos }, txt + ' ', h('span', { class: 'hash' }, tag));
  if (sa) cl.append(say('«' + sa.title + '» — ' + (topP ? 'чаще всего на повторе.' : 'в подборке дня.'), tagOf(sa.artist), { left: '0', top: '40%' }));
  if (sb) cl.append(say('Случайный выбор: «' + sb.title + '». Дайте ему шанс!', tagOf(sb.artist), { right: '-2%', top: '17%' }));
  return cl;
}

function pHome(c) {
  if (!S.tracks.length) { setBg(null); c.append(empty()); return; }
  const m = tmap();
  const now = cur();
  const rec = S.history.map((p) => m.get(p)).filter(Boolean);
  const feat = now || rec[0] || S.tracks[0];
  const artist = feat.artist || UNK;
  const alb = feat.album ? S.tracks.filter((t) => t.album === feat.album) : [feat];
  setBg(feat.path);
  const playAlb = () => playList(alb.map((t) => t.path), Math.max(0, alb.indexOf(feat)), feat.album || feat.title);
  const stack = h('div', { class: 'stack' });
  const seen = new Set();
  for (const t of [feat, ...rec, ...S.tracks]) {
    if (stack.children.length >= 4) break;
    const k = t.album || t.path;
    if (seen.has(k)) continue;
    seen.add(k);
    stack.append(lazy(h('div', { class: 'av' }), t.path));
  }
  const left = h('div', null,
    h('div', { class: 'h-kick' }, h('b', null, now ? 'Сейчас в эфире' : 'Продолжить'), h('span', null, 'by ' + artist)),
    h('div', { class: 'h-row' }, stack, pill('Слушать', playAlb)),
    h('div', { class: 'h-count' }, S.tracks.length.toLocaleString('ru-RU') + ' ' + plural(S.tracks.length) + ' в библиотеке'),
    lazy(h('div', { class: 'h-cover', title: 'Включить альбом', onclick: playAlb }), feat.path),
    h('h1', { class: 'h-title' }, feat.album || feat.title),
    h('div', { class: 'h-by' }, 'by ' + artist),
    h('p', { class: 'h-desc' }, alb.length + ' ' + plural(alb.length) + ' · ' + hm(sum(alb)) + '. Нажми на обложку, чтобы включить.'));
  const badge = h('button', { class: 'badge', onclick: () => { dw.bt = null; render(true); }, html: '<span class="dot-logo"></span>Обновить подборку' });
  c.append(h('div', { class: 'hero' }, badge, left, bubbles(m)));

  const nextT = (P.queue[P.i + 1] && m.get(P.queue[P.i + 1])) || feat;
  const up = h('div', { class: 'card2' },
    lazy(h('div', { class: 'c2cover' }), nextT.path),
    h('div', { class: 'c2meta' }, h('b', null, nextT.title), h('span', null, nextT.artist || UNK)),
    h('button', { class: 'circ white', title: 'Играть', onclick: () => playList([nextT.path], 0, nextT.title), html: ico('play', true) }),
    h('button', { class: 'circ grey', title: 'Очередь', onclick: (e) => queuePop(e.currentTarget), html: ico('dots') }));
  const inp = h('input', { placeholder: 'Что хочется послушать? Трек, исполнитель или альбом' });
  const go2 = () => { query = inp.value; show({ name: 'search' }); };
  inp.onkeydown = (e) => { if (e.key === 'Enter') go2(); };
  const comp = h('div', { class: 'card2 composer' }, h('div', { class: 'cav' }, 'D'), inp, h('button', { class: 'send', title: 'Найти', onclick: go2, html: ico('send') }));
  c.append(h('div', { class: 'h-cards' }, up, comp));
  const top = Object.entries(S.plays).sort((a, b) => b[1] - a[1]).map(([p]) => m.get(p)).filter(Boolean).slice(0, 12);
  const liked = S.likes.map((p) => m.get(p)).filter(Boolean).slice(0, 12);
  [shelf('Недавно слушали', rec.slice(0, 12), 'Недавно слушали'), shelf('Любимые треки', liked, 'Любимые треки'), shelf('Часто слушаете', top, 'Часто слушаете')].filter(Boolean).forEach((s) => c.append(s));
}

function popRow(t, i, list, from) {
  const on = curPath() === t.path;
  return h('div', { class: 'prow' + (on ? ' cur' : ''), 'data-path': t.path, onclick: () => playList(list.map((x) => x.path), i, from) },
    h('span', { class: 'nm' }, h('span', null, t.title), h('span', { class: 'slot' }, on ? eqEl() : null)),
    h('span', { class: 'pc' }, (S.plays[t.path] || 0) + ' прослуш.'),
    h('span', { class: 'du' }, fmt(t.duration)),
    likeBtn(t.path),
    h('span', { class: 'ln' }));
}
function pArtist(c, k) {
  const tr = k.tracks;
  setBg(tr[0].path);
  const pick = tr[Math.floor(Date.now() / 86400000) % tr.length];
  const pop = tr.slice().sort((a, b) => (S.plays[b.path] || 0) - (S.plays[a.path] || 0)).slice(0, 8);
  const albs = [...new Set(tr.map((t) => t.album).filter(Boolean))].slice(0, 10);
  const left = h('div', { class: 'a-left' },
    h('div', { class: 'lab strong' }, tr.length + ' ' + plural(tr.length).toUpperCase() + ' В БИБЛИОТЕКЕ'),
    h('h1', { class: 'a-name' }, k.title.split(' ').map((w) => h('span', null, w))),
    h('div', { class: 'lab', style: { margin: '0 0 18px' } }, 'В БИБЛИОТЕКЕ ✓'),
    h('div', { class: 'h-row' }, pill('Слушать', () => playList(tr.map((t) => t.path), 0, k.title)), pill('Перемешать', () => shufflePlay(tr, k.title), true)));
  const right = h('div', { class: 'a-right' },
    h('div', { class: 'lab', style: { marginTop: '44px' } }, 'ТРЕК ДНЯ'),
    h('div', { class: 'newrel', onclick: () => playList(tr.map((t) => t.path), tr.indexOf(pick), k.title) }, lazy(h('div', { class: 'nr-cover' }), pick.path), h('div', null, h('b', null, pick.title), h('span', null, pick.artist || UNK))),
    h('div', { class: 'lab' }, 'ПОПУЛЯРНЫЕ ТРЕКИ'),
    h('div', null, pop.map((t, i) => popRow(t, i, pop, k.title))),
    albs.length ? [h('div', { class: 'lab' }, 'АЛЬБОМЫ'), h('div', { class: 'albs' }, albs.map((a) => tile(tr.find((t) => t.album === a).path, a, 'Альбом', false, () => openCol('album', a))))] : null);
  c.append(h('div', { class: 'artist' }, lazy(h('div', { class: 'a-photo' }), tr[0].path), left, right));
  c.append(h('div', { class: 'lab' }, 'ВСЕ ТРЕКИ'), table(tr, null, k.title));
}
function pCol(c) {
  const k = col(view.kind, view.id);
  if (!k) { show({ name: 'library' }); return; }
  if (k.kind === 'artist' && k.tracks.length) { pArtist(c, k); return; }
  setBg(k.tracks[0] && k.tracks[0].path);
  const rm = k.pl ? (path) => { k.pl.paths = k.pl.paths.filter((x) => x !== path); save(); render(true); } : null;
  const acts = [pill('Слушать', () => k.tracks.length && playList(k.tracks.map((t) => t.path), 0, k.title)), pill('Перемешать', () => shufflePlay(k.tracks, k.title), true)];
  if (k.pl) acts.push(pill('Удалить', () => { S.playlists = S.playlists.filter((x) => x.id !== k.pl.id); save(); show({ name: 'playlists' }); }, true));
  c.append(listHead({ kicker: k.label.toUpperCase(), by: ' by DAWINE', live: playingIn(view), side: k.tracks.length + ' ' + plural(k.tracks.length).toUpperCase(), title: k.title, grad: k.grad || GR.lib, desc: k.tracks.length + ' ' + plural(k.tracks.length) + ' · ' + hm(sum(k.tracks)), actions: acts }));
  c.append(k.tracks.length ? table(k.tracks, rm, k.title) : h('p', { class: 'muted' }, 'Здесь пока пусто.'));
}

function pSearch(c) {
  const inp = h('input', { placeholder: 'Что хочется послушать?', value: query });
  const out = h('div');
  const draw = () => {
    out.replaceChildren();
    const f = norm(query);
    if (!f) { out.append(h('p', { class: 'muted' }, 'Начни вводить название, исполнителя или альбом.')); return; }
    const tr = S.tracks.filter((t) => norm(t.title + ' ' + t.artist + ' ' + t.album).includes(f));
    const ar = artistList().filter((a) => norm(a.name).includes(f)).slice(0, 12);
    const al = albumList().filter((a) => norm(a.name + ' ' + a.artist).includes(f)).slice(0, 12);
    if (ar.length) out.append(h('div', { class: 'lab' }, 'ИСПОЛНИТЕЛИ'), h('div', { class: 'grid' }, ar.map((a) => tile(a.tracks[0].path, a.name, a.tracks.length + ' ' + plural(a.tracks.length), true, () => openCol('artist', a.name)))));
    if (al.length) out.append(h('div', { class: 'lab' }, 'АЛЬБОМЫ'), h('div', { class: 'grid' }, al.map((a) => tile(a.tracks[0].path, a.name, a.artist, false, () => openCol('album', a.name)))));
    if (tr.length) out.append(h('div', { class: 'lab' }, 'ТРЕКИ'), table(tr.slice(0, 40), null, 'Поиск'));
    if (!ar.length && !al.length && !tr.length) out.append(h('p', { class: 'muted' }, 'Ничего не найдено.'));
  };
  inp.oninput = () => { query = inp.value; draw(); };
  c.append(h('h1', { class: 'big small', style: { backgroundImage: GR.lib } }, 'Поиск'), h('div', { class: 'searchbar' }, icon('search'), inp), out);
  draw();
  setTimeout(() => inp.focus(), 0);
}

function pLibrary(c) {
  const acts = [pill('Добавить папку', addFolder), pill('Импорт плейлиста', importList, true), pill('Обновить', rescan, true)];
  c.append(listHead({ kicker: 'МЕДИАТЕКА', by: ' by DAWINE', side: S.tracks.length + ' ' + plural(S.tracks.length).toUpperCase(), title: 'Медиатека', grad: GR.lib, desc: S.folders.length ? S.folders.length + ' папок · ' + hm(sum(S.tracks)) : 'Добавь папку с музыкой, чтобы начать.', actions: acts }));
  c.append(h('div', { class: 'chips' }, [['tracks', 'Треки'], ['albums', 'Альбомы']].map(([k, n]) => h('button', { class: 'chip' + (libTab === k ? ' on' : ''), onclick: () => { libTab = k; render(); } }, n))));
  const f = h('input', { class: 'filter', placeholder: 'Фильтр', value: libFilter });
  const out = h('div');
  const draw = () => {
    out.replaceChildren();
    const q = norm(libFilter);
    if (libTab === 'tracks') {
      const tr = S.tracks.filter((t) => !q || norm(t.title + ' ' + t.artist + ' ' + t.album).includes(q));
      out.append(tr.length ? table(tr, null, 'Медиатека') : h('p', { class: 'muted' }, S.tracks.length ? 'Ничего не найдено.' : 'Здесь пока пусто.'));
    } else {
      const al = albumList().filter((a) => !q || norm(a.name + ' ' + a.artist).includes(q));
      out.append(al.length ? h('div', { class: 'grid', style: { marginTop: '20px' } }, al.map((a) => tile(a.tracks[0].path, a.name, a.artist, false, () => openCol('album', a.name)))) : h('p', { class: 'muted' }, 'Альбомов нет.'));
    }
  };
  f.oninput = () => { libFilter = f.value; draw(); };
  c.append(f, out);
  draw();
}
function pArtists(c) {
  const list = artistList();
  c.append(h('h1', { class: 'big small', style: { backgroundImage: GR.album } }, 'Исполнители'), list.length ? h('div', { class: 'grid', style: { marginTop: '24px' } }, list.map((a) => tile(a.tracks[0].path, a.name, a.tracks.length + ' ' + plural(a.tracks.length), true, () => openCol('artist', a.name)))) : empty());
}
function pPlaylists(c) {
  const name = h('input', { class: 'filter', placeholder: 'Название нового плейлиста' });
  const mk = () => { const n = name.value.trim(); if (!n) return; S.playlists.push({ id: uid(), name: n, paths: [] }); save(); render(true); };
  name.onkeydown = (e) => { if (e.key === 'Enter') mk(); };
  const m = tmap();
  const tiles = [tile(S.likes[0], 'Любимые треки', S.likes.length + ' ' + plural(S.likes.length), false, () => openCol('likes', 'likes'))];
  S.playlists.forEach((p) => tiles.push(tile(p.paths.find((x) => m.has(x)), p.name, p.paths.length + ' ' + plural(p.paths.length), false, () => openCol('playlist', p.id))));
  c.append(h('h1', { class: 'big small', style: { backgroundImage: GR.playlist } }, 'Плейлисты'), h('div', { class: 'acts', style: { marginTop: '14px' } }, name, pill('Создать', mk), pill('Импорт из файла', importList, true)), h('div', { class: 'grid', style: { marginTop: '24px' } }, tiles));
}

const sw = (get, set) => { const b = h('button', { class: 'switch' + (get() ? ' on' : '') }); b.onclick = () => { set(!get()); b.classList.toggle('on', get()); }; return b; };
const srow = (label, ctl) => h('div', { class: 'set' }, h('span', null, label), ctl);
function pSettings(c) {
  setBg(null);
  c.append(h('h1', { class: 'big small', style: { backgroundImage: GR.lib } }, 'Настройки'));
  const folders = h('div', { class: 'sec' }, h('h2', null, 'Папки библиотеки'), S.folders.length ? S.folders.map((fo) => h('div', { class: 'set' }, h('span', { class: 'p' }, fo), pill('Убрать', () => { S.folders = S.folders.filter((x) => x !== fo); setTracks(S.tracks.filter((t) => !t.path.startsWith(fo))); save(); render(true); }, true))) : h('p', { class: 'muted' }, 'Папок пока нет.'), h('div', { class: 'acts', style: { marginTop: '14px' } }, pill('Добавить папку', addFolder), pill('Обновить библиотеку', rescan, true)));
  const eqs = h('div', { class: 'sec' }, h('h2', null, 'Эквалайзер'));
  ['Басы', 'Середина', 'Верха'].forEach((n, i) => {
    const r = h('input', { type: 'range', class: 'range', min: -12, max: 12, step: 1, value: S.settings.eq[i] });
    const v = h('b', null, S.settings.eq[i] + ' дБ');
    const fillIt = () => r.style.setProperty('--p', ((r.value - -12) / 24) * 100 + '%');
    fillIt();
    r.oninput = () => { S.settings.eq[i] = parseFloat(r.value); v.textContent = r.value + ' дБ'; fillIt(); applyEq(); later(); };
    eqs.append(h('div', { class: 'eqr' }, h('span', null, n), r, v));
  });
  eqs.append(h('div', { class: 'acts' }, Object.entries(PRESETS).map(([n, v]) => pill(n, () => { S.settings.eq = v.slice(); applyEq(); later(); render(true); }, true))));
  const auto = sw(() => !!auto._on, (v) => { auto._on = v; (v ? T.autostart.enable() : T.autostart.disable()).catch((e) => toast('Автозапуск: ' + e)); });
  auto._on = false;
  if (T.autostart) T.autostart.isEnabled().then((v) => { auto._on = v; auto.classList.toggle('on', v); }).catch(() => {});
  const sys = h('div', { class: 'sec' }, h('h2', null, 'Windows'), srow('Запускать вместе с Windows', auto), srow('Крестик сворачивает в трей', sw(() => !!S.settings.tray, (v) => { S.settings.tray = v; inv('set_close_to_tray', { on: v }); later(); })));
  const data = h('div', { class: 'sec' }, h('h2', null, 'Данные'), pill('Очистить историю и счётчики', () => { S.history = []; S.plays = {}; save(); toast('История очищена'); }, true));
  const keys = h('div', { class: 'sec' }, h('h2', null, 'Горячие клавиши'), h('p', { class: 'muted' }, 'Пробел пауза, N следующий, P предыдущий, стрелки влево и вправо перемотка на 5 секунд, стрелки вверх и вниз громкость, M без звука, L в любимые, Q очередь, Ctrl+K поиск, Alt+стрелки назад и вперёд, Ctrl+W закрыть вкладку.'));
  c.append(folders, eqs, sys, data, keys);
}

function pickPlaylist(path) {
  const inp = h('input', { placeholder: 'Новый плейлист' });
  const m = h('div', { class: 'modal' });
  const box = h('div', { class: 'box' }, h('h3', null, 'Добавить в плейлист'),
    S.playlists.map((p) => h('button', { class: 'it', onclick: () => { if (!p.paths.includes(path)) p.paths.push(path); save(); m.remove(); toast('Добавлено в «' + p.name + '»'); } }, h('span', null, p.name), h('small', null, String(p.paths.length)))),
    inp, pill('Создать и добавить', () => { const n = inp.value.trim(); if (!n) return; S.playlists.push({ id: uid(), name: n, paths: [path] }); save(); m.remove(); toast('Плейлист создан'); }), pill('Отмена', () => m.remove(), true));
  m.append(box);
  m.onclick = (e) => { if (e.target === m) m.remove(); };
  document.body.append(m);
}

async function scanAll(folders) {
  const all = new Map(S.tracks.map((t) => [t.path, t]));
  for (const f of folders) {
    toast('Сканирую: ' + base(f));
    const list = await inv('scan_folder', { path: f });
    list.forEach((t) => all.set(t.path, t));
  }
  setTracks([...all.values()].sort((a, b) => (a.artist + a.album + a.title).localeCompare(b.artist + b.album + b.title)));
  await save();
  toast('Треков в библиотеке: ' + S.tracks.length);
  render(true);
}
async function addFolder() {
  const d = await T.dialog.open({ directory: true, multiple: false });
  if (!d) return;
  if (!S.folders.includes(d)) S.folders.push(d);
  await scanAll([d]);
}
async function rescan() { setTracks([]); await scanAll(S.folders); }

function parseCsv(s) {
  const first = s.split(NL)[0];
  const d = first.includes(';') && !first.includes(',') ? ';' : ',';
  const rows = [];
  let r = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === d) { r.push(cell); cell = ''; }
    else if (ch === NL || ch === CR) {
      if (ch === CR && s[i + 1] === NL) i++;
      r.push(cell);
      cell = '';
      if (r.some((x) => x.trim())) rows.push(r);
      r = [];
    } else cell += ch;
  }
  r.push(cell);
  if (r.some((x) => x.trim())) rows.push(r);
  return rows;
}
function parseEntries(file, raw) {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const ext = file.split('.').pop().toLowerCase();
  const lines = text.split(NL).map((l) => l.split(CR).join('').trim()).filter(Boolean);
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
      const hd = rows[0].map((x) => x.toLowerCase());
      let ti = hd.findIndex((x) => x.includes('track name') || x.includes('title') || x.includes('name') || x.includes('название') || x.includes('трек'));
      let ai = hd.findIndex((x) => x.includes('artist') || x.includes('исполнитель'));
      let body = rows.slice(1);
      if (ti < 0) { ti = 1; ai = 0; body = rows; }
      for (const r of body) out.push({ text: (ai >= 0 ? r[ai] || '' : '') + ' - ' + (r[ti] || '') });
    }
  } else for (const l of lines) out.push({ text: l });
  return out;
}
function matchTrack(e, ix) {
  if (e.path) { const t = ix.byPath.get(e.path.toLowerCase()) || ix.byFile.get(base(e.path).toLowerCase()); if (t) return t; }
  if (e.text) {
    const parts = e.text.split(' - ');
    const a = parts.length > 1 ? parts[0] : '';
    const t = parts.length > 1 ? parts.slice(1).join(' - ') : e.text;
    const hit = ix.byKey.get(norm(e.text)) || ix.byKey.get(norm(a + ' ' + t)) || ix.byKey.get(norm(t + ' ' + a));
    if (hit) return hit;
    const cands = ix.byTitle.get(norm(t)) || [];
    if (cands.length === 1) return cands[0];
    const na = norm(a);
    if (na) return cands.find((x) => norm(x.artist).includes(na) || na.includes(norm(x.artist)));
  }
  return null;
}
async function importList() {
  const f = await T.dialog.open({ multiple: false, filters: [{ name: 'Playlist', extensions: ['m3u', 'm3u8', 'csv', 'txt', 'json'] }] });
  if (!f) return;
  let entries;
  try { entries = parseEntries(f, await inv('read_text', { path: f })); } catch (err) { toast('Не удалось прочитать файл: ' + err); return; }
  const ix = { byPath: new Map(), byFile: new Map(), byKey: new Map(), byTitle: new Map() };
  for (const t of S.tracks) {
    ix.byPath.set(t.path.toLowerCase(), t);
    ix.byFile.set(base(t.path).toLowerCase(), t);
    ix.byKey.set(norm(t.artist + ' ' + t.title), t);
    const k = norm(t.title);
    if (!ix.byTitle.has(k)) ix.byTitle.set(k, []);
    ix.byTitle.get(k).push(t);
  }
  const found = [];
  for (const e of entries) { const t = matchTrack(e, ix); if (t && !found.includes(t.path)) found.push(t.path); }
  const nm = base(f);
  const dot = nm.lastIndexOf('.');
  const name = dot > 0 ? nm.slice(0, dot) : nm;
  const id = uid();
  S.playlists.push({ id, name, paths: found });
  await save();
  toast('Импорт «' + name + '»: найдено ' + found.length + ' из ' + entries.length);
  openCol('playlist', id);
}

let pop = null;
function closePop() { if (pop) { pop.remove(); pop = null; } }
function openPop(anchor, title, items) {
  const same = pop && pop._a === anchor;
  closePop();
  if (same) return;
  const p = h('div', { class: 'pop' }, title ? h('h4', null, title) : null, items);
  p._a = anchor;
  p.style.visibility = 'hidden';
  document.body.append(p);
  pop = p;
  const r = anchor.getBoundingClientRect();
  const w = p.offsetWidth;
  const hh = p.offsetHeight;
  p.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  p.style.top = Math.max(8, r.top - hh - 12) + 'px';
  p.style.visibility = 'visible';
}
document.addEventListener('mousedown', (e) => { if (pop && !pop.contains(e.target) && !pop._a.contains(e.target)) closePop(); });
function queuePop(anchor) {
  const m = tmap();
  const start = Math.max(0, P.i - 1);
  const items = P.queue.length ? P.queue.slice(start, P.i + 50).map((path, k) => {
    const i = start + k;
    const t = m.get(path);
    return h('button', { class: 'it' + (i === P.i ? ' on' : ''), onclick: () => { playAt(i); closePop(); } }, h('span', null, t ? t.title : base(path)), h('small', null, t ? t.artist || '' : ''));
  }) : [h('p', { class: 'muted', style: { padding: '8px 12px' } }, 'Очередь пуста')];
  openPop(anchor, 'Очередь · далее ' + Math.max(0, P.queue.length - P.i - 1), items);
}

let sleepAt = 0;
let sleepEnd = false;
let ab = { a: null, b: null };
function sleepPop(anchor) {
  const set = (min, label) => () => { sleepAt = min ? Date.now() + min * 60000 : 0; sleepEnd = false; closePop(); drawSleep(); toast(min ? 'Музыка остановится через ' + label : 'Таймер сна выключен'); };
  const items = [['Выключить', 0], ['15 минут', 15], ['30 минут', 30], ['45 минут', 45], ['1 час', 60], ['2 часа', 120]].map(([n, m]) => h('button', { class: 'it', onclick: set(m, n) }, n));
  items.push(h('button', { class: 'it', onclick: () => { sleepEnd = true; sleepAt = 0; closePop(); drawSleep(); toast('Остановлю после этого трека'); } }, 'После этого трека'));
  openPop(anchor, 'Таймер сна', items);
}
function drawSleep() {
  ui.sleep.classList.toggle('act', !!sleepAt || sleepEnd);
  const old = ui.sleep.querySelector('.badge-n');
  if (old) old.remove();
  if (sleepAt) ui.sleep.append(h('span', { class: 'badge-n' }, String(Math.max(1, Math.ceil((sleepAt - Date.now()) / 60000)))));
  else if (sleepEnd) ui.sleep.append(h('span', { class: 'badge-n' }, '1'));
}
function eqPop(anchor) {
  openPop(anchor, 'Эквалайзер', Object.entries(PRESETS).map(([n, v]) => h('button', { class: 'it' + (JSON.stringify(S.settings.eq) === JSON.stringify(v) ? ' on' : ''), onclick: () => { S.settings.eq = v.slice(); applyEq(); later(); closePop(); toast('Эквалайзер: ' + n); } }, n)));
}
const applyEq = () => { const e = S.settings.eq; inv('set_eq', { low: e[0], mid: e[1], high: e[2] }); };

const fill = (inp) => { const mx = parseFloat(inp.max) || 1; inp.style.setProperty('--p', (parseFloat(inp.value) / mx) * 100 + '%'); };
function setVol(v) {
  v = Math.max(0, Math.min(1, v));
  S.settings.volume = v;
  ui.vol.value = v;
  fill(ui.vol);
  inv('set_volume', { value: v });
  ui.mute.innerHTML = ico(v > 0 ? 'vol' : 'mute');
  later();
}
let preMute = 0.8;
function toggleMute() { if (S.settings.volume > 0) { preMute = S.settings.volume; setVol(0); } else setVol(preMute || 0.8); }

function buildFoot() {
  const btn = (n, title, fn, cls, f) => { const b = ibtn(n, title, fn, cls, f); return b; };
  ui.cover = h('div', { class: 'pcover' });
  ui.title = h('b', null, 'Ничего не играет');
  ui.artist = h('span', null, 'Выбери трек в медиатеке');
  ui.like = h('button', { class: 'ib like', title: 'В любимые (L)', onclick: () => { if (curPath()) toggleLike(curPath()); }, html: ico('heart') });
  ui.shuf = btn('shuffle', 'Перемешать', () => { S.settings.shuffle = !S.settings.shuffle; later(); syncModes(); });
  ui.rep = btn('repeat', 'Повтор: выкл, все, один', () => { const o = ['off', 'all', 'one']; S.settings.repeat = o[(o.indexOf(S.settings.repeat) + 1) % 3]; later(); syncModes(); });
  ui.play = h('button', { class: 'play', title: 'Пауза / играть (Пробел)', onclick: toggle });
  ui.seek = h('input', { type: 'range', class: 'range', min: 0, max: 1, step: 0.1, value: 0, 'aria-label': 'Перемотка' });
  ui.seek.oninput = () => { P.drag = true; ui.tcur.textContent = fmt(ui.seek.value); fill(ui.seek); };
  ui.seek.onchange = async () => { await inv('seek', { position: parseFloat(ui.seek.value) }); P.drag = false; };
  ui.tcur = h('span', null, '0:00');
  ui.tdur = h('span', { class: 'tdur', title: 'Показать остаток', onclick: () => { remain = !remain; } }, '0:00');
  ui.vol = h('input', { type: 'range', class: 'range', min: 0, max: 1, step: 0.01, value: S.settings.volume, 'aria-label': 'Громкость' });
  ui.vol.oninput = () => setVol(parseFloat(ui.vol.value));
  ui.mute = h('button', { class: 'ib', title: 'Без звука (M)', onclick: toggleMute, html: ico('vol') });
  ui.sleep = btn('timer', 'Таймер сна', (e) => sleepPop(e.currentTarget));
  ui.ab = btn('ab', 'Повтор отрезка A-B', () => {
    if (P.i < 0) return;
    if (ab.a === null) { ab.a = P.pos; toast('Точка A: ' + fmt(ab.a)); }
    else if (ab.b === null) { if (P.pos <= ab.a + 1) { toast('Точка B должна быть позже A'); return; } ab.b = P.pos; toast('Повтор ' + fmt(ab.a) + ' - ' + fmt(ab.b)); }
    else { ab = { a: null, b: null }; toast('Повтор A-B выключен'); }
    ui.ab.classList.toggle('act', ab.a !== null);
  });
  ui.strip = h('div', { class: 'strip', hidden: true, onclick: (e) => queuePop(e.currentTarget) });
  ui.sfrom = h('span', { class: 'sf' }, '');
  ui.sav = h('div', { class: 'stack' });
  ui.sq = h('span', { class: 'sq' }, '');
  ui.strip.append(icon('deck'), ui.sfrom, ui.sav, ui.sq);
  const left = h('div', { class: 'pl' }, ui.cover, h('div', { class: 'pmeta' }, ui.title, ui.artist), ui.like);
  const mid = h('div', { class: 'pm' },
    h('div', { class: 'pc' }, ui.shuf, btn('prev', 'Предыдущий (P)', prev, '', true), ui.play, btn('next', 'Следующий (N)', () => next(false), '', true), ui.rep),
    h('div', { class: 'seekrow' }, ui.tcur, ui.seek, ui.tdur));
  const right = h('div', { class: 'pr' },
    ui.ab,
    btn('back10', 'Назад на 10 секунд', () => inv('seek', { position: Math.max(P.pos - 10, 0) })),
    btn('fwd10', 'Вперёд на 10 секунд', () => inv('seek', { position: P.dur > 0 ? Math.min(P.pos + 10, P.dur) : P.pos + 10 })),
    btn('queue', 'Очередь (Q)', (e) => queuePop(e.currentTarget)),
    ui.sleep,
    btn('eq', 'Быстрый эквалайзер', (e) => eqPop(e.currentTarget)),
    btn('pladd', 'Добавить в плейлист', () => { if (curPath()) pickPlaylist(curPath()); }),
    ui.mute, ui.vol);
  $('#foot').append(h('div', { class: 'player' }, left, mid, right), ui.strip);
  fill(ui.vol);
  syncModes();
  syncPlayer();
}
function syncModes() {
  ui.shuf.classList.toggle('act', S.settings.shuffle);
  ui.rep.classList.toggle('act', S.settings.repeat !== 'off');
  ui.rep.innerHTML = ico('repeat') + (S.settings.repeat === 'one' ? '<b class="badge-n">1</b>' : '');
}
function syncPlayer() {
  const t = cur();
  ui.title.textContent = t ? t.title : 'Ничего не играет';
  ui.artist.textContent = t ? t.artist || UNK : 'Выбери трек в медиатеке';
  if (t) paint(ui.cover, t.path); else ui.cover.style.backgroundImage = '';
  ui.like.classList.toggle('on', !!t && S.likes.includes(t.path));
  ui.play.innerHTML = ico(P.playing ? 'pause' : 'play', true);
  document.body.classList.toggle('paused', !P.playing);
  ui.strip.hidden = !t;
  if (t) {
    ui.sfrom.textContent = P.from ? 'Играет из «' + P.from + '»' : 'Играет сейчас';
    ui.sq.textContent = Math.max(0, P.queue.length - P.i - 1) + ' в очереди';
    const m = tmap();
    ui.sav.replaceChildren(...P.queue.slice(P.i, P.i + 3).map((p) => lazy(h('div', { class: 'av' }), m.has(p) ? p : null)));
  }
  drawTabs();
}

async function playList(paths, i, from) { P.queue = paths; P.from = from || ''; await playAt(i); }
async function playAt(i) {
  if (i < 0 || i >= P.queue.length) return;
  P.i = i;
  P.ended = false;
  ab = { a: null, b: null };
  ui.ab.classList.remove('act');
  const path = P.queue[i];
  await inv('play', { path });
  S.history = [path, ...S.history.filter((p) => p !== path)].slice(0, 100);
  S.plays[path] = (S.plays[path] || 0) + 1;
  later();
  P.playing = true;
  P.pos = 0;
  P.dur = (cur() && cur().duration) || 0;
  syncPlayer();
  if (view.name === 'home') render(true); else markCur();
}
function next(auto) {
  if (!P.queue.length) return;
  if (sleepEnd && auto) { sleepEnd = false; drawSleep(); P.playing = false; syncPlayer(); toast('Таймер сна: музыка остановлена'); return; }
  if (S.settings.shuffle && P.queue.length > 1) {
    let j = P.i;
    while (j === P.i) j = Math.floor(Math.random() * P.queue.length);
    return playAt(j);
  }
  const i = P.i + 1;
  if (i >= P.queue.length) {
    if (auto && S.settings.repeat === 'off') { P.playing = false; syncPlayer(); return; }
    return playAt(0);
  }
  return playAt(i);
}
function prev() {
  if (!P.queue.length) return;
  if (P.pos > 3) return inv('seek', { position: 0 });
  return playAt((P.i - 1 + P.queue.length) % P.queue.length);
}
async function toggle() {
  if (P.i < 0) return;
  if (P.playing) { await inv('pause'); P.playing = false; } else { await inv('resume'); P.playing = true; }
  syncPlayer();
}

setInterval(async () => {
  if (P.i < 0) return;
  let s;
  try { s = await inv('get_status'); } catch (e) { return; }
  if (s.error) { ui.title.textContent = 'Ошибка: ' + s.error; return; }
  P.pos = s.position;
  P.dur = s.duration > 0 ? s.duration : (cur() && cur().duration) || 0;
  ui.seek.max = P.dur || 1;
  if (!P.drag) { ui.seek.value = P.pos; ui.tcur.textContent = fmt(P.pos); fill(ui.seek); }
  ui.tdur.textContent = remain && P.dur > 0 ? '-' + fmt(Math.max(0, P.dur - P.pos)) : fmt(P.dur);
  const ln = document.querySelector('.row.cur .ln, .prow.cur .ln');
  if (ln && P.dur > 0) ln.style.width = (P.pos / P.dur) * 100 + '%';
  if (ab.a !== null && ab.b !== null && P.playing && P.pos >= ab.b) inv('seek', { position: ab.a });
  if (s.finished && !P.ended) { P.ended = true; if (S.settings.repeat === 'one') playAt(P.i); else next(true); }
}, 250);
setInterval(() => {
  if (sleepAt && Date.now() >= sleepAt) { sleepAt = 0; inv('pause'); P.playing = false; syncPlayer(); toast('Таймер сна: музыка остановлена'); }
  drawSleep();
}, 1000);

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closePop(); return; }
  const k = e.key.toLowerCase();
  if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); navGo(-1); return; }
  if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); navGo(1); return; }
  if (e.ctrlKey && k === 'w') { e.preventDefault(); closeTab(activeKey); return; }
  if (e.ctrlKey && (k === 'k' || k === 't')) { e.preventDefault(); query = ''; show({ name: 'search' }); return; }
  if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey) return;
  if (e.target.blur) e.target.blur();
  if (e.code === 'Space') { e.preventDefault(); toggle(); }
  else if (e.key === 'ArrowRight') inv('seek', { position: P.dur > 0 ? Math.min(P.pos + 5, P.dur) : P.pos + 5 });
  else if (e.key === 'ArrowLeft') inv('seek', { position: Math.max(P.pos - 5, 0) });
  else if (e.key === 'ArrowUp') { e.preventDefault(); setVol(S.settings.volume + 0.05); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); setVol(S.settings.volume - 0.05); }
  else if (k === 'n') next(false);
  else if (k === 'p') prev();
  else if (k === 'm') toggleMute();
  else if (k === 'l' && curPath()) toggleLike(curPath());
  else if (k === 'q') queuePop($('.pr .ib:nth-child(4)'));
  else if (e.key === '/') { e.preventDefault(); show({ name: 'search' }); }
});

function buildTop() {
  const logo = h('div', { class: 'logo', title: 'DAWINE', onclick: () => show({ name: 'home' }), html: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="24" fill="#1ed760"/><path d="M17 13.5v21M17 13.5h5.5a10.5 10.5 0 0 1 0 21H17" fill="none" stroke="#06140b" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M23 20.5v7" stroke="#06140b" stroke-width="3.4" stroke-linecap="round"/></svg>' });
  const back = ibtn('back', 'Назад (Alt+←)', () => navGo(-1));
  back.id = 'back';
  const fwd = ibtn('fwd', 'Вперёд (Alt+→)', () => navGo(1));
  fwd.id = 'fwd';
  $('#top').append(logo, h('div', { class: 'navb' }, back, fwd), h('div', { class: 'tabs', id: 'tabs' }));
  const rail = $('#rail');
  rail.append(h('button', { class: 'rb', title: 'Профиль и настройки', 'aria-label': 'Настройки', onclick: () => show({ name: 'settings' }) }, h('span', { class: 'ava' }, 'D')));
  [['search', 'search', 'Поиск (Ctrl+K)'], ['home', 'disc', 'Главная'], ['library', 'deck', 'Медиатека'], ['artists', 'mic', 'Исполнители'], ['playlists', 'note', 'Плейлисты']].forEach(([v, ic, t]) => {
    rail.append(h('button', { class: 'rb', 'data-v': v, title: t, 'aria-label': t, onclick: () => { if (v === 'search') query = ''; show({ name: v }); }, html: ico(ic) }));
  });
}

(async () => {
  try {
    const L = JSON.parse(await inv('load_state'));
    Object.assign(S, L);
    S.settings = { volume: 0.8, shuffle: false, repeat: 'off', eq: [0, 0, 0], tray: false, ...(L.settings || {}) };
  } catch (e) {}
  ['tracks', 'folders', 'playlists', 'likes', 'history'].forEach((k) => { if (!Array.isArray(S[k])) S[k] = []; });
  ['plays', 'coverUrl'].forEach((k) => { if (!S[k] || typeof S[k] !== 'object') S[k] = {}; });
  if (!Array.isArray(S.settings.eq)) S.settings.eq = [0, 0, 0];
  tcache = null;
  document.title = 'DAWINE';
  try { T.window.getCurrentWindow().setTitle('DAWINE').catch(() => {}); } catch (e) {}
  buildTop();
  buildFoot();
  ui.mute.innerHTML = ico(S.settings.volume > 0 ? 'vol' : 'mute');
  inv('set_volume', { value: S.settings.volume });
  applyEq();
  inv('set_close_to_tray', { on: !!S.settings.tray });
  if (T.globalShortcut) {
    Object.entries({ MediaPlayPause: () => toggle(), MediaNextTrack: () => next(false), MediaPrevTrack: () => prev() }).forEach(([k, fn]) => {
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
  render();
})();
