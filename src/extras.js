(() => {
  const css = document.createElement('style');
  css.textContent =
    '.lyrics{position:relative;max-height:220px;overflow:auto;margin:14px 0;padding:6px 0;scroll-behavior:smooth}' +
    '.lyrics p{margin:6px 0;color:var(--muted);transition:.2s;font-size:17px}' +
    '.lyrics p.on{color:var(--text);font-size:20px;font-weight:600}' +
    '.eqrow{display:flex;align-items:center;gap:12px;margin:8px 0}' +
    '.eqrow span{width:90px;color:var(--muted)}' +
    '.eqrow input{flex:1;max-width:320px}' +
    '.eqrow b{width:56px;text-align:right}';
  document.head.append(css);

  const PRESETS = { 'Плоский': [0, 0, 0], 'Бас+': [6, 0, -1], 'Вокал': [-2, 4, 2], 'Яркий': [-1, 1, 6] };

  const applyEq = () => {
    const e = S.settings.eq || [0, 0, 0];
    invoke('set_eq', { low: e[0], mid: e[1], high: e[2] });
  };
  setTimeout(applyEq, 1500);

  const addEq = (c) => {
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
      const val = el('b', null, e[i] + ' дБ');
      sl.oninput = () => {
        e[i] = parseFloat(sl.value);
        val.textContent = e[i] + ' дБ';
        applyEq();
        saveSoon();
      };
      row.append(el('span', null, n), sl, val);
      c.append(row);
    });
    const pr = el('div', 'btns');
    Object.entries(PRESETS).forEach(([n, v]) =>
      pr.append(btn(n, () => {
        S.settings.eq = v.slice();
        applyEq();
        saveSoon();
        render();
      }))
    );
    c.append(pr);
  };

  const prevSettings = window.renderSettings;
  window.renderSettings = (c) => {
    prevSettings(c);
    addEq(c);
  };

  const cache = new Map();

  const parseLrc = (txt) => {
    const synced = [];
    const plain = [];
    const nl = String.fromCharCode(10);
    const cr = String.fromCharCode(13);
    for (const raw of txt.split(nl)) {
      const line = raw.split(cr).join('');
      const re = /\[(\d+):(\d+(?:[.:]\d+)?)\]/g;
      const stamps = [];
      let last = 0;
      let m;
      while ((m = re.exec(line))) {
        stamps.push(parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(':', '.')));
        last = re.lastIndex;
      }
      const text = line.slice(last).trim();
      if (stamps.length) {
        if (text) stamps.forEach((t) => synced.push({ t, text }));
      } else if (line.trim() && !/^\[[a-z]+:/i.test(line.trim())) {
        plain.push({ t: 0, text: line.trim() });
      }
    }
    synced.sort((a, b) => a.t - b.t);
    return synced.length ? { synced: true, lines: synced } : { synced: false, lines: plain };
  };

  const loadLyrics = (path) => {
    if (!cache.has(path)) {
      cache.set(
        path,
        invoke('read_text', { path: path.replace(/\.[^.]+$/, '.lrc') })
          .then(parseLrc)
          .catch(() => null)
      );
    }
    return cache.get(path);
  };

  const prevNow = window.renderNow;
  window.renderNow = (c) => {
    prevNow(c);
    const info = c.querySelector('.nowinfo');
    const path = queue[index];
    if (!info || !path) return;
    const box = el('div', 'lyrics');
    box.textContent = 'Ищу текст...';
    info.insertBefore(box, info.children[2] || null);
    loadLyrics(path).then((l) => {
      box.innerHTML = '';
      if (!l || !l.lines.length) {
        box.append(el('p', null, 'Текст не найден. Положи рядом с треком файл с таким же именем и расширением .lrc.'));
        box.dataset.synced = '';
        return;
      }
      l.lines.forEach((x) => {
        const p = el('p', null, x.text);
        p.dataset.t = x.t;
        box.append(p);
      });
      box.dataset.synced = l.synced ? '1' : '';
    });
  };

  setInterval(() => {
    const box = document.querySelector('.lyrics');
    if (!box || !box.dataset.synced) return;
    const ps = [...box.querySelectorAll('p')];
    let cur = -1;
    ps.forEach((p, i) => {
      if (parseFloat(p.dataset.t) <= lastPos + 0.25) cur = i;
    });
    ps.forEach((p, i) => p.classList.toggle('on', i === cur));
    if (cur >= 0 && box._cur !== cur) {
      box._cur = cur;
      box.scrollTop = ps[cur].offsetTop - box.clientHeight / 2 + ps[cur].clientHeight / 2;
    }
  }, 200);
})();
