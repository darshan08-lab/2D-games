import { Entity } from './Entity.js';
import { CollisionSystem } from '../systems/CollisionSystem.js';

const DEFAULT_PLAYER_CFG = {
  radius: 15,
  walkSpeed: 215,
  runSpeed: 345,
  acceleration: 1850,
  deceleration: 2100,
  maxStamina: 100,
  staminaDrainPerSec: 28,
  staminaRegenPerSec: 18,
  staminaRegenDelay: 0.65,
  sprintResumeThreshold: 20,
  interactionRange: 76,
};

/**
 * Playable Storm Shelter survivor with smooth 4-direction movement,
 * walking/running procedural animations, stamina, collision resolution, and interaction range.
 */
export class Survivor extends Entity {
  /**
   * @param {number} x
   * @param {number} y
   * @param {object} [boundsOrOptions] Either walkBounds { minX, maxX, minY, maxY } or options object.
   */
  constructor(x, y, boundsOrOptions = {}) {
    super({
      x,
      y,
      width: 30,
      height: 38,
      zIndex: 10,
      tags: ['player', 'survivor'],
    });

    const isPlainBounds =
      boundsOrOptions &&
      ('minX' in boundsOrOptions || 'maxX' in boundsOrOptions);

    const options = isPlainBounds ? { walkBounds: boundsOrOptions } : (boundsOrOptions ?? {});
    const cfg = { ...DEFAULT_PLAYER_CFG, ...(options.playerConfig ?? {}) };

    this.walkBounds = options.walkBounds ?? null;
    this.colliders = options.colliders ?? [];
    this.radius = cfg.radius;

    this.walkSpeed = cfg.walkSpeed;
    this.runSpeed = cfg.runSpeed;
    this.acceleration = cfg.acceleration;
    this.deceleration = cfg.deceleration;

    this.maxStamina = cfg.maxStamina;
    this.stamina = this.maxStamina;
    this.staminaDrainPerSec = cfg.staminaDrainPerSec;
    this.staminaRegenPerSec = cfg.staminaRegenPerSec;
    this.staminaRegenDelay = cfg.staminaRegenDelay;
    this.sprintResumeThreshold = cfg.sprintResumeThreshold;
    this._regenCooldown = 0;
    this.isExhausted = false;
    this.staminaRegenMultiplier = 1;

    this.interactionRange = cfg.interactionRange;
    this.nearestInteractable = null;

    /** @type {'up' | 'down' | 'left' | 'right'} */
    this.facing = 'down';
    this.facingVector = { x: 0, y: 1 };

    /** @type {'idle' | 'walk' | 'run' | 'chop' | 'mine' | 'forage' | 'water'} */
    this.animState = 'idle';
    this.animPhase = 0;
    this.idlePhase = 0;
    this.isMoving = false;
    this.isSprinting = false;
    this.isWading = false;
    this.equippedToolId = 'hands';

    this.gatherState = {
      active: false,
      actionType: 'forage',
      timer: 0,
      duration: 0.55,
    };

    this._footstepTimer = 0;
    this._dustPuffs = [];
  }

  /**
   * Begins a directional gathering/chopping/mining animation toward a target node.
   * @param {{ x: number, y: number }} target
   * @param {'chop' | 'mine' | 'forage' | 'water'} [actionType='forage']
   * @param {number} [duration=0.55]
   */
  startGatherAnimation(target, actionType = 'forage', duration = 0.55) {
    if (target) {
      const dx = target.x - this.x;
      const dy = target.y - this.y;
      if (Math.abs(dx) >= Math.abs(dy)) {
        this.facing = dx >= 0 ? 'right' : 'left';
        this.facingVector = { x: Math.sign(dx) || 1, y: 0 };
      } else {
        this.facing = dy >= 0 ? 'down' : 'up';
        this.facingVector = { x: 0, y: Math.sign(dy) || 1 };
      }
    }

    this.gatherState.active = true;
    this.gatherState.actionType = actionType;
    this.gatherState.timer = 0;
    this.gatherState.duration = duration;
  }

