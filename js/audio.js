/* All sounds are generated live in the browser. No audio files needed. */
window.Sound = (() => {
  let ac = null, master = null, noiseBuf = null, held = null, air = null;
  let muted = false;
  try { muted = localStorage.getItem("8r9e-muted") === "1"; } catch (e) {}

  function ready() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ac = new AC();
      const comp = ac.createDynamicsCompressor();
      master = ac.createGain();
      master.gain.value = muted ? 0 : 0.8;
      master.connect(comp);
      comp.connect(ac.destination);
      const len = ac.sampleRate * 2;
      noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ac.state === "suspended") ac.resume().catch(() => {});
    return true;
  }

  function tone(freq, o = {}) {
    if (!ac || muted) return;
    const { type = "sine", at = 0, peak = 0.1, attack = 0.012, decay = 0.6, to = null } = o;
    const t = ac.currentTime + at;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
  }

  function hiss(o = {}) {
    if (!ac || muted) return;
    const { at = 0, dur = 1, from = 300, to = 3000, q = 1.2, peak = 0.2, type = "bandpass" } = o;
    const t = ac.currentTime + at;
    const src = ac.createBufferSource();
    const f = ac.createBiquadFilter();
    const g = ac.createGain();
    src.buffer = noiseBuf;
    src.loop = true;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + dur * 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  /* the rising charge while the visitor holds */
  function holdStart() {
    if (!ready() || held) return;
    const t = ac.currentTime;
    const out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.55, t + 0.35);
    out.connect(master);
    const make = (type, freq, vol) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.value = freq; g.gain.value = vol;
      o.connect(g); g.connect(out); o.start();
      return o;
    };
    const a = make("sine", 55, 0.24);
    const b = make("triangle", 82.5, 0.07);
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), ng = ac.createGain();
    n.buffer = noiseBuf; n.loop = true;
    f.type = "bandpass"; f.frequency.value = 400; f.Q.value = 7;
    ng.gain.value = 0.05;
    n.connect(f); f.connect(ng); ng.connect(out); n.start();
    held = { out, a, b, n, f, ng };
  }

  function holdUpdate(p) {
    if (!held) return;
    const t = ac.currentTime;
    held.a.frequency.setTargetAtTime(55 + 65 * p, t, 0.08);
    held.b.frequency.setTargetAtTime(82.5 + 165 * p, t, 0.08);
    held.f.frequency.setTargetAtTime(400 + 3200 * p * p, t, 0.08);
    held.ng.gain.setTargetAtTime(0.04 + 0.2 * p, t, 0.08);
  }

  function holdStop() {
    if (!held) return;
    const h = held;
    held = null;
    const t = ac.currentTime;
    h.out.gain.cancelScheduledValues(t);
    h.out.gain.setValueAtTime(Math.max(h.out.gain.value, 0.0001), t);
    h.out.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    [h.a, h.b, h.n].forEach((s) => s.stop(t + 0.4));
  }

  /* a very quiet night wind once inside */
  function ambient() {
    if (!ac || air) return;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    const lfo = ac.createOscillator(), depth = ac.createGain();
    src.buffer = noiseBuf; src.loop = true;
    f.type = "lowpass"; f.frequency.value = 230; f.Q.value = 0.8;
    g.gain.setValueAtTime(0.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.045, ac.currentTime + 4);
    lfo.frequency.value = 0.09; depth.gain.value = 90;
    lfo.connect(depth); depth.connect(f.frequency);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(); lfo.start();
    air = src;
  }

  return {
    ready,
    holdStart, holdUpdate, holdStop, ambient,
    get muted() { return muted; },
    setMuted(m) {
      muted = m;
      try { localStorage.setItem("8r9e-muted", m ? "1" : "0"); } catch (e) {}
      if (!m) ready();
      if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ac.currentTime, 0.05);
    },
    ignite() {
      [523.25, 783.99, 1046.5, 1567.98].forEach((f, i) => tone(f, { at: i * 0.07, peak: 0.075, decay: 2.2 }));
      tone(65, { peak: 0.28, decay: 1.4, to: 40 });
    },
    dive() {
      hiss({ dur: 2.3, from: 160, to: 4600, peak: 0.34 });
      tone(150, { peak: 0.26, attack: 0.5, decay: 1.9, to: 26 });
    },
    blink() {
      tone(170, { peak: 0.12, decay: 0.2, to: 55 });
      hiss({ dur: 0.18, from: 900, to: 200, peak: 0.05, type: "lowpass" });
    },
    tick() { tone(1750, { peak: 0.018, decay: 0.05 }); },
    copy() { tone(880, { peak: 0.07, decay: 0.14 }); tone(1318.5, { at: 0.07, peak: 0.07, decay: 0.2 }); },
    chirp() { tone(720, { type: "triangle", peak: 0.09, attack: 0.04, decay: 0.22, to: 1180 }); tone(1180, { type: "triangle", at: 0.2, peak: 0.07, decay: 0.25, to: 640 }); },
    find(n) {
      const f = [587.33, 659.25, 783.99, 880, 1046.5][n % 5];
      tone(f, { peak: 0.11, decay: 0.9 });
      tone(f * 1.5, { at: 0.11, peak: 0.07, decay: 1.2 });
    },
    finale() {
      [392, 523.25, 587.33, 783.99, 880, 1046.5, 1174.66, 1567.98]
        .forEach((f, i) => tone(f, { at: i * 0.13, peak: 0.085, decay: 1.8 }));
      tone(98, { peak: 0.25, decay: 2.8 });
    }
  };
})();
