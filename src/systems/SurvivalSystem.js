import { GAME_CONFIG } from '../config/gameConfig.js';

/**
 * Manages survivor vitals (health, hunger, thirst, energy, stamina coupling),
 * eating, drinking, resting/recovery, environmental exposure, and difficulty scaling.
 */
export class SurvivalSystem {
  /**
   * @param {import('./InventorySystem.js').InventorySystem} inventory
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   * @param {object} [options]
   */
  constructor(inventory, events = null, options = {}) {
    this.inventory = inventory;
    this.events = events;
    this.config = options.survivalConfig ?? GAME_CONFIG.survival;

    const diffId = options.difficultyId ?? GAME_CONFIG.defaultDifficulty;
    this.difficulty =
      options.difficulty ??
      GAME_CONFIG.difficulties[diffId] ??
      GAME_CONFIG.difficulties.hard;

    this.maxHealth = this.config.maxHealth ?? 100;
    this.maxHunger = this.config.maxHunger ?? 100;
    this.maxThirst = this.config.maxThirst ?? 100;
    this.maxEnergy = this.config.maxEnergy ?? 100;
    this.maxWarmth = 100;
    this.temperatureMode = Boolean(options.temperatureMode);
    this.heatMode = Boolean(options.heatMode);

    this.reset();
  }

  /**
   * Resets all survival statistics to full and clears death state.
   * @param {object} [difficulty]
   */
  reset(difficulty) {
    if (difficulty) {
      this.difficulty = difficulty;
    }
    this.health = this.maxHealth;
    this.hunger = this.maxHunger;
    this.thirst = this.maxThirst;
    this.energy = this.maxEnergy;
    this.warmth = this.maxWarmth;
    this.coldInsulation = 0;
    this.ambientTempC = -6;
    this.windChillC = -12;
    this.heatC = 42;
    this._evaporateTimer = 18;
    this.isResting = false;
    this.isAlive = true;
    this.isExposedToStorm = false;
    this.causeOfDeath = null;
  }

  /**
   * Equips warm clothing / thermal gear layers to reduce freezing rate in mountain blizzards.
   * @param {number} [layers=1]
   */
  addWarmGear(layers = 1) {
    const qty = Math.max(1, Math.floor(layers));
    this.coldInsulation = Math.min(0.82, +(this.coldInsulation + qty * 0.28).toFixed(2));
    this.warmth = Math.min(this.maxWarmth, this.warmth + 12 * qty);
    return this.coldInsulation;
  }

  /**
   * Consumes 1 Berry from inventory to restore hunger, health, and stamina.
   */
  eatFood(player, context = {}) {
    if (!this.isAlive) return { ok: false, message: 'Cannot eat.' };
    if (!this.inventory.consumeBundle({ berries: 1 })) {
      return { ok: false, reason: 'no-food', message: 'No Berries to eat!' };
    }

    const r = this.config.berryRestore ?? { hunger: 28, health: 6, stamina: 5 };
    this.hunger = Math.min(this.maxHunger, this.hunger + r.hunger);
    this.health = Math.min(this.maxHealth, this.health + r.health);
    if (player) {
      player.stamina = Math.min(player.maxStamina, player.stamina + r.stamina);
      context.gathering?.spawnPopup(player.x, player.y - 34, `+${r.hunger} Hunger`, '#e06377');
    }

    this.events?.emit('survival:ate', { hunger: this.hunger, health: this.health });
    return { ok: true, message: `Ate Berries (+${r.hunger} Hunger, +${r.health} HP)` };
  }

  /**
   * Consumes 1 Water from inventory to restore thirst, stamina, and energy.
   */
  drinkWater(player, context = {}) {
    if (!this.isAlive) return { ok: false, message: 'Cannot drink.' };
    if (!this.inventory.consumeBundle({ water: 1 })) {
      return { ok: false, reason: 'no-water', message: 'No Water to drink!' };
    }

    const r = this.config.waterRestore ?? { thirst: 32, stamina: 10, energy: 4 };
    this.thirst = Math.min(this.maxThirst, this.thirst + r.thirst);
    this.energy = Math.min(this.maxEnergy, this.energy + r.energy);
    if (player) {
      player.stamina = Math.min(player.maxStamina, player.stamina + r.stamina);
      context.gathering?.spawnPopup(player.x, player.y - 34, `+${r.thirst} Thirst`, '#6ec6ff');
    }

    this.events?.emit('survival:drank', { thirst: this.thirst, energy: this.energy });
    return { ok: true, message: `Drank Water (+${r.thirst} Thirst, +${r.stamina} Stamina)` };
  }

