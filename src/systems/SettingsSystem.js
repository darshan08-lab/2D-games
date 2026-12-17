const STORAGE_KEY = 'storm_shelter_settings_v1';

const DEFAULT_SETTINGS = Object.freeze({
  touchControls: 'auto', // 'auto' | 'on' | 'off'
  particleQuality: 'high', // 'high' | 'mobile'
  cameraShake: true,
  showMinimap: true,
  showControlsHint: true,
  masterVolume: 0.7,
  sfxEnabled: true,
  ambienceEnabled: true,
  unlockAllLevels: false,
});

/**
 * Stores and persists player interface, graphics, and control preferences.
 */
export class SettingsSystem {
  /**
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   * @param {Storage | null} [storage]
   */
  constructor(events = null, storage) {
    this.events = events;
    this._storage =
      storage !== undefined
        ? storage
        : typeof globalThis.window !== 'undefined' && globalThis.window.localStorage
          ? globalThis.window.localStorage
          : null;

    this.values = { ...DEFAULT_SETTINGS };
    this.load();
  }

  load() {
    if (!this._storage) return;
    try {
      const raw = this._storage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.values = { ...DEFAULT_SETTINGS, ...parsed };
        }
      }
    } catch {
      // Ignore storage access/parse failures cleanly
    }
  }

  save() {
    if (!this._storage) return;
    try {
      this._storage.setItem(STORAGE_KEY, JSON.stringify(this.values));
    } catch {
      // Ignore storage quota/security failures cleanly
    }
  }

  get(key) {
    return this.values[key];
  }

  set(key, value) {
    if (!(key in DEFAULT_SETTINGS)) return;
    this.values[key] = value;
    this.save();
    this.events?.emit('settings:changed', { key, value, values: { ...this.values } });
  }

  cycleTouchControls() {
    const order = ['auto', 'on', 'off'];
    const idx = order.indexOf(this.values.touchControls);
    const next = order[(idx + 1) % order.length];
    this.set('touchControls', next);
    return next;
  }

  cycleParticleQuality() {
    const next = this.values.particleQuality === 'high' ? 'mobile' : 'high';
    this.set('particleQuality', next);
    return next;
  }

  cycleMasterVolume() {
    const steps = [0, 0.25, 0.5, 0.7, 1.0];
    const current = this.values.masterVolume ?? 0.7;
    const idx = steps.findIndex((s) => Math.abs(s - current) < 0.08);
    const next = steps[(idx + 1) % steps.length];
    this.set('masterVolume', next);
    return next;
  }

  toggle(key) {
    if (typeof this.values[key] !== 'boolean') return this.values[key];
    const next = !this.values[key];
    this.set(key, next);
    return next;
  }
}
