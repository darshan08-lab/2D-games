import { BaseScene } from './BaseScene.js';
import { EntityManager } from '../systems/EntityManager.js';
import { Survivor } from '../entities/Survivor.js';
import { WildernessWorld } from '../world/WildernessWorld.js';
import { CampsiteWorld } from '../world/CampsiteWorld.js';
import { FloodedForestWorld } from '../world/FloodedForestWorld.js';
import { BlizzardWorld } from '../world/BlizzardWorld.js';
import { DesertWorld } from '../world/DesertWorld.js';
import { CoastalWorld } from '../world/CoastalWorld.js';
import { LightningValleyWorld } from '../world/LightningValleyWorld.js';
import { FrozenWildernessWorld } from '../world/FrozenWildernessWorld.js';
import { SupercellWorld } from '../world/SupercellWorld.js';
import { InventorySystem } from '../systems/InventorySystem.js';
import { GatheringSystem } from '../systems/GatheringSystem.js';
import { CraftingSystem } from '../systems/CraftingSystem.js';
import { ConstructionSystem } from '../systems/ConstructionSystem.js';
import { StructuralSystem } from '../systems/StructuralSystem.js';
import { StormSystem } from '../systems/StormSystem.js';
import { WeatherSystem } from '../systems/WeatherSystem.js';
import { StormPhysicsSystem } from '../systems/StormPhysicsSystem.js';
import { SurvivalSystem } from '../systems/SurvivalSystem.js';
import { LevelSystem } from '../systems/LevelSystem.js';
import { SettingsModal } from '../ui/SettingsModal.js';

/**
 * Interactive Storm Shelter scene featuring wilderness exploration, resource gathering,
 * crafting & tool progression, shelter construction, and desktop + mobile UI.
 */
export class ShelterScene extends BaseScene {
  constructor() {
    super();
    this.entities = new EntityManager();
    this.world = null;
    this.player = null;
    this.inventory = null;
    this.gathering = null;
    this.crafting = null;
    this.construction = null;
    this.structural = null;
    this.storm = null;
    this.weather = null;
    this.stormPhysics = null;
    this.survival = null;
    this.difficulty = null;
    this.levelId = 'wilderness';
    this.levelConfig = null;
    this.levelSystem = null;
    this.worldBounds = null;
    this.supplyCaches = [];
    this._eventUnsubs = [];
    this._weatherManualMode = false;
    this.colliders = [];
    this.interactables = [];

    this.showDebug = false;
    this.showCrafting = false;
    this.showInventory = false;
    this.settingsModal = new SettingsModal();
    this._victoryDismissed = false;
    this._levelCompletionRecorded = false;
    this._uiTime = 0;
    this.stormFlash = 0;
    this.generatorPhase = 0;
    this.generatorOverdrive = false;
    this.beaconActive = true;

    this.toastText = '';
    this.toastTimer = 0;

    this.shelterBounds = {
      x: 1200,
      y: 860,
      width: 800,
      height: 380,
    };

    this._hotbarSlotRects = [];
    this._craftToggleRect = null;
    this._buildToggleRect = null;
    this._repairButtonRect = null;
    this._survivalActionRects = { eat: null, drink: null, rest: null };
    this._topBarRects = { bag: null, pause: null };
    this._inventoryHitboxes = { closeRect: null, eatRect: null, drinkRect: null, toolRects: [] };
    this._pauseHitboxes = { resume: null, save: null, settings: null, restart: null, menu: null };
    this._endHitboxes = { primary: null, secondary: null, tertiary: null };
    this._stormGustTimer = 22;
    this._autoSaveTimer = 20;
    this._lightningTimer = 7;
    this._buildUiHitboxes = {
      pieceRects: [],
      rotateRect: null,
      placeRect: null,
      exitRect: null,
    };
    this._craftingHitboxes = {
      closeRect: null,
      craftButtonRect: null,
      rowRects: [],
    };
    this._lastPointerPos = { x: 0, y: 0 };
  }

  onEnter(params, context) {
    for (const unsub of this._eventUnsubs) unsub?.();
    this._eventUnsubs = [];

    this.entities.clear();
    this.colliders = [];
    this.interactables = [];
    this.supplyCaches = [];
    this.showDebug = false;
    this.showCrafting = false;
    this.showInventory = false;
    this.settingsModal = new SettingsModal();
    this._victoryDismissed = false;
    this._levelCompletionRecorded = false;
    this._uiTime = 0;
    this.stormFlash = 0;
    this.toastText = '';
    this.toastTimer = 0;

    this.levelId =
      params?.levelId ?? params?.saveData?.levelId ?? context.config.defaultLevel ?? 'wilderness';
    this.levelConfig =
      context.config.levels?.[this.levelId] ?? context.config.levels?.wilderness ?? null;

    const worldBounds = this.levelConfig?.worldBounds ?? context.config.worldBounds;
    this.worldBounds = worldBounds;
    if (context.camera) {
      context.camera.worldBounds = worldBounds;
    }

    const playerCfg = context.config.player;
    const diffId = params?.difficultyId ?? context.config.defaultDifficulty ?? 'hard';
    this.difficulty =
      context.config.difficulties?.[diffId] ?? context.config.difficulties.hard;

    this.inventory = new InventorySystem(context.events, context.config.tools);
    if (this.difficulty?.startingResources) {
      this.inventory.addBundle(this.difficulty.startingResources);
    }

    this.gathering = new GatheringSystem(this.inventory, context.events, {
      yieldMultiplier: this.difficulty.resourceYieldMultiplier,
      respawnMultiplier: this.difficulty.nodeRespawnMultiplier,
    });
    this.crafting = new CraftingSystem(this.inventory, context.events, context.config.recipes);
    this.structural = new StructuralSystem(
      this.inventory,
      context.events,
      context.config.buildingPieces
    );
    this.construction = new ConstructionSystem(
      this.inventory,
      context.events,
      context.config.buildingPieces,
      { ...context.config.construction, structural: this.structural }
    );

    const isCampsite = this.levelId === 'abandoned_campsite';
    const isFlooded = this.levelId === 'flooded_forest';
    const isBlizzard = this.levelId === 'mountain_blizzard';
    const isSandstorm = this.levelId === 'desert_sandstorm';
    const isHurricane = this.levelId === 'coastal_hurricane';
    const isLightning = this.levelId === 'lightning_valley';
    const isFrozen = this.levelId === 'frozen_wilderness';
    const isSupercell = this.levelId === 'supercell_vortex';
    const hasLevelConfig =
      isCampsite ||
      isFlooded ||
      isBlizzard ||
      isSandstorm ||
      isHurricane ||
      isLightning ||
      isFrozen ||
      isSupercell;
    const diffPrepScale =
      diffId === 'easy' ? 1.25 : diffId === 'normal' ? 1.0 : 0.85;
    const prepDur =
      params?.preparationDuration ??
      (hasLevelConfig && this.levelConfig?.preparationDuration
        ? Math.round(this.levelConfig.preparationDuration * diffPrepScale)
        : this.difficulty.preparationDuration);
    const stormDur =
      params?.stormDuration ??
      (hasLevelConfig && this.levelConfig?.stormDuration
        ? this.levelConfig.stormDuration
        : this.difficulty.stormDuration);

    this.storm = new StormSystem(context.events, {
      ...context.config.storm,
      preparationDuration: prepDur,
      stormDuration: stormDur,
    });
    this.weather = new WeatherSystem(context.events, context.config.weather, {
      viewportWidth: context.scaler?.logicalWidth ?? context.config.logicalWidth,
      viewportHeight: context.scaler?.logicalHeight ?? context.config.logicalHeight,
      mobileMode: this._isMobileViewport(context),
      snowMode: isBlizzard || isFrozen,
      sandMode: isSandstorm,
      hurricaneMode: isHurricane || isSupercell,
    });
    this._weatherManualMode = false;
    this.weather.setCondition(
      isFlooded
        ? 'heavy_rain'
        : isBlizzard || isFrozen
          ? 'strong_winds'
          : isSandstorm
            ? 'sunny'
            : isHurricane || isSupercell
              ? 'light_rain'
              : isLightning
                ? 'heavy_rain'
                : this.storm.getTargetWeatherCondition(),
      true
    );
    this.survival = new SurvivalSystem(this.inventory, context.events, {
      difficulty: this.difficulty,
      survivalConfig: context.config.survival,
      temperatureMode: isBlizzard || isFrozen,
      heatMode: isSandstorm,
    });
    this._freezeWarned = false;
    this._surgeWarned = false;

    this._stormGustTimer =
      isFlooded || isBlizzard || isSandstorm || isHurricane || isFrozen || isSupercell ? 12 : 22;
    this._lightningTimer = 7;

    this.world = isCampsite
      ? new CampsiteWorld(worldBounds)
      : isFlooded
        ? new FloodedForestWorld(worldBounds)
        : isBlizzard
          ? new BlizzardWorld(worldBounds)
          : isSandstorm
            ? new DesertWorld(worldBounds)
            : isHurricane
              ? new CoastalWorld(worldBounds)
              : isLightning
                ? new LightningValleyWorld(worldBounds)
                : isFrozen
                  ? new FrozenWildernessWorld(worldBounds)
                  : isSupercell
                    ? new SupercellWorld(worldBounds)
                    : new WildernessWorld(worldBounds);
    const built = this.world.populate(this.entities);
    this.colliders = built.colliders;
    this.shelterBounds = built.shelterBounds;
    this.supplyCaches = built.supplyCaches ?? [];

    if (hasLevelConfig) {
      this.levelSystem = new LevelSystem(this.levelConfig, context.events);
      if (context.events) {
        this._eventUnsubs.push(
          context.events.on('inventory:resourceAdded', ({ type, amount }) => {
            this.levelSystem?.recordResource(type, amount);
          }),
          context.events.on('resource:gathered', ({ nodeTags }) => {
            if (nodeTags?.includes('floating_wood')) {
              this.levelSystem?.recordFloatingWood(1);
            }
          }),
          context.events.on('level:supplyCollected', ({ supplyId, warmGear }) => {
            this.levelSystem?.recordSupply(supplyId, warmGear ?? 0);
            if (warmGear > 0) {
              this.survival?.addWarmGear(warmGear);
            }
          })
        );
      }
    } else {
      this.levelSystem = null;
    }

    this.stormPhysics = new StormPhysicsSystem(this.structural, context.events, {
      intensityMultiplier:
        this.difficulty.stormIntensityMultiplier *
        (isSupercell ? 1.3 : isHurricane || isFrozen ? 1.2 : 1),
      floodSurgeMode: isFlooded,
      hurricaneMode: isHurricane || isSupercell,
      lightningMode: isLightning || isSupercell,
      floodRateMultiplier: isFlooded ? 1.2 : isHurricane || isSupercell ? 1.1 : 1,
    });
    this.stormPhysics.initEnvironment(built.ponds, this.world.mudZones);

    const extraInteractables = built.hearth ? [built.hearth, ...this.supplyCaches] : this.supplyCaches;
    this._buildInteractables(built.resourceNodes, extraInteractables);
    this.gathering.setNodes(built.resourceNodes);

    const pad = playerCfg?.radius ?? 15;
    const walkBounds = {
      minX: pad + 6,
      maxX: worldBounds.width - pad - 6,
      minY: pad + 6,
      maxY: worldBounds.height - pad - 6,
    };

    const spawnPos = this.shelterBounds
      ? {
          x: this.shelterBounds.x + this.shelterBounds.width / 2,
          y: this.shelterBounds.y + this.shelterBounds.height / 2 + 24,
        }
      : {
          x: this.world.campsiteCenter?.x ?? worldBounds.width / 2,
          y: (this.world.campsiteCenter?.y ?? worldBounds.height / 2) + 24,
        };

    this.player = this.entities.add(
      new Survivor(spawnPos.x, spawnPos.y, {
        walkBounds,
        colliders: this.colliders,
        playerConfig: playerCfg,
      })
    );

    this._applySettings(context);
    this._autoSaveTimer = 20;
    if (params?.saveData && context.saveSystem) {
      context.saveSystem.applyToScene(this, params.saveData, context.config);
      this._showToast('Saved Game Loaded!');
    } else if (isCampsite) {
      this._showToast('Level 1: Gather wood/stone/leaves, find supplies & build shelter!');
    } else if (isFlooded) {
      this._showToast('Level 2: Collect floating wood, build elevated shelter & avoid deep water!');
    } else if (isBlizzard) {
      this._showToast('Level 3: Collect dry wood/rocks, find warm gear, build insulated shelter & keep warm!');
    } else if (isSandstorm) {
      this._showToast('Level 4: Search desert ruins, shield water & build sand-resistant shelter!');
    } else if (isHurricane) {
      this._showToast('Level 5: Salvage village houses, avoid surge shore & build a reinforced shelter!');
    } else if (isLightning) {
      this._showToast('Level 6: Gather timber/stone, dodge strike zones & build a grounded shelter!');
    } else if (isFrozen) {
      this._showToast('Level 7: Search abandoned cabins, keep fire lit & repair snowstorm damage!');
    } else if (isSupercell) {
      this._showToast('Level 8 Finale: Salvage outposts, build a dual-roof bunker & endure the supercell!');
    }
    context.camera.centerOn(this.player.x, this.player.y);
    this.construction.aimInFrontOfPlayer(this.player);
  }

  onResize(layout, context) {
    if (this.weather && layout) {
      this.weather.viewportWidth = layout.logicalWidth ?? context.scaler?.logicalWidth ?? 1280;
      this.weather.viewportHeight = layout.logicalHeight ?? context.scaler?.logicalHeight ?? 720;
    }
  }

  onExit(context) {
    for (const unsub of this._eventUnsubs) unsub?.();
    this._eventUnsubs = [];
    this.settingsModal.close();
    this.entities.clear();
    this.colliders = [];
    this.interactables = [];
    this.supplyCaches = [];
    this.gathering?.cancelActiveTask();
    this.gathering = null;
    this.crafting = null;
    this.construction = null;
    this.structural = null;
    this.storm = null;
    this.weather = null;
    this.stormPhysics = null;
    this.survival = null;
    this.difficulty = null;
    this.levelSystem = null;
    this.levelConfig = null;
    this.worldBounds = null;
    this.inventory = null;
    this.world = null;
    this.player = null;
    if (context?.camera && context?.config?.worldBounds) {
      context.camera.worldBounds = context.config.worldBounds;
    }
    if (context.loop.isPaused) {
      context.loop.resume();
    }
  }

