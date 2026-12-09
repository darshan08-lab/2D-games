import test from 'node:test';
import assert from 'node:assert/strict';

import { computeCanvasLayout } from '../src/core/CanvasScaler.js';
import { GameLoop } from '../src/core/GameLoop.js';
import { EventBus } from '../src/systems/EventBus.js';
import { InputManager } from '../src/systems/InputManager.js';
import { SceneManager } from '../src/systems/SceneManager.js';
import { EntityManager } from '../src/systems/EntityManager.js';
import { Camera2D } from '../src/systems/Camera2D.js';
import { Game } from '../src/core/Game.js';
import { Entity } from '../src/entities/Entity.js';
import { Survivor } from '../src/entities/Survivor.js';
import { WeatherParticle } from '../src/entities/WeatherParticle.js';

test('computeCanvasLayout preserves 16:9 aspect ratio and clamps DPR', () => {
  const wide = computeCanvasLayout(1920, 800, 1280, 720, 3, 2);
  assert.equal(wide.cssHeight, 800);
  assert.equal(wide.cssWidth, 1422);
  assert.equal(wide.effectiveDpr, 2);
  assert.equal(wide.backingWidth, 2844);
  assert.equal(wide.backingHeight, 1600);

  const portrait = computeCanvasLayout(500, 900, 1280, 720, 1, 2);
  assert.equal(portrait.cssWidth, 500);
  assert.equal(portrait.cssHeight, 281);
  assert.equal(portrait.effectiveDpr, 1);
});

test('GameLoop clamps delta spikes, runs fixed ticks, and respects pause/stop', () => {
  let scheduledCb = null;
  let canceledId = null;
  let nowMs = 1000;
  let fixedTicks = 0;
  let lastUpdateDt = 0;
  let renders = 0;

  const loop = new GameLoop({
    fixedStep: 1 / 60,
    maxDelta: 0.05,
    now: () => nowMs,
    raf: (cb) => {
      scheduledCb = cb;
      return 42;
    },
    cancelRaf: (id) => {
      canceledId = id;
    },
    doc: null,
    onFixedUpdate: () => {
      fixedTicks += 1;
    },
    onUpdate: (dt) => {
      lastUpdateDt = dt;
    },
    onRender: () => {
      renders += 1;
    },
  });

  loop.start();
  assert.equal(loop.isRunning, true);
  assert.equal(typeof scheduledCb, 'function');

  // Huge 5-second jump should be clamped to 0.05s (3 fixed ticks at 60Hz)
  nowMs = 6000;
  loop.step(nowMs);
  assert.equal(lastUpdateDt, 0.05);
  assert.equal(fixedTicks, 3);
  assert.equal(renders, 1);

  loop.pause();
  nowMs = 6020;
  loop.step(nowMs);
  assert.equal(fixedTicks, 3);
  assert.equal(renders, 2);

  loop.resume();
  nowMs = 6037;
  loop.step(nowMs);
  assert.equal(fixedTicks, 4);

  loop.stop();
  assert.equal(loop.isRunning, false);
  assert.equal(canceledId, 42);
});

test('EventBus handles on, once, off, and safe emission', () => {
  const bus = new EventBus();
  const received = [];

  const off = bus.on('ping', (val) => received.push(`on:${val}`));
  bus.once('ping', (val) => received.push(`once:${val}`));

  bus.emit('ping', 1);
  bus.emit('ping', 2);
  off();
  bus.emit('ping', 3);

  assert.deepEqual(received, ['on:1', 'once:1', 'on:2']);
});

test('InputManager tracks edge states, normalized diagonal vector, and reset', () => {
  const input = new InputManager(null, null, null);
  input.pressKey('KeyW');
  input.pressKey('KeyD');

  assert.equal(input.wasKeyPressed('KeyW'), true);
  assert.equal(input.isKeyDown('KeyW'), true);

  const vec = input.getMovementVector();
  assert.ok(Math.abs(Math.hypot(vec.x, vec.y) - 1) < 1e-6);
  assert.ok(vec.x > 0 && vec.y < 0);

  input.endFrame();
  assert.equal(input.wasKeyPressed('KeyW'), false);
  assert.equal(input.isKeyDown('KeyW'), true);

  input.releaseKey('KeyW');
  assert.equal(input.wasKeyReleased('KeyW'), true);
  assert.equal(input.isKeyDown('KeyW'), false);

  input.reset();
  assert.deepEqual(input.getActiveKeys(), []);
});

test('SceneManager executes lifecycle hooks and timed fade transitions', () => {
  const events = new EventBus();
  const log = [];
  const scenes = new SceneManager({ events, config: { logicalWidth: 1280, logicalHeight: 720 } });

  scenes.register('a', {
    onEnter: () => log.push('a:enter'),
    onExit: () => log.push('a:exit'),
    update: () => log.push('a:update'),
  });
  scenes.register('b', {
    onEnter: (p) => log.push(`b:enter:${p}`),
    update: () => log.push('b:update'),
  });

  scenes.switchTo('a');
  scenes.switchTo('b', 'ok', 0.4);
  scenes.update(0.25); // crosses halfDuration (0.2s) -> switches to b
  scenes.update(0.25); // completes fade in

  assert.equal(scenes.currentName, 'b');
  assert.deepEqual(log, ['a:enter', 'a:exit', 'b:enter:ok', 'b:update', 'b:update']);
  assert.throws(() => scenes.switchTo('missing'), /Unknown scene/);
});

