import { GAME_CONFIG } from '../config/gameConfig.js';
import { ShelterPiece, computePieceFootprint } from '../entities/ShelterPiece.js';

function rectsOverlap(a, b) {
  const ox = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return { overlaps: ox > 0.5 && oy > 0.5, ox, oy };
}

function circleIntersectsRect(cx, cy, r, rect) {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.height));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

/**
 * Manages shelter construction: building selection, grid snapping, rotation,
 * overlap & collision validation, placement preview, and material consumption.
 */
export class ConstructionSystem {
  /**
   * @param {import('./InventorySystem.js').InventorySystem} inventory
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   * @param {Array<object>} [pieces]
   * @param {{ gridSize?: number, maxBuildRange?: number }} [options]
   */
  constructor(
    inventory,
    events = null,
    pieces = GAME_CONFIG.buildingPieces,
    options = GAME_CONFIG.construction
  ) {
    this.inventory = inventory;
    this.events = events;
    this.pieces = pieces;
    this.gridSize = options?.gridSize ?? 56;
    this.maxBuildRange = options?.maxBuildRange ?? 250;
    this.structural = options?.structural ?? null;

    this.buildMode = false;
    this.selectedIndex = 0;
    this.rotationDeg = 0;
    this.cursorGrid = { gridX: 0, gridY: 0 };
    this.pointerAimActive = false;

    /** @type {ShelterPiece[]} */
    this.placedPieces = [];
    this.lastStatus = '';
  }

  get selectedPiece() {
    return this.pieces[this.selectedIndex] ?? this.pieces[0];
  }

  toggleBuildMode(force) {
    this.buildMode = force !== undefined ? Boolean(force) : !this.buildMode;
    this.events?.emit('construction:modeChanged', { active: this.buildMode });
    return this.buildMode;
  }

  selectPiece(indexOrId) {
    let idx = -1;
    if (typeof indexOrId === 'number') {
      if (indexOrId >= 0 && indexOrId < this.pieces.length) idx = indexOrId;
    } else {
      idx = this.pieces.findIndex((p) => p.id === indexOrId);
    }
    if (idx !== -1) {
      this.selectedIndex = idx;
    }
    return this.selectedPiece;
  }

  /**
   * Rotates placement orientation by 90 degrees.
   * @param {number} [step=90]
   */
  rotate(step = 90) {
    this.rotationDeg = (this.rotationDeg + step + 360) % 360;
    this.events?.emit('construction:rotated', { rotationDeg: this.rotationDeg });
    return this.rotationDeg;
  }

  /**
   * Snaps world coordinates to integer grid cell indices.
   * @param {number} worldX
   * @param {number} worldY
   */
  snapToGrid(worldX, worldY) {
    return {
      gridX: Math.floor(worldX / this.gridSize),
      gridY: Math.floor(worldY / this.gridSize),
    };
  }

  /**
   * Updates preview grid cursor from pointer world coords or player facing cell.
   * @param {number} worldX
   * @param {number} worldY
   */
  aimAtWorld(worldX, worldY) {
    this.cursorGrid = this.snapToGrid(worldX, worldY);
    this.pointerAimActive = true;
    return this.cursorGrid;
  }

  /**
   * Aims the build cursor one cell ahead of the player (for keyboard / mobile ACT).
   * @param {{ x: number, y: number, facingVector?: { x: number, y: number } }} player
   */
  aimInFrontOfPlayer(player) {
    if (!player) return this.cursorGrid;
    const fx = player.facingVector?.x ?? 0;
    const fy = player.facingVector?.y ?? 1;
    const targetX = player.x + fx * this.gridSize;
    const targetY = player.y + fy * this.gridSize;
    this.cursorGrid = this.snapToGrid(targetX, targetY);
    this.pointerAimActive = false;
    return this.cursorGrid;
  }

  /**
   * Validates placement at (gridX, gridY) with given rotation against bounds, range,
   * materials, overlapping structures, existing obstacles, and player body.
   *
   * @param {string} pieceId
   * @param {number} gridX
   * @param {number} gridY
   * @param {number} rotationDeg
   * @param {object} [context]
   */
  validatePlacement(pieceId, gridX, gridY, rotationDeg = 0, context = {}) {
    const piece = this.pieces.find((p) => p.id === pieceId);
    if (!piece) {
      return { valid: false, reason: 'Unknown Piece', rect: null };
    }

    const rect = computePieceFootprint(pieceId, gridX, gridY, this.gridSize, rotationDeg);
    const bounds = context.worldBounds ?? GAME_CONFIG.worldBounds;

    if (
      rect.x < 8 ||
      rect.y < 8 ||
      rect.x + rect.width > bounds.width - 8 ||
      rect.y + rect.height > bounds.height - 8
    ) {
      return { valid: false, reason: 'Out of Bounds', rect };
    }

    const player = context.player;
    if (player) {
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;
      if (Math.hypot(cx - player.x, cy - player.y) > this.maxBuildRange) {
        return { valid: false, reason: 'Out of Range', rect };
      }
      if (piece.solid && circleIntersectsRect(player.x, player.y, player.radius, rect)) {
        return { valid: false, reason: 'Player Blocking', rect };
      }
    }

    // Check overlapping placed shelter structures on the same layer
    for (const existing of this.placedPieces) {
      if (existing.destroyed) continue;

      if (piece.layer === 'floor' && existing.layer === 'floor') {
        if (existing.gridX === gridX && existing.gridY === gridY) {
          return { valid: false, reason: 'Overlap: Foundation', rect };
        }
      } else if (piece.layer === 'roof' && existing.layer === 'roof') {
        if (existing.gridX === gridX && existing.gridY === gridY) {
          return { valid: false, reason: 'Overlap: Roof', rect };
        }
      } else if (piece.layer === 'support' && existing.layer === 'support') {
        if (rectsOverlap(rect, existing.rect).overlaps) {
          return { valid: false, reason: 'Overlap: Support', rect };
        }
      } else if (piece.layer === 'barrier' && existing.layer === 'barrier') {
        const hit = rectsOverlap(rect, existing.rect);
        if (hit.overlaps) {
          const isPerpendicularCorner =
            hit.ox <= 10.5 &&
            hit.oy <= 10.5 &&
            (existing.rect.width !== rect.width || existing.rect.height !== rect.height);
          if (!isPerpendicularCorner) {
            return { valid: false, reason: 'Overlap: Wall/Door', rect };
          }
        }
      }
    }

    // Check collisions with world obstacles (trees, rocks, ponds, buildings, structures)
    const colliders = context.colliders ?? [];
    for (const col of colliders) {
      if (col.disabled || col.kind === 'shelter-piece') continue;
      if (col.type === 'circle') {
        if (circleIntersectsRect(col.x, col.y, col.radius, rect)) {
          return { valid: false, reason: 'Blocked by Obstacle', rect };
        }
      } else if (rectsOverlap(rect, col).overlaps) {
        return { valid: false, reason: 'Blocked by Structure', rect };
      }
    }

    if (!this.inventory.hasResources(piece.cost)) {
      return { valid: false, reason: 'Need Materials', rect };
    }

    return { valid: true, reason: 'Ready', rect, piece };
  }