  /**
   * Toggles resting mode (recovers energy, stamina, and sheltered health when stationary).
   */
  toggleRest(player) {
    if (!this.isAlive) return false;
    if (this.isResting) {
      this.isResting = false;
      return false;
    }
    if (player?.isMoving) {
      return false;
    }
    this.isResting = true;
    return true;
  }

  /**
   * Applies direct damage (e.g., from falling storm hazard).
   */
  applyDamage(amount, reason = 'Storm Injury', context = {}) {
    if (!this.isAlive || amount <= 0) return false;
    this.health = Math.max(0, this.health - amount);
    if (context.player) {
      context.gathering?.spawnPopup(
        context.player.x,
        context.player.y - 38,
        `-${Math.round(amount)} HP`,
        '#e56b6f'
      );
    }
    if (this.health === 0) {
      this._die(reason);
      return true;
    }
    return false;
  }

  /**
   * Updates hunger, thirst, energy, health, stamina coupling, and resting recovery over time.
   * @param {number} dt
   * @param {object} [context]
   */
  update(dt, context = {}) {
    if (!this.isAlive) return;
    const safeDt = Math.max(0, Math.min(dt, 0.25));
    if (safeDt === 0) return;

    const player = context.player;
    const sheltered = Boolean(context.sheltered);
    const nearCampfire = Boolean(context.nearCampfire);
    const weather = context.weather;
    const rainIntensity = weather?.current?.rainIntensity ?? 0;
    const stormDps = weather?.current?.stormDps ?? 0;

    if (this.isResting && player?.isMoving) {
      this.isResting = false;
    }

    const diffDrain = this.difficulty.survivalDrainMultiplier ?? 1;
    const stormMult = this.difficulty.stormIntensityMultiplier ?? 1;

    // Activity & environment multipliers
    const activityMult = this.isResting
      ? 0.55
      : player?.isSprinting
        ? 1.55
        : player?.isWading
          ? 1.35
          : player?.gatherState?.active
            ? 1.2
            : 1.0;

    const exposedInRain = !sheltered && !nearCampfire && rainIntensity >= 0.4;
    this.isExposedToStorm = !sheltered && !nearCampfire && (rainIntensity >= 0.8 || stormDps >= 1);

    const coldFactor = exposedInRain ? 1 + rainIntensity * 0.35 : 1;

    const heatThirstMult = this.heatMode
      ? sheltered
        ? 0.55
        : 1.55
      : 1.0;

    // 1. Hunger & Thirst drain over time
    const hungerRate = (this.config.hungerDrainPerSec ?? 0.48) * diffDrain * activityMult * coldFactor;
    const thirstRate =
      (this.config.thirstDrainPerSec ?? 0.62) *
      diffDrain *
      heatThirstMult *
      (player?.isSprinting ? 1.6 : player?.isWading ? 1.3 : this.isResting ? 0.55 : 1.0);

    this.hunger = Math.max(0, this.hunger - hungerRate * safeDt);
    this.thirst = Math.max(0, this.thirst - thirstRate * safeDt);

    // 2. Energy drain or resting recovery
    if (this.isResting) {
      const recoveryRate = sheltered || nearCampfire ? 18 : 10;
      this.energy = Math.min(this.maxEnergy, this.energy + recoveryRate * safeDt);
      if (player) {
        player.stamina = Math.min(player.maxStamina, player.stamina + 24 * safeDt);
        player.isExhausted = player.stamina < player.sprintResumeThreshold && player.isExhausted;
      }
    } else {
      const chillPenalty = exposedInRain ? 1 + rainIntensity * 0.55 : 1;
      const energyRate =
        (this.config.energyDrainPerSec ?? 0.36) * diffDrain * activityMult * chillPenalty;
      this.energy = Math.max(0, this.energy - energyRate * safeDt);
    }

    // 3. Couple energy & thirst back into Survivor stamina regeneration speed
    if (player) {
      let regenMult = 1.0;
      if (this.energy < 25) regenMult *= 0.55;
      if (this.thirst < 20) regenMult *= 0.7;
      if (nearCampfire || sheltered) regenMult *= 1.15;
      player.staminaRegenMultiplier = regenMult;
    }

    // 4. Temperature & wind-chill simulation (Level 3: The Mountain Blizzard)
    if (this.temperatureMode) {
      const windSpeed = weather?.current?.windSpeed ?? 140;
      const stormActive = context.storm?.phase === 'active' || stormDps >= 2;
      const insulatedShelter = Boolean(context.insulatedShelter);

      this.ambientTempC = Math.round(-6 - rainIntensity * 11 - (stormActive ? 7 : 0));
      const windExposure = sheltered ? (insulatedShelter ? 0.12 : 0.35) : 1.0;
      const windChillDrop = Math.round((windSpeed / 36) * windExposure * (1 - this.coldInsulation * 0.45));
      this.windChillC = this.ambientTempC - windChillDrop;

      let warmthDeltaPerSec = 0;
      if (nearCampfire) {
        warmthDeltaPerSec = context.stokedCampfire ? 15.0 : 10.5;
      } else if (insulatedShelter) {
        warmthDeltaPerSec = -(1 - this.coldInsulation) * (stormActive ? 1.1 : 0.5);
      } else if (sheltered) {
        warmthDeltaPerSec = -(1 - this.coldInsulation) * (stormActive ? 3.2 : 1.6);
      } else {
        const chillMult = 2.6 + (windSpeed / 120) * 1.85 + (stormActive ? 2.4 : 0);
        warmthDeltaPerSec = -(1 - this.coldInsulation) * chillMult * diffDrain;
      }

      this.warmth = Math.max(0, Math.min(this.maxWarmth, this.warmth + warmthDeltaPerSec * safeDt));
    }

    // 4b. Extreme desert heat & water supply protection (Level 4: The Desert Sandstorm)
    if (this.heatMode) {
      const windSpeed = weather?.current?.windSpeed ?? 120;
      const stormActive = context.storm?.phase === 'active' || stormDps >= 2;
      const sandProtected = Boolean(context.sandProtected);
      const targetHeat = sandProtected ? 30 : stormActive ? 54 : 42 + Math.min(6, windSpeed / 60);
      this.heatC += (targetHeat - this.heatC) * Math.min(1, safeDt * 1.5);

      if (!sandProtected && (stormActive || windSpeed >= 220)) {
        this._evaporateTimer -= safeDt;
        if (this._evaporateTimer <= 0) {
          this._evaporateTimer = 18;
          if (this.inventory.getCount('water') > 0 && this.inventory.consumeBundle({ water: 1 })) {
            context.showToast?.('Exposed water lost to sandstorm heat! Shield supplies inside shelter!');
          }
        }
      } else {
        this._evaporateTimer = Math.min(18, this._evaporateTimer + safeDt * 0.5);
      }
    }

    // 5. Health changes from starvation, dehydration, freezing, storm exposure, or safe recovery
    let healthDelta = 0;
    let lethalReason = null;

    if (this.hunger <= 0) {
      healthDelta -= 1.4 * diffDrain;
      lethalReason = 'Starvation';
    }
    if (this.thirst <= 0) {
      healthDelta -= 1.8 * diffDrain;
      lethalReason = 'Dehydration';
    }
    if (this.temperatureMode && this.warmth <= 0) {
      healthDelta -= 3.4 * stormMult;
      lethalReason = lethalReason ?? 'Freezing (Hypothermia)';
    }
    if (this.isExposedToStorm) {
      healthDelta -= (0.65 + rainIntensity * 0.85) * stormMult;
      lethalReason = lethalReason ?? 'Storm Exposure';
    }

    if (healthDelta === 0) {
      if (this.isResting && (sheltered || nearCampfire) && this.hunger >= 35 && this.thirst >= 35) {
        healthDelta += 4.2;
      } else if ((sheltered || nearCampfire) && this.hunger >= 50 && this.thirst >= 50 && this.energy >= 40) {
        healthDelta += 1.4;
      }
    }

    if (healthDelta !== 0) {
      this.health = Math.max(0, Math.min(this.maxHealth, this.health + healthDelta * safeDt));
      if (this.health === 0) {
        this._die(lethalReason ?? 'Collapsed');
      }
    }
  }

  _die(reason) {
    this.isAlive = false;
    this.isResting = false;
    this.causeOfDeath = reason;
    this.events?.emit('survival:died', { reason });
  }
}
