import { GAME_CONFIG } from '../config/gameConfig.js';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

const COMPASS_DIRS = ['E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW', 'N', 'NNE', 'NE', 'ENE'];

/**
 * Dynamic, mobile-optimized weather engine managing smooth transitions between
 * sunny, cloudy, light rain, heavy rain, strong winds, and thunderstorms.
 * Uses pre-allocated particle pools and batched canvas draw paths.
 */
export class WeatherSystem {
  /**
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   * @param {object} [weatherConfig]
   * @param {{ viewportWidth?: number, viewportHeight?: number, mobileMode?: boolean }} [options]
   */
  constructor(events = null, weatherConfig = GAME_CONFIG.weather, options = {}) {
    this.events = events;
    this.config = weatherConfig ?? GAME_CONFIG.weather;
    this.conditions = this.config.conditions;
    this.viewportWidth = options.viewportWidth ?? GAME_CONFIG.logicalWidth;
    this.viewportHeight = options.viewportHeight ?? GAME_CONFIG.logicalHeight;
    this.mobileMode = Boolean(options.mobileMode);
    this.snowMode = Boolean(options.snowMode);
    this.sandMode = Boolean(options.sandMode);
    this.hurricaneMode = Boolean(options.hurricaneMode);

    this.transitionSpeed = this.config.transitionSpeed ?? 1.15;
    this.windTime = 0;
    this.lightningTimer = 4;
    this.lightningAlpha = 0;
    this._drawBatchesLastFrame = 0;

    const initial = this.conditions.sunny;
    this.targetCondition = initial;
    this.current = { ...initial };
    this.windVx = Math.cos(initial.windBaseAngle) * initial.windSpeed;
    this.windVy = Math.sin(initial.windBaseAngle) * initial.windSpeed;
    this.windAngle = initial.windBaseAngle;

    this._initPools();
  }

  /**
   * Enables or disables mobile particle budget optimization.
   * @param {boolean} enabled
   */
  setMobileMode(enabled) {
    this.mobileMode = Boolean(enabled);
  }

  /**
   * Lists all supported condition IDs.
   */
  getAvailableConditions() {
    return Object.keys(this.conditions);
  }

  /**
   * Smoothly transitions (or immediately snaps) to a weather condition.
   * @param {string} conditionId
   * @param {boolean} [immediate=false]
   */
  setCondition(conditionId, immediate = false) {
    const next = this.conditions[conditionId];
    if (!next) {
      throw new Error(`Unknown weather condition "${conditionId}".`);
    }

    const changed = this.targetCondition.id !== next.id;
    this.targetCondition = next;

    if (immediate) {
      this.current = { ...next };
      this._updateWindVector();
    }

    if (changed) {
      this.events?.emit('weather:changed', { condition: next });
    }
    return next;
  }

  /**
   * Manually triggers a lightning flash (e.g. on storm squall or thunderstorm burst).
   * @param {number} [intensity=0.45]
   */
  triggerLightning(intensity = 0.45) {
    this.lightningAlpha = Math.max(this.lightningAlpha, intensity);
    this.events?.emit('weather:lightning', { intensity });
  }

