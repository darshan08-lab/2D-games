import { Entity } from './Entity.js';

/**
 * Playable Phase 1 survivor/scout placeholder entity inside the shelter outpost.
 */
export class Survivor extends Entity {
  /**
   * @param {number} x
   * @param {number} y
   * @param {{ minX: number, maxX: number, minY: number, maxY: number }} walkBounds
   */
  constructor(x, y, walkBounds) {
    super({
      x,
      y,
      width: 28,
      height: 36,
      zIndex: 10,
      tags: ['player', 'survivor'],
    });

    this.walkBounds = walkBounds;
    this.walkSpeed = 240;
    this.sprintMultiplier = 1.55;
    this.facingX = 1;
    this.bobPhase = 0;
    this.isMoving = false;
    this.isSprinting = false;
  }

  update(dt, context) {
    const input = context.input;
    if (!input) return;

    const move = input.getMovementVector();
    this.isSprinting = input.isKeyDown('ShiftLeft') || input.isKeyDown('ShiftRight');
    const speed = this.walkSpeed * (this.isSprinting ? this.sprintMultiplier : 1);

    this.vx = move.x * speed;
    this.vy = move.y * speed;
    this.isMoving = move.x !== 0 || move.y !== 0;

    if (move.x !== 0) {
      this.facingX = Math.sign(move.x);
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (this.walkBounds) {
      this.x = Math.min(Math.max(this.walkBounds.minX, this.x), this.walkBounds.maxX);
      this.y = Math.min(Math.max(this.walkBounds.minY, this.y), this.walkBounds.maxY);
    }

    if (this.isMoving) {
      this.bobPhase += dt * (this.isSprinting ? 14 : 9);
    } else {
      this.bobPhase = 0;
    }
  }

  render(ctx) {
    const bobOffset = this.isMoving ? Math.sin(this.bobPhase) * 2.5 : 0;

    ctx.save();
    ctx.translate(this.x, this.y);

    // Warm personal lantern glow
    const glow = ctx.createRadialGradient(0, -6, 4, 0, -6, 76);
    glow.addColorStop(0, 'rgba(246, 179, 82, 0.24)');
    glow.addColorStop(1, 'rgba(246, 179, 82, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -6, 76, 0, Math.PI * 2);
    ctx.fill();

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    ctx.ellipse(0, 17, 15, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Coat / torso
    ctx.fillStyle = '#3c5a78';
    ctx.beginPath();
    ctx.roundRect(-12, -10 + bobOffset, 24, 24, 6);
    ctx.fill();
    ctx.strokeStyle = '#7ea7cf';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Hood / head
    ctx.fillStyle = '#d9e4f0';
    ctx.beginPath();
    ctx.arc(0, -16 + bobOffset, 9, 0, Math.PI * 2);
    ctx.fill();

    // Visor / facing indicator
    ctx.fillStyle = '#182433';
    ctx.fillRect(this.facingX > 0 ? 1 : -7, -18 + bobOffset, 6, 4);

    // Handheld lantern dot
    ctx.fillStyle = '#f6b352';
    ctx.beginPath();
    ctx.arc(this.facingX * 13, 0 + bobOffset, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
