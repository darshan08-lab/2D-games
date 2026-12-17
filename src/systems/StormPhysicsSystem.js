/**
 * Simulates physical storm forces on shelter components and the environment:
 * - Directional wind pressure (broadside vs parallel walls + upwind shielding)
 * - Heavy rainfall load, roof damage & water leakage
 * - Wall failure & structural collapse propagation
 * - Ground & unroofed-interior flooding (with wading slowdown)
 * - Falling environmental hazards (storm-snapped branches & loose rocks)
 */
export class StormPhysicsSystem {
  /**
   * @param {import('./StructuralSystem.js').StructuralSystem} structural
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   */
  constructor(structural, events = null, options = {}) {
    this.structural = structural;
    this.events = events;
    this.intensityMultiplier = options.intensityMultiplier ?? 1;
    this.floodSurgeMode = Boolean(options.floodSurgeMode);
    this.hurricaneMode = Boolean(options.hurricaneMode);
    this.lightningMode = Boolean(options.lightningMode);
    this.floodRateMultiplier = options.floodRateMultiplier ?? 1;

    this.floodLevel = this.floodSurgeMode || this.hurricaneMode ? 0.14 : 0; // Global surface flood intensity [0..1]
    this.peakFloodLevel = this.floodLevel;
    this.floodPools = []; // { x, y, rx, ry, level, isShelterInterior }
    this.activeLeaks = []; // { x, y, intensity, piece }
    this.fallingHazards = []; // { x, y, z, vz, radius, kind, warnTimer, impacted, life }
    this.lightningStrikes = []; // { x, y, radius, warnTimer, maxWarn, struck, flashTimer }
    this.leakDrops = []; // Visual drip droplets under leaking roofs

    this._hazardSpawnTimer = 5.0;
    this._lightningStrikeTimer = 3.5;
    this._leakFxTimer = 0;
  }

  /**
   * Initializes flood basins from pond locations and muddy low ground.
   * @param {Array<{ x: number, y: number, rx: number, ry: number }>} ponds
   * @param {Array<{ x: number, y: number, rx: number, ry: number }>} [mudZones=[]]
   */
  initEnvironment(ponds = [], mudZones = []) {
    this.floodPools = [];
    this.activeLeaks = [];
    this.fallingHazards = [];
    this.lightningStrikes = [];
    this.leakDrops = [];
    this.floodLevel = this.floodSurgeMode || this.hurricaneMode ? 0.14 : 0;
    this.peakFloodLevel = this.floodLevel;

    for (const p of ponds) {
      this.floodPools.push({
        x: p.x,
        y: p.y,
        rx: p.rx + (this.floodSurgeMode ? 84 : 48),
        ry: p.ry + (this.floodSurgeMode ? 68 : 40),
        level: this.floodLevel,
        kind: 'pond_overflow',
      });
    }

    const mudList = this.floodSurgeMode || this.hurricaneMode ? mudZones : mudZones.slice(0, 4);
    for (const m of mudList) {
      this.floodPools.push({
        x: m.x,
        y: m.y,
        rx: m.rx * (this.floodSurgeMode || this.hurricaneMode ? 0.92 : 0.65),
        ry: m.ry * (this.floodSurgeMode || this.hurricaneMode ? 0.92 : 0.65),
        level: this.floodLevel,
        kind: this.hurricaneMode ? 'storm_surge' : 'mud_basin',
      });
    }
  }

