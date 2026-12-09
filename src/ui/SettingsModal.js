/**
 * Reusable Canvas Settings modal shared by TitleScene and ShelterScene.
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
   * @param {number} lx
   * @param {number} ly
   * @param {import('../systems/SettingsSystem.js').SettingsSystem} settings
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
        else settings.toggle(row.key);
        return true;
      }
    }

    return true; // Modal consumes background clicks cleanly
  }

  /**
   * Renders the settings overlay and updates interactive hitboxes.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} w
   * @param {number} h
   * @param {object} palette
   * @param {import('../systems/SettingsSystem.js').SettingsSystem} settings
   * @param {{ x: number, y: number, inside: boolean }} [pointer]
   */
  render(ctx, w, h, palette, settings, pointer) {
    if (!this.isOpen || !settings) return;

    const panelW = Math.min(540, w - 40);
    const panelH = 386;
    const px = (w - panelW) / 2;
    const py = (h - panelH) / 2;

    const items = [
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
    ];

    this.rowRects = [];

    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 14, 0.72)';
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
    ctx.fillText('SYSTEM SETTINGS', px + 24, py + 34);

    items.forEach((item, idx) => {
      const ry = py + 58 + idx * 50;
      const rect = { x: px + 22, y: ry, w: panelW - 44, h: 42 };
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
      ctx.font = '500 13.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(item.label, rect.x + 16, rect.y + 26);

      ctx.textAlign = 'right';
      ctx.fillStyle = item.accent;
      ctx.font = '700 13px Consolas, monospace';
      ctx.fillText(item.value, rect.x + rect.w - 16, rect.y + 26);
      ctx.textAlign = 'left';
    });

    const closeRect = { x: px + panelW / 2 - 90, y: py + panelH - 54, w: 180, h: 38 };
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
    ctx.fillText('BACK [ESC]', closeRect.x + closeRect.w / 2, closeRect.y + 24);
    ctx.restore();
  }

  _hit(x, y, rect) {
    return rect && x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  }
}