  /**
   * Attempts to place a shelter piece at (gridX, gridY), consuming materials only on success.
   */
  placePiece(
    pieceId = this.selectedPiece.id,
    gridX = this.cursorGrid.gridX,
    gridY = this.cursorGrid.gridY,
    rotationDeg = this.rotationDeg,
    context = {}
  ) {
    const check = this.validatePlacement(pieceId, gridX, gridY, rotationDeg, context);
    if (!check.valid) {
      this.lastStatus = check.reason;
      return { ok: false, reason: check.reason };
    }

    const consumed = this.inventory.consumeBundle(check.piece.cost);
    if (!consumed) {
      this.lastStatus = 'Need Materials';
      return { ok: false, reason: 'Need Materials' };
    }

    const hammer = this.inventory.getTool('stone_hammer');
    const reinforced = Boolean(hammer?.unlocked && hammer.durability > 0);

    const created = new ShelterPiece({
      pieceId: check.piece.id,
      layer: check.piece.layer,
      gridX,
      gridY,
      gridSize: this.gridSize,
      rotationDeg,
      solid: check.piece.solid,
      reinforced,
      maxHealth: check.piece.maxHealth,
      stormResistance: check.piece.stormResistance,
    });

    this.placedPieces.push(created);
    context.entities?.add(created);

    if (created.collider && Array.isArray(context.colliders)) {
      context.colliders.push(created.collider);
    }
    if (created.pieceId === 'wooden_door' && Array.isArray(context.interactables)) {
      context.interactables.push(created);
    }

    const structural = context.structural ?? this.structural;
    if (structural) {
      structural.recalculate(this.placedPieces);
    }

    if (reinforced && hammer) {
      hammer.durability = Math.max(1, hammer.durability - 2);
    }

    this.lastStatus = `Built ${check.piece.name}`;
    this.events?.emit('construction:placed', {
      piece: created,
      cost: { ...check.piece.cost },
    });

    return { ok: true, piece: created, message: `Built ${check.piece.name}` };
  }

  /**
   * Renders the snapped grid placement ghost & validity indicator in world space.
   */
  renderPreview(ctx, context = {}) {
    if (!this.buildMode) return;
    const piece = this.selectedPiece;
    if (!piece) return;

    const { gridX, gridY } = this.cursorGrid;
    const check = this.validatePlacement(
      piece.id,
      gridX,
      gridY,
      this.rotationDeg,
      context
    );
    const rect = check.rect ?? computePieceFootprint(
      piece.id,
      gridX,
      gridY,
      this.gridSize,
      this.rotationDeg
    );

    ctx.save();

    // Snapped 48x48 cell subtle outline
    const cellX = gridX * this.gridSize;
    const cellY = gridY * this.gridSize;
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cellX, cellY, this.gridSize, this.gridSize);

    // Ghost footprint
    ctx.fillStyle = check.valid
      ? 'rgba(92, 214, 156, 0.34)'
      : 'rgba(229, 107, 111, 0.34)';
    ctx.strokeStyle = check.valid ? '#5cd69c' : '#e56b6f';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
    ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
    ctx.setLineDash([]);

    // Status label above blueprint
    const label = check.valid
      ? `${piece.name}${piece.rotatable ? ` (${this.rotationDeg}°)` : ''}`
      : check.reason;
    ctx.font = '600 11.5px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    const textW = ctx.measureText(label).width + 16;
    const lx = rect.x + rect.width / 2;
    const ly = rect.y - 12;

    ctx.fillStyle = 'rgba(6, 10, 18, 0.88)';
    ctx.beginPath();
    ctx.roundRect(lx - textW / 2, ly - 15, textW, 20, 4);
    ctx.fill();
    ctx.fillStyle = check.valid ? '#5cd69c' : '#e56b6f';
    ctx.fillText(label, lx, ly - 1);

    ctx.restore();
  }
}
