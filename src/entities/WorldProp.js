import { Entity } from './Entity.js';

/**
 * Storm-swept pine tree obstacle with solid trunk collider and swaying canopy.
 */
export class TreeProp extends Entity {
  /**
   * @param {number} x Trunk center X
   * @param {number} y Trunk center Y
   * @param {number} [scale=1]
   */
  constructor(x, y, scale = 1) {
    super({ x, y, width: 64 * scale, height: 84 * scale, zIndex: 12, tags: ['obstacle', 'tree'] });
    this.scale = scale;
    this.swayPhase = Math.random() * Math.PI * 2;
    this.collider = {
      type: 'circle',
      x,
      y,
      radius: 16 * scale,
      kind: 'tree',
    };
  }

  update(dt) {
    this.swayPhase += dt * 2.2;
  }

  render(ctx) {
    const s = this.scale;
    const sway = Math.sin(this.swayPhase) * 3.5 * s;

    ctx.save();
    ctx.translate(this.x, this.y);

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(4 * s, 8 * s, 28 * s, 12 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trunk
    ctx.fillStyle = '#3b2b22';
    ctx.fillRect(-6 * s, -14 * s, 12 * s, 22 * s);

    // Layered pine canopy
    const layers = [
      { y: -12 * s, w: 30 * s, h: 28 * s, color: '#142a26', swayFactor: 0.4 },
      { y: -28 * s, w: 24 * s, h: 26 * s, color: '#193832', swayFactor: 0.7 },
      { y: -44 * s, w: 17 * s, h: 24 * s, color: '#214840', swayFactor: 1.0 },
    ];

    for (const layer of layers) {
      const offsetX = sway * layer.swayFactor;
      ctx.fillStyle = layer.color;
      ctx.beginPath();
      ctx.moveTo(offsetX, layer.y - layer.h);
      ctx.lineTo(layer.w + offsetX * 0.5, layer.y);
      ctx.lineTo(-layer.w + offsetX * 0.5, layer.y);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }
}

/**
 * Solid boulder/rock obstacle with polygonal silhouette and circular collider.
 */
export class RockProp extends Entity {
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} [radius=24]
   */
  constructor(x, y, radius = 24) {
    super({ x, y, width: radius * 2, height: radius * 2, zIndex: 9, tags: ['obstacle', 'rock'] });
    this.radius = radius;
    this.collider = {
      type: 'circle',
      x,
      y,
      radius: radius * 0.92,
      kind: 'rock',
    };
  }

  render(ctx) {
    const r = this.radius;
    ctx.save();
    ctx.translate(this.x, this.y);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(3, r * 0.45, r * 1.05, r * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#384452';
    ctx.strokeStyle = '#536375';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, r * 0.25);
    ctx.lineTo(-r * 0.7, -r * 0.6);
    ctx.lineTo(0, -r * 0.88);
    ctx.lineTo(r * 0.78, -r * 0.45);
    ctx.lineTo(r * 0.92, r * 0.32);
    ctx.lineTo(r * 0.2, r * 0.65);
    ctx.lineTo(-r * 0.55, r * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Specular edge
    ctx.fillStyle = 'rgba(182, 206, 232, 0.14)';
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, -r * 0.45);
    ctx.lineTo(0, -r * 0.75);
    ctx.lineTo(r * 0.45, -r * 0.35);
    ctx.lineTo(-r * 0.15, -r * 0.18);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }
}

/**
 * Solid exterior outbuilding or reinforced wall segment with AABB collider.
 */
export class BuildingBlock extends Entity {
  /**
   * @param {object} options
   * @param {number} options.x
   * @param {number} options.y
   * @param {number} options.width
   * @param {number} options.height
   * @param {string} [options.label='']
   * @param {string} [options.fill='#222d3b']
   * @param {string} [options.stroke='#445973']
   * @param {number} [options.zIndex=8]
   */
  constructor(options) {
    super({
      x: options.x,
      y: options.y,
      width: options.width,
      height: options.height,
      zIndex: options.zIndex ?? 8,
      tags: ['obstacle', 'building'],
    });
    this.label = options.label ?? '';
    this.fill = options.fill ?? '#222d3b';
    this.stroke = options.stroke ?? '#445973';
    this.collider = {
      type: 'rect',
      x: options.x,
      y: options.y,
      width: options.width,
      height: options.height,
      kind: 'building',
    };
  }

  render(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(this.x + 5, this.y + 7, this.width, this.height);

    ctx.fillStyle = this.fill;
    ctx.strokeStyle = this.stroke;
    ctx.lineWidth = 2;
    ctx.fillRect(this.x, this.y, this.width, this.height);
    ctx.strokeRect(this.x, this.y, this.width, this.height);

    if (this.label) {
      ctx.fillStyle = 'rgba(229, 237, 247, 0.62)';
      ctx.font = '600 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(this.label, this.x + this.width / 2, this.y + this.height / 2 + 4);
    }
    ctx.restore();
  }
}
