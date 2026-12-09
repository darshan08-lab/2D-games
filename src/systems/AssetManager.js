/**
 * Asynchronous asset registry and preloader for images, JSON, and audio.
 */
export class AssetManager {
  /**
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   */
  constructor(events = null) {
    this.events = events;
    /** @type {Map<string, any>} */
    this._assets = new Map();
  }

  /**
   * Stores an already-constructed or procedural asset directly.
   * @param {string} key
   * @param {any} asset
   */
  set(key, asset) {
    this._assets.set(key, asset);
    return asset;
  }

  /**
   * Retrieves a cached asset by key.
   * @param {string} key
   */
  get(key) {
    return this._assets.get(key);
  }

  /**
   * Checks whether an asset exists in cache.
   * @param {string} key
   */
  has(key) {
    return this._assets.has(key);
  }

  /**
   * Loads an array of manifest descriptors: { key, type, src }.
   * @param {Array<{ key: string, type: 'image' | 'json' | 'audio', src: string }>} manifest
   * @param {(progress: { loaded: number, total: number, key: string }) => void} [onProgress]
   */
  async loadManifest(manifest = [], onProgress) {
    const total = manifest.length;
    let loaded = 0;

    if (total === 0) {
      this.events?.emit('assets:complete', { loaded: 0, total: 0 });
      return;
    }

    for (const entry of manifest) {
      if (!this.has(entry.key)) {
        const asset = await this._loadEntry(entry);
        this.set(entry.key, asset);
      }

      loaded += 1;
      const progress = { loaded, total, key: entry.key };
      if (onProgress) onProgress(progress);
      this.events?.emit('assets:progress', progress);
    }

    this.events?.emit('assets:complete', { loaded, total });
  }

  async _loadEntry(entry) {
    switch (entry.type) {
      case 'image':
        return this._loadImage(entry.src);
      case 'json': {
        const response = await fetch(entry.src);
        if (!response.ok) {
          throw new Error(`Failed to load JSON asset "${entry.src}": ${response.status}`);
        }
        return response.json();
      }
      case 'audio':
        return this._loadAudio(entry.src);
      default:
        throw new Error(`Unsupported asset type "${entry.type}".`);
    }
  }

  /**
   * Creates a cross-browser offscreen canvas surface (OffscreenCanvas or fallback HTMLCanvasElement).
   * @param {number} width
   * @param {number} height
   */
  createOffscreenSurface(width, height) {
    if (typeof globalThis.OffscreenCanvas === 'function') {
      return new globalThis.OffscreenCanvas(width, height);
    }
    if (typeof globalThis.document !== 'undefined') {
      const c = globalThis.document.createElement('canvas');
      c.width = width;
      c.height = height;
      return c;
    }
    return null;
  }

  _loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = async () => {
        if (typeof img.decode === 'function') {
          await img.decode().catch(() => {});
        }
        resolve(img);
      };
      img.onerror = () => reject(new Error(`Failed to load image "${src}".`));
      img.src = src;
    });
  }

  _loadAudio(src) {
    return new Promise((resolve, reject) => {
      const audio = new Audio();
      const onReady = () => {
        cleanup();
        resolve(audio);
      };
      const onError = () => {
        cleanup();
        reject(new Error(`Failed to load audio "${src}".`));
      };
      const cleanup = () => {
        audio.removeEventListener('canplaythrough', onReady);
        audio.removeEventListener('error', onError);
      };
      audio.addEventListener('canplaythrough', onReady);
      audio.addEventListener('error', onError);
      audio.src = src;
    });
  }
}
