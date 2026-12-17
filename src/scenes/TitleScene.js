import { BaseScene } from './BaseScene.js';
import { EntityManager } from '../systems/EntityManager.js';
import { WeatherParticle } from '../entities/WeatherParticle.js';
import { SettingsModal } from '../ui/SettingsModal.js';

const DIFFICULTY_ORDER = ['easy', 'normal', 'hard'];
const LEVEL_ORDER = [
  'wilderness',
  'abandoned_campsite',
  'flooded_forest',
  'mountain_blizzard',
  'desert_sandstorm',
  'coastal_hurricane',
  'lightning_valley',
  'frozen_wilderness',
  'supercell_vortex',
];

/**
 * Polished Main Menu screen for Storm Shelter featuring Easy/Normal/Hard
 * difficulty selection (Hard default), animated storm backdrop, and Settings modal.
 */
export class TitleScene extends BaseScene {
  constructor() {
    super();
    this.entities = new EntityManager();
    this.settingsModal = new SettingsModal();
    this.time = 0;
    this.lightningAlpha = 0;
    this.nextLightningIn = 3.5;

    this.buttonHovered = false;
    this.continueHovered = false;
    this.settingsHovered = false;
    this.buttonRect = { x: 480, y: 472, width: 320, height: 54 };
    this.continueRect = null;
    this.settingsButtonRect = { x: 540, y: 540, width: 200, height: 42 };
    this.selectedDifficulty = 'hard';
    this.selectedLevel = 'wilderness';
    this.diffRects = [];
    this.levelRects = [];
    this._savedRun = null;
    this.lockNotice = '';
    this.lockNoticeTimer = 0;
  }

  _isLevelUnlocked(levelId, context) {
    const unlockAll = Boolean(context?.settings?.get('unlockAllLevels'));
    return context?.saveSystem ? context.saveSystem.isLevelUnlocked(levelId, unlockAll) : true;
  }

  onEnter(params, context) {
    this.time = 0;
    this.lightningAlpha = 0;
    this.nextLightningIn = 2.8;
    this.lockNotice = '';
    this.lockNoticeTimer = 0;
    this.settingsModal.close();
    this._savedRun = context.saveSystem?.loadRaw() ?? null;
    this.selectedDifficulty =
      params?.difficultyId ?? context.config.defaultDifficulty ?? 'hard';
    const requestedLevel =
      params?.levelId ?? context.config.defaultLevel ?? 'wilderness';
    this.selectedLevel = this._isLevelUnlocked(requestedLevel, context)
      ? requestedLevel
      : 'wilderness';
    this.entities.clear();

    const width = context.config.logicalWidth;
    const height = context.config.logicalHeight;

    for (let i = 0; i < context.config.rainCount; i += 1) {
      this.entities.add(new WeatherParticle(width, height, { windVx: -210 }));
    }
  }

