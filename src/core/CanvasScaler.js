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
 * Manages responsive HTML5 Canvas sizing, HiDPI scaling, and coordinate projection.
 */
export class CanvasScaler {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} container
   * @param {object} [options]
   * @param {number} [options.logicalWidth=1280]
   * @param {number} [options.logicalHeight=720]
   * @param {number} [options.maxDpr=2]
   * @param {(layout: ReturnType<typeof computeCanvasLayout>) => void} [options.onResize]
   * @param {Window | null} [options.win]
   */
  constructor(canvas, container, options = {}) {
    if (!canvas) {
      throw new Error('CanvasScaler requires a valid canvas element.');
    }

    this.canvas = canvas;
    this.container = container ?? canvas.parentElement;
    this.logicalWidth = options.logicalWidth ?? 1280;
    this.logicalHeight = options.logicalHeight ?? 720;
    this.maxDpr = options.maxDpr ?? 2;
    this.onResizeCallback = options.onResize ?? null;
    this._win = options.win !== undefined ? options.win : (globalThis.window ?? null);

    this.ctx = canvas.getContext('2d');
    this.layout = computeCanvasLayout(
      this.logicalWidth,
      this.logicalHeight,
      this.logicalWidth,
      this.logicalHeight,
      this._getDpr(),
      this.maxDpr
    );

    this._resizeObserver = null;
    this._boundResize = this.resize.bind(this);
  }

  /**
   * Begins observing container/window size changes and runs an initial resize.
   */
  observe() {
    this.resize();

    if (this._win && typeof this._win.addEventListener === 'function') {
      this._win.addEventListener('resize', this._boundResize);
    }

    if (
      this.container &&
      typeof globalThis.ResizeObserver === 'function'
    ) {
      this._resizeObserver = new globalThis.ResizeObserver(() => {
        this.resize();
      });
      this._resizeObserver.observe(this.container);
    }
  }

  /**
   * Measures the container and updates CSS size, backing store size, and 2D context transform.
   */
  resize() {
    const rect = this.container
      ? this.container.getBoundingClientRect()
      : { width: this._win?.innerWidth ?? this.logicalWidth, height: this._win?.innerHeight ?? this.logicalHeight };

    const containerWidth = rect.width > 0 ? rect.width : (this._win?.innerWidth ?? this.logicalWidth);
    const containerHeight = rect.height > 0 ? rect.height : (this._win?.innerHeight ?? this.logicalHeight);

    const layout = computeCanvasLayout(
      containerWidth,
      containerHeight,
      this.logicalWidth,
      this.logicalHeight,
      this._getDpr(),
      this.maxDpr
    );

    this.layout = layout;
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
      this.onResizeCallback(layout);
    }

    return layout;
  }

  /**
   * Resets the 2D rendering context transform to map logical coordinates cleanly.
   * @param {CanvasRenderingContext2D | null} [ctx=this.ctx]
   */
  applyTransform(ctx = this.ctx) {
    if (!ctx) return;
    ctx.setTransform(this.layout.scaleX, 0, 0, this.layout.scaleY, 0, 0);
  }

  /**
   * Converts browser client coordinates (e.g. PointerEvent.clientX/Y) into logical canvas space.
   * @param {number} clientX
   * @param {number} clientY
   * @returns {{ x: number, y: number, inside: boolean }}
   */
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

  /**
   * Stops observing resize events.
   */
  destroy() {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }
    if (this._win && typeof this._win.removeEventListener === 'function') {
      this._win.removeEventListener('resize', this._boundResize);
    }
  }

  _getDpr() {
    return this._win && typeof this._win.devicePixelRatio === 'number'
      ? this._win.devicePixelRatio
      : 1;
  }
}
