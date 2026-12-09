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

  // wooden_foundation and roof_panel occupy the full snapped cell
  return { x: baseX, y: baseY, width: gridSize, height: gridSize };
}

/**
 * Constructed player shelter component (foundation, wall, door, roof panel, reinforcement support).
 */
export class ShelterPiece extends Entity {
  /**
   * @param {object} options
   * @param {string} options.pieceId
   * @param {string} options.layer
   * @param {number} options.gridX
   * @param {number} options.gridY
   * @param {number} [options.gridSize=48]
   * @param {number} [options.rotationDeg=0]
   * @param {boolean} [options.solid=false]
   * @param {boolean} [options.reinforced=false]
   */
  constructor(options) {
    const gridSize = options.gridSize ?? 48;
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
    this.maxIntegrity = this.reinforced ? 140 : 100;
    this.integrity = this.maxIntegrity;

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

  get label() {
    if (this.pieceId === 'wooden_door') {
      return this.isOpen ? 'Close Door' : 'Open Door';
    }
    return this.pieceId;
  }

  getRenderBounds() {
    return {
      x: this.rect.x - 8,
      y: this.rect.y - 8,
      width: this.rect.width + 16,
      height: this.rect.height + 16,
    };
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
    const r = this.rect;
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

    ctx.restore();
  }

  _renderFoundation(ctx, r) {
    ctx.fillStyle = '#4c3826';
    ctx.fillRect(r.x, r.y, r.width, r.height);

    ctx.strokeStyle = 'rgba(20, 14, 8, 0.5)';
    ctx.lineWidth = 1;
    for (let y = r.y + 12; y < r.y + r.height; y += 12) {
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

    // Timber beam grain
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
    // Frame posts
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
      // Swung open inward
      ctx.fillRect(r.x + 4, r.y + r.height - 2, 10, 30);
      ctx.strokeRect(r.x + 4, r.y + r.height - 2, 10, 30);
    } else {
      ctx.fillRect(r.x + r.width - 2, r.y + 4, 30, 10);
      ctx.strokeRect(r.x + r.width - 2, r.y + 4, 30, 10);
    }
  }

  _renderRoof(ctx, r, player) {
    // Fade roof transparency when player stands beneath or directly adjacent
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

    // Corrugated / shingle ridge lines following rotation
    ctx.strokeStyle = 'rgba(20, 30, 42, 0.55)';
    ctx.lineWidth = 1.5;
    const vertical = this.rotationDeg === 90 || this.rotationDeg === 270;
    if (vertical) {
      for (let x = r.x + 12; x < r.x + r.width; x += 12) {
        ctx.beginPath();
        ctx.moveTo(x, r.y + 2);
        ctx.lineTo(x, r.y + r.height - 2);
        ctx.stroke();
      }
    } else {
      for (let y = r.y + 12; y < r.y + r.height; y += 12) {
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

    // Stone plinth + timber cross-brace
    ctx.fillStyle = '#536273';
    ctx.strokeStyle = this.reinforced ? '#7cc4ff' : '#8598ad';
    ctx.lineWidth = 1.6;
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.strokeRect(r.x, r.y, r.width, r.height);

    ctx.fillStyle = '#8b623f';
    ctx.fillRect(r.x + 3, r.y + 3, r.width - 6, r.height - 6);
  }
}