  onExit() {
    this.settingsModal.close();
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

    if (this.lockNoticeTimer > 0) {
      this.lockNoticeTimer = Math.max(0, this.lockNoticeTimer - dt);
      if (this.lockNoticeTimer === 0) this.lockNotice = '';
    }

    const pointer = context.input.pointer;

    // Handle Settings modal interactions cleanly when open
    if (this.settingsModal.isOpen) {
      if (context.input.wasKeyPressed('Escape') || context.input.wasKeyPressed('KeyS')) {
        this.settingsModal.close();
        return;
      }
      if (pointer.wasPressed) {
        this.settingsModal.handleClick(pointer.x, pointer.y, context.settings);
      }
      return;
    }

    if (context.input.wasKeyPressed('KeyS')) {
      this.settingsModal.open();
      return;
    }

    if (context.input.wasKeyPressed('Tab')) {
      const unlockedList = LEVEL_ORDER.filter((id) => this._isLevelUnlocked(id, context));
      if (unlockedList.length > 0) {
        const idx = unlockedList.indexOf(this.selectedLevel);
        this.selectedLevel = unlockedList[(idx + 1) % unlockedList.length];
      }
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

    const btn = this.buttonRect;
    this.buttonHovered =
      pointer.inside &&
      pointer.x >= btn.x &&
      pointer.x <= btn.x + btn.width &&
      pointer.y >= btn.y &&
      pointer.y <= btn.y + btn.height;

    const sBtn = this.settingsButtonRect;
    this.settingsHovered =
      pointer.inside &&
      pointer.x >= sBtn.x &&
      pointer.x <= sBtn.x + sBtn.width &&
      pointer.y >= sBtn.y &&
      pointer.y <= sBtn.y + sBtn.height;

    const cBtn = this.continueRect;
    this.continueHovered =
      Boolean(cBtn) &&
      pointer.inside &&
      pointer.x >= cBtn.x &&
      pointer.x <= cBtn.x + cBtn.width &&
      pointer.y >= cBtn.y &&
      pointer.y <= cBtn.y + cBtn.height;

    if (pointer.wasPressed && pointer.inside) {
      if (this.continueHovered && this._savedRun) {
        context.audio?.play('ui_click');
        context.scenes.switchTo(
          'shelter',
          {
            difficultyId: this._savedRun.difficultyId,
            levelId: this._savedRun.levelId ?? 'wilderness',
            saveData: this._savedRun,
          },
          0.45
        );
        return;
      }

      for (const lr of this.levelRects) {
        if (
          pointer.x >= lr.x &&
          pointer.x <= lr.x + lr.w &&
          pointer.y >= lr.y &&
          pointer.y <= lr.y + lr.h
        ) {
          context.audio?.play('ui_click');
          if (!this._isLevelUnlocked(lr.id, context)) {
            const reqIdx = context.saveSystem?.getRequiredUnlockIndex(lr.id) ?? 1;
            this.lockNotice = `LOCKED: Clear Level ${reqIdx} to unlock Level ${reqIdx + 1} (or enable Unlock All in Settings)`;
            this.lockNoticeTimer = 3.2;
          } else {
            this.selectedLevel = lr.id;
            this.lockNotice = '';
            this.lockNoticeTimer = 0;
          }
          return;
        }
      }

      if (this.settingsHovered) {
        context.audio?.play('ui_click');
        this.settingsModal.open();
        return;
      }

      for (const dr of this.diffRects) {
        if (
          pointer.x >= dr.x &&
          pointer.x <= dr.x + dr.w &&
          pointer.y >= dr.y &&
          pointer.y <= dr.y + dr.h
        ) {
          context.audio?.play('ui_click');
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
      context.audio?.play('ui_click');
      context.scenes.switchTo(
        'shelter',
        { difficultyId: this.selectedDifficulty, levelId: this.selectedLevel },
        0.45
      );
    }
  }

  render(ctx, _alpha, context) {
    const w = context.scaler?.logicalWidth ?? context.config.logicalWidth;
    const h = context.scaler?.logicalHeight ?? context.config.logicalHeight;
    const palette = context.config.palette;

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

    if (this.settingsModal.isOpen) {
      this.settingsModal.render(
        ctx,
        w,
        h,
        palette,
        context.settings,
        context.input.pointer
      );
    }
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
    const pointer = context.input.pointer;
    ctx.save();
    ctx.textAlign = 'center';

    ctx.fillStyle = palette.accentCyan;
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(context.config.phaseLabel, w / 2, 92, w - 28);

    ctx.fillStyle = palette.textPrimary;
    const titlePx = Math.min(60, Math.max(34, Math.round(w * 0.1)));
    ctx.font = `700 ${titlePx}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText('STORM SHELTER', w / 2, 148, w - 32);

    ctx.fillStyle = palette.textMuted;
    ctx.font = '400 16px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Gather. Craft. Build. Survive the tempest.', w / 2, 178, w - 36);

    // Mode / Level selector pills (5+4 centered rows on desktop, 3x3 grid on portrait/narrow viewports)
    const levels = context.config.levels ?? {};
    const progression = context.saveSystem?.getProgression();
    const completedSet = new Set(progression?.completedLevels ?? []);
    const clearedCampaignCount = (context.config.campaignOrder ?? []).filter((id) =>
      completedSet.has(id)
    ).length;
    const narrow = w < 720;
    const lvlGap = narrow ? 6 : 8;
    const cols = narrow ? 3 : 5;
    const lvlW = narrow
      ? Math.min(138, Math.floor((w - 24 - lvlGap * (cols - 1)) / cols))
      : Math.min(168, Math.floor((w - 40 - lvlGap * (cols - 1)) / cols));
    const lvlH = narrow ? 30 : 34;
    const lvlY = narrow ? 200 : 204;

    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 11px Consolas, monospace';
    ctx.fillText(
      `SELECT MODE / LEVEL [TAB]  •  CAMPAIGN ${clearedCampaignCount}/8 CLEARED`,
      w / 2,
      lvlY - 10,
      w - 24
    );

    this.levelRects = [];
    LEVEL_ORDER.forEach((id, idx) => {
      const lcfg = levels[id];
      if (!lcfg) return;
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const remainingInRow = LEVEL_ORDER.length - row * cols;
      const rowCount = Math.min(cols, remainingInRow);
      const rowTotalW = rowCount * lvlW + (rowCount - 1) * lvlGap;
      const rowStartX = w / 2 - rowTotalW / 2;
      const lx = rowStartX + col * (lvlW + lvlGap);
      const ly = lvlY + row * (lvlH + 6);
      const unlocked = this._isLevelUnlocked(id, context);
      const completed = completedSet.has(id);
      const selected = this.selectedLevel === id && unlocked;
      const hovered =
        pointer.inside &&
        pointer.x >= lx &&
        pointer.x <= lx + lvlW &&
        pointer.y >= ly &&
        pointer.y <= ly + lvlH;
      this.levelRects.push({ id, x: lx, y: ly, w: lvlW, h: lvlH, unlocked, completed });

      const accent =
        id === 'abandoned_campsite'
          ? palette.warmLantern
          : id === 'flooded_forest'
            ? '#52d1c6'
            : id === 'mountain_blizzard'
              ? '#b4e0ff'
              : id === 'desert_sandstorm'
                ? '#e6b15c'
                : id === 'coastal_hurricane'
                  ? '#59a6ff'
                  : id === 'lightning_valley'
                    ? '#a3d8ff'
                    : id === 'frozen_wilderness'
                      ? '#88e0f5'
                      : id === 'supercell_vortex'
                        ? '#ff7a7a'
                        : palette.accentCyan;
      ctx.fillStyle = !unlocked
        ? 'rgba(10, 14, 22, 0.56)'
        : selected
          ? 'rgba(28, 48, 74, 0.96)'
          : hovered
            ? 'rgba(20, 34, 52, 0.9)'
            : 'rgba(12, 20, 34, 0.78)';
      ctx.strokeStyle = !unlocked
        ? 'rgba(142, 165, 192, 0.16)'
        : selected
          ? accent
          : completed
            ? 'rgba(72, 199, 132, 0.55)'
            : hovered
              ? palette.accentCyan
              : 'rgba(142, 165, 192, 0.32)';
      ctx.lineWidth = selected ? 2.2 : 1.2;
      ctx.beginPath();
      ctx.roundRect(lx, ly, lvlW, lvlH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = !unlocked ? 'rgba(142, 165, 192, 0.48)' : selected ? accent : palette.textPrimary;
      ctx.font = narrow ? '700 10.5px Consolas, monospace' : '700 11.5px Consolas, monospace';
      const labelText = !unlocked
        ? `[LOCK] ${lcfg.label}`
        : completed
          ? `${lcfg.label} ✓`
          : lcfg.label;
      ctx.fillText(labelText, lx + lvlW / 2, ly + (narrow ? 19 : 22), lvlW - 10);
    });

    if (this.lockNotice) {
      ctx.fillStyle = palette.warmLantern;
      ctx.font = '600 11.5px Consolas, monospace';
      ctx.fillText(this.lockNotice, w / 2, narrow ? 316 : 292, w - 24);
    }

    // Difficulty selector cards (Easy / Normal / Hard)
    const diffs = context.config.difficulties;
    const gap = w < 520 ? 8 : 14;
    const pillW = Math.min(134, Math.floor((w - 32 - gap * 2) / 3));
    const pillH = 40;
    const totalW = DIFFICULTY_ORDER.length * pillW + (DIFFICULTY_ORDER.length - 1) * gap;
    const startX = w / 2 - totalW / 2;
    const pillY = narrow ? 342 : 308;

    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 11px Consolas, monospace';
    ctx.fillText('SELECT DIFFICULTY [1-3 / ARROWS]', w / 2, pillY - 12);

    this.diffRects = [];
    DIFFICULTY_ORDER.forEach((id, idx) => {
      const cfg = diffs[id];
      const px = startX + idx * (pillW + gap);
      const selected = this.selectedDifficulty === id;
      const hovered =
        pointer.inside &&
        pointer.x >= px &&
        pointer.x <= px + pillW &&
        pointer.y >= pillY &&
        pointer.y <= pillY + pillH;
      this.diffRects.push({ id, x: px, y: pillY, w: pillW, h: pillH });

      const accent =
        id === 'hard' ? palette.danger : id === 'normal' ? palette.warmLantern : palette.success;

      ctx.fillStyle = selected
        ? 'rgba(28, 48, 74, 0.96)'
        : hovered
          ? 'rgba(20, 34, 52, 0.9)'
          : 'rgba(12, 20, 34, 0.78)';
      ctx.strokeStyle = selected ? accent : hovered ? palette.accentCyan : 'rgba(142, 165, 192, 0.32)';
      ctx.lineWidth = selected ? 2.2 : 1.2;
      ctx.beginPath();
      ctx.roundRect(px, pillY, pillW, pillH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = selected ? accent : palette.textPrimary;
      ctx.font = '700 13px Consolas, monospace';
      ctx.fillText(cfg.label, px + pillW / 2, pillY + 25);
    });

    const activeDiff = diffs[this.selectedDifficulty] ?? diffs.hard;
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(activeDiff.summary, w / 2, pillY + 62, w - 28);

    // Primary CTA: ENTER SHELTER (plus CONTINUE when a save exists)
    const btnW = Math.min(320, w - 60);
    let nextCtaY = pillY + 86;

    if (this._savedRun) {
      const cBtn = { x: w / 2 - btnW / 2, y: nextCtaY, width: btnW, height: 46 };
      this.continueRect = cBtn;
      ctx.fillStyle = this.continueHovered ? '#235943' : '#184030';
      ctx.strokeStyle = this.continueHovered ? palette.success : '#489974';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(cBtn.x, cBtn.y, cBtn.width, cBtn.height, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.textPrimary;
      ctx.font = '700 14.5px "Segoe UI", system-ui, sans-serif';
      const diffLbl = String(this._savedRun.difficultyId ?? 'hard').toUpperCase();
      const lvlLbl =
        this._savedRun.levelId === 'abandoned_campsite'
          ? 'LVL 1 '
          : this._savedRun.levelId === 'flooded_forest'
            ? 'LVL 2 '
            : this._savedRun.levelId === 'mountain_blizzard'
              ? 'LVL 3 '
              : this._savedRun.levelId === 'desert_sandstorm'
                ? 'LVL 4 '
                : this._savedRun.levelId === 'coastal_hurricane'
                  ? 'LVL 5 '
                  : this._savedRun.levelId === 'lightning_valley'
                    ? 'LVL 6 '
                    : this._savedRun.levelId === 'frozen_wilderness'
                      ? 'LVL 7 '
                      : this._savedRun.levelId === 'supercell_vortex'
                        ? 'LVL 8 '
                        : '';
      ctx.fillText(`CONTINUE (${lvlLbl}${diffLbl})`, w / 2, cBtn.y + 29);
      nextCtaY += 54;
    } else {
      this.continueRect = null;
    }

    const btn = { x: w / 2 - btnW / 2, y: nextCtaY, width: btnW, height: 48 };
    this.buttonRect = btn;
    const ctaPulse = this.buttonHovered ? 1.02 : 1;
    ctx.save();
    ctx.translate(btn.x + btn.width / 2, btn.y + btn.height / 2);
    ctx.scale(ctaPulse, ctaPulse);
    ctx.fillStyle = this.buttonHovered ? '#2a4d73' : '#1b314b';
    ctx.strokeStyle = this.buttonHovered ? palette.accentCyan : '#4a729e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-btn.width / 2, -btn.height / 2, btn.width, btn.height, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(this._savedRun ? 'NEW GAME' : 'ENTER SHELTER', 0, 6);
    ctx.restore();

    // Secondary CTA: SETTINGS [S]
    const sBtn = { x: w / 2 - 100, y: btn.y + 62, width: 200, height: 40 };
    this.settingsButtonRect = sBtn;
    ctx.fillStyle = this.settingsHovered ? 'rgba(30, 48, 72, 0.92)' : 'rgba(14, 22, 36, 0.85)';
    ctx.strokeStyle = this.settingsHovered ? palette.accentCyan : 'rgba(142, 165, 192, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(sBtn.x, sBtn.y, sBtn.width, sBtn.height, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '600 13.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('SETTINGS [S]', sBtn.x + sBtn.width / 2, sBtn.y + 26);

    const blink = 0.55 + Math.sin(this.time * 3.2) * 0.25;
    ctx.fillStyle = `rgba(142, 165, 192, ${blink.toFixed(2)})`;
    ctx.font = '400 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('Press ENTER / SPACE to launch   |   S for Settings', w / 2, sBtn.y + 68);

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
