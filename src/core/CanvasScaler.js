/**
 * Computes responsive aspect-ratio-preserving canvas dimensions and DPR backing store scale.
 *
 * @param {number} containerWidth Available CSS width in pixels.
 * @param {number} containerHeight Available CSS height in pixels.
 * @param {number} logicalWidth Virtual game width.
 * @param {number} logicalHeight Virtual game height.
 * @param {number} [dpr=1] Device pixel ratio.
 * @param {number} [maxDpr=2] Maximum clamped DPR to cap fill-rate cost.
 */
export function computeCanvasLayout(
  containerWidth,
  containerHeight,
  logicalWidth,
  logicalHeight,
  dpr = 1,
  maxDpr = 2
) {
  const safeW = Math.max(1, containerWidth);
  const safeH = Math.max(1, containerHeight);
  const aspect = logicalWidth / logicalHeight;

  let cssWidth = safeW;
  let cssHeight = cssWidth / aspect;

  if (cssHeight > safeH) {
    cssHeight = safeH;
    cssWidth = cssHeight * aspect;
  }

  cssWidth = Math.max(1, Math.floor(cssWidth));
  cssHeight = Math.max(1, Math.floor(cssHeight));

  const effectiveDpr = Math.min(Math.max(1, dpr || 1), maxDpr);
  const backingWidth = Math.max(1, Math.round(cssWidth * effectiveDpr));
  const backingHeight = Math.max(1, Math.round(cssHeight * effectiveDpr));

  const scaleX = backingWidth / logicalWidth;
  const scaleY = backingHeight / logicalHeight;

  return {
    cssWidth,
    cssHeight,
    backingWidth,
    backingHeight,
    effectiveDpr,
    scaleX,
    scaleY,
  };
}

/**
 * Manages responsive HTML5 Canvas sizing, portrait/landscape adaptation,
 * HiDPI scaling, and cross-browser 2D context optimization.
 */
export class CanvasScaler {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} container
   * @param {object} [options]
   * @param {number} [options.logicalWidth=1280]
   * @param {number} [options.logicalHeight=720]
   * @param {number} [options.maxDpr=2]
   * @param {boolean} [options.adaptiveOrientation=false]
   * @param {(layout: object) => void} [options.onResize]
   * @param {Window | null} [options.win]
   */
  constructor(canvas, container, options = {}) {
    if (!canvas) {
      throw new Error('CanvasScaler requires a valid canvas element.');
    }

    this.canvas = canvas;
    this.container = container ?? canvas.parentElement;
    this.baseLandscapeWidth = options.logicalWidth ?? 1280;
    this.baseLandscapeHeight = options.logicalHeight ?? 720;
    this.logicalWidth = this.baseLandscapeWidth;
    this.logicalHeight = this.baseLandscapeHeight;
    this.adaptiveOrientation = Boolean(options.adaptiveOrientation);
    this.orientation = 'landscape';

    this.maxDpr = options.maxDpr ?? 2;
    this.onResizeCallback = options.onResize ?? null;
    this._win = options.win !== undefined ? options.win : (globalThis.window ?? null);

    // Prefer opaque desynchronized 2D context for lower latency on iOS, Android, macOS, and Windows
    this.ctx =
      canvas.getContext('2d', { alpha: false, desynchronized: true }) ??
      canvas.getContext('2d');

    this.layout = computeCanvasLayout(
      this.logicalWidth,
      this.logicalHeight,
      this.logicalWidth,
      this.logicalHeight,
      this._getDpr(),
      this._getEffectiveMaxDpr()
    );

    this._resizeObserver = null;
    this._boundResize = this.resize.bind(this);
  }

  /**
   * Begins observing container, window, visualViewport, and orientation changes.
   */
  observe() {
    this.resize();

    if (this._win && typeof this._win.addEventListener === 'function') {
      this._win.addEventListener('resize', this._boundResize);
      this._win.addEventListener('orientationchange', this._boundResize);
      this._win.visualViewport?.addEventListener?.('resize', this._boundResize);
    }

    if (this.container && typeof globalThis.ResizeObserver === 'function') {
      this._resizeObserver = new globalThis.ResizeObserver(() => {
        this.resize();
      });
      this._resizeObserver.observe(this.container);
    }
  }

  /**
   * Measures the container, adapts portrait/landscape logical dimensions if enabled,
   * and updates CSS size, backing store size, and 2D context transform.
   */
  resize() {
    const rect = this.container
      ? this.container.getBoundingClientRect()
      : {
          width: this._win?.innerWidth ?? this.logicalWidth,
          height: this._win?.innerHeight ?? this.logicalHeight,
        };

    const containerWidth = rect.width > 0 ? rect.width : (this._win?.innerWidth ?? this.logicalWidth);
    const containerHeight = rect.height > 0 ? rect.height : (this._win?.innerHeight ?? this.logicalHeight);

    if (this.adaptiveOrientation) {
      if (containerHeight > containerWidth * 1.1) {
        this.orientation = 'portrait';
        this.logicalWidth = 720;
        const targetAspect = containerHeight / Math.max(1, containerWidth);
        this.logicalHeight = Math.round(Math.min(1280, Math.max(920, 720 * targetAspect)));
      } else {
        this.orientation = 'landscape';
        this.logicalWidth = this.baseLandscapeWidth;
        this.logicalHeight = this.baseLandscapeHeight;
      }
    }

    const layout = computeCanvasLayout(
      containerWidth,
      containerHeight,
      this.logicalWidth,
      this.logicalHeight,
      this._getDpr(),
      this._getEffectiveMaxDpr()
    );

    this.layout = {
      ...layout,
      logicalWidth: this.logicalWidth,
      logicalHeight: this.logicalHeight,
      orientation: this.orientation,
    };

    this.canvas.style.width = `${layout.cssWidth}px`;
    this.canvas.style.height = `${layout.cssHeight}px`;

    if (this.canvas.width !== layout.backingWidth) {
      this.canvas.width = layout.backingWidth;
    }
    if (this.canvas.height !== layout.backingHeight) {
      this.canvas.height = layout.backingHeight;
    }

    this.applyTransform(this.ctx);

    if (this.onResizeCallback) {
      this.onResizeCallback(this.layout);
    }

    return this.layout;
  }

  applyTransform(ctx = this.ctx) {
    if (!ctx) return;
    ctx.setTransform(this.layout.scaleX, 0, 0, this.layout.scaleY, 0, 0);
  }

  clientToLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return { x: 0, y: 0, inside: false };
    }

    const normX = (clientX - rect.left) / rect.width;
    const normY = (clientY - rect.top) / rect.height;

    return {
      x: normX * this.logicalWidth,
      y: normY * this.logicalHeight,
      inside: normX >= 0 && normX <= 1 && normY >= 0 && normY <= 1,
    };
  }

  destroy() {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this._win && typeof this._win.removeEventListener === 'function') {
      this._win.removeEventListener('resize', this._boundResize);
      this._win.removeEventListener('orientationchange', this._boundResize);
      this._win.visualViewport?.removeEventListener?.('resize', this._boundResize);
    }
  }

  _getDpr() {
    return this._win && typeof this._win.devicePixelRatio === 'number'
      ? this._win.devicePixelRatio
      : 1;
  }

  _getEffectiveMaxDpr() {
    const touchPoints =
      typeof globalThis.navigator !== 'undefined' ? (globalThis.navigator.maxTouchPoints ?? 0) : 0;
    return touchPoints > 0 ? Math.min(this.maxDpr, 1.5) : this.maxDpr;
  }
}
