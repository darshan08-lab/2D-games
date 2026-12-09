import { BaseScene } from './BaseScene.js';
import { EntityManager } from '../systems/EntityManager.js';
import { WeatherParticle } from '../entities/WeatherParticle.js';
import { Survivor } from '../entities/Survivor.js';

/**
 * Interactive Phase 1 Foundation Scene demonstrating EntityManager, Camera2D,
 * InputManager, GameLoop telemetry, and responsive Canvas scaling.
 */
export class ShelterScene extends BaseScene {
  constructor() {
    super();
    this.entities = new EntityManager();
    this.player = null;
    this.showDebug = false;
    this.stormFlash = 0;
    this.generatorPhase = 0;

    this.shelterBounds = {
      x: 420,
      y: 340,
      width: 1080,
      height: 460,
    };
  }

  onEnter(_params, context) {
    this.entities.clear();
    this.showDebug = false;
    this.stormFlash = 0;

    const world = context.config.worldBounds;

    // Exterior weather particles
    for (let i = 0; i < context.config.rainCount + 40; i += 1) {
      this.entities.add(new WeatherParticle(world.width, world.height, { windVx: -220 }));
    }

    // Playable survivor inside the shelter deck
    const walkBounds = {
      minX: this.shelterBounds.x + 36,
      maxX: this.shelterBounds.x + this.shelterBounds.width - 36,
      minY: this.shelterBounds.y + 74,
      maxY: this.shelterBounds.y + this.shelterBounds.height - 32,
    };

    this.player = this.entities.add(
      new Survivor(
        this.shelterBounds.x + this.shelterBounds.width / 2,
        this.shelterBounds.y + this.shelterBounds.height / 2 + 20,
        walkBounds
      )
    );

    context.camera.centerOn(this.player.x, this.player.y);
  }

  onExit(context) {
    this.entities.clear();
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

    this.generatorPhase += dt * 4.5;
    if (this.stormFlash > 0) {
      this.stormFlash = Math.max(0, this.stormFlash - dt * 1.2);
    }

    this.entities.update(dt, context);
    camera.follow(this.player, 7.5, dt);
    camera.update(dt);
  }

  fixedUpdate(fixedDt, context) {
    this.entities.fixedUpdate(fixedDt, context);
  }