  /**
   * Handles Pause Menu & Settings Modal input while the simulation loop is paused.
   * @param {object} context
   */
  onPausedUpdate(context) {
    const { input, loop, scenes } = context;

    if (this.settingsModal.isOpen) {
      if (input.wasKeyPressed('Escape')) {
        this.settingsModal.close();
        return;
      }
      if (input.pointer.wasPressed) {
        this.settingsModal.handleClick(input.pointer.x, input.pointer.y, context.settings);
        this._applySettings(context);
      }
      return;
    }

    if (input.wasKeyPressed('KeyP') || input.wasKeyPressed('Escape')) {
      loop.resume();
      this.storm?.resume();
      return;
    }

    if (input.wasKeyPressed('KeyM')) {
      loop.resume();
      this.storm?.resume();
      scenes.switchTo('title', { difficultyId: this.difficulty?.id ?? 'hard' }, 0.4);
      return;
    }

    if (input.pointer.wasPressed) {
      const lx = input.pointer.x;
      const ly = input.pointer.y;
      if (this._hitRect(lx, ly, this._pauseHitboxes.resume)) {
        context.audio?.play('ui_click');
        loop.resume();
        this.storm?.resume();
      } else if (this._hitRect(lx, ly, this._pauseHitboxes.save)) {
        context.audio?.play('ui_click');
        const saved = context.saveSystem?.saveScene(this);
        if (saved) this._showToast(saved.message);
      } else if (this._hitRect(lx, ly, this._pauseHitboxes.settings)) {
        context.audio?.play('ui_click');
        this.settingsModal.open();
      } else if (this._hitRect(lx, ly, this._pauseHitboxes.restart)) {
        context.audio?.play('ui_click');
        loop.resume();
        this.storm?.resume();
        scenes.switchTo(
          'shelter',
          { difficultyId: this.difficulty?.id ?? 'hard', levelId: this.levelId },
          0.35
        );
      } else if (this._hitRect(lx, ly, this._pauseHitboxes.menu)) {
        context.audio?.play('ui_click');
        loop.resume();
        this.storm?.resume();
        scenes.switchTo(
          'title',
          { difficultyId: this.difficulty?.id ?? 'hard', levelId: this.levelId },
          0.4
        );
      }
    }
  }

  update(dt, context) {
    const { input, loop, camera, scenes } = context;
    this._uiTime += dt;
    this._applySettings(context);

    // Game Over screen handling
    if (this.survival && !this.survival.isAlive) {
      if (input.wasKeyPressed('Enter') || input.wasKeyPressed('Space')) {
        scenes.switchTo(
          'shelter',
          { difficultyId: this.difficulty?.id ?? 'hard', levelId: this.levelId },
          0.35
        );
      } else if (input.wasKeyPressed('KeyM')) {
        scenes.switchTo(
          'title',
          { difficultyId: this.difficulty?.id ?? 'hard', levelId: this.levelId },
          0.4
        );
      } else if (input.pointer.wasPressed) {
        if (this._hitRect(input.pointer.x, input.pointer.y, this._endHitboxes.primary)) {
          scenes.switchTo(
            'shelter',
            { difficultyId: this.difficulty?.id ?? 'hard', levelId: this.levelId },
            0.35
          );
        } else if (this._hitRect(input.pointer.x, input.pointer.y, this._endHitboxes.secondary)) {
          scenes.switchTo(
            'title',
            { difficultyId: this.difficulty?.id ?? 'hard', levelId: this.levelId },
            0.4
          );
        }
      }
      return;
    }

    // Victory screen handling when storm ends cleanly
    if (this.storm?.phase === 'ended' && !this._victoryDismissed) {
      const nextLevelId = context.saveSystem?.getNextCampaignLevel(this.levelId) ?? null;
      if (input.wasKeyPressed('KeyN') && nextLevelId) {
        scenes.switchTo(
          'shelter',
          { difficultyId: this.difficulty?.id ?? 'hard', levelId: nextLevelId },
          0.35
        );
        return;
      }
      if (input.wasKeyPressed('Enter') || input.wasKeyPressed('Space')) {
        scenes.switchTo(
          'shelter',
          { difficultyId: this.difficulty?.id ?? 'hard', levelId: this.levelId },
          0.35
        );
        return;
      }
      if (input.wasKeyPressed('KeyM')) {
        scenes.switchTo(
          'title',
          { difficultyId: this.difficulty?.id ?? 'hard', levelId: this.levelId },
          0.4
        );
        return;
      }
      if (input.pointer.wasPressed) {
        const lx = input.pointer.x;
        const ly = input.pointer.y;
        if (nextLevelId && this._hitRect(lx, ly, this._endHitboxes.nextLevel)) {
          scenes.switchTo(
            'shelter',
            { difficultyId: this.difficulty?.id ?? 'hard', levelId: nextLevelId },
            0.35
          );
          return;
        }
        if (this._hitRect(lx, ly, this._endHitboxes.primary)) {
          this._victoryDismissed = false;
          this.storm.reset(this.difficulty.preparationDuration, this.difficulty.stormDuration);
          this._showToast('Freeplay: Next storm cycle started!');
          return;
        }
        if (this._hitRect(lx, ly, this._endHitboxes.secondary)) {
          scenes.switchTo(
            'shelter',
            { difficultyId: this.difficulty?.id ?? 'hard', levelId: this.levelId },
            0.35
          );
          return;
        }
        if (this._hitRect(lx, ly, this._endHitboxes.tertiary)) {
          scenes.switchTo(
            'title',
            { difficultyId: this.difficulty?.id ?? 'hard', levelId: this.levelId },
            0.4
          );
          return;
        }
      }
      return;
    }

    if (input.wasKeyPressed('F3') || input.wasKeyPressed('Tab')) {
      this.showDebug = !this.showDebug;
    }

    if (input.wasKeyPressed('KeyI')) {
      this.showInventory = !this.showInventory;
      if (this.showInventory) {
        this.showCrafting = false;
        this.construction?.toggleBuildMode(false);
      }
    }

    if (input.wasKeyPressed('KeyC')) {
      this.showCrafting = !this.showCrafting;
      if (this.showCrafting) {
        this.showInventory = false;
        this.construction?.toggleBuildMode(false);
      }
    }

    if (input.wasKeyPressed('KeyB') && this.construction) {
      const active = this.construction.toggleBuildMode();
      if (active) {
        this.showCrafting = false;
        this.showInventory = false;
        this.construction.aimInFrontOfPlayer(this.player);
        this._showToast('Build Mode: ON');
      } else {
        this._showToast('Build Mode: OFF');
      }
    }

    if (input.wasKeyPressed('KeyV')) {
      const visible = input.joystick.toggle();
      context.settings?.set('touchControls', visible ? 'on' : 'off');
      this._showToast(visible ? 'Virtual Joystick: ON' : 'Virtual Joystick: OFF');
    }

    if (input.wasKeyPressed('KeyP') || input.wasKeyPressed('Escape')) {
      if (this.showInventory && input.wasKeyPressed('Escape')) {
        this.showInventory = false;
      } else if (this.showCrafting && input.wasKeyPressed('Escape')) {
        this.showCrafting = false;
      } else if (this.construction?.buildMode && input.wasKeyPressed('Escape')) {
        this.construction.toggleBuildMode(false);
        this._showToast('Build Mode: OFF');
      } else {
        const paused = loop.togglePause();
        if (paused) this.storm?.pause();
        else this.storm?.resume();
      }
    }

    if (input.wasKeyPressed('KeyM')) {
      scenes.switchTo('title', null, 0.4);
      return;
    }

    if (input.wasKeyPressed('KeyR')) {
      this.stormFlash = 0.35;
      this.weather?.triggerLightning(0.45);
      camera.shake(10, 0.4);
      if (this.stormPhysics && this.player) {
        this.stormPhysics.spawnFallingHazard(this.player.x + 76, this.player.y + 12, 'branch');
      }
      if (this.structural && this.construction?.placedPieces.length > 0) {
        const res = this.structural.applyStormDamage(this.construction.placedPieces, 24, {
          gathering: this.gathering,
        });
        this._showToast(
          res.collapsed.length > 0
            ? `Storm Squall collapsed ${res.collapsed.length} structure(s)!`
            : 'Storm Squall struck shelter structures!'
        );
      }
    }

    if (input.wasKeyPressed('KeyT') && this.weather) {
      const list = this.weather.getAvailableConditions();
      const idx = list.indexOf(this.weather.targetCondition.id);
      if (this._weatherManualMode && idx === list.length - 1) {
        this._weatherManualMode = false;
        this.weather.setCondition(this.storm.getTargetWeatherCondition());
        this._showToast('Weather: AUTO (Storm Synced)');
      } else {
        this._weatherManualMode = true;
        const nextId = list[(idx + 1) % list.length];
        const next = this.weather.setCondition(nextId);
        this._showToast(`Weather: ${next.label}`);
      }
    }

    if (input.wasKeyPressed('KeyF') && !this.showCrafting) {
      this._attemptRepairNearest();
    }

    if (this.survival && !this.showCrafting) {
      if (input.wasKeyPressed('KeyH')) {
        const res = this.survival.eatFood(this.player, { gathering: this.gathering });
        this._showToast(res.message);
      }
      if (input.wasKeyPressed('KeyJ')) {
        const res = this.survival.drinkWater(this.player, { gathering: this.gathering });
        this._showToast(res.message);
      }
      if (input.wasKeyPressed('KeyK')) {
        const resting = this.survival.toggleRest(this.player);
        this._showToast(
          resting
            ? 'Resting: Recovering Energy & Health'
            : this.player?.isMoving
              ? 'Stop moving to rest!'
              : 'Stopped Resting'
        );
      }
    }

    // Build mode keyboard/wheel controls vs normal tool switching
    if (this.construction?.buildMode && !this.showCrafting && !this.showInventory) {
      if (input.wheelDelta !== 0) {
        const len = this.construction.pieces.length;
        const nextIdx = (this.construction.selectedIndex + Math.sign(input.wheelDelta) + len) % len;
        const piece = this.construction.selectPiece(nextIdx);
        this._showToast(`Selected: ${piece.name}`);
      }
      for (let i = 0; i < this.construction.pieces.length; i += 1) {
        if (input.wasKeyPressed(this.construction.pieces[i].keyCode)) {
          const piece = this.construction.selectPiece(i);
          this._showToast(`Selected: ${piece.name}`);
        }
      }

      if (input.wasKeyPressed('KeyQ')) {
        const deg = this.construction.rotate();
        this._showToast(`Rotated: ${deg}°`);
      }

      // Pointer hover aims snapped grid cell; otherwise aim ahead of player
      const pointerMoved =
        Math.abs(input.pointer.x - this._lastPointerPos.x) > 1 ||
        Math.abs(input.pointer.y - this._lastPointerPos.y) > 1;
      if (pointerMoved && input.pointer.inside) {
        const wp = camera.screenToWorld(input.pointer.x, input.pointer.y);
        this.construction.aimAtWorld(wp.x, wp.y);
        this._lastPointerPos = { x: input.pointer.x, y: input.pointer.y };
      } else if (!this.construction.pointerAimActive || this.player.isMoving) {
        this.construction.aimInFrontOfPlayer(this.player);
      }

      if (input.wasKeyPressed('Enter') || input.wasKeyPressed('Space')) {
        this._attemptPlacePiece(context);
      }
    } else if (this.inventory && !this.showCrafting && !this.showInventory) {
      if (input.wheelDelta !== 0) {
        const unlocked = this.inventory.tools
          .map((t, idx) => ({ t, idx }))
          .filter((entry) => entry.t.unlocked);
        if (unlocked.length > 1) {
          const curPos = unlocked.findIndex((e) => e.idx === this.inventory.equippedIndex);
          const nextPos = (curPos + Math.sign(input.wheelDelta) + unlocked.length) % unlocked.length;
          const tool = this.inventory.equipTool(unlocked[nextPos].idx);
          this._showToast(`Equipped: ${tool.name}`);
        }
      }
      for (let i = 0; i < this.inventory.tools.length; i += 1) {
        if (input.wasKeyPressed(this.inventory.tools[i].keyCode)) {
          const tool = this.inventory.equipTool(i);
          if (this.inventory.tools[i].unlocked) {
            this._showToast(`Equipped: ${tool.name}`);
          } else {
            this._showToast(`Craft ${this.inventory.tools[i].name} in Crafting [C] first`);
          }
        }
      }
    }

    // Keyboard crafting navigation when Crafting panel is open
    if (this.showCrafting && this.crafting) {
      if (input.wasKeyPressed('ArrowUp')) {
        const next =
          (this.crafting.selectedIndex - 1 + this.crafting.recipes.length) %
          this.crafting.recipes.length;
        this.crafting.selectRecipe(next);
      } else if (input.wasKeyPressed('ArrowDown')) {
        const next = (this.crafting.selectedIndex + 1) % this.crafting.recipes.length;
        this.crafting.selectRecipe(next);
      } else if (input.wasKeyPressed('Enter') || input.wasKeyPressed('Space')) {
        this._attemptCraft(this.crafting.selectedRecipe.id, context);
      }
    }

    // Pointer click/tap handling
    if (input.pointer.wasPressed) {
      if (this.construction?.buildMode && input.pointer.button === 2) {
        const deg = this.construction.rotate();
        this._showToast(`Rotated: ${deg}°`);
      } else {
        this._handlePointerClick(input.pointer.x, input.pointer.y, context);
      }
    }

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
    }

    this._autoSaveTimer -= dt;
    if (this._autoSaveTimer <= 0) {
      this._autoSaveTimer = 20;
      context.saveSystem?.saveScene(this);
    }

    this.generatorPhase += dt * (this.generatorOverdrive ? 8.5 : 4.2);
    if (this.stormFlash > 0) {
      this.stormFlash = Math.max(0, this.stormFlash - dt * 1.2);
    }

