/**
 * Manages named scenes, lifecycle hooks, and optional fade transitions.
 */
export class SceneManager {
  /**
   * @param {object} context Shared engine context passed to scenes.
   */
  constructor(context = {}) {
    this.context = context;
    /** @type {Map<string, object>} */
    this._scenes = new Map();
    this.currentName = null;
    this.currentScene = null;

    this._transition = null;
  }

  /**
   * Registers a scene instance under a unique name.
   * @param {string} name
   * @param {object} scene
   */
  register(name, scene) {
    if (!name || !scene) {
      throw new Error('SceneManager.register requires a scene name and instance.');
    }
    this._scenes.set(name, scene);
    return this;
  }

  /**
   * Switches immediately or with a smooth fade transition to a registered scene.
   * @param {string} name
   * @param {any} [params]
   * @param {number} [fadeDuration=0] Total fade-out + fade-in duration in seconds.
   */
  switchTo(name, params = undefined, fadeDuration = 0) {
    if (!this._scenes.has(name)) {
      throw new Error(`Unknown scene "${name}".`);
    }

    if (fadeDuration <= 0 || !this.currentScene) {
      this._commitSwitch(name, params);
      return;
    }

    this._transition = {
      targetName: name,
      params,
      halfDuration: fadeDuration / 2,
      elapsed: 0,
      phase: 'out',
    };
  }

  /**
   * Runs fixed-timestep simulation for the active scene.
   * @param {number} fixedDt
   */
  fixedUpdate(fixedDt) {
    if (this.currentScene && typeof this.currentScene.fixedUpdate === 'function') {
      this.currentScene.fixedUpdate(fixedDt, this.context);
    }
  }

  /**
   * Updates the active scene and any running transition fade.
   * @param {number} dt
   */
  update(dt) {
    if (this._transition) {
      this._transition.elapsed += dt;
      if (
        this._transition.phase === 'out' &&
        this._transition.elapsed >= this._transition.halfDuration
      ) {
        this._commitSwitch(this._transition.targetName, this._transition.params);
        this._transition.phase = 'in';
        this._transition.elapsed = 0;
      } else if (
        this._transition.phase === 'in' &&
        this._transition.elapsed >= this._transition.halfDuration
      ) {
        this._transition = null;
      }
    }

    if (this.currentScene && typeof this.currentScene.update === 'function') {
      this.currentScene.update(dt, this.context);
    }
  }

  /**
   * Renders the active scene and transition fade overlay.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} alpha
   */
  render(ctx, alpha = 0) {
    if (this.currentScene && typeof this.currentScene.render === 'function') {
      this.currentScene.render(ctx, alpha, this.context);
    }

    if (this._transition) {
      const progress = Math.min(1, this._transition.elapsed / this._transition.halfDuration);
      const fadeAlpha = this._transition.phase === 'out' ? progress : 1 - progress;
      const width = this.context.config?.logicalWidth ?? 1280;
      const height = this.context.config?.logicalHeight ?? 720;

      ctx.save();
      ctx.fillStyle = `rgba(5, 9, 15, ${fadeAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  }

  /**
   * Notifies the active scene of viewport layout updates.
   * @param {object} layout
   */
  onResize(layout) {
    if (this.currentScene && typeof this.currentScene.onResize === 'function') {
      this.currentScene.onResize(layout, this.context);
    }
  }

  _commitSwitch(name, params) {
    if (this.currentScene && typeof this.currentScene.onExit === 'function') {
      this.currentScene.onExit(this.context);
    }

    this.currentName = name;
    this.currentScene = this._scenes.get(name);

    if (typeof this.currentScene.onEnter === 'function') {
      this.currentScene.onEnter(params, this.context);
    }

    this.context.events?.emit('scene:changed', { name, params });
  }
}
