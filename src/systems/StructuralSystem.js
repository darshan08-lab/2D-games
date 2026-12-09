import { GAME_CONFIG } from '../config/gameConfig.js';

/**
 * Evaluates shelter structural support, computes storm resistance bonuses,
 * applies storm damage (including extra wear on unstable pieces), and manages
 * material-based repairs.
 */
export class StructuralSystem {
  /**
   * @param {import('./InventorySystem.js').InventorySystem} inventory
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   * @param {Array<object>} [pieceSpecs]
   */
  constructor(
    inventory,
    events = null,
    pieceSpecs = GAME_CONFIG.buildingPieces
  ) {
    this.inventory = inventory;
    this.events = events;
    this.pieceSpecs = pieceSpecs;
    this._specMap = new Map(pieceSpecs.map((p) => [p.id, p]));
  }

  /**
   * Recalculates supportScore, isUnstable, and stormResistance for all active pieces.
   * @param {Array<import('../entities/ShelterPiece.js').ShelterPiece>} pieces
   */
  recalculate(pieces = []) {
    const active = pieces.filter((p) => p && !p.destroyed);

    const foundations = active.filter((p) => p.pieceId === 'wooden_foundation');
    const barriers = active.filter(
      (p) => p.pieceId === 'wooden_wall' || p.pieceId === 'wooden_door'
    );
    const supports = active.filter((p) => p.pieceId === 'reinforcement_support');

    const hasFoundationAt = (gx, gy) =>
      foundations.some((f) => f.gridX === gx && f.gridY === gy);

    const countAdjacentFoundations = (gx, gy) =>
      foundations.filter(
        (f) => Math.abs(f.gridX - gx) <= 1 && Math.abs(f.gridY - gy) <= 1
      ).length;

    const countNearbySupports = (piece) => {
      const range = (piece.gridSize ?? 56) * 1.4;
      return supports.filter(
        (s) => s !== piece && Math.hypot(s.x - piece.x, s.y - piece.y) <= range
      ).length;
    };

    const countConnectedBarriers = (piece) =>
      barriers.filter(
        (b) =>
          b !== piece &&
          Math.abs(b.gridX - piece.gridX) <= 1 &&
          Math.abs(b.gridY - piece.gridY) <= 1
      ).length;

    for (const piece of active) {
      const nearbySupportCount = countNearbySupports(piece);
      const supportAura = Math.min(0.28, nearbySupportCount * 0.14);

      if (piece.pieceId === 'wooden_foundation') {
        piece.supportScore = 1.0;
        piece.isUnstable = false;
        const adj = Math.min(0.14, (countAdjacentFoundations(piece.gridX, piece.gridY) - 1) * 0.05);
        piece.stormResistance = Math.min(
          0.85,
          piece.baseResistance + supportAura + Math.max(0, adj)
        );
        continue;
      }

      if (piece.pieceId === 'reinforcement_support') {
        const grounded = hasFoundationAt(piece.gridX, piece.gridY) ? 1.0 : 0.85;
        piece.supportScore = grounded;
        piece.isUnstable = false;
        piece.stormResistance = Math.min(
          0.85,
          piece.baseResistance + (grounded >= 1 ? 0.12 : 0.04)
        );
        continue;
      }

      if (piece.pieceId === 'wooden_wall' || piece.pieceId === 'wooden_door') {
        let score = 0.25;
        const onFoundation = hasFoundationAt(piece.gridX, piece.gridY);
        if (onFoundation) score += 0.5;
        else if (countAdjacentFoundations(piece.gridX, piece.gridY) > 0) score += 0.25;

        const conn = countConnectedBarriers(piece);
        score += Math.min(0.4, conn * 0.2);
        score += Math.min(0.35, nearbySupportCount * 0.3);

        piece.supportScore = Math.min(1, score);
        piece.isUnstable = piece.supportScore < 0.55;

        const enclosureBonus = onFoundation && conn >= 2 ? 0.12 : 0;
        const stabilityMod = piece.isUnstable ? -0.1 : piece.supportScore * 0.22;
        piece.stormResistance = Math.max(
          0.05,
          Math.min(0.85, piece.baseResistance + stabilityMod + supportAura + enclosureBonus)
        );
        continue;
      }

      if (piece.pieceId === 'roof_panel') {
        let score = 0;
        const onFoundation = hasFoundationAt(piece.gridX, piece.gridY);
        if (onFoundation) score += 0.25;

        const sameCellWalls = barriers.filter(
          (b) => b.gridX === piece.gridX && b.gridY === piece.gridY
        ).length;
        const adjWalls = barriers.filter(
          (b) =>
            (b.gridX !== piece.gridX || b.gridY !== piece.gridY) &&
            Math.abs(b.gridX - piece.gridX) <= 1 &&
            Math.abs(b.gridY - piece.gridY) <= 1
        ).length;

        score += Math.min(0.7, sameCellWalls * 0.35);
        score += Math.min(0.36, adjWalls * 0.18);
        score += Math.min(0.5, nearbySupportCount * 0.4);

        piece.supportScore = Math.min(1, score);
        piece.isUnstable = piece.supportScore < 0.5;

        const enclosureBonus = onFoundation && sameCellWalls >= 2 ? 0.14 : 0;
        const stabilityMod = piece.isUnstable ? -0.1 : piece.supportScore * 0.24;
        piece.stormResistance = Math.max(
          0.05,
          Math.min(0.85, piece.baseResistance + stabilityMod + supportAura + enclosureBonus)
        );
      }
    }

    return this.getSummary(active);
  }

