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
    this.isResting = false;
    this.isAlive = true;
    this.isExposedToStorm = false;
    this.causeOfDeath = null;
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

    // 1. Hunger & Thirst drain over time
    const hungerRate = (this.config.hungerDrainPerSec ?? 0.48) * diffDrain * activityMult * coldFactor;
    const thirstRate =
      (this.config.thirstDrainPerSec ?? 0.62) *
      diffDrain *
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

    // 4. Health changes from starvation, dehydration, storm exposure, or safe recovery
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
