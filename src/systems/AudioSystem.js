/**
 * Procedural cross-browser Web Audio engine for Storm Shelter.
 * Synthesizes forest ambience, dynamic wind & rain loops, footsteps, chopping,
 * mining, foraging, crafting, building, building damage, thunder, and UI feedback
 * with zero external audio file dependencies.
 */
export class AudioSystem {
  /**
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   * @param {import('./SettingsSystem.js').SettingsSystem | null} [settings=null]
   * @param {object} [options]
   */
  constructor(events = null, settings = null, options = {}) {
    this.events = events;
    this.settings = settings;
    this._AudioCtx =
      options.AudioContext ??
      (typeof globalThis.window !== 'undefined'
        ? globalThis.window.AudioContext || globalThis.window.webkitAudioContext
        : null);

    this.ctx = null;
    this.masterGain = null;
    this.ambienceGain = null;
    this.windGain = null;
    this.windFilter = null;
    this.rainGain = null;
    this.forestGain = null;
    this._unlocked = false;
    this._destroyed = false;

    this.playedLog = []; // Useful for telemetry & automated verification
    this._lastFootstepAt = 0;

    this._bindEvents();
  }

  get masterVolume() {
    return this.settings?.get('masterVolume') ?? 0.7;
  }

  get sfxEnabled() {
    return this.settings?.get('sfxEnabled') ?? true;
  }

  get ambienceEnabled() {
    return this.settings?.get('ambienceEnabled') ?? true;
  }

  /**
   * Lazily initializes & unlocks Web Audio on the first user gesture (required by iOS/Chrome).
   */
  unlock() {
    if (this._destroyed || this._unlocked || !this._AudioCtx) return false;
    try {
      if (!this.ctx) {
        this.ctx = new this._AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.masterVolume;
        this.masterGain.connect(this.ctx.destination);
        this._setupAmbienceLoops();
      }
      if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        this.ctx.resume().catch(() => {});
      }
      this._unlocked = true;
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Updates continuous forest, wind, and rain ambience gains smoothly.
   * @param {{ windSpeed?: number, rainIntensity?: number, sheltered?: boolean, active?: boolean }} [state]
   */
  updateAmbience(state = {}) {
    const enabled = this.ambienceEnabled && (state.active ?? true);
    const windSpeed = state.windSpeed ?? 45;
    const rainIntensity = state.rainIntensity ?? 0;
    const shelterDamp = state.sheltered ? 0.45 : 1.0;

    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.08);
    }

    if (!this.ctx || !this.ambienceGain) return;
    const t = this.ctx.currentTime;

    if (!enabled) {
      this.ambienceGain.gain.setTargetAtTime(0, t, 0.12);
      return;
    }

    this.ambienceGain.gain.setTargetAtTime(0.42 * shelterDamp, t, 0.18);

    // Forest rustle fades down as full storm overtakes
    const forestLevel = Math.max(0.05, 0.24 - rainIntensity * 0.14);
    this.forestGain?.gain.setTargetAtTime(forestLevel, t, 0.25);

    // Wind noise & filter sweep
    const windNorm = Math.min(1, windSpeed / 435);
    this.windGain?.gain.setTargetAtTime(0.04 + windNorm * 0.28, t, 0.2);
    this.windFilter?.frequency.setTargetAtTime(180 + windNorm * 620, t, 0.25);

