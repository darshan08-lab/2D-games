import { BaseScene } from './BaseScene.js';
import { EntityManager } from '../systems/EntityManager.js';
import { WeatherParticle } from '../entities/WeatherParticle.js';
import { Survivor } from '../entities/Survivor.js';
import { TreeProp, RockProp, BuildingBlock } from '../entities/WorldProp.js';

/**
 * Interactive Phase 2 Shelter Outpost scene featuring solid buildings, trees, rocks,
 * map boundary clamping, interactable stations, stamina HUD, and virtual joystick support.
 */
export class ShelterScene extends BaseScene {
  constructor() {
    super();
    this.entities = new EntityManager();
    this.player = null;
    this.colliders = [];
    this.interactables = [];

    this.showDebug = false;
    this.stormFlash = 0;
    this.generatorPhase = 0;
    this.generatorOverdrive = false;
    this.beaconActive = true;

    this.toastText = '';
    this.toastTimer = 0;

    this.shelterBounds = {
      x: 560,
      y: 340,
      width: 800,
      height: 380,
    };
  }

  onEnter(_params, context) {
    this.entities.clear();
    this.colliders = [];
    this.interactables = [];
    this.showDebug = false;
    this.stormFlash = 0;
    this.toastText = '';
    this.toastTimer = 0;

    const world = context.config.worldBounds;
    const playerCfg = context.config.player;

    this._buildShelterStructures();
    this._buildExteriorObstacles();
    this._buildInteractables();

    for (let i = 0; i < context.config.rainCount + 50; i += 1) {
      this.entities.add(new WeatherParticle(world.width, world.height, { windVx: -220, zIndex: 25 }));
    }

    const pad = playerCfg?.radius ?? 15;
    const walkBounds = {
      minX: pad + 4,
      maxX: world.width - pad - 4,
      minY: pad + 4,
      maxY: world.height - pad - 4,
    };

    this.player = this.entities.add(
      new Survivor(
        this.shelterBounds.x + this.shelterBounds.width / 2,
        this.shelterBounds.y + this.shelterBounds.height / 2 + 24,
        {
          walkBounds,
          colliders: this.colliders,
          playerConfig: playerCfg,
        }
      )
    );

    context.camera.centerOn(this.player.x, this.player.y);
  }

  onExit(context) {
    this.entities.clear();
    this.colliders = [];
    this.interactables = [];
    this.player = null;
    if (context.loop.isPaused) {
      context.loop.resume();
    }
  }

  update(dt, context) {
    const { input, loop, camera, scenes } = context;

    if (input.wasKeyPressed('F3') || input.wasKeyPressed('Tab')) {
      this.showDebug = !this.showDebug;
    }

    if (input.wasKeyPressed('KeyV')) {
      const visible = input.joystick.toggle();
      this._showToast(visible ? 'Virtual Joystick: ON' : 'Virtual Joystick: OFF');
    }

    if (input.wasKeyPressed('KeyP') || input.wasKeyPressed('Escape')) {
      loop.togglePause();
    }

    if (input.wasKeyPressed('KeyM')) {
      scenes.switchTo('title', null, 0.4);
      return;
    }

    if (input.wasKeyPressed('KeyR')) {
      this.stormFlash = 0.35;
      camera.shake(10, 0.4);
    }

    if (this.toastTimer > 0) {
      this.toastTimer = Math.max(0, this.toastTimer - dt);
    }

    this.generatorPhase += dt * (this.generatorOverdrive ? 8.5 : 4.2);
    if (this.stormFlash > 0) {
      this.stormFlash = Math.max(0, this.stormFlash - dt * 1.2);
    }

    this.entities.update(dt, { ...context, interactables: this.interactables });

    // Smooth camera following with subtle directional look-ahead
    const lookTarget = {
      x: this.player.x + this.player.vx * 0.16,
      y: this.player.y + this.player.vy * 0.16,
    };
    camera.follow(lookTarget, 7.2, dt);
    camera.update(dt);
  }

  fixedUpdate(fixedDt, context) {
    this.entities.fixedUpdate(fixedDt, context);
  }

