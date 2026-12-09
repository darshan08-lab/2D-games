import { Entity } from './Entity.js';

/**
 * Procedural storm rain particle with camera-relative viewport wrapping for constant density across large maps.
 */
export class WeatherParticle extends Entity {
  /**
   * @param {number} boundsWidth
   * @param {number} boundsHeight
   * @param {object} [options]
   */
  constructor(boundsWidth, boundsHeight, options = {}) {
    super({
      x: Math.random() * boundsWidth,
      y: Math.random() * boundsHeight,
      width: 2,
      height: 14 + Math.random() * 14,
      zIndex: options.zIndex ?? 25,
      tags: ['weather'],
    });

    this.boundsWidth = boundsWidth;
    this.boundsHeight = boundsHeight;
    this.skipCulling = options.skipCulling ?? true;
    this.baseSpeed = 580 + Math.random() * 340;
    this.speed = this.baseSpeed;
    this.windVx = options.windVx ?? -175;
    this.windJitter = (Math.random() - 0.5) * 35;
    this.baseAlpha = 0.16 + Math.random() * 0.26;
    this.alpha = this.baseAlpha;
    this.lineWidth = 1 + Math.random() * 0.8;
  }

  update(dt, context = {}) {
    const env = context.storm?.environment;
    if (env) {
      this.windVx = env.windVx + this.windJitter;
      this.speed = this.baseSpeed * (0.68 + env.rainIntensity * 0.42);
      this.alpha = Math.min(0.65, this.baseAlpha * (0.45 + env.rainIntensity * 0.65));
    }

    this.x += this.windVx * dt;
    this.y += this.speed * dt;

    const cam = context.camera;
    if (cam) {
      const minX = cam.x - 80;
      const maxX = cam.x + cam.viewportWidth / cam.zoom + 160;
      const minY = cam.y - 36;
      const maxY = cam.y + cam.viewportHeight / cam.zoom + 36;

      if (this.y > maxY) {
        this.y = minY;
        this.x = minX + Math.random() * (maxX - minX);
      } else if (this.y < minY - 40) {
        this.y = maxY;
      }

      const spanX = maxX - minX;
      if (this.x < minX) {
        this.x += spanX;
      } else if (this.x > maxX) {
        this.x -= spanX;
      }
      return;
    }

    if (this.y > this.boundsHeight + 24) {
      this.y = -24;
      this.x = Math.random() * (this.boundsWidth + 240);
    }

    if (this.x < -40) {
      this.x += this.boundsWidth + 60;
    } else if (this.x > this.boundsWidth + 60) {
      this.x -= this.boundsWidth + 60;
    }
  }

  render(ctx) {
    ctx.save();
    ctx.strokeStyle = `rgba(176, 212, 245, ${this.alpha.toFixed(2)})`;
    ctx.lineWidth = this.lineWidth;
    ctx.beginPath();
    ctx.moveTo(this.x, this.y);
    ctx.lineTo(this.x + this.windVx * 0.024, this.y + this.height);
    ctx.stroke();
    ctx.restore();
  }
}
