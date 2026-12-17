/**
 * Tracks level-specific objectives, resource collection milestones, abandoned supply caches,
 * shelter completion requirements, and final completion grading.
 */
export class LevelSystem {
  /**
   * @param {object} levelConfig
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   */
  constructor(levelConfig, events = null) {
    this.levelConfig = levelConfig;
    this.id = levelConfig?.id ?? 'abandoned_campsite';
    this.title = levelConfig?.title ?? 'Level 1: The Abandoned Campsite';
    this.events = events;

    const req = levelConfig?.objectives ?? {};
    this.targets = {
      wood: req.wood ?? 6,
      stone: req.stone ?? 4,
      leaves: req.leaves ?? 6,
      supplies: req.supplies ?? 3,
      totalSupplies: req.totalSupplies ?? 4,
      shelterBarriers: req.shelterBarriers ?? 2,
      shelterRoofs: req.shelterRoofs ?? 1,
    };

    this.collectedTotals = {
      wood: 0,
      stone: 0,
      leaves: 0,
    };
    this.lootedSupplyIds = [];
    this.stormSurvived = false;
    this._completedKeys = new Set();
  }

  /**
   * Records collected resources toward level material objectives
   * (persists progress even after crafting planks or building pieces).
   * @param {string} type
   * @param {number} amount
   */
  recordResource(type, amount) {
    if (!(type in this.collectedTotals)) return;
    const qty = Math.max(0, Math.floor(amount));
    if (qty <= 0) return;
    this.collectedTotals[type] += qty;
  }

  /**
   * Records a found abandoned supply cache ID cleanly without duplicates.
   * @param {string} supplyId
   */
  recordSupply(supplyId) {
    if (!supplyId || this.lootedSupplyIds.includes(supplyId)) return false;
    this.lootedSupplyIds.push(supplyId);
    return true;
  }

  /**
   * Evaluates shelter pieces currently standing (excluding destroyed pieces).
   * @param {Array<object>} placedPieces
   */
  evaluateShelter(placedPieces = []) {
    let barriers = 0;
    let roofs = 0;
    let foundations = 0;

    for (const p of placedPieces) {
      if (!p || p.destroyed) continue;
      if (p.layer === 'barrier') barriers += 1;
      else if (p.layer === 'roof') roofs += 1;
      else if (p.layer === 'floor') foundations += 1;
    }

    return {
      foundations,
      barriers,
      roofs,
      complete:
        barriers >= this.targets.shelterBarriers && roofs >= this.targets.shelterRoofs,
    };
  }

  /**
   * Returns ordered checklist items and overall completion metrics for HUD & completion UI.
   * @param {Array<object>} placedPieces
   * @param {string} stormPhase
   */
  getStatus(placedPieces = [], stormPhase = 'preparation') {
    const gatherDone =
      this.collectedTotals.wood >= this.targets.wood &&
      this.collectedTotals.stone >= this.targets.stone &&
      this.collectedTotals.leaves >= this.targets.leaves;

    const suppliesCount = this.lootedSupplyIds.length;
    const suppliesDone = suppliesCount >= this.targets.supplies;

    const shelter = this.evaluateShelter(placedPieces);
    const stormDone = this.stormSurvived || stormPhase === 'ended';
    if (stormDone) {
      this.stormSurvived = true;
    }

    const objectives = [
      {
        key: 'gather',
        label: 'Gather Wood, Stone & Leaves',
        progress: `W ${Math.min(this.collectedTotals.wood, this.targets.wood)}/${this.targets.wood}  S ${Math.min(this.collectedTotals.stone, this.targets.stone)}/${this.targets.stone}  L ${Math.min(this.collectedTotals.leaves, this.targets.leaves)}/${this.targets.leaves}`,
        done: gatherDone,
      },
      {
        key: 'supplies',
        label: 'Find Abandoned Supplies',
        progress: `${Math.min(suppliesCount, this.targets.supplies)}/${this.targets.supplies} Caches`,
        done: suppliesDone,
      },
      {
        key: 'shelter',
        label: 'Build Basic Shelter',
        progress: `Walls ${Math.min(shelter.barriers, this.targets.shelterBarriers)}/${this.targets.shelterBarriers}  Roof ${Math.min(shelter.roofs, this.targets.shelterRoofs)}/${this.targets.shelterRoofs}`,
        done: shelter.complete,
      },
      {
        key: 'storm',
        label: 'Survive the Storm',
        progress: stormDone ? 'Survived!' : stormPhase === 'active' ? 'In Storm' : 'Prepare',
        done: stormDone,
      },
    ];

    const newlyCompleted = [];
    for (const obj of objectives) {
      if (obj.done && !this._completedKeys.has(obj.key)) {
        this._completedKeys.add(obj.key);
        newlyCompleted.push(obj);
      }
    }

    const completedCount = objectives.filter((o) => o.done).length;
    const allComplete = completedCount === objectives.length;

    return {
      objectives,
      newlyCompleted,
      completedCount,
      totalCount: objectives.length,
      allComplete,
      shelter,
    };
  }

  serialize() {
    return {
      levelId: this.id,
      collectedTotals: { ...this.collectedTotals },
      lootedSupplyIds: [...this.lootedSupplyIds],
      stormSurvived: this.stormSurvived,
    };
  }

  restore(data, supplyCaches = []) {
    if (!data) return;
    if (data.collectedTotals) {
      this.collectedTotals.wood = data.collectedTotals.wood ?? 0;
      this.collectedTotals.stone = data.collectedTotals.stone ?? 0;
      this.collectedTotals.leaves = data.collectedTotals.leaves ?? 0;
    }
    if (Array.isArray(data.lootedSupplyIds)) {
      this.lootedSupplyIds = [...data.lootedSupplyIds];
      const lootedSet = new Set(this.lootedSupplyIds);
      for (const cache of supplyCaches) {
        if (lootedSet.has(cache.supplyId)) {
          cache.looted = true;
        }
      }
    }
    this.stormSurvived = Boolean(data.stormSurvived);
  }
}