  render(ctx, _alpha, context) {
    const { logicalWidth: w, logicalHeight: h, worldBounds, palette } = context.config;

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, palette.skyTop);
    sky.addColorStop(1, palette.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // World space render pass
    ctx.save();
    context.camera.applyTransform(ctx);

    this._renderWorldEnvironment(ctx, worldBounds, palette);
    this._renderShelterInterior(ctx, palette);
    this._renderInteractables(ctx, palette);

    if (this.showDebug && this.player) {
      this._renderDebugColliders(ctx);
    }

    this.entities.render(ctx, context);
    this._renderInteractionPrompt(ctx, palette);

    ctx.restore();

    if (this.stormFlash > 0) {
      ctx.fillStyle = `rgba(186, 218, 255, ${this.stormFlash.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Screen-space HUD & virtual touch controls
    this._renderHud(ctx, w, h, palette, context);

    context.input.joystick.render(ctx, {
      canInteract: Boolean(this.player?.nearestInteractable),
      isExhausted: Boolean(this.player?.isExhausted),
    });

    if (this.showDebug) {
      this._renderDebugOverlay(ctx, context);
    }

    if (context.loop.isPaused) {
      this._renderPauseOverlay(ctx, w, h, palette);
    }
  }

  _buildShelterStructures() {
    const b = this.shelterBounds;
    const wallT = 22;
    const southDoorWidth = 110;
    const southDoorLeft = b.x + b.width / 2 - southDoorWidth / 2;
    const eastDoorHeight = 92;
    const eastDoorTop = b.y + b.height / 2 - eastDoorHeight / 2;

    const wallSegments = [
      // North wall (full)
      { x: b.x, y: b.y, width: b.width, height: wallT },
      // West wall (full)
      { x: b.x, y: b.y, width: wallT, height: b.height },
      // South wall (split for doorway)
      { x: b.x, y: b.y + b.height - wallT, width: southDoorLeft - b.x, height: wallT },
      {
        x: southDoorLeft + southDoorWidth,
        y: b.y + b.height - wallT,
        width: b.x + b.width - (southDoorLeft + southDoorWidth),
        height: wallT,
      },
      // East wall (split for doorway)
      { x: b.x + b.width - wallT, y: b.y, width: wallT, height: eastDoorTop - b.y },
      {
        x: b.x + b.width - wallT,
        y: eastDoorTop + eastDoorHeight,
        width: wallT,
        height: b.y + b.height - (eastDoorTop + eastDoorHeight),
      },
      // Interior solid stations
      { x: b.x + 56, y: b.y + 62, width: 108, height: 66 }, // Generator
      { x: b.x + 345, y: b.y + 52, width: 110, height: 52 }, // Radio console
      { x: b.x + b.width - 178, y: b.y + 66, width: 118, height: 54 }, // Supply crates
    ];

    for (const seg of wallSegments) {
      this.colliders.push({ type: 'rect', ...seg, kind: 'building' });
    }

    // Exterior outbuildings
    const outbuildings = [
      new BuildingBlock({
        x: 240,
        y: 380,
        width: 170,
        height: 130,
        label: 'TOOL SHED',
      }),
      new BuildingBlock({
        x: 1500,
        y: 260,
        width: 190,
        height: 120,
        label: 'WATCHTOWER',
      }),
    ];

    for (const bld of outbuildings) {
      this.entities.add(bld);
      this.colliders.push(bld.collider);
    }
  }

  _buildExteriorObstacles() {
    const treePositions = [
      [150, 170, 1.15],
      [330, 190, 0.95],
      [510, 150, 1.1],
      [820, 165, 1.0],
      [1120, 145, 1.2],
      [1390, 175, 0.95],
      [1760, 180, 1.1],
      [165, 670, 1.05],
      [350, 770, 1.15],
      [210, 930, 1.25],
      [630, 910, 1.0],
      [1290, 920, 1.15],
      [1640, 820, 1.1],
      [1780, 620, 1.0],
      [1770, 940, 1.2],
    ];

    for (const [tx, ty, scale] of treePositions) {
      const tree = this.entities.add(new TreeProp(tx, ty, scale));
      this.colliders.push(tree.collider);
    }

    const rockPositions = [
      [430, 260, 26],
      [1040, 240, 22],
      [460, 650, 24],
      [1460, 660, 28],
      [960, 890, 30],
      [1520, 930, 24],
      [140, 480, 25],
    ];

    for (const [rx, ry, radius] of rockPositions) {
      const rock = this.entities.add(new RockProp(rx, ry, radius));
      this.colliders.push(rock.collider);
    }
  }

  _buildInteractables() {
    const b = this.shelterBounds;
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
        id: 'beacon',
        label: 'Storm Beacon',
        x: 1525,
        y: 520,
        interactRadius: 18,
        onInteract: () => {
          this.beaconActive = !this.beaconActive;
          this._showToast(
            this.beaconActive ? 'Perimeter Beacon: ONLINE' : 'Perimeter Beacon: STANDBY'
          );
        },
      },
    ];
  }

  _showToast(message) {
    this.toastText = message;
    this.toastTimer = 2.6;
  }

  _renderWorldEnvironment(ctx, worldBounds, palette) {
    ctx.fillStyle = '#090f18';
    ctx.fillRect(0, 0, worldBounds.width, worldBounds.height);

    // Subtle terrain grid
    ctx.strokeStyle = 'rgba(110, 155, 200, 0.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= worldBounds.width; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, worldBounds.height);
      ctx.stroke();
    }
    for (let y = 0; y <= worldBounds.height; y += 80) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(worldBounds.width, y);
      ctx.stroke();
    }

    // Map boundary perimeter border
    ctx.strokeStyle = 'rgba(229, 107, 111, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, worldBounds.width - 8, worldBounds.height - 8);

    // Dirt footpath out from South & East doorways
    ctx.fillStyle = '#151d28';
    ctx.fillRect(920, this.shelterBounds.y + this.shelterBounds.height - 8, 80, 140);
    ctx.fillRect(this.shelterBounds.x + this.shelterBounds.width - 8, 495, 190, 72);

    // Exterior Perimeter Beacon pedestal
    ctx.fillStyle = '#253344';
    ctx.strokeStyle = '#4e6885';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(1525, 520, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = this.beaconActive ? palette.accentCyan : '#4a5a6c';
    ctx.beginPath();
    ctx.arc(1525, 520, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  _renderShelterInterior(ctx, palette) {
    const b = this.shelterBounds;

    // Floor deck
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

    // Reinforced shelter wall segments (drawn from building colliders inside shelter bounds)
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

    // Generator glow & unit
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

    // Radio console
    ctx.fillStyle = '#253445';
    ctx.strokeStyle = '#58789c';
    ctx.fillRect(b.x + 345, b.y + 52, 110, 52);
    ctx.strokeRect(b.x + 345, b.y + 52, 110, 52);
    ctx.fillStyle = palette.accentCyan;
    ctx.fillRect(b.x + 362, b.y + 68, 28, 10);

    // Supply crates
    ctx.fillStyle = '#334252';
    ctx.strokeStyle = '#53687e';
    ctx.fillRect(b.x + b.width - 178, b.y + 66, 56, 54);
    ctx.strokeRect(b.x + b.width - 178, b.y + 66, 56, 54);
    ctx.fillRect(b.x + b.width - 114, b.y + 72, 54, 48);
    ctx.strokeRect(b.x + b.width - 114, b.y + 72, 54, 48);

    // Station labels
    ctx.fillStyle = 'rgba(229, 237, 247, 0.55)';
    ctx.font = '600 11px Consolas, monospace';
    ctx.fillText('GENERATOR', b.x + 74, b.y + 146);
    ctx.fillText('RADIO CONSOLE', b.x + 354, b.y + 122);
    ctx.fillText('SUPPLIES', b.x + b.width - 152, b.y + 138);
  }

  _renderInteractables(ctx, palette) {
    const active = this.player?.nearestInteractable;
    for (const item of this.interactables) {
      if (active === item) {
        ctx.save();
        ctx.strokeStyle = palette.success;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(item.x, item.y, (item.interactRadius ?? 20) + 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  _renderInteractionPrompt(ctx, palette) {
    const target = this.player?.nearestInteractable;
    if (!target) return;

    ctx.save();
    ctx.textAlign = 'center';
    const prompt = `[E] ${target.label}`;
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
    const boxW = ctx.measureText(prompt).width + 20;

    ctx.fillStyle = 'rgba(8, 14, 22, 0.88)';
    ctx.strokeStyle = palette.success;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(target.x - boxW / 2, target.y - 54, boxW, 24, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.textPrimary;
    ctx.fillText(prompt, target.x, target.y - 38);
    ctx.restore();
  }

  _renderDebugColliders(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(229, 107, 111, 0.75)';
    ctx.lineWidth = 1.5;
    for (const col of this.colliders) {
      if (col.type === 'circle') {
        ctx.beginPath();
        ctx.arc(col.x, col.y, col.radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.strokeRect(col.x, col.y, col.width, col.height);
      }
    }

    // Player collider + interaction range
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
    const staminaPct = player ? player.stamina / player.maxStamina : 1;

    ctx.save();

    // Top-left status & stamina panel
    ctx.fillStyle = 'rgba(10, 16, 26, 0.82)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(18, 18, 326, 104, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.accentCyan;
    ctx.font = '600 12px Consolas, monospace';
    ctx.fillText('STORM SHELTER // PHASE 02', 34, 40);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
    const stateLabel = player ? `${player.animState.toUpperCase()} (${player.facing.toUpperCase()})` : '--';
    ctx.fillText(`FPS: ${context.loop.fps || '--'}   |   State: ${stateLabel}`, 34, 62);

    // Stamina label & bar
    ctx.fillStyle = player?.isExhausted ? palette.danger : palette.textMuted;
    ctx.font = '600 11px Consolas, monospace';
    ctx.fillText(
      player?.isExhausted
        ? `STAMINA EXHAUSTED (${Math.round(player.stamina)}%)`
        : `STAMINA ${Math.round(staminaPct * 100)}%`,
      34,
      84
    );

    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.roundRect(34, 92, 294, 12, 4);
    ctx.fill();

    ctx.fillStyle = player?.isExhausted
      ? palette.danger
      : player?.isSprinting
        ? palette.warmLantern
        : palette.success;
    ctx.beginPath();
    ctx.roundRect(34, 92, Math.max(0, 294 * staminaPct), 12, 4);
    ctx.fill();

    // Interaction toast banner
    if (this.toastTimer > 0 && this.toastText) {
      const alpha = Math.min(1, this.toastTimer * 1.5);
      ctx.globalAlpha = alpha;
      ctx.font = '600 14px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(this.toastText).width + 36;
      ctx.fillStyle = 'rgba(12, 20, 34, 0.9)';
      ctx.strokeStyle = palette.accentCyan;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(w / 2 - tw / 2, 22, tw, 36, 7);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = palette.textPrimary;
      ctx.fillText(this.toastText, w / 2, 45);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }

    // Bottom controls bar
    ctx.fillStyle = 'rgba(10, 16, 26, 0.74)';
    ctx.beginPath();
    ctx.roundRect(18, h - 46, w - 36, 30, 6);
    ctx.fill();

    ctx.fillStyle = palette.textMuted;
    ctx.font = '400 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      'Move: WASD / Arrows   |   Run: Shift   |   Interact: E   |   Touch UI: V   |   Debug: F3   |   Pause: P / Esc   |   Title: M',
      32,
      h - 26
    );

    ctx.restore();
  }

  _renderDebugOverlay(ctx, context) {
    const { layout } = context.scaler;
    const { loop, camera, input } = context;
    const worldPointer = camera.screenToWorld(input.pointer.x, input.pointer.y);

    const lines = [
      `FPS: ${loop.fps} (${loop.frameTimeMs.toFixed(1)} ms) | Ticks: ${loop.tickCount}`,
      `Logical: ${context.config.logicalWidth}x${context.config.logicalHeight} | Backing: ${layout.backingWidth}x${layout.backingHeight} | DPR: ${layout.effectiveDpr}`,
      `Player: (${Math.round(this.player.x)}, ${Math.round(this.player.y)}) | Vel: (${Math.round(this.player.vx)}, ${Math.round(this.player.vy)}) | Stamina: ${this.player.stamina.toFixed(1)}`,
      `Anim: ${this.player.animState} | Facing: ${this.player.facing} | Colliders: ${this.colliders.length} | Entities: ${this.entities.count}`,
      `Camera: (${Math.round(camera.x)}, ${Math.round(camera.y)}) | Pointer World: (${Math.round(worldPointer.x)}, ${Math.round(worldPointer.y)})`,
      `Joystick: (${input.joystick.vector.x.toFixed(2)}, ${input.joystick.vector.y.toFixed(2)}) | Keys: ${input.getActiveKeys().join(', ') || 'none'}`,
    ];

    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 18, 0.88)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(18, 134, 620, 146, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#9cd2ff';
    ctx.font = '400 12px Consolas, monospace';
    lines.forEach((line, index) => {
      ctx.fillText(line, 32, 158 + index * 21);
    });
    ctx.restore();
  }

  _renderPauseOverlay(ctx, w, h, palette) {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 8, 14, 0.65)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(16, 24, 38, 0.94)';
    ctx.strokeStyle = palette.accentCyan;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(w / 2 - 170, h / 2 - 70, 340, 140, 10);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 28px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('PAUSED', w / 2, h / 2 - 12);

    ctx.fillStyle = palette.textMuted;
    ctx.font = '400 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Press P or ESC to resume   |   M for Title', w / 2, h / 2 + 26);
    ctx.restore();
  }
}
