/* sfx.js - code-rendered sound effects. Every sample is computed (modal resonators, filtered noise,
   envelopes); no recorded audio, no files. Deterministic: seeded RNG per recipe.
   Works in the browser (Sfx.play) and in Node (Sfx.render(name) -> Float32Array, Sfx.wav()).
   Method follows earshot's "forge" idea: model what strikes what, what rings, how long, in what room. */
(function (root) {
  const SR = 48000;
  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  function buf(sec) { return new Float32Array(Math.max(1, Math.floor(sec * SR))); }
  // exponential decay envelope with a 1.5 ms attack to avoid clicks
  function env(t, a, d) { return Math.min(1, t / a) * Math.exp(-t / d); }
  // modal resonator bank: array of [freq, decay s, gain]
  function modal(out, modes, t0 = 0, gain = 1, detune = 1) {
    for (const [f, d, g] of modes) {
      const w = 2 * Math.PI * f * detune / SR; const n = Math.min(out.length - t0, Math.floor(d * 6 * SR));
      for (let i = 0; i < n; i++) out[t0 + i] += Math.sin(w * i) * g * gain * env(i / SR, 0.0015, d);
    }
  }
  // state-variable filter noise (kind: 'lp' | 'bp' | 'hp'); cutoff can be a function of normalised time
  function noise(out, r, { t0 = 0, dur = out.length / SR, kind = 'lp', cut = 2000, q = 0.7, gain = 1, a = 0.002, d = 0.1 } = {}) {
    let lp = 0, bp = 0; const n = Math.min(out.length - t0, Math.floor(dur * SR));
    for (let i = 0; i < n; i++) {
      const c = typeof cut === 'function' ? cut(i / n) : cut;
      const f = 2 * Math.sin(Math.PI * Math.min(c, 20000) / SR);
      const x = r() * 2 - 1; lp += f * bp; const hp = x - lp - bp / q; bp += f * hp;
      const y = kind === 'lp' ? lp : kind === 'bp' ? bp : hp;
      out[t0 + i] += y * gain * env(i / SR, a, d);
    }
  }
  function sweep(out, { t0 = 0, dur = 0.2, f0 = 400, f1 = 800, gain = 1, d = 0.15, shape = 'sine' } = {}) {
    let ph = 0; const n = Math.min(out.length - t0, Math.floor(dur * SR));
    for (let i = 0; i < n; i++) {
      const u = i / n, f = f0 * Math.pow(f1 / f0, u); ph += 2 * Math.PI * f / SR;
      const s = shape === 'square' ? Math.sign(Math.sin(ph)) * 0.6 : shape === 'tri' ? (2 / Math.PI) * Math.asin(Math.sin(ph)) : Math.sin(ph);
      out[t0 + i] += s * gain * env(i / SR, 0.003, d);
    }
  }
  // tiny feedback-delay "room" computed, not an impulse response
  function room(out, mix = 0.25, ms = [29, 41, 53, 67], fb = 0.45) {
    const n = out.length, y = new Float32Array(n);
    for (const m of ms) { const dl = Math.floor(m * SR / 1000); for (let i = dl; i < n; i++) y[i] += (out[i - dl] + y[i - dl] * fb) * mix / ms.length; }
    for (let i = 0; i < n; i++) out[i] += y[i];
  }
  function norm(out, peak = 0.9) { let m = 0; for (const v of out) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < out.length; i++) out[i] *= peak / m; return out; }
  function fade(out, ms = 8) { const n = Math.floor(ms * SR / 1000); for (let i = 0; i < n && i < out.length; i++) out[out.length - 1 - i] *= i / n; return out; }

  const R = {
    click: (r) => { const o = buf(0.12); noise(o, r, { kind: 'hp', cut: 3000, d: 0.006, gain: 0.5 }); modal(o, [[1800, 0.012, 0.5], [3100, 0.008, 0.25]]); return norm(o, 0.7); },
    tick: (r) => { const o = buf(0.08); modal(o, [[2400, 0.01, 0.6], [4900, 0.006, 0.3]]); noise(o, r, { kind: 'hp', cut: 5000, d: 0.004, gain: 0.2 }); return norm(o, 0.5); },
    pop: (r) => { const o = buf(0.25); sweep(o, { f0: 300, f1: 900, dur: 0.09, d: 0.05 }); modal(o, [[1250, 0.05, 0.4], [2500, 0.03, 0.2]], 0, 1); return fade(norm(o, 0.7)); },
    coin: (r) => { const o = buf(0.6); modal(o, [[1318, 0.18, 0.6], [2637, 0.12, 0.35], [3951, 0.07, 0.15]], 0); modal(o, [[1760, 0.3, 0.6], [3520, 0.18, 0.3], [5300, 0.08, 0.12]], Math.floor(0.07 * SR)); return fade(norm(o, 0.7)); },
    buy: (r) => { const o = buf(0.7); [523, 659, 784].forEach((f, k) => modal(o, [[f, 0.16, 0.6], [f * 2, 0.1, 0.25], [f * 3.01, 0.05, 0.1]], Math.floor(k * 0.06 * SR))); return fade(norm(o, 0.7)); },
    jump: (r) => { const o = buf(0.3); sweep(o, { f0: 280, f1: 760, dur: 0.18, d: 0.12, shape: 'tri', gain: 0.8 }); noise(o, r, { kind: 'bp', cut: (u) => 800 + u * 2500, d: 0.08, gain: 0.12 }); return fade(norm(o, 0.7)); },
    land: (r) => { const o = buf(0.3); sweep(o, { f0: 140, f1: 60, dur: 0.12, d: 0.07, gain: 0.9 }); noise(o, r, { kind: 'lp', cut: 900, d: 0.05, gain: 0.5 }); return fade(norm(o, 0.75)); },
    slide: (r) => { const o = buf(0.4); noise(o, r, { kind: 'bp', cut: (u) => 3000 - u * 1800, q: 1.4, d: 0.2, gain: 0.5, dur: 0.4 }); return fade(norm(o, 0.5)); },
    hurt: (r) => { const o = buf(0.45); sweep(o, { f0: 420, f1: 90, dur: 0.35, d: 0.18, shape: 'square', gain: 0.5 }); noise(o, r, { kind: 'lp', cut: 1500, d: 0.08, gain: 0.5 }); return fade(norm(o, 0.75)); },
    death: (r) => { const o = buf(1.1); sweep(o, { f0: 500, f1: 50, dur: 0.9, d: 0.5, shape: 'square', gain: 0.5 }); noise(o, r, { kind: 'lp', cut: (u) => 2000 * (1 - u) + 100, d: 0.4, gain: 0.5, dur: 1 }); return fade(norm(o, 0.75), 30); },
    whoosh: (r) => { const o = buf(0.5); noise(o, r, { kind: 'bp', cut: (u) => 500 + 3500 * Math.sin(Math.PI * u), q: 1.1, d: 0.25, a: 0.12, gain: 1, dur: 0.5 }); return fade(norm(o, 0.6)); },
    swing: (r) => { const o = buf(0.4); noise(o, r, { kind: 'bp', cut: (u) => 900 + 2600 * u, q: 1.6, d: 0.14, a: 0.06, gain: 1, dur: 0.38 }); return fade(norm(o, 0.55)); },
    sword: (r) => { const o = buf(0.9); noise(o, r, { kind: 'hp', cut: 4000, d: 0.01, gain: 0.5 }); modal(o, [[1130, 0.35, 0.5], [2390, 0.22, 0.4], [4180, 0.12, 0.3], [6320, 0.07, 0.2]], 0); modal(o, [[170, 0.08, 0.6]]); room(o, 0.2); return fade(norm(o, 0.8)); },
    thud: (r) => { const o = buf(0.7); sweep(o, { f0: 90, f1: 38, dur: 0.3, d: 0.2, gain: 1 }); noise(o, r, { kind: 'lp', cut: 400, d: 0.06, gain: 0.7 }); room(o, 0.3); return fade(norm(o, 0.9)); },
    boom: (r) => { const o = buf(1.8); sweep(o, { f0: 75, f1: 26, dur: 1.2, d: 0.6, gain: 1 }); noise(o, r, { kind: 'lp', cut: (u) => 1200 * (1 - u) + 80, d: 0.5, gain: 0.8, dur: 1.5 }); room(o, 0.35, [37, 61, 89, 113], 0.55); return fade(norm(o, 0.92), 40); },
    splash: (r) => { const o = buf(0.7); noise(o, r, { kind: 'bp', cut: (u) => 1800 + 2000 * (1 - u), q: 0.8, d: 0.12, a: 0.01, gain: 1 }); for (let k = 0; k < 7; k++) { const t = Math.floor(r() * 0.3 * SR); sweep(o, { t0: t, f0: 700 + r() * 900, f1: 300 + r() * 300, dur: 0.05, d: 0.03, gain: 0.12 }); } return fade(norm(o, 0.6)); },
    step: (r) => { const o = buf(0.25); noise(o, r, { kind: 'bp', cut: 600 + r() * 300, q: 0.9, d: 0.035, gain: 1 }); return fade(norm(o, 0.4)); },
    bell: (r) => { const o = buf(3.2); modal(o, [[220, 1.6, 0.7], [440.5, 1.1, 0.5], [550, 0.8, 0.35], [661, 0.7, 0.3], [880, 0.5, 0.2], [1323, 0.3, 0.1]]); noise(o, r, { kind: 'hp', cut: 3000, d: 0.01, gain: 0.3 }); room(o, 0.35, [43, 71, 97, 131], 0.6); return fade(norm(o, 0.8), 80); },
    drum: (r) => { const o = buf(0.8); sweep(o, { f0: 130, f1: 60, dur: 0.25, d: 0.2, gain: 1 }); noise(o, r, { kind: 'lp', cut: 700, d: 0.05, gain: 0.5 }); room(o, 0.25); return fade(norm(o, 0.85)); },
    error: (r) => { const o = buf(0.35); sweep(o, { f0: 220, f1: 150, dur: 0.28, d: 0.2, shape: 'square', gain: 0.5 }); return fade(norm(o, 0.5)); },
    success: (r) => { const o = buf(1.0); [523, 659, 784, 1047].forEach((f, k) => modal(o, [[f, 0.22, 0.6], [f * 2, 0.12, 0.2]], Math.floor(k * 0.075 * SR))); room(o, 0.2); return fade(norm(o, 0.7), 30); },
    swipe: (r) => { const o = buf(0.3); noise(o, r, { kind: 'bp', cut: (u) => 1200 + 3000 * u, q: 0.9, d: 0.09, a: 0.04, gain: 1, dur: 0.28 }); return fade(norm(o, 0.4)); },
    spring: (r) => { const o = buf(0.5); sweep(o, { f0: 220, f1: 660, dur: 0.12, d: 0.08, shape: 'tri' }); modal(o, [[990, 0.12, 0.3], [1980, 0.07, 0.12]], Math.floor(0.06 * SR)); return fade(norm(o, 0.5)); },
    dash: (r) => { const o = buf(0.35); noise(o, r, { kind: 'bp', cut: (u) => 300 + 2500 * u, q: 1.2, d: 0.1, a: 0.02, gain: 1, dur: 0.3 }); sweep(o, { f0: 200, f1: 600, dur: 0.1, d: 0.06, gain: 0.3, shape: 'tri' }); return fade(norm(o, 0.55)); },
    roar: (r) => { const o = buf(1.6); const n = o.length; let ph = 0; for (let i = 0; i < n; i++) { const t = i / SR, f = 62 + 18 * Math.sin(t * 7) + 20 * t; ph += 2 * Math.PI * f / SR; const saw = ((ph / (2 * Math.PI)) % 1) * 2 - 1; o[i] += saw * 0.6 * Math.min(1, t / 0.25) * Math.exp(-Math.max(0, t - 0.9) / 0.3); } noise(o, r, { kind: 'bp', cut: 500, q: 0.8, gain: 0.5, d: 0.9, a: 0.2, dur: 1.4 }); room(o, 0.3); return fade(norm(o, 0.85), 60); },
    heartbeat: (r) => { const o = buf(0.7); sweep(o, { f0: 70, f1: 45, dur: 0.14, d: 0.07 }); sweep(o, { t0: Math.floor(0.2 * SR), f0: 60, f1: 42, dur: 0.14, d: 0.07, gain: 0.7 }); return fade(norm(o, 0.7)); },
    levelup: (r) => { const o = buf(1.2); [392, 523, 659, 784, 1047].forEach((f, k) => modal(o, [[f, 0.25, 0.6], [f * 2, 0.15, 0.2]], Math.floor(k * 0.09 * SR))); room(o, 0.25); return fade(norm(o, 0.7), 40); },
  };

  // loops: seamless beds (crossfade ends)
  const L = {
    wind: (r) => { const o = buf(4); noise(o, r, { kind: 'bp', cut: (u) => 400 + 300 * Math.sin(u * 6.283 * 2), q: 0.6, a: 0.0001, d: 99, gain: 1 }); return loopFix(norm(o, 0.35)); },
    water: (r) => { const o = buf(4); noise(o, r, { kind: 'bp', cut: (u) => 1200 + 500 * Math.sin(u * 6.283 * 3), q: 0.5, a: 0.0001, d: 99, gain: 1 }); noise(o, r, { kind: 'lp', cut: 300, a: 0.0001, d: 99, gain: 0.5 }); return loopFix(norm(o, 0.3)); },
    drone: (r) => { const o = buf(4); for (const [f, g] of [[55, 1], [82.4, 0.6], [110.3, 0.4], [165, 0.2]]) for (let i = 0; i < o.length; i++) o[i] += Math.sin(2 * Math.PI * Math.round(f * 4) / 4 * i / SR + Math.sin(i / SR * 2 * Math.PI * 0.25) * 0.5) * g; return loopFix(norm(o, 0.3)); },
  };
  function loopFix(o) { const n = Math.floor(0.25 * SR); for (let i = 0; i < n; i++) { const a = i / n, j = o.length - n + i; o[j] = o[j] * (1 - a) + o[i] * a; } return o.subarray(0, o.length - n); }

  let seedOf = (name) => { let h = 2166136261; for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const cache = {};
  function render(name, variant = 0) { const k = name + ':' + variant; if (cache[k]) return cache[k]; const f = R[name] || L[name]; if (!f) throw new Error('no sfx ' + name); return (cache[k] = f(rng(seedOf(name) + variant * 7919))); }

  function wav(samples, sr = SR) { // 16-bit mono WAV bytes (Uint8Array)
    const n = samples.length, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer);
    const s = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
    return b;
  }

  // ---- browser playback ----
  let ctx = null, master = null, muted = false, vol = 0.8; const bufs = {}; const loops = {};
  function ensure() {
    if (typeof AudioContext === 'undefined' && typeof webkitAudioContext === 'undefined') return null;
    if (!ctx) { const AC = root.AudioContext || root.webkitAudioContext; ctx = new AC(); master = ctx.createGain(); master.gain.value = vol; const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination); }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function toBuffer(name, variant) { const k = name + ':' + variant; if (bufs[k]) return bufs[k]; const s = render(name, variant); const ab = ctx.createBuffer(1, s.length, SR); ab.copyToChannel(s, 0); return (bufs[k] = ab); }
  function play(name, o = {}) {
    if (muted || !ensure()) return;
    const src = ctx.createBufferSource(); src.buffer = toBuffer(name, o.variant || 0); src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * (o.jitter == null ? 0.04 : o.jitter));
    const g = ctx.createGain(); g.gain.value = (o.vol == null ? 1 : o.vol);
    let node = g; if (o.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; g.connect(p); node = p; }
    src.connect(g); node.connect(master); src.start(0); return src;
  }
  function loop(name, v = 0.3) {
    if (!ensure()) return; if (loops[name]) { loops[name].g.gain.value = v; return; }
    const src = ctx.createBufferSource(); src.buffer = toBuffer(name, 0); src.loop = true; const g = ctx.createGain(); g.gain.value = v; src.connect(g); g.connect(master); src.start(0); loops[name] = { src, g };
  }
  function stopLoop(name) { if (loops[name]) { loops[name].src.stop(); delete loops[name]; } }
  function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : vol; }
  // Mobile browsers only count pointerup/touchend/click (not pointerdown/touchstart) as an audio-activation gesture,
  // so keep listening on all of them until the context is actually running, then also resume after tab-hide.
  function unlockOnGesture() {
    const evs = ['pointerup', 'touchend', 'click', 'keydown'];
    const f = () => { const c = ensure(); if (c) { try { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } catch (e) { } if (c.state === 'running') evs.forEach((e) => removeEventListener(e, f, true)); } };
    evs.forEach((e) => addEventListener(e, f, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume(); });
  }

  root.Sfx = { SR, names: Object.keys(R).concat(Object.keys(L)), render, wav, play, loop, stopLoop, setMuted, ensure, unlockOnGesture, get muted() { return muted; }, get state() { return ctx ? ctx.state : 'none'; } };
  if (typeof module !== 'undefined') module.exports = root.Sfx;
})(typeof window !== 'undefined' ? window : globalThis);