  /**
   * Computes directional wind pressure multiplier [0.45 .. 1.65] for a shelter piece
   * given incoming wind direction (windVx, windVy) and upwind shielding.
   *
   * @param {import('../entities/ShelterPiece.js').ShelterPiece} piece
   * @param {number} windVx
   * @param {number} windVy
   * @param {Array<import('../entities/ShelterPiece.js').ShelterPiece>} allPieces
   */
  computeWindPressureFactor(piece, windVx, windVy, allPieces = []) {
    const speed = Math.hypot(windVx, windVy);
    if (speed < 1e-3) return 1.0;

    const wdx = windVx / speed;
    const wdy = windVy / speed;
    const speedFactor = Math.min(1.6, Math.max(0.2, speed / 260));

    // Barriers (walls/doors) experience higher pressure when broadside to wind
    if (piece.pieceId === 'wooden_wall' || piece.pieceId === 'wooden_door') {
      const isHorizontal = piece.rect.width >= piece.rect.height;
      // Horizontal wall normal = (0, 1); Vertical wall normal = (1, 0)
      const alignment = isHorizontal ? Math.abs(wdy) : Math.abs(wdx);
      let dirFactor = 0.68 + alignment * 0.97; // 0.68 parallel .. 1.65 broadside

      // Check for upwind barrier shielding within 1.5 grid cells
      const shieldDist = (piece.gridSize ?? 56) * 1.5;
      const upwindX = piece.x - wdx * (shieldDist * 0.55);
      const upwindY = piece.y - wdy * (shieldDist * 0.55);

      const shielded = allPieces.some(
        (other) =>
          other &&
          !other.destroyed &&
          other !== piece &&
          (other.pieceId === 'wooden_wall' || other.pieceId === 'wooden_door') &&
          Math.hypot(other.x - upwindX, other.y - upwindY) <= shieldDist * 0.65
      );

      if (shielded) {
        dirFactor *= 0.62;
      }

      return dirFactor * speedFactor;
    }

    if (piece.pieceId === 'roof_panel') {
      // Unstable roofs catch severe uplift in high wind
      return (piece.isUnstable ? 1.55 : 0.92) * speedFactor;
    }

    return 0.75 * speedFactor;
  }

  /**
   * Advances storm physics: wind/rain structural stress, roof leaks, wall failure,
   * flood accumulation, and falling environmental objects.
   *
   * @param {number} dt
   * @param {object} context
   */
  update(dt, context = {}) {
    const safeDt = Math.max(0, Math.min(dt, 0.25));
    if (safeDt === 0) return { collapsed: [], leaked: 0 };

    const weather = context.weather;
    const pieces = context.placedPieces ?? [];
    const activePieces = pieces.filter((p) => p && !p.destroyed);

    const windVx = weather?.windVx ?? -120;
    const windVy = weather?.windVy ?? 20;
    const rainIntensity = weather?.current?.rainIntensity ?? 0;
    const baseStormDps = (weather?.current?.stormDps ?? 0) * this.intensityMultiplier;

    // 1. Update flooding / storm surge levels (continuous water-level progression under rain)
    const surgeActive = this.floodSurgeMode || this.hurricaneMode;
    const minFlood = surgeActive ? 0.14 : 0;
    const rainThreshold = surgeActive ? 0.32 : 0.75;
    const riseBase = surgeActive ? 0.032 : 0.045;
    const floodDelta =
      rainIntensity >= rainThreshold
        ? (rainIntensity - (surgeActive ? 0.18 : 0.5)) * riseBase * this.floodRateMultiplier * safeDt
        : -0.02 * safeDt;
    this.floodLevel = Math.max(minFlood, Math.min(1, this.floodLevel + floodDelta));
    this.peakFloodLevel = Math.max(this.peakFloodLevel, this.floodLevel);

    for (const pool of this.floodPools) {
      pool.level = this.floodLevel;
    }

    // 2. Apply directional wind pressure + rainfall load + roof leak evaluation
    const collapsed = [];
    this.activeLeaks = [];

    for (const piece of activePieces) {
      const windFactor = this.computeWindPressureFactor(piece, windVx, windVy, activePieces);
      const rainLoad =
        piece.pieceId === 'roof_panel'
          ? 1 + rainIntensity * 0.45
          : 1 + rainIntensity * 0.15;

      // Track roof leakage on damaged or unstable roofs during rain
      if (piece.pieceId === 'roof_panel' && rainIntensity > 0.25) {
        if (piece.healthRatio < 0.7 || piece.isUnstable) {
          const leakStrength = Math.min(
            1,
            (1 - piece.healthRatio) * 1.1 + (piece.isUnstable ? 0.35 : 0)
          );
          piece.isLeaking = true;
          piece.leakIntensity = leakStrength;
          this.activeLeaks.push({
            x: piece.x,
            y: piece.y,
            intensity: leakStrength,
            piece,
          });
        } else {
          piece.isLeaking = false;
          piece.leakIntensity = 0;
        }
      } else {
        piece.isLeaking = false;
        piece.leakIntensity = 0;
      }

      if (baseStormDps > 0) {
        if (baseStormDps < 2 && piece.repairGlowTimer > 0) continue;
        const instabilityMult = piece.isUnstable ? 2.2 : 1.0;
        const dmg =
          baseStormDps *
          windFactor *
          rainLoad *
          (1 - piece.stormResistance) *
          instabilityMult *
          safeDt;

        if (piece.takeDamage(dmg)) {
          collapsed.push(piece);
          this._handlePieceFailure(piece, context);
        }
      }
    }

    if (collapsed.length > 0) {
      this.structural?.recalculate(pieces);
    }

    // 3. Visual leak droplets under damaged roofs
    this._updateLeakDrops(safeDt);

    // 4. Falling environmental objects during strong winds / thunderstorms
    this._updateFallingHazards(safeDt, context);

    // 5. Targeted lightning strikes & ground warning zones (Level 6: The Lightning Valley)
    if (this.lightningMode) {
      this._updateLightningStrikes(safeDt, context);
    }

    return { collapsed, leaked: this.activeLeaks.length };
  }

