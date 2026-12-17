import { Entity } from './Entity.js';

function applyResourceNodeMixin(entity, spec) {
  entity.isResourceNode = true;
  entity.resourceLabel = spec.resourceLabel;
  entity.label = spec.resourceLabel;
  entity.requiredTool = spec.requiredTool ?? null;
  entity.gatherAction = spec.gatherAction ?? 'forage';
  entity.gatherDuration = spec.gatherDuration ?? 0.55;
  entity.interactRadius = spec.interactRadius ?? 22;
  entity.yields = { ...spec.yields };
  entity.burstColor = spec.burstColor ?? '#eaf2fb';
  entity.respawnDuration = spec.respawnDuration ?? 20;
  entity.respawnTimer = 0;
  entity.depleted = false;
  entity.hitShakeTimer = 0;

  entity.harvest = function harvest() {
    if (this.depleted) return {};
    this.depleted = true;
    this.respawnTimer = this.respawnDuration;
    this.hitShakeTimer = 0.22;
    return { ...this.yields };
  };

  entity.updateResourceState = function updateResourceState(dt) {
    if (this.hitShakeTimer > 0) {
      this.hitShakeTimer = Math.max(0, this.hitShakeTimer - dt);
    }
    if (this.depleted) {
      this.respawnTimer = Math.max(0, this.respawnTimer - dt);
      if (this.respawnTimer === 0) {
        this.depleted = false;
      }
    }
  };
}

/**
 * Top-down wilderness tree with species variants ('pine', 'oak', 'dead'),
 * choppable for Wood with a Hatchet, leaving a respawning stump when depleted.
 */
export class TreeProp extends Entity {
  /**
   * @param {number} x Trunk center X
   * @param {number} y Trunk center Y
   * @param {number} [scale=1]
   * @param {'pine' | 'oak' | 'dead'} [variant='pine']
   */
  constructor(x, y, scale = 1, variant = 'pine') {
    super({
      x,
      y,
      width: 72 * scale,
      height: 72 * scale,
      zIndex: 14,
      tags: ['obstacle', 'tree', 'resource'],
    });
    this.scale = scale;
    this.variant = variant;
    this.swayPhase = (x * 0.013 + y * 0.017) % (Math.PI * 2);
    this._windLeanX = 0;
    this._windLeanY = 0;
    this._swayAmp = 1;
    this.collider = {
      type: 'circle',
      x,
      y,
      radius: (variant === 'dead' ? 12 : 16) * scale,
      kind: 'tree',
    };

    const label =
      variant === 'oak'
        ? 'Oak Tree'
        : variant === 'palm'
          ? 'Palm Tree'
          : variant === 'dead'
            ? 'Deadwood'
            : 'Pine Tree';
    applyResourceNodeMixin(this, {
      resourceLabel: label,
      requiredTool: 'axe',
      gatherAction: 'chop',
      gatherDuration: 0.72,
      interactRadius: 24 * scale,
      yields: variant === 'palm' ? { wood: 3, leaves: 2 } : { wood: variant === 'dead' ? 2 : 3 },
      burstColor: '#c98b55',
      respawnDuration: 28,
    });
  }

  getRenderBounds() {
    const r = 52 * this.scale;
    return { x: this.x - r, y: this.y - r, width: r * 2, height: r * 2 };
  }

  update(dt, context = {}) {
    const w = context.weather;
    const windSpeed = w ? w.current.windSpeed : 120;
    const norm = Math.min(2.2, windSpeed / 180);
    this.swayPhase += dt * (1.8 + norm * 2.4);
    this._swayAmp = 0.8 + norm * 1.15;
    if (w) {
      this._windLeanX = (w.windVx / 420) * 5.5 * this.scale;
      this._windLeanY = (w.windVy / 420) * 4.5 * this.scale;
    }
  }