  /**
   * Returns readable compass wind direction label (e.g. 'SW', 'W', 'WNW').
   */
  getWindDirectionLabel() {
    const norm = ((this.windAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const idx = Math.round((norm / (Math.PI * 2)) * COMPASS_DIRS.length) % COMPASS_DIRS.length;
    return COMPASS_DIRS[idx];
  }

  /**
   * Returns active particle counts & batch metrics for debug telemetry and tests.
   */
  getStats() {
    return {
      conditionId: this.targetCondition.id,
      conditionLabel: this.targetCondition.label,
      activeRain: this.activeRainCount,
      activeLeaves: this.activeLeafCount,
      activeClouds: this.activeCloudCount,
      mobileMode: this.mobileMode,
      drawBatches: this._drawBatchesLastFrame,
      windSpeed: Math.round(Math.hypot(this.windVx, this.windVy)),
      windDirection: this.getWindDirectionLabel(),
    };
  }

  get activeRainCount() {
    const cap = this.mobileMode
      ? (this.config.mobileMaxRain ?? 75)
      : (this.config.desktopMaxRain ?? 150);
    const ratio = Math.min(1, Math.max(0, this.current.rainIntensity / 1.35));
    return Math.round(cap * ratio);
  }

  get activeLeafCount() {
    const cap = this.mobileMode
      ? (this.config.mobileMaxLeaves ?? 16)
      : (this.config.desktopMaxLeaves ?? 36);
    const ratio = Math.min(1, Math.max(0, this.current.leafRate / 1.5));
    return Math.round(cap * ratio);
  }

  get activeCloudCount() {
    const cap = this.clouds.length;
    return Math.round(cap * Math.min(1, Math.max(0, this.current.cloudCover)));
  }

  /**
   * Advances smooth weather interpolation, shifting wind direction, clouds,
   * pooled rain/leaf particles, and lightning flashes.
   * @param {number} dt
   * @param {object} [context]
   */
  update(dt, context = {}) {
    const safeDt = Math.max(0, Math.min(dt, 0.25));
    if (safeDt === 0) return;

    this.windTime += safeDt;

    // Smoothly interpolate all weather scalars toward targetCondition
    const t = 1 - Math.exp(-this.transitionSpeed * safeDt);
    const tgt = this.targetCondition;
    const cur = this.current;

    cur.rainIntensity = lerp(cur.rainIntensity, tgt.rainIntensity, t);
    cur.windSpeed = lerp(cur.windSpeed, tgt.windSpeed, t);
    cur.windBaseAngle = lerp(cur.windBaseAngle, tgt.windBaseAngle, t);
    cur.cloudCover = lerp(cur.cloudCover, tgt.cloudCover, t);
    cur.fogAlpha = lerp(cur.fogAlpha, tgt.fogAlpha, t);
    cur.skyDarkness = lerp(cur.skyDarkness, tgt.skyDarkness, t);
    cur.sunWarmth = lerp(cur.sunWarmth, tgt.sunWarmth, t);
    cur.lightningFreq = lerp(cur.lightningFreq, tgt.lightningFreq, t);
    cur.leafRate = lerp(cur.leafRate, tgt.leafRate, t);
    cur.stormDps = lerp(cur.stormDps, tgt.stormDps, t);

    this._updateWindVector();

    // Update animated clouds
    const cloudCount = this.activeCloudCount;
    for (let i = 0; i < cloudCount; i += 1) {
      const c = this.clouds[i];
      c.x += this.windVx * c.parallax * safeDt;
      c.y += this.windVy * c.parallax * safeDt;
      if (c.x < -c.rx * 1.6) c.x = this.viewportWidth + c.rx * 1.4;
      if (c.x > this.viewportWidth + c.rx * 1.6) c.x = -c.rx * 1.4;
      if (c.y < -c.ry * 1.6) c.y = this.viewportHeight + c.ry * 1.4;
      if (c.y > this.viewportHeight + c.ry * 1.6) c.y = -c.ry * 1.4;
    }

    // Update pooled rain streaks
    const rainCount = this.activeRainCount;
    const fallSpeedBase = 540 + cur.rainIntensity * 260;
    for (let i = 0; i < rainCount; i += 1) {
      const d = this.rainPool[i];
      d.x += (this.windVx * 0.92 + d.windOffset) * safeDt;
      d.y += (fallSpeedBase * d.speedScale + Math.abs(this.windVy) * 0.6) * safeDt;

      if (d.y > this.viewportHeight + 24) {
        d.y = -24;
        d.x = Math.random() * (this.viewportWidth + 280) - 140;
      }
      if (d.x < -160) d.x += this.viewportWidth + 240;
      else if (d.x > this.viewportWidth + 160) d.x -= this.viewportWidth + 240;
    }

    // Update pooled flying leaves
    const leafCount = this.activeLeafCount;
    for (let i = 0; i < leafCount; i += 1) {
      const lf = this.leafPool[i];
      lf.x += (this.windVx * lf.drift + Math.sin(this.windTime * 3 + lf.phase) * 28) * safeDt;
      lf.y += (this.windVy * lf.drift + 42 + Math.cos(this.windTime * 2.4 + lf.phase) * 20) * safeDt;
      lf.angle += lf.spin * safeDt;

      if (lf.x < -40) lf.x = this.viewportWidth + 30;
      else if (lf.x > this.viewportWidth + 40) lf.x = -30;
      if (lf.y > this.viewportHeight + 30) {
        lf.y = -20;
        lf.x = Math.random() * this.viewportWidth;
      } else if (lf.y < -30) {
        lf.y = this.viewportHeight + 20;
      }
    }

    // Lightning flashes
    if (this.lightningAlpha > 0) {
      this.lightningAlpha = Math.max(0, this.lightningAlpha - safeDt * 1.65);
    }
    if (cur.lightningFreq > 0.03) {
      this.lightningTimer -= safeDt * cur.lightningFreq;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 3.2 + Math.random() * 4.2;
        this.triggerLightning(0.28 + Math.random() * 0.24);
        if (cur.lightningFreq > 0.5) {
          context.camera?.shake(6, 0.24);
        }
      }
    }
  }

  /**
   * Renders animated drifting cloud shadows in screen space.
   * @param {CanvasRenderingContext2D} ctx
   */
  renderClouds(ctx) {
    const count = this.activeCloudCount;
    if (count === 0 || this.current.cloudCover <= 0.02) return;

    const alpha = Math.min(0.24, this.current.cloudCover * 0.22);
    ctx.save();
    ctx.fillStyle = `rgba(6, 11, 20, ${alpha.toFixed(3)})`;
    for (let i = 0; i < count; i += 1) {
      const c = this.clouds[i];
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.rx, c.ry, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Renders rain streaks and flying leaves using batched canvas paths (mobile-optimized).
   * @param {CanvasRenderingContext2D} ctx
   */
  renderParticles(ctx) {
    this._drawBatchesLastFrame = 0;

    // 1. Batched Rain Streaks or Blizzard Snowflakes (2 path flushes total)
    const rainCount = this.activeRainCount;
    if (rainCount > 0) {
      if (this.snowMode) {
        const alphaScale = Math.min(1, 0.42 + this.current.rainIntensity * 0.5);
        ctx.save();
        ctx.fillStyle = `rgba(232, 245, 255, ${(0.55 * alphaScale).toFixed(2)})`;
        ctx.beginPath();
        for (let i = 0; i < rainCount; i += 2) {
          const d = this.rainPool[i];
          const r = 1.6 + (i % 3) * 0.5;
          ctx.moveTo(d.x + r, d.y);
          ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
        }
        ctx.fill();
        this._drawBatchesLastFrame += 1;

        if (rainCount > 1) {
          ctx.strokeStyle = `rgba(218, 238, 255, ${(0.42 * alphaScale).toFixed(2)})`;
          ctx.lineWidth = 1.6;
          const gustX = this.windVx * 0.036;
          ctx.beginPath();
          for (let i = 1; i < rainCount; i += 2) {
            const d = this.rainPool[i];
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x + gustX, d.y + 4);
          }
          ctx.stroke();
          this._drawBatchesLastFrame += 1;
        }
        ctx.restore();
      } else if (this.sandMode) {
        const gustX = (this.windVx || -240) * 0.045;
        const alphaScale = Math.min(1, 0.38 + this.current.windSpeed / 420);

        ctx.save();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = `rgba(224, 182, 114, ${(0.34 * alphaScale).toFixed(2)})`;
        ctx.beginPath();
        for (let i = 0; i < rainCount; i += 2) {
          const d = this.rainPool[i];
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + gustX, d.y + 3);
        }
        ctx.stroke();
        this._drawBatchesLastFrame += 1;

        if (rainCount > 1) {
          ctx.fillStyle = `rgba(242, 206, 142, ${(0.45 * alphaScale).toFixed(2)})`;
          ctx.beginPath();
          for (let i = 1; i < rainCount; i += 2) {
            const d = this.rainPool[i];
            ctx.moveTo(d.x + 1.8, d.y);
            ctx.arc(d.x, d.y, 1.8, 0, Math.PI * 2);
          }
          ctx.fill();
          this._drawBatchesLastFrame += 1;
        }
        ctx.restore();
      } else {
        const slantX = this.windVx * 0.028;
        const alphaScale = Math.min(1, 0.35 + this.current.rainIntensity * 0.55);

        ctx.save();
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = `rgba(165, 204, 240, ${(0.22 * alphaScale).toFixed(2)})`;
        ctx.beginPath();
        for (let i = 0; i < rainCount; i += 2) {
          const d = this.rainPool[i];
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + slantX, d.y + d.length);
        }
        ctx.stroke();
        this._drawBatchesLastFrame += 1;

        if (rainCount > 1) {
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = `rgba(195, 224, 250, ${(0.38 * alphaScale).toFixed(2)})`;
          ctx.beginPath();
          for (let i = 1; i < rainCount; i += 2) {
            const d = this.rainPool[i];
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x + slantX * 1.15, d.y + d.length * 1.15);
          }
          ctx.stroke();
          this._drawBatchesLastFrame += 1;
        }
        ctx.restore();
      }
    }

