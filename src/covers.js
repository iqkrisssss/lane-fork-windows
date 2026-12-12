(() => {
  let chain = Promise.resolve();
  const online = (t) => {
    const p = chain.then(() =>
      invoke('online_cover', { artist: t.artist || '', title: t.title || '', album: t.album || '' }).catch(() => null)
    );
    chain = p.then(() => new Promise((r) => setTimeout(r, 150)));
    return p;
  };

  window.coverFor = async (path, node) => {
    if (!covers.has(path)) {
      let c = await invoke('get_cover', { path }).catch(() => null);
      if (!c) {
        S.coverUrl = S.coverUrl || {};
        c = S.coverUrl[path] || null;
        if (!c) {
          const t = S.tracks.find((x) => x.path === path);
          if (t) {
            c = await online(t);
            if (c) {
              S.coverUrl[path] = c;
              saveSoon();
            }
          }
        }
      }
      covers.set(path, c);
    }
    const c = covers.get(path);
    node.style.backgroundImage = c ? "url('" + c + "')" : '';
  };
})();
