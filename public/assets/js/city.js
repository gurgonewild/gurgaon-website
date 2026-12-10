/* Gurgonewild city engine.
   A procedural Millennium City drawn with raw WebGL: glass towers in Cyber City, condo towers on Golf Course Road,
   low-rise Old Gurgaon, the Rapid Metro loop, NH-48 traffic, cranes, planes on approach to IGI and a sky that
   follows the hour. No libraries.
   GWCity.create(canvas, {quality}) returns an object with setHour, setCamera, setPointer, wake, frame and destroy. */
(function () {
  "use strict";

  // ------------------------------------------------------------------ helpers
  function mulberry(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }
  function lookAt(e, t, up) {
    const z = norm(sub(e, t)), x = norm(cross(up, z)), y = cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
  }
  function mul4(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
    return o;
  }

  // ------------------------------------------------------------------ the day, as colour keyframes
  // hour, sky top, horizon, fog, glow colour, glow amount, ambient, sun colour, night 0..1, share of windows lit, fog density
  const KEYS = [
    [0, "#04051a", "#211538", "#1c1533", "#ff7a2f", 0.36, "#161a33", "#000000", 1.0, 0.5, 0.00058],
    [4.6, "#05071c", "#22183a", "#1f1836", "#ff7a2f", 0.30, "#161a33", "#000000", 1.0, 0.46, 0.00062],
    [5.6, "#111c48", "#74426a", "#55395d", "#ff6f78", 0.48, "#363a5c", "#000000", 0.86, 0.40, 0.00070],
    [6.4, "#3658a8", "#ffae80", "#d89d8a", "#ff9a52", 0.58, "#62668a", "#ffb37a", 0.36, 0.22, 0.00080],
    [7.6, "#5a8fd8", "#f0d6ba", "#dccdbe", "#ffd39a", 0.22, "#9aa0b3", "#ffe2b8", 0.06, 0.08, 0.00084],
    [10, "#69a4e8", "#e7dfd0", "#dbd4c8", "#ffffff", 0.0, "#b3b7c0", "#fff2da", 0.0, 0.05, 0.00068],
    [13, "#5c9eeb", "#eae3d5", "#ded8cd", "#ffffff", 0.0, "#b9bdc4", "#fff9ee", 0.0, 0.04, 0.00060],
    [16, "#6a9be2", "#f1dcbf", "#e3d1ba", "#ffd9a0", 0.12, "#b0aeb0", "#ffe7c4", 0.0, 0.06, 0.00064],
    [17.6, "#6276bf", "#ffa062", "#e9a682", "#ff8a3d", 0.58, "#998590", "#ffa462", 0.12, 0.16, 0.00070],
    [18.4, "#393d8c", "#ff6d6f", "#b0617f", "#ff5f7a", 0.62, "#65547a", "#ff5c3e", 0.45, 0.34, 0.00068],
    [19.3, "#191c50", "#6d3b6f", "#452e58", "#c55fd0", 0.42, "#262848", "#000000", 0.86, 0.56, 0.00064],
    [21, "#0a0b2a", "#2c1d48", "#291c45", "#ff7a2f", 0.34, "#181c38", "#000000", 1.0, 0.56, 0.00058],
    [23, "#06071d", "#241738", "#221636", "#ff7a2f", 0.36, "#161a33", "#000000", 1.0, 0.52, 0.00058],
    [24, "#04051a", "#211538", "#1c1533", "#ff7a2f", 0.36, "#161a33", "#000000", 1.0, 0.5, 0.00058]
  ].map((k) => ({ h: k[0], top: hex(k[1]), hor: hex(k[2]), fog: hex(k[3]), glow: hex(k[4]), glowA: k[5], amb: hex(k[6]), sun: hex(k[7]), night: k[8], lit: k[9], fogD: k[10] }));

  function lightAt(hour) {
    const h = ((hour % 24) + 24) % 24;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const t = clamp((h - a.h) / (b.h - a.h), 0, 1);
    const s = t * t * (3 - 2 * t);
    const mix3 = (p, q) => [lerp(p[0], q[0], s), lerp(p[1], q[1], s), lerp(p[2], q[2], s)];
    const L = { top: mix3(a.top, b.top), hor: mix3(a.hor, b.hor), fog: mix3(a.fog, b.fog), glow: mix3(a.glow, b.glow), glowA: lerp(a.glowA, b.glowA, s),
      amb: mix3(a.amb, b.amb), sunCol: mix3(a.sun, b.sun), night: lerp(a.night, b.night, s), lit: lerp(a.lit, b.lit, s), fogD: lerp(a.fogD, b.fogD, s) };
    // sun: rises in the east (+x) around 6:10, sets in the west (-x) around 18:25, stays a little to the south (+z)
    const rise = 6.1, set = 18.45, d = (h - rise) / (set - rise);
    const az = Math.PI * d;
    const el = Math.sin(Math.PI * clamp(d, -0.15, 1.15)) * 0.95;
    L.sun = norm([Math.cos(az), Math.max(el, -0.35), 0.45 + 0.15 * Math.sin(az)]);
    L.moon = norm([0.3, 0.2, -0.93]);
    return L;
  }

  // ------------------------------------------------------------------ shaders
  const PREC = "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n";
  const HASH = "float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}\n";

  const VS_SOLID = `
attribute vec3 aPos; attribute vec3 aNor;
attribute vec4 aI0; attribute vec4 aI1; attribute float aSeed;
uniform mat4 uVP;
varying vec3 vW; varying vec3 vN; varying vec3 vL; varying vec3 vS; varying float vT; varying float vSeed;
void main(){
  vec3 p = aPos * aI1.xyz;
  float c = cos(aI0.w), s = sin(aI0.w);
  vec3 w = vec3(c*p.x - s*p.z, p.y, s*p.x + c*p.z) + aI0.xyz;
  vN = vec3(c*aNor.x - s*aNor.z, aNor.y, s*aNor.x + c*aNor.z);
  vW = w; vL = aPos; vS = aI1.xyz; vT = aI1.w; vSeed = aSeed;
  gl_Position = uVP * vec4(w, 1.0);
}`;

  const FS_SOLID = `#extension GL_OES_standard_derivatives : enable
${PREC}${HASH}
varying vec3 vW; varying vec3 vN; varying vec3 vL; varying vec3 vS; varying float vT; varying float vSeed;
uniform vec3 uCam; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uAmb; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uFog;
uniform float uFogD; uniform float uNight; uniform float uLit; uniform float uTime; uniform float uWake; uniform vec2 uWakeC; uniform float uShape;
void main(){
  float sd = floor(vSeed + 0.5);
  vec3 N = normalize(vN);
  vec3 V = normalize(uCam - vW);
  float side = 1.0 - step(0.6, abs(N.y));
  float u;
  if (uShape > 1.5) { u = (atan(vL.z, vL.x) + 3.14159) * 0.5 * vS.x; }
  else { float xf = step(0.4999, abs(vL.x)); u = mix((vL.x + 0.5) * vS.x, (vL.z + 0.5) * vS.z, xf); }
  float yw = vL.y * vS.y;
  float t = vT;
  float fh = 3.4, cw = 2.6, wx = 0.6, wy = 0.58, glass = 0.0, warm = 0.5;
  vec3 base = vec3(0.62, 0.6, 0.56);
  if (t < 0.5)      { fh = 4.0; cw = 1.6; wx = 0.88; wy = 0.74; glass = 0.85; base = vec3(0.18, 0.34, 0.40); warm = 0.15; }
  else if (t < 1.5) { fh = 4.0; cw = 1.8; wx = 0.9;  wy = 0.76; glass = 0.92; base = vec3(0.12, 0.14, 0.19); warm = 0.3; }
  else if (t < 2.5) { fh = 3.1; cw = 3.3; wx = 0.48; wy = 0.55; glass = 0.28; base = vec3(0.87, 0.84, 0.77); warm = 0.8; }
  else if (t < 3.5) { fh = 3.3; cw = 4.2; wx = 0.38; wy = 0.5;  glass = 0.1;  base = vec3(0.80, 0.64, 0.50); warm = 0.95; }
  else if (t < 4.5) { wx = 0.0; base = vec3(0.62, 0.6, 0.57); }
  else if (t < 5.5) { wx = 0.0; base = vec3(0.55, 0.55, 0.53); }
  else if (t < 6.5) { fh = 3.8; cw = 2.0; wx = 0.72; wy = 0.42; glass = 0.45; base = vec3(0.9, 0.92, 0.95); warm = 0.1; }
  else              { wx = 0.0; base = vec3(0.24, 0.28, 0.21); }
  if (uShape > 0.5 && uShape < 1.5) { wx = 0.0; glass = glass > 0.5 ? 0.95 : 0.0; }
  float pick = h1(vec2(sd, 2.3));
  if (t > 1.5 && t < 2.5) { base = pick < 0.35 ? vec3(0.9, 0.88, 0.83) : pick < 0.55 ? vec3(0.82, 0.55, 0.42) : pick < 0.75 ? vec3(0.62, 0.64, 0.67) : vec3(0.86, 0.76, 0.6); }
  if (t > 2.5 && t < 3.5) { base = pick < 0.3 ? vec3(0.86, 0.72, 0.56) : pick < 0.55 ? vec3(0.78, 0.5, 0.42) : pick < 0.8 ? vec3(0.9, 0.84, 0.7) : vec3(0.65, 0.6, 0.55); }
  if (t < 0.5 && pick > 0.6) base = vec3(0.3, 0.42, 0.5);
  base *= 0.86 + 0.28 * h1(vec2(sd, 7.1));

  vec2 g = vec2(u / cw, (yw - 0.6) / fh);
  vec2 cell = floor(g), f = fract(g);
  vec2 fw = fwidth(g);
  vec2 aa = clamp(fw * 1.2, 0.002, 0.5);
  float mx = smoothstep(0.5 - wx * 0.5 - aa.x, 0.5 - wx * 0.5 + aa.x, f.x) * (1.0 - smoothstep(0.5 + wx * 0.5 - aa.x, 0.5 + wx * 0.5 + aa.x, f.x));
  float my = smoothstep(0.5 - wy * 0.5 - aa.y, 0.5 - wy * 0.5 + aa.y, f.y) * (1.0 - smoothstep(0.5 + wy * 0.5 - aa.y, 0.5 + wy * 0.5 + aa.y, f.y));
  float hasWin = step(0.01, wx) * side * step(1.0, cell.y + 1.0);
  float far = clamp(max(fw.x, fw.y) * 1.4 - 0.25, 0.0, 1.0);
  float win = mix(mx * my, wx * wy, far) * hasWin;

  float blockW = t < 1.5 ? 5.0 : 1.0;
  float r = h1(vec2(floor(cell.x / blockW) + sd * 13.1, cell.y + sd * 7.3));
  float floorOn = step(h1(vec2(cell.y * 1.3, sd * 3.7)), 0.45 + 0.55 * uLit);
  float lit = step(r, uLit * (t > 2.5 && t < 3.5 ? 0.85 : 1.0)) * floorOn;
  if (t > 5.5 && t < 6.5) lit = 1.0;
  float wake = 1.0 - smoothstep(uWake - 140.0, uWake, length(vW.xz - uWakeC));
  lit *= wake;
  float tv = step(0.988, h1(cell + sd)) * (0.55 + 0.45 * sin(uTime * 6.0 + r * 40.0));
  float hc = h1(cell * 1.7 + sd);
  vec3 cool = mix(vec3(0.72, 0.86, 1.0), vec3(0.98, 0.95, 0.86), step(0.55, hc));
  vec3 warmC = mix(vec3(1.0, 0.70, 0.36), vec3(1.0, 0.86, 0.62), hc);
  vec3 lc = mix(cool, warmC, warm);
  if (hc > 0.97 && t < 1.5) lc = vec3(0.45, 1.0, 0.92);
  lc *= 0.5 + 0.7 * h1(cell * 3.1 + sd);

  float dif = max(dot(N, uSun), 0.0);
  float ao = mix(0.55, 1.0, smoothstep(0.0, 22.0, yw));
  vec3 col = base * (uAmb * (0.72 + 0.28 * N.y) + uSunCol * dif * 1.25) * ao;
  vec3 R = reflect(-V, N);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 refl = mix(uHor, uTop, clamp(R.y * 1.6 + 0.12, 0.0, 1.0));
  float spec = pow(max(dot(R, uSun), 0.0), 70.0);
  float gw = glass * mix(win, 0.85, step(0.01, glass) * (1.0 - step(0.01, wx)));
  col = mix(col, refl * (0.42 + 0.58 * fres) + uSunCol * spec * 1.6, gw * (0.6 + 0.4 * (1.0 - far)));
  vec3 darkWin = mix(vec3(0.07, 0.09, 0.12), refl * 0.55, 0.45);
  col = mix(col, darkWin * (uAmb + uSunCol * 0.3), win * (1.0 - glass) * 0.8 * (1.0 - uNight * 0.6));
  if (t > 5.5 && t < 6.5) { float stripe = step(0.18, vL.y) * step(vL.y, 0.32); col = mix(col, vec3(0.12, 0.28, 0.85) * (uAmb + uSunCol), stripe); }
  // LED facade lighting: some glass towers trace their corners and crowns in colour after dark
  float faceW = mix(vS.x, vS.z, step(0.4999, abs(vL.x)));
  float ed = min(u, faceW - u);
  float ledOn = step(0.62, h1(vec2(sd, 9.7))) * step(t, 1.5) * step(uShape, 0.5);
  vec3 ledC = mix(vec3(0.25, 0.85, 1.0), vec3(1.0, 0.3, 0.62), step(0.5, h1(vec2(sd, 4.4))));
  float edge = (1.0 - smoothstep(0.25, 1.1, ed)) * side + (1.0 - smoothstep(0.4, 1.6, vS.y - yw)) * side;
  col += ledC * edge * ledOn * uNight * 1.6;
  if (uShape > 0.5 && uShape < 1.5 && t < 1.5) col += ledC * uNight * 0.55 * (0.6 + 0.4 * sin(uTime * 1.3 + sd));
  float em = win * (lit + tv * 0.5) * uNight;
  col += lc * em * (1.45 - far * 0.45);
  if (N.y > 0.5) col = base * 0.5 * (uAmb + uSunCol * dif);
  if (t > 3.5 && t < 4.5 && side > 0.5) {
    float band = step(vS.y - 3.6, yw) * step(yw, vS.y - 1.2);
    vec3 neon = mix(vec3(1.0, 0.25, 0.55), vec3(0.2, 0.9, 1.0), step(0.5, h1(vec2(sd, 3.0))));
    col += neon * band * uNight * 1.4;
    col += vec3(1.0, 0.82, 0.55) * (1.0 - step(5.0, yw)) * uNight * 0.7;
  }
  float d = length(vW - uCam);
  float fogA = 1.0 - exp(-d * uFogD);
  fogA = max(fogA, (1.0 - exp(-d * uFogD * 2.2)) * (1.0 - smoothstep(0.0, 120.0, vW.y)) * 0.6);
  col = mix(col, uFog, clamp(fogA, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

  const VS_GROUND = `
attribute vec2 aPos; uniform mat4 uVP; varying vec3 vW;
void main(){ vW = vec3(aPos.x, 0.0, aPos.y); gl_Position = uVP * vec4(vW, 1.0); }`;

  const FS_GROUND = `#extension GL_OES_standard_derivatives : enable
${PREC}${HASH}
varying vec3 vW;
uniform vec3 uCam; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uAmb; uniform vec3 uFog; uniform float uFogD; uniform float uNight;
float lineMask(float x, float halfW){ float w = fwidth(x) * 1.5; return 1.0 - smoothstep(halfW - w, halfW + w, x); }
void main(){
  float rx = abs(mod(vW.x + 80.0, 160.0) - 80.0);
  float rz = abs(mod(vW.z + 80.0, 160.0) - 80.0);
  float road = max(lineMask(rx, 8.0), lineMask(rz, 8.0));
  float hw = lineMask(abs(vW.x), 28.0);
  road = max(road, hw);
  float golf = step(880.0, vW.x) * step(vW.x, 1320.0) * step(-720.0, vW.z) * step(vW.z, -120.0);
  vec3 land = mix(vec3(0.34, 0.32, 0.28), vec3(0.30, 0.29, 0.26), h1(floor(vW.xz / 40.0)));
  land = mix(land, vec3(0.20, 0.36, 0.18), golf);
  vec3 asphalt = vec3(0.13, 0.13, 0.145);
  vec3 col = mix(land, asphalt, road * (1.0 - golf));
  float dash = lineMask(abs(abs(vW.x) - 12.0), 0.35) * step(0.5, fract(vW.z / 14.0)) * hw;
  col = mix(col, vec3(0.75), dash * 0.6);
  col *= (uAmb * 1.05 + uSunCol * max(uSun.y, 0.0) * 0.85);
  float edge = lineMask(abs(abs(vW.x) - 26.0), 4.0) * hw + lineMask(abs(rx - 6.5), 2.0) * 0.5 + lineMask(abs(rz - 6.5), 2.0) * 0.5;
  col += vec3(1.0, 0.55, 0.22) * (road * 0.08 + edge * 0.16) * uNight;
  float d = length(vW - uCam);
  col = mix(col, uFog, clamp(1.0 - exp(-d * uFogD * 1.25), 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

  const VS_SKY = `
attribute vec2 aPos; varying vec2 vP;
void main(){ vP = aPos; gl_Position = vec4(aPos, 0.9999, 1.0); }`;

  const FS_SKY = `${PREC}${HASH}
varying vec2 vP;
uniform vec3 uRight; uniform vec3 uUp; uniform vec3 uFwd; uniform float uTan; uniform float uAspect;
uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uFog; uniform vec3 uGlow; uniform float uGlowA;
uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uMoon; uniform float uNight; uniform float uTime;
void main(){
  vec3 d = normalize(uFwd + vP.x * uRight * uTan * uAspect + vP.y * uUp * uTan);
  float t = d.y;
  vec3 sky = mix(uHor, uTop, smoothstep(0.0, 0.6, t));
  sky += uGlow * exp(-max(t, 0.0) * 8.0) * uGlowA;
  float sd = max(dot(d, uSun), 0.0);
  float up = smoothstep(-0.12, 0.02, uSun.y);
  sky += uSunCol * (smoothstep(0.9993, 0.99965, sd) * 3.0 + pow(sd, 14.0) * 0.32 + pow(sd, 3.0) * 0.06) * up;
  float md = max(dot(d, uMoon), 0.0);
  float disc = smoothstep(0.99955, 0.99972, md);
  float crater = h1(floor((d.xy - uMoon.xy) * 900.0)) * 0.12;
  sky += vec3(0.96, 0.94, 0.86) * (disc * (0.95 - crater) + pow(md, 260.0) * 0.18 + pow(md, 30.0) * 0.05) * uNight;
  vec2 sp = vec2(atan(d.z, d.x) * 90.0, asin(clamp(d.y, -1.0, 1.0)) * 90.0);
  vec2 sc = floor(sp);
  float sr = h1(sc);
  float star = step(0.985, sr) * (1.0 - smoothstep(0.08, 0.38, length(fract(sp) - 0.5)));
  star *= (0.55 + 0.45 * sin(uTime * (1.5 + sr * 3.0) + sr * 90.0)) * smoothstep(0.55, 0.95, uNight) * smoothstep(0.04, 0.28, t);
  sky += vec3(1.0, 0.97, 0.9) * star * (0.5 + 1.5 * h1(sc + 3.1));
  sky = mix(uFog, sky, smoothstep(-0.03, 0.05, t));
  gl_FragColor = vec4(sky, 1.0);
}`;

  const VS_PTS = `
attribute vec3 aA; attribute vec3 aB; attribute vec4 aC; attribute vec4 aP;
uniform mat4 uVP; uniform float uTime; uniform float uTraffic; uniform float uFocal; uniform float uNight; uniform float uScale;
varying vec3 vC; varying float vA;
void main(){
  vec3 p = aA;
  if (aP.y > 0.0) { float tt = aP.y > 900.0 ? uTraffic : uTime; float per = aP.y > 900.0 ? aP.y - 1000.0 : aP.y; p = mix(aA, aB, fract(aP.z + tt / per)); }
  vec4 c = uVP * vec4(p, 1.0);
  gl_Position = c;
  float sz = aP.x * uFocal / max(c.w, 1.0) * uScale;
  gl_PointSize = clamp(sz, 1.2, 64.0);
  float blink = aP.w > 0.0 ? step(0.6, fract(uTime * aP.w + aP.z * 7.0)) : 1.0;
  float always = step(aC.w, 0.0);
  float vis = mix(uNight, 1.0, always);
  float tiny = clamp(sz / 2.0, 0.25, 1.0);
  vA = abs(aC.w) * blink * vis * tiny;
  vC = aC.rgb;
}`;

  const FS_PTS = `${PREC}
varying vec3 vC; varying float vA;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float r2 = dot(q, q) * 4.0;
  float a = exp(-r2 * 3.2) + exp(-r2 * 18.0) * 0.8;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vC * a * vA, 1.0);
}`;

  // ------------------------------------------------------------------ geometry
  function cubeGeo() {
    const P = [], N = [], I = [];
    const faces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    faces.forEach((n, fi) => {
      const a = n[0] !== 0 ? 0 : n[1] !== 0 ? 1 : 2;
      const u = (a + 1) % 3, v = (a + 2) % 3;
      for (let k = 0; k < 4; k++) {
        const p = [0, 0, 0];
        p[a] = n[a] * 0.5;
        p[u] = (k === 1 || k === 2) ? 0.5 : -0.5;
        p[v] = (k >= 2) ? 0.5 : -0.5;
        P.push(p[0], p[1] + 0.5, p[2]); N.push(n[0], n[1], n[2]);
      }
      const b = fi * 4;
      const flip = (n[0] + n[1] + n[2]) < 0;
      if (!flip) I.push(b, b + 1, b + 2, b, b + 2, b + 3); else I.push(b, b + 2, b + 1, b, b + 3, b + 2);
    });
    return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint16Array(I) };
  }
  function pyramidGeo() {
    const P = [], N = [], I = [];
    const c = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    for (let i = 0; i < 4; i++) {
      const a = c[i], b = c[(i + 1) % 4];
      const pa = [a[0], 0, a[1]], pb = [b[0], 0, b[1]], top = [0, 1, 0];
      const n = norm(cross(sub(top, pa), sub(pb, pa)));
      const nn = n[1] < 0 ? [-n[0], -n[1], -n[2]] : n;
      const k = P.length / 3;
      P.push(...pa, ...pb, ...top); N.push(...nn, ...nn, ...nn);
      I.push(k, k + 2, k + 1);
    }
    return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint16Array(I) };
  }
  function cylGeo(seg) {
    const P = [], N = [], I = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, x = Math.cos(a) * 0.5, z = Math.sin(a) * 0.5;
      P.push(x, 0, z, x, 1, z); N.push(x * 2, 0, z * 2, x * 2, 0, z * 2);
    }
    for (let i = 0; i < seg; i++) { const k = i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const c = P.length / 3; P.push(0, 1, 0); N.push(0, 1, 0);
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; P.push(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5); N.push(0, 1, 0); }
    for (let i = 0; i < seg; i++) I.push(c, c + 2 + i, c + 1 + i);
    return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint16Array(I) };
  }

  // ------------------------------------------------------------------ the city plan
  const LOOP_CORNERS = [[320, -320], [640, -320], [640, -960], [320, -960]];
  function loopPath() {
    // a rounded rectangle over the Cyber City roads, sampled densely, with arc length
    const r = 34, pts = [];
    for (let i = 0; i < 4; i++) {
      const c = LOOP_CORNERS[i], n = LOOP_CORNERS[(i + 1) % 4], p = LOOP_CORNERS[(i + 3) % 4];
      const din = norm([c[0] - p[0], 0, c[1] - p[1]]), dout = norm([n[0] - c[0], 0, n[1] - c[1]]);
      const a = [c[0] - din[0] * r, c[1] - din[2] * r], b = [c[0] + dout[0] * r, c[1] + dout[2] * r];
      for (let k = 0; k <= 8; k++) {
        const t = k / 8, m = 1 - t;
        pts.push([m * m * a[0] + 2 * m * t * c[0] + t * t * b[0], m * m * a[1] + 2 * m * t * c[1] + t * t * b[1]]);
      }
    }
    pts.push(pts[0]);
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, len, total: len[len.length - 1] };
  }
  function along(path, s) {
    s = ((s % path.total) + path.total) % path.total;
    let i = 1; while (path.len[i] < s) i++;
    const a = path.pts[i - 1], b = path.pts[i], t = (s - path.len[i - 1]) / (path.len[i] - path.len[i - 1] || 1);
    return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), yaw: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  }

  function plan(q) {
    const R = mulberry(20160412);
    const boxes = [], pyrs = [], cyls = [], pts = [], towers = [];
    const seed = () => Math.floor(R() * 1000);
    const box = (x, y, z, yaw, sx, sy, sz, type) => boxes.push(x, y, z, yaw, sx, sy, sz, type, seed());
    const light = (x, y, z, col, inten, size, opts) => {
      const o = opts || {};
      pts.push(x, y, z, o.bx ?? x, o.by ?? y, o.bz ?? z, col[0], col[1], col[2], o.always ? -inten : inten, size, o.period || 0, o.phase ?? R(), o.blink || 0);
    };
    const RED = [1, 0.16, 0.12], WARM = [1, 0.62, 0.26], WHITE = [1, 0.95, 0.86], TAIL = [1, 0.12, 0.08];
    const path = loopPath();
    const nearLoop = (x0, z0, x1, z1) => {
      for (let i = 0; i < path.pts.length; i += 2) {
        const p = path.pts[i];
        if (p[0] > x0 - 14 && p[0] < x1 + 14 && p[1] > z0 - 14 && p[1] < z1 + 14) return true;
      }
      return false;
    };
    const zoneOf = (cx, cz) => {
      if (cx > 120 && cx < 720 && cz > -1080 && cz < -240) return "cyber";
      if (cx > 760 && cx < 1700 && cz > -2100 && cz < 600) return "gcr";
      if (cx < -60 && cx > -740 && cz > -1460 && cz < -160) return "udyog";
      if (cx > -480 && cx < -40 && cz < -1460 && cz > -1820) return "ambience";
      if (cx <= -740) return "old";
      if (cz < -2000) return "far";
      return "mixed";
    };
    const S = 160;
    const keep = (p) => R() < p * (q < 0.8 ? 0.62 : 1);
    for (let bx = -2080; bx < 2080; bx += S) {
      for (let bz = -2880; bz < 960; bz += S) {
        const cx = bx + S / 2, cz = bz + S / 2;
        if (cx > 880 && cx < 1320 && cz > -720 && cz < -120) continue; // golf course
        let x0 = bx + 9, x1 = bx + S - 9;
        const z0 = bz + 9, z1 = bz + S - 9;
        if (bx === 0) x0 = 34;
        if (bx + S === 0) x1 = -34;
        const dist = Math.hypot(cx, cz + 600);
        const z = zoneOf(cx, cz);
        if (z === "ambience") {
          if (bx === -160) {
            box(cx + 6, 0, cz, 0, 120, 26, 120, 4);
            box(cx + 20, 26, cz - 20, 0, 26, 48, 30, 0);
          } else if (bx === -320) {
            box(cx, 0, cz, 0, 130, 24, 118, 4);
            box(cx - 20, 24, cz + 14, 0, 34, 62, 30, 2);
          }
          continue;
        }
        let n = 2, prob = 0.85, hmin = 20, hmax = 60, types = [2, 3], fmin = 26, fmax = 50;
        if (z === "cyber") { n = 2; prob = 0.9; hmin = 70; hmax = 168; types = [0, 0, 1]; fmin = 34; fmax = 58; }
        else if (z === "gcr") { n = 2; prob = 0.75; hmin = 60; hmax = 178; types = [2]; fmin = 22; fmax = 30; }
        else if (z === "udyog") { n = 2; prob = 0.85; hmin = 18; hmax = 58; types = [0, 1, 2, 4]; fmin = 34; fmax = 60; }
        else if (z === "old") { n = 4; prob = 0.9; hmin = 6; hmax = 20; types = [3]; fmin = 18; fmax = 30; }
        else if (z === "far") { n = 2; prob = 0.55; hmin = 10; hmax = 46; types = [3, 2]; fmin = 30; fmax = 52; }
        else { n = 3; prob = 0.78; hmin = 12; hmax = 62; types = [2, 3, 3]; fmin = 20; fmax = 40; }
        if (dist > 2600 && z !== "gcr") prob *= 0.6;
        const cwid = (x1 - x0) / n, cdep = (z1 - z0) / n;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
          if (!keep(prob)) continue;
          const px0 = x0 + i * cwid, pz0 = z0 + j * cdep;
          const fw = Math.min(cwid - 6, lerp(fmin, fmax, R())), fd = Math.min(cdep - 6, lerp(fmin, fmax, R()));
          const x = px0 + cwid / 2 + (R() - 0.5) * (cwid - fw - 6), zz = pz0 + cdep / 2 + (R() - 0.5) * (cdep - fd - 6);
          if (z === "cyber" && nearLoop(x - fw / 2, zz - fd / 2, x + fw / 2, zz + fd / 2)) continue;
          const type = types[Math.floor(R() * types.length)];
          let h = lerp(hmin, hmax, Math.pow(R(), z === "gcr" || z === "cyber" ? 0.8 : 1.6));
          if (type === 4) h = Math.min(h, 22);
          if (z === "cyber" && R() < 0.12) {
            const rad = Math.min(fw, fd);
            cyls.push(x, 0, zz, 0, rad, h, rad, 0, seed());
            towers.push([x, h, zz]);
            continue;
          }
          if (z === "cyber" && R() < 0.4) { box(x, 0, zz, 0, fw + 10, 9, fd + 10, 4); }
          box(x, 0, zz, 0, fw, h, fd, type);
          if ((z === "cyber" || z === "gcr") && R() < 0.22) {
            const ch = 10 + R() * 18;
            if (z === "cyber") pyrs.push(x, h, zz, 0, fw * 0.92, ch, fd * 0.92, type, seed());
            else box(x, h, zz, 0, fw * 0.55, 6 + R() * 6, fd * 0.55, 5);
            h += ch * 0.7;
          }
          if (z === "gcr" && R() < 0.5) box(x + (R() - 0.5) * 8, 0, zz + fd * 0.7, 0, fw * 1.4, 6, fd * 0.5, 3);
          if (h > 80) towers.push([x, h, zz]);
        }
      }
    }
    // the Aravalli ridge, a long low silhouette to the east and south-east
    const ridgeP = [], ridgeN = [], ridgeI = [];
    const SEG = 140;
    const hgt = (a) => 70 + 70 * (0.5 + 0.5 * Math.sin(a * 5.3 + 1.2)) + 55 * (0.5 + 0.5 * Math.sin(a * 13.7 + 0.4)) + 25 * Math.sin(a * 31.1) + 30 * Math.sin(a * 2.1);
    for (let i = 0; i <= SEG; i++) {
      const a = -1.45 + (i / SEG) * 2.9;
      const r = 3900 + 300 * Math.sin(a * 3.1);
      const x = Math.cos(a) * r + 300, z = Math.sin(a) * r - 300;
      const y = hgt(a);
      const nx = Math.cos(a), nz = Math.sin(a);
      ridgeP.push(x * 1.04, -40, z * 1.04, x, y, z);
      ridgeN.push(-nx, 0.6, -nz, -nx, 0.9, -nz);
      if (i < SEG) { const k = i * 2; ridgeI.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    // cranes on construction sites
    const craneSpots = [[980, -1180], [1420, 260], [-420, 420], [200, 380], [1180, -1620], [-980, -1120], [560, -1300], [1500, -820]];
    craneSpots.forEach((c, k) => {
      if (q < 0.8 && k % 2) return;
      const H = 70 + R() * 55, yaw = R() * Math.PI;
      box(c[0], 0, c[1], 0, 26, 14 + R() * 20, 26, 5);
      box(c[0], 0, c[1], 0, 2.4, H, 2.4, 5);
      box(c[0] + Math.cos(yaw) * 16, H, c[1] + Math.sin(yaw) * 16, yaw, 58, 2.2, 2.2, 5);
      box(c[0] - Math.cos(yaw) * 9, H - 1, c[1] - Math.sin(yaw) * 9, yaw, 12, 4, 3.4, 5);
      light(c[0], H + 4, c[1], RED, 2.2, 4.5, { always: true, blink: 0.9 });
      light(c[0] + Math.cos(yaw) * 44, H + 1.5, c[1] + Math.sin(yaw) * 44, RED, 1.6, 3.5, { always: true, blink: 0.9 });
    });
    // Rapid Metro viaduct, pillars and two stations
    const segs = [];
    for (let s = 0; s < path.total; s += 18) {
      const a = along(path, s), b = along(path, s + 18);
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, yaw = Math.atan2(b.z - a.z, b.x - a.x);
      box(mx, 10.2, mz, yaw, 19.5, 1.7, 9, 5);
      if (Math.round(s / 18) % 2 === 0) box(a.x, 0, a.z, 0, 2.6, 10.2, 2.6, 5);
      segs.push([a.x, a.z]);
    }
    [[480, -320, 0], [640, -640, Math.PI / 2], [480, -960, 0]].forEach((st) => {
      box(st[0], 11.9, st[1], st[2], 64, 6, 15, 4);
      light(st[0], 15, st[1], [0.4, 0.9, 1], 1.2, 30, {});
    });
    // street lights along NH-48, MG Road and Golf Course Road
    const step = q < 0.8 ? 64 : 42;
    for (let z = 900; z > -2700; z -= step) { light(-31, 9, z, WARM, 1.0, 7.5, {}); light(31, 9, z, WARM, 1.0, 7.5, {}); }
    for (let x = -1900; x < 1900; x += step) { if (Math.abs(x) > 40) { light(x, 8, -488, WARM, 0.8, 6.5, {}); light(x, 8, -472, WARM, 0.8, 6.5, {}); } }
    for (let z = 900; z > -2200; z -= step) { light(792, 8, z, WARM, 0.8, 6.5, {}); light(808, 8, z, WARM, 0.8, 6.5, {}); }
    // aviation lights on tall towers
    towers.forEach((t) => light(t[0], t[1] + 2, t[2], RED, 1.5, 3.4, { always: true, blink: 0.55 + R() * 0.5 }));
    // CyberHub glow inside the metro loop
    const NEON = [[1, 0.24, 0.56], [0.2, 0.9, 1], [1, 0.72, 0.18], [0.62, 0.38, 1]];
    for (let i = 0; i < (q < 0.8 ? 24 : 48); i++) {
      const a = R() * Math.PI * 2, r = 20 + R() * 70;
      light(480 + Math.cos(a) * r, 4 + R() * 12, -640 + Math.sin(a) * r, NEON[i % 4], 0.9 + R() * 0.6, 6 + R() * 10, {});
    }
    // Old Gurgaon market lights
    for (let i = 0; i < (q < 0.8 ? 160 : 360); i++) {
      light(-760 - R() * 1300, 3 + R() * 6, -900 + R() * 1800, R() < 0.8 ? WARM : [1, 0.85, 0.6], 0.6 + R() * 0.5, 3 + R() * 3, {});
    }
    // traffic: period > 900 means "drive on traffic time", so rush hour can slow it down
    const cars = [];
    const stream = (ax, az, bx2, bz2, lanes, spacing, speed, col, y) => {
      const len = Math.hypot(bx2 - ax, bz2 - az);
      lanes.forEach((off) => {
        const nx = -(bz2 - az) / len, nz = (bx2 - ax) / len;
        const count = Math.floor(len / spacing * (q < 0.8 ? 0.55 : 1));
        for (let i = 0; i < count; i++) {
          const ph = R(), sp = speed * (0.85 + R() * 0.3), period = len / sp;
          for (let k = 0; k < 3; k++) {
            const trail = k * 4 / len;
            cars.push(ax + nx * off, y, az + nz * off, bx2 + nx * off, y, bz2 + nz * off, col[0], col[1], col[2], (k ? 0.5 - k * 0.12 : 1.15) * (col === TAIL ? 0.9 : 1), k ? 3.2 : 4.2, 1000 + period, ph - trail, 0);
          }
        }
      });
    };
    stream(-6, 900, -6, -2800, [0, -5, -10, -15], 40, 24, TAIL, 1.2);   // northbound, away from the camera
    stream(6, -2800, 6, 900, [0, -5, -10, -15], 40, 24, WHITE, 1.2);    // southbound, towards the camera
    stream(796, 900, 796, -2200, [0, -4], 60, 17, TAIL, 1.1);
    stream(804, -2200, 804, 900, [0, -4], 60, 17, WHITE, 1.1);
    stream(-1900, -484, 1900, -484, [0, -4], 70, 15, TAIL, 1.1);
    stream(1900, -476, -1900, -476, [0, -4], 70, 15, WHITE, 1.1);
    stream(-1800, -1444, 1800, -1444, [0], 90, 14, WHITE, 1.1);
    // planes on approach to IGI, far to the north
    const plane = (ax, ay, az, bx2, by, bz, period, ph) => {
      const len = Math.hypot(bx2 - ax, bz - az), nx = -(bz - az) / len * 9, nz = (bx2 - ax) / len * 9;
      cars.push(ax + nx, ay, az + nz, bx2 + nx, by, bz + nz, 1, 0.15, 0.1, -1.3, 5, period, ph, 0);
      cars.push(ax - nx, ay, az - nz, bx2 - nx, by, bz - nz, 0.2, 1, 0.4, -1.3, 5, period, ph, 0);
      cars.push(ax, ay + 1, az, bx2, by + 1, bz, 1, 1, 1, -2.2, 7, period, ph, 1.3);
    };
    plane(2600, 520, -2600, -2600, 300, -1400, 52, 0.1);
    plane(-2400, 640, -3200, 2600, 560, -2400, 74, 0.55);
    return { boxes: new Float32Array(boxes), pyrs: new Float32Array(pyrs), cyls: new Float32Array(cyls), pts: new Float32Array(pts.concat(cars)), path, ridge: { P: new Float32Array(ridgeP), N: new Float32Array(ridgeN), I: new Uint16Array(ridgeI) } };
  }

  // ------------------------------------------------------------------ GL plumbing
  function compile(gl, vs, fs) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + "\n" + src.slice(0, 200)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS), u = {};
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
    const na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES), a = {};
    for (let i = 0; i < na; i++) { const info = gl.getActiveAttrib(p, i); a[info.name] = gl.getAttribLocation(p, info.name); }
    return { p, u, a };
  }
  function buf(gl, data, target) { const b = gl.createBuffer(); gl.bindBuffer(target || gl.ARRAY_BUFFER, b); gl.bufferData(target || gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }

  function create(canvas, opts) {
    opts = opts || {};
    const small = Math.min(innerWidth, innerHeight) < 700;
    const q = opts.quality || (small ? 0.6 : 1);
    let gl = null;
    try { gl = canvas.getContext("webgl", { antialias: !small, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: false }); } catch (e) { gl = null; }
    if (!gl) return { ok: false };
    const inst = gl.getExtension("ANGLE_instanced_arrays");
    const deriv = gl.getExtension("OES_standard_derivatives");
    if (!inst || !deriv) return { ok: false };

    let P;
    try {
      P = {
        solid: compile(gl, VS_SOLID, FS_SOLID),
        ground: compile(gl, VS_GROUND, FS_GROUND),
        sky: compile(gl, VS_SKY, FS_SKY),
        pts: compile(gl, VS_PTS, FS_PTS)
      };
    } catch (e) { if (window.console) console.warn("city shaders", e); return { ok: false }; }

    const city = plan(q);
    const geo = { cube: cubeGeo(), pyr: pyramidGeo(), cyl: cylGeo(18) };
    const G = {};
    for (const k in geo) G[k] = { p: buf(gl, geo[k].P), n: buf(gl, geo[k].N), i: buf(gl, geo[k].I, gl.ELEMENT_ARRAY_BUFFER), count: geo[k].I.length };
    const INST = { cube: { b: buf(gl, city.boxes), n: city.boxes.length / 9 }, pyr: { b: buf(gl, city.pyrs), n: city.pyrs.length / 9 }, cyl: { b: buf(gl, city.cyls), n: city.cyls.length / 9 } };
    const TRAIN_CARS = 4;
    const trainData = new Float32Array(TRAIN_CARS * 9);
    const trainBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, trainBuf); gl.bufferData(gl.ARRAY_BUFFER, trainData, gl.DYNAMIC_DRAW);
    const trainLight = new Float32Array(2 * 14);
    const trainLightBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, trainLightBuf); gl.bufferData(gl.ARRAY_BUFFER, trainLight, gl.DYNAMIC_DRAW);
    const ptsBuf = buf(gl, city.pts), ptsN = city.pts.length / 14;
    const ridge = { p: buf(gl, city.ridge.P), n: buf(gl, city.ridge.N), i: buf(gl, city.ridge.I, gl.ELEMENT_ARRAY_BUFFER), count: city.ridge.I.length };
    const groundBuf = buf(gl, new Float32Array([-6000, -6000, 6000, -6000, 6000, 6000, -6000, -6000, 6000, 6000, -6000, 6000]));
    const skyBuf = buf(gl, new Float32Array([-1, -1, 3, -1, -1, 3]));

    // ---- state
    const S = {
      hour: 0, hourTarget: 0, pos: [0, 95, 520], tgt: [180, 60, -700], posT: [0, 95, 520], tgtT: [180, 60, -700],
      px: 0, py: 0, pxT: 0, pyT: 0, wake: 1e6, wakeC: [180, -700], traffic: 0, trafficSpeed: 1, time: 0, running: false, raf: 0,
      ease: 0.06, drift: opts.drift || 0, fovBoost: 0
    };
    let W = 1, H = 1, dpr = 1, scale = 1;
    function resize() {
      const r = canvas.getBoundingClientRect();
      const cap = small ? 1.25 : 1.5;
      dpr = Math.min(window.devicePixelRatio || 1, cap) * scale;
      W = Math.max(1, Math.round(r.width * dpr)); H = Math.max(1, Math.round(r.height * dpr));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    }
    resize();

    function attribInst(loc, b, size, stride, offset) {
      if (loc < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
      inst.vertexAttribDivisorANGLE(loc, 1);
    }
    function attrib(loc, b, size, stride, offset) {
      if (loc < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride || 0, offset || 0);
      inst.vertexAttribDivisorANGLE(loc, 0);
    }
    function resetAttribs() { const max = gl.getParameter(gl.MAX_VERTEX_ATTRIBS); for (let i = 0; i < max; i++) { gl.disableVertexAttribArray(i); inst.vertexAttribDivisorANGLE(i, 0); } }

    function updateTrain(t) {
      const path = city.path, speed = 21, carLen = 19;
      const head = t * speed;
      for (let i = 0; i < TRAIN_CARS; i++) {
        const a = along(path, head - i * carLen - 9.5);
        trainData.set([a.x, 11.9, a.z, a.yaw, 18, 3.9, 3.3, 6, 3 + i], i * 9);
      }
      const f = along(path, head + 1), f2 = along(path, head + 30);
      trainLight.set([f.x, 13.6, f.z, f.x, 13.6, f.z, 1, 0.96, 0.85, -1.6, 6, 0, 0, 0,
        f2.x, 12.5, f2.z, f2.x, 12.5, f2.z, 0.8, 0.9, 1, 0.5, 18, 0, 0, 0], 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, trainBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, trainData);
      gl.bindBuffer(gl.ARRAY_BUFFER, trainLightBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, trainLight);
    }

    function drawSolid(geoKey, ib, count, shape, L, vp) {
      const pr = P.solid;
      gl.useProgram(pr.p);
      resetAttribs();
      const g = G[geoKey];
      attrib(pr.a.aPos, g.p, 3); attrib(pr.a.aNor, g.n, 3);
      attribInst(pr.a.aI0, ib, 4, 36, 0); attribInst(pr.a.aI1, ib, 4, 36, 16); attribInst(pr.a.aSeed, ib, 1, 36, 32);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.i);
      setCommon(pr, L, vp);
      gl.uniform1f(pr.u.uShape, shape);
      inst.drawElementsInstancedANGLE(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0, count);
    }
    let camCache = null;
    function setCommon(pr, L, vp) {
      const u = pr.u;
      if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, vp);
      if (u.uCam) gl.uniform3fv(u.uCam, camCache);
      if (u.uSun) gl.uniform3fv(u.uSun, L.sun);
      if (u.uSunCol) gl.uniform3fv(u.uSunCol, L.sunCol);
      if (u.uAmb) gl.uniform3fv(u.uAmb, L.amb);
      if (u.uTop) gl.uniform3fv(u.uTop, L.top);
      if (u.uHor) gl.uniform3fv(u.uHor, L.hor);
      if (u.uFog) gl.uniform3fv(u.uFog, L.fog);
      if (u.uFogD) gl.uniform1f(u.uFogD, L.fogD);
      if (u.uNight) gl.uniform1f(u.uNight, L.night);
      if (u.uLit) gl.uniform1f(u.uLit, L.lit);
      if (u.uTime) gl.uniform1f(u.uTime, S.time);
      if (u.uWake) gl.uniform1f(u.uWake, S.wake);
      if (u.uWakeC) gl.uniform2fv(u.uWakeC, S.wakeC);
    }

    let lastL = null;
    function render() {
      resize();
      const L = lightAt(S.hour);
      lastL = L;
      const aspect = W / H;
      const fovy = (aspect < 0.8 ? 64 : aspect < 1.2 ? 54 : 46) * Math.PI / 180 + S.fovBoost;
      // camera with parallax and a slow idle drift
      const dr = S.drift ? [Math.sin(S.time * 0.07) * 22, Math.sin(S.time * 0.05) * 6, Math.cos(S.time * 0.06) * 14] : [0, 0, 0];
      const f = norm(sub(S.tgt, S.pos));
      const right = norm(cross(f, [0, 1, 0]));
      const eye = [S.pos[0] + dr[0] + right[0] * S.px * 26, S.pos[1] + dr[1] + S.py * 12, S.pos[2] + dr[2] + right[2] * S.px * 26];
      const tgt = [S.tgt[0] + right[0] * S.px * 60, S.tgt[1] - S.py * 40, S.tgt[2] + right[2] * S.px * 60];
      camCache = new Float32Array(eye);
      const view = lookAt(eye, tgt, [0, 1, 0]);
      const proj = perspective(fovy, aspect, 1.5, 9000);
      const vp = mul4(proj, view);

      gl.viewport(0, 0, W, H);
      gl.clearColor(L.fog[0], L.fog[1], L.fog[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // sky
      gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND);
      const ps = P.sky; gl.useProgram(ps.p); resetAttribs(); attrib(ps.a.aPos, skyBuf, 2);
      const fwd = norm(sub(tgt, eye)), rt = norm(cross(fwd, [0, 1, 0])), up = cross(rt, fwd);
      gl.uniform3fv(ps.u.uRight, rt); gl.uniform3fv(ps.u.uUp, up); gl.uniform3fv(ps.u.uFwd, fwd);
      gl.uniform1f(ps.u.uTan, Math.tan(fovy / 2)); gl.uniform1f(ps.u.uAspect, aspect);
      gl.uniform3fv(ps.u.uTop, L.top); gl.uniform3fv(ps.u.uHor, L.hor); gl.uniform3fv(ps.u.uFog, L.fog);
      gl.uniform3fv(ps.u.uGlow, L.glow); gl.uniform1f(ps.u.uGlowA, L.glowA);
      gl.uniform3fv(ps.u.uSun, L.sun); gl.uniform3fv(ps.u.uSunCol, L.sunCol); gl.uniform3fv(ps.u.uMoon, L.moon);
      gl.uniform1f(ps.u.uNight, L.night); gl.uniform1f(ps.u.uTime, S.time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // ground
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);
      const pg = P.ground; gl.useProgram(pg.p); resetAttribs(); attrib(pg.a.aPos, groundBuf, 2);
      setCommon(pg, L, vp);
      gl.disable(gl.CULL_FACE);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // the ridge: one plain mesh through the solid shader, with constant instance attributes
      {
        const pr = P.solid; gl.useProgram(pr.p); resetAttribs();
        attrib(pr.a.aPos, ridge.p, 3); attrib(pr.a.aNor, ridge.n, 3);
        if (pr.a.aI0 >= 0) gl.vertexAttrib4f(pr.a.aI0, 0, 0, 0, 0);
        if (pr.a.aI1 >= 0) gl.vertexAttrib4f(pr.a.aI1, 1, 1, 1, 7);
        if (pr.a.aSeed >= 0) gl.vertexAttrib1f(pr.a.aSeed, 1);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ridge.i);
        setCommon(pr, L, vp); gl.uniform1f(pr.u.uShape, 0);
        gl.drawElements(gl.TRIANGLES, ridge.count, gl.UNSIGNED_SHORT, 0);
      }
      // buildings, crowns, round towers and the train
      gl.enable(gl.CULL_FACE);
      drawSolid("cube", INST.cube.b, INST.cube.n, 0, L, vp);
      if (INST.cyl.n) drawSolid("cyl", INST.cyl.b, INST.cyl.n, 2, L, vp);
      gl.disable(gl.CULL_FACE);
      if (INST.pyr.n) drawSolid("pyr", INST.pyr.b, INST.pyr.n, 1, L, vp);
      gl.enable(gl.CULL_FACE);
      updateTrain(S.time);
      drawSolid("cube", trainBuf, TRAIN_CARS, 0, L, vp);
      gl.disable(gl.CULL_FACE);

      // lights
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      const pp = P.pts; gl.useProgram(pp.p); resetAttribs();
      const focal = H / (2 * Math.tan(fovy / 2));
      gl.uniformMatrix4fv(pp.u.uVP, false, vp); gl.uniform1f(pp.u.uTime, S.time); gl.uniform1f(pp.u.uTraffic, S.traffic);
      gl.uniform1f(pp.u.uFocal, focal); gl.uniform1f(pp.u.uNight, Math.max(L.night, 0.12)); gl.uniform1f(pp.u.uScale, 1);
      const drawPts = (b, n) => {
        attrib(pp.a.aA, b, 3, 56, 0); attrib(pp.a.aB, b, 3, 56, 12); attrib(pp.a.aC, b, 4, 56, 24); attrib(pp.a.aP, b, 4, 56, 40);
        gl.drawArrays(gl.POINTS, 0, n);
      };
      drawPts(ptsBuf, ptsN);
      drawPts(trainLightBuf, 2);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }

    // ---- animation loop
    let last = performance.now(), frameSkip = 0, ema = 16, slowFor = 0;
    const lowFps = small, budget = small ? 46 : 26;
    function tick(now) {
      S.raf = requestAnimationFrame(tick);
      if (lowFps && (frameSkip++ % 2)) return;
      const gap = Math.min(120, now - last);
      last = now;
      // slow machine? draw fewer pixels rather than drop frames
      ema = ema * 0.92 + gap * 0.08;
      if (ema > budget) slowFor += gap; else slowFor = Math.max(0, slowFor - gap * 0.5);
      if (slowFor > 1800 && scale > 0.5) { scale = Math.max(0.5, scale * 0.8); slowFor = 0; ema = budget * 0.8; resize(); }
      step(gap / 1000);
      render();
    }
    function step(dt) {
      S.time += dt;
      const h = ((S.hour % 24) + 24) % 24;
      const rush = (h > 8.3 && h < 11.2) || (h > 17.6 && h < 21) ? 0.22 : 1;
      S.trafficSpeed = lerp(S.trafficSpeed, rush, 0.02);
      S.traffic += dt * S.trafficSpeed;
      const k = 1 - Math.pow(1 - S.ease, dt * 60);
      for (let i = 0; i < 3; i++) { S.pos[i] = lerp(S.pos[i], S.posT[i], k); S.tgt[i] = lerp(S.tgt[i], S.tgtT[i], k); }
      let dh = S.hourTarget - S.hour;
      S.hour += dh * (1 - Math.pow(1 - 0.08, dt * 60));
      S.px = lerp(S.px, S.pxT, 1 - Math.pow(0.92, dt * 60));
      S.py = lerp(S.py, S.pyT, 1 - Math.pow(0.92, dt * 60));
      if (S.wakeAnim) {
        const a = S.wakeAnim; a.t += dt;
        const p = clamp(a.t / a.dur, 0, 1);
        S.wake = a.from + (a.to - a.from) * (p * p);
        if (p >= 1) { S.wake = 1e6; S.wakeAnim = null; }
      }
      if (S.fly) {
        const fl = S.fly; fl.t += dt;
        const p = clamp(fl.t / fl.dur, 0, 1), e = 1 - Math.pow(1 - p, 3);
        for (let i = 0; i < 3; i++) { S.pos[i] = S.posT[i] = lerp(fl.p0[i], fl.p1[i], e); S.tgt[i] = S.tgtT[i] = lerp(fl.t0[i], fl.t1[i], e); }
        S.fovBoost = (1 - e) * 0.18;
        if (p >= 1) { S.fly = null; S.fovBoost = 0; }
      }
    }

    const api = {
      ok: true,
      start() { if (S.running) return; S.running = true; last = performance.now(); S.raf = requestAnimationFrame(tick); },
      stop() { S.running = false; cancelAnimationFrame(S.raf); },
      renderOnce() { render(); },
      setHour(h, now) { S.hourTarget = h; if (now) S.hour = h; },
      getHour() { return S.hour; },
      light(h) { return lightAt(h == null ? S.hour : h); },
      setCamera(pos, tgt, now) { S.posT = pos.slice(); S.tgtT = tgt.slice(); if (now) { S.pos = pos.slice(); S.tgt = tgt.slice(); } },
      setEase(e) { S.ease = e; },
      setPointer(x, y) { S.pxT = clamp(x, -1, 1); S.pyT = clamp(y, -1, 1); },
      wake(dur, center) { S.wakeC = center || [S.tgt[0], S.tgt[2]]; S.wakeAnim = { t: 0, dur: dur || 2.4, from: 0, to: 5200 }; S.wake = 0; },
      fly(p0, t0, p1, t1, dur) { S.fly = { p0, t0, p1, t1, dur: dur || 3, t: 0 }; },
      resize,
      destroy() { api.stop(); const ext = gl.getExtension("WEBGL_lose_context"); if (ext) ext.loseContext(); }
    };
    return api;
  }

  window.GWCity = { create, lightAt };
})();
