import { GAME_CONFIG } from '../config/gameConfig.js';
import { CanvasScaler } from './CanvasScaler.js';
import { GameLoop } from './GameLoop.js';
import { EventBus } from '../systems/EventBus.js';
import { InputManager } from '../systems/InputManager.js';
import { SceneManager } from '../systems/SceneManager.js';
import { AssetManager } from '../systems/AssetManager.js';
import { Camera2D } from '../systems/Camera2D.js';
import { SettingsSystem } from '../systems/SettingsSystem.js';
import { AudioSystem } from '../systems/AudioSystem.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { TitleScene } from '../scenes/TitleScene.js';
import { ShelterScene } from '../scenes/ShelterScene.js';

/**
 * Top-level game orchestrator wiring engine core and reusable systems.
 */
export class Game {
  /**
   * @param {object} options
   * @param {HTMLCanvasElement} options.canvas
   * @param {HTMLElement} [options.container]
   * @param {object} [options.config]
   * @param {Window | null} [options.win]
   * @param {Document | null} [options.doc]
   * @param {(cb: FrameRequestCallback) => number} [options.raf]
   * @param {(id: number) => void} [options.cancelRaf]
   * @param {() => number} [options.now]
   */
  constructor({ canvas, container, config = GAME_CONFIG, win, doc, raf, cancelRaf, now }) {
    if (!canvas) {
      throw new Error('Game requires a valid HTMLCanvasElement.');
    }

    this.config = config;
    this.canvas = canvas;
    this.container = container ?? canvas.parentElement;

    this.events = new EventBus();
    this.settings = new SettingsSystem(this.events);
    this.audio = new AudioSystem(this.events, this.settings);
    this.saveSystem = new SaveSystem(this.events);
    this.assets = new AssetManager(this.events);
    this.scaler = new CanvasScaler(this.canvas, this.container, {
      logicalWidth: config.logicalWidth,
      logicalHeight: config.logicalHeight,
      maxDpr: config.maxDpr,
      adaptiveOrientation: true,
      win,
      onResize: (layout) => {
        if (this.camera) {
          this.camera.viewportWidth = this.scaler.logicalWidth;
          this.camera.viewportHeight = this.scaler.logicalHeight;
        }
        this.input?.joystick?.layoutForViewport(
          this.scaler.logicalWidth,
          this.scaler.logicalHeight
        );
        this.scenes?.onResize(layout);
        this.events.emit('viewport:resized', layout);
      },
    });

    this.ctx = this.scaler.ctx;
    if (!this.ctx) {
      throw new Error('Failed to acquire 2D rendering context.');
    }

    this.input = new InputManager(this.canvas, this.scaler, win);
    this.input.onUserGesture = () => this.audio.unlock();
    this.camera = new Camera2D({
      viewportWidth: this.scaler.logicalWidth,
      viewportHeight: this.scaler.logicalHeight,
      worldBounds: config.worldBounds,
      shakeEnabled: this.settings.get('cameraShake'),
    });

    this.events.on('settings:changed', ({ key, value }) => {
      if (key === 'cameraShake') {
        this.camera.shakeEnabled = Boolean(value);
      }
    });

    this.loop = new GameLoop({
      fixedStep: config.fixedTimeStep,
      maxDelta: config.maxFrameDelta,
      doc,
      raf,
      cancelRaf,
      now,
      onFixedUpdate: (fixedDt) => this._fixedUpdate(fixedDt),
      onUpdate: (dt) => this._update(dt),
      onPausedUpdate: () => this._pausedUpdate(),
      onRender: (alpha) => this._render(alpha),
      onFpsUpdate: (metrics) => this.events.emit('loop:fps', metrics),
    });

    const sharedContext = {
      config: this.config,
      events: this.events,
      settings: this.settings,
      audio: this.audio,
      saveSystem: this.saveSystem,
      assets: this.assets,
      scaler: this.scaler,
      input: this.input,
      camera: this.camera,
      loop: this.loop,
      scenes: null,
    };

    this.scenes = new SceneManager(sharedContext);
    sharedContext.scenes = this.scenes;
    this.context = sharedContext;

    this.scenes
      .register('title', new TitleScene())
      .register('shelter', new ShelterScene());
  }

  /**
   * Initializes canvas scaling, input listeners, initial scene, and main loop.
   */
  start() {
    this.scaler.observe();
    this.input.attach();
    this.scenes.switchTo('title');
    this.loop.start();
    this.events.emit('game:started');
  }

  /**
   * Stops the game loop and tears down DOM listeners.
   */
  destroy() {
    this.loop.stop();
    this.input.destroy();
    this.scaler.destroy();
    this.audio.destroy();
    this.events.clear();
  }

  _fixedUpdate(fixedDt) {
    this.scenes.fixedUpdate(fixedDt);
  }

  _update(dt) {
    this.scenes.update(dt);
    this.input.endFrame();
  }

  _pausedUpdate() {
    if (typeof this.scenes.currentScene?.onPausedUpdate === 'function') {
      this.scenes.currentScene.onPausedUpdate(this.context);
    }
    this.input.endFrame();
  }

  _render(alpha) {
    this.scaler.applyTransform(this.ctx);
    this.ctx.clearRect(0, 0, this.scaler.logicalWidth, this.scaler.logicalHeight);
    this.scenes.render(this.ctx, alpha);
  }
}
