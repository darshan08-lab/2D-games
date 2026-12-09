import { Entity } from './Entity.js';

/**
 * Computes exact world-space rectangle footprint for a snapped shelter piece.
 *
 * @param {string} pieceId
 * @param {number} gridX
 * @param {number} gridY
 * @param {number} gridSize
 * @param {number} [rotationDeg=0]
 * @returns {{ x: number, y: number, width: number, height: number }}
 */
export function computePieceFootprint(pieceId, gridX, gridY, gridSize = 56, rotationDeg = 0) {
  const baseX = gridX * gridSize;
  const baseY = gridY * gridSize;
  const rot = ((rotationDeg % 360) + 360) % 360;
  const wallT = 10;

  if (pieceId === 'wooden_wall' || pieceId === 'wooden_door') {
    if (rot === 90) {
      return { x: baseX + gridSize - wallT, y: baseY, width: wallT, height: gridSize };
    }
    if (rot === 180) {
      return { x: baseX, y: baseY + gridSize - wallT, width: gridSize, height: wallT };
    }
    if (rot === 270) {
      return { x: baseX, y: baseY, width: wallT, height: gridSize };
    }
    return { x: baseX, y: baseY, width: gridSize, height: wallT };
  }

  if (pieceId === 'reinforcement_support') {
    const size = 12;
    if (rot === 90) return { x: baseX + gridSize - size, y: baseY, width: size, height: size };
    if (rot === 180) {
      return {
        x: baseX + gridSize - size,
        y: baseY + gridSize - size,
        width: size,
        height: size,
      };
    }
    if (rot === 270) return { x: baseX, y: baseY + gridSize - size, width: size, height: size };
    return { x: baseX, y: baseY, width: size, height: size };
  }

  return { x: baseX, y: baseY, width: gridSize, height: gridSize };
}

/**
 * Constructed player shelter component with health, storm resistance,
 * structural stability state, damage indicators, and damaged animations.
 */
export class ShelterPiece extends Entity {
  /**
   * @param {object} options
   * @param {string} options.pieceId
   * @param {string} options.layer
   * @param {number} options.gridX
   * @param {number} options.gridY
   * @param {number} [options.gridSize=56]
   * @param {number} [options.rotationDeg=0]
   * @param {boolean} [options.solid=false]
   * @param {boolean} [options.reinforced=false]
   * @param {number} [options.maxHealth=120]
   * @param {number} [options.stormResistance=0.25]
   */
  constructor(options) {
    const gridSize = options.gridSize ?? 56;
    const rot = ((options.rotationDeg ?? 0) % 360 + 360) % 360;
    const rect = computePieceFootprint(
      options.pieceId,
      options.gridX,
      options.gridY,
      gridSize,
      rot
    );

    const zIndex =
      options.pieceId === 'wooden_foundation'
        ? 3
        : options.pieceId === 'roof_panel'
          ? 20
          : options.pieceId === 'reinforcement_support'
            ? 12
            : 8;

    super({
      x: rect.x + rect.width / 2,
      y: rect.y + rect.height / 2,
      width: rect.width,
      height: rect.height,
      zIndex,
      tags: ['shelter-piece', options.pieceId, options.layer],
    });

    this.pieceId = options.pieceId;
    this.layer = options.layer;
    this.gridX = options.gridX;
    this.gridY = options.gridY;
    this.gridSize = gridSize;
    this.rotationDeg = rot;
    this.rect = rect;
    this.reinforced = Boolean(options.reinforced);

    const baseHp = options.maxHealth ?? 120;
    this.maxHealth = baseHp + (this.reinforced ? 35 : 0);
    this.health = this.maxHealth;

    const baseRes = options.stormResistance ?? 0.25;
    this.baseResistance = Math.min(0.75, baseRes + (this.reinforced ? 0.1 : 0));
    this.stormResistance = this.baseResistance;

    this.supportScore = 1;
    this.isUnstable = false;
    this.isLeaking = false;
    this.leakIntensity = 0;

    this.animTime = (this.gridX * 0.7 + this.gridY * 1.1) % (Math.PI * 2);
    this.damageShakeTimer = 0;
    this.damageFlashTimer = 0;
    this.repairGlowTimer = 0;

    this.isOpen = false;
    this.interactRadius = this.pieceId === 'wooden_door' ? 28 : 0;

    this.collider = options.solid
      ? {
          type: 'rect',
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          kind: 'shelter-piece',
          disabled: false,
        }
      : null;
  }

  get healthRatio() {
    return this.maxHealth > 0 ? Math.max(0, this.health / this.maxHealth) : 0;
  }

  get label() {
    if (this.pieceId === 'wooden_door') {
      return this.isOpen ? 'Close Door' : 'Open Door';
    }
    return this.pieceId;
  }

  getRenderBounds() {
    return {
      x: this.rect.x - 10,
      y: this.rect.y - 18,
      width: this.rect.width + 20,
      height: this.rect.height + 28,
    };
  }

