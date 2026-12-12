(() => {
  const css = document.createElement('style');
  css.textContent =
    '.echo-hero{padding:30px;border-radius:26px;margin-bottom:20px;background:linear-gradient(135deg,var(--accent),#0e6b8a);box-shadow:0 20px 60px #0007}' +
    '.echo-hero small{opacity:.85;font-size:14px;letter-spacing:.5px;text-transform:uppercase}' +
    '.echo-hero h1{margin:6px 0 4px;font-size:54px}' +
    '.echo-hero p{margin:0;opacity:.9}' +
    '.echo-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px}' +
    '.echo-card{background:#15151fcc;border:1px solid #ffffff12;border-radius:20px;padding:20px}' +
    '.echo-card h3{margin:0 0 12px}' +
    '.echo-row{display:grid;grid-template-columns:26px 1fr auto;gap:10px;align-items:center;padding:7px 4px;border-radius:10px}' +
    '.echo-row.click{cursor:pointer}' +
    '.echo-row.click:hover{background:#ffffff0d}' +
    '.echo-row .n{color:var(--accent);font-weight:700}' +
    '.echo-row .s{display:block;color:var(--muted);font-size:13px}' +
    '.echo-row .v{color:var(--muted);font-size:13px}' +
    '.bars{display:flex;align-items:flex-end;gap:4px;height:120px;margin-bottom:6px}' +
    '.bars i{flex:1;background:var(--accent);border-radius:4px 4px 0 0;min-height:2px;opacity:.85}' +
    '.bigstat{font-size:40px;font-weight:700;margin:4px 0}';
  document.head.append(css);

  const fmtDur = (s) => {
    s = Math.floor(s);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h ? h + ' ч ' + m + ' мин' : m + ' мин';
  };
  const dayKey = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

  let last = Date.now();
  let ticks = 0;
  setInterval(() => {
    const now = Date.now();
    const dt = Math.min((now - last) / 1000, 2);
    last = now;
    if (!playing || index < 0) return;
    const p = queue[index];
    if (!p) return;
    S.listen = S.listen || {};
    S.listen[p] = (S.listen[p] || 0) + dt;
    const d = new Date();
    S.hours = S.hours || new Array(24).fill(0);
    S.hours[d.getHours()] += dt;
    S.days = S.days || {};
    const k = dayKey(d);
    S.days[k] = (S.days[k] || 0) + dt;
    ticks++;
    if (ticks % 30 === 0) save();
  }, 1000);

  const stats = () => {
    const m = tmap();
    const listen = S.listen || {};
    const tracks = [];
    const artists = new Map();
    const albums = new Map();
    let total = 0;
    for (const [p, sec] of Object.entries(listen)) {
      total += sec;
      const t = m.get(p);
      if (!t) continue;
      tracks.push({ t, sec });
      const a = t.artist || 'Неизвестный исполнитель';
      artists.set(a, (artists.get(a) || 0) + sec);
      if (t.album) albums.set(t.album, (albums.get(t.album) || 0) + sec);
    }
    const top = (mp) => [...mp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    tracks.sort((a, b) => b.sec - a.sec);
    const hours = S.hours || new Array(24).fill(0);
    let peak = 0;
    hours.forEach((v, i) => { if (v > hours[peak]) peak = i; });
    const days = S.days || {};
    const activeDays = Object.values(days).filter((v) => v > 60).length;
    let streak = 0;
    const d = new Date();
    if (!(days[dayKey(d)] > 0)) d.setDate(d.getDate() - 1);
    while (days[dayKey(d)] > 0) { streak++; d.setDate(d.getDate() - 1); }
    return { total, tracks: tracks.slice(0, 5), artists: top(artists), albums: top(albums), hours, peak, activeDays, streak, count: tracks.length };
  };

  const listCard = (title, rows) => {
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
  };

  const renderEcho = (c) => {
    const st = stats();
    const summary = () => {
      const a = st.artists[0];
      const t = st.tracks[0];
      return 'Моё Эхо в Lane Fork: ' + fmtDur(st.total) + ' музыки, треков: ' + st.count + ', активных дней: ' + st.activeDays +
        (a ? ', главный исполнитель: ' + a[0] : '') + (t ? ', главный трек: ' + t.t.title : '') + '.';
    };
    c.append(header('Эхо', btn('Копировать итоги', () => {
      navigator.clipboard.writeText(summary()).then(() => notice('Итоги скопированы')).catch(() => notice('Не удалось скопировать'));
    })));
    if (st.total < 60) {
      c.append(el('p', 'muted', 'Пока мало данных. Слушай музыку, и здесь появятся твои итоги: топ треков, исполнителей, время прослушивания.'));
      return;
    }
    const hero = el('div', 'echo-hero');
    hero.append(el('small', null, 'Ты слушал'), el('h1', null, fmtDur(st.total)), el('p', null, 'Треков: ' + st.count + ' · Активных дней: ' + st.activeDays));
    c.append(hero);

    const grid = el('div', 'echo-grid');
    grid.append(
      listCard('Топ треков', st.tracks.map((x) => ({
        name: x.t.title,
        sub: x.t.artist,
        val: fmtDur(x.sec),
        click: () => playList([x.t.path], 0),
      }))),
      listCard('Топ исполнителей', st.artists.map(([n, s]) => ({ name: n, val: fmtDur(s) }))),
      listCard('Топ альбомов', st.albums.map(([n, s]) => ({ name: n, val: fmtDur(s) })))
    );

    const when = el('div', 'echo-card');
    when.append(el('h3', null, 'Когда ты слушаешь'));
    const bars = el('div', 'bars');
    const mx = Math.max(...st.hours, 1);
    st.hours.forEach((v, i) => {
      const b = el('i');
      b.style.height = Math.max(2, (v / mx) * 100) + '%';
      b.title = i + ':00';
      bars.append(b);
    });
    when.append(bars, el('p', 'muted', 'Пик: ' + String(st.peak).padStart(2, '0') + ':00. Слева полночь, справа 23:00.'));
    grid.append(when);

    const streak = el('div', 'echo-card');
    streak.append(el('h3', null, 'Серия'), el('div', 'bigstat', st.streak + ' дн.'), el('p', 'muted', 'слушаешь музыку подряд'));
    grid.append(streak);
    c.append(grid);
  };

  const nav = document.querySelector('nav');
  const eb = document.createElement('button');
  eb.dataset.v = 'echo';
  eb.textContent = 'Эхо';
  eb.onclick = () => { view = 'echo'; render(); };
  nav.insertBefore(eb, nav.querySelector('[data-v=settings]'));

  const origRender = window.render;
  window.render = () => {
    if (view !== 'echo') return origRender();
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.v === 'echo'));
    const c = $('content');
    c.innerHTML = '';
    c.classList.remove('fade');
    void c.offsetWidth;
    c.classList.add('fade');
    renderEcho(c);
  };
})();