    const shelterStatus = this.storm
      ? this.storm.isPlayerSheltered(
          this.player,
          this.shelterBounds,
          this.construction?.placedPieces ?? []
        )
      : { sheltered: false, source: 'Exposed' };

    const campfires = this.entities.queryByTag('campfire');
    const nearCampfire = campfires.some(
      (cf) => Math.hypot(cf.x - this.player.x, cf.y - this.player.y) <= 125
    );
    const stokedCampfire = campfires.some(
      (cf) =>
        (cf.stokeTimer ?? 0) > 0 &&
        Math.hypot(cf.x - this.player.x, cf.y - this.player.y) <= 140
    );
    const insulatedShelter = Boolean(
      shelterStatus.sheltered &&
        (this.levelSystem?.id === 'mountain_blizzard' ||
          this.levelSystem?.id === 'frozen_wilderness') &&
        this.levelSystem.evaluateShelter(this.construction?.placedPieces ?? []).complete
    );
    const sandProtected = Boolean(
      shelterStatus.sheltered &&
        this.levelSystem?.id === 'desert_sandstorm' &&
        this.levelSystem.evaluateShelter(this.construction?.placedPieces ?? []).complete
    );

    const simContext = {
      ...context,
      interactables: this.interactables,
      inventory: this.inventory,
      gathering: this.gathering,
      crafting: this.crafting,
      construction: this.construction,
      structural: this.structural,
      storm: this.storm,
      weather: this.weather,
      stormPhysics: this.stormPhysics,
      survival: this.survival,
      sheltered: shelterStatus.sheltered,
      nearCampfire,
      stokedCampfire,
      insulatedShelter,
      sandProtected,
      strikeZones: this.world?.strikeZones ?? [],
      placedPieces: this.construction?.placedPieces ?? [],
      showToast: (msg) => this._showToast(msg),
    };

    if (this.storm) {
      if (loop.isPaused) {
        this.storm.pause();
      } else {
        this.storm.resume();
        this.storm.update(dt);
      }
    }

    if (this.weather) {
      const quality = context.settings?.get('particleQuality');
      const useMobile = quality === 'mobile' || this._isMobileViewport(context);
      this.weather.setMobileMode(useMobile);
      if (!this._weatherManualMode && this.storm) {
        const targetCond = this.storm.getTargetWeatherCondition();
        const levelCond =
          this.levelId === 'flooded_forest' &&
          this.storm.phase === 'preparation' &&
          (targetCond === 'sunny' || targetCond === 'cloudy' || targetCond === 'light_rain')
            ? 'heavy_rain'
            : (this.levelId === 'mountain_blizzard' || this.levelId === 'frozen_wilderness') &&
                this.storm.phase === 'preparation' &&
                targetCond !== 'thunderstorm'
              ? 'strong_winds'
              : this.levelId === 'desert_sandstorm' &&
                  this.storm.phase === 'preparation' &&
                  targetCond !== 'sunny'
                ? 'strong_winds'
                : this.levelId === 'lightning_valley' &&
                    this.storm.phase === 'preparation' &&
                    (targetCond === 'sunny' || targetCond === 'cloudy')
                  ? 'heavy_rain'
                  : targetCond;
        this.weather.setCondition(levelCond);
      }
      this.weather.update(dt, simContext);
    }

    const modalOpen = this.showCrafting || this.showInventory;
    if (!modalOpen) {
      this.entities.update(dt, simContext);
      if (this.player?.isMoving) {
        context.audio?.triggerFootstep(
          context.loop.elapsedTime * 1000,
          this.player.isSprinting,
          this.player.isWading
        );
      }
      this.survival?.update(dt, { ...simContext, player: this.player });
      if (this.stormPhysics) {
        this.stormPhysics.update(dt, { ...simContext, player: this.player });
        if (this.storm?.phase === 'active' && this.construction?.placedPieces.length > 0) {
          this._stormGustTimer -= dt;
          if (this._stormGustTimer <= 0) {
            this._stormGustTimer =
              this.levelId === 'supercell_vortex'
                ? 9
                : this.levelId === 'coastal_hurricane' || this.levelId === 'frozen_wilderness'
                  ? 10
                  : 14;
            this.weather?.triggerLightning(0.35);
            camera.shake(
              this.levelId === 'supercell_vortex'
                ? 10
                : this.levelId === 'coastal_hurricane' || this.levelId === 'frozen_wilderness'
                  ? 9
                  : 7,
              0.3
            );
            this.structural.applyStormDamage(
              this.construction.placedPieces,
              (this.levelId === 'supercell_vortex'
                ? 22
                : this.levelId === 'coastal_hurricane' || this.levelId === 'frozen_wilderness'
                  ? 20
                  : 16) *
                (this.difficulty?.stormIntensityMultiplier ?? 1),
              simContext
            );
            if (this.levelId === 'desert_sandstorm' && this.player) {
              this.stormPhysics.spawnFallingHazard(
                this.player.x + 84,
                this.player.y - 24,
                'rock'
              );
            } else if (
              (this.levelId === 'coastal_hurricane' || this.levelId === 'supercell_vortex') &&
              this.player
            ) {
              this.stormPhysics.spawnFallingHazard(
                this.player.x + 74,
                this.player.y + 18,
                'debris'
              );
            }
          }
        }
      }
    }
    this.gathering?.update(dt, simContext);

    if (this.levelId === 'flooded_forest' && this.stormPhysics && this.player && this.survival?.isAlive) {
      const depthHere = this.stormPhysics.getFloodDepthAt(
        this.player.x,
        this.player.y,
        this.construction?.placedPieces ?? []
      );
      if (depthHere >= 0.58) {
        this.survival.applyDamage(1.5 * depthHere * dt, 'Floodwater Exposure', {
          player: this.player,
        });
      }
    }

    if (
      (this.levelId === 'mountain_blizzard' || this.levelId === 'frozen_wilderness') &&
      this.survival?.temperatureMode &&
      this.survival.isAlive
    ) {
      if (!this._freezeWarned && this.survival.warmth <= 22) {
        this._freezeWarned = true;
        this._showToast('Freezing! Get near a campfire or inside insulated shelter!');
      } else if (this.survival.warmth >= 55) {
        this._freezeWarned = false;
      }
    }

    if (this.levelId === 'coastal_hurricane' && this.stormPhysics && this.player && this.survival?.isAlive) {
      const coastX = this.world?.dangerCoastX ?? 1660;
      const inSurgeZone =
        this.player.x >= coastX &&
        (this.stormPhysics.floodLevel >= 0.35 || this.storm?.phase === 'active');
      if (inSurgeZone) {
        this.survival.applyDamage(2.4 * dt, 'Coastal Storm Surge', {
          player: this.player,
        });
        if (!this._surgeWarned) {
          this._surgeWarned = true;
          this._showToast('Dangerous coastal storm surge! Retreat inland!');
        }
      } else {
        this._surgeWarned = false;
      }
    }

    if (this.levelSystem) {
      const levelStatus = this.levelSystem.getStatus(
        this.construction?.placedPieces ?? [],
        this.storm?.phase ?? 'preparation',
        this.stormPhysics,
        this.survival,
        this.inventory
      );
      if (levelStatus.newlyCompleted.length > 0 && this.storm?.phase !== 'ended') {
        const doneObj = levelStatus.newlyCompleted[0];
        this._showToast(`Objective Complete: ${doneObj.label}!`);
      }
      if (
        this.storm?.phase === 'ended' &&
        !this._levelCompletionRecorded &&
        (this.survival?.isAlive ?? true)
      ) {
        this._levelCompletionRecorded = true;
        const progRes = context.saveSystem?.completeLevel(this.levelId, {
          health: Math.round(this.survival?.health ?? 100),
          completedCount: levelStatus.completedCount,
          totalCount: levelStatus.totalCount,
        });
        if (progRes?.newlyUnlocked) {
          const nextTitle =
            context.config?.levels?.[progRes.newlyUnlocked]?.label ?? progRes.newlyUnlocked;
          this._showToast(`Campaign Progress Saved — Unlocked ${nextTitle}!`);
        }
      }
    }

    context.audio?.updateAmbience({
      windSpeed: this.weather?.current?.windSpeed ?? 45,
      rainIntensity: this.weather?.current?.rainIntensity ?? 0,
      sheltered: shelterStatus.sheltered,
      active: !loop.isPaused && (this.survival?.isAlive ?? true),
    });

