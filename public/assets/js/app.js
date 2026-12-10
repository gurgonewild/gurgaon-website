/* Gurgonewild v3: everything that moves, except the city itself (city.js). No libraries. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const root = document.documentElement, body = document.body;
  const GW = window.GW || {};
  const page = body.dataset.page;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(pointer: fine)").matches;
  const smooth = reduce ? "auto" : "smooth";
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ---------------------------------------------------------------- Gurgaon time */
  function istNow() { const d = new Date(); return new Date(d.getTime() + d.getTimezoneOffset() * 60000 + 5.5 * 3600000); }
  function istHour() { const d = istNow(); return d.getHours() + d.getMinutes() / 60; }
  function hm(h) { h = ((h % 24) + 24) % 24; let H = Math.floor(h), M = Math.floor((h - H) * 60 + 1e-6); return [H, M]; }
  function fmt12(h) { const [H, M] = hm(h); return `${H % 12 || 12}:${String(M).padStart(2, "0")} ${H < 12 ? "AM" : "PM"}`; }
  function fmt24(h) { const [H, M] = hm(h); return `${String(H).padStart(2, "0")}:${String(M).padStart(2, "0")}`; }

  /* ---------------------------------------------------------------- toast and copy */
  const toastEl = $("#toast"); let toastT = 0;
  function toast(msg) { if (!toastEl) return; toastEl.textContent = msg; toastEl.classList.add("is-on"); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("is-on"), 2600); }
  function copy(text, ok) {
    const done = () => toast(ok || "Copied");
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() {
      const t = document.createElement("textarea"); t.value = text; t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select();
      try { document.execCommand("copy"); done(); } catch (e) { toast("Couldn’t copy. Select the text instead."); }
      t.remove();
    }
  }

  /* ---------------------------------------------------------------- LED dot-matrix boards */
  const G = {
    "A": "01110100011000111111100011000110001", "B": "11110100011000111110100011000111110", "C": "01110100011000010000100001000101110",
    "D": "11110100011000110001100011000111110", "E": "11111100001000011110100001000011111", "F": "11111100001000011110100001000010000",
    "G": "01110100011000010111100011000101111", "H": "10001100011000111111100011000110001", "I": "01110001000010000100001000010001110",
    "J": "00111000100001000010000101001001100", "K": "10001100101010011000101001001010001", "L": "10000100001000010000100001000011111",
    "M": "10001110111010110101100011000110001", "N": "10001100011100110101100111000110001", "O": "01110100011000110001100011000101110",
    "P": "11110100011000111110100001000010000", "Q": "01110100011000110001101011001001101", "R": "11110100011000111110101001001010001",
    "S": "01111100001000001110000010000111110", "T": "11111001000010000100001000010000100", "U": "10001100011000110001100011000101110",
    "V": "10001100011000110001100010101000100", "W": "10001100011000110101101011010101010", "X": "10001100010101000100010101000110001",
    "Y": "10001100010101000100001000010000100", "Z": "11111000010001000100010001000011111",
    "0": "01110100011001110101110011000101110", "1": "00100011000010000100001000010001110", "2": "01110100010000100010001000100011111",
    "3": "11111000100010000010000011000101110", "4": "00010001100101010010111110001000010", "5": "11111100001111000001000011000101110",
    "6": "00110010001000011110100011000101110", "7": "11111000010001000100010000100001000", "8": "01110100011000101110100011000101110",
    "9": "01110100011000101111000010001001100", ":": "00000011000110000000011000110000000", ".": "00000000000000000000000000110001100",
    ",": "00000000000000000000011000010001000", "-": "00000000000000011111000000000000000", "'": "01100001000100000000000000000000000",
    "!": "00100001000010000100001000000000100", "?": "01110100010000100010001000000000100", "&": "01100100101010001000101011001001101",
    "/": "00001000100001000100010000100010000", "%": "11000110010001000100010001001100011", "+": "00000001000010011111001000010000000",
    "•": "00000000000111001110011100000000000", "(": "00010001000100001000010000010000010", ")": "01000001000001000010000100010001000",
    " ": "00000000000000000000000000000000000"
  };
  const NORM = { "É": "E", "’": "'", "‘": "'", "–": "-", "—": "-", "“": "'", "”": "'" };
  function ledCols(text) {
    const cols = [];
    for (const raw of text.toUpperCase()) {
      const ch = NORM[raw] || raw, g = G[ch] || G[" "];
      for (let c = 0; c < 5; c++) { let bits = 0; for (let r = 0; r < 7; r++) if (g[r * 5 + c] === "1") bits |= 1 << r; cols.push(bits); }
      cols.push(0);
    }
    cols.pop();
    return cols;
  }
  const LEDS = new Set();
  class Led {
    constructor(canvas) {
      this.c = canvas; this.ctx = canvas.getContext("2d"); this.wrap = canvas.parentElement;
      this.marquee = this.wrap.classList.contains("ticker__led") || this.wrap.classList.contains("deck__led");
      this.fit = canvas.classList.contains("intro__led") || this.marquee;
      this.off = 0; this.t = 0; this.reveal = 1;
      this.set(canvas.dataset.led || "");
      LEDS.add(this);
    }
    set(text) {
      this.text = text; this.cols = ledCols(text + (this.marquee ? "    " : ""));
      this.layout();
    }
    layout() {
      const cs = getComputedStyle(this.wrap);
      this.color = (cs.getPropertyValue("--led") || "#FFB01F").trim() || "#FFB01F";
      let pitch = parseFloat(cs.getPropertyValue("--pitch")) || 4;
      const n = this.cols.length;
      let wCols = n;
      if (this.fit) {
        const ws = getComputedStyle(this.wrap);
        const avail = (this.wrap.clientWidth - parseFloat(ws.paddingLeft || 0) - parseFloat(ws.paddingRight || 0)) || 300;
        if (this.marquee) { wCols = Math.max(10, Math.floor(avail / pitch)); }
        else { pitch = avail / n; }
      }
      this.pitch = pitch; this.wCols = wCols;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = Math.round(wCols * pitch), H = Math.round(7 * pitch);
      this.c.style.width = W + "px"; this.c.style.height = H + "px";
      this.c.width = Math.max(1, Math.round(W * dpr)); this.c.height = Math.max(1, Math.round(H * dpr));
      this.dpr = dpr;
      this.draw();
    }
    draw() {
      const ctx = this.ctx, p = this.pitch * this.dpr, r = Math.max(0.6, p * 0.36), n = this.cols.length;
      ctx.clearRect(0, 0, this.c.width, this.c.height);
      ctx.fillStyle = this.color; ctx.globalAlpha = 0.13;
      ctx.beginPath();
      const on = [];
      const lim = this.reveal >= 1 ? 1e9 : this.reveal * this.wCols;
      for (let x = 0; x < this.wCols; x++) {
        const bits = this.marquee ? this.cols[(x + this.off) % n] : this.cols[x];
        const lit = x < lim || (x < lim + 2 && Math.random() < 0.35);
        for (let y = 0; y < 7; y++) {
          const cx = (x + 0.5) * p, cy = (y + 0.5) * p;
          if (lit && bits & (1 << y)) on.push(cx, cy); else { ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, 6.2832); }
        }
      }
      ctx.fill();
      ctx.globalAlpha = 1; ctx.shadowColor = this.color; ctx.shadowBlur = p * 0.9;
      ctx.beginPath();
      for (let i = 0; i < on.length; i += 2) { ctx.moveTo(on[i] + r, on[i + 1]); ctx.arc(on[i], on[i + 1], r, 0, 6.2832); }
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    tick(dt) {
      if (!this.marquee || reduce) return;
      this.t += dt;
      if (this.t > 0.055) { this.t = 0; this.off = (this.off + 1) % this.cols.length; this.draw(); }
    }
  }
  const ledOf = (el) => el && el._led;
  // boards are drawn as soon as the page is parsed; fonts don't matter to them
  function initLeds(scope) {
    $$("canvas.led", scope || document).forEach((c) => { if (!c._led) c._led = new Led(c); });
  }
  let ledResizeT = 0;
  addEventListener("resize", () => { clearTimeout(ledResizeT); ledResizeT = setTimeout(() => LEDS.forEach((l) => l.layout()), 150); });
  initLeds();

  /* ---------------------------------------------------------------- sound, made in the browser */
  const Sound = {
    ctx: null, on: store.get("gw-sound", false), master: null, noise: null, amb: null,
    ensure() {
      if (this.ctx) return true;
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = 0.55; this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2, b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0);
      let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
      this.noise = b;
      return true;
    },
    tone(freq, dur, type, vol, when, slideTo) {
      if (!this.on || !this.ensure()) return;
      const c = this.ctx, t = c.currentTime + (when || 0), o = c.createOscillator(), g = c.createGain();
      o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
    },
    chime() { this.tone(988, 0.9, "sine", 0.18); this.tone(784, 1.1, "sine", 0.16, 0.42); },
    ding() { this.tone(1318, 0.8, "sine", 0.14); },
    honk() {
      if (!this.on || !this.ensure()) return;
      [0, 0.2].forEach((w) => {
        const c = this.ctx, t = c.currentTime + w, o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
        o.type = "square"; o2.type = "sawtooth"; o.frequency.value = 440; o2.frequency.value = 554;
        f.type = "lowpass"; f.frequency.value = 1700; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.setValueAtTime(0.12, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
        o.connect(f); o2.connect(f); f.connect(g); g.connect(this.master); o.start(t); o2.start(t); o.stop(t + 0.2); o2.stop(t + 0.2);
      });
    },
    buzz() { this.tone(120, 0.25, "sawtooth", 0.03); this.tone(240, 0.2, "square", 0.015); },
    tick() { this.tone(2200, 0.03, "square", 0.025); },
    pour(onOff) {
      if (!onOff) { if (this._pour) { const g = this._pour.g; g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08); this._pour.s.stop(this.ctx.currentTime + 0.4); this._pour = null; } return; }
      if (!this.on || !this.ensure() || this._pour) return;
      const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.noise; s.loop = true; f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 0.8; g.gain.value = 0.0001; g.gain.setTargetAtTime(0.25, c.currentTime, 0.05);
      s.connect(f); f.connect(g); g.connect(this.master); s.start(); this._pour = { s, g, f };
    },
    ambience(hour) {
      if (!this.on || !this.ensure()) return;
      const c = this.ctx;
      if (!this.amb) {
        const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        s.buffer = this.noise; s.loop = true; f.type = "lowpass"; f.frequency.value = 420; g.gain.value = 0.0001;
        s.connect(f); f.connect(g); g.connect(this.master); s.start();
        this.amb = { s, g, f, next: 0 };
      }
      const h = ((hour % 24) + 24) % 24;
      const traffic = h > 7 && h < 22 ? (h > 8.5 && h < 11 || h > 17.5 && h < 21 ? 0.12 : 0.07) : 0.025;
      this.amb.g.gain.setTargetAtTime(traffic, c.currentTime, 0.6);
      if (c.currentTime < this.amb.next) return;
      if (h >= 20 || h < 5) { for (let i = 0; i < 3; i++) this.tone(4300 + Math.random() * 300, 0.05, "sine", 0.02, i * 0.09); this.amb.next = c.currentTime + 0.9 + Math.random(); }
      else if (h >= 5 && h < 8.5) { const f0 = 2400 + Math.random() * 1800; this.tone(f0, 0.16, "sine", 0.035, 0, f0 * 1.5); this.tone(f0 * 1.2, 0.12, "sine", 0.03, 0.2, f0 * 0.9); this.amb.next = c.currentTime + 1.2 + Math.random() * 1.8; }
      else { if (Math.random() < 0.5) { this.tone(420 + Math.random() * 80, 0.14, "square", 0.012, 0); } this.amb.next = c.currentTime + 2 + Math.random() * 3; }
    },
    stopAmbience() { if (this.amb) { this.amb.g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2); } },
    set(v, quiet) {
      this.on = v; store.set("gw-sound", v);
      const b = $("#soundBtn");
      if (b) { b.setAttribute("aria-pressed", v); b.setAttribute("aria-label", v ? "Sound is on. Turn off the city sounds" : "Sound is off. Turn on the city sounds"); }
      if (v) { this.ensure(); if (this.ctx.state === "suspended") this.ctx.resume(); if (!quiet) this.chime(); } else this.stopAmbience();
    }
  };
  const soundBtn = $("#soundBtn");
  if (soundBtn) {
    soundBtn.setAttribute("aria-pressed", "false");
    soundBtn.addEventListener("click", () => { Sound.set(!Sound.on); toast(Sound.on ? "City sounds on. Scroll the day and listen." : "Sound off"); });
    if (Sound.on) {
      Sound.on = false;
      const resume = () => { Sound.set(true, true); removeEventListener("pointerdown", resume); removeEventListener("keydown", resume); };
      addEventListener("pointerdown", resume, { once: true }); addEventListener("keydown", resume, { once: true });
    }
  }

  /* ---------------------------------------------------------------- the city */
  let city = null;
  const camAttr = (body.dataset.cam || "-40,95,520,180,60,-700").split(",").map(Number);
  let baseHour = body.dataset.hour === "live" ? istHour() : parseFloat(body.dataset.hour || "0");
  function setTone(h) {
    if (!window.GWCity) return;
    const L = GWCity.lightAt(h);
    const mix = [0, 1, 2].map((i) => L.top[i] * 0.45 + L.hor[i] * 0.55);
    const lum = 0.2126 * mix[0] + 0.7152 * mix[1] + 0.0722 * mix[2];
    const tone = lum > 0.42 ? "day" : "night";
    if (root.dataset.tone !== tone) root.dataset.tone = tone;
  }
  function initCity() {
    const canvas = $("#city");
    if (!canvas || !window.GWCity) { root.classList.add("no-gl"); return; }
    const c = GWCity.create(canvas, { drift: page !== "home" ? 1 : 0 });
    if (!c.ok) { root.classList.add("no-gl"); return; }
    city = c;
    city.setCamera(camAttr.slice(0, 3), camAttr.slice(3, 6), true);
    city.setHour(baseHour, true);
    setTone(baseHour);
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); city.stop(); root.classList.add("no-gl"); });
    if (reduce) { city.renderOnce(); return; }
    city.start();
    // inner pages only need the city while their hero is on screen
    const hero = $(".phero");
    if (hero && "IntersectionObserver" in window) {
      new IntersectionObserver((en) => { en.forEach((x) => (x.isIntersecting ? city.start() : city.stop())); }, { rootMargin: "0px" }).observe(hero);
    }
    document.addEventListener("visibilitychange", () => { if (document.hidden) city.stop(); else if (!hero || hero.getBoundingClientRect().bottom > 0) city.start(); });
    if (fine) addEventListener("pointermove", (e) => city.setPointer(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1), { passive: true });
  }
  initCity();
  if (!city) setTone(baseHour);

  /* ---------------------------------------------------------------- clock */
  const clockLed = $("#clock canvas.led");
  let clockShown = "";
  function showClock(h) {
    const s = fmt24(h);
    if (s === clockShown || !clockLed) return;
    clockShown = s;
    const l = ledOf(clockLed); if (l) l.set(s);
  }
  const clockLbl = $("#clockLbl");
  if (clockLbl && page === "home") clockLbl.textContent = "Ride time";

  /* ---------------------------------------------------------------- split headings into flip letters */
  function split(el) {
    if (el.dataset.splitDone) return;
    el.dataset.splitDone = "1";
    const text = el.textContent;
    el.setAttribute("aria-label", text.replace(/\s+/g, " ").trim());
    let i = 0;
    const walk = (node) => {
      Array.from(node.childNodes).forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((w) => {
            if (!w) return;
            if (/^\s+$/.test(w)) { frag.appendChild(document.createTextNode(" ")); return; }
            const ws = document.createElement("span"); ws.className = "split-w"; ws.setAttribute("aria-hidden", "true");
            for (const ch of w) { const c = document.createElement("span"); c.className = "split-c"; c.style.setProperty("--i", i++); c.textContent = ch; ws.appendChild(c); }
            frag.appendChild(ws);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(el);
  }
  const inObs = "IntersectionObserver" in window ? new IntersectionObserver((en) => {
    en.forEach((x) => { if (x.isIntersecting) { x.target.classList.add("is-in"); inObs.unobserve(x.target); } });
  }, { threshold: 0.18 }) : null;
  $$("[data-split]").forEach((el) => {
    if (!reduce) split(el);
    if (inObs && !(el.closest(".ch--hero") && root.classList.contains("intro-on"))) inObs.observe(el); else if (!inObs) el.classList.add("is-in");
  });

  /* ---------------------------------------------------------------- overlays: menu, search, plan */
  let lastFocus = null;
  function openOv(id) {
    const ov = document.getElementById(id); if (!ov) return;
    lastFocus = document.activeElement;
    ov.hidden = false; root.style.overflow = "hidden";
    $$(`[data-open="${id}"]`).forEach((b) => b.setAttribute("aria-expanded", "true"));
    const f = id === "search" ? $("#srchInput") : $(".overlay__close", ov);
    if (f) { f.focus(); setTimeout(() => { if (!ov.hidden && !ov.contains(document.activeElement)) f.focus(); }, 60); }
  }
  function closeOv(ov) {
    ov.hidden = true; root.style.overflow = "";
    $$(`[data-open="${ov.id}"]`).forEach((b) => b.setAttribute("aria-expanded", "false"));
    if (lastFocus) lastFocus.focus({ preventScroll: true });
  }
  $$("[data-open]").forEach((b) => b.addEventListener("click", () => openOv(b.dataset.open)));
  $$(".overlay [data-close]").forEach((b) => b.addEventListener("click", () => closeOv(b.closest(".overlay"))));
  $$(".overlay").forEach((ov) => ov.addEventListener("click", (e) => { if (e.target === ov) closeOv(ov); }));
  document.addEventListener("keydown", (e) => {
    const open = $(".overlay:not([hidden])");
    if (e.key === "Escape") { if (open) closeOv(open); const mp = $("#myplan"); if (mp && !mp.hidden) togglePlan(false); }
    if (open && e.key === "Tab") {
      const f = $$("a[href], button, input, select, [tabindex]:not([tabindex='-1'])", open).filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
    const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "");
    if (!open && !typing && (e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k"))) { e.preventDefault(); openOv("search"); }
  });

  // search
  const sIn = $("#srchInput"), sOut = $("#srchResults");
  if (sIn && GW.index) {
    const fold = (x) => { const y = x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'"); return y.length === x.length ? y : x.replace(/[’‘]/g, "'"); };
    const escRe = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "['’‘]");
    const wordRe = (w) => (w.length <= 2 ? "\\b" : "") + escRe(w) + (w.length <= 2 ? "\\b" : "");
    const run = () => {
      const q = sIn.value; const terms = fold(q).trim().split(/\s+/).filter(Boolean);
      if (!terms.length) { sOut.innerHTML = ""; return; }
      const pats = terms.map((w) => new RegExp(wordRe(w), "i"));
      const hits = [];
      GW.index.forEach((it) => {
        let score = 0;
        const ft = fold(it.t), fs = fold(it.s);
        for (const re of pats) { if (re.test(ft)) score += 3; else if (re.test(fs)) score += 1; else { score = 0; break; } }
        if (score) hits.push([score, it]);
      });
      hits.sort((a, b) => b[0] - a[0]);
      const all = new RegExp("(" + terms.map(wordRe).join("|") + ")", "gi");
      const mark = (x) => { let out = "", last = 0; fold(x).replace(all, (m, g, off) => { out += esc(x.slice(last, off)) + "<mark>" + esc(x.slice(off, off + m.length)) + "</mark>"; last = off + m.length; return m; }); return out + esc(x.slice(last)); };
      sOut.innerHTML = hits.length ? hits.slice(0, 12).map(([, it]) => {
        const at = fold(it.s).search(pats[0]), i = Math.max(0, at - 50);
        let snip = it.s.slice(i, i + 150);
        if (i > 0) snip = "…" + snip.replace(/^\S*\s/, "");
        if (it.s.length > i + 150) snip = snip.replace(/\s\S*$/, "") + "…";
        return `<li><a href="${it.u}"><small>${esc(it.k)}</small><b>${mark(it.t)}</b><span>${mark(snip)}</span></a></li>`;
      }).join("") : `<li class="srch__empty">Nothing for “${esc(q)}”. Try a sector number, a café or a time like 4 AM.</li>`;
    };
    sIn.addEventListener("input", run);
    const q0 = new URLSearchParams(location.search).get("q");
    if (q0) { sIn.value = q0; openOv("search"); run(); }
  }

  /* ---------------------------------------------------------------- my plan (events) */
  let plan = store.get("gw-plan", []);
  const planEl = $("#myplan");
  function togglePlan(show) { if (!planEl) return; planEl.hidden = !show; if (show) { drawPlan(); const c = $("[data-plan-close]", planEl); c && c.focus(); } }
  function drawPlan() {
    $$(".plan-n").forEach((n) => (n.textContent = plan.length));
    $$("[data-save]").forEach((b) => b.setAttribute("aria-pressed", plan.some((p) => p.id === b.dataset.save)));
    if (!planEl) return;
    const ul = $(".myplan__list", planEl);
    ul.innerHTML = plan.map((p) => `<li><div><a href="${p.url}">${esc(p.name)}</a>${p.when ? `<small>${esc(p.when)}</small>` : ""}</div><button type="button" data-unsave="${p.id}" aria-label="Remove ${esc(p.name)}">✕</button></li>`).join("");
    $(".myplan__empty", planEl).hidden = plan.length > 0;
  }
  document.addEventListener("click", (e) => {
    const s = e.target.closest("[data-save]");
    if (s) {
      const id = s.dataset.save, i = plan.findIndex((p) => p.id === id);
      if (i > -1) { plan.splice(i, 1); toast("Removed from your plan"); }
      else { plan.push({ id, name: s.dataset.name, when: s.dataset.when, url: s.dataset.url }); toast("Saved to your plan"); s.classList.remove("is-punch"); void s.offsetWidth; s.classList.add("is-punch"); Sound.tick(); }
      store.set("gw-plan", plan); drawPlan(); return;
    }
    const u = e.target.closest("[data-unsave]");
    if (u) { plan = plan.filter((p) => p.id !== u.dataset.unsave); store.set("gw-plan", plan); drawPlan(); return; }
    if (e.target.closest("[data-plan-open]")) { togglePlan(planEl ? planEl.hidden : false); return; }
    if (e.target.closest("[data-plan-close]")) { togglePlan(false); return; }
    if (e.target.closest("[data-plan-clear]")) { plan = []; store.set("gw-plan", plan); drawPlan(); toast("Plan cleared"); return; }
    if (e.target.closest("[data-plan-copy]")) { if (!plan.length) { toast("Your plan is empty"); return; } copy("My Gurgaon plan\n" + plan.map((p) => `- ${p.name}${p.when ? " (" + p.when + ")" : ""}: ${location.origin}${p.url}`).join("\n"), "Plan copied"); return; }
    const cu = e.target.closest("[data-copy-url]");
    if (cu) { copy(location.origin + location.pathname, "Link copied"); return; }
    const sh = e.target.closest("[data-share-hash]");
    if (sh) { e.preventDefault(); history.replaceState(null, "", "#" + sh.dataset.shareHash); copy(location.origin + location.pathname + "#" + sh.dataset.shareHash, "Link to this answer copied"); }
  });
  drawPlan();

  /* ---------------------------------------------------------------- open now */
  function openStatus(el) {
    const s = $("[data-status]", el); if (!s) return;
    const a = +el.dataset.oh, b = +el.dataset.ch; if (isNaN(a) || isNaN(b)) return;
    const d = istNow(), now = d.getHours() * 60 + d.getMinutes();
    const isOpen = b > a ? now >= a && now < b : now >= a || now < b;
    const t = (m) => fmt12((m % 1440) / 60).replace(":00", "");
    s.classList.remove("is-open", "is-soon", "is-closed");
    if (isOpen) { s.textContent = `Open now, till ${t(b)}`; s.classList.add("is-open"); }
    else { const until = (a - now + 1440) % 1440; s.textContent = until <= 90 ? `Opens at ${t(a)}` : `Closed, opens ${t(a)}`; s.classList.add(until <= 90 ? "is-soon" : "is-closed"); }
  }
  $$("[data-oh][data-ch]").forEach(openStatus);

  /* ---------------------------------------------------------------- listing filters */
  const togs = $$(".board .tog[data-filter]");
  if (togs.length) {
    const deps = $$(".dep"), cnt = $("[data-count]");
    togs.forEach((t) => t.addEventListener("click", () => {
      const f = t.dataset.filter;
      togs.forEach((x) => { x.classList.toggle("is-on", x === t); x.setAttribute("aria-pressed", x === t); });
      let n = 0;
      deps.forEach((d) => { const ok = f === "all" || d.dataset.tags.split(" ").includes(f); d.hidden = !ok; if (ok) n++; });
      cnt.textContent = n;
    }));
  }

  /* ---------------------------------------------------------------- chat translations (Lingo Lab) */
  $$(".msg__tr").forEach((b) => b.addEventListener("click", () => {
    const m = b.parentElement, means = $(".msg__means", m), open = b.getAttribute("aria-expanded") === "true";
    if (open) { means.hidden = true; b.setAttribute("aria-expanded", "false"); b.textContent = "Translate"; return; }
    means.hidden = false; b.setAttribute("aria-expanded", "true"); b.textContent = "Hide";
    if (reduce) return;
    means.classList.add("is-typing"); Sound.tick();
    setTimeout(() => { means.classList.remove("is-typing"); Sound.tone(880, 0.12, "sine", 0.06); }, 750);
  }));

  /* ---------------------------------------------------------------- the cassette deck */
  $$("[data-deck]").forEach((deck) => {
    const tapes = GW.tapes || []; if (!tapes.length) return;
    let ti = 0, si = 0, playing = false;
    const led = ledOf($(".deck__led canvas", deck)), trk = $(".deck__track", deck), film = $(".deck__film", deck), sp = $("[data-deck-spotify]", deck);
    const slot = $(".deck__slot", deck);
    const show = () => {
      const s = tapes[ti].songs[si];
      trk.textContent = s.t; film.textContent = `${s.f}. ${s.a}`;
      sp.href = "https://open.spotify.com/search/" + encodeURIComponent(s.t + " " + s.f);
      if (led) led.set(playing ? `NOW PLAYING: ${s.t} - ${s.f}` : "PRESS PLAY");
    };
    if (led) { led.marquee = true; led.fit = true; led.set("PRESS PLAY"); }
    $$(".deck__tape", deck).forEach((b) => b.addEventListener("click", () => {
      ti = +b.dataset.tape; si = 0;
      $$(".deck__tape", deck).forEach((x) => { x.classList.toggle("is-on", x === b); x.setAttribute("aria-pressed", x === b); });
      const svg = $("svg", b).cloneNode(true); slot.innerHTML = ""; slot.appendChild(svg);
      if (!reduce) slot.animate([{ transform: "translateY(-30px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.34,1.56,.64,1)" });
      Sound.tone(160, 0.12, "square", 0.05);
      playing = true; deck.classList.add("is-playing"); $("[data-deck-play]", deck).setAttribute("aria-label", "Pause"); show();
    }));
    $("[data-deck-play]", deck).addEventListener("click", (e) => {
      playing = !playing; deck.classList.toggle("is-playing", playing);
      e.currentTarget.setAttribute("aria-label", playing ? "Pause" : "Play"); show(); Sound.tick();
    });
    $("[data-deck-next]", deck).addEventListener("click", () => { si = (si + 1) % tapes[ti].songs.length; playing = true; deck.classList.add("is-playing"); show(); Sound.tick(); });
    show();
  });

  /* ---------------------------------------------------------------- page transitions: metro doors */
  const doorsEl = $(".doors");
  const doorBoard = doorsEl && ledOf($(".doors__board canvas", doorsEl));
  function stationFor(path) {
    const st = (GW.stations || {})[path];
    return st ? { n: st.n, hi: st.hi } : { n: "Gurgaon", hi: "गुड़गांव" };
  }
  function setDoorBoard(path) {
    if (!doorsEl) return;
    const st = stationFor(path);
    const name = st.n.replace(/,.*$/, "").toUpperCase();
    const l = ledOf($(".doors__board canvas", doorsEl)) || (initLeds(doorsEl), ledOf($(".doors__board canvas", doorsEl)));
    if (l) { const wrapW = Math.min(innerWidth * 0.8, 760); l.pitch = 0; l.set(("NEXT: " + name).slice(0, 34)); fitLed(l, wrapW); }
    $(".doors__hi", doorsEl).textContent = st.hi;
  }
  function fitLed(l, w) { const p = Math.max(2.5, Math.min(7, w / (l.cols.length || 1))); l.wrap.style.setProperty("--pitch", p + "px"); l.layout(); }
  if (doorsEl && root.classList.contains("doors-in")) {
    initLeds(doorsEl); setDoorBoard(location.pathname);
    try { sessionStorage.removeItem("gw-doors"); } catch (e) {}
    const open = () => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { root.classList.remove("doors-in"); if (Sound.on) Sound.ding(); }, 260)));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(open); else open();
  }
  addEventListener("pageshow", (e) => { if (e.persisted) root.classList.remove("doors-out", "doors-in"); });
  document.addEventListener("click", (e) => {
    if (reduce || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest("a[href]"); if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin) return;
    if (u.pathname === location.pathname && u.hash) return;
    if (u.pathname === location.pathname && !u.search) { e.preventDefault(); scrollToY(0); return; }
    if (!/\/$|\.html$/.test(u.pathname)) return;
    e.preventDefault();
    const ov = $(".overlay:not([hidden])"); if (ov) { ov.hidden = true; root.style.overflow = ""; }
    if (doorsEl) { initLeds(doorsEl); setDoorBoard(u.pathname); }
    root.classList.add("doors-out");
    Sound.chime();
    try { sessionStorage.setItem("gw-doors", "1"); } catch (err) {}
    setTimeout(() => { location.href = u.href; }, 680);
  });
  // prefetch on hover, so the next station is ready when the doors open
  const pre = new Set();
  document.addEventListener("pointerover", (e) => {
    const a = e.target.closest && e.target.closest("a[href]"); if (!a) return;
    const u = new URL(a.href, location.href); if (u.origin !== location.origin || pre.has(u.pathname) || u.pathname === location.pathname) return;
    pre.add(u.pathname); const l = document.createElement("link"); l.rel = "prefetch"; l.href = u.pathname; document.head.appendChild(l);
  }, { passive: true });

  /* ---------------------------------------------------------------- cursor */
  if (fine && !reduce) {
    const cur = $(".cursor");
    if (cur) {
      root.classList.add("has-cursor");
      const dot = $(".cursor__dot", cur), ring = $(".cursor__ring", cur), lab = $(".cursor__label", cur);
      let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y, shown = false;
      addEventListener("pointermove", (e) => {
        x = e.clientX; y = e.clientY;
        if (!shown) { shown = true; cur.style.opacity = 1; rx = x; ry = y; }
        const t = e.target.closest ? e.target.closest("[data-cursor], a, button, label, summary, input, select") : null;
        if (t && t.matches("input, select")) { cur.classList.remove("is-label", "is-link"); cur.style.opacity = 0; return; }
        cur.style.opacity = 1;
        if (t && t.dataset.cursor) { lab.textContent = t.dataset.cursor; cur.classList.add("is-label"); cur.classList.remove("is-link"); }
        else if (t) { cur.classList.add("is-link"); cur.classList.remove("is-label"); }
        else cur.classList.remove("is-label", "is-link");
      }, { passive: true });
      addEventListener("pointerdown", () => cur.classList.add("is-down")); addEventListener("pointerup", () => cur.classList.remove("is-down"));
      document.addEventListener("pointerleave", () => { cur.style.opacity = 0; shown = false; });
      const loop = () => { rx = lerp(rx, x, 0.2); ry = lerp(ry, y, 0.2); dot.style.transform = `translate(${x}px,${y}px)`; ring.style.transform = `translate(${rx}px,${ry}px)`; requestAnimationFrame(loop); };
      loop();
    }
  }

  /* ---------------------------------------------------------------- smooth scrolling (desktop wheel only) */
  const SS = { on: fine && !reduce, active: false, target: 0, cur: 0 };
  const maxScroll = () => document.documentElement.scrollHeight - innerHeight;
  function scrollable(el, dy) {
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el.matches && el.matches(".overlay, .myplan, .phone__screen, .pins, iframe")) return true;
      const st = getComputedStyle(el);
      if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 1) {
        if ((dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) || (dy < 0 && el.scrollTop > 0)) return true;
      }
    }
    return false;
  }
  if (SS.on) {
    addEventListener("wheel", (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || $(".overlay:not([hidden])") || scrollable(e.target, e.deltaY)) { SS.active = false; return; }
      e.preventDefault();
      let d = e.deltaY; if (e.deltaMode === 1) d *= 36; else if (e.deltaMode === 2) d *= innerHeight;
      if (!SS.active) { SS.cur = scrollY; SS.target = scrollY; }
      SS.target = clamp(SS.target + d, 0, maxScroll()); SS.active = true;
    }, { passive: false });
    ["keydown", "pointerdown", "touchstart"].forEach((t) => addEventListener(t, () => { SS.active = false; }, { passive: true }));
  }
  function scrollToY(y) {
    y = clamp(y, 0, maxScroll());
    if (SS.on) { SS.cur = scrollY; SS.target = y; SS.active = true; } else scrollTo({ top: y, behavior: smooth });
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    const id = a.getAttribute("href").slice(1); if (!id) return;
    const t = document.getElementById(id); if (!t) return;
    e.preventDefault();
    if (t.tagName === "DETAILS") t.open = true;
    scrollToY(t.getBoundingClientRect().top + scrollY - (id === "top" ? 0 : 80));
    history.pushState(null, "", "#" + id);
  });

  /* ---------------------------------------------------------------- HUD hides on the way down */
  const hud = $(".hud"), clockEl = $("#clock"), phoneMQ = matchMedia("(max-width: 720px)");
  let idleAt = 0;
  let lastY = scrollY;

  /* ---------------------------------------------------------------- home: the 24-hour ride */
  const isHome = page === "home";
  const CAM = [
    [0, [-40, 95, 520], [180, 60, -700]],
    [6, [-200, 140, 100], [1500, 120, -400]],
    [9, [-300, 60, -250], [400, 80, -900]],
    [10.5, [14, 36, 140], [0, 22, -1400]],
    [13, [-560, 95, -920], [-180, 18, -1640]],
    [15.5, [300, 220, -100], [600, 60, -800]],
    [17.75, [400, 110, -500], [-1600, 60, -700]],
    [19.5, [1100, 150, -420], [300, 60, -820]],
    [21, [1200, 260, 400], [300, 40, -700]],
    [23, [20, 95, -80], [470, 70, -720]],
    [25.5, [0, 34, 380], [0, 20, -1300]],
    [27, [-800, 300, 600], [300, 0, -900]],
    [28, [0, 520, 900], [200, 0, -700]],
    [29, [-40, 95, 520], [180, 60, -700]]
  ];
  function camAt(T) {
    let i = 0; while (i < CAM.length - 2 && CAM[i + 1][0] <= T) i++;
    const a = CAM[Math.max(0, i - 1)], b = CAM[i], c = CAM[i + 1], d = CAM[Math.min(CAM.length - 1, i + 2)];
    const t = clamp((T - b[0]) / (c[0] - b[0]), 0, 1);
    const cr = (p0, p1, p2, p3) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); };
    const pos = [0, 1, 2].map((k) => cr(a[1][k], b[1][k], c[1][k], d[1][k]));
    const tgt = [0, 1, 2].map((k) => cr(a[2][k], b[2][k], c[2][k], d[2][k]));
    pos[1] = Math.max(14, pos[1]);
    return [pos, tgt];
  }
  let anchors = [];
  function measure() {
    const chs = $$("[data-t]", $("main"));
    anchors = chs.map((el) => ({ y: el.getBoundingClientRect().top + scrollY - innerHeight * 0.3, t: parseFloat(el.dataset.t) }));
    anchors[0].y = 0;
    const f = $(".foot"); if (f) anchors.push({ y: f.getBoundingClientRect().top + scrollY - innerHeight * 0.3, t: 29 });
    anchors.sort((a, b) => a.y - b.y);
  }
  function tAt(y) {
    if (!anchors.length) return 0;
    if (y <= anchors[0].y) return anchors[0].t;
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i], b = anchors[i + 1];
      if (y < b.y) return lerp(a.t, b.t, (y - a.y) / (b.y - a.y || 1));
    }
    return anchors[anchors.length - 1].t;
  }
  function yAt(T) {
    for (let i = 0; i < anchors.length - 1; i++) { const a = anchors[i], b = anchors[i + 1]; if (T >= a.t && T <= b.t) return lerp(a.y, b.y, (T - a.t) / (b.t - a.t || 1)); }
    return T <= anchors[0].t ? 0 : anchors[anchors.length - 1].y;
  }
  const NOTES = [
    [0, 2, "Sutra is still pouring till 4 AM on weekends.", "/nightlife/sutra-gastropub/"],
    [2, 5, "Just cabs, stray dogs and you.", "/commute/"],
    [5, 8, "Birders are already at Sultanpur with a flask of chai.", "/events/sultanpur-birdwalk/"],
    [8, 11, "Filter coffee o’clock at 32nd Avenue, and NH-48 is crawling.", "/cafes/carnatic-cafe/"],
    [11, 15, "Mall hours. The Galleria fountain is filling up.", "/malls/galleria-market/"],
    [15, 17, "Check-in time at the Oberoi.", "/hotels/the-oberoi/"],
    [17, 19, "Golden hour on the Aravalli ridge. Leave now.", "/events/aravalli-sunset/"],
    [19, 22, "CyberHub is lit and Burma Burma has a waitlist.", "/malls/cyberhub/"],
    [22, 24, "The one chill dinner has quietly become three bars.", "/nightlife/"]
  ];
  function nowTarget() { const h = istHour(); return h < 0.5 ? 0 : h < 5 ? h + 24 : h; }
  if (isHome) {
    const nt = $("[data-now-time]"), nn = $("[data-now-note]");
    const paintNow = () => {
      const h = istHour(); if (nt) { nt.textContent = fmt12(h); nt.closest(".hero__now").hidden = false; }
      const n = NOTES.find((x) => h >= x[0] && h < x[1]);
      if (nn && n) nn.innerHTML = `<a href="${n[3]}">${esc(n[2])}</a>`;
    };
    paintNow(); setInterval(paintNow, 30000);
    $$("[data-jump-now]").forEach((b) => b.addEventListener("click", () => { measure(); scrollToY(yAt(nowTarget())); }));
  }

  // sideways malls and the hotel lift: sized to their content
  const hs = $(".hs"), hsTrack = hs && $(".hs__track", hs), hsBar = hs && $(".hs__bar", hs);
  const lift = $(".lift");
  function sizeScenes() {
    if (hs && hsTrack) {
      const dist = Math.max(0, hsTrack.scrollWidth - innerWidth);
      hs.style.height = (innerHeight + dist) + "px"; hs._dist = dist;
    }
    if (lift) { const n = +getComputedStyle(lift).getPropertyValue("--n") || 5; lift.style.height = (innerHeight * (1 + n * 0.62)) + "px"; lift._n = n; }
    if (isHome) measure();
  }
  sizeScenes();
  addEventListener("resize", () => sizeScenes());
  addEventListener("load", () => sizeScenes());
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(sizeScenes);

  let floor = 1, floorBusy = false, floorQueued = 0;
  const liftLed = lift && ledOf($(".lift__led canvas", lift));
  function goFloor(n) {
    if (!lift || n === floor) return;
    if (floorBusy) { floorQueued = n; return; }
    floorBusy = true;
    const up = n > floor; const arrow = $(".lift__arrow", lift); arrow.classList.toggle("is-down", !up);
    lift.classList.add("is-moving");
    setTimeout(() => {
      floor = n;
      $$(".floor", lift).forEach((f) => (f.hidden = +f.dataset.floor !== n));
      $$(".lift__b", lift).forEach((b) => b.classList.toggle("is-on", +b.dataset.go === n));
      const l = ledOf($(".lift__led canvas", lift)); if (l) l.set(String(n));
      Sound.ding();
      setTimeout(() => { lift.classList.remove("is-moving"); floorBusy = false; if (floorQueued && floorQueued !== floor) { const q = floorQueued; floorQueued = 0; goFloor(q); } else floorQueued = 0; }, 260);
    }, reduce ? 0 : 430);
  }
  if (lift) {
    $$(".lift__b", lift).forEach((b) => b.addEventListener("click", () => {
      const n = +b.dataset.go, top = lift.getBoundingClientRect().top + scrollY, span = lift.offsetHeight - innerHeight;
      scrollToY(top + span * ((n - 0.5) / lift._n));
    }));
  }

  // birds at dawn
  const birdsCv = $(".birds");
  let birds = null;
  if (birdsCv && !reduce) {
    const ctx = birdsCv.getContext("2d"); const N = fine ? 110 : 55; const B = [];
    const mouse = { x: -9999, y: -9999 };
    let W = 0, H = 0, dpr = 1;
    const size = () => { const r = birdsCv.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; birdsCv.width = W * dpr; birdsCv.height = H * dpr; };
    size(); addEventListener("resize", size);
    for (let i = 0; i < N; i++) B.push({ x: Math.random() * W, y: Math.random() * H * 0.6, vx: 1 + Math.random(), vy: (Math.random() - 0.5) * 0.4, f: Math.random() * 6 });
    addEventListener("pointermove", (e) => { const r = birdsCv.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; }, { passive: true });
    birds = (dt) => {
      const r = birdsCv.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const tone = root.dataset.tone === "day" ? "rgba(20,18,40,.82)" : "rgba(10,8,25,.85)";
      ctx.strokeStyle = tone; ctx.lineWidth = 1.6; ctx.lineCap = "round";
      for (const b of B) {
        let ax = 0, ay = 0, cx = 0, cy = 0, n = 0;
        for (const o of B) { if (o === b) continue; const dx = o.x - b.x, dy = o.y - b.y, d2 = dx * dx + dy * dy; if (d2 < 2500) { ax += o.vx; ay += o.vy; cx += o.x; cy += o.y; n++; if (d2 < 220) { b.vx -= dx * 0.004; b.vy -= dy * 0.004; } } }
        if (n) { b.vx += (ax / n - b.vx) * 0.04 + (cx / n - b.x) * 0.0006; b.vy += (ay / n - b.vy) * 0.04 + (cy / n - b.y) * 0.0006; }
        const mx = b.x - mouse.x, my = b.y - mouse.y, md = mx * mx + my * my;
        if (md < 16000) { const k = (16000 - md) / 16000 * 0.9; b.vx += mx / Math.sqrt(md + 1) * k; b.vy += my / Math.sqrt(md + 1) * k; }
        b.vx += 0.012; b.vy += (H * 0.3 - b.y) * 0.00004;
        const sp = Math.hypot(b.vx, b.vy), mxs = 3.4, mns = 1.2;
        if (sp > mxs) { b.vx *= mxs / sp; b.vy *= mxs / sp; } else if (sp < mns) { b.vx *= mns / sp; b.vy *= mns / sp; }
        b.x += b.vx * dt * 60; b.y += b.vy * dt * 60;
        if (b.x > W + 20) b.x = -20; if (b.x < -30) b.x = W + 10; if (b.y < -20) b.y = H * 0.7; if (b.y > H + 20) b.y = 0;
        b.f += dt * (8 + sp * 2);
        const w = 5 + Math.sin(b.f) * 3.2, a = Math.atan2(b.vy, b.vx), c = Math.cos(a), s = Math.sin(a);
        const px = (u, v) => [b.x + u * c - v * s, b.y + u * s + v * c];
        const l = px(-4, -w), m = px(0, 0), rr = px(-4, w);
        ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.quadraticCurveTo(...px(-1, -w * 0.3), m[0], m[1]); ctx.quadraticCurveTo(...px(-1, w * 0.3), rr[0], rr[1]); ctx.stroke();
      }
    };
  }

  // neon wall switches on as it arrives
  const wall = $(".neonwall");
  if (wall && "IntersectionObserver" in window) {
    new IntersectionObserver((en, o) => en.forEach((x) => { if (x.isIntersecting) { $$(".neon", wall).forEach((n) => n.classList.add("is-on")); o.disconnect(); if (Sound.on) Sound.buzz(); } }), { threshold: 0.25 }).observe(wall);
    $$(".neon", wall).forEach((n) => n.addEventListener("pointerenter", () => Sound.buzz()));
  } else if (wall) $$(".neon", wall).forEach((n) => n.classList.add("is-on"));

  // filter coffee pour
  $$("[data-pour]").forEach((el) => {
    const btn = $(".pour__btn", el), tum = $(".pour__tumbler", el), stream = $(".pour__stream", el), froth = $(".pour__froth", el), cmEl = $(".pour__cm", el), verdict = $(".pour__verdict", el);
    let pouring = false, lift0 = 0, best = 0, raf = 0, last = 0, frothV = 0.2;
    const VERD = [[12, "That’s a drip. Lift it higher."], [30, "Decent. An aunty somewhere would still redo it."], [48, "Now that’s froth. Malleshwaram approves."], [999, "A metre-long pour. Respect."]];
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
      lift0 = pouring ? Math.min(1, lift0 + dt * 0.55) : Math.max(0, lift0 - dt * 2.2);
      if (pouring) frothV = Math.min(1, frothV + dt * (0.15 + lift0 * 0.6));
      const L = lift0 * 118;
      tum.style.transform = `translateY(${-L}px) rotate(${pouring ? -6 * lift0 : 0}deg)`; tum.style.transformOrigin = "150px 180px";
      stream.setAttribute("d", `M150 ${228 - L} L150 296`);
      froth.style.transform = `scaleY(${0.2 + frothV * 1.8})`;
      const cm = Math.round(lift0 * 62);
      if (pouring) best = Math.max(best, cm);
      cmEl.textContent = pouring ? cm : best;
      if (pouring || lift0 > 0) raf = requestAnimationFrame(frame); else raf = 0;
    };
    const start = (e) => { if (e) e.preventDefault(); if (pouring) return; pouring = true; best = 0; el.classList.add("is-pouring"); el.classList.remove("is-done"); verdict.textContent = "Keep holding. Higher means frothier."; Sound.pour(true); last = performance.now(); if (!raf) raf = requestAnimationFrame(frame); };
    const stop = () => { if (!pouring) return; pouring = false; el.classList.remove("is-pouring"); el.classList.add("is-done"); Sound.pour(false); verdict.textContent = (VERD.find((v) => best < v[0]) || VERD[3])[1] + ` Best pour: ${best} cm.`; if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    btn.addEventListener("pointerdown", start); addEventListener("pointerup", stop); addEventListener("pointercancel", stop); btn.addEventListener("pointerleave", () => { if (pouring && !fine) return; });
    btn.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) start(e); });
    btn.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") stop(); });
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  });

  // the commute estimate, shared by the mini planner and the full calculator
  const hav = (a, b) => { const R = 6371, r = (d) => (d * Math.PI) / 180, dLa = r(b.lat - a.lat), dLo = r(b.lng - a.lng); const x = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  const roadKm = (a, b) => Math.max(0.4, hav(a, b) * 1.35);
  const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`);
  const estimate = (a, b) => { const km = roadKm(a, b), car = (km / 22) * 60 + 4; return { km, air: hav(a, b), car, peak: car * 1.6, bike: (km / 27) * 60 + 2, metro: (km / 23) * 60 + 12, fare: Math.round((30 + km * 14) / 5) * 5 }; };

  $$("[data-mini]").forEach((el) => {
    const sel = $("[data-mini-from]", el), chips = $$(".chip", el), path = $(".mini__path", el), auto = $(".mini__auto", el), road = $(".mini__road", el), link = $("[data-mini-link]", el);
    const pins = GW.pins || [], origins = GW.origins || [];
    let to = (chips.find((c) => c.classList.contains("is-on")) || chips[0]).dataset.to, anim = 0;
    const place = (t) => {
      const L = path.getTotalLength(), p = path.getPointAtLength(t * L), p2 = path.getPointAtLength(Math.min(L, t * L + 2));
      const svg = path.ownerSVGElement, bb = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
      const sx = bb.width / vb.width, sy = bb.height / vb.height, rb = road.getBoundingClientRect();
      const x = bb.left - rb.left + p.x * sx, y = bb.top - rb.top + p.y * sy, ang = Math.atan2((p2.y - p.y) * sy, (p2.x - p.x) * sx);
      auto.style.transform = `translate(${x}px, ${y}px) translate(-50%, -70%) rotate(${clamp(ang * 57.3, -30, 30)}deg)`;
    };
    const run = () => {
      const o = origins.find((x) => x.id === sel.value) || origins[0], d = pins.find((p) => p.id === to);
      if (!o || !d) return;
      const r = estimate(o, d);
      const set = (k, v) => { const n = $(`[data-mini-${k}]`, el); if (n) n.textContent = v; };
      set("car", mins(r.car)); set("auto", mins(r.bike)); set("metro", mins(r.metro)); set("km", r.km.toFixed(1) + " km");
      if (link) link.href = `/commute/?from=${o.id}&to=${d.id}`;
      cancelAnimationFrame(anim);
      if (reduce) { place(1); return; }
      const dur = 900 + Math.min(1800, r.car * 25), t0 = performance.now();
      Sound.honk();
      const step = (now) => { const p = clamp((now - t0) / dur, 0, 1), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; place(e); if (p < 1) anim = requestAnimationFrame(step); };
      anim = requestAnimationFrame(step);
    };
    chips.forEach((c) => c.addEventListener("click", () => { to = c.dataset.to; chips.forEach((x) => { x.classList.toggle("is-on", x === c); x.setAttribute("aria-pressed", x === c); }); run(); }));
    sel.addEventListener("change", run);
    place(0);
    if ("IntersectionObserver" in window) new IntersectionObserver((en, ob) => en.forEach((x) => { if (x.isIntersecting) { ob.disconnect(); run(); } }), { threshold: 0.4 }).observe(el); else run();
    addEventListener("resize", () => place(1));
  });

  // slot machine
  $$("[data-slots]").forEach((el) => {
    const reels = $$(".sreel", el), out = $(".slots__out", el), keys = Object.keys(GW.personas || {});
    let busy = false;
    const H = () => reels[0].getBoundingClientRect().height || 104;
    const spin = () => {
      if (busy || !keys.length) return; busy = true;
      el.classList.add("is-pulled"); setTimeout(() => el.classList.remove("is-pulled"), 450);
      const k = keys[Math.floor(Math.random() * keys.length)], ki = keys.indexOf(k), p = GW.personas[k];
      out.innerHTML = `<p class="slots__idle">Spinning…</p>`;
      reels.forEach((r, i) => {
        const ul = $("ul", r), h = H(), n = keys.length;
        const target = (n * 2 + ki) * h;
        r.classList.add("is-spinning");
        if (reduce) { ul.style.transform = `translateY(${-target}px)`; r.classList.remove("is-spinning"); return; }
        ul.animate([{ transform: "translateY(0)" }, { transform: `translateY(${-target}px)` }], { duration: 1100 + i * 450, easing: "cubic-bezier(.2,.75,.25,1.04)", fill: "forwards" })
          .onfinish = () => { r.classList.remove("is-spinning"); Sound.tick(); };
      });
      Sound.tone(300, 0.1, "square", 0.04);
      setTimeout(() => {
        busy = false;
        out.innerHTML = `<div class="slots__res"><h3>${esc(p.name)}</h3><p class="hi" lang="hi">${esc(p.hi)}</p><p>${esc(p.about)}</p><a class="btn btn--amber" href="/personality-test/#you-are-${k}">See my full plan</a> <a class="more" href="/personality-test/">Take the five-question test</a></div>`;
        Sound.chime();
      }, reduce ? 0 : 1100 + reels.length * 450);
    };
    $(".slots__lever", el).addEventListener("click", spin);
    $(".slots__spin", el).addEventListener("click", spin);
  });

  // Instagram: load the official embed when the phone comes near, tilt the phone with the pointer
  const phone = $("[data-ig]");
  if (phone) {
    const load = () => {
      if (window.instgrm && window.instgrm.Embeds) { window.instgrm.Embeds.process(); return; }
      const s = document.createElement("script"); s.async = true; s.src = "https://www.instagram.com/embed.js";
      s.onload = () => { if (window.instgrm && window.instgrm.Embeds) window.instgrm.Embeds.process(); };
      document.body.appendChild(s);
    };
    if ("IntersectionObserver" in window) new IntersectionObserver((en, ob) => en.forEach((x) => { if (x.isIntersecting) { ob.disconnect(); load(); } }), { rootMargin: "600px" }).observe(phone); else load();
    if (fine && !reduce) {
      const box = phone.closest(".insta");
      box.addEventListener("pointermove", (e) => { const r = box.getBoundingClientRect(); phone.style.setProperty("--ry", ((e.clientX - r.left) / r.width - 0.5) * 18 + "deg"); phone.style.setProperty("--rx", -((e.clientY - r.top) / r.height - 0.5) * 10 + "deg"); });
      box.addEventListener("pointerleave", () => { phone.style.removeProperty("--ry"); phone.style.removeProperty("--rx"); });
    }
  }

  // footer: honk the autos, push the letters around
  $$(".jam__auto").forEach((a) => a.addEventListener("click", () => { a.classList.remove("is-honk"); void a.offsetWidth; a.classList.add("is-honk"); Sound.honk(); setTimeout(() => a.classList.remove("is-honk"), 950); }));
  const word = $(".word");
  if (word && fine && !reduce) {
    const ls = $$("span", word);
    let on = false, px = 0, py = 0;
    const foot = $(".foot");
    foot.addEventListener("pointermove", (e) => { px = e.clientX; py = e.clientY; if (!on) { on = true; requestAnimationFrame(push); } });
    foot.addEventListener("pointerleave", () => { on = false; ls.forEach((l) => (l.style.transform = "")); });
    const push = () => {
      if (!on) return;
      ls.forEach((l) => {
        const r = l.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = cx - px, dy = cy - py, d = Math.hypot(dx, dy);
        const k = Math.max(0, 1 - d / 260);
        l.style.transform = k ? `translate(${dx / d * k * 40}px, ${dy / d * k * 60 - k * 20}px) rotate(${dx / d * k * 14}deg)` : "";
      });
      requestAnimationFrame(push);
    };
  }

  /* ---------------------------------------------------------------- the main loop: scroll, clock, scenes */
  let lastT = performance.now(), T = isHome ? 0 : baseHour, lastStill = 0;
  function loop(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    if (SS.active) {
      SS.cur = lerp(SS.cur, SS.target, 1 - Math.pow(1 - 0.11, dt * 60));
      if (Math.abs(SS.target - SS.cur) < 0.6) { SS.cur = SS.target; SS.active = false; }
      scrollTo(0, SS.cur);
    }
    const y = scrollY;
    const clockIdle = isHome && !phoneMQ.matches;
    if (hud && !$(".overlay:not([hidden])")) {
      if (y > lastY + 6 && y > 400) { hud.classList.add("is-hidden"); root.classList.add("hud-off"); if (clockEl && !clockIdle) clockEl.classList.add("is-hidden"); }
      else if (y < lastY - 6 || y < 200) { hud.classList.remove("is-hidden"); root.classList.remove("hud-off"); if (clockEl) clockEl.classList.remove("is-hidden"); }
    }
    if (clockEl) {
      if (clockIdle) {
        if (Math.abs(y - lastY) > 0.5) { clockEl.classList.remove("is-idle", "is-hidden"); idleAt = now + 1400; }
        else if (now > idleAt && y > 200) clockEl.classList.add("is-idle");
      } else clockEl.classList.remove("is-idle");
    }
    lastY = y;
    if (isHome) {
      T = tAt(y);
      if (reduce) {
        // no camera flight for reduced motion: show one still per chapter
        let still = anchors.length ? anchors[0].t : 0;
        for (const an of anchors) if (y >= an.y - 1) still = an.t;
        T = still;
        if (city && still !== lastStill) { lastStill = still; const [p, t] = camAt(still); city.setCamera(p, t, true); city.setHour(still, true); city.renderOnce(); }
      } else if (city) { const [p, t] = camAt(T); city.setCamera(p, t); city.setHour(T); }
      setTone(T);
      showClock(T);
      if (Sound.on) Sound.ambience(T);
    } else {
      const h = body.dataset.hour === "live" ? istHour() : baseHour;
      showClock(body.dataset.hour === "live" ? h : istHour());
      if (Sound.on) Sound.ambience(h);
    }
    if (hs && hs._dist != null) {
      const top = hs.getBoundingClientRect().top + y, p = clamp((y - top) / Math.max(1, hs.offsetHeight - innerHeight), 0, 1);
      hsTrack.style.transform = `translate3d(${-p * hs._dist}px,0,0)`;
      if (hsBar) hsBar.style.setProperty("--p", p.toFixed(4));
    }
    if (lift && lift._n) {
      const r = lift.getBoundingClientRect(), p = clamp(-r.top / Math.max(1, lift.offsetHeight - innerHeight), 0, 0.9999);
      if (r.top < innerHeight && r.bottom > 0) { const n = Math.floor(p * lift._n) + 1; if (n !== floor) goFloor(n); }
    }
    if (birds) birds(dt);
    LEDS.forEach((l) => l.tick(dt));
    requestAnimationFrame(loop);
  }

  /* ---------------------------------------------------------------- the intro (first visit to the home page) */
  function startIntro() {
    const intro = $("#intro");
    if (!intro || !root.classList.contains("intro-on")) { if (isHome) revealHero(); return; }
    initLeds(intro);
    const pctEl = $("#introPct"), bar = $(".intro__bar span", intro), skip = $("#introSkip"), board = $(".intro__board", intro);
    const iled = ledOf($(".intro__led", intro));
    let done = false, p = 0, readyAt = 0;
    const t0 = performance.now(), minDur = 2100;
    if (iled) { iled.reveal = 0; iled.draw(); }
    if (city) { city.setCamera([-700, 950, 1900], [180, 0, -700], true); city.setHour(0, true); }
    const tick = (now) => {
      if (done) return;
      const ready = (now - t0) / minDur;
      p = Math.min(1, ready);
      const pct = Math.round(p * 100);
      pctEl.textContent = pct + "%"; bar.style.width = pct + "%";
      if (iled) { iled.reveal = p; iled.draw(); }
      if (p >= 1) {
        if (!readyAt) { readyAt = now; board.classList.add("is-ready"); Sound.ding(); }
        if (now - readyAt > 520) { finish(); return; }
      }
      requestAnimationFrame(tick);
    };
    function finish(fast) {
      if (done) return; done = true;
      if (iled) { iled.reveal = 1; iled.draw(); }
      try { sessionStorage.setItem("gw-intro", "1"); } catch (e) {}
      intro.classList.add("is-open");
      Sound.chime();
      if (city && !fast) { city.fly([-700, 950, 1900], [180, 0, -700], camAttr.slice(0, 3), camAttr.slice(3, 6), 3.2); city.wake(2.8, [180, -700]); }
      else if (city) city.setCamera(camAttr.slice(0, 3), camAttr.slice(3, 6), true);
      setTimeout(() => { root.classList.remove("intro-on"); root.classList.add("intro-done"); revealHero(); }, fast ? 50 : 700);
      setTimeout(() => { intro.remove(); }, fast ? 400 : 1500);
    }
    skip.addEventListener("click", () => finish(true));
    addEventListener("keydown", (e) => { if (e.key === "Escape" || e.key === "Enter") finish(true); }, { once: true });
    addEventListener("wheel", () => finish(true), { once: true, passive: true });
    addEventListener("touchmove", () => finish(true), { once: true, passive: true });
    requestAnimationFrame(tick);
  }
  function revealHero() {
    const t = $(".hero__title");
    if (t) { t.classList.add("is-in"); }
    if (!reduce) $$(".hero__inner > *, .hero__now").forEach((el, i) => el.animate([{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }], { duration: 900, delay: 350 + i * 110, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }));
  }

  /* ---------------------------------------------------------------- FAQ, quiz, matcher, poll, commute, about */
  const ff = $("#faqFilter");
  if (ff) {
    const items = $$(".qas--full .qa"), cnt = $(".faqbar__count"), emp = $(".faq__empty");
    let cat = "all";
    const apply = () => {
      const q = ff.value.toLowerCase().trim(); let n = 0;
      items.forEach((d) => { const ok = (cat === "all" || d.dataset.fcat === cat) && (!q || d.textContent.toLowerCase().includes(q)); d.hidden = !ok; if (ok) n++; if (q && ok) d.open = true; });
      cnt.textContent = `Showing ${n} of ${items.length}`; emp.hidden = n > 0;
    };
    ff.addEventListener("input", apply);
    $$(".faqbar .tog").forEach((c) => c.addEventListener("click", () => { cat = c.dataset.fcat; $$(".faqbar .tog").forEach((x) => { x.classList.toggle("is-on", x === c); x.setAttribute("aria-pressed", x === c); }); apply(); }));
    $$("[data-faq]").forEach((b) => b.addEventListener("click", () => items.forEach((d) => { if (!d.hidden) d.open = b.dataset.faq === "open"; })));
    apply();
  }
  const openHash = () => { const id = location.hash.slice(1); const d = id && document.getElementById(id); if (d && d.tagName === "DETAILS") { d.open = true; setTimeout(() => d.scrollIntoView({ block: "start" }), 50); } };
  openHash(); addEventListener("hashchange", openHash);

  const form = $("#quizForm");
  if (form) {
    const steps = $$(".quiz__q", form), err = $(".quiz__err", form), result = $("#result"), prog = $(".quiz__progress span", form);
    const bBack = $('[data-quiz="back"]', form), bNext = $('[data-quiz="next"]', form), bSub = $('[data-quiz="submit"]', form);
    let cur = 0;
    function show(i) {
      cur = i; err.textContent = "";
      steps.forEach((s, j) => s.classList.toggle("is-on", j === i));
      prog.style.width = ((i + 1) / steps.length * 100) + "%";
      bBack.hidden = i === 0; bNext.hidden = i === steps.length - 1; bSub.hidden = i !== steps.length - 1;
    }
    const answered = (i) => !!$("input:checked", steps[i]);
    bNext.addEventListener("click", () => { if (!answered(cur)) { err.textContent = "Pick one option to continue."; return; } show(cur + 1); $("input", steps[cur]).focus({ preventScroll: true }); });
    bBack.addEventListener("click", () => show(Math.max(0, cur - 1)));
    form.addEventListener("change", (e) => {
      if (!e.target.matches("input[type=radio]")) return;
      err.textContent = ""; Sound.tick();
      const at = cur;
      if (at < steps.length - 1) setTimeout(() => { if (cur === at) show(at + 1); }, reduce ? 0 : 320);
    });
    const PCOL = { aesthete: ["#FF8A4C", "#FFC61A"], street: ["#FFC61A", "#17B85F"], night: ["#FF3B8B", "#9B6BFF"], nature: ["#17B85F", "#22C7FF"] };
    function render(key, count) {
      const p = GW.personas && GW.personas[key]; if (!p) return;
      const match = Math.min(98, 62 + (count || 5) * 7), no = String(Math.floor(100000 + Math.random() * 899999)), c = PCOL[key] || ["#FFB01F", "#FF3B8B"];
      result.innerHTML = `<article class="card" style="--c1:${c[0]};--c2:${c[1]}">
        <div class="card__side"><span class="card__chip" aria-hidden="true"></span><p class="card__brand">Gurgonewild Metro card</p><p class="card__no">No. ${no}</p></div>
        <div class="card__main">
          <p class="card__match">${match}% vibe match</p>
          <h2 class="card__name">${esc(p.name)}</h2>
          <p class="card__hi" lang="hi">${esc(p.hi)}</p>
          <p class="card__about">${esc(p.about)}</p>
          <ul class="card__traits">${p.traits.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
          <ol class="card__plan">${p.plan.map((s) => `<li><small>${esc(s.slot)}, ${esc(s.time)}</small><a href="${s.url}">${esc(s.name)}</a><p>${esc(s.text)}</p></li>`).join("")}</ol>
          <div class="card__acts"><button type="button" class="btn btn--dark" data-r="copy">Copy my plan</button><button type="button" class="btn btn--ghost" data-r="share">Share my result</button><a class="btn btn--ghost" href="/playlists/#playlist-${p.playlist}">Soundtrack: ${esc(p.playlistName)}</a><button type="button" class="textbtn" data-r="again">Retake the test</button></div>
        </div></article>`;
      result.hidden = false; result.focus({ preventScroll: true });
      setTimeout(() => scrollToY(result.getBoundingClientRect().top + scrollY - 90), 30);
      history.replaceState(null, "", "#you-are-" + key);
      Sound.chime();
      $('[data-r="copy"]', result).addEventListener("click", () => copy(`I’m ${p.name} on the Gurgonewild personality test.\n` + p.plan.map((s) => `${s.time}: ${s.name}. ${s.text}`).join("\n") + `\n${location.origin}/personality-test/`, "Plan copied"));
      $('[data-r="share"]', result).addEventListener("click", () => copy(`${location.origin}/personality-test/#you-are-${key}`, "Result link copied"));
      $('[data-r="again"]', result).addEventListener("click", () => { form.reset(); result.hidden = true; show(0); scrollToY(form.getBoundingClientRect().top + scrollY - 100); history.replaceState(null, "", location.pathname); });
    }
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const missing = steps.findIndex((s, i) => !answered(i));
      if (missing > -1) { show(missing); err.textContent = "Pick one option to continue."; return; }
      const tally = {}; let first = null;
      steps.forEach((s) => { const v = $("input:checked", s).value; tally[v] = (tally[v] || 0) + 1; if (!first) first = v; });
      const top = Object.keys(tally).sort((a, b) => tally[b] - tally[a] || (a === first ? -1 : b === first ? 1 : 0))[0];
      render(top, tally[top]);
    });
    show(0);
    const m = location.hash.match(/^#you-are-(\w+)/);
    if (m && GW.personas && GW.personas[m[1]]) render(m[1], 5);
  }
  const matcher = $("#matcher");
  if (matcher) {
    const out = $(".matcher__out", matcher), val = (g) => $(`[data-group="${g}"] .is-on`, matcher).dataset.val;
    const draw = () => {
      const r = GW.mood && GW.mood[val("mood") + "|" + val("budget")]; if (!r) return;
      const id = r.url.split("/").filter(Boolean).pop().split("#").pop(), pin = (GW.pins || []).find((p) => p.id === id);
      out.innerHTML = `<div class="mout"><small>Your match</small><b><a href="${r.url}">${esc(r.name)}</a></b><p>${esc(r.text)}</p><p><a href="${r.url}">Take me there</a>${pin ? ` · <a href="/commute/?to=${pin.id}">Travel time</a>` : ""}</p></div>`;
    };
    $$("[data-group] .tog", matcher).forEach((c) => c.addEventListener("click", () => { $$(".tog", c.parentElement).forEach((x) => { x.classList.toggle("is-on", x === c); x.setAttribute("aria-pressed", x === c); }); draw(); Sound.tick(); }));
    draw();
  }
  const poll = $("#poll");
  if (poll) {
    const opts = $$(".poll__opt", poll), total = $(".poll__total", poll);
    let mine = store.get("gw-poll", null);
    const draw = () => {
      if (mine === null) { total.textContent = ""; return; }
      const counts = GW.poll.map((v, i) => v + (i === mine ? 1 : 0)), sum = counts.reduce((a, b) => a + b, 0);
      opts.forEach((o, i) => { const pct = Math.round((counts[i] / sum) * 100); $(".poll__pct", o).textContent = pct + "%"; $(".poll__bar span", o).style.width = pct + "%"; o.classList.toggle("is-mine", i === mine); o.setAttribute("aria-pressed", i === mine); });
      poll.classList.add("is-voted"); total.textContent = `${sum} votes so far.`;
    };
    opts.forEach((o) => o.addEventListener("click", () => { mine = Number(o.dataset.poll); store.set("gw-poll", mine); draw(); toast("Vote counted. Thank you."); Sound.tick(); }));
    draw();
  }

  const pinsEl = $("#pins");
  if (pinsEl) {
    const pins = GW.pins || [], origins = GW.origins || [];
    const CAT_C = { cafes: "#FF6A2B", nightlife: "#FF3B8B", malls: "#FFC61A", hotels: "#4D6BFF", events: "#17B85F" };
    const params = new URLSearchParams(location.search);
    const sel = $("#origin"), note = $("#originNote"), croad = $(".croad");
    let origin = origins.find((o) => o.id === params.get("from")) || origins[0];
    let dest = pins.find((p) => p.id === params.get("to")) || pins.find((p) => p.id === "cyberhub") || pins[0];
    let cat = "all";
    sel.value = origin.id;
    function drawPins() {
      const list = pins.filter((p) => cat === "all" || p.cat === cat).map((p) => [roadKm(origin, p), p]).sort((a, b) => a[0] - b[0]);
      pinsEl.innerHTML = list.map(([km, p]) => `<li><button type="button" class="pin${p.id === dest.id ? " is-on" : ""}" data-id="${p.id}" aria-pressed="${p.id === dest.id}" style="--c:${CAT_C[p.cat]}"><b>${esc(p.name)}</b><span>${esc(p.area)}, ${km.toFixed(1)} km</span></button></li>`).join("");
    }
    function calc(scroll) {
      const r = estimate(origin, dest);
      $("#rFrom").textContent = origin.name; $("#rTo").textContent = dest.name;
      $("#sRoad").textContent = r.km.toFixed(1) + " km"; $("#sAir").textContent = `about ${r.air.toFixed(1)} km as the crow flies`;
      $("#sCar").textContent = mins(r.car); $("#sPeak").textContent = `Peak hours: ${mins(r.peak)}`;
      $("#sBike").textContent = mins(r.bike); $("#sFare").textContent = `Auto fare: about ₹${r.fare}`;
      $("#sMetro").textContent = mins(r.metro);
      const q = encodeURIComponent(`${dest.name}, ${dest.area}, Gurugram`), frame = $("#cmap"), src = `https://maps.google.com/maps?q=${q}&z=15&output=embed`;
      if (frame.getAttribute("src") !== src) frame.setAttribute("src", src);
      const o = origin.text ? encodeURIComponent(origin.text + ", Gurugram") : `${origin.lat},${origin.lng}`;
      $("#gmaps").href = `https://www.google.com/maps/dir/?api=1&origin=${o}&destination=${q}&travelmode=driving`;
      const ab = $("#aboutPlace"); ab.href = dest.url; ab.textContent = `About ${dest.name.split(",")[0]}`;
      if (origin.id) { const u = new URL(location.href); u.searchParams.set("from", origin.id); u.searchParams.set("to", dest.id); history.replaceState(null, "", u.pathname + u.search + location.hash); }
      if (croad) { croad.classList.remove("is-go"); void croad.offsetWidth; croad.classList.add("is-go"); }
      if (scroll && innerWidth < 1024) setTimeout(() => scrollToY($("#cresult").getBoundingClientRect().top + scrollY - 90), 30);
    }
    pinsEl.addEventListener("click", (e) => {
      const b = e.target.closest(".pin"); if (!b) return;
      dest = pins.find((p) => p.id === b.dataset.id);
      $$(".pin", pinsEl).forEach((x) => { x.setAttribute("aria-pressed", x === b); x.classList.toggle("is-on", x === b); }); calc(true); Sound.honk();
    });
    $$(".cpanel--to .tog").forEach((c) => c.addEventListener("click", () => { cat = c.dataset.cat; $$(".cpanel--to .tog").forEach((x) => { x.classList.toggle("is-on", x === c); x.setAttribute("aria-pressed", x === c); }); drawPins(); }));
    sel.addEventListener("change", () => { origin = origins.find((o) => o.id === sel.value); note.textContent = ""; drawPins(); calc(); });
    $("#originForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const txt = $("#originText").value.trim(); if (!txt) return;
      const low = txt.toLowerCase(), num = (low.match(/sector\s*-?\s*(\d+)/) || low.match(/^(\d+)$/) || [])[1];
      let hit = num ? origins.find((o) => new RegExp(`sectors? ${num}\\b|sectors? \\d+–${num}\\b`, "i").test(o.name)) : null;
      if (!hit) hit = origins.find((o) => o.name.toLowerCase().split(/[\s/(),–]+/).some((w) => w.length > 3 && low.includes(w)));
      if (hit) { origin = hit; sel.value = hit.id; note.textContent = `Matched “${txt}” to ${hit.name}.`; }
      else { const base = origins.find((o) => o.id === sel.value) || origins[0]; origin = Object.assign({}, base, { id: null, text: txt, name: txt }); note.textContent = `We don’t have “${txt}” on our map, so the times below are estimated from ${base.name}. Google Maps will route from your exact address.`; }
      drawPins(); calc();
    });
    $("#gps").addEventListener("click", () => {
      if (!navigator.geolocation) { note.textContent = "Your browser can’t share its location. Pick your sector from the list instead."; return; }
      note.textContent = "Finding you…";
      navigator.geolocation.getCurrentPosition((pos) => { origin = { id: null, name: "Your current location", lat: pos.coords.latitude, lng: pos.coords.longitude }; note.textContent = "Using your current location."; drawPins(); calc(); },
        () => { note.textContent = "Location access was blocked. Pick your sector from the list instead."; }, { timeout: 10000 });
    });
    drawPins(); calc(params.has("to"));
  }

  // about: the month strip and seasons, and the Old vs New divider
  const mstrip = $(".mstrip");
  if (mstrip) {
    const m = istNow().getMonth(), li = $(`[data-month="${m}"]`, mstrip); if (li) li.classList.add("is-now");
    const season = { 0: "winter", 1: "spring", 2: "spring", 3: "summer", 4: "summer", 5: "summer", 6: "monsoon", 7: "monsoon", 8: "monsoon", 9: "festive", 10: "festive", 11: "winter" }[m];
    const s = document.getElementById("season-" + season); if (s) { const n = $(".season__now", s); if (n) n.hidden = false; }
  }
  $$("[data-split-slider]").forEach((sp) => {
    const h = $(".split__handle", sp);
    let drag = false;
    const set = (x) => { const r = sp.getBoundingClientRect(); sp.style.setProperty("--x", clamp((x - r.left) / r.width * 100, 4, 96) + "%"); };
    sp.addEventListener("pointerdown", (e) => { drag = true; sp.setPointerCapture(e.pointerId); set(e.clientX); });
    sp.addEventListener("pointermove", (e) => { if (drag) set(e.clientX); });
    sp.addEventListener("pointerup", () => { drag = false; });
    h.addEventListener("keydown", (e) => {
      const cur = parseFloat(sp.style.getPropertyValue("--x")) || 50;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); sp.style.setProperty("--x", clamp(cur + (e.key === "ArrowLeft" ? -5 : 5), 4, 96) + "%"); }
    });
  });

  /* ---------------------------------------------------------------- start */
  if (isHome) startIntro();
  requestAnimationFrame(loop);
})();
