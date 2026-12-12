(() => {
  const cv = document.createElement('canvas');
  cv.id = 'scene';
  document.getElementById('ambient').after(cv);
  const css = document.createElement('style');
  css.textContent = '#scene{position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;opacity:.65}.fxbtn{margin-top:auto;font-size:13px;padding:8px 10px}';
  document.head.append(css);

  const gl = cv.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl) { cv.remove(); return; }

  const VS = `
attribute vec3 p;
attribute float r;
uniform float t;
uniform float bass;
uniform float lvl;
uniform float aspect;
uniform vec2 res;
varying float v;
void main() {
  float a = t * 0.15;
  float b = t * 0.1;
  vec3 q = p * (1.0 + bass * 0.35 + 0.08 * sin(t * 0.8 + p.y * 4.0 + r * 6.0) + lvl * 0.2 * sin(p.x * 8.0 + t * 3.0));
  float ca = cos(a);
  float sa = sin(a);
  q = vec3(ca * q.x + sa * q.z, q.y, -sa * q.x + ca * q.z);
  float cb = cos(b);
  float sb = sin(b);
  q = vec3(q.x, cb * q.y - sb * q.z, sb * q.y + cb * q.z);
  float z = q.z + 3.2;
  vec2 s = q.xy / z * 2.2;
  s.x /= aspect;
  s += vec2(0.45, -0.1);
  gl_Position = vec4(s, 0.0, 1.0);
  gl_PointSize = (2.0 + 2.5 * r + bass * 3.0) * (3.0 / z) * res.y / 700.0;
  v = 0.35 + 0.65 * (q.z * 0.5 + 0.5);
}
`;
  const FS = `
precision mediump float;
uniform vec3 col;
varying float v;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float m = smoothstep(0.5, 0.0, length(d));
  gl_FragColor = vec4(col * v * m, m * v);
}
`;

  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  };
  const pr = gl.createProgram();
  gl.attachShader(pr, shader(gl.VERTEX_SHADER, VS));
  gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(pr);
  gl.useProgram(pr);

  const N = 2200;
  const pos = new Float32Array(N * 3);
  const rnd = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N;
    const rad = Math.sqrt(1 - y * y);
    const th = i * 2.399963;
    pos[i * 3] = Math.cos(th) * rad;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = Math.sin(th) * rad;
    rnd[i] = Math.random();
  }
  const bind = (name, data, size) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const l = gl.getAttribLocation(pr, name);
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0);
  };
  bind('p', pos, 3);
  bind('r', rnd, 1);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const loc = {};
  ['t', 'bass', 'lvl', 'aspect', 'res', 'col'].forEach((n) => (loc[n] = gl.getUniformLocation(pr, n)));

  let tl = 0;
  let tb = 0;
  let lvl = 0;
  let bass = 0;
  let last = 0;
  let col = [0.6, 0.5, 1.0];

  const frame = (ts) => {
    requestAnimationFrame(frame);
    const on = S.settings.fx !== false && !document.hidden;
    cv.style.display = on ? 'block' : 'none';
    if (!on || ts - last < 33) return;
    last = ts;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
      gl.viewport(0, 0, w, h);
    }
    lvl += (tl - lvl) * 0.3;
    bass += (tb - bass) * 0.35;
    gl.uniform1f(loc.t, ts / 1000);
    gl.uniform1f(loc.bass, bass);
    gl.uniform1f(loc.lvl, lvl);
    gl.uniform1f(loc.aspect, w / h);
    gl.uniform2f(loc.res, w, h);
    gl.uniform3f(loc.col, col[0], col[1], col[2]);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, N);
  };
  requestAnimationFrame(frame);

  let busy = false;
  setInterval(() => {
    if (busy || S.settings.fx === false || document.hidden) return;
    busy = true;
    invoke('get_levels')
      .then((v) => {
        tl = playing ? Math.min(1, v[0] * 4) : 0;
        tb = playing ? Math.min(1, v[1] * 6) : 0;
      })
      .catch(() => {})
      .finally(() => { busy = false; });
  }, 40);

  const aside = document.querySelector('aside');
  const tg = document.createElement('button');
  tg.className = 'fxbtn';
  const sync = () => { tg.textContent = '3D-фон: ' + (S.settings.fx !== false ? 'вкл' : 'выкл'); };
  tg.onclick = () => {
    S.settings.fx = S.settings.fx === false;
    sync();
    saveSoon();
  };
  aside.append(tg);
  sync();

  setInterval(() => {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    const m = /^#([0-9a-f]{6})$/i.exec(v);
    if (m) {
      const n = parseInt(m[1], 16);
      const r = ((n >> 16) & 255) / 255;
      const g = ((n >> 8) & 255) / 255;
      const b = (n & 255) / 255;
      col = [r * 0.75 + 0.25, g * 0.75 + 0.25, b * 0.75 + 0.25];
    }
    sync();
  }, 500);
})();
