/**
 * Fixed + variable timestep game loop driven by requestAnimationFrame.
 */
export class GameLoop {
  /**
   * @param {object} [options]
   * @param {number} [options.fixedStep=1/60] Fixed simulation step in seconds.
   * @param {number} [options.maxDelta=0.05] Maximum clamped frame delta in seconds.
   * @param {(fixedDt: number) => void} [options.onFixedUpdate]
   * @param {(dt: number) => void} [options.onUpdate]
   * @param {(alpha: number) => void} [options.onRender]
   * @param {(metrics: { fps: number, frameTimeMs: number }) => void} [options.onFpsUpdate]
   * @param {(cb: FrameRequestCallback) => number} [options.raf]
   * @param {(id: number) => void} [options.cancelRaf]
   * @param {() => number} [options.now]
   * @param {Document | null} [options.doc]
   */
  constructor(options = {}) {
    this.fixedStep = options.fixedStep ?? 1 / 60;
    this.maxDelta = options.maxDelta ?? 0.05;

    this.onFixedUpdate = options.onFixedUpdate ?? (() => {});
    this.onUpdate = options.onUpdate ?? (() => {});
    this.onPausedUpdate = options.onPausedUpdate ?? (() => {});
    this.onRender = options.onRender ?? (() => {});
    this.onFpsUpdate = options.onFpsUpdate ?? (() => {});

    this._raf =
      options.raf ??
      ((cb) => globalThis.requestAnimationFrame(cb));
    this._cancelRaf =
      options.cancelRaf ??
      ((id) => globalThis.cancelAnimationFrame(id));
    this._now =
      options.now ??
      (() => (globalThis.performance ? globalThis.performance.now() : Date.now()));
    this._doc = options.doc !== undefined ? options.doc : (globalThis.document ?? null);

    this.isRunning = false;
    this.isPaused = false;
    this.elapsedTime = 0;
    this.tickCount = 0;
    this.fps = 0;
    this.frameTimeMs = 0;

    this._rafId = null;
    this._lastTimestamp = 0;
    this._accumulator = 0;
    this._fpsFrames = 0;
    this._fpsElapsed = 0;

    this._boundFrame = this._frame.bind(this);
    this._boundVisibilityChange = this._handleVisibilityChange.bind(this);
  }

  /**
   * Starts the animation loop.
   */
  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this._lastTimestamp = this._now();
    this._accumulator = 0;
    this._fpsFrames = 0;
    this._fpsElapsed = 0;

    if (this._doc && typeof this._doc.addEventListener === 'function') {
      this._doc.addEventListener('visibilitychange', this._boundVisibilityChange);
    }

    this._rafId = this._raf(this._boundFrame);
  }

  /**
   * Stops the animation loop and detaches listeners.
   */
  stop() {
    if (!this.isRunning) return;
    this.isRunning = false;

    if (this._rafId !== null) {
      this._cancelRaf(this._rafId);
      this._rafId = null;
    }

    if (this._doc && typeof this._doc.removeEventListener === 'function') {
      this._doc.removeEventListener('visibilitychange', this._boundVisibilityChange);
    }
  }

  /**
   * Pauses simulation updates while keeping rendering active.
   */
  pause() {
    this.isPaused = true;
    this._accumulator = 0;
  }

  /**
   * Resumes simulation updates cleanly without a delta spike.
   */
  resume() {
    if (!this.isPaused) return;
    this.isPaused = false;
    this._lastTimestamp = this._now();
    this._accumulator = 0;
  }

  /**
   * Toggles pause state.
   * @returns {boolean} New paused state.
   */
  togglePause() {
    if (this.isPaused) {
      this.resume();
    } else {
      this.pause();
    }
    return this.isPaused;
  }

  /**
   * Processes a single timestamp step (usable directly in deterministic tests).
   * @param {number} timestampMs
   */
  step(timestampMs) {
    const rawDt = Math.max(0, (timestampMs - this._lastTimestamp) / 1000);
    this._lastTimestamp = timestampMs;

    const dt = Math.min(rawDt, this.maxDelta);
    this.frameTimeMs = rawDt * 1000;

    this._fpsFrames += 1;
    this._fpsElapsed += rawDt;
    if (this._fpsElapsed >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsElapsed);
      this._fpsFrames = 0;
      this._fpsElapsed = 0;
      this.onFpsUpdate({ fps: this.fps, frameTimeMs: this.frameTimeMs });
    }

    if (!this.isPaused) {
      this.elapsedTime += dt;
      this._accumulator += dt;

      // Guard against spiral of death if fixedStep is very small
      let maxSubSteps = 5;
      while (this._accumulator >= this.fixedStep && maxSubSteps > 0) {
        this.onFixedUpdate(this.fixedStep);
        this._accumulator -= this.fixedStep;
        this.tickCount += 1;
        maxSubSteps -= 1;
      }

      this.onUpdate(dt);
    } else {
      this.onPausedUpdate(dt);
    }

    const alpha = this.fixedStep > 0 ? this._accumulator / this.fixedStep : 0;
    this.onRender(alpha);
  }

  _frame(timestampMs) {
    if (!this.isRunning) return;
    this.step(timestampMs);
    this._rafId = this._raf(this._boundFrame);
  }

  _handleVisibilityChange() {
    if (this._doc && !this._doc.hidden) {
      this._lastTimestamp = this._now();
      this._accumulator = 0;
    }
  }
}