test('EntityManager handles deferred add/remove and zIndex sorting', () => {
  const manager = new EntityManager();
  const order = [];

  const high = new Entity({ zIndex: 10, tags: ['ui'] });
  high.render = () => order.push('high');

  const low = new Entity({ zIndex: 1, tags: ['world'] });
  low.render = () => order.push('low');
  low.update = () => {
    low.destroyed = true;
    manager.add(new Entity({ zIndex: 5, tags: ['spawned'] }));
  };

  manager.add(high);
  manager.add(low);
  manager.render({}, {});
  assert.deepEqual(order, ['low', 'high']);

  manager.update(0.016, {});
  assert.equal(manager.count, 2);
  assert.equal(manager.queryByTag('spawned').length, 1);
  assert.equal(manager.queryByTag('world').length, 0);
});

test('Camera2D clamps to world bounds and converts screen/world coordinates', () => {
  const camera = new Camera2D({
    viewportWidth: 1280,
    viewportHeight: 720,
    worldBounds: { width: 1920, height: 1080 },
  });

  camera.centerOn(0, 0);
  assert.equal(camera.x, 0);
  assert.equal(camera.y, 0);

  camera.centerOn(1920, 1080);
  assert.equal(camera.x, 640);
  assert.equal(camera.y, 360);

  const world = camera.screenToWorld(100, 50);
  const screen = camera.worldToScreen(world.x, world.y);
  assert.deepEqual(screen, { x: 100, y: 50 });

  camera.shake(12, 0.2);
  camera.update(0.25);
  assert.equal(camera._shakeTimer, 0);
});

test('Survivor respects walkBounds and WeatherParticle wraps vertically', () => {
  const input = new InputManager(null, null, null);
  const survivor = new Survivor(100, 100, { minX: 50, maxX: 150, minY: 50, maxY: 150 });

  input.pressKey('KeyD');
  survivor.update(5, { input });
  assert.equal(survivor.x, 150);

  const drop = new WeatherParticle(1280, 720);
  drop.y = 750;
  drop.update(0.016);
  assert.equal(drop.y, -24);
});

function createMockCanvasContext() {
  const noop = () => {};
  const gradient = { addColorStop: noop };
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    save: noop,
    restore: noop,
    scale: noop,
    translate: noop,
    setTransform: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
  };
}

test('Game boots, renders TitleScene, transitions to ShelterScene, and handles input & resize', () => {
  const ctx = createMockCanvasContext();
  let containerWidth = 1280;
  let containerHeight = 720;

  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: (type) => (type === '2d' ? ctx : null),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: containerWidth, height: containerHeight }),
    addEventListener: () => {},
    removeEventListener: () => {},
    focus: () => {},
  };
  const container = {
    getBoundingClientRect: () => ({ width: containerWidth, height: containerHeight }),
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container,
    win: {
      devicePixelRatio: 2,
      innerWidth: 1280,
      innerHeight: 720,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    doc: null,
    raf: () => 1,
    cancelRaf: () => {},
    now: () => nowMs,
  });

  game.start();
  assert.equal(game.loop.isRunning, true);
  assert.equal(game.scenes.currentName, 'title');
  assert.equal(canvas.width, 2560);
  assert.equal(canvas.height, 1440);

  // Step title scene and trigger transition with Enter
  nowMs += 16;
  game.loop.step(nowMs);
  game.input.pressKey('Enter');
  nowMs += 16;
  game.loop.step(nowMs);
  game.input.releaseKey('Enter');

  // Advance past half-fade (0.225s) into ShelterScene
  for (let i = 0; i < 15; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const shelterScene = game.scenes.currentScene;
  const startX = shelterScene.player.x;

  // Move survivor right, toggle debug overlay, trigger thunder shake, and pause
  game.input.pressKey('KeyD');
  game.input.pressKey('F3');
  game.input.pressKey('KeyR');
  nowMs += 50;
  game.loop.step(nowMs);
  assert.equal(shelterScene.showDebug, true);
  assert.ok(shelterScene.player.x > startX);

  game.input.pressKey('KeyP');
  nowMs += 16;
  game.loop.step(nowMs);
  assert.equal(game.loop.isPaused, true);

  // Responsive resize
  containerWidth = 800;
  containerHeight = 600;
  const layout = game.scaler.resize();
  assert.equal(layout.cssWidth, 800);
  assert.equal(layout.cssHeight, 450);

  game.destroy();
  assert.equal(game.loop.isRunning, false);
});
