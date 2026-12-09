import { Entity } from './Entity.js';

/**
 * Procedural storm rain particle with wrap-around bounds.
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
      zIndex: options.zIndex ?? 5,
      tags: ['weather'],
    });

    this.boundsWidth = boundsWidth;
    this.boundsHeight = boundsHeight;
    this.speed = 640 + Math.random() * 380;
    this.windVx = options.windVx ?? -175;
    this.alpha = 0.16 + Math.random() * 0.28;
    this.lineWidth = 1 + Math.random() * 0.8;
  }

  update(dt) {
    this.x += this.windVx * dt;
    this.y += this.speed * dt;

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
