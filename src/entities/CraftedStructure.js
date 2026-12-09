import { Entity } from './Entity.js';

/**
 * Constructed campfire hearth providing flickering warm light and interactive tending.
 */
export class CampfireStructure extends Entity {
  /**
   * @param {number} x
   * @param {number} y
   * @param {boolean} [reinforced=false]
   */
  constructor(x, y, reinforced = false) {
    super({
      x,
      y,
      width: 44,
      height: 44,
      zIndex: 9,
      tags: ['obstacle', 'structure', 'campfire'],
    });
    this.id = `crafted-campfire:${Math.round(x)}:${Math.round(y)}`;
    this.label = 'Campfire';
    this.reinforced = reinforced;
    this.interactRadius = 24;
    this.emberPhase = 0;
    this.stokeTimer = 0;

    this.collider = {
      type: 'circle',
      x,
      y,
      radius: 18,
      kind: 'structure',
    };
  }

  getRenderBounds() {
    const r = this.reinforced ? 160 : 128;
    return { x: this.x - r, y: this.y - r, width: r * 2, height: r * 2 };
  }

  update(dt) {
    this.emberPhase += dt * 6;
    if (this.stokeTimer > 0) {
      this.stokeTimer = Math.max(0, this.stokeTimer - dt);
    }
  }

  onInteract(_player, context = {}) {
    this.stokeTimer = 8;
    context.gathering?.spawnPopup(this.x, this.y - 32, 'Warmth Restored', '#f6b352');
    context.showToast?.('Campfire stoked — storm chill pushed back');
  }

  render(ctx) {
    const boost = this.stokeTimer > 0 ? 1.25 : 1;
    const glowRadius = (this.reinforced ? 148 : 118) * boost;
    const glowAlpha = (0.28 + Math.sin(this.emberPhase) * 0.06) * (this.stokeTimer > 0 ? 1.15 : 1);

    ctx.save();
    ctx.translate(this.x, this.y);

    // Warm radial firelight
    const rad = ctx.createRadialGradient(0, 0, 6, 0, 0, glowRadius);
    rad.addColorStop(0, `rgba(246, 158, 66, ${Math.min(0.45, glowAlpha).toFixed(2)})`);
    rad.addColorStop(1, 'rgba(246, 158, 66, 0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(0, 0, glowRadius, 0, Math.PI * 2);
    ctx.fill();

    // Stone ring
    ctx.fillStyle = '#25211c';
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = this.reinforced ? '#66788a' : '#515d69';
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 16, Math.sin(a) * 16, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crossed logs
    ctx.strokeStyle = '#5a3a24';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-10, -7);
    ctx.lineTo(10, 7);
    ctx.moveTo(10, -7);
    ctx.lineTo(-10, 7);
    ctx.stroke();

    // Flame core
    const flicker = Math.sin(this.emberPhase * 1.6) * 2;
    ctx.fillStyle = '#f68d3e';
    ctx.beginPath();
    ctx.arc(0, -1, (8 + flicker * 0.4) * (this.stokeTimer > 0 ? 1.15 : 1), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffd573';
    ctx.beginPath();
    ctx.arc(0, -1, 4.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

/**
 * Constructed rainwater collector basin that passively captures storm water.
 */
export class RainwaterCollectorStructure extends Entity {
  /**
   * @param {number} x
   * @param {number} y
   * @param {boolean} [reinforced=false]
   */
  constructor(x, y, reinforced = false) {
    super({
      x,
      y,
      width: 48,
      height: 48,
      zIndex: 9,
      tags: ['obstacle', 'structure', 'rainwater_collector'],
    });
    this.id = `crafted-collector:${Math.round(x)}:${Math.round(y)}`;
    this.reinforced = reinforced;
    this.interactRadius = 26;
    this.maxWater = reinforced ? 8 : 6;
    this.storedWater = reinforced ? 2 : 1; // Starts primed by storm rain
    this.fillRatePerSec = reinforced ? 0.42 : 0.28;
    this.ripplePhase = 0;

    this.collider = {
      type: 'circle',
      x,
      y,
      radius: 20,
      kind: 'structure',
    };
  }

  get label() {
    const ready = Math.floor(this.storedWater);
    return ready > 0
      ? `Rainwater Collector (${ready}/${this.maxWater})`
      : 'Rainwater Collector (Filling)';
  }

  getRenderBounds() {
    return { x: this.x - 36, y: this.y - 36, width: 72, height: 72 };
  }

  update(dt) {
    this.ripplePhase += dt * 2.5;
    if (this.storedWater < this.maxWater) {
      this.storedWater = Math.min(this.maxWater, this.storedWater + this.fillRatePerSec * dt);
    }
  }

  onInteract(_player, context = {}) {
    const available = Math.floor(this.storedWater);
    if (available <= 0) {
      context.gathering?.spawnPopup(this.x, this.y - 34, 'Collecting Rain...', '#8ea5c0');
      return 0;
    }

    this.storedWater -= available;
    context.inventory?.addResource('water', available);
    context.gathering?.spawnBurst(this.x, this.y, '#6ec6ff', 8);
    context.gathering?.spawnPopup(this.x, this.y - 34, `+${available} Water`, '#6ec6ff');
    context.showToast?.(`Collected ${available} Water from Rainwater Collector`);
    return available;
  }

  render(ctx) {
    const fillRatio = Math.min(1, this.storedWater / this.maxWater);
    ctx.save();
    ctx.translate(this.x, this.y);

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.fillRect(-20, -18, 44, 44);

    // Timber frame
    ctx.fillStyle = '#5a3f28';
    ctx.strokeStyle = this.reinforced ? '#8ab4dc' : '#856141';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-22, -22, 44, 44, 6);
    ctx.fill();
    ctx.stroke();

    // Leaf/tarp catchment liner
    ctx.fillStyle = '#1b3530';
    ctx.beginPath();
    ctx.roundRect(-16, -16, 32, 32, 4);
    ctx.fill();

    // Accumulated rainwater level
    if (fillRatio > 0.05) {
      const poolR = 5 + fillRatio * 10;
      ctx.fillStyle = '#2d7fb3';
      ctx.beginPath();
      ctx.arc(0, 0, poolR, 0, Math.PI * 2);
      ctx.fill();

      const rip = (this.ripplePhase % 1) * poolR;
      ctx.strokeStyle = 'rgba(180, 226, 255, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, rip), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Water ready pip
    if (Math.floor(this.storedWater) > 0) {
      ctx.fillStyle = '#6ec6ff';
      ctx.beginPath();
      ctx.arc(16, -16, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
