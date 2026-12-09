import { VirtualJoystick } from './VirtualJoystick.js';

const PREVENT_DEFAULT_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
  'Tab',
]);

/**
 * Unified keyboard, pointer, and mobile virtual joystick input manager.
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

    this.joystick = new VirtualJoystick();

    this.pointer = {
      x: 0,
      y: 0,
      inside: false,
      isDown: false,
      wasPressed: false,
      wasReleased: false,
      button: 0,
      type: 'mouse',
    };
    this.wheelDelta = 0;
    this.onUserGesture = null;

    this._attached = false;
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onBlur = this.reset.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerLeave = this._handlePointerLeave.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onContextMenu = (e) => e.preventDefault();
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
      this.canvas.addEventListener('pointercancel', this._onPointerUp);
      this.canvas.addEventListener('pointerleave', this._onPointerLeave);
      this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
      this.canvas.addEventListener('contextmenu', this._onContextMenu);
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
      this.canvas.removeEventListener('pointercancel', this._onPointerUp);
      this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
      this.canvas.removeEventListener('wheel', this._onWheel);
      this.canvas.removeEventListener('contextmenu', this._onContextMenu);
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
   * Returns a clamped 2D directional vector combining WASD, Arrow keys, and virtual joystick.
   * @returns {{ x: number, y: number }}
   */
  getMovementVector() {
    let x = 0;
    let y = 0;

    if (this.isKeyDown('KeyA') || this.isKeyDown('ArrowLeft')) x -= 1;
    if (this.isKeyDown('KeyD') || this.isKeyDown('ArrowRight')) x += 1;
    if (this.isKeyDown('KeyW') || this.isKeyDown('ArrowUp')) y -= 1;
    if (this.isKeyDown('KeyS') || this.isKeyDown('ArrowDown')) y += 1;

    if (x !== 0 || y !== 0) {
      const mag = Math.hypot(x, y);
      return { x: x / mag, y: y / mag };
    }

    if (this.joystick.vector.x !== 0 || this.joystick.vector.y !== 0) {
      return { x: this.joystick.vector.x, y: this.joystick.vector.y };
    }

    return { x: 0, y: 0 };
  }

  /**
   * Returns true while sprint is held via Shift or mobile RUN button.
   */
  isSprintDown() {
    return (
      this.isKeyDown('ShiftLeft') ||
      this.isKeyDown('ShiftRight') ||
      this.joystick.sprintDown
    );
  }

  /**
   * Returns true on the frame Interact is triggered via E or mobile ACT button.
   */
  wasInteractPressed() {
    return this.wasKeyPressed('KeyE') || this.joystick.interactPressed;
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
    this.wheelDelta = 0;
    this.joystick.endFrame();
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
    this.wheelDelta = 0;
    this.joystick.reset();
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
    this.onUserGesture?.();
    this.pressKey(event.code);
  }

  _handleWheel(event) {
    event.preventDefault();
    this.wheelDelta += Math.sign(event.deltaY);
  }

  _handleKeyUp(event) {
    this.releaseKey(event.code);
  }

  _mapCoords(event) {
    if (this.scaler && typeof this.scaler.clientToLogical === 'function') {
      return this.scaler.clientToLogical(event.clientX, event.clientY);
    }
    return { x: event.clientX, y: event.clientY, inside: true };
  }

  _handlePointerMove(event) {
    const mapped = this._mapCoords(event);
    this.pointer.x = mapped.x;
    this.pointer.y = mapped.y;
    this.pointer.inside = mapped.inside;
    this.pointer.type = event.pointerType ?? 'mouse';

    this.joystick.handlePointerMove(mapped.x, mapped.y, event.pointerId ?? 0);
  }

  _handlePointerDown(event) {
    this.onUserGesture?.();
    const mapped = this._mapCoords(event);
    this.pointer.x = mapped.x;
    this.pointer.y = mapped.y;
    this.pointer.inside = mapped.inside;
    this.pointer.type = event.pointerType ?? 'mouse';

    const pointerId = event.pointerId ?? 0;
    const consumed = this.joystick.handlePointerDown(
      mapped.x,
      mapped.y,
      pointerId,
      this.pointer.type
    );

    if (consumed && this.canvas && typeof this.canvas.setPointerCapture === 'function') {
      try {
        this.canvas.setPointerCapture(pointerId);
      } catch {
        // Ignore synthetic pointerId in tests
      }
    }

    if (!consumed) {
      if (!this.pointer.isDown) {
        this.pointer.wasPressed = true;
      }
      this.pointer.isDown = true;
      this.pointer.button = event.button ?? 0;
    }

    if (this.canvas && typeof this.canvas.focus === 'function') {
      this.canvas.focus({ preventScroll: true });
    }
  }

  _handlePointerUp(event) {
    const mapped = this._mapCoords(event);
    this.pointer.x = mapped.x;
    this.pointer.y = mapped.y;
    this.pointer.inside = mapped.inside;

    const pointerId = event.pointerId ?? 0;
    this.joystick.handlePointerUp(pointerId);
    if (this.canvas && typeof this.canvas.releasePointerCapture === 'function') {
      try {
        this.canvas.releasePointerCapture(pointerId);
      } catch {
        // Ignore uncaptured pointerId
      }
    }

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