  /**
   * Applies damage to this component and triggers hit shake/flash or collapse.
   * @param {number} amount
   * @returns {boolean} True if destroyed by this damage.
   */
  takeDamage(amount) {
    if (this.destroyed || amount <= 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.damageShakeTimer = 0.24;
    this.damageFlashTimer = 0.18;

    if (this.health <= 0) {
      this.destroyed = true;
      this.active = false;
      if (this.collider) {
        this.collider.disabled = true;
      }
      return true;
    }
    return false;
  }

  /**
   * Restores health on this component and triggers repair visual glow.
   * @param {number} [amount=Infinity]
   */
  repair(amount = Infinity) {
    if (this.destroyed) return 0;
    const before = this.health;
    this.health = Math.min(this.maxHealth, this.health + amount);
    const restored = this.health - before;
    if (restored > 0) {
      this.repairGlowTimer = 0.45;
      this.damageShakeTimer = 0;
    }
    return restored;
  }

  update(dt) {
    this.animTime += dt;
    if (this.damageShakeTimer > 0) {
      this.damageShakeTimer = Math.max(0, this.damageShakeTimer - dt);
    }
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
    }
    if (this.repairGlowTimer > 0) {
      this.repairGlowTimer = Math.max(0, this.repairGlowTimer - dt);
    }
  }

  /**
   * Toggles door open/closed state and updates collider disabled flag.
   */
  onInteract(_player, context = {}) {
    if (this.pieceId !== 'wooden_door') return;
    this.isOpen = !this.isOpen;
    if (this.collider) {
      this.collider.disabled = this.isOpen;
    }
    context.showToast?.(this.isOpen ? 'Door Opened' : 'Door Closed');
  }

  render(ctx, context = {}) {
    const ratio = this.healthRatio;
    let offsetX = 0;
    let offsetY = 0;

    // Damaged / unstable building shake & creak animation
    if (this.damageShakeTimer > 0) {
      offsetX += Math.sin(this.damageShakeTimer * 65) * 2.6;
      offsetY += Math.cos(this.damageShakeTimer * 52) * 1.4;
    } else if (this.isUnstable || ratio < 0.4) {
      const amp = this.isUnstable ? 1.5 : 0.9;
      offsetX += Math.sin(this.animTime * 17) * amp;
    }

    const r = {
      x: this.rect.x + offsetX,
      y: this.rect.y + offsetY,
      width: this.rect.width,
      height: this.rect.height,
    };

    ctx.save();

    if (this.pieceId === 'wooden_foundation') {
      this._renderFoundation(ctx, r);
    } else if (this.pieceId === 'wooden_wall') {
      this._renderWall(ctx, r);
    } else if (this.pieceId === 'wooden_door') {
      this._renderDoor(ctx, r);
    } else if (this.pieceId === 'roof_panel') {
      this._renderRoof(ctx, r, context.player);
    } else if (this.pieceId === 'reinforcement_support') {
      this._renderSupport(ctx, r);
    }

    this._renderDamageOverlays(ctx, r, ratio);
    ctx.restore();
  }

