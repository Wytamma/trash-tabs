// Procedural WebAudio sound effects and a small lo-fi marimba loop.
// No audio assets needed; the AudioContext is created on the first user gesture.

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.noiseBuf = null;
    this.muted = false;
    this.musicWanted = true;
    this.musicTimer = null;
    this.nextStepTime = 0;
    this.step = 0;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.55;
      this.sfxGain.connect(this.master);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.085;
      this.musicGain.connect(this.master);

      // Shared white-noise buffer.
      const len = Math.floor(this.ctx.sampleRate * 0.35);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      if (this.musicWanted) this.startMusic();
    } catch {
      this.ctx = null;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(muted ? 0 : 1, t, 0.03);
    }
  }

  freq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  tone({ freq, freq2 = null, dur = 0.15, type = 'sine', vol = 0.2, when = 0, attack = 0.006, dest = null }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (freq2 != null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq2), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(dest || this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  noise({ dur = 0.1, vol = 0.2, type = 'bandpass', freq = 1000, freq2 = null, q = 0.9, when = 0, dest = null }) {
    if (!this.ctx || !this.noiseBuf) return;
    const t0 = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (freq2 != null) filter.frequency.exponentialRampToValueAtTime(Math.max(30, freq2), t0 + dur);
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest || this.sfxGain);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  squeak(pitch = 1) {
    if (!this.ctx) return;
    const p = pitch * (0.9 + Math.random() * 0.25);
    this.tone({ freq: 1050 * p, freq2: 1500 * p, dur: 0.085, type: 'sine', vol: 0.075 });
    this.tone({ freq: 1450 * p, freq2: 820 * p, dur: 0.1, type: 'triangle', vol: 0.05, when: 0.07 });
  }

  play(name) {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    switch (name) {
      case 'click':
        this.tone({ freq: 620, dur: 0.055, type: 'triangle', vol: 0.12 });
        break;
      case 'select':
        this.tone({ freq: 520, dur: 0.07, type: 'triangle', vol: 0.13 });
        this.tone({ freq: 780, dur: 0.085, type: 'triangle', vol: 0.11, when: 0.055 });
        break;
      case 'place':
        this.tone({ freq: 260, freq2: 560, dur: 0.14, type: 'sine', vol: 0.2 });
        this.noise({ dur: 0.08, vol: 0.12, type: 'lowpass', freq: 900 });
        break;
      case 'remove':
        this.tone({ freq: 430, freq2: 150, dur: 0.17, type: 'triangle', vol: 0.15 });
        break;
      case 'error':
        this.tone({ freq: 175, freq2: 125, dur: 0.15, type: 'square', vol: 0.055 });
        break;
      case 'pop':
        this.tone({ freq: 420, freq2: 760, dur: 0.08, type: 'sine', vol: 0.14 });
        break;
      case 'start':
        [392, 523, 659, 784].forEach((f, i) => {
          this.tone({ freq: f, dur: i === 3 ? 0.5 : 0.2, type: 'triangle', vol: 0.16, when: i * 0.095 });
          this.tone({ freq: f / 2, dur: 0.2, type: 'sine', vol: 0.1, when: i * 0.095 });
        });
        this.noise({ dur: 0.3, vol: 0.12, type: 'lowpass', freq: 500, when: 0.27 });
        break;
      case 'hit': {
        const p = 0.85 + Math.random() * 0.4;
        this.noise({ dur: 0.07, vol: 0.24, type: 'bandpass', freq: 1000 * p, q: 0.8 });
        this.tone({ freq: 150 * p, freq2: 65, dur: 0.1, type: 'sine', vol: 0.26 });
        break;
      }
      case 'heavy': {
        const p = 0.9 + Math.random() * 0.25;
        this.noise({ dur: 0.13, vol: 0.3, type: 'lowpass', freq: 800 * p });
        this.tone({ freq: 92 * p, freq2: 42, dur: 0.24, type: 'sine', vol: 0.38 });
        this.tone({ freq: 180 * p, freq2: 70, dur: 0.1, type: 'triangle', vol: 0.16, when: 0.01 });
        break;
      }
      case 'whiff':
        this.noise({ dur: 0.12, vol: 0.06, type: 'bandpass', freq: 700, freq2: 1500 });
        break;
      case 'throw':
        this.noise({ dur: 0.2, vol: 0.11, type: 'bandpass', freq: 700, freq2: 2200, q: 1.2 });
        break;
      case 'splat':
        this.noise({ dur: 0.18, vol: 0.22, type: 'lowpass', freq: 700, freq2: 220 });
        this.tone({ freq: 150, freq2: 60, dur: 0.12, type: 'sine', vol: 0.14 });
        break;
      case 'ko':
        this.tone({ freq: 330, freq2: 75, dur: 0.42, type: 'sawtooth', vol: 0.13 });
        this.tone({ freq: 520, freq2: 160, dur: 0.32, type: 'triangle', vol: 0.11, when: 0.03 });
        this.noise({ dur: 0.1, vol: 0.18, type: 'lowpass', freq: 600, when: 0.02 });
        break;
      case 'bounce':
        this.tone({ freq: 115, freq2: 68, dur: 0.1, type: 'sine', vol: 0.17 });
        this.noise({ dur: 0.05, vol: 0.08, type: 'lowpass', freq: 500 });
        break;
      case 'squeak':
        this.squeak(1);
        break;
      case 'victory':
        [523, 659, 784, 1047, 1319].forEach((f, i) => {
          this.tone({ freq: f, dur: i === 4 ? 0.7 : 0.2, type: 'triangle', vol: 0.16, when: i * 0.11 });
          this.tone({ freq: f / 2, dur: 0.3, type: 'sine', vol: 0.08, when: i * 0.11 });
        });
        this.tone({ freq: 262, dur: 0.5, type: 'triangle', vol: 0.12, when: 0.45 });
        this.tone({ freq: 392, dur: 0.5, type: 'triangle', vol: 0.1, when: 0.45 });
        break;
      case 'defeat':
        [392, 349, 311, 262].forEach((f, i) => {
          this.tone({ freq: f, dur: 0.34, type: 'triangle', vol: 0.13, when: i * 0.17 });
          this.tone({ freq: f / 2, dur: 0.36, type: 'sine', vol: 0.1, when: i * 0.17 });
        });
        break;
      case 'unlock':
        [1047, 1319, 1568, 2093].forEach((f, i) => {
          this.tone({ freq: f, dur: 0.22, type: 'triangle', vol: 0.11, when: i * 0.075 });
        });
        break;
      default:
        break;
    }
  }

  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.nextStepTime = this.ctx.currentTime + 0.15;
    this.step = 0;
    this.musicTimer = setInterval(() => this.scheduleMusic(), 45);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  scheduleMusic() {
    if (!this.ctx) return;
    const stepDur = 0.155; // ~97 bpm sixteenths
    if (this.nextStepTime < this.ctx.currentTime - 0.2) this.nextStepTime = this.ctx.currentTime + 0.05;
    while (this.nextStepTime < this.ctx.currentTime + 0.14) {
      this.scheduleStep(this.step, this.nextStepTime - this.ctx.currentTime);
      this.step = (this.step + 1) % 32;
      this.nextStepTime += stepDur;
    }
  }

  scheduleStep(step, when) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + Math.max(0, when);
    const dest = this.musicGain;
    const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

    // Bass: C - Am - F - G, two half-bars each.
    const roots = [48, 45, 41, 43];
    const bar = Math.floor(step / 8);
    const root = roots[bar];
    if (step % 8 === 0 || step % 8 === 3) {
      this.musicNote(midi(root), step % 8 === 0 ? 0.42 : 0.25, 'triangle', 0.5, 0.02, t0, dest);
    }
    if (step % 8 === 6) {
      this.musicNote(midi(root + 7), 0.22, 'triangle', 0.28, 0.02, t0, dest);
    }

    // Marimba-ish melody on the C pentatonic scale.
    const melodyA = [60, 0, 64, 67, 0, 64, 62, 0, 60, 0, 64, 69, 67, 0, 64, 0,
      65, 0, 69, 72, 0, 69, 67, 0, 67, 0, 64, 62, 60, 0, 0, 0];
    const melodyB = [67, 0, 72, 69, 0, 67, 64, 0, 62, 0, 64, 67, 0, 69, 67, 0,
      64, 0, 67, 72, 0, 76, 74, 0, 72, 0, 69, 67, 64, 0, 0, 0];
    const mel = (Math.floor(step / 32) % 2 === 0) ? melodyA : melodyB;
    // Play a two-bar phrase then one bar of breathing room.
    const phrase = this.stepPhrase || 0;
    const note = mel[step];
    if (note) {
      this.musicNote(midi(note), 0.32, 'sine', 0.32, 0.008, t0, dest);
      this.musicNote(midi(note + 12), 0.14, 'triangle', 0.09, 0.005, t0, dest);
    }

    // Shaker / light percussion.
    if (step % 2 === 1) {
      this.musicNoise(0.035, 0.05, 4200, 'highpass', t0, dest);
    }
    if (step % 8 === 4) {
      this.musicNoise(0.05, 0.035, 1800, 'bandpass', t0, dest);
    }
  }

  musicNote(freq, dur, type, vol, attack, t0, dest) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  musicNoise(dur, vol, freq, type, t0, dest) {
    if (!this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }
}

export const audio = new SoundEngine();
