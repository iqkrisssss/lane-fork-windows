(() => {
  const core = window.__TAURI__.core;
  const orig = core.invoke;
  core.invoke = async (cmd, args) => {
    const r = await orig(cmd, args);
    if (cmd === 'get_status' && r && !(r.duration > 0)) {
      try {
        const p = queue[index];
        const t = S.tracks.find((x) => x.path === p);
        if (t && t.duration > 0) r.duration = t.duration;
      } catch (e) {}
    }
    return r;
  };
})();
