(() => {
  const mk = (id) => { const c = document.createElement('canvas'); c.id = id; return c; };
  const aur = mk('aurora');
  const cv = mk('scene');
  document.body.prepend(aur);
  document.getElementById('ambient').after(cv);
  const css = document.createElement('style');
  css.textContent = '#aurora,#scene{position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none}#aurora{opacity:.95}#scene{opacity:.7}';
  document.head.append(css);
  window.LV = { lvl: 0, bass: 0 };

  const sh = (gl, type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = (gl, vs, fs) => {
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    return p;
  };

  const AVS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}';
  const AFS = `
precision highp float;
uniform vec2 res;
uniform float t;
uniform float bass;
uniform float lvl;
uniform vec3 c1;
uniform vec3 c2;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p = p * 2.02 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}
void main() {
  vec2 uv = gl_FragCoord.xy / res;
  vec2 p = (gl_FragCoord.xy - 0.5 * res) / res.y;
  float tt = t * 0.05 + bass * 0.15;
  vec2 q = vec2(fbm(p * 1.6 + tt), fbm(p * 1.6 + vec2(5.2, 1.3) - tt));
  vec2 r = vec2(fbm(p * 1.6 + 3.0 * q + vec2(1.7, 9.2) + tt * 1.5), fbm(p * 1.6 + 3.0 * q + vec2(8.3, 2.8) - tt * 1.2));
  float f = fbm(p * 1.4 + 3.5 * r);
  vec3 col = mix(c1, c2, clamp(f * f * 2.4, 0.0, 1.0));
  col = mix(col, vec3(0.015, 0.015, 0.03), clamp(length(q) * 0.85, 0.0, 1.0));
  col += c1 * pow(max(f - 0.45, 0.0), 2.0) * 2.2 * (0.6 + lvl);
  vec2 ctr = vec2(0.45, 0.05);
  float glow = smoothstep(1.0, 0.0, length(p - ctr)) * (0.30 + 0.9 * bass);
  col += glow * c1 * 0.55;
  float d = length(p - ctr);
  float ring = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float rr = fract(t * 0.1 + fi / 3.0);
    ring += smoothstep(0.014, 0.0, abs(d - rr * 1.0)) * (1.0 - rr) * (0.12 + lvl * 0.9);
  }
  col += ring * c2;
  float vig = smoothstep(1.25, 0.15, length(uv - 0.5));
  col *= vig * 0.6 * (0.7 + 0.55 * uv.y);
  col += (hash(gl_FragCoord.xy + fract(t)) - 0.5) * 0.03;
  gl_FragColor = vec4(col, 1.0);
}
`;

  const PVS = `
attribute vec3 p;
attribute float r;
uniform float t;
uniform float bass;
uniform float lvl;
uniform float aspect;
uniform vec2 res;
varying float v;
varying float k;
void main() {
  float ring = step(1.5, length(p));
  float a = t * 0.15;
  float b = t * 0.1;
  vec3 q = p * (1.0 + (1.0 - ring) * (bass * 0.35 + 0.08 * sin(t * 0.8 + p.y * 4.0 + r * 6.0) + lvl * 0.2 * sin(p.x * 8.0 + t * 3.0)) + ring * bass * 0.12);
  float ca = cos(a);
  float sa = sin(a);
  q = vec3(ca * q.x + sa * q.z, q.y, -sa * q.x + ca * q.z);
  float cb = cos(b);
  float sb = sin(b);
  q = vec3(q.x, cb * q.y - sb * q.z, sb * q.y + cb * q.z);
  float z = q.z + 3.2;
  vec2 s = q.xy / z * 2.2;
  s.x /= aspect;
  s += vec2(0.5, -0.15);
  gl_Position = vec4(s, 0.0, 1.0);
  gl_PointSize = (2.0 + 2.5 * r + bass * 3.0) * (3.0 / z) * res.y / 700.0;
  v = 0.35 + 0.65 * (q.z * 0.5 + 0.5);
  k = r;
}
`;
  const PFS = `
precision mediump float;
uniform vec3 col;
uniform vec3 col2;
varying float v;
varying float k;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float l = length(d);
  float m = smoothstep(0.5, 0.0, l);
  float core = smoothstep(0.16, 0.0, l);
  vec3 c = mix(col, col2, k);
  gl_FragColor = vec4(c * v * m + vec3(core * 0.5 * v), m * v);
}
`;

  const ga = aur.getContext('webgl', { alpha: false, antialias: false });
  const locA = {};
  if (ga) {
    const pa = prog(ga, AVS, AFS);
    ga.useProgram(pa);
    const b = ga.createBuffer();
    ga.bindBuffer(ga.ARRAY_BUFFER, b);
    ga.bufferData(ga.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), ga.STATIC_DRAW);
    const l = ga.getAttribLocation(pa, 'a');
    ga.enableVertexAttribArray(l);
    ga.vertexAttribPointer(l, 2, ga.FLOAT, false, 0, 0);
    ['res', 't', 'bass', 'lvl', 'c1', 'c2'].forEach((n) => (locA[n] = ga.getUniformLocation(pa, n)));
  }

  const gp = cv.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
  const locP = {};
  const NS = 4200;
  const NR = 1400;
  const N = NS + NR;
  if (gp) {
    const pp = prog(gp, PVS, PFS);
    gp.useProgram(pp);
    const pos = new Float32Array(N * 3);
    const rnd = new Float32Array(N);
    for (let i = 0; i < NS; i++) {
      const y = 1 - (2 * (i + 0.5)) / NS;
      const rad = Math.sqrt(1 - y * y);
      const th = i * 2.399963;
      pos[i * 3] = Math.cos(th) * rad;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = Math.sin(th) * rad;
      rnd[i] = Math.random();
    }
    for (let i = 0; i < NR; i++) {
      const th = Math.random() * Math.PI * 2;
      const rad = 1.55 + Math.random() * 0.3;
      const j = NS + i;
      pos[j * 3] = Math.cos(th) * rad;
      pos[j * 3 + 1] = (Math.random() - 0.5) * 0.05;
      pos[j * 3 + 2] = Math.sin(th) * rad;
      rnd[j] = Math.random();
    }
    const bind = (name, data, size) => {
      const b = gp.createBuffer();
      gp.bindBuffer(gp.ARRAY_BUFFER, b);
      gp.bufferData(gp.ARRAY_BUFFER, data, gp.STATIC_DRAW);
      const l = gp.getAttribLocation(pp, name);
      gp.enableVertexAttribArray(l);
      gp.vertexAttribPointer(l, size, gp.FLOAT, false, 0, 0);
    };
    bind('p', pos, 3);
    bind('r', rnd, 1);
    gp.enable(gp.BLEND);
    gp.blendFunc(gp.ONE, gp.ONE_MINUS_SRC_ALPHA);
    ['t', 'bass', 'lvl', 'aspect', 'res', 'col', 'col2'].forEach((n) => (locP[n] = gp.getUniformLocation(pp, n)));
  }

  let tl = 0;
  let tb = 0;
  let lvl = 0;
  let bass = 0;
  let last = 0;
  let c1 = [0.31, 0.82, 0.77];
  let c2 = [1.0, 0.54, 0.45];

  const drawAurora = (ts) => {
    if (!ga || S.settings.aurora === false) { aur.style.display = 'none'; return; }
    aur.style.display = 'block';
    const q = S.settings.fxq || 0.5;
    const w = Math.max(2, Math.floor(aur.clientWidth * q));
    const h = Math.max(2, Math.floor(aur.clientHeight * q));
    if (aur.width !== w || aur.height !== h) { aur.width = w; aur.height = h; ga.viewport(0, 0, w, h); }
    ga.uniform2f(locA.res, w, h);
    ga.uniform1f(locA.t, ts / 1000);
    ga.uniform1f(locA.bass, bass);
    ga.uniform1f(locA.lvl, lvl);
    ga.uniform3f(locA.c1, c1[0], c1[1], c1[2]);
    ga.uniform3f(locA.c2, c2[0], c2[1], c2[2]);
    ga.drawArrays(ga.TRIANGLES, 0, 3);
  };
  const drawPoints = (ts) => {
    if (!gp || S.settings.fx === false) { cv.style.display = 'none'; return; }
    cv.style.display = 'block';
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gp.viewport(0, 0, w, h); }
    gp.uniform1f(locP.t, ts / 1000);
    gp.uniform1f(locP.bass, bass);
    gp.uniform1f(locP.lvl, lvl);
    gp.uniform1f(locP.aspect, w / h);
    gp.uniform2f(locP.res, w, h);
    gp.uniform3f(locP.col, c1[0] * 0.7 + 0.3, c1[1] * 0.7 + 0.3, c1[2] * 0.7 + 0.3);
    gp.uniform3f(locP.col2, c2[0] * 0.7 + 0.3, c2[1] * 0.7 + 0.3, c2[2] * 0.7 + 0.3);
    gp.clearColor(0, 0, 0, 0);
    gp.clear(gp.COLOR_BUFFER_BIT);
    gp.drawArrays(gp.POINTS, 0, N);
  };

  const frame = (ts) => {
    requestAnimationFrame(frame);
    if (document.hidden || ts - last < 33) return;
    last = ts;
    lvl += (tl - lvl) * 0.3;
    bass += (tb - bass) * 0.35;
    window.LV.lvl = lvl;
    window.LV.bass = bass;
    drawAurora(ts);
    drawPoints(ts);
  };
  requestAnimationFrame(frame);

  let busy = false;
  setInterval(() => {
    if (document.hidden) return;
    if (!playing) { tl = 0; tb = 0; return; }
    if (busy) return;
    busy = true;
    invoke('get_levels')
      .then((v) => { tl = Math.min(1, v[0] * 4); tb = Math.min(1, v[1] * 6); })
      .catch(() => {})
      .finally(() => { busy = false; });
  }, 40);

  const hex = (v) => {
    const m = /^#([0-9a-f]{6})$/i.exec(v);
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };
  setInterval(() => {
    const cs = getComputedStyle(document.documentElement);
    const a = hex(cs.getPropertyValue('--accent').trim());
    const b = hex(cs.getPropertyValue('--accent2').trim());
    if (a) c1 = a;
    if (b) c2 = b;
  }, 500);
})();