  /**
   * Stops any active gathering animation cleanly.
   */
  stopGatherAnimation() {
    this.gatherState.active = false;
    this.gatherState.timer = 0;
  }

  /**
   * Updates colliders list dynamically (e.g. if doors/obstacles change).
   * @param {Array<object>} colliders
   */
  setColliders(colliders) {
    this.colliders = colliders ?? [];
  }

  /**
   * Finds the closest interactable within this.interactionRange, prioritizing non-depleted nodes.
   * @param {Array<{ x: number, y: number, interactRadius?: number, depleted?: boolean }>} interactables
   */
  findNearestInteractable(interactables = []) {
    let best = null;
    let bestScore = Infinity;
    let bestDist = Infinity;

    for (const item of interactables) {
      const dist = Math.hypot(item.x - this.x, item.y - this.y);
      const effectiveRange = this.interactionRange + (item.interactRadius ?? 0);
      if (dist <= effectiveRange) {
        const score = dist + (item.depleted ? 45 : 0);
        if (score < bestScore) {
          best = item;
          bestScore = score;
          bestDist = dist;
        }
      }
    }

    return best ? { target: best, distance: bestDist } : null;
  }

  update(dt, context = {}) {
    const input = context.input;
    if (!input) return;

    if (context.inventory?.equippedTool?.id) {
      this.equippedToolId = context.inventory.equippedTool.id;
    }

    if (this.gatherState.active) {
      this.gatherState.timer += dt;
    }

    const move = input.getMovementVector();
    const inputMag = Math.min(1, Math.hypot(move.x, move.y));
    const hasMoveInput = inputMag > 0.01;

    // Stamina management
    const wantsSprint =
      typeof input.isSprintDown === 'function'
        ? input.isSprintDown()
        : (input.isKeyDown('ShiftLeft') || input.isKeyDown('ShiftRight'));

    if (wantsSprint && hasMoveInput && !this.isExhausted && this.stamina > 0) {
      this.isSprinting = true;
      this.stamina = Math.max(0, this.stamina - this.staminaDrainPerSec * dt);
      this._regenCooldown = this.staminaRegenDelay;
      if (this.stamina === 0) {
        this.isExhausted = true;
        this.isSprinting = false;
      }
    } else {
      this.isSprinting = false;
      if (this._regenCooldown > 0) {
        this._regenCooldown = Math.max(0, this._regenCooldown - dt);
      } else {
        const regenMultiplier = (hasMoveInput ? 1 : 1.25) * (this.staminaRegenMultiplier ?? 1);
        this.stamina = Math.min(
          this.maxStamina,
          this.stamina + this.staminaRegenPerSec * regenMultiplier * dt
        );
        if (this.isExhausted && this.stamina >= this.sprintResumeThreshold) {
          this.isExhausted = false;
        }
      }
    }

    // Check floodwater wading drag
    const floodDepth = context.stormPhysics
      ? context.stormPhysics.getFloodDepthAt(this.x, this.y, context.placedPieces ?? [])
      : 0;
    this.isWading = floodDepth > 0.22;
    const wadeMult = this.isWading ? 1 - floodDepth * 0.28 : 1;

    // Smooth acceleration & deceleration
    const maxSpeed = (this.isSprinting ? this.runSpeed : this.walkSpeed) * wadeMult;
    const targetVx = move.x * maxSpeed;
    const targetVy = move.y * maxSpeed;

    const rate = hasMoveInput ? this.acceleration : this.deceleration;
    const deltaVx = targetVx - this.vx;
    const deltaVy = targetVy - this.vy;
    const deltaLen = Math.hypot(deltaVx, deltaVy);
    const maxStep = rate * dt;

    if (deltaLen <= maxStep) {
      this.vx = targetVx;
      this.vy = targetVy;
    } else if (deltaLen > 0) {
      this.vx += (deltaVx / deltaLen) * maxStep;
      this.vy += (deltaVy / deltaLen) * maxStep;
    }

    // Update 4-direction facing from input vector
    if (hasMoveInput) {
      if (Math.abs(move.x) >= Math.abs(move.y)) {
        this.facing = move.x >= 0 ? 'right' : 'left';
        this.facingVector = { x: Math.sign(move.x), y: 0 };
      } else {
        this.facing = move.y >= 0 ? 'down' : 'up';
        this.facingVector = { x: 0, y: Math.sign(move.y) };
      }
    }

    // Integrate & resolve collisions against trees, rocks, buildings, and bounds
    const proposedX = this.x + this.vx * dt;
    const proposedY = this.y + this.vy * dt;
    const resolved = CollisionSystem.resolveMovement(
      proposedX,
      proposedY,
      this.radius,
      this.colliders,
      this.walkBounds
    );

    if (dt > 0) {
      if (Math.abs(resolved.x - proposedX) > 0.01) {
        this.vx = (resolved.x - this.x) / dt;
      }
      if (Math.abs(resolved.y - proposedY) > 0.01) {
        this.vy = (resolved.y - this.y) / dt;
      }
    }

    this.x = resolved.x;
    this.y = resolved.y;

    // Animation state machine
    const speed = Math.hypot(this.vx, this.vy);
    this.isMoving = speed > 14;

    if (this.gatherState.active && !this.isMoving) {
      this.animState = this.gatherState.actionType;
    } else if (!this.isMoving) {
      this.animState = 'idle';
      this.idlePhase += dt * 2.6;
      this.animPhase = 0;
      this._footstepTimer = 0;
    } else if (this.isSprinting || speed > this.walkSpeed * 1.15) {
      this.animState = 'run';
      this.animPhase += dt * 15.5;
      this._footstepTimer += dt;
      if (this._footstepTimer >= 0.16) {
        this._footstepTimer = 0;
        this._spawnDustPuff(1.1);
      }
    } else {
      this.animState = 'walk';
      this.animPhase += dt * (6 + (speed / this.walkSpeed) * 4.5);
      this._footstepTimer += dt;
      if (this._footstepTimer >= 0.3) {
        this._footstepTimer = 0;
        this._spawnDustPuff(0.65);
      }
    }

    this._updateDustPuffs(dt);

    // Interaction range probe
    if (Array.isArray(context.interactables)) {
      const hit = this.findNearestInteractable(context.interactables);
      this.nearestInteractable = hit ? hit.target : null;

      const interactTriggered =
        typeof input.wasInteractPressed === 'function'
          ? input.wasInteractPressed()
          : input.wasKeyPressed('KeyE');

      if (interactTriggered && this.nearestInteractable) {
        if (this.nearestInteractable.isResourceNode && context.gathering) {
          context.gathering.tryStartGather(this, this.nearestInteractable);
        } else {
          this.nearestInteractable.onInteract?.(this, context);
          context.events?.emit('player:interact', {
            player: this,
            target: this.nearestInteractable,
          });
        }
      }
    }
  }

