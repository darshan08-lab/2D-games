import { BaseScene } from './BaseScene.js';
import { EntityManager } from '../systems/EntityManager.js';
import { WeatherParticle } from '../entities/WeatherParticle.js';

const DIFFICULTY_ORDER = ['easy', 'normal', 'hard'];

/**
 * Atmospheric Title Screen for Storm Shelter with Easy / Normal / Hard difficulty selector (Hard default).
 */
export class TitleScene extends BaseScene {
  constructor() {
    super();
    this.entities = new EntityManager();
    this.time = 0;
    this.lightningAlpha = 0;
    this.nextLightningIn = 3.5;
    this.buttonHovered = false;
    this.buttonRect = { x: 490, y: 495, width: 300, height: 56 };
    this.selectedDifficulty = 'hard';
    this.diffRects = [];
  }

  onEnter(params, context) {
    this.time = 0;
    this.lightningAlpha = 0;
    this.nextLightningIn = 2.8;
    this.selectedDifficulty =
      params?.difficultyId ?? context.config.defaultDifficulty ?? 'hard';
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

    this.nextLightningIn -= dt;
    if (this.nextLightningIn <= 0) {
      this.lightningAlpha = 0.28 + Math.random() * 0.2;
      this.nextLightningIn = 4.2 + Math.random() * 5.5;
    }
    if (this.lightningAlpha > 0) {
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 1.4);
    }

    // Keyboard difficulty switching (1/2/3 or Left/Right)
    if (context.input.wasKeyPressed('Digit1')) this.selectedDifficulty = 'easy';
    else if (context.input.wasKeyPressed('Digit2')) this.selectedDifficulty = 'normal';
    else if (context.input.wasKeyPressed('Digit3')) this.selectedDifficulty = 'hard';
    else if (context.input.wasKeyPressed('ArrowLeft') || context.input.wasKeyPressed('KeyA')) {
      const idx = DIFFICULTY_ORDER.indexOf(this.selectedDifficulty);
      this.selectedDifficulty = DIFFICULTY_ORDER[(idx + 2) % DIFFICULTY_ORDER.length];
    } else if (context.input.wasKeyPressed('ArrowRight') || context.input.wasKeyPressed('KeyD')) {
      const idx = DIFFICULTY_ORDER.indexOf(this.selectedDifficulty);
      this.selectedDifficulty = DIFFICULTY_ORDER[(idx + 1) % DIFFICULTY_ORDER.length];
    }

    const pointer = context.input.pointer;
    const btn = this.buttonRect;
    this.buttonHovered =
      pointer.inside &&
      pointer.x >= btn.x &&
      pointer.x <= btn.x + btn.width &&
      pointer.y >= btn.y &&
      pointer.y <= btn.y + btn.height;

    if (pointer.wasPressed && pointer.inside) {
      for (const dr of this.diffRects) {
        if (
          pointer.x >= dr.x &&
          pointer.x <= dr.x + dr.w &&
          pointer.y >= dr.y &&
          pointer.y <= dr.y + dr.h
        ) {
          this.selectedDifficulty = dr.id;
          return;
        }
      }
    }

    const launchTriggered =
      context.input.wasKeyPressed('Enter') ||
      context.input.wasKeyPressed('Space') ||
      (this.buttonHovered && pointer.wasPressed);

    if (launchTriggered) {
      context.scenes.switchTo('shelter', { difficultyId: this.selectedDifficulty }, 0.45);
    }
  }

  render(ctx, _alpha, context) {
    const { logicalWidth: w, logicalHeight: h, palette } = context.config;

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

    const pulse = 0.75 + Math.sin(this.time * 2.5) * 0.15;
    ctx.fillStyle = `rgba(246, 179, 82, ${pulse.toFixed(2)})`;
    ctx.fillRect(sx + 74, sy + 42, 64, 12);
    ctx.fillRect(sx + 222, sy + 42, 64, 12);

    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, h * 0.78, w, h * 0.22);
  }

  _renderTitleTypography(ctx, w, h, palette, context) {
    ctx.save();
    ctx.textAlign = 'center';

    ctx.fillStyle = palette.accentCyan;
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(context.config.phaseLabel, w / 2, 148);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 64px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('STORM SHELTER', w / 2, 214);

    ctx.fillStyle = palette.textMuted;
    ctx.font = '400 17px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Hold the perimeter. Keep the lights alive.', w / 2, 252);

    // Difficulty selector pills (Easy / Normal / Hard)
    const diffs = context.config.difficulties;
    const pillW = 122;
    const pillH = 38;
    const gap = 12;
    const totalW = DIFFICULTY_ORDER.length * pillW + (DIFFICULTY_ORDER.length - 1) * gap;
    const startX = w / 2 - totalW / 2;
    const pillY = 342;

    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 11.5px Consolas, monospace';
    ctx.fillText('SELECT DIFFICULTY [1-3 / ARROWS]', w / 2, pillY - 14);

    this.diffRects = [];
    DIFFICULTY_ORDER.forEach((id, idx) => {
      const cfg = diffs[id];
      const px = startX + idx * (pillW + gap);
      const selected = this.selectedDifficulty === id;
      this.diffRects.push({ id, x: px, y: pillY, w: pillW, h: pillH });

      const accent =
        id === 'hard' ? palette.danger : id === 'normal' ? palette.warmLantern : palette.success;

      ctx.fillStyle = selected ? 'rgba(28, 46, 70, 0.94)' : 'rgba(12, 20, 34, 0.78)';
      ctx.strokeStyle = selected ? accent : 'rgba(142, 165, 192, 0.32)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(px, pillY, pillW, pillH, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = selected ? accent : palette.textPrimary;
      ctx.font = '700 13px Consolas, monospace';
      ctx.fillText(cfg.label, px + pillW / 2, pillY + 24);
    });

    const activeDiff = diffs[this.selectedDifficulty] ?? diffs.hard;
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '500 13.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(activeDiff.summary, w / 2, pillY + 66);

    // Enter Shelter button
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
    ctx.fillText('ENTER SHELTER', w / 2, btn.y + 34);

    const blink = 0.55 + Math.sin(this.time * 3.2) * 0.25;
    ctx.fillStyle = `rgba(142, 165, 192, ${blink.toFixed(2)})`;
    ctx.font = '400 13.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Click button or press ENTER / SPACE to launch', w / 2, btn.y + 82);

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
