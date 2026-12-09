import { GAME_CONFIG } from '../config/gameConfig.js';

function lerp(a, b, t) {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

/**
 * Manages the storm preparation countdown, preparation stages, weather warning notifications,
 * automatic storm activation, environmental progression, and pause/resume safety.
 */
export class StormSystem {
  /**
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   * @param {object} [stormConfig]
   */
  constructor(events = null, stormConfig = GAME_CONFIG.storm) {
    this.events = events;
    this.stages = stormConfig?.stages ?? GAME_CONFIG.storm.stages;
    this.preparationDuration = Math.max(1, stormConfig?.preparationDuration ?? 150);
    this.stormDuration = Math.max(1, stormConfig?.stormDuration ?? 60);
    this.finalWarningSeconds = stormConfig?.finalWarningSeconds ?? 10;

    this.reset(this.preparationDuration, this.stormDuration);
  }

  /**
   * Resets the storm cycle with optional custom preparation/storm durations.
   * @param {number} [prepSeconds=this.preparationDuration]
   * @param {number} [stormSeconds=this.stormDuration]
   */
  reset(prepSeconds = this.preparationDuration, stormSeconds = this.stormDuration) {
    this.preparationDuration = Math.max(1, prepSeconds);
    this.stormDuration = Math.max(1, stormSeconds);

    this.phase = 'preparation'; // 'preparation' | 'active' | 'ended'
    this.remainingSeconds = this.preparationDuration;
    this.stormRemainingSeconds = this.stormDuration;
    this.isPaused = false;
    this._finalWarningSent = false;

    this.currentStage = this.stages[0];
    this.environment = {
      windVx: this.currentStage.windVx,
      rainIntensity: this.currentStage.rainIntensity,
      skyDarkness: this.currentStage.skyDarkness,
      stormDps: this.currentStage.stormDps,
    };

    this.activeWarning = null;
    this.warningHistory = [];

    this._pushWarning(
      'CALM PREPARATION',
      `Storm approaching in ${StormSystem.formatTime(this.remainingSeconds)}. Gather resources & build shelter!`,
      'info',
      4.0
    );
  }

  pause() {
    this.isPaused = true;
  }

  resume() {
    this.isPaused = false;
  }

  static formatTime(seconds) {
    const safe = Math.max(0, Math.ceil(seconds));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  /**
   * Maps the current storm phase and countdown ratio to one of the 6 WeatherSystem conditions:
   * sunny -> cloudy -> light_rain -> heavy_rain -> strong_winds -> thunderstorm.
   */
  getTargetWeatherCondition() {
    if (this.phase === 'active') return 'thunderstorm';
    if (this.phase === 'ended') return 'cloudy';

    const ratio = this.preparationRatio;
    if (ratio >= 0.82) return 'sunny';
    if (ratio >= 0.6) return 'cloudy';
    if (ratio >= 0.4) return 'light_rain';
    if (ratio >= 0.18) return 'heavy_rain';
    return 'strong_winds';
  }

  /**
   * Remaining preparation ratio [0..1].
   */
  get preparationRatio() {
    if (this.phase !== 'preparation') return 0;
    return Math.max(0, Math.min(1, this.remainingSeconds / this.preparationDuration));
  }

  update(dt) {
    if (this.isPaused) return;
    const safeDt = Math.max(0, Math.min(dt, 0.25));
    if (safeDt === 0) return;

    if (this.activeWarning) {
      this.activeWarning.timer = Math.max(0, this.activeWarning.timer - safeDt);
      if (this.activeWarning.timer === 0) {
        this.activeWarning = null;
      }
    }

    if (this.phase === 'preparation') {
      this.remainingSeconds = Math.max(0, this.remainingSeconds - safeDt);
      this._evaluatePreparationProgress();

      if (this.remainingSeconds <= 0) {
        this.activateStorm();
      }
    } else if (this.phase === 'active') {
      this.stormRemainingSeconds = Math.max(0, this.stormRemainingSeconds - safeDt);
      if (this.stormRemainingSeconds <= 0) {
        this.phase = 'ended';
        this._pushWarning(
          'STORM PASSING',
          'The storm front is breaking! Inspect and repair your shelter.',
          'info',
          5.0
        );
        this.events?.emit('storm:ended', { remaining: 0 });
      }
    }
  }

  activateStorm() {
    if (this.phase === 'active') return;
    this.phase = 'active';
    this.remainingSeconds = 0;

    const stormStage = this.stages.find((s) => s.id === 'storm_active') ?? this.stages.at(-1);
    this._setStage(stormStage);

    this.environment = {
      windVx: stormStage.windVx,
      rainIntensity: stormStage.rainIntensity,
      skyDarkness: stormStage.skyDarkness,
      stormDps: stormStage.stormDps,
    };

    this._pushWarning(
      'STORM ACTIVE',
      'Severe storm has struck! Stay inside shelter and reinforce damaged walls.',
      'critical',
      6.0
    );
    this.events?.emit('storm:activated', { stage: stormStage });
  }

  isPlayerSheltered(player, shelterBounds, placedPieces = []) {
    if (!player) return { sheltered: false, source: 'None' };

    if (
      shelterBounds &&
      player.x >= shelterBounds.x + 22 &&
      player.x <= shelterBounds.x + shelterBounds.width - 22 &&
      player.y >= shelterBounds.y + 22 &&
      player.y <= shelterBounds.y + shelterBounds.height - 22
    ) {
      return { sheltered: true, source: 'Main Shelter' };
    }

    for (const piece of placedPieces) {
      if (!piece || piece.destroyed || piece.pieceId !== 'roof_panel') continue;
      const r = piece.rect;
      if (
        player.x >= r.x - 4 &&
        player.x <= r.x + r.width + 4 &&
        player.y >= r.y - 4 &&
        player.y <= r.y + r.height + 4
      ) {
        return { sheltered: true, source: 'Built Shelter' };
      }
    }

    return { sheltered: false, source: 'Exposed' };
  }

  _evaluatePreparationProgress() {
    const ratio = this.preparationRatio;

    const calm = this.stages[0];
    const rising = this.stages[1] ?? calm;
    const squall = this.stages[2] ?? rising;

    if (ratio >= calm.minRatio) {
      const t = 1 - (ratio - calm.minRatio) / Math.max(0.001, 1 - calm.minRatio);
      this.environment.windVx = lerp(calm.windVx, rising.windVx, t * 0.5);
      this.environment.rainIntensity = lerp(calm.rainIntensity, rising.rainIntensity, t * 0.5);
      this.environment.skyDarkness = lerp(calm.skyDarkness, rising.skyDarkness, t * 0.5);
      this.environment.stormDps = calm.stormDps;
    } else if (ratio >= rising.minRatio) {
      const t = 1 - (ratio - rising.minRatio) / Math.max(0.001, calm.minRatio - rising.minRatio);
      this.environment.windVx = lerp(rising.windVx, squall.windVx, t * 0.65);
      this.environment.rainIntensity = lerp(rising.rainIntensity, squall.rainIntensity, t * 0.65);
      this.environment.skyDarkness = lerp(rising.skyDarkness, squall.skyDarkness, t * 0.65);
      this.environment.stormDps = rising.stormDps;
    } else {
      const t = 1 - ratio / Math.max(0.001, rising.minRatio);
      this.environment.windVx = lerp(squall.windVx, squall.windVx - 40, t);
      this.environment.rainIntensity = lerp(squall.rainIntensity, squall.rainIntensity + 0.15, t);
      this.environment.skyDarkness = lerp(squall.skyDarkness, squall.skyDarkness + 0.1, t);
      this.environment.stormDps = squall.stormDps;
    }

    // Discrete stage thresholds: >= 0.60 calm_prep, 0.30..0.60 rising_winds, < 0.30 squall_warning
    let nextStage = calm;
    if (ratio < rising.minRatio) {
      nextStage = squall;
    } else if (ratio < calm.minRatio) {
      nextStage = rising;
    }

    if (nextStage.id !== this.currentStage.id) {
      this._setStage(nextStage);
      if (nextStage.id === 'rising_winds') {
        this._pushWarning(
          'WEATHER ALERT: RISING WINDS',
          'Winds are picking up. Craft tools and start building shelter!',
          'warn',
          4.5
        );
      } else if (nextStage.id === 'squall_warning') {
        this._pushWarning(
          'SQUALL WARNING',
          `Severe storm in ${StormSystem.formatTime(this.remainingSeconds)} — finalize walls & roof!`,
          'critical',
          5.0
        );
      }
    }

    if (
      !this._finalWarningSent &&
      this.remainingSeconds > 0 &&
      this.remainingSeconds <= this.finalWarningSeconds
    ) {
      this._finalWarningSent = true;
      this._pushWarning(
        'FINAL WARNING',
        `Storm impact in ${Math.ceil(this.remainingSeconds)}s! Get to cover!`,
        'critical',
        5.0
      );
      this.events?.emit('storm:warning', {
        type: 'final',
        remainingSeconds: this.remainingSeconds,
      });
    }
  }

  _setStage(stage) {
    this.currentStage = stage;
    this.events?.emit('storm:stageChanged', { stage });
  }

  _pushWarning(title, message, severity = 'info', duration = 4.5) {
    const entry = { title, message, severity, timer: duration, maxTimer: duration };
    this.activeWarning = entry;
    this.warningHistory.push({ title, message, severity });
    this.events?.emit('storm:warning', entry);
  }
}