  render(ctx) {
    this._renderDustPuffs(ctx);

    const stride = this.isMoving ? Math.sin(this.animPhase) : 0;
    const bounce = this.isMoving
      ? Math.abs(Math.cos(this.animPhase)) * (this.animState === 'run' ? -3.4 : -1.8)
      : Math.sin(this.idlePhase) * 0.8;
    const leanX =
      this.animState === 'run'
        ? (this.facing === 'right' ? 2.5 : this.facing === 'left' ? -2.5 : 0)
        : 0;

    ctx.save();
    ctx.translate(this.x, this.y);

    // Warm personal lantern glow
    const glow = ctx.createRadialGradient(0, -6, 4, 0, -6, 86);
    glow.addColorStop(0, 'rgba(246, 179, 82, 0.24)');
    glow.addColorStop(1, 'rgba(246, 179, 82, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, -6, 86, 0, Math.PI * 2);
    ctx.fill();

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 15, 14, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Animated legs/boots
    this._renderLegs(ctx, stride);

    // Backpack (behind torso when facing down/side, front-layer when facing up)
    if (this.facing !== 'up') {
      this._renderBackpack(ctx, bounce, leanX);
    }

    // Coat / torso
    ctx.fillStyle = this.animState === 'run' ? '#466c90' : '#3c5a78';
    ctx.strokeStyle = '#87b2dc';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-11 + leanX, -11 + bounce, 22, 21, 6);
    ctx.fill();
    ctx.stroke();

    // Arms & handheld lantern
    this._renderArmsAndLantern(ctx, stride, bounce, leanX);

    // Hood / head
    ctx.fillStyle = '#dce7f3';
    ctx.beginPath();
    ctx.arc(leanX, -17 + bounce, 8.8, 0, Math.PI * 2);
    ctx.fill();

    // Directional face / visor / hood detail
    this._renderHeadDetail(ctx, bounce, leanX);

    // Backpack rendered over shoulders when facing up
    if (this.facing === 'up') {
      this._renderBackpack(ctx, bounce, leanX);
    }

    ctx.restore();
  }