  /**
   * Queues a telegraphed lightning strike zone with a ground warning countdown.
   * @param {number} x
   * @param {number} y
   * @param {number} [warnSeconds=1.4]
   * @param {number} [radius=68]
   */
  spawnLightningStrike(x, y, warnSeconds = 1.4, radius = 68) {
    const strike = {
      x,
      y,
      radius,
      warnTimer: Math.max(0.1, warnSeconds),
      maxWarn: Math.max(0.1, warnSeconds),
      struck: false,
      flashTimer: 0.9,
    };
    this.lightningStrikes.push(strike);
    this.events?.emit('storm:lightningWarning', strike);
    return strike;
  }

  /**
   * Evaluates whether a built shelter has foundation, walls, roof, and stone-braced grounding supports.
   * @param {Array<import('../entities/ShelterPiece.js').ShelterPiece>} [placedPieces=[]]
   */
  evaluateGrounding(placedPieces = []) {
    const active = placedPieces.filter((p) => p && !p.destroyed);
    const foundations = active.filter((p) => p.pieceId === 'wooden_foundation').length;
    const barriers = active.filter(
      (p) => p.pieceId === 'wooden_wall' || p.pieceId === 'wooden_door'
    ).length;
    const roofs = active.filter((p) => p.pieceId === 'roof_panel').length;
    const supports = active.filter((p) => p.pieceId === 'reinforcement_support').length;
    const isGrounded = foundations >= 2 && barriers >= 3 && roofs >= 1 && supports >= 2;
    return { foundations, barriers, roofs, supports, isGrounded };
  }

  /**
   * Spawns a falling branch or rock hazard near a target position (or player/trees).
   * @param {number} x
   * @param {number} y
   * @param {'branch' | 'rock'} [kind='branch']
   */
  spawnFallingHazard(x, y, kind = 'branch') {
    const hazard = {
      x,
      y,
      height: 150,
      fallSpeed: 210,
      warnTimer: 0.75,
      radius: kind === 'rock' ? 18 : 22,
      kind,
      impacted: false,
      despawnTimer: 3.5,
    };
    this.fallingHazards.push(hazard);
    this.events?.emit('storm:hazardIncoming', hazard);
    return hazard;
  }

  /**
   * Returns current flood-water stage & simulated depth for UI readouts.
   */
  getWaterLevelStage() {
    const pct = Math.round(this.floodLevel * 100);
    const depthMeters = +(0.12 + this.floodLevel * 1.28).toFixed(2);
    let label = 'LOW WATER';
    if (this.floodLevel >= 0.75) label = 'SURGE PEAK';
    else if (this.floodLevel >= 0.5) label = 'FLASH FLOOD';
    else if (this.floodLevel >= 0.25) label = 'RISING RUNOFF';
    return { pct, depthMeters, label };
  }

  /**
   * Evaluates whether constructed foundations, barriers, and intact roofs seal out rising floodwater.
   * @param {Array<import('../entities/ShelterPiece.js').ShelterPiece>} [placedPieces=[]]
   */
  evaluateFloodProtection(placedPieces = []) {
    const active = placedPieces.filter((p) => p && !p.destroyed);
    const foundations = active.filter((p) => p.pieceId === 'wooden_foundation');
    const roofs = active.filter((p) => p.pieceId === 'roof_panel');
    const barriers = active.filter(
      (p) => p.pieceId === 'wooden_wall' || p.pieceId === 'wooden_door'
    );

    const roofCells = new Set(roofs.map((r) => `${r.gridX}:${r.gridY}`));
    const leakingCells = new Set(
      roofs.filter((r) => r.isLeaking).map((r) => `${r.gridX}:${r.gridY}`)
    );

    let elevatedDryCells = 0;
    for (const f of foundations) {
      const key = `${f.gridX}:${f.gridY}`;
      if (roofCells.has(key) && !leakingCells.has(key)) {
        elevatedDryCells += 1;
      }
    }

    const isElevated = foundations.length >= 2 && roofs.length >= 1;
    const isSealed = isElevated && barriers.length >= 3 && leakingCells.size === 0;
    const waterIntruding =
      this.floodLevel >= 0.45 &&
      (!isSealed || leakingCells.size > 0);

    return {
      foundations: foundations.length,
      barriers: barriers.length,
      roofs: roofs.length,
      elevatedDryCells,
      leakingRoofs: leakingCells.size,
      isElevated,
      isSealed,
      waterIntruding,
    };
  }

