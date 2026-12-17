import { CAMPAIGN_LEVEL_ORDER } from '../config/gameConfig.js';
import { ShelterPiece } from '../entities/ShelterPiece.js';
import {
  CampfireStructure,
  RainwaterCollectorStructure,
} from '../entities/CraftedStructure.js';

const SAVE_STORAGE_KEY = 'storm_shelter_save_v1';
const PROGRESSION_STORAGE_KEY = 'storm_shelter_progression_v1';
const SAVE_VERSION = 1;

/**
 * Serializes and restores complete Storm Shelter game runs via LocalStorage.
 */
export class SaveSystem {
  /**
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   * @param {Storage | null} [storage]
   */
  constructor(events = null, storage) {
    this.events = events;
    this._storage =
      storage !== undefined
        ? storage
        : typeof globalThis.window !== 'undefined' && globalThis.window.localStorage
          ? globalThis.window.localStorage
          : null;
  }

  hasSave() {
    return this.loadRaw() !== null;
  }

  loadRaw() {
    if (!this._storage) return null;
    try {
      const raw = this._storage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== SAVE_VERSION) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  clearSave() {
    if (!this._storage) return;
    try {
      this._storage.removeItem(SAVE_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  /**
   * Captures the active ShelterScene state and persists it to LocalStorage.
   * @param {object} scene
   */
  saveScene(scene) {
    if (!scene || !scene.player || !scene.survival || !scene.inventory || !scene.storm) {
      return { ok: false, message: 'Cannot save right now.' };
    }

    const craftedStructures = [];
    for (const cf of scene.entities.queryByTag('campfire')) {
      if (cf instanceof CampfireStructure && !cf.destroyed) {
        craftedStructures.push({
          kind: 'campfire',
          x: cf.x,
          y: cf.y,
          reinforced: Boolean(cf.reinforced),
          stokeTimer: cf.stokeTimer ?? 0,
        });
      }
    }
    for (const col of scene.entities.queryByTag('rainwater_collector')) {
      if (col instanceof RainwaterCollectorStructure && !col.destroyed) {
        craftedStructures.push({
          kind: 'rainwater_collector',
          x: col.x,
          y: col.y,
          reinforced: Boolean(col.reinforced),
          storedWater: col.storedWater ?? 0,
        });
      }
    }

    const payload = {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      difficultyId: scene.difficulty?.id ?? 'hard',
      levelId: scene.levelId ?? 'wilderness',
      levelState: scene.levelSystem ? scene.levelSystem.serialize() : null,
      player: {
        x: scene.player.x,
        y: scene.player.y,
        facing: scene.player.facing,
        stamina: scene.player.stamina,
        isExhausted: scene.player.isExhausted,
      },
      survival: {
        health: scene.survival.health,
        hunger: scene.survival.hunger,
        thirst: scene.survival.thirst,
        energy: scene.survival.energy,
        warmth: scene.survival.warmth ?? 100,
        coldInsulation: scene.survival.coldInsulation ?? 0,
        heatC: scene.survival.heatC ?? 42,
      },
      inventory: {
        resources: { ...scene.inventory.resources },
        equippedIndex: scene.inventory.equippedIndex,
        tools: scene.inventory.tools.map((t) => ({
          id: t.id,
          name: t.name,
          unlocked: t.unlocked,
          tier: t.tier,
          maxDurability: Number.isFinite(t.maxDurability) ? t.maxDurability : null,
          durability: Number.isFinite(t.durability) ? t.durability : null,
          chopSpeedMultiplier: t.chopSpeedMultiplier,
          mineSpeedMultiplier: t.mineSpeedMultiplier,
          bonusYield: t.bonusYield,
          constructionBonus: t.constructionBonus,
        })),
      },
      storm: {
        phase: scene.storm.phase,
        remainingSeconds: scene.storm.remainingSeconds,
        stormRemainingSeconds: scene.storm.stormRemainingSeconds,
      },
      weather: {
        conditionId: scene.weather?.targetCondition?.id ?? 'sunny',
      },
      stormPhysics: {
        floodLevel: scene.stormPhysics?.floodLevel ?? 0,
      },
      placedPieces: (scene.construction?.placedPieces ?? [])
        .filter((p) => p && !p.destroyed)
        .map((p) => ({
          pieceId: p.pieceId,
          layer: p.layer,
          gridX: p.gridX,
          gridY: p.gridY,
          gridSize: p.gridSize,
          rotationDeg: p.rotationDeg,
          solid: Boolean(p.collider),
          reinforced: Boolean(p.reinforced),
          maxHealth: p.maxHealth,
          baseResistance: p.baseResistance,
          health: p.health,
          isOpen: Boolean(p.isOpen),
        })),
      craftedStructures,
    };

    if (this._storage) {
      try {
        this._storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
      } catch {
        return { ok: false, message: 'Storage unavailable.' };
      }
    }

    this.events?.emit('save:completed', { savedAt: payload.savedAt });
    return { ok: true, payload, message: 'Game Saved!' };
  }

  /**
   * Restores saved state onto an initialized ShelterScene.
   * @param {object} scene
   * @param {object} saveData
   * @param {object} config
   */
  applyToScene(scene, saveData, config) {
    if (!scene || !saveData || saveData.version !== SAVE_VERSION) return false;

    if (saveData.player && scene.player) {
      scene.player.x = saveData.player.x;
      scene.player.y = saveData.player.y;
      scene.player.facing = saveData.player.facing ?? 'down';
      scene.player.stamina = saveData.player.stamina ?? scene.player.maxStamina;
      scene.player.isExhausted = Boolean(saveData.player.isExhausted);
    }

    if (saveData.survival && scene.survival) {
      scene.survival.health = saveData.survival.health ?? 100;
      scene.survival.hunger = saveData.survival.hunger ?? 100;
      scene.survival.thirst = saveData.survival.thirst ?? 100;
      scene.survival.energy = saveData.survival.energy ?? 100;
      if (saveData.survival.warmth !== undefined) {
        scene.survival.warmth = saveData.survival.warmth;
      }
      if (saveData.survival.coldInsulation !== undefined) {
        scene.survival.coldInsulation = saveData.survival.coldInsulation;
      }
      if (saveData.survival.heatC !== undefined) {
        scene.survival.heatC = saveData.survival.heatC;
      }
      scene.survival.isAlive = scene.survival.health > 0;
    }

    if (saveData.inventory && scene.inventory) {
      Object.assign(scene.inventory.resources, saveData.inventory.resources ?? {});
      if (Array.isArray(saveData.inventory.tools)) {
        for (const savedTool of saveData.inventory.tools) {
          const target = scene.inventory.getTool(savedTool.id);
          if (target) {
            target.name = savedTool.name ?? target.name;
            target.unlocked = Boolean(savedTool.unlocked);
            target.tier = savedTool.tier ?? target.tier;
            if (savedTool.maxDurability !== null) {
              target.maxDurability = savedTool.maxDurability;
              target.durability = savedTool.durability ?? savedTool.maxDurability;
            }
            if (savedTool.chopSpeedMultiplier) {
              target.chopSpeedMultiplier = savedTool.chopSpeedMultiplier;
            }
            if (savedTool.mineSpeedMultiplier) {
              target.mineSpeedMultiplier = savedTool.mineSpeedMultiplier;
            }
            if (savedTool.bonusYield) target.bonusYield = savedTool.bonusYield;
            if (savedTool.constructionBonus) target.constructionBonus = savedTool.constructionBonus;
          }
        }
      }
      scene.inventory.equippedIndex = saveData.inventory.equippedIndex ?? 0;
    }

    if (saveData.storm && scene.storm) {
      scene.storm.phase = saveData.storm.phase ?? 'preparation';
      scene.storm.remainingSeconds = saveData.storm.remainingSeconds ?? scene.storm.preparationDuration;
      scene.storm.stormRemainingSeconds =
        saveData.storm.stormRemainingSeconds ?? scene.storm.stormDuration;
      if (scene.storm.phase === 'active') {
        scene.storm.currentStage =
          scene.storm.stages.find((s) => s.id === 'storm_active') ?? scene.storm.stages.at(-1);
      }
    }

    if (saveData.weather?.conditionId && scene.weather) {
      scene.weather.setCondition(saveData.weather.conditionId, true);
    }

    if (saveData.stormPhysics && scene.stormPhysics) {
      scene.stormPhysics.floodLevel = saveData.stormPhysics.floodLevel ?? 0;
      for (const pool of scene.stormPhysics.floodPools) {
        pool.level = scene.stormPhysics.floodLevel;
      }
    }

    if (Array.isArray(saveData.placedPieces) && scene.construction) {
      const specMap = new Map((config?.buildingPieces ?? []).map((p) => [p.id, p]));
      for (const sp of saveData.placedPieces) {
        const spec = specMap.get(sp.pieceId);
        const piece = new ShelterPiece({
          pieceId: sp.pieceId,
          layer: sp.layer ?? spec?.layer ?? 'barrier',
          gridX: sp.gridX,
          gridY: sp.gridY,
          gridSize: sp.gridSize ?? config?.construction?.gridSize ?? 56,
          rotationDeg: sp.rotationDeg ?? 0,
          solid: sp.solid ?? Boolean(spec?.solid),
          reinforced: Boolean(sp.reinforced),
          maxHealth: spec?.maxHealth ?? sp.maxHealth ?? 120,
          stormResistance: spec?.stormResistance ?? sp.baseResistance ?? 0.25,
        });
        piece.health = Math.min(piece.maxHealth, sp.health ?? piece.maxHealth);
        piece.isOpen = Boolean(sp.isOpen);
        if (piece.collider && piece.isOpen) {
          piece.collider.disabled = true;
        }
        scene.construction.placedPieces.push(piece);
        scene.entities.add(piece);
        if (piece.collider) scene.colliders.push(piece.collider);
        if (piece.pieceId === 'wooden_door') scene.interactables.push(piece);
      }
      scene.structural?.recalculate(scene.construction.placedPieces);
    }

    if (saveData.levelState && scene.levelSystem) {
      scene.levelSystem.restore(saveData.levelState, scene.supplyCaches ?? []);
    }

    if (Array.isArray(saveData.craftedStructures)) {
      for (const st of saveData.craftedStructures) {
        const entity =
          st.kind === 'campfire'
            ? new CampfireStructure(st.x, st.y, Boolean(st.reinforced))
            : new RainwaterCollectorStructure(st.x, st.y, Boolean(st.reinforced));
        if (st.kind === 'campfire') {
          entity.stokeTimer = st.stokeTimer ?? 0;
        } else {
          entity.storedWater = st.storedWater ?? 1;
        }
        scene.entities.add(entity);
        if (entity.collider) scene.colliders.push(entity.collider);
        scene.interactables.push(entity);
      }
    }

    return true;
  }

  /**
   * Loads persisted 8-level campaign unlocking & completion state.
   */
  getProgression() {
    const defaults = {
      unlockedLevels: ['wilderness', CAMPAIGN_LEVEL_ORDER[0]],
      completedLevels: [],
      bestByLevel: {},
    };
    if (!this._storage) return defaults;
    try {
      const raw = this._storage.getItem(PROGRESSION_STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return defaults;
      const unlocked = new Set(['wilderness', CAMPAIGN_LEVEL_ORDER[0]]);
      if (Array.isArray(parsed.unlockedLevels)) {
        for (const id of parsed.unlockedLevels) unlocked.add(id);
      }
      const completed = Array.isArray(parsed.completedLevels)
        ? [...new Set(parsed.completedLevels)]
        : [];
      return {
        unlockedLevels: [...unlocked],
        completedLevels: completed,
        bestByLevel: parsed.bestByLevel && typeof parsed.bestByLevel === 'object' ? { ...parsed.bestByLevel } : {},
      };
    } catch {
      return defaults;
    }
  }

  _saveProgression(progression) {
    if (!this._storage) return false;
    try {
      this._storage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(progression));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Returns true if the specified level can be started.
   * When localStorage is absent (e.g. headless unit suites without storage), all levels are selectable;
   * otherwise Campaign Progression unlocks levels sequentially starting from Level 1 unless unlockAll is enabled.
   */
  isLevelUnlocked(levelId, unlockAll = false) {
    if (unlockAll || !this._storage) return true;
    if (levelId === 'wilderness' || levelId === CAMPAIGN_LEVEL_ORDER[0]) return true;
    const prog = this.getProgression();
    return prog.unlockedLevels.includes(levelId);
  }

  isLevelCompleted(levelId) {
    return this.getProgression().completedLevels.includes(levelId);
  }

  getNextCampaignLevel(levelId) {
    const idx = CAMPAIGN_LEVEL_ORDER.indexOf(levelId);
    if (idx < 0 || idx >= CAMPAIGN_LEVEL_ORDER.length - 1) return null;
    return CAMPAIGN_LEVEL_ORDER[idx + 1];
  }

  getRequiredUnlockIndex(levelId) {
    const idx = CAMPAIGN_LEVEL_ORDER.indexOf(levelId);
    return idx > 0 ? idx : 0;
  }

  /**
   * Records a campaign level clear and unlocks the next campaign level sequentially.
   * @param {string} levelId
   * @param {{ health?: number, completedCount?: number, totalCount?: number }} [metrics]
   */
  completeLevel(levelId, metrics = {}) {
    const prog = this.getProgression();
    if (!prog.completedLevels.includes(levelId)) {
      prog.completedLevels.push(levelId);
    }
    const prevBest = prog.bestByLevel[levelId] ?? {};
    prog.bestByLevel[levelId] = {
      health: Math.max(prevBest.health ?? 0, Math.round(metrics.health ?? 100)),
      completedCount: Math.max(prevBest.completedCount ?? 0, metrics.completedCount ?? 0),
      totalCount: Math.max(prevBest.totalCount ?? 0, metrics.totalCount ?? 0),
      clearedAt: Date.now(),
    };

    const nextId = this.getNextCampaignLevel(levelId);
    let newlyUnlocked = null;
    if (nextId && !prog.unlockedLevels.includes(nextId)) {
      prog.unlockedLevels.push(nextId);
      newlyUnlocked = nextId;
    }

    this._saveProgression(prog);
    this.events?.emit('progression:updated', { levelId, newlyUnlocked, progression: prog });
    return { newlyUnlocked, nextId, progression: prog };
  }

  unlockAllCampaign() {
    const prog = this.getProgression();
    prog.unlockedLevels = ['wilderness', ...CAMPAIGN_LEVEL_ORDER];
    this._saveProgression(prog);
    this.events?.emit('progression:updated', { levelId: null, newlyUnlocked: null, progression: prog });
    return prog;
  }

  resetProgression() {
    const fresh = {
      unlockedLevels: ['wilderness', CAMPAIGN_LEVEL_ORDER[0]],
      completedLevels: [],
      bestByLevel: {},
    };
    this._saveProgression(fresh);
    this.events?.emit('progression:updated', { levelId: null, newlyUnlocked: null, progression: fresh });
    return fresh;
  }
}