  _renderFoundation(ctx, r) {
    ctx.fillStyle = '#4c3826';
    ctx.fillRect(r.x, r.y, r.width, r.height);

    ctx.strokeStyle = 'rgba(20, 14, 8, 0.5)';
    ctx.lineWidth = 1;
    for (let y = r.y + 14; y < r.y + r.height; y += 14) {
      ctx.beginPath();
      ctx.moveTo(r.x, y);
      ctx.lineTo(r.x + r.width, y);
      ctx.stroke();
    }

    ctx.strokeStyle = this.reinforced ? '#7d99b5' : '#6c5137';
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.width - 1, r.height - 1);
  }

  _renderWall(ctx, r) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.fillRect(r.x + 3, r.y + 4, r.width, r.height);

    ctx.fillStyle = '#6c4d32';
    ctx.strokeStyle = this.reinforced ? '#92b0cf' : '#9c734e';
    ctx.lineWidth = 2;
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.strokeRect(r.x, r.y, r.width, r.height);

    ctx.strokeStyle = 'rgba(32, 20, 10, 0.45)';
    ctx.lineWidth = 1;
    if (r.width >= r.height) {
      ctx.beginPath();
      ctx.moveTo(r.x + 4, r.y + r.height / 2);
      ctx.lineTo(r.x + r.width - 4, r.y + r.height / 2);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(r.x + r.width / 2, r.y + 4);
      ctx.lineTo(r.x + r.width / 2, r.y + r.height - 4);
      ctx.stroke();
    }
  }

  _renderDoor(ctx, r) {
    const horizontal = r.width >= r.height;
    ctx.fillStyle = '#4a3522';
    if (horizontal) {
      ctx.fillRect(r.x, r.y, 7, r.height);
      ctx.fillRect(r.x + r.width - 7, r.y, 7, r.height);
    } else {
      ctx.fillRect(r.x, r.y, r.width, 7);
      ctx.fillRect(r.x, r.y + r.height - 7, r.width, 7);
    }

    ctx.fillStyle = '#8b623f';
    ctx.strokeStyle = '#c4966a';
    ctx.lineWidth = 1.5;

    if (!this.isOpen) {
      ctx.fillRect(r.x + 2, r.y + 2, r.width - 4, r.height - 4);
      ctx.strokeRect(r.x + 2, r.y + 2, r.width - 4, r.height - 4);
    } else if (horizontal) {
      ctx.fillRect(r.x + 4, r.y + r.height - 2, 10, 32);
      ctx.strokeRect(r.x + 4, r.y + r.height - 2, 10, 32);
    } else {
      ctx.fillRect(r.x + r.width - 2, r.y + 4, 32, 10);
      ctx.strokeRect(r.x + r.width - 2, r.y + 4, 32, 10);
    }
  }

  _renderRoof(ctx, r, player) {
    const under =
      player &&
      player.x >= r.x - 16 &&
      player.x <= r.x + r.width + 16 &&
      player.y >= r.y - 16 &&
      player.y <= r.y + r.height + 16;

    ctx.globalAlpha = under ? 0.34 : 0.88;
    ctx.fillStyle = '#334657';
    ctx.strokeStyle = this.reinforced ? '#7ab2e6' : '#58728c';
    ctx.lineWidth = 1.5;
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.width - 1, r.height - 1);

    ctx.strokeStyle = 'rgba(20, 30, 42, 0.55)';
    ctx.lineWidth = 1.5;
    const vertical = this.rotationDeg === 90 || this.rotationDeg === 270;
    if (vertical) {
      for (let x = r.x + 14; x < r.x + r.width; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x, r.y + 2);
        ctx.lineTo(x, r.y + r.height - 2);
        ctx.stroke();
      }
    } else {
      for (let y = r.y + 14; y < r.y + r.height; y += 14) {
        ctx.beginPath();
        ctx.moveTo(r.x + 2, y);
        ctx.lineTo(r.x + r.width - 2, y);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  _renderSupport(ctx, r) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.fillRect(r.x + 3, r.y + 4, r.width, r.height);

    ctx.fillStyle = '#536273';
    ctx.strokeStyle = this.reinforced ? '#7cc4ff' : '#8598ad';
    ctx.lineWidth = 1.6;
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.strokeRect(r.x, r.y, r.width, r.height);

    ctx.fillStyle = '#8b623f';
    ctx.fillRect(r.x + 2, r.y + 2, r.width - 4, r.height - 4);
  }

  _renderDamageOverlays(ctx, r, ratio) {
    // Progressive structural crack lines
    if (ratio < 0.75) {
      ctx.strokeStyle = 'rgba(18, 12, 8, 0.78)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(r.x + r.width * 0.25, r.y + r.height * 0.2);
      ctx.lineTo(r.x + r.width * 0.48, r.y + r.height * 0.55);
      ctx.lineTo(r.x + r.width * 0.38, r.y + r.height * 0.82);
      ctx.stroke();
    }
    if (ratio < 0.4) {
      ctx.strokeStyle = 'rgba(229, 107, 111, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(r.x + r.width * 0.72, r.y + r.height * 0.15);
      ctx.lineTo(r.x + r.width * 0.54, r.y + r.height * 0.62);
      ctx.lineTo(r.x + r.width * 0.78, r.y + r.height * 0.86);
      ctx.stroke();
    }

    if (this.damageFlashTimer > 0) {
      ctx.fillStyle = `rgba(229, 107, 111, ${(this.damageFlashTimer * 2.2).toFixed(2)})`;
      ctx.fillRect(r.x, r.y, r.width, r.height);
    }

    if (this.repairGlowTimer > 0) {
      const glowAlpha = Math.min(1, this.repairGlowTimer / 0.45);
      ctx.strokeStyle = `rgba(92, 214, 156, ${glowAlpha.toFixed(2)})`;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(r.x - 1, r.y - 1, r.width + 2, r.height + 2);
    }

    // Health bar & instability indicator
    if (this.health < this.maxHealth - 0.5 || this.isUnstable) {
      const barW = Math.max(28, Math.min(44, r.width));
      const bx = r.x + r.width / 2 - barW / 2;
      const by = r.y - 9;

      ctx.fillStyle = 'rgba(6, 10, 18, 0.85)';
      ctx.fillRect(bx, by, barW, 5);
      ctx.fillStyle =
        ratio < 0.35 ? '#e56b6f' : ratio < 0.7 ? '#f6b352' : '#5cd69c';
      ctx.fillRect(bx + 1, by + 1, Math.max(0, (barW - 2) * ratio), 3);

      if (this.isUnstable) {
        const pulse = 0.65 + Math.sin(this.animTime * 8) * 0.35;
        ctx.fillStyle = `rgba(246, 179, 82, ${pulse.toFixed(2)})`;
        ctx.font = '700 10px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('!', r.x + r.width / 2, by - 3);
        ctx.textAlign = 'left';
      }

      if (this.isLeaking) {
        ctx.fillStyle = '#6ec6ff';
        ctx.beginPath();
        ctx.arc(r.x + r.width - 7, r.y + 7, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
