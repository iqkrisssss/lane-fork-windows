(() => {
  'use strict';
  const wait = setInterval(() => {
    const rail = document.getElementById('rail');
    const bp = document.getElementById('bplay');
    if (rail && rail.children.length && bp && bp.innerHTML) { clearInterval(wait); init(); }
  }, 100);

  function init() {
    const TX = (t, x) => '<text x="12" y="' + (x || 15.5) + '" font-size="7" text-anchor="middle" fill="currentColor" stroke="none" font-weight="700">' + t + '</text>';
    Object.assign(IC, {
      vol: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
      mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>',
      back10: '<path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4"/>' + TX('10'),
      fwd10: '<path d="M20 12a8 8 0 1 1-3-6.2M20 4v4h-4"/>' + TX('10'),
      queue: '<path d="M4 6h12M4 11h12M4 16h7M16 14l5 3-5 3z"/>',
      timer: '<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.5 2M9 3h6"/>',
      ab: '<text x="12" y="16" font-size="10" text-anchor="middle" fill="currentColor" stroke="none" font-weight="800">A-B</text>',
      eq: '<path d="M5 4v16M12 4v16M19 4v16"/><circle cx="5" cy="14" r="2.2"/><circle cx="12" cy="8" r="2.2"/><circle cx="19" cy="15" r="2.2"/>',
      pladd: '<path d="M4 6h12M4 11h8M4 16h6M17 13v8M13 17h8"/>',
      full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
      folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
      now: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l5.5-3.5z"/>',
      refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
      expand: '<path d="M9 6l6 6-6 6"/>',
    });

    const rail = $('#rail');
    rail.querySelectorAll('.rbtn').forEach((b) => {
      const t = b.title;
      b.dataset.tip = t;
      b.setAttribute('aria-label', t);
      b.insertAdjacentHTML('beforeend', '<span class="lbl">' + t + '</span>');
    });
    const mkRail = (v, ic, label, fn, act) => {
      const b = el('button', 'rbtn' + (act ? ' act' : ''));
      b.dataset.v = v;
      b.dataset.tip = label;
      b.title = label;
      b.setAttribute('aria-label', label);
      b.innerHTML = icon(ic) + '<span class="lbl">' + label + '</span>';
      b.onclick = fn;
      return b;
    };
    const toggleFull = () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => notice('Полный экран недоступен'));
    };
    const tog = mkRail('toggle', 'expand', 'Развернуть меню', () => {
      const o = !document.body.classList.contains('rail-open');
      document.body.classList.toggle('rail-open', o);
      S.settings.railOpen = o;
      saveSoon();
      updTog();
    }, false);
    tog.classList.add('rtoggle');
    const updTog = () => {
      const o = document.body.classList.contains('rail-open');
      const lbl = o ? 'Свернуть меню' : 'Развернуть меню';
      tog.dataset.tip = lbl;
      tog.title = lbl;
      tog.setAttribute('aria-label', lbl);
      tog.querySelector('.lbl').textContent = lbl;
    };
    rail.querySelector('.brand').after(tog);
    const likesB = mkRail('likes', 'heart', 'Любимые треки', () => openCol('likes'), false);
    const nowB = mkRail('now', 'now', 'Сейчас играет', () => { view = { name: 'now' }; render(); }, false);
    rail.querySelector('[data-v="library"]').after(likesB, nowB);
    const sep = el('div', 'rsep');
    const mixB = mkRail('mix', 'shuffle', 'Случайный микс', () => {
      if (!S.tracks.length) { notice('Библиотека пуста'); return; }
      S.settings.shuffle = true;
      updateModes();
      playList(shuffled(S.tracks.map((t) => t.path)), 0);
    }, true);
    const folderB = mkRail('folder', 'folder', 'Добавить папку', () => addFolder(), true);
    const rescanB = mkRail('rescan', 'refresh', 'Обновить библиотеку', () => rescan(), true);
    const fullB = mkRail('full', 'full', 'Полный экран (F)', toggleFull, true);
    rail.querySelector('[data-v="echo"]').after(sep, mixB, folderB, rescanB, fullB);
    document.body.classList.toggle('rail-open', !!S.settings.railOpen);
    document.body.classList.toggle('nograin', S.settings.grain === false);
    updTog();

    const _render = render;
    render = function () { _render(); sync(); };
    function sync() {
      const n = view.name;
      rail.querySelectorAll('.rbtn').forEach((b) => {
        const v = b.dataset.v;
        if (v === 'now') b.classList.toggle('on', n === 'now');
        if (v === 'likes') b.classList.toggle('on', n === 'col' && view.kind === 'likes');
        if (v === 'library') b.classList.toggle('on', n === 'library' || (n === 'col' && view.kind !== 'likes'));
      });
    }
    sync();

    const mk = (id, ic, title, fn) => {
      const b = el('button', 'ibtn');
      if (id) b.id = id;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.innerHTML = icon(ic);
      b.onclick = (e) => { e.stopPropagation(); fn(e, b); };
      return b;
    };
    $('#bprev').before(mk('b10b', 'back10', 'Назад на 10 секунд', () => invoke('seek', { position: Math.max(lastPos - 10, 0) })));
    $('#bnext').after(mk('b10f', 'fwd10', 'Вперёд на 10 секунд', () => invoke('seek', { position: lastDur > 0 ? Math.min(lastPos + 10, lastDur) : lastPos + 10 })));
    [['#bshuffle', 'Перемешать'], ['#bprev', 'Предыдущий трек (P)'], ['#bplay', 'Пауза / играть (Пробел)'], ['#bnext', 'Следующий трек (N)'], ['#brepeat', 'Повтор: выкл / все / один'], ['#dlike', 'В любимые (L)']].forEach(([s, t]) => {
      const b = $(s);
      b.title = t;
      b.setAttribute('aria-label', t);
    });
    $('#seek').setAttribute('aria-label', 'Перемотка');
    $('#vol').setAttribute('aria-label', 'Громкость');

    const dr = $('.dright');
    const vol = $('#vol');
    dr.innerHTML = '';
    const xrow = el('div', 'dxrow');
    const vrow = el('div', 'volrow');

    let pop = null;
    const closePop = () => { if (pop) { pop.remove(); pop = null; } };
    const openPop = (anchor, build) => {
      const same = pop && pop._a === anchor;
      closePop();
      if (same) return;
      const p = el('div', 'pop');
      build(p);
      p.style.visibility = 'hidden';
      document.body.append(p);
      p._a = anchor;
      pop = p;
      requestAnimationFrame(() => {
        const r = anchor.getBoundingClientRect();
        const w = p.offsetWidth;
        const h = p.offsetHeight;
        p.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
        p.style.top = Math.max(8, r.top - h - 12) + 'px';
        p.style.visibility = 'visible';
      });
    };
    document.addEventListener('mousedown', (e) => { if (pop && !pop.contains(e.target) && !pop._a.contains(e.target)) closePop(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePop(); });

    const queueB = mk('bqueue', 'queue', 'Очередь (Q)', (e, b) => openPop(b, (p) => {
      p.append(el('h4', null, 'Очередь · далее ' + Math.max(0, queue.length - index - 1)));
      if (!queue.length) { p.append(el('p', 'muted', 'Очередь пуста')); return; }
      const m = tmap();
      const start = Math.max(0, index - 1);
      queue.slice(start, index + 50).forEach((path, k) => {
        const i = start + k;
        const t = m.get(path);
        const it = el('button', 'it' + (i === index ? ' on' : ''));
        it.append(el('span', null, t ? t.title : baseName(path)), el('small', null, t ? t.artist || '' : ''));
        it.onclick = () => { playAt(i); closePop(); };
        p.append(it);
      });
    }));

    let sleepAt = 0;
    let sleepEnd = false;
    const sleepB = mk('bsleep', 'timer', 'Таймер сна', (e, b) => openPop(b, (p) => {
      p.append(el('h4', null, 'Таймер сна'));
      [['Выключить', 0], ['15 минут', 15], ['30 минут', 30], ['45 минут', 45], ['1 час', 60], ['2 часа', 120]].forEach(([n, m]) => {
        const it = el('button', 'it', n);
        it.onclick = () => { sleepAt = m ? Date.now() + m * 60000 : 0; sleepEnd = false; updSleep(); closePop(); notice(m ? 'Музыка остановится через ' + n : 'Таймер сна выключен'); };
        p.append(it);
      });
      const e2 = el('button', 'it', 'После этого трека');
      e2.onclick = () => { sleepEnd = true; sleepAt = 0; updSleep(); closePop(); notice('Остановлю после этого трека'); };
      p.append(e2);
    }));
    function updSleep() {
      sleepB.classList.toggle('active', !!sleepAt || sleepEnd);
      const old = sleepB.querySelector('.badge');
      if (old) old.remove();
      if (sleepAt) { const bd = el('span', 'badge', String(Math.max(1, Math.ceil((sleepAt - Date.now()) / 60000)))); sleepB.append(bd); }
      else if (sleepEnd) sleepB.append(el('span', 'badge', '1'));
    }
    setInterval(() => {
      if (sleepAt && Date.now() >= sleepAt) {
        sleepAt = 0;
        invoke('pause');
        playing = false;
        setPlayIcon();
        notice('Таймер сна: музыка остановлена');
      }
      updSleep();
    }, 1000);
    const _next = next;
    next = function (auto) {
      if (sleepEnd && auto) {
        sleepEnd = false;
        updSleep();
        playing = false;
        setPlayIcon();
        notice('Таймер сна: музыка остановлена');
        return;
      }
      return _next(auto);
    };

    let ab = { a: null, b: null };
    const abB = mk('bab', 'ab', 'Повтор отрезка A-B', () => {
      if (index < 0) return;
      if (ab.a === null) { ab.a = lastPos; notice('Точка A: ' + fmt(ab.a)); }
      else if (ab.b === null) {
        if (lastPos <= ab.a + 1) { notice('Точка B должна быть позже A'); return; }
        ab.b = lastPos;
        notice('Повтор ' + fmt(ab.a) + ' - ' + fmt(ab.b));
      } else { ab = { a: null, b: null }; notice('Повтор A-B выключен'); }
      abB.classList.toggle('active', ab.a !== null);
    });
    setInterval(() => { if (ab.a !== null && ab.b !== null && playing && lastPos >= ab.b) invoke('seek', { position: ab.a }); }, 150);
    let lastP = null;
    setInterval(() => {
      const p = curPath();
      if (p !== lastP) { lastP = p; ab = { a: null, b: null }; abB.classList.remove('active'); }
    }, 300);

    const eqB = mk('beq', 'eq', 'Быстрый эквалайзер', (e, b) => openPop(b, (p) => {
      p.append(el('h4', null, 'Эквалайзер'));
      Object.entries(PRESETS).forEach(([n, v]) => {
        const it = el('button', 'it' + (JSON.stringify(S.settings.eq) === JSON.stringify(v) ? ' on' : ''), n);
        it.onclick = () => { S.settings.eq = v.slice(); applyEq(); saveSoon(); closePop(); notice('Эквалайзер: ' + n); };
        p.append(it);
      });
    }));
    const addB = mk('badd', 'pladd', 'Добавить в плейлист', () => { if (curPath()) pickPlaylist(curPath()); });
    const nowX = mk('bnow', 'now', 'Открыть «Сейчас играет»', () => { view = { name: 'now' }; render(); });
    xrow.append(queueB, sleepB, abB, eqB, addB, nowX);

    let pre = 0.8;
    const muteB = mk('bmute', 'vol', 'Без звука (M)', () => toggleMute());
    const updMute = () => {
      muteB.innerHTML = icon(S.settings.volume > 0 ? 'vol' : 'mute');
      muteB.classList.toggle('active', S.settings.volume === 0);
    };
    const setVol = (v) => {
      v = Math.max(0, Math.min(1, v));
      S.settings.volume = v;
      vol.value = v;
      setP(vol);
      invoke('set_volume', { value: v });
      saveSoon();
      updMute();
    };
    function toggleMute() {
      if (S.settings.volume > 0) { pre = S.settings.volume; setVol(0); }
      else setVol(pre || 0.8);
    }
    vol.addEventListener('input', () => { S.settings.volume = parseFloat(vol.value); updMute(); });
    dr.addEventListener('wheel', (e) => { e.preventDefault(); setVol(S.settings.volume + (e.deltaY < 0 ? 0.05 : -0.05)); }, { passive: false });
    vrow.append(muteB, vol);
    dr.append(xrow, vrow);
    updMute();

    const sk = $('#seek');
    const tip = el('div', 'tip');
    tip.style.display = 'none';
    document.body.append(tip);
    sk.addEventListener('mousemove', (e) => {
      const r = sk.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      tip.textContent = fmt(ratio * (parseFloat(sk.max) || 0));
      tip.style.left = e.clientX + 'px';
      tip.style.top = r.top + 'px';
      tip.style.display = 'block';
    });
    sk.addEventListener('mouseleave', () => { tip.style.display = 'none'; });

    let remain = false;
    const td = $('#tdur');
    td.style.cursor = 'pointer';
    td.title = 'Показать остаток времени';
    td.onclick = () => { remain = !remain; };

    const viz = el('div', 'viz');
    for (let i = 0; i < 5; i++) viz.append(el('i'));
    $('#dlike').before(viz);
    const bars = [...viz.children];
    const ph = [0.9, 1.3, 1.0, 1.6, 1.1];
    const cover = $('#dcover');
    const loop = (ts) => {
      requestAnimationFrame(loop);
      const L = window.LV || { lvl: 0, bass: 0 };
      bars.forEach((b, i) => {
        const k = Math.min(1, L.lvl * 0.7 + L.bass * 0.5) * (0.55 + 0.45 * Math.abs(Math.sin((ts / 1000) * ph[i] * 3 + i)));
        b.style.height = (playing ? 4 + 18 * k : 4) + 'px';
      });
      cover.style.transform = 'scale(' + (1 + (playing ? L.bass * 0.07 : 0)) + ')';
      if (remain && lastDur > 0) td.textContent = '-' + fmt(Math.max(0, lastDur - lastPos));
    };
    requestAnimationFrame(loop);

    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.ctrlKey || e.altKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (k === 'm') toggleMute();
      else if (k === 'l' && curPath()) toggleLike(curPath());
      else if (k === 'f') toggleFull();
      else if (k === 'q') queueB.click();
      else if (e.key === 'ArrowUp') { e.preventDefault(); setVol(S.settings.volume + 0.05); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setVol(S.settings.volume - 0.05); }
    });

    const _rs = rSettings;
    rSettings = function (c) {
      _rs(c);
      c.append(el('h3', null, 'Фон и шейдеры'));
      c.append(switchRow('Туманность (шейдер)', () => S.settings.aurora !== false, (v) => { S.settings.aurora = v; saveSoon(); }));
      c.append(switchRow('Зерно плёнки', () => S.settings.grain !== false, (v) => { S.settings.grain = v; document.body.classList.toggle('nograin', !v); saveSoon(); }));
      c.append(el('p', 'muted', 'Качество фона'));
      const q = el('div', 'acts');
      [['Низкое', 0.35], ['Среднее', 0.5], ['Высокое', 0.8], ['Максимум', 1]].forEach(([n, v]) => {
        q.append(btn(n, () => { S.settings.fxq = v; saveSoon(); render(); }, (S.settings.fxq || 0.5) === v ? 'btn primary' : 'btn ghost'));
      });
      c.append(q);
      c.append(el('p', 'muted', 'Ещё клавиши: M без звука, L в любимые, F полный экран, Q очередь, стрелки вверх и вниз громкость, Esc закрывает меню.'));
    };
  }
})();
