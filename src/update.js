(() => {
  const REPO = 'iqkrisssss/lane-fork-windows';

  const currentVersion = async () => {
    try {
      return await window.__TAURI__.app.getVersion();
    } catch (e) {
      return '0.1.0';
    }
  };

  const newer = (a, b) => {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) > (pb[i] || 0)) return true;
      if ((pa[i] || 0) < (pb[i] || 0)) return false;
    }
    return false;
  };

  const check = async (manual) => {
    try {
      const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest');
      if (!r.ok) {
        if (manual) notice('Релизов пока нет');
        return null;
      }
      const j = await r.json();
      const tag = (j.tag_name || '').replace(/^v/, '');
      const v = await currentVersion();
      if (tag && newer(tag, v)) {
        notice('Доступна версия ' + tag);
        return { tag, url: j.html_url };
      }
      if (manual) notice('У вас последняя версия ' + v);
    } catch (e) {
      if (manual) notice('Не удалось проверить обновления');
    }
    return null;
  };

  setTimeout(() => check(false), 5000);

  const addUpdates = (c) => {
    c.append(el('h3', null, 'Обновления'));
    const info = el('p', 'muted', '');
    currentVersion().then((v) => { info.textContent = 'Текущая версия: ' + v; });
    const row = el('div', 'btns');
    row.append(btn('Проверить обновления', async () => {
      const u = await check(true);
      if (!u) return;
      info.textContent = 'Новая версия ' + u.tag + ': ' + u.url;
      row.append(btn('Скопировать ссылку', () => {
        navigator.clipboard.writeText(u.url).then(() => notice('Ссылка скопирована'));
      }));
    }));
    c.append(info, row);
  };

  const prevSettings = window.renderSettings;
  window.renderSettings = (c) => {
    prevSettings(c);
    addUpdates(c);
  };
})();