  _renderLegs(ctx, stride) {
    const legAmp = this.animState === 'run' ? 6.5 : 4.2;
    ctx.fillStyle = '#1b2634';

    if (this.facing === 'left' || this.facing === 'right') {
      const leftFootX = stride * legAmp;
      const rightFootX = -stride * legAmp;
      ctx.beginPath();
      ctx.roundRect(leftFootX - 4, 8, 8, 8, 2.5);
      ctx.roundRect(rightFootX - 4, 8, 8, 8, 2.5);
      ctx.fill();
    } else {
      const leftFootY = 8 + stride * (legAmp * 0.6);
      const rightFootY = 8 - stride * (legAmp * 0.6);
      ctx.beginPath();
      ctx.roundRect(-8, leftFootY, 6.5, 8, 2.5);
      ctx.roundRect(1.5, rightFootY, 6.5, 8, 2.5);
      ctx.fill();
    }
  }

  _renderBackpack(ctx, bounce, leanX) {
    ctx.fillStyle = '#26374a';
    ctx.strokeStyle = '#536f8f';
    ctx.lineWidth = 1.2;

    if (this.facing === 'up') {
      ctx.beginPath();
      ctx.roundRect(-8 + leanX, -9 + bounce, 16, 15, 4);
      ctx.fill();
      ctx.stroke();
    } else if (this.facing === 'left') {
      ctx.beginPath();
      ctx.roundRect(6 + leanX, -9 + bounce, 7, 14, 3);
      ctx.fill();
    } else if (this.facing === 'right') {
      ctx.beginPath();
      ctx.roundRect(-13 + leanX, -9 + bounce, 7, 14, 3);
      ctx.fill();
    }
  }

