(() => {
  const T = window.__TAURI__;

  const keys = {
    MediaPlayPause: () => $('toggle').click(),
    MediaNextTrack: () => next(false),
    MediaPrevTrack: () => prev(),
  };
  if (T.globalShortcut) {
    Object.entries(keys).forEach(([key, fn]) => {
      T.globalShortcut
        .register(key, (e) => {
          if (!e || !e.state || e.state === 'Pressed') fn();
        })
        .catch((err) => console.warn('shortcut', key, err));
    });
  }

  if (T.event) {
    T.event.listen('tray-action', (e) => {
      if (e.payload === 'toggle') $('toggle').click();
      else if (e.payload === 'next') next(false);
      else if (e.payload === 'prev') prev();
    });
  }

  setTimeout(() => invoke('set_close_to_tray', { on: !!S.settings.tray }), 1500);

  const addWindowsSettings = (c) => {
    c.append(el('h3', null, 'Windows'));

    const ab = btn('Автозапуск: ...', async () => {
      try {
        if (await T.autostart.isEnabled()) await T.autostart.disable();
        else await T.autostart.enable();
      } catch (err) {
        notice('Автозапуск: ' + err);
      }
      refreshAuto();
    });
    const refreshAuto = async () => {
      try {
        ab.textContent = 'Автозапуск: ' + ((await T.autostart.isEnabled()) ? 'вкл' : 'выкл');
      } catch (err) {
        ab.textContent = 'Автозапуск недоступен';
      }
    };
    refreshAuto();

    const tb = btn('', () => {
      S.settings.tray = !S.settings.tray;
      invoke('set_close_to_tray', { on: S.settings.tray });
      saveSoon();
      label();
    });
    const label = () => {
      tb.textContent = 'Закрытие окна сворачивает в трей: ' + (S.settings.tray ? 'вкл' : 'выкл');
    };
    label();

    const row = el('div', 'btns');
    row.append(ab, tb);
    c.append(row);
    c.append(el('p', 'muted', 'Медиа-клавиши на клавиатуре (пауза, следующий, предыдущий) работают даже в свёрнутом виде. Управление есть и в меню иконки в трее.'));
  };

  const original = window.renderSettings;
  window.renderSettings = (c) => {
    original(c);
    addWindowsSettings(c);
  };
})();
