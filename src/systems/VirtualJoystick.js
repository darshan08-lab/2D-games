/**
 * Canvas-rendered analog virtual joystick and mobile action buttons (Sprint & Interact).
 * Operates in logical 1280x720 coordinates and supports simultaneous multi-touch pointers.
 */
export class VirtualJoystick {
  /**
   * @param {object} [options]
   * @param {number} [options.baseX=132]
   * @param {number} [options.baseY=570]
   * @param {number} [options.outerRadius=56]
   * @param {number} [options.knobRadius=24]
   * @param {number} [options.deadZone=0.14]
   */
  constructor(options = {}) {
    this.defaultBaseX = options.baseX ?? 132;
    this.defaultBaseY = options.baseY ?? 570;
    this.baseX = this.defaultBaseX;
    this.baseY = this.defaultBaseY;
    this.knobX = this.baseX;
    this.knobY = this.baseY;

    this.outerRadius = options.outerRadius ?? 56;
    this.knobRadius = options.knobRadius ?? 24;
    this.deadZone = options.deadZone ?? 0.14;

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
   * Shows or hides the virtual controls overlay.
   * @param {boolean} visible
   */
  setVisible(visible) {
    this.visible = Boolean(visible);
    if (!this.visible) {
      this.reset();
    }
  }

  /**
   * Toggles visibility of virtual controls.
   */
  toggle() {
    this.setVisible(!this.visible);
    return this.visible;
  }

  /**
   * Handles pointer down in logical coordinates. Returns true if consumed by virtual controls.
   * @param {number} x
   * @param {number} y
   * @param {number} pointerId
   * @param {string} [pointerType='mouse']
   */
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

    // Left-lower quadrant activates thumbstick dynamically around touch point
    const inStickZone = x <= 250 && y >= 450;
    if (inStickZone && this._stickPointerId === null) {
      this._stickPointerId = pointerId;
      if (pointerType === 'touch') {
        this.baseX = Math.max(84, Math.min(260, x));
        this.baseY = Math.max(460, Math.min(640, y));
      } else {
        this.baseX = this.defaultBaseX;
        this.baseY = this.defaultBaseY;
      }
      this._updateStick(x, y);
      return true;
    }

    return false;
  }

  /**
   * Handles pointer move in logical coordinates.
   * @param {number} x
   * @param {number} y
   * @param {number} pointerId
   */
  handlePointerMove(x, y, pointerId = 0) {
    if (!this.visible) return false;
    if (pointerId === this._stickPointerId) {
      this._updateStick(x, y);
      return true;
    }
    return false;
  }

  /**
   * Handles pointer release/cancel for a specific pointerId.
   * @param {number} pointerId
   */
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

  /**
   * Clears single-frame action triggers at end of frame.
   */
  endFrame() {
    this.interactPressed = false;
  }

  /**
   * Resets all active touch states.
   */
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

  /**
   * Renders the virtual thumbstick and action buttons in logical screen space.
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ canInteract?: boolean, isExhausted?: boolean }} [state]
   */
  render(ctx, state = {}) {
    if (!this.visible) return;

    ctx.save();

    // Thumbstick outer ring
    ctx.fillStyle = 'rgba(12, 20, 34, 0.55)';
    ctx.strokeStyle = this._stickPointerId !== null ? '#6ec6ff' : 'rgba(110, 198, 255, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.baseX, this.baseY, this.outerRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Directional tick markers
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

    // Thumbstick knob
    ctx.fillStyle = this._stickPointerId !== null ? 'rgba(110, 198, 255, 0.85)' : 'rgba(180, 212, 245, 0.6)';
    ctx.beginPath();
    ctx.arc(this.knobX, this.knobY, this.knobRadius, 0, Math.PI * 2);
    ctx.fill();

    // Sprint button
    this._renderButton(ctx, this.sprintButton, {
      active: this.sprintDown,
      accent: state.isExhausted ? '#e56b6f' : '#f6b352',
    });

    // Interact button
    this._renderButton(ctx, this.interactButton, {
      active: this._interactPointerId !== null,
      accent: state.canInteract ? '#5cd69c' : '#6ec6ff',
      highlighted: state.canInteract,
    });

    ctx.restore();
  }

  _renderButton(ctx, btn, { active, accent, highlighted = false }) {
    ctx.fillStyle = active ? 'rgba(42, 68, 96, 0.85)' : 'rgba(12, 20, 34, 0.65)';
    ctx.strokeStyle = active || highlighted ? accent : 'rgba(142, 165, 192, 0.45)';
    ctx.lineWidth = highlighted ? 2.5 : 2;
    ctx.beginPath();
    ctx.arc(btn.x, btn.y, btn.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = active || highlighted ? accent : '#dce8f5';
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(btn.label, btn.x, btn.y + 5);
  }

  _hitCircle(x, y, circle) {
    const dx = x - circle.x;
    const dy = y - circle.y;
    return dx * dx + dy * dy <= (circle.radius + 8) * (circle.radius + 8);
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
