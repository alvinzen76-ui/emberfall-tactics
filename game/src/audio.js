'use strict';

(function (root) {
  var ET = root.ET = root.ET || {};

  var ctx = null;
  var masterGain = null;
  var sfxGain = null;
  var ambientGain = null;
  var noiseBuffer = null;
  var ambientNodes = null;
  var muted = false;
  var unlocked = false;

  var MASTER_VOL = 0.72;
  var SFX_VOL = 0.85;
  var AMBIENT_VOL = 0.055;

  function getAudioCtor() {
    if (typeof root === 'undefined') return null;
    return root.AudioContext || root.webkitAudioContext || null;
  }

  function buildNoiseBuffer(audioCtx) {
    var rate = audioCtx.sampleRate || 44100;
    var length = Math.floor(rate * 1.0);
    var buffer = audioCtx.createBuffer(1, length, rate);
    var data = buffer.getChannelData(0);
    var rng = ET.mulberry32 ? ET.mulberry32(90210) : Math.random;
    for (var i = 0; i < length; i++) {
      data[i] = rng() * 2 - 1;
    }
    return buffer;
  }

  function ensureContext() {
    if (ctx) return ctx;
    var Ctor = getAudioCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : MASTER_VOL;
      masterGain.connect(ctx.destination);

      sfxGain = ctx.createGain();
      sfxGain.gain.value = SFX_VOL;
      sfxGain.connect(masterGain);

      ambientGain = ctx.createGain();
      ambientGain.gain.value = 0;
      ambientGain.connect(masterGain);

      noiseBuffer = buildNoiseBuffer(ctx);
    } catch (err) {
      ctx = null;
      return null;
    }
    return ctx;
  }

  function startAmbient() {
    if (!ctx || !ambientGain || ambientNodes) return;
    try {
      var now = ctx.currentTime;

      var filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, now);
      filter.Q.setValueAtTime(1.1, now);
      filter.connect(ambientGain);

      // Slow breath LFO modulating warm volcanic pad cutoff
      var lfo = ctx.createOscillator();
      var lfoDepth = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.08, now);
      lfoDepth.gain.setValueAtTime(115, now);
      lfo.connect(lfoDepth);
      lfoDepth.connect(filter.frequency);

      // Warm D-minor atmospheric triad + fifth drone (D2, A2, F3, A3)
      var freqs = [73.42, 110.0, 174.61, 220.0];
      var types = ['triangle', 'sine', 'sine', 'triangle'];
      var detunes = [-4, 3, -5, 4];
      var gains = [0.36, 0.28, 0.16, 0.12];
      var oscs = [];

      for (var i = 0; i < freqs.length; i++) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = types[i];
        osc.frequency.setValueAtTime(freqs[i], now);
        osc.detune.setValueAtTime(detunes[i], now);
        g.gain.setValueAtTime(gains[i], now);
        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        oscs.push({ osc: osc, gain: g });
      }
      lfo.start(now);

      ambientGain.gain.cancelScheduledValues(now);
      ambientGain.gain.setValueAtTime(0.0001, now);
      ambientGain.gain.linearRampToValueAtTime(AMBIENT_VOL, now + 1.8);

      ambientNodes = { filter: filter, lfo: lfo, lfoDepth: lfoDepth, oscs: oscs };
    } catch (err) {
      ambientNodes = null;
    }
  }

  function stopAmbient() {
    if (!ambientNodes || !ctx) return;
    var nodes = ambientNodes;
    ambientNodes = null;
    try {
      var now = ctx.currentTime;
      ambientGain.gain.cancelScheduledValues(now);
      ambientGain.gain.setValueAtTime(ambientGain.gain.value, now);
      ambientGain.gain.linearRampToValueAtTime(0.0001, now + 0.3);
      var stopAt = now + 0.35;
      for (var i = 0; i < nodes.oscs.length; i++) {
        nodes.oscs[i].osc.stop(stopAt);
      }
      nodes.lfo.stop(stopAt);
    } catch (err) {
      // Ignore stop errors on closed context
    }
  }

  function unlock() {
    var audioCtx = ensureContext();
    if (!audioCtx) return false;
    unlocked = true;
    try {
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        var p = audioCtx.resume();
        if (p && typeof p.catch === 'function') {
          p.catch(function () {});
        }
      }
      if (!muted && !ambientNodes) {
        startAmbient();
      }
    } catch (err) {
      return false;
    }
    return true;
  }

  function setMuted(nextMuted) {
    muted = !!nextMuted;
    if (ctx && masterGain) {
      var now = ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_VOL, now, 0.03);
      if (!muted && unlocked && !ambientNodes) {
        startAmbient();
      }
    }
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function isMuted() {
    return muted;
  }

  function isReady() {
    return !!(ctx && unlocked);
  }

  // ---- Low-level synth voice builders ----

  function playTone(opts) {
    if (!ctx || !sfxGain) return;
    var now = ctx.currentTime + (opts.delay || 0);
    var dur = opts.duration || 0.15;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    var dest = sfxGain;

    if (opts.filterFreq) {
      var flt = ctx.createBiquadFilter();
      flt.type = opts.filterType || 'lowpass';
      flt.frequency.setValueAtTime(opts.filterFreq, now);
      if (opts.filterEndFreq) {
        flt.frequency.exponentialRampToValueAtTime(Math.max(20, opts.filterEndFreq), now + dur);
      }
      flt.connect(sfxGain);
      dest = flt;
    }

    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, opts.freq || 440), now);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + dur);
    }

    var peak = opts.gain != null ? opts.gain : 0.25;
    var attack = opts.attack != null ? opts.attack : 0.008;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playNoise(opts) {
    if (!ctx || !sfxGain || !noiseBuffer) return;
    var now = ctx.currentTime + (opts.delay || 0);
    var dur = opts.duration || 0.14;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    var flt = ctx.createBiquadFilter();
    flt.type = opts.filterType || 'bandpass';
    flt.frequency.setValueAtTime(Math.max(40, opts.freq || 800), now);
    if (opts.endFreq) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(40, opts.endFreq), now + dur);
    }
    flt.Q.setValueAtTime(opts.Q || 1.2, now);

    var g = ctx.createGain();
    var peak = opts.gain != null ? opts.gain : 0.22;
    var attack = opts.attack != null ? opts.attack : 0.006;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(sfxGain);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  // ---- Named Game SFX ----

  var SFX = {
    select: function () {
      playTone({ type: 'triangle', freq: 520, endFreq: 740, duration: 0.075, gain: 0.18, attack: 0.004 });
      playTone({ type: 'sine', freq: 1040, endFreq: 1180, duration: 0.06, delay: 0.02, gain: 0.09, attack: 0.004 });
    },

    move: function () {
      // Three brisk armored footsteps on volcanic ash/stone
      for (var i = 0; i < 3; i++) {
        var d = i * 0.068;
        playNoise({ filterType: 'bandpass', freq: 640 + i * 90, endFreq: 260, Q: 1.5, duration: 0.055, delay: d, gain: 0.15 });
        playTone({ type: 'triangle', freq: 155 - i * 10, endFreq: 75, duration: 0.055, delay: d, gain: 0.14, attack: 0.003 });
      }
    },

    hit: function (opts) {
      var crit = opts && opts.crit;
      // Heavy low impact punch + metallic slash + ember crackle
      playTone({ type: 'triangle', freq: crit ? 220 : 180, endFreq: 48, duration: crit ? 0.24 : 0.17, gain: crit ? 0.36 : 0.28, attack: 0.004 });
      playNoise({ filterType: 'bandpass', freq: crit ? 1900 : 1400, endFreq: 320, Q: 0.9, duration: crit ? 0.2 : 0.13, gain: crit ? 0.3 : 0.22 });
      playTone({ type: 'sawtooth', freq: crit ? 660 : 420, endFreq: 170, duration: 0.11, gain: 0.12, filterFreq: 1600, attack: 0.003 });
      if (crit) {
        playTone({ type: 'sine', freq: 880, endFreq: 1320, duration: 0.22, delay: 0.03, gain: 0.16, attack: 0.006 });
      }
    },

    miss: function () {
      // Airy blade/arrow whoosh
      playNoise({ filterType: 'bandpass', freq: 1650, endFreq: 340, Q: 2.2, duration: 0.18, gain: 0.18, attack: 0.015 });
      playTone({ type: 'sine', freq: 410, endFreq: 210, duration: 0.14, gain: 0.08, attack: 0.012 });
    },

    heal: function () {
      // Luminous rising chime arpeggio (C5, E5, G5, C6)
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        playTone({
          type: 'sine',
          freq: notes[i],
          endFreq: notes[i] * 1.01,
          duration: 0.34,
          delay: i * 0.065,
          gain: 0.15 - i * 0.015,
          attack: 0.012
        });
        playTone({
          type: 'triangle',
          freq: notes[i] * 0.5,
          duration: 0.26,
          delay: i * 0.065,
          gain: 0.06,
          attack: 0.015
        });
      }
    },

    skill: function () {
      // Arcane volcanic ignition + roaring ember detonation
      playTone({ type: 'sawtooth', freq: 210, endFreq: 680, duration: 0.16, gain: 0.14, filterFreq: 1800, attack: 0.01 });
      playTone({ type: 'triangle', freq: 145, endFreq: 42, duration: 0.42, delay: 0.08, gain: 0.36, attack: 0.006 });
      playNoise({ filterType: 'bandpass', freq: 1200, endFreq: 210, Q: 0.8, duration: 0.44, delay: 0.07, gain: 0.3, attack: 0.01 });
      playTone({ type: 'sine', freq: 587.33, endFreq: 293.66, duration: 0.32, delay: 0.12, gain: 0.14, attack: 0.01 });
    },

    victory: function () {
      // Heroic D-major fanfare (D4 -> F#4 -> A4 -> D5 + warm harmony)
      var seq = [
        { f: 293.66, d: 0.00, dur: 0.22, g: 0.20 },
        { f: 369.99, d: 0.14, dur: 0.22, g: 0.20 },
        { f: 440.00, d: 0.28, dur: 0.24, g: 0.22 },
        { f: 587.33, d: 0.44, dur: 0.68, g: 0.24 },
        { f: 440.00, d: 0.44, dur: 0.65, g: 0.14 },
        { f: 369.99, d: 0.44, dur: 0.62, g: 0.12 }
      ];
      for (var i = 0; i < seq.length; i++) {
        playTone({
          type: 'triangle',
          freq: seq[i].f,
          duration: seq[i].dur,
          delay: seq[i].d,
          gain: seq[i].g,
          filterFreq: 2200,
          attack: 0.014
        });
        playTone({
          type: 'sine',
          freq: seq[i].f * 2,
          duration: seq[i].dur * 0.8,
          delay: seq[i].d,
          gain: seq[i].g * 0.3,
          attack: 0.02
        });
      }
    },

    defeat: function () {
      // Somber descending D-minor lament (D4 -> C4 -> Bb3 -> A3)
      var notes = [293.66, 261.63, 233.08, 220.0];
      for (var i = 0; i < notes.length; i++) {
        var last = i === notes.length - 1;
        playTone({
          type: 'triangle',
          freq: notes[i],
          endFreq: notes[i] * (last ? 0.98 : 0.995),
          duration: last ? 0.68 : 0.26,
          delay: i * 0.21,
          gain: last ? 0.22 : 0.17,
          filterFreq: 900,
          attack: 0.02
        });
      }
      playTone({ type: 'sine', freq: 110.0, endFreq: 98.0, duration: 0.72, delay: 0.6, gain: 0.16, attack: 0.03 });
    }
  };

  function play(name, opts) {
    if (muted) return false;
    if (!unlocked) return false;
    var audioCtx = ensureContext();
    if (!audioCtx) return false;
    if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      try {
        var p = audioCtx.resume();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (err) {
        return false;
      }
    }
    var fn = SFX[name];
    if (!fn) return false;
    try {
      fn(opts || {});
      return true;
    } catch (err) {
      return false;
    }
  }

  ET.Audio = {
    init: unlock,
    unlock: unlock,
    play: play,
    startAmbient: startAmbient,
    stopAmbient: stopAmbient,
    isMuted: isMuted,
    setMuted: setMuted,
    toggleMute: toggleMute,
    isReady: isReady
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
