(() => {
  'use strict';
  const wait = setInterval(() => {
    if (document.querySelector('.rtoggle') && document.getElementById('bmute')) { clearInterval(wait); init(); }
  }, 100);

  function init() {
    document.title = 'DAWINE';
    try { T.window.getCurrentWindow().setTitle('DAWINE').catch(() => {}); } catch (e) {}
    PAL.unshift(['#22d85f', '#17a6ff']);
    if (S.settings.dw !== 1) { S.settings.dw = 1; setAccent(PAL[0][0]); saveSoon(); }
    Object.assign(IC, {
      users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14c2.6.2 5 2 5 5"/>',
      disc: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8"/>',
      plist: '<path d="M4 6h10M4 11h10M4 16h6"/><path d="M19 8v8.2a2.4 2.4 0 1 1-1.6-2.3"/>',
      back: '<path d="M15 5l-7 7 7 7"/>',
      fwd: '<path d="M9 5l7 7-7 7"/>',
      send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    });

    const rail = $('#rail');
    const brand = rail.querySelector('.brand');
    brand.innerHTML = '<svg viewBox="0 0 48 48" width="44" height="44"><defs><linearGradient id="dg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--accent)"/><stop offset="1" style="stop-color:var(--accent2)"/></linearGradient></defs><circle cx="24" cy="24" r="24" fill="url(#dg)"/><path d="M17 13.5v21M17 13.5h5.5a10.5 10.5 0 0 1 0 21H17" fill="none" stroke="#06140b" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M23 20.5v7" stroke="#06140b" stroke-width="3.4" stroke-linecap="round"/></svg><span class="wm">DAWINE</span>';
    const prof = el('button', 'rbtn');
    prof.dataset.v = 'profile';
    prof.dataset.tip = 'Профиль и настройки';
    prof.title = 'Профиль и настройки';
    prof.setAttribute('aria-label', 'Профиль');
    prof.innerHTML = '<span class="ava">D</span><span class="lbl">Профиль</span>';
    prof.onclick = () => go('settings');
    rail.querySelector('.rtoggle').after(prof);

    const tint = el('div');
    tint.id = 'tint';
    $('#ambient').after(tint);

    const UP = ['АЛЬБОМ', 'ИСПОЛНИТЕЛЬ'];
    let tabs = [];
    let activeKey = '';
    let hist = [];
    let hpos = -1;
    let navigating = false;
    let skipFade = false;
    const dw = { bt: null, n: -1 };

    const key = (v) => (v.name === 'col' ? 'col:' + v.kind + ':' + v.id : v.name);
    function meta(v) {
      if (v.name === 'col') {
        const col = getCol(v.kind, v.id);
        const map = { artist: ['ИСПОЛНИТЕЛЬ', 'users', true], album: ['АЛЬБОМ', 'disc', true], playlist: ['ПЛЕЙЛИСТ', 'plist', false], likes: ['ЛЮБИМЫЕ', 'heart', true] };
        const m = map[v.kind] || ['РАЗДЕЛ', 'home', false];
        return { label: m[0], title: col ? col.title : '...', icon: m[1], upper: m[2] };
      }
      if (v.name === 'now') { const t = curTrack(); return { label: 'СЕЙЧАС ИГРАЕТ', title: t ? t.title : 'Плеер', icon: 'now', upper: false }; }
      const P = { home: ['РАЗДЕЛ', 'Главная', 'home'], search: ['РАЗДЕЛ', 'Поиск', 'search'], library: ['РАЗДЕЛ', 'Медиатека', 'library'], echo: ['СТАТИСТИКА', 'Эхо', 'echo'], settings: ['РАЗДЕЛ', 'Настройки', 'settings'] };
      const p = P[v.name] || P.home;
      return { label: p[0], title: p[1], icon: p[2], upper: false };
    }
    function isPlayingTab(v) {
      const p = curPath();
      if (!p) return false;
      const t = curTrack();
      if (v.name === 'now') return true;
      if (v.name !== 'col') return false;
      if (v.kind === 'artist') return !!t && (t.artist || UNK) === v.id;
      if (v.kind === 'album') return !!t && t.album === v.id;
      if (v.kind === 'likes') return S.likes.includes(p);
      if (v.kind === 'playlist') { const pl = S.playlists.find((x) => x.id === v.id); return !!pl && pl.paths.includes(p); }
      return false;
    }

    const tabsEl = el('div');
    tabsEl.id = 'tabs';
    const scroller = el('div', 'tscroll');
    const backB = ibtn('back', () => navGo(-1));
    const fwdB = ibtn('fwd', () => navGo(1));
    backB.title = 'Назад (Alt+←)';
    fwdB.title = 'Вперёд (Alt+→)';
    const addB = ibtn('plus', () => { sq = ''; go('search'); });
    addB.title = 'Новая вкладка: поиск (Ctrl+T)';
    const nav = el('div', 'tnav');
    nav.append(backB, fwdB);
    tabsEl.append(nav, scroller, addB);
    document.body.append(tabsEl);

    function navGo(d) {
      const np = hpos + d;
      if (np < 0 || np >= hist.length) return;
      hpos = np;
      navigating = true;
      view = { ...hist[np] };
      render();
      navigating = false;
    }
    function closeTab(k) {
      if (tabs.length <= 1) return;
      const i = tabs.findIndex((x) => x.key === k);
      if (i < 0) return;
      tabs.splice(i, 1);
      if (k === activeKey) { const nx = tabs[Math.min(i, tabs.length - 1)]; view = { ...nx.view }; render(); }
      else drawTabs();
    }
    function drawTabs() {
      scroller.innerHTML = '';
      tabs.forEach((t) => {
        const m = meta(t.view);
        const on = t.key === activeKey;
        const c = el('div', 'tab' + (on ? ' on' : ''));
        c.title = m.title;
        c.setAttribute('role', 'tab');
        c.innerHTML = icon(m.icon) + '<div class="tt"><small></small><b></b></div>';
        c.querySelector('small').textContent = m.label;
        const b = c.querySelector('b');
        b.textContent = m.title;
        if (m.upper) b.classList.add('up');
        const right = el('div', 'tr');
        if (isPlayingTab(t.view)) right.insertAdjacentHTML('beforeend', '<span class="eqi"><i></i><i></i><i></i><i></i></span>');
        const x = ibtn('x', () => closeTab(t.key));
        x.classList.add('tx');
        x.title = 'Закрыть вкладку (Ctrl+W)';
        right.append(x);
        c.append(right);
        if (on) c.append(el('span', 'tline'));
        c.onclick = () => { if (t.key !== activeKey) { view = { ...t.view }; render(); } };
        c.onauxclick = (e) => { if (e.button === 1) closeTab(t.key); };
        scroller.append(c);
      });
      backB.disabled = hpos <= 0;
      fwdB.disabled = hpos >= hist.length - 1;
      const a = scroller.querySelector('.tab.on');
      if (a) a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    function syncTabs() {
      const k = key(view);
      tabs = tabs.filter((t) => t.view.name !== 'col' || t.key === k || getCol(t.view.kind, t.view.id));
      let t = tabs.find((x) => x.key === k);
      if (!t) {
        const ai = tabs.findIndex((x) => x.key === activeKey);
        t = { key: k, view: { ...view } };
        tabs.splice(ai + 1, 0, t);
        if (tabs.length > 12) { const di = tabs.findIndex((x) => x.key !== k); tabs.splice(di, 1); }
      } else t.view = { ...view };
      activeKey = k;
      if (!navigating && (!hist.length || key(hist[hpos]) !== k)) {
        hist = hist.slice(0, hpos + 1);
        hist.push({ ...view });
        hpos = hist.length - 1;
      }
      drawTabs();
    }

    const _render = render;
    render = function () {
      _render();
      if (skipFade) $('#view').classList.remove('fade');
      document.body.dataset.view = view.name + (view.name === 'col' ? '-' + view.kind : '');
      syncTabs();
    };

    function heroColor(path) {
      const pr = path && covers.get(path);
      if (!pr) return;
      pr.then((c) => {
        if (!c) return;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const cv = document.createElement('canvas');
            cv.width = 16;
            cv.height = 16;
            const x = cv.getContext('2d');
            x.drawImage(img, 0, 0, 16, 16);
            const d = x.getImageData(0, 0, 16, 16).data;
            let r = 0;
            let g = 0;
            let b = 0;
            let w = 0;
            for (let i = 0; i < d.length; i += 4) {
              const mx = Math.max(d[i], d[i + 1], d[i + 2]);
              const mn = Math.min(d[i], d[i + 1], d[i + 2]);
              const k = mx - mn + 12;
              r += d[i] * k;
              g += d[i + 1] * k;
              b += d[i + 2] * k;
              w += k;
            }
            r /= w;
            g /= w;
            b /= w;
            const s = Math.min(1, 150 / Math.max(r, g, b, 1)) * 0.8;
            document.documentElement.style.setProperty('--hero', 'rgb(' + Math.round(r * s) + ',' + Math.round(g * s) + ',' + Math.round(b * s) + ')');
          } catch (e) {}
        };
        img.src = c;
      });
    }
    function ensureHero(path) { coverFor(path, document.createElement('div')).then(() => heroColor(path)); }

    function markRows() {
      const p = curPath();
      document.querySelectorAll('.prow,.poprow').forEach((r) => {
        const on = r.dataset.path === p;
        r.classList.toggle('cur', on);
        const e = r.querySelector('.eqslot');
        if (e) e.innerHTML = on ? '<span class="eqi"><i></i><i></i><i></i><i></i></span>' : '';
      });
    }
    const _pa = playAt;
    playAt = async function (i) {
      const r = await _pa(i);
      ensureHero(curPath());
      drawTabs();
      if (view.name === 'home') { skipFade = true; render(); skipFade = false; }
      else markRows();
      return r;
    };
    setInterval(() => {
      document.body.classList.toggle('paused', !playing);
      const l = document.querySelector('.prow.cur .pline, .poprow.cur .pline');
      if (l && lastDur > 0) l.style.width = (lastPos / lastDur) * 100 + '%';
    }, 250);

    const tagOf = (a) => '#' + norm(a || 'dawine').split(' ').join('');
    function speech(text, tag, pos) {
      const s = el('div', 'speech');
      s.append(document.createTextNode(text + ' '), el('span', 'hash', tag));
      Object.assign(s.style, pos);
      return s;
    }

    rHome = function (c) {
      if (!S.tracks.length) {
        const e = el('div', 'empty');
        e.append(el('h2', null, 'Здесь пока тихо'), el('p', 'sub', 'Добавь папку с музыкой, и здесь появится твоя витрина DAWINE.'), btn('Добавить папку', addFolder, 'btn primary'));
        c.append(e);
        return;
      }
      const m = tmap();
      const cur = curTrack();
      const recent = S.history.map((p) => m.get(p)).filter(Boolean);
      const feat = cur || recent[0] || S.tracks[0];
      const artist = feat.artist || UNK;
      const albumTracks = feat.album ? S.tracks.filter((t) => t.album === feat.album) : [feat];
      const total = albumTracks.reduce((s, t) => s + (t.duration || 0), 0);
      ensureHero(feat.path);

      const hero = el('div', 'hero');
      const ex = el('button', 'exbadge');
      ex.innerHTML = '<span class="exm"></span>Обновить подборку';
      ex.onclick = () => { dw.bt = null; render(); };
      const left = el('div', 'hleft');
      const l1 = el('div', 'hline');
      l1.append(el('b', null, cur ? 'Сейчас в эфире' : 'Продолжить'), el('span', 'muted', 'by ' + artist));
      const row = el('div', 'hrow');
      const avs = el('div', 'avs');
      const seen = new Set();
      [feat, ...recent, ...S.tracks].forEach((t) => {
        const k = t.album || t.path;
        if (avs.children.length >= 4 || seen.has(k)) return;
        seen.add(k);
        const a = el('div', 'av');
        lazyCover(a, t.path);
        avs.append(a);
      });
      row.append(avs, btn('Слушать', () => playList(albumTracks.map((t) => t.path), Math.max(0, albumTracks.indexOf(feat))), 'pill'));
      const count = el('div', 'bigcount', S.tracks.length.toLocaleString('ru-RU') + ' треков в библиотеке');
      const cv = el('div', 'hcoverbig');
      lazyCover(cv, feat.path);
      cv.title = 'Включить альбом';
      cv.onclick = () => playList(albumTracks.map((t) => t.path), Math.max(0, albumTracks.indexOf(feat)));
      const desc = el('p', 'hdesc', albumTracks.length + ' треков · ' + fmtDur(total) + '. Нажми на обложку, чтобы включить.');
      left.append(l1, row, count, cv, el('h1', 'htitle', feat.album || feat.title), el('div', 'hby', 'by ' + artist), desc);

      const right = el('div', 'hright');
      const cl = el('div', 'cluster');
      const dots = [[0.30, 0.22, 26], [0.10, 0.12, 16], [0.62, 0.07, 20], [0.93, 0.52, 42], [0.88, 0.90, 22], [0.63, 0.97, 34], [0.38, 0.97, 30], [0.04, 0.62, 22], [0.90, 0.14, 18], [0.60, 0.50, 16], [0.47, 0.86, 24], [0.20, 0.92, 14]];
      dots.forEach(([x, y, s], i) => {
        const d = el('div', 'dot');
        d.style.left = x * 100 + '%';
        d.style.top = y * 100 + '%';
        d.style.width = s + 'px';
        d.style.height = s + 'px';
        d.style.animationDelay = -i * 0.8 + 's';
        cl.append(d);
      });
      if (!dw.bt || dw.n !== S.tracks.length) {
        const sn = new Set();
        const arr = [];
        for (const t of shuffled(S.tracks)) {
          const k = (t.album || t.title) + '|' + (t.artist || '');
          if (sn.has(k)) continue;
          sn.add(k);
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
        const b = el('div', 'bub r-' + ring);
        b.style.left = x * 100 + '%';
        b.style.top = y * 100 + '%';
        b.style.width = s + 'px';
        b.style.height = s + 'px';
        b.style.animationDelay = -i * 0.7 + 's';
        b.title = t.title + ' — ' + (t.artist || UNK);
        const inner = el('div', 'binner');
        lazyCover(inner, t.path);
        b.append(inner);
        if (S.likes.includes(t.path)) b.append(el('span', 'emo e-heart', '❤️'));
        else if ((S.plays[t.path] || 0) >= 3) b.append(el('span', 'emo e-clap', '👏'));
        else if (curPath() === t.path) b.append(el('span', 'emo e-thumb', '👍'));
        b.onclick = () => playList(bts.map((z) => z.path), i);
        cl.append(b);
      });
      const topP = Object.entries(S.plays).sort((a, b) => b[1] - a[1]).map(([p]) => m.get(p)).find(Boolean);
      const sa = topP || bts[0];
      const sb = bts[1] || S.tracks[S.tracks.length - 1];
      if (sa) cl.append(speech('«' + sa.title + '» — ' + (topP ? 'чаще всего на повторе.' : 'в подборке дня.'), tagOf(sa.artist), { left: '0', top: '40%' }));
      if (sb) cl.append(speech('Случайный выбор: «' + sb.title + '». Дайте ему шанс!', tagOf(sb.artist), { right: '-2%', top: '17%' }));
      right.append(cl);
      hero.append(ex, left, right);
      c.append(hero);

      const comp = el('div', 'composer');
      const cav = el('div', 'cav', 'D');
      const inp = el('input');
      inp.placeholder = 'Что хочется послушать? Напиши трек, исполнителя или альбом';
      const send = el('button', 'send');
      send.innerHTML = icon('send');
      send.title = 'Найти';
      const go2 = () => { sq = inp.value; go('search'); };
      send.onclick = go2;
      inp.onkeydown = (e) => { if (e.key === 'Enter') go2(); };
      comp.append(cav, inp, send);
      c.append(comp);

      const recent12 = recent.slice(0, 12);
      const top = Object.entries(S.plays).sort((a, b) => b[1] - a[1]).map(([p]) => m.get(p)).filter(Boolean).slice(0, 12);
      const liked = S.likes.map((p) => m.get(p)).filter(Boolean).slice(0, 12);
      [hsection('Недавно слушали', recent12), hsection('Любимые треки', liked), hsection('Часто слушаете', top)].filter(Boolean).forEach((s) => c.append(s));
    };

    function popRow(t, i, list) {
      const cur = curPath() === t.path;
      const r = el('div', 'poprow' + (cur ? ' cur' : ''));
      r.dataset.path = t.path;
      const n = el('span', 'pn');
      const eq = el('span', 'eqslot');
      if (cur) eq.innerHTML = '<span class="eqi"><i></i><i></i><i></i><i></i></span>';
      n.append(el('span', null, t.title), eq);
      r.append(n, el('span', 'pc', (S.plays[t.path] || 0) + ' просл.'), el('span', 'pd', fmt(t.duration)), likeBtn(t.path), el('span', 'pline'));
      r.onclick = () => playList(list.map((x) => x.path), i);
      return r;
    }
    function prow(t, i, list, remove) {
      const cur = curPath() === t.path;
      const r = el('div', 'prow' + (cur ? ' cur' : ''));
      r.dataset.path = t.path;
      const eq = el('span', 'eqslot');
      if (cur) eq.innerHTML = '<span class="eqi"><i></i><i></i><i></i><i></i></span>';
      r.append(el('span', 'pi', String(i + 1)), el('span', 'ptt', t.title), el('span', 'pa', t.artist || UNK), eq, el('span', 'pdd', fmt(t.duration)), likeBtn(t.path));
      r.append(remove ? ibtn('x', () => remove(t.path)) : el('span'));
      r.append(el('span', 'pline'));
      r.onclick = () => playList(list.map((x) => x.path), i);
      return r;
    }

    function rArtist(c, col) {
      const tracks = col.tracks;
      const wrap = el('div', 'aview');
      const bg = el('div', 'abg');
      lazyCover(bg, tracks[0].path);
      const left = el('div', 'aleft');
      left.append(el('div', 'akick', tracks.length + ' ТРЕКОВ В БИБЛИОТЕКЕ'));
      const nm = el('h1', 'aname');
      col.title.split(' ').forEach((w) => nm.append(el('span', null, w)));
      left.append(nm, el('div', 'afollow', 'В БИБЛИОТЕКЕ ✓'));
      const acts = el('div', 'hrow');
      acts.append(
        btn('Слушать', () => playList(tracks.map((t) => t.path), 0), 'pill'),
        btn('Перемешать', () => { S.settings.shuffle = true; updateModes(); saveSoon(); playList(shuffled(tracks.map((t) => t.path)), 0); }, 'pill ghostpill')
      );
      left.append(acts);
      const right = el('div', 'aright');
      const pick = tracks[Math.floor(Date.now() / 86400000) % tracks.length];
      right.append(el('div', 'alabel', 'Трек дня'));
      const nc = el('div', 'newcard');
      const ncc = el('div', 'nc');
      lazyCover(ncc, pick.path);
      const nt = el('div');
      nt.append(el('b', null, pick.title), el('span', null, pick.artist || UNK));
      nc.append(ncc, nt);
      nc.onclick = () => playList(tracks.map((t) => t.path), tracks.indexOf(pick));
      right.append(nc, el('div', 'alabel', 'Популярные треки'));
      const pop = tracks.slice().sort((a, b) => (S.plays[b.path] || 0) - (S.plays[a.path] || 0)).slice(0, 8);
      const pl = el('div');
      pop.forEach((t, i) => pl.append(popRow(t, i, pop)));
      right.append(pl);
      const albs = [...new Set(tracks.map((t) => t.album).filter(Boolean))].slice(0, 10);
      if (albs.length) {
        right.append(el('div', 'alabel', 'Альбомы'));
        const ar = el('div', 'albrow');
        albs.forEach((a) => {
          const first = tracks.find((t) => t.album === a);
          const cd = el('div', 'albc');
          const ac = el('div', 'ac');
          lazyCover(ac, first.path);
          cd.append(ac, el('b', null, a));
          cd.onclick = () => openCol('album', a);
          ar.append(cd);
        });
        right.append(ar);
      }
      wrap.append(bg, left, right);
      c.append(wrap, el('div', 'alabel', 'Все треки'), trackRows(tracks));
    }

    const GR = {
      playlist: 'linear-gradient(90deg,#27e0b3,#2a9df4 55%,#6b4fd6)',
      album: 'linear-gradient(90deg,#ffb36b,#ff5f8f 55%,#9a5bff)',
      likes: 'linear-gradient(90deg,#ff7ab6,#ff4d6d 60%,#ffb36b)',
    };
    function rList(c, col) {
      const wrap = el('div', 'lview');
      const k = el('div', 'lkick');
      const kl = el('div');
      kl.append(el('span', null, col.label.toUpperCase()), el('span', 'by', ' by DAWINE'));
      const kr = el('div');
      if (isPlayingTab(view)) kr.append(el('span', 'live', 'СЕЙЧАС ИГРАЕТ'));
      kr.append(el('span', null, col.tracks.length + ' ТРЕКОВ'));
      k.append(kl, kr);
      const h = el('h1', 'ltitle', col.title);
      h.style.setProperty('--g', GR[col.kind] || GR.playlist);
      const total = col.tracks.reduce((s, t) => s + (t.duration || 0), 0);
      const r2 = el('div', 'lrow2');
      r2.append(el('p', 'ldesc', col.tracks.length + ' треков · ' + fmtDur(total)));
      const acts = el('div', 'acts');
      acts.append(
        btn('Слушать', () => col.tracks.length && playList(col.tracks.map((t) => t.path), 0), 'pill'),
        btn('Перемешать', () => { if (!col.tracks.length) return; S.settings.shuffle = true; updateModes(); saveSoon(); playList(shuffled(col.tracks.map((t) => t.path)), 0); }, 'pill ghostpill')
      );
      if (col.pl) acts.append(btn('Удалить', () => { S.playlists = S.playlists.filter((x) => x.id !== col.pl.id); save(); go('library'); }, 'pill ghostpill'));
      r2.append(acts);
      wrap.append(k, h, r2);
      const rm = col.pl ? (path) => { col.pl.paths = col.pl.paths.filter((x) => x !== path); save(); render(); } : null;
      const tb = el('div', 'ptable');
      if (!col.tracks.length) tb.append(el('p', 'muted', 'Здесь пока пусто.'));
      col.tracks.slice(0, 500).forEach((t, i) => tb.append(prow(t, i, col.tracks, rm)));
      wrap.append(tb);
      c.append(wrap);
    }
    rCol = function (c) {
      const col = getCol(view.kind, view.id);
      if (!col) { go('library'); return; }
      if (col.kind === 'artist' && col.tracks.length) rArtist(c, col);
      else rList(c, col);
    };

    document.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); navGo(-1); }
      else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); navGo(1); }
      else if (e.ctrlKey && k === 'w') { e.preventDefault(); closeTab(activeKey); }
      else if (e.ctrlKey && k === 't') { e.preventDefault(); sq = ''; go('search'); }
      else if ((e.ctrlKey && k === 'k') || (e.key === '/' && e.target.tagName !== 'INPUT')) { e.preventDefault(); go('search'); }
    });

    ensureHero(curPath());
    render();
  }
})();