  /**
   * Computes aggregate structural health, resistance, and stability counts.
   * @param {Array<import('../entities/ShelterPiece.js').ShelterPiece>} pieces
   */
  getSummary(pieces = []) {
    const active = pieces.filter((p) => p && !p.destroyed);
    if (active.length === 0) {
      return {
        totalPieces: 0,
        averageHealthPct: 100,
        averageResistancePct: 0,
        unstableCount: 0,
        damagedCount: 0,
      };
    }

    let hpSum = 0;
    let resSum = 0;
    let unstableCount = 0;
    let damagedCount = 0;

    for (const p of active) {
      hpSum += p.healthRatio;
      resSum += p.stormResistance;
      if (p.isUnstable) unstableCount += 1;
      if (p.health < p.maxHealth) damagedCount += 1;
    }

    return {
      totalPieces: active.length,
      averageHealthPct: Math.round((hpSum / active.length) * 100),
      averageResistancePct: Math.round((resSum / active.length) * 100),
      unstableCount,
      damagedCount,
    };
  }

  /**
   * Applies storm wear/gust damage scaled by each component's resistance and stability.
   * @param {Array<import('../entities/ShelterPiece.js').ShelterPiece>} pieces
   * @param {number} baseDamage
   * @param {object} [context]
   */
  applyStormDamage(pieces = [], baseDamage = 10, context = {}) {
    if (baseDamage <= 0) return { collapsed: [] };

    const collapsed = [];
    for (const piece of pieces) {
      if (!piece || piece.destroyed) continue;
      if (baseDamage < 2 && piece.repairGlowTimer > 0) continue;
      const instabilityMult = piece.isUnstable ? 2.2 : 1.0;
      const dmg = baseDamage * (1 - piece.stormResistance) * instabilityMult;
      const destroyed = piece.takeDamage(dmg);
      if (destroyed) {
        collapsed.push(piece);
        context.gathering?.spawnBurst(piece.x, piece.y, '#c98b55', 10);
        this.events?.emit('structure:collapsed', { piece });
      }
    }

    if (collapsed.length > 0) {
      this.recalculate(pieces);
    }

    return { collapsed };
  }

  /**
   * Returns material cost required to repair a damaged piece.
   * @param {import('../entities/ShelterPiece.js').ShelterPiece} piece
   * @returns {Record<string, number>}
   */
  getRepairCost(piece) {
    if (!piece || piece.destroyed || piece.health >= piece.maxHealth) {
      return {};
    }
    const spec = this._specMap.get(piece.pieceId);
    if (!spec) return { wood: 1 };
    const heavy = piece.healthRatio < 0.5;
    return { ...(heavy ? spec.repairHeavyCost : spec.repairLightCost) };
  }

  /**
   * Finds the nearest damaged active piece within range of the player.
   * @param {Array<import('../entities/ShelterPiece.js').ShelterPiece>} pieces
   * @param {{ x: number, y: number }} player
   * @param {number} [maxRange=115]
   */
  findNearestDamagedPiece(pieces = [], player, maxRange = 115) {
    if (!player) return null;
    let best = null;
    let bestDist = Infinity;

    for (const piece of pieces) {
      if (!piece || piece.destroyed || piece.health >= piece.maxHealth) continue;
      const dist = Math.hypot(piece.x - player.x, piece.y - player.y);
      if (dist <= maxRange && dist < bestDist) {
        best = piece;
        bestDist = dist;
      }
    }
    return best;
  }

  /**
   * Repairs a damaged piece if the inventory has sufficient repair materials.
   * Deducts materials only on successful repair.
   *
   * @param {import('../entities/ShelterPiece.js').ShelterPiece} piece
   * @param {object} [context]
   */
  repairPiece(piece, context = {}) {
    if (!piece || piece.destroyed) {
      return { ok: false, reason: 'missing', message: 'No damaged structure nearby.' };
    }
    if (piece.health >= piece.maxHealth) {
      return { ok: false, reason: 'full-health', message: 'Structure is already at full health.' };
    }

    const cost = this.getRepairCost(piece);
    if (!this.inventory.hasResources(cost)) {
      const missingStr = Object.entries(cost)
        .filter(([k, v]) => this.inventory.getCount(k) < v)
        .map(([k, v]) => `${v} ${GAME_CONFIG.resourceMeta[k]?.label ?? k}`)
        .join(', ');
      return {
        ok: false,
        reason: 'insufficient-materials',
        cost,
        message: `Need ${missingStr} to repair.`,
      };
    }

    const consumed = this.inventory.consumeBundle(cost);
    if (!consumed) {
      return { ok: false, reason: 'insufficient-materials', cost, message: 'Insufficient materials.' };
    }

    const restored = piece.repair(Infinity);
    const spec = this._specMap.get(piece.pieceId);
    const name = spec?.name ?? piece.pieceId;

    context.gathering?.spawnBurst(piece.x, piece.y, '#5cd69c', 8);
    context.gathering?.spawnPopup(piece.x, piece.y - 24, `Repaired (+${Math.round(restored)} HP)`, '#5cd69c');

    this.events?.emit('structure:repaired', { piece, cost, restored });
    return { ok: true, piece, cost, restored, message: `Repaired ${name}!` };
  }
}