  /**
   * Returns flood depth [0..1] at world position (x, y).
   * Foundations with intact, non-leaking roofs stay dry (0)!
   */
  getFloodDepthAt(x, y, placedPieces = []) {
    // Check if sheltered by an intact dry roof above a foundation
    const dryCovered = placedPieces.some(
      (p) =>
        p &&
        !p.destroyed &&
        p.pieceId === 'roof_panel' &&
        !p.isLeaking &&
        x >= p.rect.x &&
        x <= p.rect.x + p.rect.width &&
        y >= p.rect.y &&
        y <= p.rect.y + p.rect.height
    );
    if (dryCovered) return 0;

    let maxDepth = 0;
    for (const pool of this.floodPools) {
      if (pool.level <= 0.05) continue;
      const nx = (x - pool.x) / pool.rx;
      const ny = (y - pool.y) / pool.ry;
      const dSq = nx * nx + ny * ny;
      if (dSq <= 1) {
        const falloff = 1 - Math.sqrt(dSq);
        maxDepth = Math.max(maxDepth, pool.level * (0.45 + falloff * 0.55));
      }
    }

    // Leaking roofs also create localized interior puddles
    for (const leak of this.activeLeaks) {
      const dist = Math.hypot(x - leak.x, y - leak.y);
      if (dist <= 30) {
        maxDepth = Math.max(maxDepth, leak.intensity * 0.55);
      }
    }

    return Math.min(1, maxDepth);
  }

