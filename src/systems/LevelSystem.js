/**
 * Tracks level-specific objectives, resource collection milestones, abandoned supply caches,
 * floating wood, flood-sealing status, and final completion grading.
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
      floatingWood: req.floatingWood ?? 4,
      wood: req.wood ?? 6,
      stone: req.stone ?? 4,
      leaves: req.leaves ?? 6,
      supplies: req.supplies ?? 3,
      totalSupplies: req.totalSupplies ?? 4,
      ruinCaches: req.ruinCaches ?? 3,
      houseSalvage: req.houseSalvage ?? 3,
      cabinsSearched: req.cabinsSearched ?? 3,
      warmGear: req.warmGear ?? 2,
      waterProtectedMin: req.waterProtectedMin ?? 2,
      foundations: req.foundations ?? 2,
      shelterBarriers: req.shelterBarriers ?? 2,
      shelterRoofs: req.shelterRoofs ?? 1,
      shelterSupports: req.shelterSupports ?? 1,
      repairsNeeded: req.repairsNeeded ?? 2,
    };

    this.collectedTotals = {
      floatingWood: 0,
      wood: 0,
      stone: 0,
      leaves: 0,
      warmGear: 0,
    };
    this.lootedSupplyIds = [];
    this.repairsCount = 0;
    this.waterIntrusionEvents = 0;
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
   * Increments floating driftwood pile counter when harvested in flooded levels.
   * @param {number} [count=1]
   */
  recordFloatingWood(count = 1) {
    const qty = Math.max(0, Math.floor(count));
    if (qty <= 0) return;
    this.collectedTotals.floatingWood += qty;
  }

  /**
   * Records a found abandoned supply cache ID cleanly without duplicates.
   * @param {string} supplyId
   */
  recordSupply(supplyId, warmGear = 0) {
    if (!supplyId || this.lootedSupplyIds.includes(supplyId)) return false;
    this.lootedSupplyIds.push(supplyId);
    if (warmGear > 0) {
      this.collectedTotals.warmGear += warmGear;
    }
    return true;
  }

  /**
   * Tracks whether floodwaters entered an unsealed shelter during heavy surge.
   */
  recordWaterIntrusion(isIntruding) {
    if (isIntruding) {
      this.waterIntrusionEvents += 1;
    }
  }

  /**
   * Records successful shelter repairs during storm waves.
   * @param {number} [count=1]
   */
  recordRepair(count = 1) {
    const qty = Math.max(0, Math.floor(count));
    if (qty > 0) {
      this.repairsCount += qty;
    }
  }

  /**
   * Evaluates shelter pieces currently standing (excluding destroyed pieces).
   * @param {Array<object>} placedPieces
   */
  evaluateShelter(placedPieces = []) {
    let barriers = 0;
    let roofs = 0;
    let foundations = 0;
    let supports = 0;

    for (const p of placedPieces) {
      if (!p || p.destroyed) continue;
      if (p.layer === 'barrier') barriers += 1;
      else if (p.layer === 'roof') roofs += 1;
      else if (p.layer === 'floor') foundations += 1;
      else if (p.layer === 'support') supports += 1;
    }

    const complete =
      this.id === 'flooded_forest'
        ? foundations >= this.targets.foundations &&
          barriers >= this.targets.shelterBarriers &&
          roofs >= this.targets.shelterRoofs
        : this.id === 'mountain_blizzard' ||
            this.id === 'desert_sandstorm' ||
            this.id === 'coastal_hurricane' ||
            this.id === 'lightning_valley' ||
            this.id === 'frozen_wilderness' ||
            this.id === 'supercell_vortex'
          ? foundations >= this.targets.foundations &&
            barriers >= this.targets.shelterBarriers &&
            roofs >= this.targets.shelterRoofs &&
            supports >= this.targets.shelterSupports
          : barriers >= this.targets.shelterBarriers && roofs >= this.targets.shelterRoofs;

    return {
      foundations,
      barriers,
      roofs,
      supports,
      complete,
    };
  }

  /**
   * Returns ordered checklist items and overall completion metrics for HUD & completion UI.
   * @param {Array<object>} placedPieces
   * @param {string} stormPhase
   * @param {import('./StormPhysicsSystem.js').StormPhysicsSystem | null} [stormPhysics]
   * @param {import('./SurvivalSystem.js').SurvivalSystem | null} [survival]
   */
  getStatus(placedPieces = [], stormPhase = 'preparation', stormPhysics = null, survival = null, inventory = null) {
    const shelter = this.evaluateShelter(placedPieces);
    const stormDone = this.stormSurvived || stormPhase === 'ended';
    if (stormDone) {
      this.stormSurvived = true;
    }

    let objectives;

    if (this.id === 'supercell_vortex') {
      const salvageCount = this.lootedSupplyIds.length;
      const salvageDone = salvageCount >= this.targets.ruinCaches;
      const matDone =
        this.collectedTotals.wood >= this.targets.wood &&
        this.collectedTotals.stone >= this.targets.stone &&
        this.collectedTotals.leaves >= this.targets.leaves;
      const repairsDone = this.repairsCount >= this.targets.repairsNeeded;
      const superDone =
        stormDone &&
        shelter.complete &&
        repairsDone &&
        (survival?.isAlive ?? true);

      objectives = [
        {
          key: 'supercell_salvage',
          label: 'Salvage Outpost Relays',
          progress: `${Math.min(salvageCount, this.targets.ruinCaches)}/${this.targets.ruinCaches} Outposts`,
          done: salvageDone,
        },
        {
          key: 'supercell_gather',
          label: 'Gather Timber, Slate & Leaves',
          progress: `W ${Math.min(this.collectedTotals.wood, this.targets.wood)}/${this.targets.wood}  S ${Math.min(this.collectedTotals.stone, this.targets.stone)}/${this.targets.stone}  L ${Math.min(this.collectedTotals.leaves, this.targets.leaves)}/${this.targets.leaves}`,
          done: matDone,
        },
        {
          key: 'supercell_bunker',
          label: 'Build Dual-Roof Storm Bunker',
          progress: `Fnd ${Math.min(shelter.foundations, this.targets.foundations)}/${this.targets.foundations}  W ${Math.min(shelter.barriers, this.targets.shelterBarriers)}/${this.targets.shelterBarriers}  R ${Math.min(shelter.roofs, this.targets.shelterRoofs)}/${this.targets.shelterRoofs}  Sup ${Math.min(shelter.supports, this.targets.shelterSupports)}/${this.targets.shelterSupports}`,
          done: shelter.complete,
        },
        {
          key: 'supercell_survive',
          label: 'Repair & Survive Supercell',
          progress: `Repairs ${Math.min(this.repairsCount, this.targets.repairsNeeded)}/${this.targets.repairsNeeded} • ${superDone ? 'CLEARED!' : stormPhase === 'active' ? 'Vortex Peak' : 'Prepare'}`,
          done: superDone,
        },
      ];
    } else if (this.id === 'frozen_wilderness') {
      const cabinsCount = this.lootedSupplyIds.length;
      const cabinsDone = cabinsCount >= this.targets.cabinsSearched;
      const matDone =
        this.collectedTotals.wood >= this.targets.wood &&
        this.collectedTotals.stone >= this.targets.stone;
      const warmPct = Math.round(survival?.warmth ?? 100);
      const repairsDone = this.repairsCount >= this.targets.repairsNeeded;
      const frozenDone =
        stormDone &&
        shelter.complete &&
        repairsDone &&
        warmPct > 0 &&
        (survival?.isAlive ?? true);

      objectives = [
        {
          key: 'search_cabins',
          label: 'Search Abandoned Cabins',
          progress: `${Math.min(cabinsCount, this.targets.cabinsSearched)}/${this.targets.cabinsSearched} Cabins`,
          done: cabinsDone,
        },
        {
          key: 'frozen_gather',
          label: 'Collect Firewood & Stone',
          progress: `Wood ${Math.min(this.collectedTotals.wood, this.targets.wood)}/${this.targets.wood}  Stone ${Math.min(this.collectedTotals.stone, this.targets.stone)}/${this.targets.stone}`,
          done: matDone,
        },
        {
          key: 'frozen_shelter',
          label: 'Build Durable Insulated Shelter',
          progress: `Fnd ${Math.min(shelter.foundations, this.targets.foundations)}/${this.targets.foundations}  W ${Math.min(shelter.barriers, this.targets.shelterBarriers)}/${this.targets.shelterBarriers}  R ${Math.min(shelter.roofs, this.targets.shelterRoofs)}/${this.targets.shelterRoofs}  Sup ${Math.min(shelter.supports, this.targets.shelterSupports)}/${this.targets.shelterSupports}`,
          done: shelter.complete,
        },
        {
          key: 'frozen_repair_survive',
          label: 'Repair Shelter & Endure Freeze',
          progress: `Repairs ${Math.min(this.repairsCount, this.targets.repairsNeeded)}/${this.targets.repairsNeeded} • Warmth ${warmPct}%`,
          done: frozenDone,
        },
      ];
    } else if (this.id === 'lightning_valley') {
      const matDone =
        this.collectedTotals.wood >= this.targets.wood &&
        this.collectedTotals.stone >= this.targets.stone &&
        this.collectedTotals.leaves >= this.targets.leaves;
      const anchorDone =
        shelter.foundations >= this.targets.foundations &&
        shelter.supports >= this.targets.shelterSupports;
      const enclosureDone =
        shelter.barriers >= this.targets.shelterBarriers &&
        shelter.roofs >= this.targets.shelterRoofs;
      const valleyDone = stormDone && shelter.complete && (survival?.isAlive ?? true);

      objectives = [
        {
          key: 'valley_gather',
          label: 'Gather Wood, Stone & Leaves',
          progress: `W ${Math.min(this.collectedTotals.wood, this.targets.wood)}/${this.targets.wood}  S ${Math.min(this.collectedTotals.stone, this.targets.stone)}/${this.targets.stone}  L ${Math.min(this.collectedTotals.leaves, this.targets.leaves)}/${this.targets.leaves}`,
          done: matDone,
        },
        {
          key: 'grounded_anchor',
          label: 'Build Grounded Foundation',
          progress: `Fnd ${Math.min(shelter.foundations, this.targets.foundations)}/${this.targets.foundations}  Supports ${Math.min(shelter.supports, this.targets.shelterSupports)}/${this.targets.shelterSupports}`,
          done: anchorDone,
        },
        {
          key: 'valley_enclose',
          label: 'Enclose & Roof Shelter',
          progress: `Walls ${Math.min(shelter.barriers, this.targets.shelterBarriers)}/${this.targets.shelterBarriers}  Roof ${Math.min(shelter.roofs, this.targets.shelterRoofs)}/${this.targets.shelterRoofs}`,
          done: enclosureDone,
        },
        {
          key: 'lightning_survive',
          label: 'Survive Lightning Storm',
          progress: valleyDone
            ? 'Survived!'
            : stormPhase === 'active'
              ? 'Strikes Active'
              : 'Prepare',
          done: valleyDone,
        },
      ];
    } else if (this.id === 'coastal_hurricane') {
      const salvageCount = this.lootedSupplyIds.length;
      const salvageDone = salvageCount >= this.targets.houseSalvage;
      const matDone =
        this.collectedTotals.wood >= this.targets.wood &&
        this.collectedTotals.stone >= this.targets.stone;
      const hurricaneDone = stormDone && shelter.complete && (survival?.isAlive ?? true);

      objectives = [
        {
          key: 'house_salvage',
          label: 'Salvage Damaged Houses',
          progress: `${Math.min(salvageCount, this.targets.houseSalvage)}/${this.targets.houseSalvage} Houses`,
          done: salvageDone,
        },
        {
          key: 'hurricane_gather',
          label: 'Gather Timber & Stone',
          progress: `Wood ${Math.min(this.collectedTotals.wood, this.targets.wood)}/${this.targets.wood}  Stone ${Math.min(this.collectedTotals.stone, this.targets.stone)}/${this.targets.stone}`,
          done: matDone,
        },
        {
          key: 'reinforced_shelter',
          label: 'Build Reinforced Shelter',
          progress: `Fnd ${Math.min(shelter.foundations, this.targets.foundations)}/${this.targets.foundations}  W ${Math.min(shelter.barriers, this.targets.shelterBarriers)}/${this.targets.shelterBarriers}  R ${Math.min(shelter.roofs, this.targets.shelterRoofs)}/${this.targets.shelterRoofs}  Sup ${Math.min(shelter.supports, this.targets.shelterSupports)}/${this.targets.shelterSupports}`,
          done: shelter.complete,
        },
        {
          key: 'hurricane_survive',
          label: 'Survive Sea Surge & Winds',
          progress: hurricaneDone
            ? 'Survived!'
            : stormPhase === 'active'
              ? 'Hurricane Peak'
              : 'Surge Rising',
          done: hurricaneDone,
        },
      ];
    } else if (this.id === 'desert_sandstorm') {
      const matDone =
        this.collectedTotals.wood >= this.targets.wood &&
        this.collectedTotals.stone >= this.targets.stone;
      const ruinsCount = this.lootedSupplyIds.length;
      const ruinsDone = ruinsCount >= this.targets.ruinCaches;
      const waterCount = inventory?.getCount('water') ?? 0;
      const waterSafe = shelter.complete && waterCount >= this.targets.waterProtectedMin;
      const sandSurvDone = stormDone && waterSafe && (survival?.isAlive ?? true);

      objectives = [
        {
          key: 'desert_gather',
          label: 'Collect Limited Wood & Stone',
          progress: `Wood ${Math.min(this.collectedTotals.wood, this.targets.wood)}/${this.targets.wood}  Stone ${Math.min(this.collectedTotals.stone, this.targets.stone)}/${this.targets.stone}`,
          done: matDone,
        },
        {
          key: 'desert_ruins',
          label: 'Search Abandoned Ruins',
          progress: `${Math.min(ruinsCount, this.targets.ruinCaches)}/${this.targets.ruinCaches} Ruin Caches`,
          done: ruinsDone,
        },
        {
          key: 'sand_shelter',
          label: 'Build Sand-Resistant Shelter',
          progress: `Fnd ${Math.min(shelter.foundations, this.targets.foundations)}/${this.targets.foundations}  W ${Math.min(shelter.barriers, this.targets.shelterBarriers)}/${this.targets.shelterBarriers}  R ${Math.min(shelter.roofs, this.targets.shelterRoofs)}/${this.targets.shelterRoofs}  Sup ${Math.min(shelter.supports, this.targets.shelterSupports)}/${this.targets.shelterSupports}`,
          done: shelter.complete,
        },
        {
          key: 'water_survive',
          label: 'Protect Water & Survive',
          progress: sandSurvDone
            ? `Survived (${waterCount} Water Safe)`
            : `Water ${waterCount}/${this.targets.waterProtectedMin} • ${shelter.complete ? 'Protected' : 'Exposed'}`,
          done: sandSurvDone,
        },
      ];
    } else if (this.id === 'mountain_blizzard') {
      const matDone =
        this.collectedTotals.wood >= this.targets.wood &&
        this.collectedTotals.stone >= this.targets.stone;
      const gearDone = this.collectedTotals.warmGear >= this.targets.warmGear;
      const warmPct = Math.round(survival?.warmth ?? 100);
      const blizzardDone = stormDone && warmPct > 0 && (survival?.isAlive ?? true);

      objectives = [
        {
          key: 'blizz_gather',
          label: 'Collect Dry Wood & Rocks',
          progress: `Wood ${Math.min(this.collectedTotals.wood, this.targets.wood)}/${this.targets.wood}  Stone ${Math.min(this.collectedTotals.stone, this.targets.stone)}/${this.targets.stone}`,
          done: matDone,
        },
        {
          key: 'warm_gear',
          label: 'Find Warm Gear & Supplies',
          progress: `${Math.min(this.collectedTotals.warmGear, this.targets.warmGear)}/${this.targets.warmGear} Warm Gear`,
          done: gearDone,
        },
        {
          key: 'insulated_shelter',
          label: 'Build Insulated Shelter',
          progress: `Fnd ${Math.min(shelter.foundations, this.targets.foundations)}/${this.targets.foundations}  W ${Math.min(shelter.barriers, this.targets.shelterBarriers)}/${this.targets.shelterBarriers}  R ${Math.min(shelter.roofs, this.targets.shelterRoofs)}/${this.targets.shelterRoofs}  Sup ${Math.min(shelter.supports, this.targets.shelterSupports)}/${this.targets.shelterSupports}`,
          done: shelter.complete,
        },
        {
          key: 'blizzard_survive',
          label: 'Keep Warm & Survive Blizzard',
          progress: blizzardDone
            ? `Survived (${warmPct}% Warmth)`
            : `Warmth ${warmPct}% (${survival?.windChillC ?? -12}°C)`,
          done: blizzardDone,
        },
      ];
    } else if (this.id === 'flooded_forest') {
      const floatDone =
        this.collectedTotals.floatingWood >= this.targets.floatingWood &&
        this.collectedTotals.wood >= this.targets.wood &&
        this.collectedTotals.stone >= this.targets.stone &&
        this.collectedTotals.leaves >= this.targets.leaves;

      const floodEval = stormPhysics
        ? stormPhysics.evaluateFloodProtection(placedPieces)
        : { isSealed: shelter.complete, waterIntruding: false, leakingRoofs: 0 };

      const sealDone = shelter.complete && floodEval.isSealed && !floodEval.waterIntruding;

      objectives = [
        {
          key: 'floating_gather',
          label: 'Collect Floating Wood & Supplies',
          progress: `Float ${Math.min(this.collectedTotals.floatingWood, this.targets.floatingWood)}/${this.targets.floatingWood}  W ${Math.min(this.collectedTotals.wood, this.targets.wood)}/${this.targets.wood}  S ${Math.min(this.collectedTotals.stone, this.targets.stone)}/${this.targets.stone}  L ${Math.min(this.collectedTotals.leaves, this.targets.leaves)}/${this.targets.leaves}`,
          done: floatDone,
        },
        {
          key: 'elevated_shelter',
          label: 'Build Elevated Shelter',
          progress: `Fnd ${Math.min(shelter.foundations, this.targets.foundations)}/${this.targets.foundations}  Walls ${Math.min(shelter.barriers, this.targets.shelterBarriers)}/${this.targets.shelterBarriers}  Roof ${Math.min(shelter.roofs, this.targets.shelterRoofs)}/${this.targets.shelterRoofs}`,
          done: shelter.complete,
        },
        {
          key: 'keep_dry',
          label: 'Keep Floodwater Out',
          progress: !shelter.complete
            ? 'Seal Shelter'
            : floodEval.waterIntruding
              ? 'Repair Leaks!'
              : 'Dry & Sealed',
          done: sealDone,
        },
        {
          key: 'storm',
          label: 'Survive Heavy Rain & Flood',
          progress: stormDone ? 'Survived!' : stormPhase === 'active' ? 'Peak Flood' : 'Flood Rising',
          done: stormDone,
        },
      ];
    } else {
      const gatherDone =
        this.collectedTotals.wood >= this.targets.wood &&
        this.collectedTotals.stone >= this.targets.stone &&
        this.collectedTotals.leaves >= this.targets.leaves;

      const suppliesCount = this.lootedSupplyIds.length;
      const suppliesDone = suppliesCount >= this.targets.supplies;

      objectives = [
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
    }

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
      repairsCount: this.repairsCount,
      waterIntrusionEvents: this.waterIntrusionEvents,
      stormSurvived: this.stormSurvived,
    };
  }

  restore(data, supplyCaches = []) {
    if (!data) return;
    if (data.collectedTotals) {
      this.collectedTotals.floatingWood = data.collectedTotals.floatingWood ?? 0;
      this.collectedTotals.wood = data.collectedTotals.wood ?? 0;
      this.collectedTotals.stone = data.collectedTotals.stone ?? 0;
      this.collectedTotals.leaves = data.collectedTotals.leaves ?? 0;
      this.collectedTotals.warmGear = data.collectedTotals.warmGear ?? 0;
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
    this.repairsCount = data.repairsCount ?? 0;
    this.waterIntrusionEvents = data.waterIntrusionEvents ?? 0;
    this.stormSurvived = Boolean(data.stormSurvived);
  }
}