  _renderArmsAndLantern(ctx, stride, bounce, leanX) {
    const swing = stride * (this.animState === 'run' ? 5.5 : 3);
    let lanternX = 12;
    let lanternY = 1 + bounce + swing * 0.35;

    if (this.facing === 'left') {
      lanternX = -14 + leanX + swing * 0.5;
    } else if (this.facing === 'right') {
      lanternX = 14 + leanX - swing * 0.5;
    } else if (this.facing === 'up') {
      lanternX = 12;
      lanternY = -2 + bounce - swing * 0.4;
    } else {
      lanternX = 12;
      lanternY = 2 + bounce + swing * 0.4;
    }

    ctx.fillStyle = '#f6b352';
    ctx.beginPath();
    ctx.arc(lanternX, lanternY, 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Render equipped tool / active gathering swing
    this._renderEquippedTool(ctx, bounce, leanX);
  }

  _renderEquippedTool(ctx, bounce, leanX) {
    const toolId = this.equippedToolId;
    const isGathering = this.gatherState.active;
    const swing = isGathering
      ? Math.sin(this.gatherState.timer * 18) * 0.95
      : 0;

    const dirAngle =
      this.facing === 'right'
        ? 0
        : this.facing === 'down'
          ? Math.PI / 2
          : this.facing === 'left'
            ? Math.PI
            : -Math.PI / 2;

    if (toolId === 'hands' && !isGathering) return;

    ctx.save();
    ctx.translate(leanX, bounce);
    ctx.rotate(dirAngle + swing);

    if (toolId === 'axe' || this.gatherState.actionType === 'chop') {
      // Hatchet / Wooden Axe handle & steel head
      ctx.strokeStyle = '#9c6e44';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(8, 6);
      ctx.lineTo(24, -2);
      ctx.stroke();

      ctx.fillStyle = '#b9c8d8';
      ctx.fillRect(20, -7, 6, 9);
    } else if (toolId === 'stone_hammer') {
      // Stone Hammer shaft & heavy stone mallet head
      ctx.strokeStyle = '#8b623d';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(8, 6);
      ctx.lineTo(24, -2);
      ctx.stroke();

      ctx.fillStyle = '#7f90a2';
      ctx.strokeStyle = '#b8c8d8';
      ctx.lineWidth = 1.2;
      ctx.fillRect(19, -9, 9, 13);
      ctx.strokeRect(19, -9, 9, 13);
    } else if (toolId === 'pickaxe' || this.gatherState.actionType === 'mine') {
      // Pickaxe shaft & curved head
      ctx.strokeStyle = '#8b623d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(8, 6);
      ctx.lineTo(25, -2);
      ctx.stroke();

      ctx.strokeStyle = '#a8bacd';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(21, -10);
      ctx.quadraticCurveTo(28, -2, 22, 6);
      ctx.stroke();
    } else if (isGathering) {
      // Hand foraging / scooping reach
      const reach = 14 + Math.abs(Math.sin(this.gatherState.timer * 12)) * 6;
      ctx.fillStyle =
        this.gatherState.actionType === 'water' ? '#6ec6ff' : '#dce7f3';
      ctx.beginPath();
      ctx.arc(reach, -4, 3, 0, Math.PI * 2);
      ctx.arc(reach, 4, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _renderHeadDetail(ctx, bounce, leanX) {
    ctx.fillStyle = '#182433';
    if (this.facing === 'down') {
      ctx.fillRect(-5 + leanX, -18.5 + bounce, 10, 4);
    } else if (this.facing === 'right') {
      ctx.fillRect(1 + leanX, -18.5 + bounce, 6.5, 4);
    } else if (this.facing === 'left') {
      ctx.fillRect(-7.5 + leanX, -18.5 + bounce, 6.5, 4);
    } else {
      // Facing up: darker hood seam on back of head
      ctx.fillStyle = '#9bb1c9';
      ctx.beginPath();
      ctx.arc(leanX, -17 + bounce, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _spawnDustPuff(scale) {
    this._dustPuffs.push({
      x: this.x + (Math.random() * 8 - 4),
      y: this.y + 14,
      radius: (2.5 + Math.random() * 2) * scale,
      life: 0.28,
      maxLife: 0.28,
      isSplash: this.isWading,
    });
  }

  _updateDustPuffs(dt) {
    for (let i = this._dustPuffs.length - 1; i >= 0; i -= 1) {
      const p = this._dustPuffs[i];
      p.life -= dt;
      p.radius += dt * (p.isSplash ? 16 : 10);
      if (p.life <= 0) {
        this._dustPuffs.splice(i, 1);
      }
    }
  }

  _renderDustPuffs(ctx) {
    if (this._dustPuffs.length === 0) return;
    ctx.save();
    for (const p of this._dustPuffs) {
      const alpha = Math.max(0, (p.life / p.maxLife) * (p.isSplash ? 0.48 : 0.32));
      if (p.isSplash) {
        ctx.strokeStyle = `rgba(110, 198, 255, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(176, 198, 222, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