  /**
   * Renders flood basins, roof leak droplets, and falling environmental hazards in world space.
   * @param {CanvasRenderingContext2D} ctx
   * @param {import('../systems/Camera2D.js').Camera2D} [camera]
   */
  renderWorldEffects(ctx, camera = null) {
    ctx.save();

    // 1. Flood water overflow pools
    if (this.floodLevel > 0.05) {
      for (const pool of this.floodPools) {
        if (
          camera &&
          !camera.isRectVisible(pool.x - pool.rx, pool.y - pool.ry, pool.rx * 2, pool.ry * 2, 48)
        ) {
          continue;
        }
        const alpha = Math.min(0.46, pool.level * 0.42);
        ctx.fillStyle = `rgba(24, 68, 98, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(pool.x, pool.y, pool.rx, pool.ry, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(110, 198, 255, ${(alpha * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    // 2. Water leak puddles & drip rings
    for (const drop of this.leakDrops) {
      const alpha = Math.max(0, drop.life / drop.maxLife) * 0.65;
      ctx.strokeStyle = `rgba(110, 198, 255, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(drop.x, drop.y, drop.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 3. Falling environmental hazards (telegraph shadow + falling object / landed debris)
    for (const h of this.fallingHazards) {
      if (!h.impacted) {
        // Telegraph danger ring on ground
        const warnAlpha = 0.25 + (1 - Math.min(1, h.height / 150)) * 0.45;
        ctx.fillStyle = `rgba(229, 107, 111, ${(warnAlpha * 0.4).toFixed(2)})`;
        ctx.strokeStyle = `rgba(229, 107, 111, ${warnAlpha.toFixed(2)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Object body offset upward by h.height
      const drawY = h.y - h.height;
      const fade = h.impacted ? Math.min(1, h.despawnTimer) : 1;
      ctx.globalAlpha = fade;
      if (h.kind === 'rock') {
        ctx.fillStyle = '#475566';
        ctx.strokeStyle = '#73869c';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(h.x, drawY, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (h.kind === 'debris') {
        ctx.fillStyle = '#5a6b7c';
        ctx.strokeStyle = '#9cb2c9';
        ctx.lineWidth = 1.8;
        ctx.fillRect(h.x - 14, drawY - 7, 28, 14);
        ctx.strokeRect(h.x - 14, drawY - 7, 28, 14);
      } else {
        ctx.strokeStyle = '#5a3e28';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(h.x - 14, drawY - 5);
        ctx.lineTo(h.x + 14, drawY + 6);
        ctx.moveTo(h.x - 2, drawY);
        ctx.lineTo(h.x + 7, drawY - 9);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 4. Lightning warning zones & electrical discharge bolts
    for (const st of this.lightningStrikes) {
      if (!st.struck) {
        const progress = 1 - st.warnTimer / Math.max(0.01, st.maxWarn);
        ctx.fillStyle = `rgba(110, 198, 255, ${(0.14 + progress * 0.22).toFixed(2)})`;
        ctx.strokeStyle = `rgba(155, 224, 255, ${(0.45 + progress * 0.5).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(st.x, st.y, Math.max(6, st.radius * progress), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const alpha = Math.max(0, st.flashTimer / 0.9);
        ctx.strokeStyle = `rgba(210, 240, 255, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(st.x + 12, st.y - 220);
        ctx.lineTo(st.x - 10, st.y - 120);
        ctx.lineTo(st.x + 8, st.y - 55);
        ctx.lineTo(st.x, st.y);
        ctx.stroke();

        ctx.fillStyle = `rgba(165, 224, 255, ${(alpha * 0.35).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.radius * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  _handlePieceFailure(piece, context) {
    const isWall = piece.pieceId === 'wooden_wall' || piece.pieceId === 'wooden_door';
    const isRoof = piece.pieceId === 'roof_panel';
    const kindLabel = isWall ? 'Wall Failure' : isRoof ? 'Roof Collapse' : 'Structure Collapse';

    context.gathering?.spawnBurst(piece.x, piece.y, '#c98b55', 14);
    context.gathering?.spawnPopup(piece.x, piece.y - 24, `${kindLabel}!`, '#e56b6f');
    context.camera?.shake(5, 0.22);

    this.events?.emit('structure:collapsed', { piece, reason: kindLabel });
  }

  _updateLeakDrops(dt) {
    this._leakFxTimer -= dt;
    if (this._leakFxTimer <= 0 && this.activeLeaks.length > 0) {
      this._leakFxTimer = 0.24;
      for (const leak of this.activeLeaks) {
        if (this.leakDrops.length >= 40) break;
        this.leakDrops.push({
          x: leak.x + (Math.random() - 0.5) * 32,
          y: leak.y + (Math.random() - 0.5) * 32,
          radius: 2,
          life: 0.45,
          maxLife: 0.45,
        });
      }
    }

    for (let i = this.leakDrops.length - 1; i >= 0; i -= 1) {
      const d = this.leakDrops[i];
      d.life -= dt;
      d.radius += dt * 22;
      if (d.life <= 0) {
        this.leakDrops.splice(i, 1);
      }
    }
  }

  _updateFallingHazards(dt, context) {
    const windSpeed = context.weather?.current?.windSpeed ?? 0;
    const isSevere = windSpeed >= 300;

    if (isSevere && context.player) {
      this._hazardSpawnTimer -= dt * (windSpeed / 320) * this.intensityMultiplier;
      if (this._hazardSpawnTimer <= 0) {
        this._hazardSpawnTimer = this.hurricaneMode ? 3.4 + Math.random() * 2.8 : 5.5 + Math.random() * 4.5;
        const angle = Math.random() * Math.PI * 2;
        const dist = 60 + Math.random() * 140;
        const hx = context.player.x + Math.cos(angle) * dist;
        const hy = context.player.y + Math.sin(angle) * dist;
        const kind = this.hurricaneMode
          ? Math.random() < 0.65
            ? 'debris'
            : 'branch'
          : Math.random() < 0.35
            ? 'rock'
            : 'branch';
        this.spawnFallingHazard(hx, hy, kind);
      }
    }

    const pieces = context.placedPieces ?? [];
    for (let i = this.fallingHazards.length - 1; i >= 0; i -= 1) {
      const h = this.fallingHazards[i];
      if (!h.impacted) {
        h.height = Math.max(0, h.height - h.fallSpeed * dt);
        if (h.height <= 0) {
          h.impacted = true;
          this._resolveHazardImpact(h, pieces, context);
        }
      } else {
        h.despawnTimer -= dt;
        if (h.despawnTimer <= 0) {
          this.fallingHazards.splice(i, 1);
        }
      }
    }
  }

  _resolveHazardImpact(h, pieces, context) {
    context.gathering?.spawnBurst(h.x, h.y, h.kind === 'rock' ? '#9fb0c2' : '#c98b55', 9);

    // Damage any exposed shelter component directly beneath impact
    let hitRoof = false;
    for (const p of pieces) {
      if (!p || p.destroyed) continue;
      if (Math.hypot(p.x - h.x, p.y - h.y) <= h.radius + 26) {
        const dmg = 26 * (1 - p.stormResistance);
        if (p.takeDamage(dmg)) {
          this._handlePieceFailure(p, context);
          this.structural?.recalculate(pieces);
        }
        if (p.pieceId === 'roof_panel') hitRoof = true;
      }
    }

    // Check player hit if NOT covered by an intact roof
    const player = context.player;
    if (player && !hitRoof && Math.hypot(player.x - h.x, player.y - h.y) <= h.radius + player.radius) {
      player.stamina = Math.max(0, player.stamina - 18);
      context.camera?.shake(8, 0.25);
      if (context.survival) {
        context.survival.applyDamage(12 * this.intensityMultiplier, 'Falling Storm Debris', context);
      } else {
        context.gathering?.spawnPopup(player.x, player.y - 32, 'Struck by Debris!', '#e56b6f');
      }
    }

    this.events?.emit('storm:hazardImpacted', h);
  }

  _updateLightningStrikes(dt, context) {
    const stormActive = context.storm?.phase === 'active' || (context.weather?.current?.lightningFreq ?? 0) >= 0.15;
    if (stormActive && context.player) {
      this._lightningStrikeTimer -= dt * this.intensityMultiplier;
      if (this._lightningStrikeTimer <= 0) {
        this._lightningStrikeTimer = context.storm?.phase === 'active' ? 3.2 : 5.6;
        const strikeZones = context.strikeZones ?? [];
        let tx = context.player.x + (Math.random() - 0.5) * 220;
        let ty = context.player.y + (Math.random() - 0.5) * 220;
        if (strikeZones.length > 0 && Math.random() < 0.45) {
          const z = strikeZones[Math.floor(Math.random() * strikeZones.length)];
          tx = z.x + (Math.random() - 0.5) * (z.radius * 0.8);
          ty = z.y + (Math.random() - 0.5) * (z.radius * 0.8);
        }
        this.spawnLightningStrike(tx, ty, 1.4, 68);
      }
    }

    const pieces = context.placedPieces ?? [];
    for (let i = this.lightningStrikes.length - 1; i >= 0; i -= 1) {
      const st = this.lightningStrikes[i];
      if (!st.struck) {
        st.warnTimer -= dt;
        if (st.warnTimer <= 0) {
          st.struck = true;
          this._resolveLightningImpact(st, pieces, context);
        }
      } else {
        st.flashTimer -= dt;
        if (st.flashTimer <= 0) {
          this.lightningStrikes.splice(i, 1);
        }
      }
    }
  }

  _resolveLightningImpact(st, pieces, context) {
    context.weather?.triggerLightning(0.62);
    context.camera?.shake(8, 0.28);
    context.audio?.play('thunder');

    const grounding = this.evaluateGrounding(pieces);
    const shelteredGrounded = Boolean(context.sheltered && grounding.isGrounded);

    for (const p of pieces) {
      if (!p || p.destroyed) continue;
      if (Math.hypot(p.x - st.x, p.y - st.y) <= st.radius + 24) {
        const groundFactor = p.supportScore >= 1.0 ? 0.45 : 1.0;
        const dmg = 26 * groundFactor * (1 - p.stormResistance);
        if (p.takeDamage(dmg)) {
          this._handlePieceFailure(p, context);
          this.structural?.recalculate(pieces);
        }
      }
    }

    const player = context.player;
    if (player && Math.hypot(player.x - st.x, player.y - st.y) <= st.radius + player.radius) {
      if (shelteredGrounded) {
        context.showToast?.('Grounded shelter deflected lightning strike!');
      } else {
        const shockDmg = (context.sheltered ? 10 : 24) * this.intensityMultiplier;
        context.survival?.applyDamage(shockDmg, 'Lightning Strike', context);
      }
    }

    this.events?.emit('storm:lightningStrike', st);
  }
}