    // 2. Flying Leaves
    const leafCount = this.activeLeafCount;
    if (leafCount > 0) {
      ctx.save();
      for (let i = 0; i < leafCount; i += 1) {
        const lf = this.leafPool[i];
        ctx.fillStyle = lf.color;
        ctx.beginPath();
        ctx.ellipse(lf.x, lf.y, 4.4, 2.1, lf.angle, 0, Math.PI * 2);
        ctx.fill();
      }
      this._drawBatchesLastFrame += 1;
      ctx.restore();
    }
  }

  /**
   * Renders sun warmth, reduced-visibility storm fog with player lantern cutout, and lightning flashes.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} w
   * @param {number} h
   * @param {{ x: number, y: number } | null} [playerScreenPos]
   */
  renderAtmosphere(ctx, w, h, playerScreenPos = null) {
    ctx.save();

    // Warm sun shafts during sunny weather
    if (this.current.sunWarmth > 0.01) {
      const sunGrad = ctx.createRadialGradient(w * 0.8, h * 0.15, 20, w * 0.8, h * 0.15, w * 0.75);
      sunGrad.addColorStop(0, `rgba(255, 224, 156, ${this.current.sunWarmth.toFixed(3)})`);
      sunGrad.addColorStop(1, 'rgba(255, 224, 156, 0)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, w, h);
    }

    // Reduced visibility fog & darkness with lantern cutout around player
    const darkness = Math.min(0.7, this.current.skyDarkness * 0.52 + this.current.fogAlpha * 0.45);
    if (darkness > 0.02) {
      if (playerScreenPos) {
        const clearR = Math.max(120, 320 - this.current.fogAlpha * 280);
        const outerR = clearR + 340;
        const fogGrad = ctx.createRadialGradient(
          playerScreenPos.x,
          playerScreenPos.y,
          clearR * 0.35,
          playerScreenPos.x,
          playerScreenPos.y,
          outerR
        );
        const fogRgb = this.snowMode
          ? '168, 202, 232'
          : this.sandMode
            ? '196, 146, 78'
            : '6, 12, 22';
        const fogInner = this.snowMode || this.sandMode ? darkness * 0.1 : darkness * 0.12;
        const fogMid = this.snowMode || this.sandMode ? darkness * 0.48 : darkness * 0.58;
        const fogOuter = this.snowMode || this.sandMode ? darkness * 0.84 : darkness;
        fogGrad.addColorStop(0, `rgba(${fogRgb}, ${fogInner.toFixed(3)})`);
        fogGrad.addColorStop(0.5, `rgba(${fogRgb}, ${fogMid.toFixed(3)})`);
        fogGrad.addColorStop(1, `rgba(${fogRgb}, ${fogOuter.toFixed(3)})`);
        ctx.fillStyle = fogGrad;
        ctx.fillRect(0, 0, w, h);
      } else {
        ctx.fillStyle = this.snowMode
          ? `rgba(168, 202, 232, ${(darkness * 0.68).toFixed(3)})`
          : this.sandMode
            ? `rgba(196, 146, 78, ${(darkness * 0.72).toFixed(3)})`
            : `rgba(5, 10, 18, ${darkness.toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // Lightning flash
    if (this.lightningAlpha > 0.005) {
      ctx.fillStyle = `rgba(202, 228, 255, ${this.lightningAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  _updateWindVector() {
    // Oscillating wind direction around windBaseAngle (boosted in hurricaneMode)
    const mult = this.hurricaneMode && this.current.windSpeed >= 220 ? 1.32 : 1.0;
    this.windAngle =
      this.current.windBaseAngle +
      Math.sin(this.windTime * 0.42) * 0.36 +
      Math.cos(this.windTime * 0.9) * 0.12;
    this.windVx = Math.cos(this.windAngle) * this.current.windSpeed * mult;
    this.windVy = Math.sin(this.windAngle) * this.current.windSpeed * mult;
  }

  _initPools() {
    const maxRain = this.config.desktopMaxRain ?? 150;
    this.rainPool = Array.from({ length: maxRain }, () => ({
      x: Math.random() * this.viewportWidth,
      y: Math.random() * this.viewportHeight,
      length: 13 + Math.random() * 14,
      speedScale: 0.8 + Math.random() * 0.45,
      windOffset: (Math.random() - 0.5) * 32,
    }));

    const maxLeaves = this.config.desktopMaxLeaves ?? 36;
    const leafColors = ['#538a56', '#7b8a47', '#9c7d44', '#42704a'];
    this.leafPool = Array.from({ length: maxLeaves }, (_, idx) => ({
      x: Math.random() * this.viewportWidth,
      y: Math.random() * this.viewportHeight,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() > 0.5 ? 1 : -1) * (2.5 + Math.random() * 3.5),
      drift: 0.72 + Math.random() * 0.48,
      phase: Math.random() * Math.PI * 2,
      color: leafColors[idx % leafColors.length],
    }));

    const cloudCount = this.config.cloudCount ?? 10;
    this.clouds = Array.from({ length: cloudCount }, () => ({
      x: Math.random() * this.viewportWidth,
      y: Math.random() * this.viewportHeight,
      rx: 130 + Math.random() * 120,
      ry: 70 + Math.random() * 65,
      parallax: 0.22 + Math.random() * 0.2,
    }));
  }
}
