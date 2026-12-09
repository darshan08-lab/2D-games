/**
 * 2D world camera supporting smooth follow, world-bounds clamping, zoom, and screen shake.
 */
export class Camera2D {
  /**
   * @param {object} [options]
   * @param {number} [options.viewportWidth=1280]
   * @param {number} [options.viewportHeight=720]
   * @param {{ width: number, height: number } | null} [options.worldBounds=null]
   */
  constructor(options = {}) {
    this.viewportWidth = options.viewportWidth ?? 1280;
    this.viewportHeight = options.viewportHeight ?? 720;
    this.worldBounds = options.worldBounds ?? null;

    this.x = 0;
    this.y = 0;
    this.zoom = options.zoom ?? 1;
    this.shakeEnabled = options.shakeEnabled ?? true;

    this._shakeIntensity = 0;
    this._shakeDuration = 0;
    this._shakeTimer = 0;
    this._shakeOffsetX = 0;
    this._shakeOffsetY = 0;
  }

  /**
   * Centers the camera immediately on a world point.
   * @param {number} worldX
   * @param {number} worldY
   */
  centerOn(worldX, worldY) {
    this.x = worldX - this.viewportWidth / (2 * this.zoom);
    this.y = worldY - this.viewportHeight / (2 * this.zoom);
    this._clampToBounds();
  }

  /**
   * Smoothly follows a target { x, y } using exponential damping.
   * @param {{ x: number, y: number }} target
   * @param {number} smoothing Higher = snappier follow.
   * @param {number} dt
   */
  follow(target, smoothing, dt) {
    if (!target) return;
    const desiredX = target.x - this.viewportWidth / (2 * this.zoom);
    const desiredY = target.y - this.viewportHeight / (2 * this.zoom);
    const factor = 1 - Math.exp(-Math.max(0, smoothing) * Math.max(0, dt));

    this.x += (desiredX - this.x) * factor;
    this.y += (desiredY - this.y) * factor;
    this._clampToBounds();
  }

  /**
   * Triggers a decaying camera shake effect.
   * @param {number} intensity Peak pixel displacement.
   * @param {number} duration Duration in seconds.
   */
  shake(intensity = 8, duration = 0.35) {
    if (!this.shakeEnabled) return;
    this._shakeIntensity = Math.max(this._shakeIntensity, intensity);
    this._shakeDuration = Math.max(duration, 0.001);
    this._shakeTimer = this._shakeDuration;
  }

  /**
   * Advances camera effects such as screen shake.
   * @param {number} dt
   */
  update(dt) {
    if (this._shakeTimer > 0) {
      this._shakeTimer = Math.max(0, this._shakeTimer - dt);
      const decay = this._shakeTimer / this._shakeDuration;
      const mag = this._shakeIntensity * decay;
      this._shakeOffsetX = (Math.random() * 2 - 1) * mag;
      this._shakeOffsetY = (Math.random() * 2 - 1) * mag;
      if (this._shakeTimer === 0) {
        this._shakeIntensity = 0;
      }
    } else {
      this._shakeOffsetX = 0;
      this._shakeOffsetY = 0;
    }
  }

  /**
   * Applies world-to-viewport transform onto a 2D canvas context.
   * @param {CanvasRenderingContext2D} ctx
   */
  applyTransform(ctx) {
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-(this.x + this._shakeOffsetX), -(this.y + this._shakeOffsetY));
  }

  /**
   * Converts logical canvas coordinates into world coordinates.
   * @param {number} logicalX
   * @param {number} logicalY
   */
  screenToWorld(logicalX, logicalY) {
    return {
      x: logicalX / this.zoom + this.x,
      y: logicalY / this.zoom + this.y,
    };
  }

  /**
   * Converts world coordinates into logical canvas coordinates.
   * @param {number} worldX
   * @param {number} worldY
   */
  worldToScreen(worldX, worldY) {
    return {
      x: (worldX - this.x) * this.zoom,
      y: (worldY - this.y) * this.zoom,
    };
  }

  /**
   * Returns true if a world-space AABB overlaps the current camera viewport (plus margin).
   * Used for frustum culling static/dynamic props without reducing visual density.
   * @param {number} x
   * @param {number} y
   * @param {number} width
   * @param {number} height
   * @param {number} [margin=64]
   */
  isRectVisible(x, y, width, height, margin = 64) {
    const viewW = this.viewportWidth / this.zoom;
    const viewH = this.viewportHeight / this.zoom;
    return (
      x + width >= this.x - margin &&
      x <= this.x + viewW + margin &&
      y + height >= this.y - margin &&
      y <= this.y + viewH + margin
    );
  }

  _clampToBounds() {
    if (!this.worldBounds) return;
    const viewW = this.viewportWidth / this.zoom;
    const viewH = this.viewportHeight / this.zoom;
    const maxX = Math.max(0, this.worldBounds.width - viewW);
    const maxY = Math.max(0, this.worldBounds.height - viewH);

    this.x = Math.min(Math.max(0, this.x), maxX);
    this.y = Math.min(Math.max(0, this.y), maxY);
  }
}
