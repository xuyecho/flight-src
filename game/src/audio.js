// audio.js — all sound is synthesised with WebAudio: no audio files, no network.
// Engine hum follows the throttle, wind follows the airspeed, and events play
// short melodic blips (ring chime, landing thud, crash noise, UI click).
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.started = false;
  }

  ensure() {
    if (this.started) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      // Engine: two detuned saws through a low-pass filter.
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 55;
      const osc2 = this.ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = 55.7;
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 420;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter);
      osc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();
      osc2.start();
      this.engineOsc2 = osc2;
      // Wind: looped noise buffer through a band-pass filter.
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 700;
      bp.Q.value = 0.6;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      noise.connect(bp);
      bp.connect(this.windGain);
      this.windGain.connect(this.ctx.destination);
      noise.start();
      this.started = true;
    } catch (e) {
      // Headless or no audio device: the game plays silent, never crashes.
      this.started = false;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  // Called every frame while flying.
  update(throttle, speedKts, onGround) {
    if (!this.started || this.muted) return;
    const t = this.ctx.currentTime;
    const target = onGround ? 0.015 : 0.02 + throttle * 0.075;
    this.engineGain.gain.setTargetAtTime(target, t, 0.1);
    const f = 48 + throttle * 90 + speedKts * 0.12;
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(f * 1.012, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.05, speedKts * 0.00016), t, 0.15);
  }

  blip(freq, dur, type, vol, when = 0) {
    if (!this.started || this.muted) return;
    try {
      const t = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator();
      o.type = type || 'sine';
      o.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol || 0.12, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch (e) { /* silent */ }
  }

  ring() { this.blip(880, 0.18, 'sine', 0.14); this.blip(1318, 0.3, 'sine', 0.12, 0.09); }
  land() { this.blip(180, 0.22, 'triangle', 0.2); this.blip(90, 0.3, 'sine', 0.2, 0.05); }
  crash() {
    if (!this.started || this.muted) return;
    try {
      const len = this.ctx.sampleRate * 0.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = 0.3;
      src.connect(g);
      g.connect(this.ctx.destination);
      src.start();
    } catch (e) { /* silent */ }
  }
  click() { this.blip(660, 0.06, 'square', 0.05); }
  toggleMute() {
    this.muted = !this.muted;
    if (this.engineGain) this.engineGain.gain.value = this.muted ? 0 : 0.03;
    if (this.windGain) this.windGain.gain.value = this.muted ? 0 : 0.01;
    return this.muted;
  }
}
