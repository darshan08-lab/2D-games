/**
 * Canvas-rendered analog virtual joystick and mobile action buttons (Sprint & Interact).
 * Adapts layout dynamically between portrait and landscape logical viewports and
 * supports simultaneous multi-touch pointers.
 */
export class VirtualJoystick {
  constructor(options = {}) {
    this.viewportWidth = options.viewportWidth ?? 1280;
    this.viewportHeight = options.viewportHeight ?? 720;

    this.defaultBaseX = options.baseX ?? 132;
    this.defaultBaseY = options.baseY ?? 570;
    this.baseX = this.defaultBaseX;
    this.baseY = this.defaultBaseY;
    this.knobX = this.baseX;
    this.knobY = this.baseY;

    this.outerRadius = options.outerRadius ?? 56;
    this.knobRadius = options.knobRadius ?? 24;
    this.deadZone = options.deadZone ?? 0.12;

    this.sprintButton = { x: 1164, y: 582, radius: 36, label: 'RUN' };
    this.interactButton = { x: 1068, y: 618, radius: 32, label: 'ACT' };

    this.visible = false;
    this.vector = { x: 0, y: 0 };
    this.sprintDown = false;
    this.interactPressed = false;

    this._stickPointerId = null;
    this._sprintPointerId = null;
    this._interactPointerId = null;
  }

  /**
   * Repositions thumbstick and action buttons cleanly for portrait or landscape screens.
   * @param {number} width
   * @param {number} height
   */
  layoutForViewport(width, height) {
    this.viewportWidth = width;
    this.viewportHeight = height;
    const isPortrait = width < 900 || height > width;

    this.defaultBaseX = isPortrait ? 104 : 132;
    this.defaultBaseY = height - (isPortrait ? 182 : 150);

    if (this._stickPointerId === null) {
      this.baseX = this.defaultBaseX;
      this.baseY = this.defaultBaseY;
      this.knobX = this.baseX;
      this.knobY = this.baseY;
    }

    this.sprintButton.x = width - (isPortrait ? 86 : 116);
    this.sprintButton.y = height - (isPortrait ? 192 : 138);
    this.interactButton.x = width - (isPortrait ? 168 : 212);
    this.interactButton.y = height - (isPortrait ? 152 : 102);
  }

  setVisible(visible) {
    this.visible = Boolean(visible);
    if (!this.visible) {
      this.reset();
    }
  }

  toggle() {
    this.setVisible(!this.visible);
    return this.visible;
  }

  handlePointerDown(x, y, pointerId = 0, pointerType = 'mouse') {
    if (pointerType === 'touch' && !this.visible) {
      this.visible = true;
    }
    if (!this.visible) return false;

    if (this._hitCircle(x, y, this.sprintButton) && this._sprintPointerId === null) {
      this._sprintPointerId = pointerId;
      this.sprintDown = true;
      return true;
    }

    if (this._hitCircle(x, y, this.interactButton) && this._interactPointerId === null) {
      this._interactPointerId = pointerId;
      this.interactPressed = true;
      return true;
    }

    const stickZoneMaxX = Math.min(250, this.viewportWidth * 0.35);
    const stickZoneMinY = this.viewportHeight - 280;
    const inStickZone = x <= stickZoneMaxX && y >= stickZoneMinY;

    if (inStickZone && this._stickPointerId === null) {
      this._stickPointerId = pointerId;
      if (pointerType === 'touch') {
        this.baseX = Math.max(72, Math.min(stickZoneMaxX - 30, x));
        this.baseY = Math.max(stickZoneMinY + 50, Math.min(this.viewportHeight - 90, y));
      } else {
        this.baseX = this.defaultBaseX;
        this.baseY = this.defaultBaseY;
      }
      this._updateStick(x, y);
      return true;
    }

    return false;
  }

  handlePointerMove(x, y, pointerId = 0) {
    if (!this.visible) return false;
    if (pointerId === this._stickPointerId) {
      this._updateStick(x, y);
      return true;
    }
    return false;
  }