  render(ctx, _alpha, context) {
    const { logicalWidth: w, logicalHeight: h, worldBounds, palette } = context.config;

    // Backdrop sky
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, palette.skyTop);
    sky.addColorStop(1, palette.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // World space pass
    ctx.save();
    context.camera.applyTransform(ctx);

    this._renderWorldEnvironment(ctx, worldBounds, palette);
    this._renderShelterStructure(ctx, palette);
    this.entities.render(ctx, context);

    ctx.restore();

    if (this.stormFlash > 0) {
      ctx.fillStyle = `rgba(186, 218, 255, ${this.stormFlash.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // Screen-space HUD
    this._renderHud(ctx, w, h, palette, context);

    if (this.showDebug) {
      this._renderDebugOverlay(ctx, context);
    }

    if (context.loop.isPaused) {
      this._renderPauseOverlay(ctx, w, h, palette);
    }
  }

  _renderWorldEnvironment(ctx, worldBounds, palette) {
    // Exterior storm ground
    ctx.fillStyle = '#090f18';
    ctx.fillRect(0, 0, worldBounds.width, worldBounds.height);

    // Subtle perimeter grid outside the shelter
    ctx.strokeStyle = 'rgba(110, 155, 200, 0.06)';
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

    // Perimeter beacon posts
    ctx.fillStyle = palette.accentCyan;
    const beacons = [
      [340, 310],
      [1580, 310],
      [340, 830],
      [1580, 830],
    ];
    for (const [bx, by] of beacons) {
      ctx.beginPath();
      ctx.arc(bx, by, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _renderShelterStructure(ctx, palette) {
    const b = this.shelterBounds;

    // Reinforced outer shell
    ctx.fillStyle = palette.shelterHull;
    ctx.strokeStyle = palette.shelterTrim;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(b.x - 16, b.y - 16, b.width + 32, b.height + 32, 12);
    ctx.fill();
    ctx.stroke();

    // Interior deck floor
    ctx.fillStyle = palette.shelterFloor;
    ctx.fillRect(b.x, b.y, b.width, b.height);

    // Interior floor tiles
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    for (let x = b.x + 60; x < b.x + b.width; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, b.y);
      ctx.lineTo(x, b.y + b.height);
      ctx.stroke();
    }

    // Upper bulkhead wall
    ctx.fillStyle = '#151c26';
    ctx.fillRect(b.x, b.y, b.width, 46);
    ctx.fillStyle = '#2d3b4d';
    ctx.fillRect(b.x, b.y + 44, b.width, 3);

    // Generator station (left bay)
    const genGlow = 0.2 + Math.sin(this.generatorPhase) * 0.06;
    const rad = ctx.createRadialGradient(b.x + 110, b.y + 120, 8, b.x + 110, b.y + 120, 140);
    rad.addColorStop(0, `rgba(246, 179, 82, ${genGlow.toFixed(2)})`);
    rad.addColorStop(1, 'rgba(246, 179, 82, 0)');
    ctx.fillStyle = rad;
    ctx.fillRect(b.x, b.y, 280, 260);

    ctx.fillStyle = '#2b394a';
    ctx.strokeStyle = '#5c7694';
    ctx.lineWidth = 2;
    ctx.fillRect(b.x + 60, b.y + 84, 100, 66);
    ctx.strokeRect(b.x + 60, b.y + 84, 100, 66);

    ctx.fillStyle = palette.warmLantern;
    ctx.fillRect(b.x + 76, b.y + 102, 18, 10);

    // Supply crates (right bay)
    ctx.fillStyle = '#334252';
    ctx.fillRect(b.x + b.width - 156, b.y + 88, 48, 42);
    ctx.fillRect(b.x + b.width - 100, b.y + 94, 42, 36);
    ctx.strokeStyle = '#53687e';
    ctx.strokeRect(b.x + b.width - 156, b.y + 88, 48, 42);
    ctx.strokeRect(b.x + b.width - 100, b.y + 94, 42, 36);

    // Labels
    ctx.fillStyle = 'rgba(229, 237, 247, 0.5)';
    ctx.font = '600 11px Consolas, monospace';
    ctx.fillText('GENERATOR BAY', b.x + 60, b.y + 170);
    ctx.fillText('SUPPLY DEPOT', b.x + b.width - 156, b.y + 150);
  }

  _renderHud(ctx, w, h, palette, context) {
    ctx.save();

    // Top-left status card
    ctx.fillStyle = 'rgba(10, 16, 26, 0.78)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(18, 18, 290, 74, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.accentCyan;
    ctx.font = '600 12px Consolas, monospace';
    ctx.fillText('STORM SHELTER // PHASE 01', 34, 42);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '500 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`FPS: ${context.loop.fps || '--'}   |   Entities: ${this.entities.count}`, 34, 68);

    // Bottom controls bar
    ctx.fillStyle = 'rgba(10, 16, 26, 0.72)';
    ctx.beginPath();
    ctx.roundRect(18, h - 46, w - 36, 30, 6);
    ctx.fill();

    ctx.fillStyle = palette.textMuted;
    ctx.font = '400 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      'Move: WASD / Arrows   |   Sprint: Shift   |   Thunder Shake: R   |   Debug: F3 / Tab   |   Pause: P / Esc   |   Title: M',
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
      `CSS Size: ${layout.cssWidth}x${layout.cssHeight} | Entities: ${this.entities.count}`,
      `Player: (${Math.round(this.player.x)}, ${Math.round(this.player.y)}) | Camera: (${Math.round(camera.x)}, ${Math.round(camera.y)})`,
      `Pointer Logical: (${Math.round(input.pointer.x)}, ${Math.round(input.pointer.y)}) | World: (${Math.round(worldPointer.x)}, ${Math.round(worldPointer.y)})`,
      `Active Keys: ${input.getActiveKeys().join(', ') || 'none'}`,
    ];

    ctx.save();
    ctx.fillStyle = 'rgba(6, 10, 18, 0.86)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(18, 104, 520, 146, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#9cd2ff';
    ctx.font = '400 12px Consolas, monospace';
    lines.forEach((line, index) => {
      ctx.fillText(line, 32, 128 + index * 21);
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