    const lookTarget = {
      x: this.player.x + this.player.vx * 0.16,
      y: this.player.y + this.player.vy * 0.16,
    };
    camera.follow(lookTarget, 7.2, dt);
    camera.update(dt);
  }

  fixedUpdate(fixedDt, context) {
    if (!this.showCrafting) {
      this.entities.fixedUpdate(fixedDt, context);
    }
  }

  render(ctx, _alpha, context) {
    const w = context.scaler?.logicalWidth ?? context.config.logicalWidth;
    const h = context.scaler?.logicalHeight ?? context.config.logicalHeight;
    const palette = context.config.palette;

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, palette.skyTop);
    sky.addColorStop(1, palette.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // World space render pass
    ctx.save();
    context.camera.applyTransform(ctx);

    this.world?.renderGround(ctx, context.camera);
    this._renderShelterInterior(ctx, palette);
    this._renderRelayBeacon(ctx, palette);
    this._renderInteractables(ctx, palette);

    if (this.showDebug && this.player) {
      this._renderDebugColliders(ctx, context.camera);
    }

    this.entities.render(ctx, { ...context, player: this.player });
    this.stormPhysics?.renderWorldEffects(ctx, context.camera);

    if (this.construction?.buildMode) {
      this.construction.renderPreview(ctx, {
        ...context,
        player: this.player,
        colliders: this.colliders,
        worldBounds: this.worldBounds ?? context.config.worldBounds,
      });
    }

    this.gathering?.renderWorldFeedback(ctx);
    this._renderInteractionPrompt(ctx, palette);
    this._renderNearbyRepairPrompt(ctx, palette);

    ctx.restore();

    if (this.weather) {
      const playerScreenPos = this.player
        ? context.camera.worldToScreen(this.player.x, this.player.y)
        : null;
      this.weather.renderClouds(ctx);
      this.weather.renderParticles(ctx);
      this.weather.renderAtmosphere(ctx, w, h, playerScreenPos);
    }

    if (this.stormFlash > 0) {
      ctx.fillStyle = `rgba(186, 218, 255, ${this.stormFlash.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Screen-space HUD, storm countdown, hotbar / build bar, minimap & modals
    this._renderHud(ctx, w, h, palette, context);
    this._renderStormCountdownHud(ctx, w, palette);
    this._renderWeatherWarning(ctx, w, palette);
    if (this.construction?.buildMode) {
      this._renderBuildBar(ctx, w, h, palette, context);
    } else {
      this._renderToolHotbar(ctx, w, h, palette);
    }
    this._renderTopRightPanel(ctx, w, palette, context);

    if (this.showInventory) {
      this._renderInventoryModal(ctx, w, h, palette, context);
    }

    if (this.showCrafting) {
      this._renderCraftingPanel(ctx, w, h, palette, context);
    }

    const anyModalOpen =
      this.showCrafting ||
      this.showInventory ||
      context.loop.isPaused ||
      (this.survival && !this.survival.isAlive) ||
      (this.storm?.phase === 'ended' && !this._victoryDismissed);

    if (!anyModalOpen) {
      context.input.joystick.render(ctx, {
        canInteract: Boolean(this.player?.nearestInteractable),
        isExhausted: Boolean(this.player?.isExhausted),
      });
    }

    if (this.showDebug) {
      this._renderDebugOverlay(ctx, context);
    }

    if (context.loop.isPaused) {
      this._renderPauseOverlay(ctx, w, h, palette, context);
      if (this.settingsModal.isOpen) {
        this.settingsModal.render(ctx, w, h, palette, context.settings, context.input.pointer);
      }
    }

    if (this.survival && !this.survival.isAlive) {
      this._renderGameOverOverlay(ctx, w, h, palette, context);
    } else if (this.storm?.phase === 'ended' && !this._victoryDismissed) {
      this._renderVictoryOverlay(ctx, w, h, palette, context);
    }
  }

  _attemptCraft(recipeId, context) {
    if (!this.crafting) return null;
    const res = this.crafting.craft(recipeId, {
      ...context,
      player: this.player,
      entities: this.entities,
      colliders: this.colliders,
      interactables: this.interactables,
    });
    this._showToast(res.message);
    if (res.ok && this.player) {
      this.gathering?.spawnBurst(this.player.x, this.player.y, '#5cd69c', 8);
    }
    return res;
  }

  _attemptPlacePiece(context) {
    if (!this.construction) return null;
    const res = this.construction.placePiece(
      this.construction.selectedPiece.id,
      this.construction.cursorGrid.gridX,
      this.construction.cursorGrid.gridY,
      this.construction.rotationDeg,
      {
        player: this.player,
        entities: this.entities,
        colliders: this.colliders,
        interactables: this.interactables,
        structural: this.structural,
        worldBounds: this.worldBounds ?? context.config.worldBounds,
      }
    );
    if (res.ok) {
      this._showToast(res.message);
      this.gathering?.spawnBurst(res.piece.x, res.piece.y, '#deb07a', 8);
    } else {
      this._showToast(`Cannot build: ${res.reason}`);
    }
    return res;
  }

  _attemptRepairNearest() {
    if (!this.structural || !this.construction) return null;
    const damaged = this.structural.findNearestDamagedPiece(
      this.construction.placedPieces,
      this.player
    );
    if (!damaged) {
      this._showToast('No damaged shelter component nearby');
      return { ok: false, reason: 'none-nearby' };
    }
    const res = this.structural.repairPiece(damaged, { gathering: this.gathering });
    if (res.ok) {
      this.levelSystem?.recordRepair(1);
    }
    this._showToast(res.message);
    return res;
  }

  _hitRect(lx, ly, rect) {
    return (
      rect &&
      lx >= rect.x &&
      lx <= rect.x + rect.w &&
      ly >= rect.y &&
      ly <= rect.y + rect.h
    );
  }

  _handlePointerClick(lx, ly, context) {
    // 1. Check Top-Right HUD Pills (BAG [I], PAUSE [P]), Survival Quick Actions, Repair, Craft & Build
    if (this._hitRect(lx, ly, this._topBarRects.pause)) {
      context.loop.pause();
      this.storm?.pause();
      return;
    }
    if (this._hitRect(lx, ly, this._topBarRects.bag)) {
      this.showInventory = !this.showInventory;
      if (this.showInventory) {
        this.showCrafting = false;
        this.construction?.toggleBuildMode(false);
      }
      return;
    }

    if (this._hitRect(lx, ly, this._survivalActionRects.eat) && this.survival) {
      const res = this.survival.eatFood(this.player, { gathering: this.gathering });
      this._showToast(res.message);
      return;
    }
    if (this._hitRect(lx, ly, this._survivalActionRects.drink) && this.survival) {
      const res = this.survival.drinkWater(this.player, { gathering: this.gathering });
      this._showToast(res.message);
      return;
    }
    if (this._hitRect(lx, ly, this._survivalActionRects.rest) && this.survival) {
      const resting = this.survival.toggleRest(this.player);
      this._showToast(resting ? 'Resting: Recovering Energy & Health' : 'Stopped Resting');
      return;
    }

    if (this._hitRect(lx, ly, this._repairButtonRect)) {
      this._attemptRepairNearest();
      return;
    }

    if (this._hitRect(lx, ly, this._craftToggleRect)) {
      this.showCrafting = !this.showCrafting;
      if (this.showCrafting && this.construction?.buildMode) {
        this.construction.toggleBuildMode(false);
      }
      return;
    }

    if (this._hitRect(lx, ly, this._buildToggleRect) && this.construction) {
      const active = this.construction.toggleBuildMode();
      if (active) {
        this.showCrafting = false;
        this.construction.aimInFrontOfPlayer(this.player);
        this._showToast('Build Mode: ON');
      } else {
        this._showToast('Build Mode: OFF');
      }
      return;
    }

    // 2. If Inventory modal is open, handle clicks inside it
    if (this.showInventory && this.inventory) {
      if (this._hitRect(lx, ly, this._inventoryHitboxes.closeRect)) {
        this.showInventory = false;
        return;
      }
      if (this._hitRect(lx, ly, this._inventoryHitboxes.eatRect) && this.survival) {
        const res = this.survival.eatFood(this.player, { gathering: this.gathering });
        this._showToast(res.message);
        return;
      }
      if (this._hitRect(lx, ly, this._inventoryHitboxes.drinkRect) && this.survival) {
        const res = this.survival.drinkWater(this.player, { gathering: this.gathering });
        this._showToast(res.message);
        return;
      }
      for (let i = 0; i < this._inventoryHitboxes.toolRects.length; i += 1) {
        if (this._hitRect(lx, ly, this._inventoryHitboxes.toolRects[i])) {
          const tool = this.inventory.tools[i];
          if (tool?.unlocked) {
            this.inventory.equipTool(i);
            this._showToast(`Equipped: ${tool.name}`);
          }
          return;
        }
      }
      return;
    }

    // 3. If Crafting panel is open, handle clicks inside it
    if (this.showCrafting && this.crafting) {
      if (this._hitRect(lx, ly, this._craftingHitboxes.closeRect)) {
        this.showCrafting = false;
        return;
      }

      for (let i = 0; i < this._craftingHitboxes.rowRects.length; i += 1) {
        if (this._hitRect(lx, ly, this._craftingHitboxes.rowRects[i])) {
          this.crafting.selectRecipe(i);
          return;
        }
      }

      if (this._hitRect(lx, ly, this._craftingHitboxes.craftButtonRect)) {
        this._attemptCraft(this.crafting.selectedRecipe.id, context);
        return;
      }
      return;
    }

    // 3. If Build Mode is active, handle Build Bar UI & world grid clicks/taps
    if (this.construction?.buildMode) {
      for (let i = 0; i < this._buildUiHitboxes.pieceRects.length; i += 1) {
        if (this._hitRect(lx, ly, this._buildUiHitboxes.pieceRects[i])) {
          const piece = this.construction.selectPiece(i);
          this._showToast(`Selected: ${piece.name}`);
          return;
        }
      }
      if (this._hitRect(lx, ly, this._buildUiHitboxes.rotateRect)) {
        const deg = this.construction.rotate();
        this._showToast(`Rotated: ${deg}°`);
        return;
      }
      if (this._hitRect(lx, ly, this._buildUiHitboxes.placeRect)) {
        this._attemptPlacePiece(context);
        return;
      }
      if (this._hitRect(lx, ly, this._buildUiHitboxes.exitRect)) {
        this.construction.toggleBuildMode(false);
        this._showToast('Build Mode: OFF');
        return;
      }

      const worldPt = context.camera.screenToWorld(lx, ly);
      this.construction.aimAtWorld(worldPt.x, worldPt.y);
      this._attemptPlacePiece(context);
      return;
    }

    // 4. Check tool hotbar click/tap
    for (let i = 0; i < this._hotbarSlotRects.length; i += 1) {
      if (this._hitRect(lx, ly, this._hotbarSlotRects[i])) {
        const tool = this.inventory?.tools[i];
        if (tool?.unlocked) {
          this.inventory.equipTool(i);
          this._showToast(`Equipped: ${tool.name}`);
        } else if (tool) {
          this._showToast(`Craft ${tool.name} in Crafting [C] first`);
        }
        return;
      }
    }

    // 5. Check click/tap on highlighted in-range interactable or resource node
    const target = this.player?.nearestInteractable;
    if (!target) return;

    const worldPt = context.camera.screenToWorld(lx, ly);
    const clickDist = Math.hypot(worldPt.x - target.x, worldPt.y - target.y);
    if (clickDist <= Math.max(48, (target.interactRadius ?? 24) + 28)) {
      if (target.isResourceNode && this.gathering) {
        this.gathering.tryStartGather(this.player, target);
      } else {
        target.onInteract?.(this.player, {
          ...context,
          inventory: this.inventory,
          gathering: this.gathering,
          showToast: (msg) => this._showToast(msg),
        });
        context.events?.emit('player:interact', {
          player: this.player,
          target,
        });
      }
    }
  }

  _buildInteractables(resourceNodes = [], supplyCaches = []) {
    if (!this.shelterBounds) {
      this.interactables = [...supplyCaches, ...resourceNodes];
      return;
    }

    const b = this.shelterBounds;
    const rc = this.world.rangerCabinBounds;
    const fg = this.world.fuelGarageBounds;
    const rr = this.world.relayRuinsBounds;

    this.interactables = [
      {
        id: 'generator',
        label: 'Generator',
        x: b.x + 110,
        y: b.y + 95,
        interactRadius: 28,
        onInteract: () => {
          this.generatorOverdrive = !this.generatorOverdrive;
          this._showToast(
            this.generatorOverdrive
              ? 'Generator Overdrive: ACTIVE'
              : 'Generator Output: NORMAL'
          );
        },
      },
      {
        id: 'radio',
        label: 'Radio Console',
        x: b.x + 400,
        y: b.y + 78,
        interactRadius: 24,
        onInteract: () => {
          this._showToast('Radio Scan: Severe storm cell moving east');
        },
      },
      {
        id: 'supplies',
        label: 'Supply Depot',
        x: b.x + b.width - 119,
        y: b.y + 93,
        interactRadius: 26,
        onInteract: () => {
          this._showToast('Supply Depot: 14 Rations, 3 Fuel Cells, 2 Medkits');
        },
      },
      {
        id: 'ranger_cache',
        label: 'Ranger Log',
        x: rc.x + 190,
        y: rc.y + 120,
        interactRadius: 18,
        onInteract: () => {
          this._showToast('Ranger Log: NW Pond trails flooded; fuel left at East Garage');
        },
      },
      {
        id: 'fuel_locker',
        label: 'Fuel Locker',
        x: fg.x + 310,
        y: fg.y + 88,
        interactRadius: 20,
        onInteract: () => {
          this._showToast('Fuel Locker: 2 Reserve Diesel Cans Secured');
        },
      },
      {
        id: 'beacon',
        label: 'Storm Beacon',
        x: rr.x + rr.width / 2,
        y: rr.y + rr.height / 2,
        interactRadius: 20,
        onInteract: () => {
          this.beaconActive = !this.beaconActive;
          this._showToast(
            this.beaconActive ? 'Relay Beacon: ONLINE' : 'Relay Beacon: STANDBY'
          );
        },
      },
      ...supplyCaches,
      ...resourceNodes,
    ];
  }

  _applySettings(context) {
    const settings = context.settings;
    if (!settings) return;
    const touchMode = settings.get('touchControls');
    if (touchMode === 'on') {
      context.input?.joystick?.setVisible(true);
    } else if (touchMode === 'off') {
      context.input?.joystick?.setVisible(false);
    }
    if (context.camera) {
      context.camera.shakeEnabled = Boolean(settings.get('cameraShake'));
    }
  }

  _isMobileViewport(context) {
    const cssW = context.scaler?.layout?.cssWidth ?? 1280;
    const touchCount =
      typeof globalThis.navigator !== 'undefined' ? (globalThis.navigator.maxTouchPoints ?? 0) : 0;
    return Boolean(context.input?.joystick?.visible || cssW < 820 || touchCount > 0);
  }

  _showToast(message) {
    this.toastText = message;
    this.toastTimer = 2.6;
  }

  _renderRelayBeacon(ctx, palette) {
    const rr = this.world?.relayRuinsBounds;
    if (!rr) return;
    const bx = rr.x + rr.width / 2;
    const by = rr.y + rr.height / 2;

    ctx.save();
    ctx.fillStyle = '#253344';
    ctx.strokeStyle = '#4e6885';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(bx, by, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = this.beaconActive ? palette.accentCyan : '#4a5a6c';
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(229, 237, 247, 0.55)';
    ctx.font = '600 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RELAY BEACON', bx, by + 32);
    ctx.restore();
  }

  _renderShelterInterior(ctx, palette) {
    const b = this.shelterBounds;
    if (!b) return;

    ctx.fillStyle = palette.shelterFloor;
    ctx.fillRect(b.x, b.y, b.width, b.height);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    for (let x = b.x + 60; x < b.x + b.width; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, b.y);
      ctx.lineTo(x, b.y + b.height);
      ctx.stroke();
    }

    ctx.fillStyle = palette.shelterHull;
    ctx.strokeStyle = palette.shelterTrim;
    ctx.lineWidth = 2;
    for (const col of this.colliders) {
      if (
        col.type === 'rect' &&
        col.x >= b.x &&
        col.y >= b.y &&
        col.x + col.width <= b.x + b.width &&
        col.y + col.height <= b.y + b.height &&
        (col.width === 22 || col.height === 22)
      ) {
        ctx.fillRect(col.x, col.y, col.width, col.height);
        ctx.strokeRect(col.x, col.y, col.width, col.height);
      }
    }

    const genGlow = (this.generatorOverdrive ? 0.34 : 0.2) + Math.sin(this.generatorPhase) * 0.06;
    const rad = ctx.createRadialGradient(b.x + 110, b.y + 95, 8, b.x + 110, b.y + 95, 165);
    rad.addColorStop(0, `rgba(246, 179, 82, ${genGlow.toFixed(2)})`);
    rad.addColorStop(1, 'rgba(246, 179, 82, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(b.x, b.y, 290, 260);

    ctx.fillStyle = '#2b394a';
    ctx.strokeStyle = this.generatorOverdrive ? palette.warmLantern : '#5c7694';
    ctx.lineWidth = 2;
    ctx.fillRect(b.x + 56, b.y + 62, 108, 66);
    ctx.strokeRect(b.x + 56, b.y + 62, 108, 66);
    ctx.fillStyle = palette.warmLantern;
    ctx.fillRect(b.x + 72, b.y + 82, 22, 10);

    ctx.fillStyle = '#253445';
    ctx.strokeStyle = '#58789c';
    ctx.fillRect(b.x + 345, b.y + 52, 110, 52);
    ctx.strokeRect(b.x + 345, b.y + 52, 110, 52);
    ctx.fillStyle = palette.accentCyan;
    ctx.fillRect(b.x + 362, b.y + 68, 28, 10);

    ctx.fillStyle = '#334252';
    ctx.strokeStyle = '#53687e';
    ctx.fillRect(b.x + b.width - 178, b.y + 66, 56, 54);
    ctx.strokeRect(b.x + b.width - 178, b.y + 66, 56, 54);
    ctx.fillRect(b.x + b.width - 114, b.y + 72, 54, 48);
    ctx.strokeRect(b.x + b.width - 114, b.y + 72, 54, 48);

    ctx.fillStyle = 'rgba(229, 237, 247, 0.55)';
    ctx.font = '600 11px Consolas, monospace';
    ctx.fillText('GENERATOR', b.x + 74, b.y + 146);
    ctx.fillText('RADIO CONSOLE', b.x + 354, b.y + 122);
    ctx.fillText('SUPPLIES', b.x + b.width - 152, b.y + 138);
  }

  _renderInteractables(ctx, palette) {
    const active = this.player?.nearestInteractable;
    if (!active) return;

    let ringColor = palette.success;
    if (active.isResourceNode && this.gathering) {
      const status = this.gathering.canGather(active);
      if (status.reason === 'missing-tool' || status.reason === 'tool-broken') {
        ringColor = palette.danger;
      } else if (status.reason === 'depleted') {
        ringColor = palette.textMuted;
      }
    }

    ctx.save();
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(active.x, active.y, (active.interactRadius ?? 20) + 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _renderInteractionPrompt(ctx, palette) {
    const target = this.player?.nearestInteractable;
    if (!target || this.construction?.buildMode) return;
    if (this.gathering?.activeTask?.node === target) return;

    let prompt = target.supplyId
      ? target.looted
        ? `${target.label} (Searched)`
        : `[E] Search ${target.label}`
      : `[E] ${target.label}`;
    let borderColor = target.looted ? palette.textMuted : palette.success;

    if (target.isResourceNode && this.gathering) {
      const check = this.gathering.canGather(target);
      if (check.ok) {
        const verb =
          target.gatherAction === 'chop'
            ? 'Chop'
            : target.gatherAction === 'mine'
              ? 'Mine'
              : target.gatherAction === 'water'
                ? 'Collect'
                : 'Gather';
        prompt = `[E] ${verb} ${target.resourceLabel}`;
      } else if (check.reason === 'tool-broken') {
        prompt = `${target.resourceLabel} (Tool Broken — Repair [C])`;
        borderColor = palette.danger;
      } else if (check.reason === 'missing-tool') {
        prompt = `${target.resourceLabel} (Need ${check.requiredToolName})`;
        borderColor = palette.danger;
      } else if (check.reason === 'depleted') {
        prompt = `${target.resourceLabel} (${Math.ceil(target.respawnTimer)}s)`;
        borderColor = palette.textMuted;
      }
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
    const boxW = ctx.measureText(prompt).width + 20;

    ctx.fillStyle = 'rgba(8, 14, 22, 0.9)';
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(target.x - boxW / 2, target.y - 54, boxW, 24, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.textPrimary;
    ctx.fillText(prompt, target.x, target.y - 38);
    ctx.restore();
  }

  _renderDebugColliders(ctx, camera) {
    ctx.save();
    ctx.strokeStyle = 'rgba(229, 107, 111, 0.72)';
    ctx.lineWidth = 1.5;
    for (const col of this.colliders) {
      if (col.disabled) continue;
      if (col.type === 'circle') {
        if (!camera.isRectVisible(col.x - col.radius, col.y - col.radius, col.radius * 2, col.radius * 2, 32)) {
          continue;
        }
        ctx.beginPath();
        ctx.arc(col.x, col.y, col.radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        if (!camera.isRectVisible(col.x, col.y, col.width, col.height, 32)) {
          continue;
        }
        ctx.strokeRect(col.x, col.y, col.width, col.height);
      }
    }

    ctx.strokeStyle = '#5cd69c';
    ctx.beginPath();
    ctx.arc(this.player.x, this.player.y, this.player.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(110, 198, 255, 0.4)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(this.player.x, this.player.y, this.player.interactionRange, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _renderHud(ctx, w, h, palette, context) {
    const player = this.player;
    const zoneName = this.world && player ? this.world.getZoneAt(player.x, player.y) : 'Wilderness';
    const diffLabel = this.difficulty?.label ?? 'HARD';

    ctx.save();

    // Top-left vitals, survival actions & 8-resource bag panel
    ctx.fillStyle = 'rgba(10, 16, 26, 0.85)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(18, 18, 372, 262, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.accentCyan;
    ctx.font = '600 11.5px Consolas, monospace';
    ctx.fillText(`${diffLabel} // ${zoneName.toUpperCase()}`, 32, 38);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
    const stateLabel = this.survival?.isResting
      ? 'RESTING'
      : player
        ? `${player.animState.toUpperCase()}${player.isWading ? ' (WADING)' : ''}`
        : '--';
    ctx.fillText(`FPS: ${context.loop.fps || '--'}  |  ${stateLabel}`, 32, 57);

    // 5 Survival Stat Bars (Health, Hunger, Thirst, Energy, Stamina)
    const bars = [
      {
        label: 'HEALTH',
        val: this.survival?.health ?? 100,
        max: this.survival?.maxHealth ?? 100,
        color: '#e56b6f',
      },
      {
        label: 'HUNGER',
        val: this.survival?.hunger ?? 100,
        max: this.survival?.maxHunger ?? 100,
        color: '#e69b50',
      },
      {
        label: 'THIRST',
        val: this.survival?.thirst ?? 100,
        max: this.survival?.maxThirst ?? 100,
        color: '#6ec6ff',
      },
      {
        label: 'ENERGY',
        val: this.survival?.energy ?? 100,
        max: this.survival?.maxEnergy ?? 100,
        color: '#b894f6',
      },
      {
        label: 'STAMINA',
        val: player?.stamina ?? 100,
        max: player?.maxStamina ?? 100,
        color: player?.isExhausted ? palette.danger : palette.success,
      },
    ];

    bars.forEach((b, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = 32 + col * 172;
      const by = 68 + row * 28;
      const bw = i === 4 ? 344 : 162;
      const pct = Math.max(0, Math.min(1, b.val / Math.max(1, b.max)));

      ctx.fillStyle = palette.textMuted;
      ctx.font = '600 10px Consolas, monospace';
      ctx.fillText(`${b.label} ${Math.round(b.val)}%`, bx, by + 9);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.beginPath();
      ctx.roundRect(bx, by + 13, bw, 7, 3);
      ctx.fill();

      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.roundRect(bx, by + 13, Math.max(0, bw * pct), 7, 3);
      ctx.fill();
    });

    // Clickable / tappable Eat [H], Drink [J], Rest [K] buttons
    const btnY = 156;
    const btnW = 108;
    const btnH = 26;
    const eatRect = { x: 32, y: btnY, w: btnW, h: btnH };
    const drinkRect = { x: 150, y: btnY, w: btnW, h: btnH };
    const restRect = { x: 268, y: btnY, w: btnW, h: btnH };
    this._survivalActionRects = { eat: eatRect, drink: drinkRect, rest: restRect };

    this._renderMiniActionPill(ctx, eatRect, `EAT [H] (${this.inventory?.getCount('berries') ?? 0})`, '#e06377', false);
    this._renderMiniActionPill(ctx, drinkRect, `DRINK [J] (${this.inventory?.getCount('water') ?? 0})`, '#6ec6ff', false);
    this._renderMiniActionPill(ctx, restRect, this.survival?.isResting ? 'RESTING...' : 'REST [K]', '#b894f6', Boolean(this.survival?.isResting));

    // Resource inventory grid (3 cols x 3 rows)
    if (this.inventory) {
      const keys = Object.keys(context.config.resourceMeta);
      ctx.font = '600 11px Consolas, monospace';
      keys.forEach((key, idx) => {
        const meta = context.config.resourceMeta[key];
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        const rx = 32 + col * 114;
        const ry = 205 + row * 22;

        ctx.fillStyle = meta.color;
        ctx.beginPath();
        ctx.arc(rx + 4, ry - 4, 3.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = palette.textPrimary;
        ctx.fillText(`${meta.label}: ${this.inventory.getCount(key)}`, rx + 13, ry);
      });
    }

    // Toast banner (above hotbar so it never overlaps the top-center Storm Countdown HUD)
    if (this.toastTimer > 0 && this.toastText) {
      const alpha = Math.min(1, this.toastTimer * 1.5);
      ctx.globalAlpha = alpha;
      ctx.font = '600 13.5px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(this.toastText).width + 36;
      const ty = h - 154;
      ctx.fillStyle = 'rgba(12, 20, 34, 0.92)';
      ctx.strokeStyle = palette.accentCyan;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(w / 2 - tw / 2, ty, tw, 34, 7);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = palette.textPrimary;
      ctx.fillText(this.toastText, w / 2, ty + 22);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }

    // Bottom controls bar (respects showControlsHint setting)
    if (context.settings?.get('showControlsHint') !== false) {
      ctx.fillStyle = 'rgba(10, 16, 26, 0.74)';
      ctx.beginPath();
      ctx.roundRect(18, h - 46, w - 36, 30, 6);
      ctx.fill();

      ctx.fillStyle = palette.textMuted;
      ctx.font = '400 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(
        this.construction?.buildMode
          ? 'Build: 1-5 Piece   |   Q / R-Click: Rotate   |   Click / Space: Place   |   F: Repair   |   B: Exit'
          : 'WASD: Move   |   E: Gather/Interact   |   C: Craft   |   B: Build   |   I: Bag   |   H/J/K: Eat/Drink/Rest   |   P: Pause',
        32,
        h - 26
      );
    }

    ctx.restore();
  }

  _renderStormCountdownHud(ctx, w, palette) {
    if (!this.storm) return;
    const isPortrait = w < 960;
    const cardW = isPortrait ? Math.min(340, w - 28) : 340;
    const cardH = 66;
    const x = w / 2 - cardW / 2;
    const y = isPortrait ? 288 : 16;

    const stage = this.storm.currentStage;
    const isStorm = this.storm.phase === 'active';
    const isUrgent =
      this.storm.phase === 'preparation' &&
      this.storm.remainingSeconds <= this.storm.finalWarningSeconds;

    const accent =
      isStorm || isUrgent || stage.id === 'squall_warning'
        ? palette.danger
        : stage.id === 'rising_winds'
          ? palette.warmLantern
          : palette.accentCyan;

    const shelterStatus = this.storm.isPlayerSheltered(
      this.player,
      this.shelterBounds,
      this.construction?.placedPieces ?? []
    );

    ctx.save();
    ctx.fillStyle = 'rgba(8, 14, 22, 0.88)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 8);
    ctx.fill();
    ctx.stroke();

    // Stage title (top-left) & shelter exposure badge (top-right)
    ctx.fillStyle = accent;
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText(stage.label, x + 14, y + 20);

    ctx.textAlign = 'right';
    ctx.fillStyle = shelterStatus.sheltered ? palette.success : palette.warmLantern;
    ctx.fillText(
      shelterStatus.sheltered ? `SHELTERED (${shelterStatus.source})` : 'EXPOSED',
      x + cardW - 14,
      y + 20
    );
    ctx.textAlign = 'left';

    // Countdown timer readout
    const timeText =
      this.storm.phase === 'preparation'
        ? StormSystem.formatTime(this.storm.remainingSeconds)
        : this.storm.phase === 'active'
          ? StormSystem.formatTime(this.storm.stormRemainingSeconds)
          : 'CLEARED';

    ctx.fillStyle = isUrgent || isStorm ? palette.danger : palette.textPrimary;
    ctx.font = '700 22px Consolas, monospace';
    ctx.fillText(timeText, x + 14, y + 46);

    ctx.fillStyle = palette.textMuted;
    ctx.font = '500 11.5px "Segoe UI", system-ui, sans-serif';
    const weatherStats = this.weather?.getStats();
    const statusLine = weatherStats
      ? `${weatherStats.conditionLabel} • Wind ${weatherStats.windSpeed} ${weatherStats.windDirection}`
      : (this.storm.phase === 'preparation' ? 'until storm impact' : 'storm duration left');
    ctx.fillText(statusLine, x + 90, y + 44);

    // Progress bar
    const ratio =
      this.storm.phase === 'preparation'
        ? this.storm.preparationRatio
        : this.storm.phase === 'active'
          ? this.storm.stormRemainingSeconds / this.storm.stormDuration
          : 1;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(x + 14, y + 54, cardW - 28, 5);
    ctx.fillStyle = accent;
    ctx.fillRect(x + 14, y + 54, Math.max(0, (cardW - 28) * ratio), 5);

    ctx.restore();
  }

  _renderWeatherWarning(ctx, w, palette) {
    const warn = this.storm?.activeWarning;
    if (!warn) return;

    const alpha = Math.min(1, warn.timer * 1.4);
    const border =
      warn.severity === 'critical'
        ? palette.danger
        : warn.severity === 'warn'
          ? palette.warmLantern
          : palette.accentCyan;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '600 12.5px "Segoe UI", system-ui, sans-serif';
    const boxW = Math.max(320, Math.min(w - 28, ctx.measureText(warn.message).width + 44));
    const x = w / 2 - boxW / 2;
    const y = w < 960 ? 362 : 90;

    ctx.fillStyle = 'rgba(10, 16, 26, 0.92)';
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, boxW, 44, 7);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = border;
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText(warn.title, w / 2, y + 17);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '500 12.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(warn.message, w / 2, y + 35);
    ctx.restore();
  }

  _renderNearbyRepairPrompt(ctx, palette) {
    if (!this.structural || !this.construction || !this.player) return;
    const damaged = this.structural.findNearestDamagedPiece(
      this.construction.placedPieces,
      this.player
    );
    if (!damaged) return;

    const cost = this.structural.getRepairCost(damaged);
    const costStr = Object.entries(cost)
      .map(([k, v]) => `${v} ${k.replace('wooden_', '')}`)
      .join(', ');
    const canAfford = this.inventory.hasResources(cost);
    const label = `[F] Repair (${costStr})${damaged.isUnstable ? ' • UNSTABLE' : ''}`;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '600 11.5px "Segoe UI", system-ui, sans-serif';
    const bw = ctx.measureText(label).width + 18;
    const px = damaged.x;
    const py = damaged.y - 30;

    ctx.fillStyle = 'rgba(8, 14, 22, 0.9)';
    ctx.strokeStyle = canAfford ? palette.warmLantern : palette.danger;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(px - bw / 2, py - 16, bw, 22, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.textPrimary;
    ctx.fillText(label, px, py - 1);
    ctx.restore();
  }

  _renderToolHotbar(ctx, w, h, palette) {
    if (!this.inventory) return;
    const tools = this.inventory.tools;
    const compact = w < 900;
    const baseSlotW = compact ? 84 : 110;
    const baseActionW = compact ? 74 : 96;
    const baseGap = compact ? 5 : 8;
    const rawW = tools.length * baseSlotW + baseActionW * 2 + (tools.length + 1) * baseGap;
    const fitScale = rawW > w - 16 ? (w - 16) / rawW : 1;
    const slotW = Math.floor(baseSlotW * fitScale);
    const slotH = 50;
    const actionBtnW = Math.floor(baseActionW * fitScale);
    const gap = Math.max(3, Math.floor(baseGap * fitScale));
    const totalW = tools.length * slotW + actionBtnW * 2 + (tools.length + 1) * gap;
    const startX = (w - totalW) / 2;
    const y = h - 106;

    this._hotbarSlotRects = [];
    ctx.save();
    tools.forEach((tool, idx) => {
      const x = startX + idx * (slotW + gap);
      const active = idx === this.inventory.equippedIndex;
      const locked = !tool.unlocked;
      this._hotbarSlotRects.push({ x, y, w: slotW, h: slotH });

      ctx.fillStyle = locked
        ? 'rgba(10, 16, 26, 0.48)'
        : active
          ? 'rgba(34, 62, 92, 0.92)'
          : 'rgba(10, 16, 26, 0.84)';
      ctx.strokeStyle = active
        ? palette.accentCyan
        : locked
          ? 'rgba(142, 165, 192, 0.18)'
          : 'rgba(142, 165, 192, 0.35)';
      ctx.lineWidth = active ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(x, y, slotW, slotH, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = active ? palette.accentCyan : palette.textMuted;
      ctx.font = '700 11px Consolas, monospace';
      ctx.fillText(`[${tool.key}]`, x + 8, y + 16);

      ctx.fillStyle = locked ? 'rgba(142, 165, 192, 0.5)' : palette.textPrimary;
      ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(locked ? `${tool.name} *` : tool.name, x + 8, y + 33, slotW - 14);

      if (!locked && Number.isFinite(tool.maxDurability)) {
        const pct = Math.max(0, Math.min(1, tool.durability / tool.maxDurability));
        ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.fillRect(x + 8, y + 40, slotW - 16, 4);
        ctx.fillStyle =
          pct <= 0.2 ? palette.danger : pct <= 0.5 ? palette.warmLantern : palette.success;
        ctx.fillRect(x + 8, y + 40, (slotW - 16) * pct, 4);
      }
    });

    // Clickable CRAFT [C] and BUILD [B] buttons
    const cx = startX + tools.length * (slotW + gap);
    this._craftToggleRect = { x: cx, y, w: actionBtnW, h: slotH };
    this._renderModeButton(ctx, this._craftToggleRect, '[C]', 'CRAFT', {
      active: this.showCrafting,
      border: this.showCrafting ? palette.success : palette.warmLantern,
      badge: palette.warmLantern,
      palette,
    });

    const bx = cx + actionBtnW + gap;
    this._buildToggleRect = { x: bx, y, w: actionBtnW, h: slotH };
    this._renderModeButton(ctx, this._buildToggleRect, '[B]', 'BUILD', {
      active: Boolean(this.construction?.buildMode),
      border: palette.accentCyan,
      badge: palette.accentCyan,
      palette,
    });

    ctx.restore();
  }

  _renderBuildBar(ctx, w, h, palette, context) {
    const con = this.construction;
    const pieces = con.pieces;
    const compact = w < 900;
    const baseSlotW = compact ? 72 : 92;
    const baseActW = compact ? 60 : 72;
    const baseGap = compact ? 4 : 6;
    const rawW = pieces.length * baseSlotW + baseActW * 3 + (pieces.length + 2) * baseGap;
    const fitScale = rawW > w - 16 ? (w - 16) / rawW : 1;
    const slotW = Math.floor(baseSlotW * fitScale);
    const slotH = 54;
    const actW = Math.floor(baseActW * fitScale);
    const gap = Math.max(2, Math.floor(baseGap * fitScale));
    const totalW = pieces.length * slotW + actW * 3 + (pieces.length + 2) * gap;
    const startX = (w - totalW) / 2;
    const y = h - 110;

    this._buildUiHitboxes.pieceRects = [];
    ctx.save();

    pieces.forEach((piece, idx) => {
      const x = startX + idx * (slotW + gap);
      const selected = idx === con.selectedIndex;
      const affordable = this.inventory.hasResources(piece.cost);
      this._buildUiHitboxes.pieceRects.push({ x, y, w: slotW, h: slotH });

      ctx.fillStyle = selected ? 'rgba(34, 62, 92, 0.94)' : 'rgba(10, 16, 26, 0.88)';
      ctx.strokeStyle = selected
        ? palette.accentCyan
        : affordable
          ? 'rgba(92, 214, 156, 0.45)'
          : 'rgba(229, 107, 111, 0.4)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(x, y, slotW, slotH, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = selected ? palette.accentCyan : palette.textMuted;
      ctx.font = '700 10.5px Consolas, monospace';
      ctx.fillText(`[${piece.key}]`, x + 8, y + 15);

      ctx.fillStyle = palette.textPrimary;
      ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(piece.name, x + 8, y + 32, slotW - 12);

      // Compact cost summary
      const costStr = Object.entries(piece.cost)
        .map(([k, v]) => {
          const short = context.config.resourceMeta[k]?.label?.slice(0, 3) ?? k;
          return `${v}${short}`;
        })
        .join(' ');
      ctx.fillStyle = affordable ? palette.success : palette.danger;
      ctx.font = '600 10.5px Consolas, monospace';
      ctx.fillText(costStr, x + 8, y + 47);
    });

    const btnStart = startX + pieces.length * (slotW + gap);
    const rotateRect = { x: btnStart, y, w: actW, h: slotH };
    const placeRect = { x: btnStart + actW + gap, y, w: actW, h: slotH };
    const exitRect = { x: btnStart + (actW + gap) * 2, y, w: actW, h: slotH };

    this._buildUiHitboxes.rotateRect = rotateRect;
    this._buildUiHitboxes.placeRect = placeRect;
    this._buildUiHitboxes.exitRect = exitRect;
    this._buildToggleRect = exitRect;
    this._craftToggleRect = null;

    this._renderModeButton(ctx, rotateRect, '[Q]', `ROT ${con.rotationDeg}°`, {
      active: false,
      border: palette.warmLantern,
      badge: palette.warmLantern,
      palette,
    });
    this._renderModeButton(ctx, placeRect, '[SPC]', 'PLACE', {
      active: true,
      border: palette.success,
      badge: palette.success,
      palette,
    });
    this._renderModeButton(ctx, exitRect, '[B]', 'EXIT', {
      active: false,
      border: palette.danger,
      badge: palette.danger,
      palette,
    });

    ctx.restore();
  }

  _renderModeButton(ctx, rect, keyLabel, title, { active, border, badge, palette }) {
    ctx.fillStyle = active ? 'rgba(34, 72, 62, 0.92)' : 'rgba(16, 28, 44, 0.9)';
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 7);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = badge;
    ctx.font = '700 10.5px Consolas, monospace';
    ctx.fillText(keyLabel, rect.x + rect.w / 2, rect.y + 18);
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 12.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(title, rect.x + rect.w / 2, rect.y + 38);
    ctx.textAlign = 'left';
  }

  _renderCraftingPanel(ctx, w, h, palette, context) {
    if (!this.crafting) return;
    const panelW = Math.min(760, w - 24);
    const panelH = 440;
    const px = (w - panelW) / 2;
    const py = (h - panelH) / 2 - 18;

    this._craftingHitboxes.rowRects = [];

    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 14, 0.62)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(11, 18, 30, 0.96)';
    ctx.strokeStyle = palette.accentCyan;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(px, py, panelW, panelH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.accentCyan;
    ctx.font = '700 15px Consolas, monospace';
    ctx.fillText('WORKBENCH // CRAFTING & TOOLS', px + 24, py + 32);

    const closeRect = { x: px + panelW - 44, y: py + 14, w: 28, h: 26 };
    this._craftingHitboxes.closeRect = closeRect;
    ctx.fillStyle = 'rgba(229, 107, 111, 0.16)';
    ctx.strokeStyle = palette.danger;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(closeRect.x, closeRect.y, closeRect.w, closeRect.h, 5);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 13px Consolas, monospace';
    ctx.fillText('X', closeRect.x + closeRect.w / 2, closeRect.y + 18);
    ctx.textAlign = 'left';

    const listX = px + 20;
    const listY = py + 54;
    const rowW = 290;
    const rowH = 46;

    this.crafting.recipes.forEach((recipe, idx) => {
      const ry = listY + idx * (rowH + 6);
      const selected = idx === this.crafting.selectedIndex;
      const craftable = this.crafting.canCraft(recipe.id);
      this._craftingHitboxes.rowRects.push({ x: listX, y: ry, w: rowW, h: rowH });

      ctx.fillStyle = selected
        ? 'rgba(34, 62, 92, 0.95)'
        : 'rgba(16, 26, 40, 0.85)';
      ctx.strokeStyle = selected
        ? palette.accentCyan
        : craftable
          ? 'rgba(92, 214, 156, 0.35)'
          : 'rgba(142, 165, 192, 0.2)';
      ctx.lineWidth = selected ? 1.8 : 1;
      ctx.beginPath();
      ctx.roundRect(listX, ry, rowW, rowH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.textPrimary;
      ctx.font = '600 13.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(recipe.name, listX + 12, ry + 20);

      ctx.fillStyle = craftable ? palette.success : palette.danger;
      ctx.font = '600 10.5px Consolas, monospace';
      ctx.fillText(
        `${recipe.category} • ${craftable ? 'READY' : 'NEED MATS'}`,
        listX + 12,
        ry + 36
      );
    });

    const detX = px + 330;
    const detY = py + 54;
    const detW = panelW - 350;
    const detH = panelH - 76;

    ctx.fillStyle = 'rgba(14, 22, 34, 0.9)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(detX, detY, detW, detH, 8);
    ctx.fill();
    ctx.stroke();

    const sel = this.crafting.selectedRecipe;
    const canCraftSel = this.crafting.canCraft(sel.id);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 20px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(sel.name, detX + 20, detY + 34);

    ctx.fillStyle = palette.accentCyan;
    ctx.font = '600 12px Consolas, monospace';
    ctx.fillText(`${sel.category}  |  ${sel.outputLabel}`, detX + 20, detY + 56);

    ctx.fillStyle = palette.textMuted;
    ctx.font = '400 13.5px "Segoe UI", system-ui, sans-serif';
    this._drawWrappedText(ctx, sel.description, detX + 20, detY + 84, detW - 40, 19);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 12px Consolas, monospace';
    ctx.fillText('REQUIRED MATERIALS', detX + 20, detY + 148);

    const ingEntries = Object.entries(sel.ingredients);
    ingEntries.forEach(([matKey, needed], i) => {
      const meta = context.config.resourceMeta[matKey] ?? { label: matKey, color: '#eaf2fb' };
      const have = this.inventory.getCount(matKey);
      const ok = have >= needed;
      const iy = detY + 174 + i * 26;

      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.arc(detX + 26, iy - 4, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = palette.textPrimary;
      ctx.font = '500 13.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(meta.label, detX + 40, iy);

      ctx.fillStyle = ok ? palette.success : palette.danger;
      ctx.font = '700 13px Consolas, monospace';
      ctx.fillText(`${have} / ${needed}`, detX + detW - 95, iy);
    });

    const statusY = detY + 278;
    ctx.fillStyle = canCraftSel ? palette.success : palette.danger;
    ctx.font = '600 12.5px Consolas, monospace';
    ctx.fillText(
      canCraftSel ? 'STATUS: READY TO CRAFT' : 'STATUS: INSUFFICIENT MATERIALS',
      detX + 20,
      statusY
    );

    if (this.crafting.lastFeedback) {
      ctx.fillStyle = this.crafting.lastFeedbackOk ? palette.success : palette.danger;
      ctx.font = '500 12px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(this.crafting.lastFeedback, detX + 20, statusY + 22);
    }

    const craftBtn = { x: detX + 20, y: detY + detH - 56, w: detW - 40, h: 40 };
    this._craftingHitboxes.craftButtonRect = craftBtn;

    ctx.fillStyle = canCraftSel ? '#235943' : 'rgba(52, 62, 76, 0.55)';
    ctx.strokeStyle = canCraftSel ? palette.success : 'rgba(142, 165, 192, 0.3)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(craftBtn.x, craftBtn.y, craftBtn.w, craftBtn.h, 7);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = canCraftSel ? '#ffffff' : palette.textMuted;
    ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      canCraftSel ? `CRAFT ${sel.name.toUpperCase()} [ENTER]` : 'INSUFFICIENT MATERIALS',
      craftBtn.x + craftBtn.w / 2,
      craftBtn.y + 25
    );

    ctx.restore();
  }

  _drawWrappedText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = String(text).split(' ');
    let line = '';
    let cy = y;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, cy);
        line = word;
        cy += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, x, cy);
    }
  }

  _renderTopRightPanel(ctx, w, palette, context) {
    if (!this.world || !this.player) return;

    const mapW = 176;
    const mapH = 114;
    const mx = w - mapW - 18;
    const pointer = context.input?.pointer;

    ctx.save();

    // Quick-access BAG [I] and PAUSE [P] buttons at top-right (desktop & mobile friendly)
    const bagRect = { x: mx, y: 18, w: 84, h: 28 };
    const pauseRect = { x: mx + 92, y: 18, w: 84, h: 28 };
    this._topBarRects = { bag: bagRect, pause: pauseRect };

    this._renderMiniActionPill(
      ctx,
      bagRect,
      'BAG [I]',
      palette.accentCyan,
      this.showInventory || (pointer?.inside && this._hitRect(pointer.x, pointer.y, bagRect))
    );
    this._renderMiniActionPill(
      ctx,
      pauseRect,
      'PAUSE [P]',
      palette.warmLantern,
      context.loop.isPaused || (pointer?.inside && this._hitRect(pointer.x, pointer.y, pauseRect))
    );

    let nextY = 54;
    if (context.settings?.get('showMinimap') !== false) {
      const my = nextY;
      const sx = mapW / this.world.width;
      const sy = mapH / this.world.height;

      ctx.fillStyle = 'rgba(8, 14, 22, 0.86)';
      ctx.strokeStyle = 'rgba(110, 198, 255, 0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(mx, my, mapW, mapH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(42, 114, 156, 0.72)';
      for (const p of this.world.ponds) {
        ctx.beginPath();
        ctx.ellipse(mx + p.x * sx, my + p.y * sy, p.rx * sx, p.ry * sy, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      const buildings = [
        { rect: this.world.shelterBounds, color: '#4f7396' },
        { rect: this.world.highGroundBounds, color: 'rgba(92, 126, 94, 0.5)' },
        { rect: this.world.buildSiteBounds, color: '#3b6b54' },
        { rect: this.world.rangerCabinBounds, color: '#705540' },
        { rect: this.world.fuelGarageBounds, color: '#586e85' },
        { rect: this.world.relayRuinsBounds, color: '#4d6175' },
        { rect: this.world.outpostBounds, color: '#705840' },
        { rect: this.world.caravanBounds, color: '#6b533b' },
        { rect: this.world.cisternBounds, color: '#5e4c38' },
        { rect: this.world.boathouseBounds, color: '#465d75' },
        { rect: this.world.cottageBounds, color: '#52687d' },
        { rect: this.world.storeBounds, color: '#4e6378' },
        { rect: this.world.lighthouseBounds, color: '#5f7387' },
        { rect: this.world.northCabinBounds, color: '#6b533b' },
        { rect: this.world.eastCabinBounds, color: '#6b533b' },
        { rect: this.world.southCabinBounds, color: '#6b533b' },
        { rect: this.world.northRelayBounds, color: '#4d6175' },
        { rect: this.world.eastBunkerBounds, color: '#4d6175' },
        { rect: this.world.southTowerBounds, color: '#4d6175' },
        { rect: this.world.westShedBounds, color: '#4d6175' },
      ];
      if (this.world.oceanStartX) {
        ctx.fillStyle = 'rgba(20, 74, 110, 0.78)';
        ctx.fillRect(
          mx + this.world.oceanStartX * sx,
          my,
          Math.max(4, (this.world.width - this.world.oceanStartX) * sx),
          mapH
        );
      }
      if (Array.isArray(this.world.strikeZones)) {
        ctx.fillStyle = 'rgba(110, 198, 255, 0.34)';
        for (const sz of this.world.strikeZones) {
          ctx.beginPath();
          ctx.arc(mx + sz.x * sx, my + sz.y * sy, Math.max(3, sz.radius * sx), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (const b of buildings) {
        if (!b.rect) continue;
        ctx.fillStyle = b.color;
        ctx.fillRect(
          mx + b.rect.x * sx,
          my + b.rect.y * sy,
          Math.max(3, b.rect.width * sx),
          Math.max(3, b.rect.height * sy)
        );
      }

      if (this.supplyCaches.length > 0) {
        ctx.fillStyle = '#f6b352';
        for (const sc of this.supplyCaches) {
          if (sc.looted) continue;
          ctx.beginPath();
          ctx.arc(mx + sc.x * sx, my + sc.y * sy, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const cam = context.camera;
      ctx.strokeStyle = 'rgba(234, 242, 251, 0.36)';
      ctx.lineWidth = 1;
      ctx.strokeRect(
        mx + cam.x * sx,
        my + cam.y * sy,
        (cam.viewportWidth / cam.zoom) * sx,
        (cam.viewportHeight / cam.zoom) * sy
      );

      ctx.fillStyle = palette.warmLantern;
      ctx.beginPath();
      ctx.arc(mx + this.player.x * sx, my + this.player.y * sy, 3.2, 0, Math.PI * 2);
      ctx.fill();

      nextY += mapH + 10;
    }

    // Shelter structural integrity badge & quick Repair button
    if (this.structural && this.construction?.placedPieces.length > 0) {
      const summary = this.structural.getSummary(this.construction.placedPieces);
      const syCard = nextY;

      ctx.fillStyle = 'rgba(8, 14, 22, 0.86)';
      ctx.strokeStyle =
        summary.unstableCount > 0 ? palette.danger : 'rgba(110, 198, 255, 0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(mx, syCard, mapW, 56, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.accentCyan;
      ctx.font = '700 10.5px Consolas, monospace';
      ctx.fillText(`SHELTER HP: ${summary.averageHealthPct}%`, mx + 10, syCard + 18);

      ctx.fillStyle = palette.textPrimary;
      ctx.fillText(`STORM RES: ${summary.averageResistancePct}%`, mx + 10, syCard + 34);

      ctx.fillStyle = summary.unstableCount > 0 ? palette.danger : palette.success;
      const leakTxt = this.stormPhysics?.activeLeaks.length
        ? ` • LEAKS:${this.stormPhysics.activeLeaks.length}`
        : '';
      ctx.fillText(
        summary.unstableCount > 0
          ? `UNSTABLE: ${summary.unstableCount}${leakTxt}`
          : `STABLE (${summary.totalPieces})${leakTxt}`,
        mx + 10,
        syCard + 49
      );

      if (summary.damagedCount > 0) {
        const repBtn = { x: mx, y: syCard + 62, w: mapW, h: 30 };
        this._repairButtonRect = repBtn;
        ctx.fillStyle = 'rgba(42, 62, 46, 0.9)';
        ctx.strokeStyle = palette.warmLantern;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.roundRect(repBtn.x, repBtn.y, repBtn.w, repBtn.h, 6);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = palette.textPrimary;
        ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillText('REPAIR NEARBY [F]', repBtn.x + repBtn.w / 2, repBtn.y + 19);
        ctx.textAlign = 'left';
      } else {
        this._repairButtonRect = null;
      }
      nextY += summary.damagedCount > 0 ? 100 : 64;
    } else {
      this._repairButtonRect = null;
    }

    if (this.levelSystem) {
      this._renderLevelObjectivesCard(ctx, mx, nextY, mapW, palette);
    }

    ctx.restore();
  }

  _renderLevelObjectivesCard(ctx, x, y, width, palette) {
    const status = this.levelSystem.getStatus(
      this.construction?.placedPieces ?? [],
      this.storm?.phase ?? 'preparation',
      this.stormPhysics,
      this.survival,
      this.inventory
    );
    const isFlooded = this.levelId === 'flooded_forest';
    const isBlizzard = this.levelId === 'mountain_blizzard';
    const isSandstorm = this.levelId === 'desert_sandstorm';
    const isHurricane = this.levelId === 'coastal_hurricane';
    const isLightning = this.levelId === 'lightning_valley';
    const isFrozen = this.levelId === 'frozen_wilderness';
    const isSupercell = this.levelId === 'supercell_vortex';
    const waterStage =
      (isFlooded || isHurricane) && this.stormPhysics ? this.stormPhysics.getWaterLevelStage() : null;
    const hasMeter =
      Boolean(waterStage) ||
      ((isBlizzard || isSandstorm || isFrozen) && Boolean(this.survival)) ||
      ((isLightning || isSupercell) && Boolean(this.stormPhysics));
    const extraH = hasMeter ? 26 : 0;
    const cardH = 30 + status.objectives.length * 30 + extraH;

    ctx.fillStyle = 'rgba(8, 14, 22, 0.86)';
    ctx.strokeStyle = status.allComplete ? palette.success : 'rgba(246, 179, 82, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x, y, width, cardH, 7);
    ctx.fill();
    ctx.stroke();

    const lvlTag = isSupercell
      ? 'LVL 8'
      : isFrozen
        ? 'LVL 7'
        : isLightning
          ? 'LVL 6'
          : isHurricane
            ? 'LVL 5'
            : isSandstorm
              ? 'LVL 4'
              : isBlizzard
                ? 'LVL 3'
                : isFlooded
                  ? 'LVL 2'
                  : 'LVL 1';
    ctx.fillStyle = palette.warmLantern;
    ctx.font = '700 10.5px Consolas, monospace';
    ctx.fillText(
      `${lvlTag} OBJECTIVES (${status.completedCount}/${status.totalCount})`,
      x + 10,
      y + 18,
      width - 16
    );

    let objStartY = y + 36;
    if (waterStage) {
      const stats = this.weather?.getStats();
      ctx.fillStyle = waterStage.pct >= 65 ? palette.danger : palette.accentCyan;
      ctx.font = '700 10px Consolas, monospace';
      ctx.fillText(
        isHurricane
          ? `SURGE +${waterStage.depthMeters.toFixed(2)}m • WIND ${stats?.windSpeed ?? 0}`
          : `WATER: ${waterStage.depthMeters.toFixed(2)}m (${waterStage.label})`,
        x + 10,
        y + 34,
        width - 18
      );
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.fillRect(x + 10, y + 40, width - 20, 5);
      ctx.fillStyle = waterStage.pct >= 65 ? palette.danger : palette.accentCyan;
      ctx.fillRect(x + 10, y + 40, Math.max(2, ((width - 20) * waterStage.pct) / 100), 5);
      objStartY += extraH;
    } else if ((isBlizzard || isFrozen) && this.survival) {
      const warmPct = Math.round(this.survival.warmth);
      ctx.fillStyle = warmPct <= 25 ? palette.danger : '#73c8ff';
      ctx.font = '700 10px Consolas, monospace';
      ctx.fillText(
        `CHILL ${this.survival.windChillC}°C • WARMTH ${warmPct}%`,
        x + 10,
        y + 34,
        width - 18
      );
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.fillRect(x + 10, y + 40, width - 20, 5);
      ctx.fillStyle = warmPct <= 25 ? palette.danger : warmPct >= 60 ? palette.warmLantern : palette.accentCyan;
      ctx.fillRect(x + 10, y + 40, Math.max(2, ((width - 20) * warmPct) / 100), 5);
      objStartY += extraH;
    } else if (isSandstorm && this.survival) {
      const heat = Math.round(this.survival.heatC);
      const waterCount = this.inventory?.getCount('water') ?? 0;
      const thirstPct = Math.round(this.survival.thirst);
      ctx.fillStyle = heat >= 48 ? palette.danger : palette.warmLantern;
      ctx.font = '700 10px Consolas, monospace';
      ctx.fillText(
        `HEAT ${heat}°C • WATER ${waterCount} (${thirstPct}%)`,
        x + 10,
        y + 34,
        width - 18
      );
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.fillRect(x + 10, y + 40, width - 20, 5);
      ctx.fillStyle = status.shelter.complete ? palette.success : palette.warmLantern;
      ctx.fillRect(x + 10, y + 40, Math.max(2, ((width - 20) * Math.min(100, thirstPct)) / 100), 5);
      objStartY += extraH;
    } else if ((isLightning || isSupercell) && this.stormPhysics) {
      const groundEval = this.stormPhysics.evaluateGrounding(this.construction?.placedPieces ?? []);
      const activeWarnings = this.stormPhysics.lightningStrikes.filter((s) => !s.struck).length;
      const stats = this.weather?.getStats();
      ctx.fillStyle = groundEval.isGrounded ? palette.success : activeWarnings > 0 ? palette.danger : palette.accentCyan;
      ctx.font = '700 10px Consolas, monospace';
      ctx.fillText(
        isSupercell
          ? `VORTEX WIND ${stats?.windSpeed ?? 0} • WARNS ${activeWarnings}`
          : groundEval.isGrounded
            ? `GROUNDED: SAFE • WARNS ${activeWarnings}`
            : `EXPOSED • STRIKE WARNS ${activeWarnings}`,
        x + 10,
        y + 34,
        width - 18
      );
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.fillRect(x + 10, y + 40, width - 20, 5);
      const pct = Math.min(100, Math.round(((groundEval.foundations + groundEval.supports) / 4) * 100));
      ctx.fillStyle = groundEval.isGrounded ? palette.success : palette.accentCyan;
      ctx.fillRect(x + 10, y + 40, Math.max(2, ((width - 20) * pct) / 100), 5);
      objStartY += extraH;
    }

    status.objectives.forEach((obj, idx) => {
      const oy = objStartY + idx * 30;
      ctx.fillStyle = obj.done ? palette.success : palette.textPrimary;
      ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(`${obj.done ? '[✓]' : '[ ]'} ${obj.label}`, x + 10, oy, width - 18);

      ctx.fillStyle = obj.done ? palette.success : palette.textMuted;
      ctx.font = '500 9.5px Consolas, monospace';
      ctx.fillText(obj.progress, x + 22, oy + 12, width - 28);
    });
  }

  _renderInventoryModal(ctx, w, h, palette, context) {
    if (!this.inventory) return;
    const panelW = Math.min(680, w - 36);
    const panelH = 420;
    const px = (w - panelW) / 2;
    const py = (h - panelH) / 2 - 12;
    const pointer = context.input?.pointer;

    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 14, 0.65)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(11, 18, 30, 0.97)';
    ctx.strokeStyle = palette.accentCyan;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(px, py, panelW, panelH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.accentCyan;
    ctx.font = '700 15px Consolas, monospace';
    ctx.fillText('SURVIVOR BAG & EQUIPMENT', px + 24, py + 32);

    const closeRect = { x: px + panelW - 44, y: py + 14, w: 28, h: 26 };
    this._inventoryHitboxes.closeRect = closeRect;
    ctx.fillStyle = 'rgba(229, 107, 111, 0.16)';
    ctx.strokeStyle = palette.danger;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(closeRect.x, closeRect.y, closeRect.w, closeRect.h, 5);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 13px Consolas, monospace';
    ctx.fillText('X', closeRect.x + closeRect.w / 2, closeRect.y + 18);
    ctx.textAlign = 'left';

    // Resources grid (left/top section)
    ctx.fillStyle = palette.textMuted;
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText('MATERIALS & SUPPLIES', px + 24, py + 62);

    const keys = Object.keys(context.config.resourceMeta);
    const cardW = (panelW - 64) / 4;
    keys.forEach((key, idx) => {
      const meta = context.config.resourceMeta[key];
      const col = idx % 4;
      const row = Math.floor(idx / 4);
      const cx = px + 24 + col * (cardW + 5);
      const cy = py + 74 + row * 56;

      ctx.fillStyle = 'rgba(18, 28, 44, 0.88)';
      ctx.strokeStyle = 'rgba(142, 165, 192, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, 48, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.arc(cx + 14, cy + 16, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = palette.textMuted;
      ctx.font = '600 11px Consolas, monospace';
      ctx.fillText(meta.label.toUpperCase(), cx + 25, cy + 20);

      ctx.fillStyle = palette.textPrimary;
      ctx.font = '700 16px Consolas, monospace';
      ctx.fillText(String(this.inventory.getCount(key)), cx + 14, cy + 39);
    });

    // Quick consume buttons
    const eatRect = { x: px + 24, y: py + 196, w: (panelW - 60) / 2, h: 36 };
    const drinkRect = { x: px + 36 + (panelW - 60) / 2, y: py + 196, w: (panelW - 60) / 2, h: 36 };
    this._inventoryHitboxes.eatRect = eatRect;
    this._inventoryHitboxes.drinkRect = drinkRect;

    this._renderMiniActionPill(
      ctx,
      eatRect,
      `EAT BERRIES (${this.inventory.getCount('berries')})`,
      '#e06377',
      pointer?.inside && this._hitRect(pointer.x, pointer.y, eatRect)
    );
    this._renderMiniActionPill(
      ctx,
      drinkRect,
      `DRINK WATER (${this.inventory.getCount('water')})`,
      '#6ec6ff',
      pointer?.inside && this._hitRect(pointer.x, pointer.y, drinkRect)
    );

    // Tools & durability list
    ctx.fillStyle = palette.textMuted;
    ctx.font = '700 11px Consolas, monospace';
    ctx.fillText('TOOLS & DURABILITY (CLICK TO EQUIP)', px + 24, py + 256);

    this._inventoryHitboxes.toolRects = [];
    const tw = (panelW - 64) / 2;
    this.inventory.tools.forEach((tool, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const tx = px + 24 + col * (tw + 16);
      const ty = py + 268 + row * 62;
      const rect = { x: tx, y: ty, w: tw, h: 52 };
      this._inventoryHitboxes.toolRects.push(rect);

      const equipped = idx === this.inventory.equippedIndex;
      ctx.fillStyle = equipped ? 'rgba(34, 62, 92, 0.94)' : 'rgba(16, 26, 40, 0.88)';
      ctx.strokeStyle = equipped
        ? palette.accentCyan
        : tool.unlocked
          ? 'rgba(142, 165, 192, 0.3)'
          : 'rgba(142, 165, 192, 0.14)';
      ctx.lineWidth = equipped ? 1.8 : 1;
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = tool.unlocked ? palette.textPrimary : palette.textMuted;
      ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(
        `[${tool.key}] ${tool.name}${equipped ? ' (EQUIPPED)' : !tool.unlocked ? ' (LOCKED)' : ''}`,
        rect.x + 12,
        rect.y + 22
      );

      const durLabel = Number.isFinite(tool.maxDurability)
        ? `Durability: ${tool.durability}/${tool.maxDurability}`
        : 'Durability: Infinite';
      ctx.fillStyle = palette.textMuted;
      ctx.font = '500 11px Consolas, monospace';
      ctx.fillText(durLabel, rect.x + 12, rect.y + 40);
    });

    ctx.restore();
  }

  _renderDebugOverlay(ctx, context) {
    const { layout } = context.scaler;
    const { loop, camera, input } = context;
    const worldPointer = camera.screenToWorld(input.pointer.x, input.pointer.y);
    const zoneName = this.world ? this.world.getZoneAt(this.player.x, this.player.y) : '--';
    const tool = this.inventory?.equippedTool;
    const durText = tool && Number.isFinite(tool.maxDurability) ? `${tool.durability}/${tool.maxDurability}` : 'INF';
    const ws = this.weather?.getStats();

    const lines = [
      `FPS: ${loop.fps} (${loop.frameTimeMs.toFixed(1)} ms) | Ticks: ${loop.tickCount} | Zone: ${zoneName}`,
      `Logical: ${context.config.logicalWidth}x${context.config.logicalHeight} | Backing: ${layout.backingWidth}x${layout.backingHeight} | DPR: ${layout.effectiveDpr}`,
      `Player: (${Math.round(this.player.x)}, ${Math.round(this.player.y)}) | Tool: ${tool?.name ?? '--'} (${durText}) | Stamina: ${this.player.stamina.toFixed(1)}`,
      `Rendered/Total Entities: ${this.entities.lastRenderedCount}/${this.entities.count} | Colliders: ${this.colliders.length} | Built: ${this.construction?.placedPieces.length ?? 0}`,
      `Weather: ${ws ? `${ws.conditionLabel} | Rain:${ws.activeRain} Leaves:${ws.activeLeaves} Batches:${ws.drawBatches} MobileOpt:${ws.mobileMode ? 'ON' : 'OFF'}` : '--'}`,
      `Flood: ${Math.round((this.stormPhysics?.floodLevel ?? 0) * 100)}% | Leaks: ${this.stormPhysics?.activeLeaks.length ?? 0} | Hazards: ${this.stormPhysics?.fallingHazards.length ?? 0}`,
    ];

    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 18, 0.88)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(18, 290, 620, 146, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#9cd2ff';
    ctx.font = '400 12px Consolas, monospace';
    lines.forEach((line, index) => {
      ctx.fillText(line, 32, 314 + index * 21);
    });
    ctx.restore();
  }

  _renderMiniActionPill(ctx, rect, label, accent, active) {
    ctx.fillStyle = active ? 'rgba(54, 42, 86, 0.92)' : 'rgba(18, 28, 44, 0.9)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = active ? 1.8 : 1;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 5);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#eaf2fb';
    ctx.font = '700 10.5px Consolas, monospace';
    ctx.fillText(label, rect.x + rect.w / 2, rect.y + 17);
    ctx.textAlign = 'left';
  }

  _renderPauseOverlay(ctx, w, h, palette, context) {
    const pointer = context?.input?.pointer;
    const panelW = Math.min(360, w - 28);
    const panelH = 354;
    const px = w / 2 - panelW / 2;
    const py = h / 2 - panelH / 2;

    ctx.save();
    ctx.fillStyle = 'rgba(5, 8, 14, 0.72)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(14, 22, 36, 0.96)';
    ctx.strokeStyle = palette.accentCyan;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px, py, panelW, panelH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = palette.accentCyan;
    ctx.font = '700 12px Consolas, monospace';
    ctx.fillText(this.difficulty?.label ?? 'HARD', w / 2, py + 28);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 26px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('GAME PAUSED', w / 2, py + 56);

    const btnW = panelW - 56;
    const btnH = 42;
    const bx = px + 28;
    const resume = { x: bx, y: py + 82, w: btnW, h: btnH };
    const save = { x: bx, y: py + 134, w: btnW, h: btnH };
    const settings = { x: bx, y: py + 186, w: btnW, h: btnH };
    const restart = { x: bx, y: py + 238, w: btnW, h: btnH };
    const menu = { x: bx, y: py + 290, w: btnW, h: btnH };
    this._pauseHitboxes = { resume, save, settings, restart, menu };

    const specs = [
      { rect: resume, label: 'RESUME [P / ESC]', accent: palette.success },
      {
        rect: save,
        label: this.toastTimer > 0 && this.toastText === 'Game Saved!' ? 'GAME SAVED!' : 'SAVE GAME',
        accent: palette.accentCyan,
      },
      { rect: settings, label: 'SETTINGS', accent: palette.accentCyan },
      { rect: restart, label: 'RESTART RUN', accent: palette.warmLantern },
      { rect: menu, label: 'MAIN MENU [M]', accent: palette.danger },
    ];

    for (const sp of specs) {
      const hov = pointer?.inside && this._hitRect(pointer.x, pointer.y, sp.rect);
      this._renderMiniActionPill(ctx, sp.rect, sp.label, sp.accent, hov);
    }

    ctx.restore();
  }

  _renderGameOverOverlay(ctx, w, h, palette, context) {
    const pointer = context?.input?.pointer;
    const panelW = Math.min(440, w - 28);
    const panelH = 264;
    const px = w / 2 - panelW / 2;
    const py = h / 2 - panelH / 2;

    ctx.save();
    ctx.fillStyle = 'rgba(6, 8, 14, 0.8)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(18, 22, 34, 0.97)';
    ctx.strokeStyle = palette.danger;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px, py, panelW, panelH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = palette.danger;
    ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SURVIVOR COLLAPSED', w / 2, py + 48, panelW - 32);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      `Cause: ${this.survival?.causeOfDeath ?? 'Storm'}  •  Difficulty: ${this.difficulty?.label ?? 'HARD'}`,
      w / 2,
      py + 82,
      panelW - 32
    );

    const built = this.construction?.placedPieces.filter((p) => !p.destroyed).length ?? 0;
    ctx.fillStyle = palette.textMuted;
    ctx.font = '500 12.5px Consolas, monospace';
    ctx.fillText(`Shelter Pieces Built: ${built}`, w / 2, py + 112);

    const primary = { x: px + 36, y: py + 148, w: panelW - 72, h: 42 };
    const secondary = { x: px + 36, y: py + 200, w: panelW - 72, h: 40 };
    this._endHitboxes = { primary, secondary, tertiary: null };

    this._renderMiniActionPill(
      ctx,
      primary,
      'RETRY [ENTER]',
      palette.success,
      pointer?.inside && this._hitRect(pointer.x, pointer.y, primary)
    );
    this._renderMiniActionPill(
      ctx,
      secondary,
      'MAIN MENU [M]',
      palette.accentCyan,
      pointer?.inside && this._hitRect(pointer.x, pointer.y, secondary)
    );
    ctx.restore();
  }

  _renderVictoryOverlay(ctx, w, h, palette, context) {
    const pointer = context?.input?.pointer;
    const levelStatus = this.levelSystem
      ? this.levelSystem.getStatus(
          this.construction?.placedPieces ?? [],
          this.storm?.phase ?? 'ended',
          this.stormPhysics,
          this.survival,
          this.inventory
        )
      : null;
    const isFlooded = this.levelId === 'flooded_forest';
    const isBlizzard = this.levelId === 'mountain_blizzard';
    const isSandstorm = this.levelId === 'desert_sandstorm';
    const isHurricane = this.levelId === 'coastal_hurricane';
    const isLightning = this.levelId === 'lightning_valley';
    const isFrozen = this.levelId === 'frozen_wilderness';
    const isSupercell = this.levelId === 'supercell_vortex';
    const nextLevelId = context?.saveSystem?.getNextCampaignLevel(this.levelId) ?? null;
    const nextLevelCfg = nextLevelId ? context?.config?.levels?.[nextLevelId] : null;
    const lvlShort = isSupercell
      ? 'LEVEL 8'
      : isFrozen
        ? 'LEVEL 7'
        : isLightning
          ? 'LEVEL 6'
          : isHurricane
            ? 'LEVEL 5'
            : isSandstorm
              ? 'LEVEL 4'
              : isBlizzard
                ? 'LEVEL 3'
                : isFlooded
                  ? 'LEVEL 2'
                  : 'LEVEL 1';
    const panelW = Math.min(480, w - 28);
    const panelH = levelStatus ? (nextLevelId ? 454 : 410) : 330;
    const px = w / 2 - panelW / 2;
    const py = h / 2 - panelH / 2;
    const summary = this.structural?.getSummary(this.construction?.placedPieces ?? []);

    ctx.save();
    ctx.fillStyle = 'rgba(5, 10, 16, 0.78)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(12, 22, 34, 0.97)';
    ctx.strokeStyle = palette.success;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(px, py, panelW, panelH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = levelStatus?.allComplete ? palette.warmLantern : palette.success;
    ctx.font = '700 12px Consolas, monospace';
    ctx.fillText(
      levelStatus
        ? `${this.levelConfig?.title?.toUpperCase() ?? lvlShort} • ${levelStatus.allComplete ? 'FULL CLEAR' : `${levelStatus.completedCount}/${levelStatus.totalCount} OBJECTIVES`}`
        : `${this.difficulty?.label ?? 'HARD'} DIFFICULTY CLEARED`,
      w / 2,
      py + 32,
      panelW - 28
    );

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      levelStatus ? `${lvlShort} COMPLETE!` : 'STORM SURVIVED!',
      w / 2,
      py + 66,
      panelW - 32
    );

    const peakDepth =
      (isFlooded || isHurricane) && this.stormPhysics
        ? `   |   Peak Surge: ${(0.12 + this.stormPhysics.peakFloodLevel * 1.28).toFixed(2)}m`
        : (isBlizzard || isFrozen) && this.survival
          ? `   |   Warmth: ${Math.round(this.survival.warmth)}%`
          : isSandstorm && this.inventory
            ? `   |   Water Safe: ${this.inventory.getCount('water')}`
            : '';
    ctx.fillStyle = palette.textMuted;
    ctx.font = '500 13px Consolas, monospace';
    ctx.fillText(
      `Health: ${Math.round(this.survival?.health ?? 100)}%   |   Shelter: ${summary?.totalPieces ?? 0} pcs (${summary?.averageHealthPct ?? 100}% HP)${peakDepth}`,
      w / 2,
      py + 100,
      panelW - 32
    );

    let btnStartY = py + 136;
    if (levelStatus) {
      ctx.textAlign = 'left';
      levelStatus.objectives.forEach((obj, i) => {
        const oy = py + 128 + i * 22;
        ctx.fillStyle = obj.done ? palette.success : palette.textMuted;
        ctx.font = '600 12px Consolas, monospace';
        ctx.fillText(
          `${obj.done ? '[OK]' : '[--]'} ${obj.label}: ${obj.progress}`,
          px + 40,
          oy,
          panelW - 80
        );
      });
      btnStartY = py + 228;
    }

    const primary = { x: px + 40, y: btnStartY, w: panelW - 80, h: 40 };
    const nextBtn = nextLevelId
      ? { x: px + 40, y: btnStartY + 50, w: panelW - 80, h: 40 }
      : null;
    const offset = nextBtn ? 50 : 0;
    const secondary = { x: px + 40, y: btnStartY + 50 + offset, w: panelW - 80, h: 40 };
    const tertiary = { x: px + 40, y: btnStartY + 100 + offset, w: panelW - 80, h: 40 };
    this._endHitboxes = { primary, secondary, tertiary, nextLevel: nextBtn };

    this._renderMiniActionPill(
      ctx,
      primary,
      'CONTINUE FREEPLAY',
      palette.success,
      pointer?.inside && this._hitRect(pointer.x, pointer.y, primary)
    );
    if (nextBtn) {
      this._renderMiniActionPill(
        ctx,
        nextBtn,
        `NEXT: ${nextLevelCfg?.label ?? 'NEXT LEVEL'} [N]`,
        '#88e0f5',
        pointer?.inside && this._hitRect(pointer.x, pointer.y, nextBtn)
      );
    }
    this._renderMiniActionPill(
      ctx,
      secondary,
      levelStatus ? `REPLAY ${lvlShort} [ENTER]` : 'PLAY AGAIN [ENTER]',
      palette.accentCyan,
      pointer?.inside && this._hitRect(pointer.x, pointer.y, secondary)
    );
    this._renderMiniActionPill(
      ctx,
      tertiary,
      'MAIN MENU [M]',
      palette.warmLantern,
      pointer?.inside && this._hitRect(pointer.x, pointer.y, tertiary)
    );
    ctx.restore();
  }
}
