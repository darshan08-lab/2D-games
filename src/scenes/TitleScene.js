import { BaseScene } from './BaseScene.js';
import { EntityManager } from '../systems/EntityManager.js';
import { WeatherParticle } from '../entities/WeatherParticle.js';

/**
 * Atmospheric Phase 1 Title Screen for Storm Shelter.
 */
export class TitleScene extends BaseScene {
  constructor() {
    super();
    this.entities = new EntityManager();
    this.time = 0;
    this.lightningAlpha = 0;
    this.nextLightningIn = 3.5;
    this.buttonHovered = false;
    this.buttonRect = { x: 490, y: 465, width: 300, height: 58 };
  }

  onEnter(_params, context) {
    this.time = 0;
    this.lightningAlpha = 0;
    this.nextLightningIn = 2.8;
    this.entities.clear();

    const width = context.config.logicalWidth;
    const height = context.config.logicalHeight;

    for (let i = 0; i < context.config.rainCount; i += 1) {
      this.entities.add(new WeatherParticle(width, height, { windVx: -210 }));
    }
  }

  onExit() {
    this.entities.clear();
  }

  update(dt, context) {
    this.time += dt;
    this.entities.update(dt, context);

    // Periodic ambient lightning flash
    this.nextLightningIn -= dt;
    if (this.nextLightningIn <= 0) {
      this.lightningAlpha = 0.28 + Math.random() * 0.2;
      this.nextLightningIn = 4.2 + Math.random() * 5.5;
    }
    if (this.lightningAlpha > 0) {
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 1.4);
    }

    const pointer = context.input.pointer;
    const btn = this.buttonRect;
    this.buttonHovered =
      pointer.inside &&
      pointer.x >= btn.x &&
      pointer.x <= btn.x + btn.width &&
      pointer.y >= btn.y &&
      pointer.y <= btn.y + btn.height;

    const launchTriggered =
      context.input.wasKeyPressed('Enter') ||
      context.input.wasKeyPressed('Space') ||
      (this.buttonHovered && pointer.wasPressed);

    if (launchTriggered) {
      context.scenes.switchTo('shelter', null, 0.45);
    }
  }

  render(ctx, _alpha, context) {
    const { logicalWidth: w, logicalHeight: h, palette } = context.config;

    // Storm sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, palette.skyTop);
    sky.addColorStop(0.68, palette.skyBottom);
    sky.addColorStop(1, '#09101a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    if (this.lightningAlpha > 0) {
      ctx.fillStyle = `rgba(195, 224, 255, ${this.lightningAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    this._renderHorizonAndShelter(ctx, w, h, palette);
    this.entities.render(ctx, context);
    this._renderTitleTypography(ctx, w, h, palette, context);
  }

  _renderHorizonAndShelter(ctx, w, h, palette) {
    // Distant ridge
    ctx.fillStyle = '#0c1522';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.74);
    ctx.lineTo(w * 0.2, h * 0.68);
    ctx.lineTo(w * 0.46, h * 0.73);
    ctx.lineTo(w * 0.75, h * 0.66);
    ctx.lineTo(w, h * 0.72);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Foreground shelter silhouette
    const shelterW = 360;
    const shelterH = 110;
    const sx = w * 0.5 - shelterW / 2;
    const sy = h * 0.78 - shelterH;

    ctx.fillStyle = palette.shelterHull;
    ctx.beginPath();
    ctx.moveTo(sx + 26, sy);
    ctx.lineTo(sx + shelterW - 26, sy);
    ctx.lineTo(sx + shelterW, sy + 34);
    ctx.lineTo(sx + shelterW, sy + shelterH);
    ctx.lineTo(sx, sy + shelterH);
    ctx.lineTo(sx, sy + 34);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = palette.shelterTrim;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Warm glowing bunker slit windows
    const pulse = 0.75 + Math.sin(this.time * 2.5) * 0.15;
    ctx.fillStyle = `rgba(246, 179, 82, ${pulse.toFixed(2)})`;
    ctx.fillRect(sx + 74, sy + 42, 64, 12);
    ctx.fillRect(sx + 222, sy + 42, 64, 12);

    // Ground plane
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, h * 0.78, w, h * 0.22);
  }

  _renderTitleTypography(ctx, w, h, palette, context) {
    ctx.save();
    ctx.textAlign = 'center';

    // Phase badge
    ctx.fillStyle = palette.accentCyan;
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(context.config.phaseLabel, w / 2, 178);

    // Main title
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 66px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('STORM SHELTER', w / 2, 248);

    // Subtitle
    ctx.fillStyle = palette.textMuted;
    ctx.font = '400 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Hold the perimeter. Keep the lights alive.', w / 2, 290);

    // Interactive Enter Shelter button
    const btn = this.buttonRect;
    ctx.fillStyle = this.buttonHovered ? '#284566' : '#182a40';
    ctx.strokeStyle = this.buttonHovered ? palette.accentCyan : '#42648c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(btn.x, btn.y, btn.width, btn.height, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('ENTER SHELTER', w / 2, btn.y + 35);

    // Controls hint
    const blink = 0.55 + Math.sin(this.time * 3.2) * 0.25;
    ctx.fillStyle = `rgba(142, 165, 192, ${blink.toFixed(2)})`;
    ctx.font = '400 14px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Click button or press ENTER / SPACE to launch', w / 2, btn.y + 88);

    // Resolution readout at bottom
    const { cssWidth, cssHeight, effectiveDpr } = context.scaler.layout;
    ctx.fillStyle = 'rgba(142, 165, 192, 0.6)';
    ctx.font = '400 12px Consolas, monospace';
    ctx.fillText(
      `Logical ${w}x${h} | Viewport ${cssWidth}x${cssHeight} | DPR ${effectiveDpr}x`,
      w / 2,
      h - 24
    );

    ctx.restore();
  }
}
