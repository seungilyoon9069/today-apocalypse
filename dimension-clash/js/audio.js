/* =========================================================
   DIMENSION CLASH — Web Audio SFX + procedural BGM
   No audio files: everything is synthesised at runtime.
   ========================================================= */
(function (global) {
  'use strict';
  let ctx = null, master = null, sfxGain = null, bgmGain = null;
  let bgmTimer = null, bgmMode = null, step = 0;
  const enabled = { sfx: true, bgm: true };

  function init() {
    if (ctx) return ctx;
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.5; sfxGain.connect(master);
    bgmGain = ctx.createGain(); bgmGain.gain.value = 0.16; bgmGain.connect(master);
    return ctx;
  }

  function resume() {
    if (!ctx) init();
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  function setEnabled(sfx, bgm) {
    enabled.sfx = sfx; enabled.bgm = bgm;
    if (sfxGain) sfxGain.gain.value = sfx ? 0.5 : 0;
    if (bgmGain) bgmGain.gain.value = bgm ? 0.16 : 0;
    if (!bgm && bgmTimer) stopBgm();
  }

  function tone(freq, dur, type, gain, when, slideTo) {
    if (!ctx) return;
    const t0 = when != null ? when : ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain || 0.3), t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(sfxGain);
    osc.start(t0); osc.stop(t0 + dur + 0.03);
  }

  function noise(dur, gain, hp) {
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp || 900;
    const g = ctx.createGain(); g.gain.value = gain || 0.25;
    src.connect(f); f.connect(g); g.connect(sfxGain);
    src.start();
  }

  const SFX = {
    click() { tone(760, 0.06, 'triangle', 0.16); },
    back() { tone(420, 0.08, 'triangle', 0.14); },
    hit() { tone(180, 0.08, 'square', 0.14, null, 90); noise(0.06, 0.1, 1600); },
    crit() { tone(300, 0.12, 'sawtooth', 0.18, null, 120); noise(0.12, 0.16, 900); },
    skill() { tone(520, 0.1, 'triangle', 0.2, null, 880); tone(780, 0.16, 'sine', 0.12, ctx ? ctx.currentTime + 0.05 : 0); },
    ultimate() {
      if (!ctx) return;
      const t = ctx.currentTime;
      [220, 330, 440, 660].forEach((f, i) => tone(f, 0.5, 'sawtooth', 0.1, t + i * 0.05, f * 2));
      noise(0.5, 0.2, 400);
    },
    heal() { tone(660, 0.2, 'sine', 0.12, null, 990); tone(880, 0.25, 'sine', 0.08, ctx ? ctx.currentTime + 0.06 : 0); },
    summon() {
      if (!ctx) return;
      const t = ctx.currentTime;
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, 'triangle', 0.14, t + i * 0.09));
    },
    levelup() { tone(523, 0.12, 'square', 0.12); tone(784, 0.18, 'square', 0.1, ctx ? ctx.currentTime + 0.09 : 0); },
    win() {
      if (!ctx) return;
      const t = ctx.currentTime;
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.4, 'triangle', 0.16, t + i * 0.12));
    },
    lose() {
      if (!ctx) return;
      const t = ctx.currentTime;
      [392, 330, 261, 196].forEach((f, i) => tone(f, 0.45, 'sine', 0.16, t + i * 0.16));
    },
    error() { tone(160, 0.18, 'square', 0.14, null, 110); }
  };

  function play(name) {
    if (!enabled.sfx) return;
    if (!ctx) return;
    const fn = SFX[name];
    if (fn) { try { fn(); } catch (e) {} }
  }

  /* ---------- procedural BGM ---------- */
  const SCALES = {
    lobby: [0, 3, 5, 7, 10, 12, 15, 12, 10, 7, 5, 3],
    battle: [0, 5, 7, 10, 12, 10, 7, 5, 0, -2, 0, 3],
    boss: [0, 1, 5, 6, 7, 6, 5, 1, 0, -1, 0, 5]
  };
  const ROOTS = { lobby: 174.6, battle: 146.8, boss: 130.8 };

  function bgmNote(freq, dur, type, gain, when) {
    if (!ctx || !enabled.bgm) return;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g); g.connect(bgmGain);
    osc.start(when); osc.stop(when + dur + 0.05);
  }

  function schedule() {
    if (!ctx || !bgmMode) return;
    const scale = SCALES[bgmMode];
    const root = ROOTS[bgmMode];
    const t = ctx.currentTime + 0.08;
    const bpm = bgmMode === 'lobby' ? 92 : 142;
    const beat = 60 / bpm;
    const i = step % scale.length;
    const semi = scale[i];
    const f = root * Math.pow(2, semi / 12);
    bgmNote(f, beat * 1.6, 'triangle', 0.24, t);
    if (step % 4 === 0) bgmNote(root * 0.5 * Math.pow(2, (scale[step % scale.length]) / 12), beat * 2.2, 'sine', 0.3, t);
    if (step % 2 === 1) bgmNote(f * 2, beat * 0.7, 'square', 0.07, t);
    if (bgmMode !== 'lobby' && step % 4 === 2) bgmNote(f * 1.5, beat * 0.4, 'sawtooth', 0.05, t);
    step++;
  }

  function startBgm(mode) {
    init(); resume();
    if (!ctx || !enabled.bgm) { bgmMode = mode; return; }
    if (bgmMode === mode && bgmTimer) return;
    stopBgm();
    bgmMode = mode; step = 0;
    bgmTimer = setInterval(schedule, mode === 'lobby' ? 540 : 380);
    schedule();
  }
  function stopBgm() {
    if (bgmTimer) clearInterval(bgmTimer);
    bgmTimer = null; bgmMode = null;
  }

  global.DCAudio = { init, resume, play, startBgm, stopBgm, setEnabled, get enabled() { return enabled; } };
})(window);