  render(ctx) {
    const s = this.scale;
    const sway = Math.sin(this.swayPhase) * 2.5 * s * (this._swayAmp ?? 1);
    const leanX = (this._windLeanX ?? 0) + sway;
    const leanY = (this._windLeanY ?? 0) + Math.cos(this.swayPhase * 0.8) * 1.2 * s;
    const shakeX = this.hitShakeTimer > 0 ? Math.sin(this.hitShakeTimer * 55) * 3 : 0;

    ctx.save();
    ctx.translate(this.x + shakeX, this.y);

    if (this.depleted) {
      // Chopped tree stump
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.ellipse(3 * s, 4 * s, 14 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#4e3727';
      ctx.strokeStyle = '#7c593e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 12 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#b48257';
      ctx.beginPath();
      ctx.arc(0, 0, 7 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Top-down cast shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(8 * s, 10 * s, 30 * s, 22 * s, 0.25, 0, Math.PI * 2);
    ctx.fill();

    if (this.variant === 'dead') {
      this._renderDeadSnag(ctx, s);
      ctx.restore();
      return;
    }

    ctx.fillStyle = '#3a291f';
    ctx.beginPath();
    ctx.arc(0, 0, 9 * s, 0, Math.PI * 2);
    ctx.fill();

    if (this.variant === 'oak') {
      this._renderOakCanopy(ctx, s, leanX, leanY);
    } else if (this.variant === 'palm') {
      this._renderPalmCanopy(ctx, s, leanX, leanY);
    } else {
      this._renderPineCanopy(ctx, s, leanX, leanY);
    }

    ctx.restore();
  }

  _renderPineCanopy(ctx, s, swayX, swayY = 0) {
    const rings = [
      { r: 34 * s, color: '#112722', ox: swayX * 0.35, oy: swayY * 0.35 },
      { r: 26 * s, color: '#17362e', ox: swayX * 0.65, oy: -2 * s + swayY * 0.65 },
      { r: 17 * s, color: '#214a3e', ox: swayX, oy: -4 * s + swayY },
    ];
    for (const ring of rings) {
      ctx.fillStyle = ring.color;
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const ang = (i / 10) * Math.PI * 2;
        const rad = ring.r * (i % 2 === 0 ? 1 : 0.78);
        const px = ring.ox + Math.cos(ang) * rad;
        const py = ring.oy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  _renderOakCanopy(ctx, s, swayX, swayY = 0) {
    const lobes = [
      [-14 * s, -8 * s, 20 * s, '#173124'],
      [14 * s, -6 * s, 19 * s, '#1a3829'],
      [-8 * s, 13 * s, 18 * s, '#152c21'],
      [11 * s, 11 * s, 17 * s, '#1d3e2d'],
      [0, 0, 22 * s, '#234b36'],
    ];
    for (const [lx, ly, lr, color] of lobes) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(lx + swayX * 0.55, ly + swayY * 0.55, lr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _renderPalmCanopy(ctx, s, swayX, swayY = 0) {
    // Slightly curved coastal palm trunk leaning with wind
    ctx.strokeStyle = '#6e523a';
    ctx.lineWidth = 7 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(swayX * 0.65, -8 * s + swayY * 0.65);
    ctx.stroke();

    const cx = swayX * 0.9;
    const cy = -8 * s + swayY * 0.9;
    ctx.strokeStyle = '#2d6b3f';
    ctx.lineWidth = 5 * s;
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const tipX = cx + Math.cos(a) * 28 * s + swayX * 0.4;
      const tipY = cy + Math.sin(a) * 24 * s + swayY * 0.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    }

    ctx.fillStyle = '#4f3a24';
    ctx.beginPath();
    ctx.arc(cx - 3 * s, cy + 3 * s, 4 * s, 0, Math.PI * 2);
    ctx.arc(cx + 3 * s, cy + 3 * s, 4 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  _renderDeadSnag(ctx, s) {
    ctx.strokeStyle = '#4e4239';
    ctx.lineCap = 'round';
    ctx.lineWidth = 6 * s;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-18 * s, -16 * s);
    ctx.moveTo(0, 0);
    ctx.lineTo(20 * s, -10 * s);
    ctx.moveTo(0, 0);
    ctx.lineTo(6 * s, 19 * s);
    ctx.stroke();

    ctx.fillStyle = '#3c312a';
    ctx.beginPath();
    ctx.arc(0, 0, 10 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Top-down wild bush / bramble thicket yielding Leaves and Berries (or Fiber).
 */
export class BushProp extends Entity {
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} [radius=18]
   * @param {'bramble' | 'fern' | 'berry'} [variant='bramble']
   */
  constructor(x, y, radius = 18, variant = 'bramble') {
    super({
      x,
      y,
      width: radius * 2,
      height: radius * 2,
      zIndex: 11,
      tags: ['obstacle', 'bush', 'resource'],
    });
    this.radius = radius;
    this.variant = variant;
    this.quiverPhase = (x * 0.02 + y * 0.01) % (Math.PI * 2);
    this.collider = {
      type: 'circle',
      x,
      y,
      radius: radius * 0.72,
      kind: 'bush',
    };

    const yields =
      variant === 'berry'
        ? { berries: 2, leaves: 1 }
        : variant === 'fern'
          ? { leaves: 2, fiber: 1 }
          : { leaves: 2 };
    const label =
      variant === 'berry'
        ? 'Berry Bush'
        : variant === 'fern'
          ? 'Fern Bush'
          : 'Bramble Bush';

    applyResourceNodeMixin(this, {
      resourceLabel: label,
      requiredTool: null,
      gatherAction: 'forage',
      gatherDuration: 0.48,
      interactRadius: radius + 6,
      yields,
      burstColor: variant === 'berry' ? '#e06377' : '#65b87a',
      respawnDuration: 18,
    });
  }

  getRenderBounds() {
    const r = this.radius + 8;
    return { x: this.x - r, y: this.y - r, width: r * 2, height: r * 2 };
  }

  update(dt, context = {}) {
    const windSpeed = context.weather ? context.weather.current.windSpeed : 120;
    const norm = Math.min(2.2, windSpeed / 180);
    this.quiverPhase += dt * (2.6 + norm * 2.8);
    this._swayAmp = 0.85 + norm * 0.9;
  }

  render(ctx) {
    const r = this.radius;
    const sway = Math.sin(this.quiverPhase) * 1.2 * (this._swayAmp ?? 1);

    ctx.save();
    ctx.translate(this.x, this.y);

    if (this.depleted) {
      // Stripped twig base while regrowing
      ctx.strokeStyle = '#4e3f32';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, 4);
      ctx.lineTo(r * 0.4, -5);
      ctx.moveTo(r * 0.45, 5);
      ctx.lineTo(-r * 0.3, -6);
      ctx.moveTo(0, 6);
      ctx.lineTo(1, -7);
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath();
    ctx.ellipse(3, 5, r * 1.05, r * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    const baseColor =
      this.variant === 'fern' ? '#1c4030' : this.variant === 'berry' ? '#1a382c' : '#183326';
    const topColor =
      this.variant === 'fern' ? '#295942' : this.variant === 'berry' ? '#244b3a' : '#224533';

    const puffs = [
      [-r * 0.42, -r * 0.25, r * 0.62],
      [r * 0.42, -r * 0.18, r * 0.58],
      [-r * 0.2, r * 0.35, r * 0.58],
      [r * 0.3, r * 0.32, r * 0.54],
    ];
    ctx.fillStyle = baseColor;
    for (const [px, py, pr] of puffs) {
      ctx.beginPath();
      ctx.arc(px + sway * 0.5, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = topColor;
    ctx.beginPath();
    ctx.arc(sway, -2, r * 0.65, 0, Math.PI * 2);
    ctx.fill();

    if (this.variant === 'berry') {
      ctx.fillStyle = '#e06377';
      for (const [bx, by] of [
        [-5, -4],
        [6, -1],
        [-2, 6],
        [4, 5],
      ]) {
        ctx.beginPath();
        ctx.arc(bx + sway, by, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}

/**
 * Top-down rock / boulder node mineable for Stone with a Pickaxe.
 */
export class RockProp extends Entity {
  /**
   * @param {number} x
   * @param {number} y
   * @param {number} [radius=24]
   * @param {'slate' | 'mossy' | 'cluster'} [variant='slate']
   */
  constructor(x, y, radius = 24, variant = 'slate') {
    super({
      x,
      y,
      width: radius * 2,
      height: radius * 2,
      zIndex: 9,
      tags: ['obstacle', 'rock', 'resource'],
    });
    this.radius = radius;
    this.variant = variant;
    this.collider = {
      type: 'circle',
      x,
      y,
      radius: radius * 0.9,
      kind: 'rock',
    };

    applyResourceNodeMixin(this, {
      resourceLabel: variant === 'cluster' ? 'Stone Outcrop' : 'Boulder',
      requiredTool: 'pickaxe',
      gatherAction: 'mine',
      gatherDuration: 0.78,
      interactRadius: radius + 6,
      yields: { stone: variant === 'cluster' ? 3 : 2 },
      burstColor: '#9fb0c2',
      respawnDuration: 34,
    });
  }

  getRenderBounds() {
    const r = this.radius + 8;
    return { x: this.x - r, y: this.y - r, width: r * 2, height: r * 2 };
  }

  render(ctx) {
    const r = this.radius;
    const shakeX = this.hitShakeTimer > 0 ? Math.sin(this.hitShakeTimer * 55) * 2.5 : 0;
    ctx.save();
    ctx.translate(this.x + shakeX, this.y);

    if (this.depleted) {
      // Quarried rubble pile
      ctx.fillStyle = '#2d3742';
      for (const [rx, ry, rr] of [
        [-r * 0.35, 2, r * 0.34],
        [r * 0.28, -3, r * 0.3],
        [0, r * 0.25, r * 0.26],
      ]) {
        ctx.beginPath();
        ctx.arc(rx, ry, rr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(4, 6, r * 1.06, r * 0.78, 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = this.variant === 'mossy' ? '#36444b' : '#3a4654';
    ctx.strokeStyle = '#556679';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.88, r * 0.25);
    ctx.lineTo(-r * 0.68, -r * 0.6);
    ctx.lineTo(0, -r * 0.88);
    ctx.lineTo(r * 0.78, -r * 0.45);
    ctx.lineTo(r * 0.9, r * 0.32);
    ctx.lineTo(r * 0.2, r * 0.72);
    ctx.lineTo(-r * 0.55, r * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(182, 206, 232, 0.14)';
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, -r * 0.45);
    ctx.lineTo(0, -r * 0.75);
    ctx.lineTo(r * 0.45, -r * 0.35);
    ctx.lineTo(-r * 0.15, -r * 0.15);
    ctx.closePath();
    ctx.fill();

    if (this.variant === 'mossy') {
      ctx.fillStyle = 'rgba(56, 108, 76, 0.72)';
      ctx.beginPath();
      ctx.arc(-r * 0.28, r * 0.28, r * 0.32, 0, Math.PI * 2);
      ctx.arc(r * 0.32, -r * 0.12, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.variant === 'cluster') {
      ctx.fillStyle = '#2f3a47';
      ctx.beginPath();
      ctx.arc(r * 0.62, r * 0.46, r * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

/**
 * Walkable wild flax / tall reed clump harvested by hand for Plant Fibers.
 */
export class FiberPatchProp extends Entity {
  /**
   * @param {number} x
   * @param {number} y
   */
  constructor(x, y) {
    super({
      x,
      y,
      width: 34,
      height: 34,
      zIndex: 6,
      tags: ['fiber', 'resource'],
    });
    this.swayPhase = (x * 0.03 + y * 0.02) % (Math.PI * 2);

    applyResourceNodeMixin(this, {
      resourceLabel: 'Wild Reeds',
      requiredTool: null,
      gatherAction: 'forage',
      gatherDuration: 0.44,
      interactRadius: 16,
      yields: { fiber: 3 },
      burstColor: '#b8c474',
      respawnDuration: 16,
    });
  }

  getRenderBounds() {
    return { x: this.x - 24, y: this.y - 24, width: 48, height: 48 };
  }

  update(dt) {
    this.swayPhase += dt * 3.4;
  }

  render(ctx) {
    const sway = Math.sin(this.swayPhase) * 2.4;
    ctx.save();
    ctx.translate(this.x, this.y);

    if (this.depleted) {
      ctx.strokeStyle = '#5f6940';
      ctx.lineWidth = 2;
      for (let i = -8; i <= 8; i += 5) {
        ctx.beginPath();
        ctx.moveTo(i, 4);
        ctx.lineTo(i + 1, -2);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    ctx.strokeStyle = '#8fa354';
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.2;
    const blades = [
      [-10, 6, -13 + sway, -11],
      [-4, 7, -5 + sway, -15],
      [2, 7, 3 + sway, -14],
      [8, 6, 12 + sway, -10],
    ];
    for (const [x1, y1, x2, y2] of blades) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Golden-tan seed tips
    ctx.fillStyle = '#c8d17b';
    for (const [, , x2, y2] of blades) {
      ctx.beginPath();
      ctx.arc(x2, y2, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

/**
 * Interactive pond shoreline water-collection point.
 */
export class WaterSourceNode {
  /**
   * @param {number} x
   * @param {number} y
   * @param {string} [label='Pond Water']
   */
  constructor(x, y, label = 'Pond Water') {
    this.id = `water:${Math.round(x)}:${Math.round(y)}`;
    this.x = x;
    this.y = y;
    applyResourceNodeMixin(this, {
      resourceLabel: label,
      requiredTool: null,
      gatherAction: 'water',
      gatherDuration: 0.5,
      interactRadius: 24,
      yields: { water: 2 },
      burstColor: '#6ec6ff',
      respawnDuration: 5,
    });
  }
}

/**
 * Animated water surface ripples & deep-water pond entity.
 */
export class PondEntity extends Entity {
  /**
   * @param {number} x Center X
   * @param {number} y Center Y
   * @param {number} rx Horizontal radius
   * @param {number} ry Vertical radius
   */
  constructor(x, y, rx = 135, ry = 92) {
    super({
      x,
      y,
      width: rx * 2,
      height: ry * 2,
      zIndex: 2,
      tags: ['water', 'pond'],
    });
    this.rx = rx;
    this.ry = ry;
    this.ripples = Array.from({ length: 4 }, (_, idx) => ({
      ox: ((idx - 1.5) * 0.38) * rx,
      oy: ((idx % 2 === 0 ? -1 : 1) * 0.25) * ry,
      phase: idx * 0.28,
    }));

    const innerR = Math.min(rx, ry) * 0.68;
    const spread = Math.max(0, (rx - innerR) * 0.58);
    this.colliders = [
      { type: 'circle', x: x - spread, y, radius: innerR, kind: 'pond' },
      { type: 'circle', x: x + spread, y, radius: innerR, kind: 'pond' },
    ];

    // Accessible shoreline water collection nodes around North, South, West, East edges
    this.waterNodes = [
      new WaterSourceNode(x, y - ry * 0.85, 'Pond Water'),
      new WaterSourceNode(x, y + ry * 0.85, 'Pond Water'),
      new WaterSourceNode(x - rx * 0.86, y, 'Pond Water'),
      new WaterSourceNode(x + rx * 0.86, y, 'Pond Water'),
    ];
  }

  getRenderBounds() {
    return {
      x: this.x - this.rx - 28,
      y: this.y - this.ry - 28,
      width: (this.rx + 28) * 2,
      height: (this.ry + 28) * 2,
    };
  }

  update(dt, context = {}) {
    this._floodSwell = (context.stormPhysics?.floodLevel ?? 0) * 14;
    for (const rp of this.ripples) {
      rp.phase = (rp.phase + dt * 0.7) % 1;
    }
  }

  render(ctx) {
    const swell = this._floodSwell ?? 0;
    ctx.save();
    ctx.translate(this.x, this.y);

    ctx.fillStyle = '#25211b';
    ctx.beginPath();
    ctx.ellipse(0, 0, this.rx + 18 + swell, this.ry + 15 + swell, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#18374b';
    ctx.beginPath();
    ctx.ellipse(0, 0, this.rx + swell * 0.75, this.ry + swell * 0.75, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f2536';
    ctx.beginPath();
    ctx.ellipse(4, 3, this.rx * 0.72, this.ry * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 1.2;
    for (const rp of this.ripples) {
      const alpha = (1 - rp.phase) * 0.35;
      ctx.strokeStyle = `rgba(155, 210, 245, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(rp.ox, rp.oy, 4 + rp.phase * 18, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = '#355c42';
    ctx.lineWidth = 2;
    for (const [rxp, ryp] of [
      [-this.rx * 0.84, -this.ry * 0.35],
      [this.rx * 0.82, this.ry * 0.4],
      [-this.rx * 0.35, this.ry * 0.85],
    ]) {
      ctx.beginPath();
      ctx.moveTo(rxp, ryp);
      ctx.lineTo(rxp - 4, ryp - 10);
      ctx.moveTo(rxp + 4, ryp + 2);
      ctx.lineTo(rxp + 7, ryp - 8);
      ctx.stroke();
    }

    ctx.restore();
  }
}

/**
 * Abandoned wilderness & ruins props (crates, rusted barrels, car wrecks, campfires).
 */
export class AbandonedProp extends Entity {
  /**
   * @param {number} x
   * @param {number} y
   * @param {'barrel' | 'crate' | 'car_wreck' | 'campfire'} kind
   * @param {number} [rotation=0]
   */
  constructor(x, y, kind = 'crate', rotation = 0) {
    const dims =
      kind === 'car_wreck'
        ? { w: 108, h: 52, colR: 0 }
        : kind === 'campfire'
          ? { w: 40, h: 40, colR: 16 }
          : { w: 32, h: 32, colR: 15 };

    super({
      x,
      y,
      width: dims.w,
      height: dims.h,
      zIndex: 9,
      tags: ['obstacle', 'abandoned', kind],
    });
    this.kind = kind;
    this.rotation = rotation;
    this.emberPhase = Math.random() * Math.PI * 2;

    this.collider =
      kind === 'car_wreck'
        ? {
            type: 'rect',
            x: x - dims.w / 2,
            y: y - dims.h / 2,
            width: dims.w,
            height: dims.h,
            kind: 'abandoned',
          }
        : {
            type: 'circle',
            x,
            y,
            radius: dims.colR,
            kind: 'abandoned',
          };
  }

  getRenderBounds() {
    const pad = 70;
    return { x: this.x - pad, y: this.y - pad, width: pad * 2, height: pad * 2 };
  }

  update(dt) {
    if (this.kind === 'campfire') {
      this.emberPhase += dt * 5;
    }
  }

  render(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation);

    if (this.kind === 'barrel') {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(3, 4, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6b3b2e';
      ctx.strokeStyle = '#995c48';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#47251c';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.kind === 'crate') {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(-13, -12, 30, 30);
      ctx.fillStyle = '#4e3c2a';
      ctx.strokeStyle = '#73593f';
      ctx.lineWidth = 2;
      ctx.fillRect(-16, -16, 32, 32);
      ctx.strokeRect(-16, -16, 32, 32);
      ctx.beginPath();
      ctx.moveTo(-16, -16);
      ctx.lineTo(16, 16);
      ctx.stroke();
    } else if (this.kind === 'car_wreck') {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(-50, -22, 108, 52);
      ctx.fillStyle = '#3c434a';
      ctx.strokeStyle = '#646e78';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-54, -26, 108, 52, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#20262c';
      ctx.fillRect(-26, -19, 48, 38);
      ctx.fillStyle = '#4e392d';
      ctx.fillRect(22, -16, 18, 32);
    } else if (this.kind === 'campfire') {
      ctx.fillStyle = '#24201c';
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4a545e';
      for (let i = 0; i < 7; i += 1) {
        const a = (i / 7) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 14, Math.sin(a) * 14, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const glow = 0.45 + Math.sin(this.emberPhase) * 0.2;
      ctx.fillStyle = `rgba(246, 130, 62, ${glow.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

/**
 * Solid exterior outbuilding or ruined wall segment with AABB collider.
 */
export class BuildingBlock extends Entity {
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

  getRenderBounds() {
    return { x: this.x - 10, y: this.y - 10, width: this.width + 24, height: this.height + 24 };
  }

  render(ctx) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fillRect(this.x + 5, this.y + 7, this.width, this.height);

    ctx.fillStyle = this.fill;
    ctx.strokeStyle = this.stroke;
    ctx.lineWidth = 2;
    ctx.fillRect(this.x, this.y, this.width, this.height);
    ctx.strokeRect(this.x, this.y, this.width, this.height);

    if (this.label) {
      ctx.fillStyle = 'rgba(229, 237, 247, 0.65)';
      ctx.font = '600 11px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(this.label, this.x + this.width / 2, this.y + this.height / 2 + 4);
    }
    ctx.restore();
  }
}

/**
 * Interactive abandoned supply cache (crate, ranger pack, or field chest)
 * yielding starter/emergency materials for level exploration objectives.
 */
export class AbandonedSupplyProp extends Entity {
  /**
   * @param {number} x
   * @param {number} y
   * @param {object} [options]
   */
  constructor(x, y, options = {}) {
    super({
      x,
      y,
      width: 38,
      height: 34,
      zIndex: 10,
      tags: ['obstacle', 'abandoned_supply', 'supply'],
    });
    this.supplyId = options.id ?? `supply:${Math.round(x)}:${Math.round(y)}`;
    this.label = options.label ?? 'Abandoned Supplies';
    this.variant = options.variant ?? 'crate'; // 'crate' | 'pack' | 'chest'
    this.rewards = { ...(options.rewards ?? { wood: 3, stone: 2, leaves: 2 }) };
    this.warmGear = options.warmGear ?? 0;
    this.warmGearLabel = options.warmGearLabel ?? null;
    this.looted = Boolean(options.looted);
    this.interactRadius = 26;
    this.pulsePhase = (x * 0.02 + y * 0.015) % (Math.PI * 2);
    this.collider = {
      type: 'circle',
      x,
      y,
      radius: 15,
      kind: 'abandoned',
    };
  }

  getRenderBounds() {
    return { x: this.x - 32, y: this.y - 32, width: 64, height: 64 };
  }

  /**
   * Grants the cache rewards into inventory once and marks the cache looted.
   * @param {import('../systems/InventorySystem.js').InventorySystem} inventory
   * @param {object} [context]
   */
  onInteract(_player, context = {}) {
    const inventory = context.inventory;
    if (this.looted) {
      context.showToast?.(`${this.label}: Already searched`);
      return { ok: false, reason: 'already-looted' };
    }
    if (!inventory) {
      return { ok: false, reason: 'no-inventory' };
    }

    this.looted = true;
    const added = inventory.addBundle(this.rewards);
    const parts = Object.entries(added).map(([k, v]) => `+${v} ${k.replace('_', ' ')}`);
    if (this.warmGear > 0) {
      parts.unshift(this.warmGearLabel ? `+${this.warmGearLabel}` : `+${this.warmGear} Warm Gear`);
    }
    const summary = parts.join(', ');

    context.gathering?.spawnBurst(this.x, this.y, '#f6b352', 10);
    context.gathering?.spawnPopup(this.x, this.y - 26, summary || 'Supplies Found!', '#f6b352');
    context.audio?.play('craft');
    context.events?.emit('level:supplyCollected', {
      supplyId: this.supplyId,
      label: this.label,
      rewards: added,
      warmGear: this.warmGear,
    });
    context.showToast?.(`Found ${this.label}: ${summary}`);
    return { ok: true, rewards: added, warmGear: this.warmGear };
  }

  update(dt) {
    if (!this.looted) {
      this.pulsePhase += dt * 3.4;
    }
  }

  render(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);

    // Subtle beacon halo for unsearched supplies
    if (!this.looted) {
      const glow = 0.24 + Math.sin(this.pulsePhase) * 0.12;
      ctx.fillStyle = `rgba(246, 179, 82, ${glow.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.fillRect(-14, -10, 32, 24);

    if (this.variant === 'pack') {
      ctx.fillStyle = this.looted ? '#363b38' : '#566847';
      ctx.strokeStyle = this.looted ? '#565d58' : '#96ab79';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -12, 28, 24, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = this.looted ? '#4a4f4c' : '#d6a45b';
      ctx.fillRect(-9, -4, 18, 4);
      ctx.fillRect(-6, -12, 12, 5);
    } else if (this.variant === 'chest') {
      ctx.fillStyle = this.looted ? '#2d353e' : '#405366';
      ctx.strokeStyle = this.looted ? '#4f5a66' : '#8cb8de';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-17, -13, 34, 26, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = this.looted ? '#444c54' : '#f6b352';
      ctx.fillRect(-4, -3, 8, 6);
    } else {
      ctx.fillStyle = this.looted ? '#3b342c' : '#6b5134';
      ctx.strokeStyle = this.looted ? '#594e43' : '#b38959';
      ctx.lineWidth = 2;
      ctx.fillRect(-16, -13, 32, 26);
      ctx.strokeRect(-16, -13, 32, 26);
      ctx.beginPath();
      ctx.moveTo(-16, -13);
      ctx.lineTo(16, 13);
      ctx.stroke();
    }

    ctx.restore();
  }
}

/**
 * Storm-drifted floating driftwood & plank bundle found along flooded channels.
 * Can be scooped by hand with [E] / click / ACT without requiring an axe.
 */
export class FloatingWoodProp extends Entity {
  /**
   * @param {number} x
   * @param {number} y
   * @param {object} [options]
   */
  constructor(x, y, options = {}) {
    super({
      x,
      y,
      width: 46,
      height: 28,
      zIndex: 4,
      tags: ['floating_wood', 'resource'],
    });
    this.anchorX = x;
    this.anchorY = y;
    this.bobPhase = (x * 0.031 + y * 0.019) % (Math.PI * 2);
    this.rotation = options.rotation ?? ((x % 7) - 3) * 0.14;

    applyResourceNodeMixin(this, {
      resourceLabel: options.label ?? 'Floating Driftwood',
      requiredTool: null,
      gatherAction: 'forage',
      gatherDuration: 0.42,
      interactRadius: 28,
      yields: options.yields ?? { wood: 3, wooden_planks: 1 },
      burstColor: '#deb07a',
      respawnDuration: 22,
    });
  }

  getRenderBounds() {
    return { x: this.x - 32, y: this.y - 32, width: 64, height: 64 };
  }

  update(dt) {
    this.bobPhase += dt * 2.3;
    this.x = this.anchorX + Math.sin(this.bobPhase * 0.7) * 5;
    this.y = this.anchorY + Math.cos(this.bobPhase) * 3;
  }

  render(ctx) {
    if (this.depleted) return;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rotation + Math.sin(this.bobPhase * 0.8) * 0.06);

    const ripple = 0.25 + (Math.sin(this.bobPhase * 1.6) + 1) * 0.14;
    ctx.strokeStyle = `rgba(110, 198, 255, ${ripple.toFixed(2)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 1, 24, 13, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#6f4c2f';
    ctx.strokeStyle = '#a3774e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-18, -7, 36, 8, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#5c3f26';
    ctx.beginPath();
    ctx.roundRect(-15, 1, 32, 7, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#d4c391';
    ctx.fillRect(-5, -8, 3, 17);
    ctx.fillRect(6, -8, 3, 17);

    ctx.restore();
  }
}
