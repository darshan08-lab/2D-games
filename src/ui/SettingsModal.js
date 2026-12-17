/**
 * Reusable Canvas Settings modal shared by TitleScene and ShelterScene,
 * including display, controls, and sound settings.
 */
export class SettingsModal {
  constructor() {
    this.isOpen = false;
    this.rowRects = [];
    this.closeRect = null;
  }

  open() {
    this.isOpen = true;
  }

  close() {
    this.isOpen = false;
  }

  toggle() {
    this.isOpen = !this.isOpen;
    return this.isOpen;
  }

  /**
   * Handles pointer click/tap in logical coordinates. Returns true if consumed.
   */
  handleClick(lx, ly, settings) {
    if (!this.isOpen) return false;

    if (this._hit(lx, ly, this.closeRect)) {
      this.close();
      return true;
    }

    for (const row of this.rowRects) {
      if (this._hit(lx, ly, row.rect)) {
        if (row.key === 'touchControls') settings.cycleTouchControls();
        else if (row.key === 'particleQuality') settings.cycleParticleQuality();
        else if (row.key === 'masterVolume') settings.cycleMasterVolume();
        else settings.toggle(row.key);
        return true;
      }
    }

    return true;
  }

  render(ctx, w, h, palette, settings, pointer) {
    if (!this.isOpen || !settings) return;

    const panelW = Math.min(540, w - 32);
    const panelH = 510;
    const px = (w - panelW) / 2;
    const py = Math.max(14, (h - panelH) / 2);

    const items = [
      {
        key: 'masterVolume',
        label: 'Master Sound Volume',
        value: `${Math.round((settings.get('masterVolume') ?? 0.7) * 100)}%`,
        accent: palette.warmLantern,
      },
      {
        key: 'sfxEnabled',
        label: 'Sound Effects (SFX)',
        value: settings.get('sfxEnabled') ? 'ON' : 'OFF',
        accent: settings.get('sfxEnabled') ? palette.success : palette.danger,
      },
      {
        key: 'ambienceEnabled',
        label: 'Storm & Forest Ambience',
        value: settings.get('ambienceEnabled') ? 'ON' : 'OFF',
        accent: settings.get('ambienceEnabled') ? palette.success : palette.danger,
      },
      {
        key: 'touchControls',
        label: 'Mobile Touch Controls',
        value: settings.get('touchControls').toUpperCase(),
        accent: palette.accentCyan,
      },
      {
        key: 'particleQuality',
        label: 'Weather Particle Quality',
        value: settings.get('particleQuality').toUpperCase(),
        accent: palette.warmLantern,
      },
      {
        key: 'cameraShake',
        label: 'Camera Shake Effects',
        value: settings.get('cameraShake') ? 'ON' : 'OFF',
        accent: settings.get('cameraShake') ? palette.success : palette.danger,
      },
      {
        key: 'showMinimap',
        label: 'Show Exploration Minimap',
        value: settings.get('showMinimap') ? 'ON' : 'OFF',
        accent: settings.get('showMinimap') ? palette.success : palette.danger,
      },
      {
        key: 'showControlsHint',
        label: 'Show Bottom Controls Bar',
        value: settings.get('showControlsHint') ? 'ON' : 'OFF',
        accent: settings.get('showControlsHint') ? palette.success : palette.danger,
      },
      {
        key: 'unlockAllLevels',
        label: 'Unlock All Campaign Levels',
        value: settings.get('unlockAllLevels') ? 'ON' : 'OFF',
        accent: settings.get('unlockAllLevels') ? palette.warmLantern : palette.textMuted,
      },
    ];

    this.rowRects = [];

    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 14, 0.74)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(11, 18, 30, 0.97)';
    ctx.strokeStyle = palette.accentCyan;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px, py, panelW, panelH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.accentCyan;
    ctx.font = '700 15px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('SYSTEM & SOUND SETTINGS', px + 24, py + 32);

    items.forEach((item, idx) => {
      const ry = py + 50 + idx * 44;
      const rect = { x: px + 20, y: ry, w: panelW - 40, h: 38 };
      const hovered = pointer?.inside && this._hit(pointer.x, pointer.y, rect);
      this.rowRects.push({ key: item.key, rect });

      ctx.fillStyle = hovered ? 'rgba(32, 54, 82, 0.94)' : 'rgba(16, 26, 40, 0.88)';
      ctx.strokeStyle = hovered ? palette.accentCyan : 'rgba(142, 165, 192, 0.24)';
      ctx.lineWidth = hovered ? 1.6 : 1;
      ctx.beginPath();
      ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = palette.textPrimary;
      ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(item.label, rect.x + 14, rect.y + 24);

      ctx.textAlign = 'right';
      ctx.fillStyle = item.accent;
      ctx.font = '700 12.5px Consolas, monospace';
      ctx.fillText(item.value, rect.x + rect.w - 14, rect.y + 24);
      ctx.textAlign = 'left';
    });

    const closeRect = { x: px + panelW / 2 - 90, y: py + panelH - 50, w: 180, h: 36 };
    this.closeRect = closeRect;
    const closeHover = pointer?.inside && this._hit(pointer.x, pointer.y, closeRect);

    ctx.fillStyle = closeHover ? '#284566' : '#182a40';
    ctx.strokeStyle = closeHover ? palette.accentCyan : '#42648c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(closeRect.x, closeRect.y, closeRect.w, closeRect.h, 7);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText('BACK [ESC]', closeRect.x + closeRect.w / 2, closeRect.y + 23);
    ctx.restore();
  }

  _hit(x, y, rect) {
    return rect && x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }
}