    // Rain noise level
    const rainNorm = Math.min(1, rainIntensity / 1.35);
    this.rainGain?.gain.setTargetAtTime(rainNorm * 0.3, t, 0.2);
  }

  /**
   * Plays a named sound effect cleanly.
   * @param {'footstep' | 'splash_step' | 'chop' | 'mine' | 'forage' | 'water' | 'craft' | 'build' | 'damage' | 'thunder' | 'ui_click'} name
   */
  play(name) {
    if (this._destroyed || !this.sfxEnabled) return false;
    this.playedLog.push(name);
    if (this.playedLog.length > 50) {
      this.playedLog.shift();
    }

    if (!this.ctx || !this.masterGain || this.masterVolume <= 0.01) {
      return true;
    }

    const now = this.ctx.currentTime;
    switch (name) {
      case 'footstep':
        this._tone(now, 115, 65, 0.06, 0.12, 'triangle');
        break;
      case 'splash_step':
        this._noise(now, 0.09, 950, 0.14, 'bandpass');
        break;
      case 'chop':
        this._tone(now, 165, 58, 0.11, 0.26, 'square');
        this._noise(now, 0.07, 450, 0.18, 'bandpass');
        break;
      case 'mine':
        this._tone(now, 880, 520, 0.12, 0.22, 'triangle');
        this._tone(now + 0.02, 1320, 920, 0.09, 0.14, 'sine');
        break;
      case 'forage':
        this._noise(now, 0.11, 1400, 0.14, 'bandpass');
        break;
      case 'water':
        this._tone(now, 360, 540, 0.12, 0.16, 'sine');
        this._noise(now, 0.14, 1200, 0.14, 'bandpass');
        break;
      case 'craft':
        this._tone(now, 440, 440, 0.08, 0.18, 'triangle');
        this._tone(now + 0.09, 660, 880, 0.14, 0.2, 'sine');
        break;
      case 'build':
        this._tone(now, 150, 75, 0.12, 0.25, 'triangle');
        this._noise(now, 0.08, 520, 0.15, 'lowpass');
        break;
      case 'damage':
        this._tone(now, 130, 42, 0.2, 0.26, 'sawtooth');
        this._noise(now, 0.18, 380, 0.22, 'lowpass');
        break;
      case 'thunder':
        this._tone(now, 72, 28, 0.85, 0.35, 'sawtooth');
        this._noise(now, 0.9, 260, 0.36, 'lowpass');
        break;
      case 'ui_click':
        this._tone(now, 560, 720, 0.045, 0.1, 'sine');
        break;
      default:
        break;
    }
    return true;
  }

  /**
   * Throttled footstep helper called during player movement.
   * @param {number} elapsedMs
   * @param {boolean} isSprinting
   * @param {boolean} isWading
   */
  triggerFootstep(elapsedMs, isSprinting, isWading) {
    const interval = isSprinting ? 190 : 320;
    if (elapsedMs - this._lastFootstepAt < interval) return;
    this._lastFootstepAt = elapsedMs;
    this.play(isWading ? 'splash_step' : 'footstep');
  }

  destroy() {
    this._destroyed = true;
    for (const unsub of this._unsubs ?? []) unsub();
    if (this.ctx && typeof this.ctx.close === 'function') {
      this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }

  _bindEvents() {
    if (!this.events) return;
    this._unsubs = [
      this.events.on('crafting:completed', () => this.play('craft')),
      this.events.on('construction:placed', () => this.play('build')),
      this.events.on('structure:collapsed', () => this.play('damage')),
      this.events.on('weather:lightning', () => this.play('thunder')),
      this.events.on('resource:gathered', ({ yielded }) => {
        if (yielded?.wood) this.play('chop');
        else if (yielded?.stone) this.play('mine');
        else if (yielded?.water) this.play('water');
        else this.play('forage');
      }),
    ];
  }

  _setupAmbienceLoops() {
    if (!this.ctx || !this.masterGain) return;
    this.ambienceGain = this.ctx.createGain();
    this.ambienceGain.gain.value = 0;
    this.ambienceGain.connect(this.masterGain);

    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 2.5;
    }

    const createLoop = (filterType, freq, gainVal) => {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;

      const g = this.ctx.createGain();
      g.gain.value = gainVal;

      src.connect(filter);
      filter.connect(g);
      g.connect(this.ambienceGain);
      src.start();
      return { filter, gain: g };
    };

    this.forestGain = createLoop('bandpass', 720, 0.16).gain;
    const wind = createLoop('bandpass', 240, 0.06);
    this.windFilter = wind.filter;
    this.windGain = wind.gain;
    this.rainGain = createLoop('highpass', 1800, 0).gain;
  }

  _tone(startTime, startFreq, endFreq, duration, peakGain, type = 'sine') {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  _noise(startTime, duration, filterFreq, peakGain, filterType = 'bandpass') {
    const frameCount = Math.max(256, Math.floor(this.ctx.sampleRate * duration));
    const buf = this.ctx.createBuffer(1, frameCount, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < frameCount; i += 1) {
      ch[i] = Math.random() * 2 - 1;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(peakGain, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }
}
