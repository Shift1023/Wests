/* Xəzər Sürəti — bütün səslər və musiqi kodla yaradılır (WebAudio) */
'use strict';

class GameAudio {
  constructor() {
    this.ctx = null;
    this.soundOn = true;
    this.musicOn = true;
    this.step = 0;
    this.nextNote = 0;
  }

  /* brauzer səsi yalnız istifadəçinin toxunuşundan sonra açır */
  start() {
    try {
      if (this.ctx) { this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      const comp = ctx.createDynamicsCompressor();
      comp.connect(ctx.destination);
      this.sfx = ctx.createGain();
      this.sfx.gain.value = this.soundOn ? 0.8 : 0;
      this.sfx.connect(comp);
      this.music = ctx.createGain();
      this.music.gain.value = this.musicOn ? 0.32 : 0;
      this.music.connect(comp);

      const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.noise = noise;

      /* mühərrik: üç osilator + süzgəc */
      this.engFilter = ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass';
      this.engFilter.Q.value = 3;
      this.engGain = ctx.createGain();
      this.engGain.gain.value = 0;
      this.engFilter.connect(this.engGain).connect(this.sfx);
      this.oscs = [['sawtooth', 1, 0.5], ['square', 0.5, 0.35], ['sawtooth', 1.507, 0.2]].map(([type, mult, vol]) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = type;
        g.gain.value = vol;
        o.connect(g).connect(this.engFilter);
        o.start();
        return { o, mult };
      });

      const loop = (type, freq, q) => {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        src.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain();
        g.gain.value = 0;
        src.connect(f).connect(g).connect(this.sfx);
        src.start();
        return { f, g };
      };
      this.wind = loop('bandpass', 500, 0.7);
      this.boost = loop('highpass', 1400, 0.8);
      this.rain = loop('lowpass', 2600, 0.5);
      this.skid = loop('bandpass', 1900, 5);
      this.nextNote = ctx.currentTime + 0.1;
    } catch (e) {
      this.ctx = null;
    }
  }

  setSound(on) {
    this.soundOn = on;
    if (this.ctx) this.sfx.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }

  setMusic(on) {
    this.musicOn = on;
    if (this.ctx) this.music.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.1);
  }

  update({ speed, gas, nitro, rain, skid, active }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const set = (param, v, k = 0.06) => param.setTargetAtTime(v, t, k);
    /* sürət qutusu: 6 pillə */
    const gears = [0, 12, 23, 35, 47, 60, 100];
    let g = 1;
    while (g < 6 && speed > gears[g]) g++;
    const rpm = clamp((speed - gears[g - 1]) / (gears[g] - gears[g - 1]), 0, 1);
    const freq = 46 + rpm * 68 + g * 9 + (nitro ? 18 : 0);
    for (const { o, mult } of this.oscs) set(o.frequency, freq * mult, 0.04);
    set(this.engFilter.frequency, 260 + rpm * 700 + (gas ? 500 : 0) + (nitro ? 700 : 0));
    set(this.engGain.gain, active ? (gas ? 0.2 : 0.11) : 0, 0.1);
    set(this.wind.g.gain, active ? Math.pow(speed / 90, 2) * 0.32 : 0, 0.2);
    set(this.wind.f.frequency, 300 + speed * 9);
    set(this.boost.g.gain, active && nitro ? 0.2 : 0);
    set(this.rain.g.gain, rain ? 0.09 : 0, 0.3);
    set(this.skid.g.gain, active ? skid * 0.12 : 0);
    this.schedule();
  }

  burst({ type = 'lowpass', from = 800, to = 100, dur = 0.4, vol = 0.6 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t, Math.random());
    src.stop(t + dur);
  }

  tone(freq, when, dur, vol, type, dest, endFreq) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, when);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, when + dur);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(vol, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(dest);
    o.start(when);
    o.stop(when + dur + 0.02);
  }

  horn(on) {
    if (!this.ctx) return;
    if (!this.hornGain) {
      this.hornGain = this.ctx.createGain();
      this.hornGain.gain.value = 0;
      this.hornGain.connect(this.sfx);
      for (const f of [349, 440]) {
        const o = this.ctx.createOscillator();
        o.type = 'square';
        o.frequency.value = f;
        o.connect(this.hornGain);
        o.start();
      }
    }
    this.hornGain.gain.setTargetAtTime(on ? 0.12 : 0, this.ctx.currentTime, 0.015);
  }

  crash(power) {
    this.burst({ from: 3200, to: 90, dur: 0.7, vol: 0.35 + power * 0.6 });
    if (this.ctx) this.tone(110, this.ctx.currentTime, 0.45, 0.5 * power + 0.2, 'sine', this.sfx, 35);
  }
  scrape() { this.burst({ type: 'bandpass', from: 4200, to: 1800, dur: 0.12, vol: 0.16 }); }
  whoosh() { this.burst({ type: 'bandpass', from: 2400, to: 300, dur: 0.35, vol: 0.4 }); }
  chime(base = 660) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [1, 1.25, 1.5, 2].forEach((m, i) => this.tone(base * m, t + i * 0.06, 0.22, 0.14, 'triangle', this.sfx));
  }
  gameOver() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, t + i * 0.22, 0.4, 0.22, 'sawtooth', this.sfx));
  }

  /* özümüzün yazdığı elektron musiqi: Am – F – C – G */
  schedule() {
    const ctx = this.ctx;
    if (!this.musicOn) { this.nextNote = ctx.currentTime + 0.1; return; }
    const sixteenth = 60 / 108 / 4;
    const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
    if (this.nextNote < ctx.currentTime) this.nextNote = ctx.currentTime + 0.05;
    while (this.nextNote < ctx.currentTime + 0.25) {
      const t = this.nextNote;
      const s = this.step % 16;
      const bar = Math.floor(this.step / 16);
      const chord = chords[bar % 4];
      if (s % 4 === 0) this.tone(130, t, 0.16, 0.7, 'sine', this.music, 42);
      if (s % 4 === 2) this.tone(7800, t, 0.035, 0.035, 'square', this.music);
      if (s % 2 === 0) this.tone(chord[0] / 4, t, sixteenth * 1.7, 0.3, 'sawtooth', this.music);
      if (s === 0) chord.forEach((f) => this.tone(f, t, sixteenth * 15, 0.055, 'triangle', this.music));
      if (bar % 8 >= 4) {
        const arp = [0, 1, 2, 1];
        if (s % 2 === 1 || s % 8 === 0) this.tone(chord[arp[s % 4]] * 2, t, 0.14, 0.06, 'square', this.music);
      }
      this.step++;
      this.nextNote += sixteenth;
    }
  }
}