  handlePointerUp(pointerId = 0) {
    let consumed = false;
    if (pointerId === this._stickPointerId) {
      this._stickPointerId = null;
      this.baseX = this.defaultBaseX;
      this.baseY = this.defaultBaseY;
      this.knobX = this.baseX;
      this.knobY = this.baseY;
      this.vector.x = 0;
      this.vector.y = 0;
      consumed = true;
    }
    if (pointerId === this._sprintPointerId) {
      this._sprintPointerId = null;
      this.sprintDown = false;
      consumed = true;
    }
    if (pointerId === this._interactPointerId) {
      this._interactPointerId = null;
      consumed = true;
    }
    return consumed;
  }

  endFrame() {
    this.interactPressed = false;
  }

  reset() {
    this._stickPointerId = null;
    this._sprintPointerId = null;
    this._interactPointerId = null;
    this.baseX = this.defaultBaseX;
    this.baseY = this.defaultBaseY;
    this.knobX = this.baseX;
    this.knobY = this.baseY;
    this.vector.x = 0;
    this.vector.y = 0;
    this.sprintDown = false;
    this.interactPressed = false;
  }

  render(ctx, state = {}) {
    if (!this.visible) return;

    ctx.save();

    ctx.fillStyle = 'rgba(12, 20, 34, 0.58)';
    ctx.strokeStyle = this._stickPointerId !== null ? '#6ec6ff' : 'rgba(110, 198, 255, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.baseX, this.baseY, this.outerRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(142, 165, 192, 0.45)';
    const markerOffset = this.outerRadius - 10;
    for (const [mx, my] of [
      [0, -markerOffset],
      [markerOffset, 0],
      [0, markerOffset],
      [-markerOffset, 0],
    ]) {
      ctx.beginPath();
      ctx.arc(this.baseX + mx, this.baseY + my, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle =
      this._stickPointerId !== null ? 'rgba(110, 198, 255, 0.88)' : 'rgba(180, 212, 245, 0.62)';
    ctx.beginPath();
    ctx.arc(this.knobX, this.knobY, this.knobRadius, 0, Math.PI * 2);
    ctx.fill();

    this._renderButton(ctx, this.sprintButton, {
      active: this.sprintDown,
      accent: state.isExhausted ? '#e56b6f' : '#f6b352',
    });

    this._renderButton(ctx, this.interactButton, {
      active: this._interactPointerId !== null,
      accent: state.canInteract ? '#5cd69c' : '#6ec6ff',
      highlighted: state.canInteract,
    });

    ctx.restore();
  }

  _renderButton(ctx, btn, { active, accent, highlighted = false }) {
    const scale = active ? 0.93 : 1;
    ctx.save();
    ctx.translate(btn.x, btn.y);
    ctx.scale(scale, scale);

    ctx.fillStyle = active ? 'rgba(42, 68, 96, 0.88)' : 'rgba(12, 20, 34, 0.66)';
    ctx.strokeStyle = active || highlighted ? accent : 'rgba(142, 165, 192, 0.45)';
    ctx.lineWidth = highlighted ? 2.5 : 2;
    ctx.beginPath();
    ctx.arc(0, 0, btn.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = active || highlighted ? accent : '#dce8f5';
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(btn.label, 0, 5);
    ctx.restore();
  }

  _hitCircle(x, y, circle) {
    const dx = x - circle.x;
    const dy = y - circle.y;
    return dx * dx + dy * dy <= (circle.radius + 10) * (circle.radius + 10);
  }

  _updateStick(x, y) {
    const dx = x - this.baseX;
    const dy = y - this.baseY;
    const dist = Math.hypot(dx, dy);

    if (dist === 0) {
      this.knobX = this.baseX;
      this.knobY = this.baseY;
      this.vector.x = 0;
      this.vector.y = 0;
      return;
    }

    const clampedDist = Math.min(dist, this.outerRadius);
    const nx = dx / dist;
    const ny = dy / dist;

    this.knobX = this.baseX + nx * clampedDist;
    this.knobY = this.baseY + ny * clampedDist;

    const normalizedMag = clampedDist / this.outerRadius;
    if (normalizedMag < this.deadZone) {
      this.vector.x = 0;
      this.vector.y = 0;
    } else {
      const rescaled = (normalizedMag - this.deadZone) / (1 - this.deadZone);
      this.vector.x = nx * rescaled;
      this.vector.y = ny * rescaled;
    }
  }
}
