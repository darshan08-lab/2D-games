const PREVENT_DEFAULT_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'Tab',
]);

/**
 * Unified keyboard and pointer input manager with per-frame edge detection.
 */
export class InputManager {
  /**
   * @param {HTMLCanvasElement | null} canvas
   * @param {{ clientToLogical: (x: number, y: number) => { x: number, y: number, inside: boolean } } | null} scaler
   * @param {Window | null} [win]
   */
  constructor(canvas, scaler, win) {
    this.canvas = canvas;
    this.scaler = scaler;
    this._win = win !== undefined ? win : (globalThis.window ?? null);

    this._keysDown = new Set();
    this._keysPressed = new Set();
    this._keysReleased = new Set();

    this.pointer = {
      x: 0,
      y: 0,
      inside: false,
      isDown: false,
      wasPressed: false,
      wasReleased: false,
      button: 0,
    };

    this._attached = false;
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = this.reset.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
  }

  /**
   * Attaches DOM input listeners.
   */
  attach() {
    if (this._attached) return;
    this._attached = true;

    if (this._win && typeof this._win.addEventListener === 'function') {
      this._win.addEventListener('keydown', this._onKeyDown);
      this._win.addEventListener('keyup', this._onKeyUp);
      this._win.addEventListener('blur', this._onBlur);
    }

    if (this.canvas && typeof this.canvas.addEventListener === 'function') {
      this.canvas.addEventListener('pointermove', this._onPointerMove);
      this.canvas.addEventListener('pointerdown', this._onPointerDown);
      this.canvas.addEventListener('pointerup', this._onPointerUp);
      this.canvas.addEventListener('pointerleave', this._onPointerLeave);
    }
  }

  /**
   * Detaches DOM input listeners.
   */
  destroy() {
    if (!this._attached) return;
    this._attached = false;

    if (this._win && typeof this._win.removeEventListener === 'function') {
      this._win.removeEventListener('keydown', this._onKeyDown);
      this._win.removeEventListener('keyup', this._onKeyUp);
      this._win.removeEventListener('blur', this._onBlur);
    }

    if (this.canvas && typeof this.canvas.removeEventListener === 'function') {
      this.canvas.removeEventListener('pointermove', this._onPointerMove);
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
      this.canvas.removeEventListener('pointerup', this._onPointerUp);
      this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
    }
  }

  /**
   * Returns true while a key code is held down.
   * @param {string} code KeyboardEvent.code (e.g. 'KeyW', 'Space')
   */
  isKeyDown(code) {
    return this._keysDown.has(code);
  }

  /**
   * Returns true only on the frame the key was pressed.
   * @param {string} code
   */
  wasKeyPressed(code) {
    return this._keysPressed.has(code);
  }

  /**
   * Returns true only on the frame the key was released.
   * @param {string} code
   */
  wasKeyReleased(code) {
    return this._keysReleased.has(code);
  }

  /**
   * Returns a normalized 2D directional vector from WASD / Arrow keys.
   * @returns {{ x: number, y: number }}
   */
  getMovementVector() {
    let x = 0;
    let y = 0;

    if (this.isKeyDown('KeyA') || this.isKeyDown('ArrowLeft')) x -= 1;
    if (this.isKeyDown('KeyD') || this.isKeyDown('ArrowRight')) x += 1;
    if (this.isKeyDown('KeyW') || this.isKeyDown('ArrowUp')) y -= 1;
    if (this.isKeyDown('KeyS') || this.isKeyDown('ArrowDown')) y += 1;

    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.SQRT2;
      x *= inv;
      y *= inv;
    }

    return { x, y };
  }

  /**
   * Lists currently held key codes (useful for debug telemetry).
   * @returns {string[]}
   */
  getActiveKeys() {
    return [...this._keysDown];
  }

  /**
   * Clears single-frame pressed/released states at the end of an update tick.
   */
  endFrame() {
    this._keysPressed.clear();
    this._keysReleased.clear();
    this.pointer.wasPressed = false;
    this.pointer.wasReleased = false;
  }

  /**
   * Clears all held and transient states (e.g. on window blur).
   */
  reset() {
    this._keysDown.clear();
    this._keysPressed.clear();
    this._keysReleased.clear();
    this.pointer.isDown = false;
    this.pointer.wasPressed = false;
    this.pointer.wasReleased = false;
  }

  /**
   * Programmatic key simulation helper (also used in tests).
   * @param {string} code
   */
  pressKey(code) {
    if (!this._keysDown.has(code)) {
      this._keysPressed.add(code);
    }
    this._keysDown.add(code);
  }

  /**
   * Programmatic key release helper (also used in tests).
   * @param {string} code
   */
  releaseKey(code) {
    if (this._keysDown.has(code)) {
      this._keysDown.delete(code);
      this._keysReleased.add(code);
    }
  }

  _handleKeyDown(event) {
    if (PREVENT_DEFAULT_CODES.has(event.code)) {
      event.preventDefault();
    }
    this.pressKey(event.code);
  }

  _handleKeyUp(event) {
    this.releaseKey(event.code);
  }

  _updatePointerCoords(event) {
    if (this.scaler && typeof this.scaler.clientToLogical === 'function') {
      const mapped = this.scaler.clientToLogical(event.clientX, event.clientY);
      this.pointer.x = mapped.x;
      this.pointer.y = mapped.y;
      this.pointer.inside = mapped.inside;
    } else {
      this.pointer.x = event.clientX;
      this.pointer.y = event.clientY;
      this.pointer.inside = true;
    }
  }

  _handlePointerMove(event) {
    this._updatePointerCoords(event);
  }

  _handlePointerDown(event) {
    this._updatePointerCoords(event);
    if (!this.pointer.isDown) {
      this.pointer.wasPressed = true;
    }
    this.pointer.isDown = true;
    this.pointer.button = event.button ?? 0;

    if (this.canvas && typeof this.canvas.focus === 'function') {
      this.canvas.focus({ preventScroll: true });
    }
  }

  _handlePointerUp(event) {
    this._updatePointerCoords(event);
    if (this.pointer.isDown) {
      this.pointer.wasReleased = true;
    }
    this.pointer.isDown = false;
  }

  _handlePointerLeave() {
    this.pointer.inside = false;
    if (this.pointer.isDown) {
      this.pointer.isDown = false;
      this.pointer.wasReleased = true;
    }
  }
}
