import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeCanvasLayout } from '../src/core/CanvasScaler.js';
import { GameLoop } from '../src/core/GameLoop.js';
import { EventBus } from '../src/systems/EventBus.js';
import { InputManager } from '../src/systems/InputManager.js';
import { SceneManager } from '../src/systems/SceneManager.js';
import { EntityManager } from '../src/systems/EntityManager.js';
import { Camera2D } from '../src/systems/Camera2D.js';
import { CollisionSystem } from '../src/systems/CollisionSystem.js';
import { VirtualJoystick } from '../src/systems/VirtualJoystick.js';
import { WildernessWorld } from '../src/world/WildernessWorld.js';
import { CampsiteWorld } from '../src/world/CampsiteWorld.js';
import { FloodedForestWorld } from '../src/world/FloodedForestWorld.js';
import { BlizzardWorld } from '../src/world/BlizzardWorld.js';
import { DesertWorld } from '../src/world/DesertWorld.js';
import { CoastalWorld } from '../src/world/CoastalWorld.js';
import { LightningValleyWorld } from '../src/world/LightningValleyWorld.js';
import { FrozenWildernessWorld } from '../src/world/FrozenWildernessWorld.js';
import { SupercellWorld } from '../src/world/SupercellWorld.js';
import { InventorySystem } from '../src/systems/InventorySystem.js';
import { LevelSystem } from '../src/systems/LevelSystem.js';
import { GatheringSystem } from '../src/systems/GatheringSystem.js';
import { CraftingSystem } from '../src/systems/CraftingSystem.js';
import { ConstructionSystem } from '../src/systems/ConstructionSystem.js';
import { StructuralSystem } from '../src/systems/StructuralSystem.js';
import { StormSystem } from '../src/systems/StormSystem.js';
import { WeatherSystem } from '../src/systems/WeatherSystem.js';
import { StormPhysicsSystem } from '../src/systems/StormPhysicsSystem.js';
import { SurvivalSystem } from '../src/systems/SurvivalSystem.js';
import { AudioSystem } from '../src/systems/AudioSystem.js';
import { SettingsSystem } from '../src/systems/SettingsSystem.js';
import { SaveSystem } from '../src/systems/SaveSystem.js';
import { Game } from '../src/core/Game.js';
import { Entity } from '../src/entities/Entity.js';
import { Survivor } from '../src/entities/Survivor.js';
import { WeatherParticle } from '../src/entities/WeatherParticle.js';
import {
  TreeProp,
  BushProp,
  RockProp,
  FiberPatchProp,
  PondEntity,
  AbandonedProp,
  BuildingBlock,
} from '../src/entities/WorldProp.js';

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
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    save: noop,
    restore: noop,
    scale: noop,
    rotate: noop,
    translate: noop,
    drawImage: noop,
    setTransform: noop,
    setLineDash: noop,
    clearRect: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    measureText: (text) => ({ width: String(text).length * 7 }),
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    quadraticCurveTo: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
  };
}

test('CollisionSystem blocks trees, rocks, buildings, and map boundaries with sliding', () => {
  const tree = new TreeProp(200, 200, 1);
  const rock = new RockProp(300, 200, 24);
  const building = new BuildingBlock({ x: 400, y: 150, width: 100, height: 100 });
  const colliders = [tree.collider, rock.collider, building.collider];
  const bounds = { minX: 15, maxX: 600, minY: 15, maxY: 600 };

  // Overlapping tree pushes out
  const treeRes = CollisionSystem.resolveMovement(205, 200, 15, colliders, bounds);
  assert.ok(treeRes.collided);
  assert.ok(Math.hypot(treeRes.x - tree.x, treeRes.y - tree.y) >= 15 + tree.collider.radius - 1e-5);

  // Overlapping rock pushes out
  const rockRes = CollisionSystem.resolveMovement(305, 200, 15, colliders, bounds);
  assert.ok(rockRes.collided);
  assert.ok(Math.hypot(rockRes.x - rock.x, rockRes.y - rock.y) >= 15 + rock.collider.radius - 1e-5);

  // Overlapping building pushes out along nearest edge
  const bldRes = CollisionSystem.resolveMovement(405, 200, 15, colliders, bounds);
  assert.ok(bldRes.collided);
  assert.ok(bldRes.x <= building.x - 15 + 1e-5);

  // Map boundaries clamp
  const boundRes = CollisionSystem.resolveMovement(-20, 700, 15, colliders, bounds);
  assert.equal(boundRes.x, 15);
  assert.equal(boundRes.y, 600);
  assert.equal(boundRes.collided, true);
});

test('Survivor handles 4-dir animation states, stamina drain/exhaustion/regen, and interaction range', () => {
  const input = new InputManager(null, null, null);
  const events = new EventBus();
  const colliders = [new BuildingBlock({ x: 1500, y: 0, width: 80, height: 200 }).collider];
  let interacted = 0;
  const interactables = [
    { id: 'gen', x: 140, y: 100, interactRadius: 20, onInteract: () => { interacted += 1; } },
  ];

  const survivor = new Survivor(100, 100, {
    walkBounds: { minX: 20, maxX: 2000, minY: 20, maxY: 500 },
    colliders,
  });

  // Walk up with ArrowUp
  input.pressKey('ArrowUp');
  survivor.update(0.1, { input, interactables, events });
  assert.equal(survivor.facing, 'up');
  assert.equal(survivor.animState, 'walk');

  // Sprint right with ShiftLeft + KeyD: starts in 'run', then exhausts stamina into 'walk'
  input.releaseKey('ArrowUp');
  input.pressKey('KeyD');
  input.pressKey('ShiftLeft');
  survivor.update(0.15, { input, interactables, events });
  assert.equal(survivor.facing, 'right');
  assert.equal(survivor.animState, 'run');

  for (let i = 0; i < 80; i += 1) {
    survivor.update(0.05, { input, interactables, events });
  }
  assert.equal(survivor.isExhausted, true);
  assert.equal(survivor.stamina, 0);
  assert.equal(survivor.animState, 'walk'); // Cannot sprint while exhausted

  // Keep moving into building at x=1500 and confirm collision stops the player
  for (let i = 0; i < 40; i += 1) {
    survivor.update(0.05, { input, interactables, events });
  }
  assert.ok(survivor.x <= 1500 - survivor.radius + 0.01);

  // Stop moving to regenerate stamina
  input.releaseKey('KeyD');
  input.releaseKey('ShiftLeft');
  for (let i = 0; i < 40; i += 1) {
    survivor.update(0.1, { input, interactables, events });
  }
  assert.equal(survivor.isExhausted, false);
  assert.ok(survivor.stamina > 20);

  // Trigger interaction when within range
  survivor.x = 120;
  survivor.y = 100;
  input.pressKey('KeyE');
  survivor.update(0.016, { input, interactables, events });
  assert.equal(interacted, 1);
});

test('VirtualJoystick supports touch auto-enable, analog stick, and RUN/ACT buttons', () => {
  const stick = new VirtualJoystick();
  assert.equal(stick.visible, false);

  // Touch down in stick zone activates virtual controls and steers right
  const consumed = stick.handlePointerDown(132, 570, 1, 'touch');
  assert.equal(consumed, true);
  assert.equal(stick.visible, true);

  stick.handlePointerMove(188, 570, 1);
  assert.ok(stick.vector.x > 0.9);
  assert.equal(Math.round(stick.vector.y), 0);

  // Simultaneous multi-touch on Sprint (RUN) and Interact (ACT)
  assert.equal(stick.handlePointerDown(1164, 582, 2, 'touch'), true);
  assert.equal(stick.sprintDown, true);
  assert.equal(stick.handlePointerDown(1068, 618, 3, 'touch'), true);
  assert.equal(stick.interactPressed, true);

  stick.endFrame();
  assert.equal(stick.interactPressed, false);

  stick.handlePointerUp(1);
  stick.handlePointerUp(2);
  stick.handlePointerUp(3);
  assert.deepEqual(stick.vector, { x: 0, y: 0 });
  assert.equal(stick.sprintDown, false);
});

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

  // Move survivor right, toggle debug overlay & virtual joystick, trigger thunder shake, and pause
  game.input.pressKey('KeyD');
  game.input.pressKey('F3');
  game.input.pressKey('KeyV');
  game.input.pressKey('KeyR');
  nowMs += 50;
  game.loop.step(nowMs);
  assert.equal(shelterScene.showDebug, true);
  assert.equal(game.input.joystick.visible, true);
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

test('WildernessWorld populates forests, bushes, ponds, and open buildings cleanly', () => {
  const world = new WildernessWorld({ width: 3200, height: 2200 });
  const manager = new EntityManager();
  const { colliders } = world.populate(manager);

  const trees = manager.queryByTag('tree');
  const bushes = manager.queryByTag('bush');
  const rocks = manager.queryByTag('rock');
  const ponds = manager.queryByTag('pond');
  const abandoned = manager.queryByTag('abandoned');

  assert.ok(trees.length >= 60);
  assert.ok(bushes.length >= 40);
  assert.ok(rocks.length >= 20);
  assert.equal(ponds.length, 2);
  assert.ok(abandoned.length >= 8);
  assert.ok(colliders.length > 150);

  // Check zone lookup
  assert.equal(world.getZoneAt(1600, 1050), 'Main Storm Shelter');
  assert.equal(world.getZoneAt(620, 1060), 'Abandoned Ranger Cabin');
  assert.equal(world.getZoneAt(2490, 890), 'Old Fuel Garage');
  assert.equal(world.getZoneAt(1600, 1745), 'South Relay Ruins');
  assert.equal(world.getZoneAt(520, 450), 'Northwest Forest Pond');

  // No trees or rocks inside Main Shelter interior
  const insideShelter = [...trees, ...rocks, ...bushes].filter(
    (e) =>
      e.x >= world.shelterBounds.x &&
      e.x <= world.shelterBounds.x + world.shelterBounds.width &&
      e.y >= world.shelterBounds.y &&
      e.y <= world.shelterBounds.y + world.shelterBounds.height
  );
  assert.equal(insideShelter.length, 0);

  // Pond collider blocks deep water at (520, 450)
  const pondBlock = CollisionSystem.resolveMovement(520, 450, 15, colliders, {
    minX: 20,
    maxX: 3180,
    minY: 20,
    maxY: 2180,
  });
  assert.equal(pondBlock.collided, true);

  // Open building interior in Ranger Cabin (620, 1060) is walkable without collision
  const cabinCenter = CollisionSystem.resolveMovement(620, 1060, 15, colliders, {
    minX: 20,
    maxX: 3180,
    minY: 20,
    maxY: 2180,
  });
  assert.equal(cabinCenter.collided, false);
});

test('EntityManager frustum-culls offscreen entities and ShelterScene scrolls camera', () => {
  const camera = new Camera2D({
    viewportWidth: 1280,
    viewportHeight: 720,
    worldBounds: { width: 3200, height: 2200 },
  });
  camera.centerOn(1600, 1050);

  const manager = new EntityManager();
  manager.add(new TreeProp(1600, 1050, 1, 'oak')); // visible
  manager.add(new BushProp(1660, 1080, 18, 'berry')); // visible
  manager.add(new TreeProp(100, 100, 1, 'pine')); // offscreen
  manager.add(new PondEntity(2800, 1900, 120, 80)); // offscreen

  const ctx = createMockCanvasContext();
  manager.render(ctx, { camera });
  assert.equal(manager.count, 4);
  assert.equal(manager.lastRenderedCount, 2);

  // Also test live ShelterScene camera scroll & culling via Game
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: () => {},
    removeEventListener: () => {},
    focus: () => {},
  };
  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  game.scenes.switchTo('shelter');
  const scene = game.scenes.currentScene;
  const initialCamY = game.camera.y;

  // Walk south out of the shelter doorway
  game.input.pressKey('KeyS');
  for (let i = 0; i < 30; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.ok(game.camera.y > initialCamY);
  assert.ok(scene.entities.lastRenderedCount < scene.entities.count);
  assert.ok(scene.interactables.length >= 6);

  game.destroy();
});

test('Resource gathering covers wood, stone, leaves, berries, fibers, water, tool gates, and respawns', () => {
  const events = new EventBus();
  const inventory = new InventorySystem(events);
  const gathering = new GatheringSystem(inventory, events);
  const input = new InputManager(null, null, null);
  const player = new Survivor(100, 100, { walkBounds: { minX: 0, maxX: 800, minY: 0, maxY: 800 } });

  const pine = new TreeProp(135, 100, 1, 'pine');
  const rock = new RockProp(135, 130, 22, 'slate');
  const berryBush = new BushProp(75, 100, 18, 'berry');
  const brambleBush = new BushProp(75, 135, 18, 'bramble');
  const reeds = new FiberPatchProp(100, 70);
  const pond = new PondEntity(100, 220, 90, 70);
  const waterSpot = pond.waterNodes[0]; // North shoreline at y = 220 - 59.5 = 160.5

  const nodes = [pine, rock, berryBush, brambleBush, reeds, waterSpot];
  gathering.setNodes(nodes);

  // 1. Tree requires Hatchet ('axe')
  assert.equal(gathering.tryStartGather(player, pine), false);
  assert.match(gathering.popups.at(-1).text, /Need Hatchet/);

  inventory.equipTool('axe');
  assert.equal(gathering.tryStartGather(player, pine), true);
  player.update(0.1, { input, inventory, gathering, interactables: nodes, events });
  assert.equal(player.animState, 'chop');
  gathering.update(1.0, {});
  assert.equal(inventory.getCount('wood'), 3);
  assert.equal(pine.depleted, true);

  // 2. Rock requires Pickaxe ('pickaxe')
  assert.equal(gathering.tryStartGather(player, rock), false);
  assert.match(gathering.popups.at(-1).text, /Need Pickaxe/);

  inventory.equipTool('pickaxe');
  assert.equal(gathering.tryStartGather(player, rock), true);
  player.update(0.1, { input, inventory, gathering, interactables: nodes, events });
  assert.equal(player.animState, 'mine');
  gathering.update(1.0, {});
  assert.equal(inventory.getCount('stone'), 2);
  assert.equal(rock.depleted, true);

  // 3. Bushes yield Berries & Leaves
  inventory.equipTool('hands');
  assert.equal(gathering.tryStartGather(player, berryBush), true);
  gathering.update(0.6, {});
  assert.equal(inventory.getCount('berries'), 2);
  assert.equal(inventory.getCount('leaves'), 1);

  assert.equal(gathering.tryStartGather(player, brambleBush), true);
  gathering.update(0.6, {});
  assert.equal(inventory.getCount('leaves'), 3);
  assert.equal(brambleBush.depleted, true);

  // 4. FiberPatchProp yields Plant Fibers
  assert.equal(gathering.tryStartGather(player, reeds), true);
  gathering.update(0.6, {});
  assert.equal(inventory.getCount('fiber'), 3);
  assert.equal(reeds.depleted, true);

  // 5. Pond shoreline WaterSourceNode yields Water
  assert.equal(gathering.tryStartGather(player, waterSpot), true);
  player.update(0.1, { input, inventory, gathering, interactables: nodes, events });
  assert.equal(player.animState, 'water');
  gathering.update(0.7, {});
  assert.equal(inventory.getCount('water'), 2);
  assert.equal(waterSpot.depleted, true);

  // 6. Respawning restores depleted nodes after timer elapses
  gathering.update(35, {});
  assert.equal(waterSpot.depleted, false);
  assert.equal(reeds.depleted, false);
  assert.equal(berryBush.depleted, false);
  assert.equal(pine.depleted, false);
  assert.equal(rock.depleted, false);
});

test('Desktop hotkeys/clicks and mobile virtual ACT button trigger tool switch and gathering', () => {
  const ctx = createMockCanvasContext();
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: () => {},
    removeEventListener: () => {},
    focus: () => {},
  };
  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  game.scenes.switchTo('shelter');
  const scene = game.scenes.currentScene;

  // Desktop key 'Digit2' equips Hatchet
  game.input.pressKey('Digit2');
  nowMs += 20;
  game.loop.step(nowMs);
  game.input.releaseKey('Digit2');
  assert.equal(scene.inventory.equippedTool.id, 'axe');

  // Render once so hotbar slot rects are populated, then click slot 3 (Pickaxe)
  const slot3 = scene._hotbarSlotRects[2];
  scene._handlePointerClick(slot3.x + 10, slot3.y + 10, game.context);
  assert.equal(scene.inventory.equippedTool.id, 'pickaxe');

  // Position player next to a FiberPatchProp and trigger via mobile virtual ACT button
  const fiberNode = scene.entities.queryByTag('fiber')[0];
  scene.player.x = fiberNode.x;
  scene.player.y = fiberNode.y + 24;
  game.input.joystick.setVisible(true);
  game.input.joystick.handlePointerDown(1068, 618, 9, 'touch');

  for (let i = 0; i < 20; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.ok(scene.inventory.getCount('fiber') >= 2);

  game.destroy();
});

test('CraftingSystem tests all 7 recipes, prevents insufficient crafts, and deducts atomically', () => {
  const events = new EventBus();
  const inventory = new InventorySystem(events);
  const gathering = new GatheringSystem(inventory, events);
  const crafting = new CraftingSystem(inventory, events);
  const entities = new EntityManager();
  const colliders = [];
  const interactables = [];
  const player = new Survivor(400, 400, { walkBounds: { minX: 0, maxX: 1000, minY: 0, maxY: 1000 } });

  // Attempt crafting with 0 resources -> blocked and nothing deducted
  for (const recipe of crafting.recipes) {
    const res = crafting.craft(recipe.id, { player, entities, colliders, interactables });
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'insufficient-materials');
  }
  assert.equal(inventory.getCount('wood'), 0);

  // Give exact materials for all 7 recipes:
  // wooden_axe: 3 wood, 1 stone, 2 fiber
  // stone_hammer: 2 wood, 3 stone, 1 fiber
  // rope: 3 fiber -> +1 rope
  // wooden_planks: 2 wood -> +2 wooden_planks
  // campfire: 4 wood, 3 stone, 2 leaves
  // rainwater_collector: 2 wooden_planks, 1 rope, 3 leaves
  // repair_tools: 1 wooden_planks, 1 stone, 1 rope (need extra rope + plank first)
  inventory.addBundle({
    wood: 13,
    stone: 8,
    fiber: 9,
    leaves: 5,
  });

  // 1. Craft wooden_axe -> upgrades 'axe' to Wooden Axe (tier 2, +1 wood bonus, faster chop)
  const axeRes = crafting.craft('wooden_axe');
  assert.equal(axeRes.ok, true);
  assert.equal(inventory.getTool('axe').name, 'Wooden Axe');
  assert.equal(inventory.getTool('axe').tier, 2);
  assert.equal(inventory.getCount('wood'), 10);

  // Verify Wooden Axe grants +1 bonus wood (4 instead of 3) and drains durability
  const pine = new TreeProp(430, 400, 1, 'pine');
  gathering.setNodes([pine]);
  assert.equal(gathering.tryStartGather(player, pine), true);
  gathering.update(0.6, {});
  assert.equal(inventory.getCount('wood'), 14);
  assert.equal(inventory.getTool('axe').durability, 130);

  // 2. Craft stone_hammer -> unlocks Stone Hammer [4] and mines rocks with +1 stone bonus
  const hammerRes = crafting.craft('stone_hammer');
  assert.equal(hammerRes.ok, true);
  const hammer = inventory.getTool('stone_hammer');
  assert.equal(hammer.unlocked, true);
  assert.equal(inventory.equippedTool.id, 'stone_hammer');

  const rock = new RockProp(430, 430, 22, 'slate');
  gathering.setNodes([rock]);
  assert.equal(gathering.tryStartGather(player, rock), true);
  gathering.update(0.7, {});
  assert.equal(inventory.getCount('stone'), 7); // 8 - 1 (axe) - 3 (hammer) + 3 (2+1 bonus)
  assert.equal(hammer.durability, 150);

  // 3. Craft rope (twice so we have 1 for collector and 1 for repair_tools)
  assert.equal(crafting.craft('rope').ok, true);
  assert.equal(crafting.craft('rope').ok, true);
  assert.equal(inventory.getCount('rope'), 2);
  assert.equal(inventory.getCount('fiber'), 0); // 9 - 2 - 1 - 6 = 0

  // 4. Craft wooden_planks (twice -> 4 planks)
  assert.equal(crafting.craft('wooden_planks').ok, true);
  assert.equal(crafting.craft('wooden_planks').ok, true);
  assert.equal(inventory.getCount('wooden_planks'), 4);

  // 5. Craft campfire -> places CampfireStructure in world with collider & interactable
  const campfireRes = crafting.craft('campfire', { player, entities, colliders, interactables });
  assert.equal(campfireRes.ok, true);
  assert.equal(entities.queryByTag('campfire').length, 1);
  assert.equal(colliders.length, 1);
  assert.equal(interactables.length, 1);

  // Move player slightly so rainwater_collector places in another clear spot
  player.x = 600;
  // 6. Craft rainwater_collector -> reinforced by Stone Hammer, generates Water passively
  const collectorRes = crafting.craft('rainwater_collector', {
    player,
    entities,
    colliders,
    interactables,
  });
  assert.equal(collectorRes.ok, true);
  const collector = entities.queryByTag('rainwater_collector')[0];
  assert.equal(collector.reinforced, true);
  const waterBefore = inventory.getCount('water');
  collector.update(3.0);
  const collected = collector.onInteract(player, { inventory, gathering });
  assert.ok(collected >= 2);
  assert.equal(inventory.getCount('water'), waterBefore + collected);

  // 7. Craft repair_tools -> restores durability on damaged Axe & Stone Hammer to 100%
  assert.ok(inventory.getTool('axe').durability < inventory.getTool('axe').maxDurability);
  const repairRes = crafting.craft('repair_tools');
  assert.equal(repairRes.ok, true);
  assert.equal(inventory.getTool('axe').durability, inventory.getTool('axe').maxDurability);
  assert.equal(hammer.durability, hammer.maxDurability);

  // Structure placement failure should NOT deduct resources
  inventory.addBundle({ wood: 4, stone: 3, leaves: 2 });
  const blockedRes = crafting.craft('campfire', {
    player: { x: 10, y: 10, walkBounds: { minX: 100, maxX: 100, minY: 100, maxY: 100 }, facingVector: { x: 1, y: 0 } },
    entities,
    colliders: [{ type: 'rect', x: 0, y: 0, width: 500, height: 500 }],
    interactables,
  });
  assert.equal(blockedRes.ok, false);
  assert.equal(blockedRes.reason, 'no-space');
  assert.equal(inventory.getCount('wood') >= 4, true);
});

test('Crafting UI opens with C, renders recipes, and crafts via UI click', () => {
  const ctx = createMockCanvasContext();
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: () => {},
    removeEventListener: () => {},
    focus: () => {},
  };
  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  game.scenes.switchTo('shelter');
  const scene = game.scenes.currentScene;
  scene.inventory.addResource('fiber', 3);

  // Open crafting panel with KeyC and render to populate hitboxes
  game.input.pressKey('KeyC');
  nowMs += 20;
  game.loop.step(nowMs);
  game.input.releaseKey('KeyC');
  assert.equal(scene.showCrafting, true);

  // Click recipe row 2 ('rope') and click CRAFT button
  const ropeRow = scene._craftingHitboxes.rowRects[2];
  scene._handlePointerClick(ropeRow.x + 10, ropeRow.y + 10, game.context);
  assert.equal(scene.crafting.selectedRecipe.id, 'rope');

  const craftBtn = scene._craftingHitboxes.craftButtonRect;
  scene._handlePointerClick(craftBtn.x + 10, craftBtn.y + 10, game.context);
  assert.equal(scene.inventory.getCount('rope'), 1);
  assert.equal(scene.inventory.getCount('fiber'), 0);

  game.destroy();
});

test('ConstructionSystem builds complete shelter, prevents overlaps, and connects door/collision', () => {
  const events = new EventBus();
  const inventory = new InventorySystem(events);
  const construction = new ConstructionSystem(inventory, events);
  const entities = new EntityManager();
  const colliders = [new TreeProp(900, 900, 1, 'pine').collider];
  const interactables = [];
  const player = new Survivor(400, 400, {
    walkBounds: { minX: 0, maxX: 3200, minY: 0, maxY: 2200 },
    colliders,
  });
  const ctxObj = {
    player,
    entities,
    colliders,
    interactables,
    worldBounds: { width: 3200, height: 2200 },
  };

  // Grid snapping & rotation (56px grid)
  const snapped = construction.snapToGrid(570, 575);
  assert.deepEqual(snapped, { gridX: 10, gridY: 10 });
  assert.equal(construction.rotate(), 90);
  assert.equal(construction.rotate(), 180);
  assert.equal(construction.rotate(), 270);
  assert.equal(construction.rotate(), 0);

  // Move player inside range of cell (10, 10) -> (560..616, 560..616)
  player.x = 500;
  player.y = 500;

  // Insufficient materials prevents placement & deducts nothing
  const noMats = construction.placePiece('wooden_foundation', 10, 10, 0, ctxObj);
  assert.equal(noMats.ok, false);
  assert.equal(noMats.reason, 'Need Materials');

  // Give materials to construct a complete 1-cell shelter enclosure + support
  inventory.addBundle({
    wooden_planks: 16,
    wood: 10,
    stone: 4,
    leaves: 4,
    rope: 4,
  });

  // 1. Place Wooden Foundation at (10, 10)
  assert.equal(construction.placePiece('wooden_foundation', 10, 10, 0, ctxObj).ok, true);
  // Prevent overlapping duplicate foundation
  const dupFound = construction.placePiece('wooden_foundation', 10, 10, 0, ctxObj);
  assert.equal(dupFound.ok, false);
  assert.equal(dupFound.reason, 'Overlap: Foundation');

  // 2. Place North, East, West Wooden Walls + South Wooden Door on (10, 10)
  assert.equal(construction.placePiece('wooden_wall', 10, 10, 0, ctxObj).ok, true);
  assert.equal(construction.placePiece('wooden_wall', 10, 10, 90, ctxObj).ok, true);
  assert.equal(construction.placePiece('wooden_wall', 10, 10, 270, ctxObj).ok, true);
  const doorRes = construction.placePiece('wooden_door', 10, 10, 180, ctxObj);
  assert.equal(doorRes.ok, true);

  // Prevent overlapping parallel wall on the same edge
  const dupWall = construction.placePiece('wooden_wall', 10, 10, 0, ctxObj);
  assert.equal(dupWall.ok, false);
  assert.equal(dupWall.reason, 'Overlap: Wall/Door');

  // 3. Place Roof Panel & Reinforcement Support on the same foundation cell
  assert.equal(construction.placePiece('roof_panel', 10, 10, 90, ctxObj).ok, true);
  assert.equal(construction.placePiece('reinforcement_support', 10, 10, 0, ctxObj).ok, true);
  assert.equal(construction.placedPieces.length, 7);

  // Prevent placing solid wall over tree obstacle or player body or out of range
  const treeSnap = construction.snapToGrid(900, 900);
  const farCheck = construction.placePiece('wooden_wall', treeSnap.gridX, treeSnap.gridY, 0, ctxObj);
  assert.equal(farCheck.ok, false);
  assert.equal(farCheck.reason, 'Out of Range');

  player.x = 850;
  player.y = 880;
  const treeBlock = construction.placePiece('wooden_wall', treeSnap.gridX, treeSnap.gridY, 0, ctxObj);
  assert.equal(treeBlock.ok, false);
  assert.equal(treeBlock.reason, 'Blocked by Obstacle');

  player.x = 920;
  player.y = 900;
  const playerSnap = construction.snapToGrid(player.x, player.y);
  const playerBlock = construction.placePiece('wooden_wall', playerSnap.gridX, playerSnap.gridY, 0, ctxObj);
  assert.equal(playerBlock.ok, false);
  assert.equal(playerBlock.reason, 'Player Blocking');

  // Closed door blocks movement; opening door disables its collider cleanly
  const door = doorRes.piece;
  assert.equal(door.collider.disabled, false);
  const closedHit = CollisionSystem.resolveMovement(door.x, door.y, 15, colliders, null);
  assert.equal(closedHit.collided, true);

  door.onInteract(player, {});
  assert.equal(door.isOpen, true);
  assert.equal(door.collider.disabled, true);
  const openHit = CollisionSystem.resolveMovement(door.x, door.y, 15, colliders, null);
  assert.equal(openHit.collided, false);
});

test('Build Mode works with keyboard, mouse, and touch UI controls in ShelterScene', () => {
  const ctx = createMockCanvasContext();
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: () => {},
    removeEventListener: () => {},
    focus: () => {},
  };
  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  game.scenes.switchTo('shelter');
  const scene = game.scenes.currentScene;
  scene.inventory.addBundle({ wooden_planks: 6, wood: 2, leaves: 2 });

  // Toggle Build Mode via KeyB and render Build Bar hitboxes
  game.input.pressKey('KeyB');
  nowMs += 20;
  game.loop.step(nowMs);
  game.input.releaseKey('KeyB');
  assert.equal(scene.construction.buildMode, true);

  // Keyboard select Wood Wall (Digit2) and rotate (KeyQ)
  game.input.pressKey('Digit2');
  game.input.pressKey('KeyQ');
  nowMs += 20;
  game.loop.step(nowMs);
  game.input.releaseKey('Digit2');
  game.input.releaseKey('KeyQ');
  assert.equal(scene.construction.selectedPiece.id, 'wooden_wall');
  assert.equal(scene.construction.rotationDeg, 90);

  // Keyboard place via Space
  game.input.pressKey('Space');
  nowMs += 20;
  game.loop.step(nowMs);
  game.input.releaseKey('Space');
  assert.equal(scene.construction.placedPieces.length, 1);

  // Touch/Mouse click on Foundation slot (0) and PLACE button in Build Bar
  const foundRect = scene._buildUiHitboxes.pieceRects[0];
  scene._handlePointerClick(foundRect.x + 10, foundRect.y + 10, game.context);
  assert.equal(scene.construction.selectedPiece.id, 'wooden_foundation');

  const placeRect = scene._buildUiHitboxes.placeRect;
  scene._handlePointerClick(placeRect.x + 10, placeRect.y + 10, game.context);
  assert.equal(scene.construction.placedPieces.length, 2);

  game.destroy();
});

test('StructuralSystem evaluates weak vs strong shelter designs, storm damage, and material repairs', () => {
  const events = new EventBus();
  const inventory = new InventorySystem(events);
  const structural = new StructuralSystem(inventory, events);
  const construction = new ConstructionSystem(inventory, events, undefined, {
    gridSize: 56,
    maxBuildRange: 400,
    structural,
  });
  const entities = new EntityManager();
  const colliders = [];
  const interactables = [];
  const player = new Survivor(450, 450, {
    walkBounds: { minX: 0, maxX: 3200, minY: 0, maxY: 2200 },
  });
  const ctxObj = {
    player,
    entities,
    colliders,
    interactables,
    structural,
    worldBounds: { width: 3200, height: 2200 },
  };

  inventory.addBundle({
    wooden_planks: 30,
    wood: 20,
    stone: 10,
    leaves: 10,
    rope: 10,
  });

  // Design A (Weak / Unsupported): floating roof & isolated wall on bare dirt
  const weakWall = construction.placePiece('wooden_wall', 5, 5, 0, ctxObj).piece;
  const weakRoof = construction.placePiece('roof_panel', 5, 8, 0, ctxObj).piece;
  assert.equal(weakWall.isUnstable, true);
  assert.equal(weakRoof.isUnstable, true);
  assert.equal(weakRoof.supportScore, 0);

  // Design B (Strong / Reinforced): foundation + 3 walls + door + roof + support at cell (10, 10)
  player.x = 450;
  player.y = 450;
  const strongFound = construction.placePiece('wooden_foundation', 10, 10, 0, ctxObj).piece;
  const strongWall = construction.placePiece('wooden_wall', 10, 10, 0, ctxObj).piece;
  construction.placePiece('wooden_wall', 10, 10, 90, ctxObj);
  construction.placePiece('wooden_wall', 10, 10, 270, ctxObj);
  construction.placePiece('wooden_door', 10, 10, 180, ctxObj);
  construction.placePiece('reinforcement_support', 10, 10, 0, ctxObj);
  const strongRoof = construction.placePiece('roof_panel', 10, 10, 0, ctxObj).piece;

  assert.equal(strongFound.isUnstable, false);
  assert.equal(strongWall.isUnstable, false);
  assert.equal(strongRoof.isUnstable, false);
  assert.ok(strongRoof.stormResistance > weakRoof.stormResistance + 0.4);
  assert.ok(strongWall.stormResistance > weakWall.stormResistance + 0.3);

  // Apply a 30-damage storm squall: weak unsupported roof takes far higher % damage than strong roof
  const weakBefore = weakRoof.health;
  const strongBefore = strongRoof.health;
  structural.applyStormDamage(construction.placedPieces, 30, {});
  const weakLoss = weakBefore - weakRoof.health;
  const strongLoss = strongBefore - strongRoof.health;
  assert.ok(weakLoss > strongLoss * 2.5);
  assert.ok(weakRoof.damageShakeTimer > 0);

  // Severe squall collapses unsupported weak roof while strong roof survives
  structural.applyStormDamage(construction.placedPieces, 50, {});
  assert.equal(weakRoof.destroyed, true);
  assert.equal(strongRoof.destroyed, false);

  // Material-based repair: light vs heavy cost + insufficient-material protection
  const repairCost = structural.getRepairCost(strongWall);
  assert.ok(Object.keys(repairCost).length > 0);

  // Drain wood/planks temporarily -> repair fails without deducting
  const savedWood = inventory.getCount('wood');
  const savedPlanks = inventory.getCount('wooden_planks');
  inventory.consumeBundle({ wood: savedWood, wooden_planks: savedPlanks });
  const failRepair = structural.repairPiece(strongWall, {});
  assert.equal(failRepair.ok, false);
  assert.equal(failRepair.reason, 'insufficient-materials');

  // Give exact repair cost -> repair restores full health and triggers glow
  inventory.addBundle(repairCost);
  const okRepair = structural.repairPiece(strongWall, {});
  assert.equal(okRepair.ok, true);
  assert.equal(strongWall.health, strongWall.maxHealth);
  assert.ok(strongWall.repairGlowTimer > 0);
});

test('ShelterScene storm squall damages shelter and KeyF repairs nearest damaged piece', () => {
  const ctx = createMockCanvasContext();
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: () => {},
    removeEventListener: () => {},
    focus: () => {},
  };
  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  game.scenes.switchTo('shelter');
  const scene = game.scenes.currentScene;
  scene.inventory.addBundle({ wooden_planks: 6, wood: 6 });

  // Place a wooden wall near player
  const grid = scene.construction.snapToGrid(scene.player.x + 56, scene.player.y);
  const built = scene.construction.placePiece('wooden_wall', grid.gridX, grid.gridY, 0, {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    structural: scene.structural,
    worldBounds: game.config.worldBounds,
  });
  assert.equal(built.ok, true);
  const wall = built.piece;

  // Trigger storm squall via KeyR
  game.input.pressKey('KeyR');
  nowMs += 20;
  game.loop.step(nowMs);
  game.input.releaseKey('KeyR');
  assert.ok(wall.health < wall.maxHealth);

  // Repair nearest damaged piece via KeyF
  game.input.pressKey('KeyF');
  nowMs += 20;
  game.loop.step(nowMs);
  game.input.releaseKey('KeyF');
  assert.equal(wall.health, wall.maxHealth);

  game.destroy();
});

test('StormSystem progresses through preparation stages, warnings, pause/resume, and auto-activates storm', () => {
  const events = new EventBus();
  const stageLog = [];
  let activated = 0;
  let ended = 0;

  events.on('storm:stageChanged', ({ stage }) => stageLog.push(stage.id));
  events.on('storm:activated', () => { activated += 1; });
  events.on('storm:ended', () => { ended += 1; });

  const storm = new StormSystem(events);
  storm.reset(100, 20);

  assert.equal(storm.phase, 'preparation');
  assert.equal(storm.currentStage.id, 'calm_prep');
  assert.equal(StormSystem.formatTime(storm.remainingSeconds), '01:40');

  const calmWind = storm.environment.windVx;
  const calmRain = storm.environment.rainIntensity;

  // Advance 45s -> 55s remaining (rising_winds)
  for (let i = 0; i < 180; i += 1) storm.update(0.25);
  assert.equal(storm.currentStage.id, 'rising_winds');
  assert.ok(storm.environment.windVx < calmWind);
  assert.ok(storm.environment.rainIntensity > calmRain);

  // Pause freezes remainingSeconds cleanly
  storm.pause();
  const frozenAt = storm.remainingSeconds;
  storm.update(0.25);
  storm.update(0.25);
  assert.equal(storm.remainingSeconds, frozenAt);
  storm.resume();

  // Advance 30s -> 25s remaining (squall_warning)
  for (let i = 0; i < 120; i += 1) storm.update(0.25);
  assert.equal(storm.currentStage.id, 'squall_warning');

  // Advance 16s -> 9s remaining (final warning)
  for (let i = 0; i < 64; i += 1) storm.update(0.25);
  assert.equal(storm.activeWarning.title, 'FINAL WARNING');

  // Advance remaining 10s -> automatic storm activation
  for (let i = 0; i < 40; i += 1) storm.update(0.25);
  assert.equal(storm.phase, 'active');
  assert.equal(storm.currentStage.id, 'storm_active');
  assert.equal(activated, 1);
  assert.ok(storm.environment.stormDps > 0);

  // Advance full 20s storm duration -> storm ends
  for (let i = 0; i < 80; i += 1) storm.update(0.25);
  assert.equal(storm.phase, 'ended');
  assert.equal(ended, 1);
  assert.deepEqual(stageLog, ['rising_winds', 'squall_warning', 'storm_active']);
});

test('ShelterScene runs full preparation-to-storm transition and handles pause/resume without timer jump', () => {
  const ctx = createMockCanvasContext();
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: () => {},
    removeEventListener: () => {},
    focus: () => {},
  };
  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  game.scenes.switchTo('shelter', { preparationDuration: 3, stormDuration: 5 });
  const scene = game.scenes.currentScene;

  // Build an outdoor roof panel & check shelter exposure detection
  scene.inventory.addBundle({ wooden_planks: 6, leaves: 4 });
  const roofGrid = scene.construction.snapToGrid(scene.player.x, 1400);
  scene.player.y = 1380;
  const roofRes = scene.construction.placePiece('roof_panel', roofGrid.gridX, roofGrid.gridY, 0, {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    structural: scene.structural,
    worldBounds: game.config.worldBounds,
  });
  assert.equal(roofRes.ok, true);
  const roof = roofRes.piece;

  // Standing under built roof counts as SHELTERED
  scene.player.x = roof.x;
  scene.player.y = roof.y;
  assert.equal(
    scene.storm.isPlayerSheltered(scene.player, scene.shelterBounds, scene.construction.placedPieces).sheltered,
    true
  );

  // Pause via KeyP, simulate 10s elapsed wall clock, resume -> countdown must NOT jump
  game.input.pressKey('KeyP');
  nowMs += 16;
  game.loop.step(nowMs);
  game.input.releaseKey('KeyP');
  assert.equal(game.loop.isPaused, true);
  const pausedRemaining = scene.storm.remainingSeconds;

  nowMs += 10000;
  game.loop.step(nowMs);
  assert.equal(scene.storm.remainingSeconds, pausedRemaining);

  game.input.pressKey('KeyP');
  nowMs += 16;
  game.loop.step(nowMs);
  game.input.releaseKey('KeyP');
  assert.equal(game.loop.isPaused, false);

  // Advance 3.5s in 50ms steps -> countdown hits 0 and automatically activates storm
  const initialRainIntensity = scene.weather.current.rainIntensity;
  for (let i = 0; i < 80; i += 1) {
    nowMs += 50;
    game.loop.step(nowMs);
  }

  assert.equal(scene.storm.phase, 'active');
  assert.equal(scene.weather.targetCondition.id, 'thunderstorm');
  assert.ok(scene.weather.current.rainIntensity > initialRainIntensity);
  assert.ok(roof.health < roof.maxHealth);

  game.destroy();
});

test('WeatherSystem supports all 6 conditions, smooth transitions, shifting wind, tree sway, and mobile batching', () => {
  const events = new EventBus();
  const weather = new WeatherSystem(events);
  const ctx = createMockCanvasContext();
  const tree = new TreeProp(500, 500, 1, 'pine');

  const expectedConditions = [
    'sunny',
    'cloudy',
    'light_rain',
    'heavy_rain',
    'strong_winds',
    'thunderstorm',
  ];
  assert.deepEqual(weather.getAvailableConditions(), expectedConditions);

  // Sunny -> Heavy Rain transitions smoothly (not instant snap)
  weather.setCondition('sunny', true);
  assert.equal(weather.activeRainCount, 0);
  assert.ok(weather.current.sunWarmth > 0.1);

  weather.setCondition('heavy_rain', false);
  weather.update(0.1);
  assert.ok(weather.current.rainIntensity > 0 && weather.current.rainIntensity < 0.95);

  // Verify each of the 6 conditions produces expected environmental behavior
  for (const id of expectedConditions) {
    weather.setCondition(id, true);
    weather.update(0.2);
    weather.renderClouds(ctx);
    weather.renderParticles(ctx);
    weather.renderAtmosphere(ctx, 1280, 720, { x: 640, y: 360 });
    assert.equal(weather.getStats().conditionId, id);
  }

  // Strong winds: changing wind direction, flying leaves, and stronger tree movement
  weather.setCondition('sunny', true);
  tree.update(0.1, { weather });
  const sunnyAmp = tree._swayAmp;

  weather.setCondition('strong_winds', true);
  const angleStart = weather.windAngle;
  for (let i = 0; i < 20; i += 1) {
    weather.update(0.2);
    tree.update(0.2, { weather });
  }
  assert.notEqual(weather.windAngle, angleStart);
  assert.ok(weather.activeLeafCount >= 20);
  assert.ok(tree._swayAmp > sunnyAmp * 1.8);

  // Thunderstorm: lightning flashes, reduced visibility fog, and batched mobile optimization
  weather.setCondition('thunderstorm', true);
  for (let i = 0; i < 40; i += 1) {
    weather.update(0.2);
  }
  assert.ok(weather.current.fogAlpha >= 0.45);

  const desktopRain = weather.activeRainCount;
  const desktopLeaves = weather.activeLeafCount;
  weather.renderParticles(ctx);
  assert.ok(weather.getStats().drawBatches <= 3);

  weather.setMobileMode(true);
  assert.ok(weather.activeRainCount <= 75 && weather.activeRainCount < desktopRain);
  assert.ok(weather.activeLeafCount <= 16 && weather.activeLeafCount < desktopLeaves);
});

test('ShelterScene KeyT cycles all 6 weather conditions and returns to auto-sync', () => {
  const ctx = createMockCanvasContext();
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: () => {},
    removeEventListener: () => {},
    focus: () => {},
  };
  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  game.scenes.switchTo('shelter');
  const scene = game.scenes.currentScene;

  const seen = [scene.weather.targetCondition.id];
  for (let i = 0; i < 5; i += 1) {
    game.input.pressKey('KeyT');
    nowMs += 20;
    game.loop.step(nowMs);
    game.input.releaseKey('KeyT');
    seen.push(scene.weather.targetCondition.id);
  }
  assert.deepEqual(seen, [
    'sunny',
    'cloudy',
    'light_rain',
    'heavy_rain',
    'strong_winds',
    'thunderstorm',
  ]);

  // One more KeyT returns to AUTO (Storm Synced)
  game.input.pressKey('KeyT');
  nowMs += 20;
  game.loop.step(nowMs);
  game.input.releaseKey('KeyT');
  assert.equal(scene._weatherManualMode, false);

  game.destroy();
});

test('StormPhysicsSystem models directional wind pressure, wall failure, roof leaks, flooding, and falling hazards', () => {
  const events = new EventBus();
  const inventory = new InventorySystem(events);
  const structural = new StructuralSystem(inventory, events);
  const construction = new ConstructionSystem(inventory, events, undefined, {
    gridSize: 56,
    maxBuildRange: 500,
    structural,
  });
  const weather = new WeatherSystem(events);
  const stormPhysics = new StormPhysicsSystem(structural, events);
  stormPhysics.initEnvironment([{ x: 900, y: 900, rx: 140, ry: 95 }], []);

  const entities = new EntityManager();
  const colliders = [];
  const interactables = [];
  const player = new Survivor(450, 450, {
    walkBounds: { minX: 0, maxX: 3200, minY: 0, maxY: 2200 },
  });
  const ctxObj = {
    player,
    entities,
    colliders,
    interactables,
    structural,
    weather,
    stormPhysics,
    placedPieces: construction.placedPieces,
    worldBounds: { width: 3200, height: 2200 },
  };

  inventory.addBundle({ wooden_planks: 40, wood: 30, stone: 20, leaves: 16, rope: 16 });
  inventory.unlockOrUpgradeTool('stone_hammer', { name: 'Stone Hammer', unlocked: true });

  // Directional wind pressure: broadside vertical wall (90deg) vs parallel horizontal wall (0deg) under West wind
  const broadsideWall = construction.placePiece('wooden_wall', 4, 4, 90, ctxObj).piece;
  const parallelWall = construction.placePiece('wooden_wall', 6, 4, 0, ctxObj).piece;
  const broadPressure = stormPhysics.computeWindPressureFactor(
    broadsideWall,
    -350,
    0,
    construction.placedPieces
  );
  const parallelPressure = stormPhysics.computeWindPressureFactor(
    parallelWall,
    -350,
    0,
    construction.placedPieces
  );
  assert.ok(broadPressure > parallelPressure * 1.5);

  // Weak unsupported roof at (4, 7) vs strong reinforced shelter room at (10, 10)
  const weakRoof = construction.placePiece('roof_panel', 4, 7, 0, ctxObj).piece;

  player.x = 588;
  player.y = 588;
  construction.placePiece('wooden_foundation', 10, 10, 0, ctxObj);
  construction.placePiece('wooden_wall', 10, 10, 0, ctxObj);
  construction.placePiece('wooden_wall', 10, 10, 90, ctxObj);
  construction.placePiece('wooden_wall', 10, 10, 270, ctxObj);
  construction.placePiece('wooden_door', 10, 10, 180, ctxObj);
  construction.placePiece('reinforcement_support', 10, 10, 0, ctxObj);
  const strongRoof = construction.placePiece('roof_panel', 10, 10, 0, ctxObj).piece;

  // Scenario 1: 28s severe thunderstorm collapses weak wall & weak roof while strong shelter survives
  weather.setCondition('thunderstorm', true);
  for (let i = 0; i < 140; i += 1) {
    weather.update(0.2);
    stormPhysics.update(0.2, ctxObj);
  }
  assert.equal(broadsideWall.destroyed, true);
  assert.equal(broadsideWall.collider.disabled, true);
  assert.equal(weakRoof.destroyed, true);
  assert.equal(strongRoof.destroyed, false);
  assert.ok(strongRoof.healthRatio > 0.55);

  // Scenario 2: Roof damage causes water leakage; flooding slows wading outside while dry roof protects interior
  strongRoof.takeDamage(strongRoof.maxHealth * 0.45); // drops below 70% threshold
  weather.setCondition('heavy_rain', true);
  stormPhysics.update(0.2, ctxObj);
  assert.equal(strongRoof.isLeaking, true);
  assert.equal(stormPhysics.activeLeaks.length, 1);

  // Repair roof -> leaks stop and covered foundation stays dry even when floodLevel is high
  structural.repairPiece(strongRoof, {});
  stormPhysics.floodLevel = 0.8;
  stormPhysics.floodPools.forEach((p) => { p.level = 0.8; });
  stormPhysics.update(0.2, ctxObj);
  assert.equal(strongRoof.isLeaking, false);
  assert.equal(stormPhysics.getFloodDepthAt(strongRoof.x, strongRoof.y, construction.placedPieces), 0);

  // Outside at flooded pond bank (900, 900) triggers wading slowdown
  const bankDepth = stormPhysics.getFloodDepthAt(900, 900, construction.placedPieces);
  assert.ok(bankDepth > 0.4);
  player.x = 900;
  player.y = 900;
  const input = new InputManager(null, null, null);
  input.pressKey('KeyD');
  player.update(0.1, { ...ctxObj, input });
  assert.equal(player.isWading, true);

  // Scenario 3: Falling environmental hazard hits exposed player and drains stamina
  player.stamina = 100;
  const hazard = stormPhysics.spawnFallingHazard(player.x, player.y, 'branch');
  for (let i = 0; i < 10; i += 1) {
    stormPhysics.update(0.15, ctxObj);
  }
  assert.equal(hazard.impacted, true);
  assert.ok(player.stamina < 100);
});

test('SurvivalSystem manages health, hunger, thirst, energy, stamina coupling, and eat/drink/rest recovery', () => {
  const events = new EventBus();
  const inventory = new InventorySystem(events);
  const survival = new SurvivalSystem(inventory, events, { difficultyId: 'normal' });
  const weather = new WeatherSystem(events);
  const player = new Survivor(100, 100, { walkBounds: { minX: 0, maxX: 800, minY: 0, maxY: 800 } });

  // Time + thunderstorm exposure drains hunger, thirst, energy, and health
  weather.setCondition('thunderstorm', true);
  for (let i = 0; i < 40; i += 1) {
    survival.update(0.25, { player, weather, sheltered: false, nearCampfire: false });
  }
  assert.ok(survival.hunger < 95);
  assert.ok(survival.thirst < 94);
  assert.ok(survival.energy < 95);
  assert.ok(survival.health < 95);

  // Eat Berries and Drink Water recover hunger, thirst, health, energy, and stamina
  inventory.addBundle({ berries: 1, water: 1 });
  player.stamina = 60;
  const hBefore = survival.hunger;
  const hpBefore = survival.health;
  assert.equal(survival.eatFood(player, {}).ok, true);
  assert.ok(survival.hunger > hBefore);
  assert.ok(survival.health > hpBefore);
  assert.equal(inventory.getCount('berries'), 0);

  const tBefore = survival.thirst;
  assert.equal(survival.drinkWater(player, {}).ok, true);
  assert.ok(survival.thirst > tBefore);
  assert.equal(inventory.getCount('water'), 0);

  // Resting inside shelter/campfire recovers energy, stamina, and health; moving stops rest
  survival.energy = 20;
  survival.health = 70;
  survival.hunger = 80;
  survival.thirst = 80;
  assert.equal(survival.toggleRest(player), true);
  for (let i = 0; i < 16; i += 1) {
    survival.update(0.25, { player, weather, sheltered: true, nearCampfire: true });
  }
  assert.ok(survival.energy > 80);
  assert.ok(survival.health > 80);

  // Low energy slows stamina regeneration multiplier
  survival.isResting = false;
  survival.energy = 10;
  survival.update(0.1, { player, weather, sheltered: false, nearCampfire: false });
  assert.ok(player.staminaRegenMultiplier < 0.7);

  // Lethal damage triggers death cleanly
  let died = false;
  events.on('survival:died', () => { died = true; });
  assert.equal(survival.applyDamage(200, 'Test Injury', { player }), true);
  assert.equal(survival.isAlive, false);
  assert.equal(died, true);
});

test('Easy, Normal, and Hard difficulties scale prep time, resources, and storm intensity (Hard default)', () => {
  const ctx = createMockCanvasContext();
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: () => {},
    removeEventListener: () => {},
    focus: () => {},
  };
  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  // Default difficulty on TitleScene must be Hard
  assert.equal(game.scenes.currentScene.selectedDifficulty, 'hard');

  const results = {};
  for (const diffId of ['easy', 'normal', 'hard']) {
    game.scenes.switchTo('shelter', { difficultyId: diffId });
    const scene = game.scenes.currentScene;

    // Harvest 1 pine tree (base 3 wood) with Hatchet to verify resource yield scaling
    scene.inventory.equipTool('axe');
    const pine = new TreeProp(scene.player.x + 28, scene.player.y, 1, 'pine');
    scene.gathering.setNodes([pine]);
    const woodBefore = scene.inventory.getCount('wood');
    assert.equal(scene.gathering.tryStartGather(scene.player, pine), true);
    scene.gathering.update(1.0, {});

    results[diffId] = {
      difficultyId: scene.difficulty.id,
      prepDuration: scene.storm.preparationDuration,
      startingBerries: woodBefore === 4 ? 3 : woodBefore === 2 ? 1 : 0,
      woodHarvested: scene.inventory.getCount('wood') - woodBefore,
      stormIntensity: scene.stormPhysics.intensityMultiplier,
      drainMult: scene.survival.difficulty.survivalDrainMultiplier,
      respawnDuration: pine.respawnDuration,
    };
  }

  // Easy > Normal > Hard prep duration and resource yields
  assert.ok(results.easy.prepDuration > results.normal.prepDuration);
  assert.ok(results.normal.prepDuration > results.hard.prepDuration);
  assert.ok(results.easy.woodHarvested > results.normal.woodHarvested);
  assert.ok(results.normal.woodHarvested > results.hard.woodHarvested);

  // Hard > Normal > Easy storm intensity, drain multiplier, and respawn time
  assert.ok(results.hard.stormIntensity > results.normal.stormIntensity);
  assert.ok(results.normal.stormIntensity > results.easy.stormIntensity);
  assert.ok(results.hard.drainMult > results.normal.drainMult);
  assert.ok(results.hard.respawnDuration > results.easy.respawnDuration);

  // Verify TitleScene difficulty switching via Digit1 -> Easy and launching preserves Easy
  game.scenes.switchTo('title');
  game.input.pressKey('Digit1');
  nowMs += 16;
  game.loop.step(nowMs);
  game.input.releaseKey('Digit1');
  assert.equal(game.scenes.currentScene.selectedDifficulty, 'easy');

  // Test KeyH/KeyJ/KeyK shortcuts in ShelterScene
  game.scenes.switchTo('shelter', { difficultyId: 'easy' });
  const easyScene = game.scenes.currentScene;
  easyScene.survival.hunger = 50;
  easyScene.survival.thirst = 50;
  game.input.pressKey('KeyH');
  game.input.pressKey('KeyJ');
  game.input.pressKey('KeyK');
  nowMs += 16;
  game.loop.step(nowMs);
  assert.ok(easyScene.survival.hunger > 70);
  assert.ok(easyScene.survival.thirst > 70);
  assert.equal(easyScene.survival.isResting, true);

  game.destroy();
});

test('All UI screens (Main Menu, Settings, HUD, Inventory, Pause, Victory, Game Over) connect and respond properly', () => {
  const ctx = createMockCanvasContext();
  const pointerListeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: (ev, fn) => { pointerListeners[ev] = fn; },
    removeEventListener: () => {},
    focus: () => {},
  };
  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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

  const clickAt = (x, y) => {
    pointerListeners.pointermove?.({ clientX: x, clientY: y, pointerType: 'mouse', pointerId: 1 });
    pointerListeners.pointerdown?.({ clientX: x, clientY: y, pointerType: 'mouse', pointerId: 1, button: 0 });
    nowMs += 16;
    game.loop.step(nowMs);
    pointerListeners.pointerup?.({ clientX: x, clientY: y, pointerType: 'mouse', pointerId: 1, button: 0 });
  };

  game.start();
  nowMs += 16;
  game.loop.step(nowMs);

  // 1. TitleScene -> Open Settings modal, toggle particle quality & camera shake, close Settings
  const title = game.scenes.currentScene;
  clickAt(title.settingsButtonRect.x + 10, title.settingsButtonRect.y + 10);
  assert.equal(title.settingsModal.isOpen, true);

  const qualityRow = title.settingsModal.rowRects.find((r) => r.key === 'particleQuality');
  const shakeRow = title.settingsModal.rowRects.find((r) => r.key === 'cameraShake');
  clickAt(qualityRow.rect.x + 10, qualityRow.rect.y + 10);
  clickAt(shakeRow.rect.x + 10, shakeRow.rect.y + 10);
  assert.equal(game.settings.get('particleQuality'), 'mobile');
  assert.equal(game.settings.get('cameraShake'), false);
  assert.equal(game.camera.shakeEnabled, false);

  clickAt(title.settingsModal.closeRect.x + 10, title.settingsModal.closeRect.y + 10);
  assert.equal(title.settingsModal.isOpen, false);

  // 2. Click Easy difficulty card and click ENTER SHELTER
  const easyCard = title.diffRects.find((d) => d.id === 'easy');
  clickAt(easyCard.x + 10, easyCard.y + 10);
  assert.equal(title.selectedDifficulty, 'easy');

  clickAt(title.buttonRect.x + 10, title.buttonRect.y + 10);
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const scene = game.scenes.currentScene;
  assert.equal(scene.difficulty.id, 'easy');
  assert.equal(scene.weather.mobileMode, true);

  // 3. Open Inventory via BAG [I] button, eat berries, equip Pickaxe, and close
  clickAt(scene._topBarRects.bag.x + 10, scene._topBarRects.bag.y + 10);
  assert.equal(scene.showInventory, true);

  scene.survival.hunger = 50;
  clickAt(scene._inventoryHitboxes.eatRect.x + 10, scene._inventoryHitboxes.eatRect.y + 10);
  assert.ok(scene.survival.hunger > 70);

  const pickRect = scene._inventoryHitboxes.toolRects[2];
  clickAt(pickRect.x + 10, pickRect.y + 10);
  assert.equal(scene.inventory.equippedTool.id, 'pickaxe');

  clickAt(scene._inventoryHitboxes.closeRect.x + 10, scene._inventoryHitboxes.closeRect.y + 10);
  assert.equal(scene.showInventory, false);

  // 4. Open Pause Menu via PAUSE [P] button, open Settings, then RESUME
  clickAt(scene._topBarRects.pause.x + 10, scene._topBarRects.pause.y + 10);
  assert.equal(game.loop.isPaused, true);

  clickAt(scene._pauseHitboxes.settings.x + 10, scene._pauseHitboxes.settings.y + 10);
  assert.equal(scene.settingsModal.isOpen, true);
  clickAt(scene.settingsModal.closeRect.x + 10, scene.settingsModal.closeRect.y + 10);
  assert.equal(scene.settingsModal.isOpen, false);

  clickAt(scene._pauseHitboxes.resume.x + 10, scene._pauseHitboxes.resume.y + 10);
  assert.equal(game.loop.isPaused, false);

  // 5. Trigger Victory screen -> click CONTINUE FREEPLAY -> starts fresh storm cycle
  scene.storm.phase = 'ended';
  nowMs += 16;
  game.loop.step(nowMs);
  assert.ok(scene._endHitboxes.primary);
  clickAt(scene._endHitboxes.primary.x + 10, scene._endHitboxes.primary.y + 10);
  assert.equal(scene.storm.phase, 'preparation');

  // 6. Trigger Game Over screen -> click MAIN MENU -> transitions back to TitleScene
  scene.survival.applyDamage(200, 'Test Collapse', { player: scene.player });
  nowMs += 16;
  game.loop.step(nowMs);
  clickAt(scene._endHitboxes.secondary.x + 10, scene._endHitboxes.secondary.y + 10);
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'title');

  game.destroy();
});

test('Cross-platform: Portrait & Landscape layouts, mouse wheel, multitouch, and AudioSystem + settings', () => {
  const ctx = createMockCanvasContext();
  const listeners = {};
  let containerW = 390;
  let containerH = 844; // iPhone Portrait

  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: containerW, height: containerH }),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };
  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: containerW, height: containerH }) },
    win: {
      devicePixelRatio: 2,
      innerWidth: containerW,
      innerHeight: containerH,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    doc: null,
    raf: () => 1,
    cancelRaf: () => {},
    now: () => nowMs,
  });

  // Wire a mock Web Audio context to verify unlock, ambience, and SFX synthesis
  const fakeParam = () => ({
    value: 0,
    setValueAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
    setTargetAtTime: () => {},
  });
  const fakeNode = () => ({
    gain: fakeParam(),
    frequency: fakeParam(),
    type: 'sine',
    buffer: null,
    loop: false,
    connect: () => {},
    start: () => {},
    stop: () => {},
  });
  class MockAudioContext {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.state = 'running';
      this.destination = {};
    }
    createGain() { return fakeNode(); }
    createBiquadFilter() { return fakeNode(); }
    createOscillator() { return fakeNode(); }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    createBufferSource() { return fakeNode(); }
    close() { return Promise.resolve(); }
  }
  game.audio._AudioCtx = MockAudioContext;

  game.start();
  // Portrait adaptation check (390x844 -> logical 720x1280)
  assert.equal(game.scaler.orientation, 'portrait');
  assert.equal(game.scaler.logicalWidth, 720);
  assert.equal(game.scaler.logicalHeight, 1280);
  assert.equal(game.camera.viewportWidth, 720);

  nowMs += 16;
  game.loop.step(nowMs); // Renders TitleScene in portrait

  // Resize to Mobile Landscape (844x390 -> logical 1280x720)
  containerW = 844;
  containerH = 390;
  game.scaler.resize();
  assert.equal(game.scaler.orientation, 'landscape');
  assert.equal(game.scaler.logicalWidth, 1280);
  assert.equal(game.scaler.logicalHeight, 720);

  // Switch to ShelterScene and test desktop mouse wheel tool cycling
  game.scenes.switchTo('shelter', { difficultyId: 'easy' });
  const scene = game.scenes.currentScene;
  assert.equal(scene.inventory.equippedTool.id, 'hands');

  listeners.wheel?.({ deltaY: 100, preventDefault: () => {} });
  nowMs += 16;
  game.loop.step(nowMs);
  assert.equal(scene.inventory.equippedTool.id, 'axe');

  // Test simultaneous multitouch pointers (thumbstick + RUN + ACT) and audio unlock
  listeners.pointerdown?.({ clientX: 90, clientY: 310, pointerType: 'touch', pointerId: 11 });
  assert.equal(game.audio._unlocked, true);
  assert.equal(game.input.joystick.visible, true);

  // Move thumbstick right, hold RUN with pointerId 12, tap ACT with pointerId 13
  listeners.pointermove?.({ clientX: 140, clientY: 310, pointerType: 'touch', pointerId: 11 });
  const sprintBtn = game.input.joystick.sprintButton;
  const actBtn = game.input.joystick.interactButton;
  listeners.pointerdown?.({
    clientX: (sprintBtn.x / 1280) * containerW,
    clientY: (sprintBtn.y / 720) * containerH,
    pointerType: 'touch',
    pointerId: 12,
  });
  listeners.pointerdown?.({
    clientX: (actBtn.x / 1280) * containerW,
    clientY: (actBtn.y / 720) * containerH,
    pointerType: 'touch',
    pointerId: 13,
  });

  assert.ok(game.input.getMovementVector().x > 0.5);
  assert.equal(game.input.isSprintDown(), true);
  assert.equal(game.input.wasInteractPressed(), true);

  for (let i = 0; i < 15; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.ok(game.audio.playedLog.includes('footstep'));

  // Release touch pointers
  listeners.pointerup?.({ clientX: 140, clientY: 310, pointerType: 'touch', pointerId: 11 });
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'touch', pointerId: 12 });
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'touch', pointerId: 13 });

  // Verify AudioSystem event hooks & sound settings
  game.events.emit('resource:gathered', { yielded: { wood: 3 } });
  game.events.emit('resource:gathered', { yielded: { stone: 2 } });
  game.events.emit('crafting:completed', {});
  game.events.emit('construction:placed', {});
  game.events.emit('structure:collapsed', {});
  game.events.emit('weather:lightning', {});

  for (const expectedSfx of ['chop', 'mine', 'craft', 'build', 'damage', 'thunder']) {
    assert.ok(game.audio.playedLog.includes(expectedSfx), `Missing SFX ${expectedSfx}`);
  }

  // Sound settings mute check
  game.settings.set('sfxEnabled', false);
  assert.equal(game.audio.play('chop'), false);
  game.settings.cycleMasterVolume();
  assert.equal(game.settings.get('masterVolume'), 1.0);

  // Tablet 1024x768 resize renders ShelterScene cleanly
  containerW = 1024;
  containerH = 768;
  game.scaler.resize();
  nowMs += 16;
  game.loop.step(nowMs);

  game.destroy();
});

test('SaveSystem persists and restores full run via Pause Menu and TitleScene CONTINUE', () => {
  const storeMap = new Map();
  const mockStorage = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => storeMap.set(k, String(v)),
    removeItem: (k) => storeMap.delete(k),
  };

  const ctx = createMockCanvasContext();
  const listeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: (ev, fn) => {
      listeners[ev] = fn;
    },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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

  game.saveSystem = new SaveSystem(game.events, mockStorage);
  game.context.saveSystem = game.saveSystem;

  game.start();
  game.scenes.switchTo('shelter', { difficultyId: 'hard' });
  const scene = game.scenes.currentScene;

  // Give player wood/stone/fiber, craft Wooden Axe + Campfire, place 2 shelter pieces
  scene.inventory.addResource('wood', 24);
  scene.inventory.addResource('wooden_planks', 12);
  scene.inventory.addResource('stone', 12);
  scene.inventory.addResource('fiber', 10);
  scene.inventory.addResource('leaves', 8);

  const craftCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
  };
  assert.equal(scene.crafting.craft('wooden_axe', craftCtx).ok, true);
  assert.equal(scene.crafting.craft('campfire', craftCtx).ok, true);

  scene.construction.toggleBuildMode(true);
  const buildCell = scene.construction.aimAtWorld(scene.player.x + 120, scene.player.y);
  const buildCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    worldBounds: game.config.worldBounds,
    structural: scene.structural,
  };
  assert.equal(
    scene.construction.placePiece('wooden_foundation', buildCell.gridX, buildCell.gridY, 0, buildCtx).ok,
    true
  );
  assert.equal(
    scene.construction.placePiece('wooden_wall', buildCell.gridX, buildCell.gridY, 0, buildCtx).ok,
    true
  );
  scene.construction.toggleBuildMode(false);

  scene.survival.health = 77;
  scene.storm.remainingSeconds = 42;

  nowMs += 16;
  game.loop.step(nowMs);

  // Pause & click SAVE GAME button
  listeners.pointerdown?.({
    clientX: scene._topBarRects.pause.x + 10,
    clientY: scene._topBarRects.pause.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(game.loop.isPaused, true);

  listeners.pointerdown?.({
    clientX: scene._pauseHitboxes.save.x + 10,
    clientY: scene._pauseHitboxes.save.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(game.saveSystem.hasSave(), true);

  // Return to TitleScene and click CONTINUE
  listeners.pointerdown?.({
    clientX: scene._pauseHitboxes.menu.x + 10,
    clientY: scene._pauseHitboxes.menu.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'title');

  const title = game.scenes.currentScene;
  assert.ok(title.continueRect);
  listeners.pointerdown?.({
    clientX: title.continueRect.x + 10,
    clientY: title.continueRect.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const restored = game.scenes.currentScene;
  assert.ok(restored.survival.health >= 76 && restored.survival.health <= 79);
  assert.equal(restored.inventory.getTool('axe').name, 'Wooden Axe');
  assert.equal(restored.construction.placedPieces.length, 2);
  assert.equal(restored.entities.queryByTag('campfire').length, 2); // 1 wilderness + 1 crafted
  assert.ok(Math.abs(restored.storm.remainingSeconds - 42) < 1);

  game.saveSystem.clearSave();
  assert.equal(game.saveSystem.hasSave(), false);
  game.destroy();
});

test('Final QA: End-to-end gameplay cycle, portrait responsiveness, Victory Freeplay, and PWA integrity', () => {
  const ctx = createMockCanvasContext();
  const listeners = {};
  let containerW = 1280;
  let containerH = 720;
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: containerW, height: containerH }),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: containerW, height: containerH }) },
    win: {
      devicePixelRatio: 1,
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
  nowMs += 16;
  game.loop.step(nowMs);
  assert.equal(game.scenes.currentName, 'title');

  // Verify portrait responsive layout keeps title pills and hotbar within viewport bounds
  containerW = 405;
  containerH = 720;
  game.scaler.resize();
  nowMs += 16;
  game.loop.step(nowMs);
  const title = game.scenes.currentScene;
  for (const dr of title.diffRects) {
    assert.ok(dr.x >= 0 && dr.x + dr.w <= game.scaler.logicalWidth);
  }

  // Launch Easy difficulty via keyboard
  game.input.pressKey('Digit1');
  nowMs += 16;
  game.loop.step(nowMs);
  game.input.releaseKey('Digit1');
  game.input.pressKey('Enter');
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const scene = game.scenes.currentScene;
  assert.equal(scene.difficulty.id, 'easy');
  assert.ok(scene._craftToggleRect.x + scene._craftToggleRect.w <= game.scaler.logicalWidth);

  // Switch back to 1280x720 desktop for full gameplay cycle
  containerW = 1280;
  containerH = 720;
  game.scaler.resize();
  nowMs += 16;
  game.loop.step(nowMs);

  // Gather / Craft / Build enclosed shelter cell / Survive storm -> Victory
  scene.inventory.addResource('wood', 24);
  scene.inventory.addResource('wooden_planks', 12);
  scene.inventory.addResource('leaves', 10);
  const buildCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    worldBounds: game.config.worldBounds,
    structural: scene.structural,
  };
  const shelterCell = scene.construction.aimAtWorld(scene.player.x, scene.player.y);
  assert.equal(
    scene.construction.placePiece('wooden_foundation', shelterCell.gridX, shelterCell.gridY, 0, buildCtx).ok,
    true
  );
  assert.equal(
    scene.construction.placePiece('roof_panel', shelterCell.gridX, shelterCell.gridY, 0, buildCtx).ok,
    true
  );

  // Fast-forward prep -> storm -> victory (accounting for GameLoop 0.05s maxFrameDelta clamp)
  scene.storm.remainingSeconds = 0.2;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'active');

  scene.storm.stormRemainingSeconds = 0.2;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'ended');
  assert.ok(scene._endHitboxes.primary && scene._endHitboxes.secondary && scene._endHitboxes.tertiary);

  // Verify Freeplay button starts a fresh cycle without suppressing future Victory screens
  listeners.pointerdown?.({
    clientX: scene._endHitboxes.primary.x + 10,
    clientY: scene._endHitboxes.primary.y + 10,
    pointerType: 'mouse',
    pointerId: 2,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 2, button: 0 });
  assert.equal(scene.storm.phase, 'preparation');
  assert.equal(scene._victoryDismissed, false);

  game.destroy();

  // Verify PWA manifest & Service Worker precache integrity
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.name, 'Storm Shelter');
  assert.equal(manifest.display, 'standalone');
  assert.ok(fs.existsSync(path.join(rootDir, 'assets/icon.svg')));
  assert.ok(fs.existsSync(path.join(rootDir, 'sw.js')));

  const swText = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
  const matches = [...swText.matchAll(/'(\.\/[^']+)'/g)].map((m) => m[1]);
  assert.ok(matches.length >= 35);
  for (const rel of matches) {
    const normalized = rel === './' ? 'index.html' : rel.slice(2);
    assert.ok(fs.existsSync(path.join(rootDir, normalized)), `Missing sw.js precache file: ${rel}`);
  }
});

test('Phase 16: CampsiteWorld & Level 1 The Abandoned Campsite full playable progression and completion', () => {
  // 1. Standalone CampsiteWorld check
  const world = new CampsiteWorld({ width: 2200, height: 1600 });
  const em = new EntityManager();
  const built = world.populate(em);
  assert.equal(built.shelterBounds, null);
  assert.ok(built.buildSiteBounds);
  assert.equal(built.supplyCaches.length, 4);
  assert.ok(em.queryByTag('tree').length >= 30);
  assert.ok(em.queryByTag('rock').length >= 15);
  assert.ok(em.queryByTag('bush').length >= 20);
  assert.equal(world.getZoneAt(1100, 900), 'Shelter Clearing');
  assert.equal(world.getZoneAt(520, 1160), 'Campsite Creek');

  // Ensure build site clearing is walkable without tree/rock obstacles blocking placement
  const buildBlock = CollisionSystem.resolveMovement(1100, 920, 15, built.colliders, {
    minX: 0,
    maxX: 2200,
    minY: 0,
    maxY: 1600,
  });
  assert.equal(buildBlock.collided, false);

  // 2. Full TitleScene -> Level 1 launch -> Gather -> Abandoned Supplies -> Craft -> Build -> Storm -> Completion
  const storeMap = new Map();
  const mockStorage = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => storeMap.set(k, String(v)),
    removeItem: (k) => storeMap.delete(k),
  };

  const ctx = createMockCanvasContext();
  const listeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  game.saveSystem = new SaveSystem(game.events, mockStorage);
  game.context.saveSystem = game.saveSystem;

  game.start();
  nowMs += 16;
  game.loop.step(nowMs);
  assert.equal(game.scenes.currentName, 'title');

  const title = game.scenes.currentScene;
  assert.equal(title.levelRects.length, 9);
  // Click LVL 1: CAMPSITE pill & ENTER SHELTER
  const lvl1Btn = title.levelRects[1];
  listeners.pointerdown?.({
    clientX: lvl1Btn.x + 10,
    clientY: lvl1Btn.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(title.selectedLevel, 'abandoned_campsite');

  listeners.pointerdown?.({
    clientX: title.buttonRect.x + 10,
    clientY: title.buttonRect.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const scene = game.scenes.currentScene;
  assert.equal(scene.levelId, 'abandoned_campsite');
  assert.equal(scene.shelterBounds, null);
  assert.equal(game.camera.worldBounds.width, 2200);
  assert.equal(game.camera.worldBounds.height, 1600);
  assert.ok(scene.levelSystem instanceof LevelSystem);

  // Collect Wood, Stone, Leaves into inventory (triggers LevelSystem resource tracking)
  scene.inventory.addResource('wood', 8);
  scene.inventory.addResource('stone', 4);
  scene.inventory.addResource('leaves', 6);

  // Search 3 abandoned supply caches around the campsite via KeyE interaction
  for (let i = 0; i < 3; i += 1) {
    const cache = scene.supplyCaches[i];
    scene.player.x = cache.x - 24;
    scene.player.y = cache.y;
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.pressKey('KeyE');
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.releaseKey('KeyE');
    assert.equal(cache.looted, true);
  }

  // Craft planks and build basic shelter (1 foundation + 2 walls + 1 roof panel) on clearing
  const craftCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
  };
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);

  const cellA = scene.construction.snapToGrid(1050, 900);
  const cellB = { gridX: cellA.gridX + 1, gridY: cellA.gridY };
  const buildCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    structural: scene.structural,
    worldBounds: scene.worldBounds,
  };
  scene.player.x = 1100;
  scene.player.y = 820;
  assert.equal(scene.construction.placePiece('wooden_foundation', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellB.gridX, cellB.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('roof_panel', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);

  // Verify SaveSystem persists Level 1 ID & looted caches
  const saveRes = game.saveSystem.saveScene(scene);
  assert.equal(saveRes.ok, true);
  assert.equal(saveRes.payload.levelId, 'abandoned_campsite');
  assert.equal(saveRes.payload.levelState.lootedSupplyIds.length, 3);

  // Trigger storm, verify storm damage hits built structure, then finish storm -> Level 1 Completion Screen
  scene.storm.remainingSeconds = 0.1;
  for (let i = 0; i < 6; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'active');

  // Stand under built roof -> sheltered in Level 1
  const roof = scene.construction.placedPieces.find((p) => p.pieceId === 'roof_panel');
  scene.player.x = roof.x;
  scene.player.y = roof.y;
  assert.equal(
    scene.storm.isPlayerSheltered(scene.player, scene.shelterBounds, scene.construction.placedPieces).sheltered,
    true
  );

  // Advance storm physics long enough for basic storm gusts to chip shelter health slightly
  for (let i = 0; i < 60; i += 1) {
    nowMs += 50;
    game.loop.step(nowMs);
  }
  const anyDamaged = scene.construction.placedPieces.some((p) => p.health < p.maxHealth);
  assert.equal(anyDamaged, true);

  // Finish storm countdown -> Level 1 Completion Screen with all 4 objectives complete
  scene.storm.stormRemainingSeconds = 0.1;
  for (let i = 0; i < 6; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'ended');
  const finalStatus = scene.levelSystem.getStatus(scene.construction.placedPieces, scene.storm.phase);
  assert.equal(finalStatus.allComplete, true);
  assert.equal(finalStatus.completedCount, 4);

  game.destroy();
});

test('Phase 17: FloodedForestWorld, rising water progression, floating wood, elevated shelter sealing, and Level 2 completion', () => {
  // 1. Standalone FloodedForestWorld verification
  const world = new FloodedForestWorld({ width: 2400, height: 1700 });
  const em = new EntityManager();
  const built = world.populate(em);
  assert.equal(built.shelterBounds, null);
  assert.ok(built.highGroundBounds);
  assert.ok(built.floatingWoodNodes.length >= 8);
  assert.equal(world.ponds.length, 3);
  assert.equal(world.getZoneAt(1196, 880), 'Elevated Clearing');
  assert.equal(world.getZoneAt(660, 460), 'North Backwater');

  // 2. Full TitleScene -> LVL 2: FLOODED -> Floating Wood -> Elevated Shelter -> Water Surge -> Completion
  const ctx = createMockCanvasContext();
  const listeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  nowMs += 16;
  game.loop.step(nowMs);
  assert.equal(game.scenes.currentName, 'title');

  const title = game.scenes.currentScene;
  const lvl2Btn = title.levelRects[2];
  assert.equal(lvl2Btn.id, 'flooded_forest');
  listeners.pointerdown?.({
    clientX: lvl2Btn.x + 10,
    clientY: lvl2Btn.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(title.selectedLevel, 'flooded_forest');

  listeners.pointerdown?.({
    clientX: title.buttonRect.x + 10,
    clientY: title.buttonRect.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const scene = game.scenes.currentScene;
  assert.equal(scene.levelId, 'flooded_forest');
  assert.equal(scene.stormPhysics.floodSurgeMode, true);
  assert.ok(scene.stormPhysics.floodLevel >= 0.14);
  assert.equal(scene.weather.targetCondition.id, 'heavy_rain');

  // Gather 4 Floating Driftwood piles via KeyE (no axe required)
  const floatNodes = scene.entities.queryByTag('floating_wood');
  assert.ok(floatNodes.length >= 4);
  for (let i = 0; i < 4; i += 1) {
    const fn = floatNodes[i];
    scene.player.x = fn.x - 16;
    scene.player.y = fn.y;
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.pressKey('KeyE');
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.releaseKey('KeyE');
    for (let j = 0; j < 14; j += 1) {
      nowMs += 45;
      game.loop.step(nowMs);
    }
    assert.equal(fn.depleted, true);
  }
  assert.equal(scene.levelSystem.collectedTotals.floatingWood, 4);

  // Add forest wood, stone & leaves + craft planks, then build elevated sealed shelter (2 foundations + 3 walls + 1 roof)
  scene.inventory.addResource('wood', 10);
  scene.inventory.addResource('stone', 4);
  scene.inventory.addResource('leaves', 6);
  const craftCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
  };
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);

  const cellA = scene.construction.snapToGrid(1140, 880);
  const cellB = { gridX: cellA.gridX + 1, gridY: cellA.gridY };
  const buildCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    structural: scene.structural,
    worldBounds: scene.worldBounds,
  };
  scene.player.x = 1196;
  scene.player.y = 785;
  assert.equal(scene.construction.placePiece('wooden_foundation', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_foundation', cellB.gridX, cellB.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 270, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellB.gridX, cellB.gridY, 90, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('roof_panel', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);

  // Verify rising water-level progression keeps sealed interior dry while outer flood basin rises
  const initialFlood = scene.stormPhysics.floodLevel;
  for (let i = 0; i < 40; i += 1) {
    nowMs += 50;
    game.loop.step(nowMs);
  }
  assert.ok(scene.stormPhysics.floodLevel > initialFlood);
  const roof = scene.construction.placedPieces.find((p) => p.pieceId === 'roof_panel');
  assert.equal(scene.stormPhysics.getFloodDepthAt(roof.x, roof.y, scene.construction.placedPieces), 0);
  assert.ok(scene.stormPhysics.getFloodDepthAt(660, 460, scene.construction.placedPieces) > 0.15);

  // Finish storm countdown while inside elevated shelter -> Level 2 Complete!
  scene.player.x = roof.x;
  scene.player.y = roof.y;
  scene.storm.remainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'active');

  scene.storm.stormRemainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'ended');

  const lvl2Status = scene.levelSystem.getStatus(
    scene.construction.placedPieces,
    scene.storm.phase,
    scene.stormPhysics
  );
  assert.equal(lvl2Status.completedCount, 4);
  assert.equal(lvl2Status.allComplete, true);

  game.destroy();
});

test('Phase 18: BlizzardWorld, wind-chill & temperature, warm gear, fire warmth, snow mode, and Level 3 completion', () => {
  // 1. Standalone BlizzardWorld check
  const world = new BlizzardWorld({ width: 2400, height: 1700 });
  const em = new EntityManager();
  const built = world.populate(em);
  assert.equal(built.shelterBounds, null);
  assert.ok(built.hearth);
  assert.equal(built.supplyCaches.length, 3);
  assert.ok(em.queryByTag('tree').length >= 30);
  assert.ok(em.queryByTag('rock').length >= 20);
  assert.equal(world.getZoneAt(1196, 880), 'Alpine Shelter Site');
  assert.equal(world.getZoneAt(640, 1220), 'Thermal Ice Spring');

  // 2. Full TitleScene -> LVL 3: BLIZZARD -> Dry Wood & Rocks -> Warm Gear -> Insulated Shelter -> Fire Warmth -> Blizzard Completion
  const ctx = createMockCanvasContext();
  const listeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  nowMs += 16;
  game.loop.step(nowMs);
  assert.equal(game.scenes.currentName, 'title');

  const title = game.scenes.currentScene;
  const lvl3Btn = title.levelRects[3];
  assert.equal(lvl3Btn.id, 'mountain_blizzard');
  listeners.pointerdown?.({
    clientX: lvl3Btn.x + 10,
    clientY: lvl3Btn.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(title.selectedLevel, 'mountain_blizzard');

  listeners.pointerdown?.({
    clientX: title.buttonRect.x + 10,
    clientY: title.buttonRect.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const scene = game.scenes.currentScene;
  assert.equal(scene.levelId, 'mountain_blizzard');
  assert.equal(scene.weather.snowMode, true);
  assert.equal(scene.survival.temperatureMode, true);
  assert.ok(scene.survival.windChillC < scene.survival.ambientTempC);

  // Move far from campfire outdoors -> verify cold wind-chill drains warmth
  scene.player.x = 200;
  scene.player.y = 200;
  const startWarmth = scene.survival.warmth;
  for (let i = 0; i < 30; i += 1) {
    nowMs += 50;
    game.loop.step(nowMs);
  }
  assert.ok(scene.survival.warmth < startWarmth);

  // Return to Mountain Hearth and stoke via KeyE -> restores warmth toward 100%
  const hearth = built.hearth;
  const activeHearth = scene.entities.queryByTag('campfire')[0];
  scene.player.x = activeHearth.x;
  scene.player.y = activeHearth.y + 36;
  nowMs += 16;
  game.loop.step(nowMs);
  game.input.pressKey('KeyE');
  nowMs += 16;
  game.loop.step(nowMs);
  game.input.releaseKey('KeyE');
  assert.ok(activeHearth.stokeTimer > 0);
  const chilledWarmth = scene.survival.warmth;
  for (let i = 0; i < 20; i += 1) {
    nowMs += 50;
    game.loop.step(nowMs);
  }
  assert.ok(scene.survival.warmth > chilledWarmth);

  // Collect Dry Wood & Rocks + find 2 Warm Clothing caches
  scene.inventory.addResource('wood', 18);
  scene.inventory.addResource('stone', 6);
  scene.inventory.addResource('leaves', 4);
  scene.inventory.addResource('fiber', 6);

  for (let i = 0; i < 2; i += 1) {
    const cache = scene.supplyCaches[i];
    scene.player.x = cache.x - 24;
    scene.player.y = cache.y;
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.pressKey('KeyE');
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.releaseKey('KeyE');
    assert.equal(cache.looted, true);
  }
  assert.ok(scene.survival.coldInsulation >= 0.5);
  assert.equal(scene.levelSystem.collectedTotals.warmGear, 2);

  // Craft planks & rope, then build strong insulated shelter (1 foundation + 3 walls + 1 roof + 1 support)
  const craftCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
  };
  scene.crafting.craft('rope', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);

  const cellA = scene.construction.snapToGrid(1140, 880);
  const buildCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    structural: scene.structural,
    worldBounds: scene.worldBounds,
  };
  scene.player.x = 1196;
  scene.player.y = 785;
  assert.equal(scene.construction.placePiece('wooden_foundation', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 90, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 270, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('roof_panel', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('reinforcement_support', cellA.gridX, cellA.gridY, 180, buildCtx).ok, true);

  // Trigger mountain blizzard, shelter near hearth & insulated structure, finish blizzard -> Level 3 Complete!
  const roof = scene.construction.placedPieces.find((p) => p.pieceId === 'roof_panel');
  scene.player.x = roof.x;
  scene.player.y = roof.y;
  scene.storm.remainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'active');
  assert.ok(scene.survival.windChillC <= -15);

  scene.storm.stormRemainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'ended');

  const lvl3Status = scene.levelSystem.getStatus(
    scene.construction.placedPieces,
    scene.storm.phase,
    scene.stormPhysics,
    scene.survival
  );
  assert.equal(lvl3Status.completedCount, 4);
  assert.equal(lvl3Status.allComplete, true);
  assert.equal(Boolean(hearth), true);

  game.destroy();
});

test('Phase 19: DesertWorld, sandstorm visibility, heat/water protection, abandoned ruins, and Level 4 completion', () => {
  // 1. Standalone DesertWorld check
  const world = new DesertWorld({ width: 2400, height: 1700 });
  const em = new EntityManager();
  const built = world.populate(em);
  assert.equal(built.shelterBounds, null);
  assert.equal(built.supplyCaches.length, 4);
  assert.ok(em.queryByTag('building').length >= 10);
  assert.ok(em.queryByTag('rock').length >= 25);
  assert.ok(em.queryByTag('tree').length >= 15);
  assert.equal(world.getZoneAt(1196, 880), 'Shelter Anchor Site');
  assert.equal(world.getZoneAt(780, 520), 'Abandoned Outpost');

  // 2. Full TitleScene -> LVL 4: SANDSTORM -> Ruins Search -> Sand-Resistant Shelter -> Protect Water -> Completion
  const ctx = createMockCanvasContext();
  const listeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  nowMs += 16;
  game.loop.step(nowMs);
  assert.equal(game.scenes.currentName, 'title');

  const title = game.scenes.currentScene;
  const lvl4Btn = title.levelRects[4];
  assert.equal(lvl4Btn.id, 'desert_sandstorm');
  listeners.pointerdown?.({
    clientX: lvl4Btn.x + 10,
    clientY: lvl4Btn.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(title.selectedLevel, 'desert_sandstorm');

  listeners.pointerdown?.({
    clientX: title.buttonRect.x + 10,
    clientY: title.buttonRect.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const scene = game.scenes.currentScene;
  assert.equal(scene.levelId, 'desert_sandstorm');
  assert.equal(scene.weather.sandMode, true);
  assert.equal(scene.survival.heatMode, true);
  assert.ok(scene.survival.heatC >= 40);

  // Search 3 abandoned structure supply caches (including Sealed Water Cask) via KeyE
  for (let i = 0; i < 3; i += 1) {
    const cache = scene.supplyCaches[i];
    scene.player.x = cache.x - 24;
    scene.player.y = cache.y;
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.pressKey('KeyE');
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.releaseKey('KeyE');
    assert.equal(cache.looted, true);
  }
  assert.ok(scene.inventory.getCount('water') >= 4);

  // Verify extreme heat & water evaporation hazard when unsheltered in strong hot storm wind
  scene.weather.setCondition('strong_winds', true);
  const waterBeforeExposure = scene.inventory.getCount('water');
  scene.survival._evaporateTimer = 0.05;
  nowMs += 50;
  game.loop.step(nowMs);
  assert.equal(scene.inventory.getCount('water'), waterBeforeExposure - 1);

  // Gather dry wood & stone + build sand-resistant shelter (1 foundation + 3 walls + 1 roof + 1 support)
  scene.inventory.addResource('wood', 16);
  scene.inventory.addResource('stone', 6);
  scene.inventory.addResource('leaves', 4);
  scene.inventory.addResource('fiber', 4);

  const craftCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
  };
  scene.crafting.craft('rope', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);
  scene.crafting.craft('wooden_planks', craftCtx);

  const cellA = scene.construction.snapToGrid(1140, 880);
  const buildCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    structural: scene.structural,
    worldBounds: scene.worldBounds,
  };
  scene.player.x = 1196;
  scene.player.y = 785;
  assert.equal(scene.construction.placePiece('wooden_foundation', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 90, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 270, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('roof_panel', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('reinforcement_support', cellA.gridX, cellA.gridY, 180, buildCtx).ok, true);

  // Move inside sand-resistant shelter -> water protected even during sandstorm
  const roof = scene.construction.placedPieces.find((p) => p.pieceId === 'roof_panel');
  scene.player.x = roof.x;
  scene.player.y = roof.y;
  const protectedWaterBefore = scene.inventory.getCount('water');
  scene.storm.remainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'active');
  assert.equal(scene.inventory.getCount('water'), protectedWaterBefore);

  // Finish sandstorm -> Level 4 Complete!
  scene.storm.stormRemainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'ended');

  const lvl4Status = scene.levelSystem.getStatus(
    scene.construction.placedPieces,
    scene.storm.phase,
    scene.stormPhysics,
    scene.survival,
    scene.inventory
  );
  assert.equal(lvl4Status.completedCount, 4);
  assert.equal(lvl4Status.allComplete, true);

  game.destroy();
});

test('Phase 20: CoastalWorld, hurricane wind intensity, sea surge, flying debris, reinforced shelter, and Level 5 completion', () => {
  // 1. Standalone CoastalWorld verification (damaged houses, palm trees, ocean collider)
  const world = new CoastalWorld({ width: 2400, height: 1700 });
  const em = new EntityManager();
  const built = world.populate(em);
  assert.equal(built.shelterBounds, null);
  assert.equal(built.supplyCaches.length, 4);
  assert.ok(em.queryByTag('building').length >= 16);
  const palmTrees = em.queryByTag('tree').filter((t) => t.variant === 'palm');
  assert.ok(palmTrees.length >= 15);
  assert.equal(world.getZoneAt(1550, 485), 'Pier-Side Boathouse');
  assert.equal(world.getZoneAt(1000, 840), 'Reinforced Village Pad');

  // Ocean eastern boundary collider prevents walking into deep sea
  const oceanHit = CollisionSystem.resolveMovement(1900, 800, 15, built.colliders, {
    minX: 0,
    maxX: 2400,
    minY: 0,
    maxY: 1700,
  });
  assert.equal(oceanHit.collided, true);

  // 2. Full TitleScene -> LVL 5: HURRICANE -> House Salvage -> Reinforced Shelter -> Surge & Flying Debris -> Level 5 Complete!
  const ctx = createMockCanvasContext();
  const listeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  nowMs += 16;
  game.loop.step(nowMs);
  assert.equal(game.scenes.currentName, 'title');

  const title = game.scenes.currentScene;
  const lvl5Btn = title.levelRects[5];
  assert.equal(lvl5Btn.id, 'coastal_hurricane');
  listeners.pointerdown?.({
    clientX: lvl5Btn.x + 10,
    clientY: lvl5Btn.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(title.selectedLevel, 'coastal_hurricane');

  listeners.pointerdown?.({
    clientX: title.buttonRect.x + 10,
    clientY: title.buttonRect.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const scene = game.scenes.currentScene;
  assert.equal(scene.levelId, 'coastal_hurricane');
  assert.equal(scene.weather.hurricaneMode, true);
  assert.equal(scene.stormPhysics.hurricaneMode, true);

  // Salvage 3 damaged coastal houses via KeyE
  for (let i = 0; i < 3; i += 1) {
    const cache = scene.supplyCaches[i];
    scene.player.x = cache.x - 24;
    scene.player.y = cache.y;
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.pressKey('KeyE');
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.releaseKey('KeyE');
    assert.equal(cache.looted, true);
  }

  // Gather timber & stone + craft Stone Hammer & planks + build reinforced shelter (2 fnd + 3 walls + 1 roof + 2 supports)
  scene.inventory.addResource('wood', 20);
  scene.inventory.addResource('stone', 10);
  scene.inventory.addResource('leaves', 4);
  scene.inventory.addResource('fiber', 6);

  const craftCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
  };
  scene.crafting.craft('stone_hammer', craftCtx);
  scene.crafting.craft('rope', craftCtx);
  scene.crafting.craft('rope', craftCtx);
  for (let i = 0; i < 6; i += 1) {
    scene.crafting.craft('wooden_planks', craftCtx);
  }

  const cellA = scene.construction.snapToGrid(940, 840);
  const cellB = { gridX: cellA.gridX + 1, gridY: cellA.gridY };
  const buildCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    structural: scene.structural,
    worldBounds: scene.worldBounds,
  };
  scene.player.x = 1000;
  scene.player.y = 745;
  assert.equal(scene.construction.placePiece('wooden_foundation', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_foundation', cellB.gridX, cellB.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 270, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellB.gridX, cellB.gridY, 90, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('roof_panel', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('reinforcement_support', cellA.gridX, cellA.gridY, 180, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('reinforcement_support', cellB.gridX, cellB.gridY, 180, buildCtx).ok, true);

  // Verify dangerous coastal storm surge damages player if lingering near seawall during surge
  scene.storm.remainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'active');

  // Verify hurricane wind intensity & flying debris hazard spawn
  for (let i = 0; i < 30; i += 1) {
    nowMs += 50;
    game.loop.step(nowMs);
  }
  assert.ok(scene.weather.getStats().windSpeed > 435);
  const debris = scene.stormPhysics.spawnFallingHazard(scene.player.x + 80, scene.player.y, 'debris');
  assert.equal(debris.kind, 'debris');

  const hpBeforeSurge = scene.survival.health;
  scene.player.x = 1720;
  scene.player.y = 850;
  for (let i = 0; i < 20; i += 1) {
    nowMs += 50;
    game.loop.step(nowMs);
  }
  assert.ok(scene.survival.health < hpBeforeSurge);

  // Retreat inside reinforced shelter & survive hurricane to completion
  const roof = scene.construction.placedPieces.find((p) => p.pieceId === 'roof_panel');
  scene.player.x = roof.x;
  scene.player.y = roof.y;
  scene.storm.stormRemainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'ended');

  const lvl5Status = scene.levelSystem.getStatus(
    scene.construction.placedPieces,
    scene.storm.phase,
    scene.stormPhysics,
    scene.survival,
    scene.inventory
  );
  assert.equal(lvl5Status.completedCount, 4);
  assert.equal(lvl5Status.allComplete, true);

  game.destroy();
});

test('Phase 21: LightningValleyWorld, telegraphed strike zones, grounded shelter protection, and Level 6 completion', () => {
  // 1. Standalone LightningValleyWorld check (rocky valley, isolated trees, strike zones)
  const world = new LightningValleyWorld({ width: 2400, height: 1700 });
  const em = new EntityManager();
  const built = world.populate(em);
  assert.equal(built.shelterBounds, null);
  assert.equal(built.strikeZones.length, 5);
  assert.ok(em.queryByTag('rock').length >= 30);
  const trees = em.queryByTag('tree');
  assert.ok(trees.length >= 15 && trees.length <= 32); // isolated trees (limited wood)
  assert.equal(world.getZoneAt(840, 520), 'Danger: North Slate Crag');
  assert.equal(world.getZoneAt(1196, 880), 'Grounded Shelter Site');

  // 2. Full TitleScene -> LVL 6: LIGHTNING -> Strike Warning Zone -> Exposed Shock vs Grounded Shelter -> Completion
  const ctx = createMockCanvasContext();
  const listeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  nowMs += 16;
  game.loop.step(nowMs);
  assert.equal(game.scenes.currentName, 'title');

  const title = game.scenes.currentScene;
  const lvl6Btn = title.levelRects[6];
  assert.equal(lvl6Btn.id, 'lightning_valley');
  listeners.pointerdown?.({
    clientX: lvl6Btn.x + 10,
    clientY: lvl6Btn.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(title.selectedLevel, 'lightning_valley');

  listeners.pointerdown?.({
    clientX: title.buttonRect.x + 10,
    clientY: title.buttonRect.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const scene = game.scenes.currentScene;
  assert.equal(scene.levelId, 'lightning_valley');
  assert.equal(scene.stormPhysics.lightningMode, true);

  // Exposed player inside lightning warning zone gets shocked when bolt hits
  scene.player.x = 500;
  scene.player.y = 500;
  const hpBeforeShock = scene.survival.health;
  const strike = scene.stormPhysics.spawnLightningStrike(scene.player.x, scene.player.y, 0.25, 68);
  assert.equal(strike.struck, false);
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(strike.struck, true);
  assert.ok(scene.survival.health < hpBeforeShock);

  // Gather metal-free wood, stone & leaves and build grounded shelter (2 fnd + 3 walls + 1 roof + 2 supports)
  scene.inventory.addResource('wood', 22);
  scene.inventory.addResource('stone', 8);
  scene.inventory.addResource('leaves', 6);
  scene.inventory.addResource('fiber', 6);

  const craftCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
  };
  scene.crafting.craft('rope', craftCtx);
  scene.crafting.craft('rope', craftCtx);
  for (let i = 0; i < 6; i += 1) {
    scene.crafting.craft('wooden_planks', craftCtx);
  }

  const cellA = scene.construction.snapToGrid(1140, 880);
  const cellB = { gridX: cellA.gridX + 1, gridY: cellA.gridY };
  const buildCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    structural: scene.structural,
    worldBounds: scene.worldBounds,
  };
  scene.player.x = 1196;
  scene.player.y = 785;
  assert.equal(scene.construction.placePiece('wooden_foundation', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_foundation', cellB.gridX, cellB.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 270, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellB.gridX, cellB.gridY, 90, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('roof_panel', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('reinforcement_support', cellA.gridX, cellA.gridY, 180, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('reinforcement_support', cellB.gridX, cellB.gridY, 180, buildCtx).ok, true);

  assert.equal(scene.stormPhysics.evaluateGrounding(scene.construction.placedPieces).isGrounded, true);

  // Move inside grounded shelter: direct strike above grounded shelter is safely deflected (0 HP loss)!
  const roof = scene.construction.placedPieces.find((p) => p.pieceId === 'roof_panel');
  scene.player.x = roof.x;
  scene.player.y = roof.y;
  const hpInsideGrounded = scene.survival.health;
  const shieldedStrike = scene.stormPhysics.spawnLightningStrike(roof.x, roof.y, 0.2, 68);
  for (let i = 0; i < 6; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(shieldedStrike.struck, true);
  assert.ok(scene.survival.health >= hpInsideGrounded);

  // Finish intense thunderstorm -> Level 6 Complete!
  scene.storm.remainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'active');

  scene.storm.stormRemainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'ended');

  const lvl6Status = scene.levelSystem.getStatus(
    scene.construction.placedPieces,
    scene.storm.phase,
    scene.stormPhysics,
    scene.survival,
    scene.inventory
  );
  assert.equal(lvl6Status.completedCount, 4);
  assert.equal(lvl6Status.allComplete, true);

  game.destroy();
});

test('Phase 22: FrozenWildernessWorld, cabin scavenging, freezing mechanics, mid-storm repairs, and Level 7 completion', () => {
  // 1. Standalone FrozenWildernessWorld check (icy lakes, snow-covered forest, 3 cabins, hearth, build clearing)
  const world = new FrozenWildernessWorld({ width: 2600, height: 1800 });
  const em = new EntityManager();
  const built = world.populate(em);
  assert.equal(world.width, 2600);
  assert.equal(world.height, 1800);
  assert.equal(built.ponds.length, 2);
  assert.equal(built.supplyCaches.length, 3);
  assert.ok(built.hearth);
  assert.equal(built.shelterBounds, null);
  assert.ok(em.queryByTag('tree').length >= 30);
  assert.ok(em.queryByTag('rock').length >= 16);
  assert.equal(world.getZoneAt(1200, 900), 'Insulated Shelter Clearing');
  assert.equal(world.getZoneAt(720, 985), 'North Pine Cabin');

  // 2. Full TitleScene -> LVL 7: FROZEN -> Cabin scavenging -> Insulated shelter -> Blizzard repairs -> Completion
  const ctx = createMockCanvasContext();
  const listeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  nowMs += 16;
  game.loop.step(nowMs);
  assert.equal(game.scenes.currentName, 'title');

  const title = game.scenes.currentScene;
  const frozenPill = title.levelRects[7];
  assert.equal(frozenPill.id, 'frozen_wilderness');
  listeners.pointerdown?.({
    clientX: frozenPill.x + 10,
    clientY: frozenPill.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(title.selectedLevel, 'frozen_wilderness');

  listeners.pointerdown?.({
    clientX: title.buttonRect.x + 10,
    clientY: title.buttonRect.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const scene = game.scenes.currentScene;
  assert.equal(scene.levelId, 'frozen_wilderness');
  assert.equal(scene.weather.snowMode, true);
  assert.equal(scene.survival.temperatureMode, true);
  assert.equal(scene.levelSystem.targets.cabinsSearched, 3);
  assert.equal(scene.levelSystem.targets.repairsNeeded, 2);

  // Search all 3 abandoned cabins for firewood and thermal gear
  assert.equal(scene.supplyCaches.length, 3);
  for (const cache of scene.supplyCaches) {
    scene.player.x = cache.x - 24;
    scene.player.y = cache.y;
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.pressKey('KeyE');
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.releaseKey('KeyE');
    assert.equal(cache.looted, true);
  }
  assert.equal(scene.levelSystem.lootedSupplyIds.length, 3);
  assert.ok(scene.survival.coldInsulation >= 0.45);

  // Collect firewood & stone and craft building pieces for insulated shelter (2 fnd + 3 walls + 1 roof + 2 supports)
  scene.inventory.addResource('wood', 24);
  scene.inventory.addResource('stone', 10);
  scene.inventory.addResource('leaves', 6);
  scene.inventory.addResource('fiber', 8);

  const craftCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
  };
  scene.crafting.craft('rope', craftCtx);
  scene.crafting.craft('rope', craftCtx);
  for (let i = 0; i < 6; i += 1) {
    scene.crafting.craft('wooden_planks', craftCtx);
  }

  const cellA = scene.construction.snapToGrid(1220, 880);
  const cellB = { gridX: cellA.gridX + 1, gridY: cellA.gridY };
  const buildCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    structural: scene.structural,
    worldBounds: scene.worldBounds,
  };
  scene.player.x = 1288;
  scene.player.y = 785;
  assert.equal(scene.construction.placePiece('wooden_foundation', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_foundation', cellB.gridX, cellB.gridY, 0, buildCtx).ok, true);
  const wall1 = scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 0, buildCtx);
  const wall2 = scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 270, buildCtx);
  assert.equal(wall1.ok, true);
  assert.equal(wall2.ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellB.gridX, cellB.gridY, 90, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('roof_panel', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('reinforcement_support', cellA.gridX, cellA.gridY, 180, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('reinforcement_support', cellB.gridX, cellB.gridY, 180, buildCtx).ok, true);

  // Trigger snowstorm, simulate structural damage & repair 2 times mid-storm
  scene.storm.remainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'active');

  scene.inventory.addResource('wood', 6);
  wall1.piece.hp = Math.round(wall1.piece.maxHp * 0.5);
  wall2.piece.hp = Math.round(wall2.piece.maxHp * 0.5);

  scene.player.x = wall1.piece.x;
  scene.player.y = wall1.piece.y;
  assert.equal(scene._attemptRepairNearest()?.ok, true);

  scene.player.x = wall2.piece.x;
  scene.player.y = wall2.piece.y;
  assert.equal(scene._attemptRepairNearest()?.ok, true);
  assert.equal(scene.levelSystem.repairsCount, 2);

  // Shelter near roof & hearth to maintain body warmth and survive until blizzard ends -> Level 7 Complete!
  const roof = scene.construction.placedPieces.find((p) => p.pieceId === 'roof_panel');
  scene.player.x = roof.x;
  scene.player.y = roof.y;
  scene.storm.stormRemainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'ended');
  assert.ok(scene.survival.warmth > 0);

  const lvl7Status = scene.levelSystem.getStatus(
    scene.construction.placedPieces,
    scene.storm.phase,
    scene.stormPhysics,
    scene.survival,
    scene.inventory
  );
  assert.equal(lvl7Status.completedCount, 4);
  assert.equal(lvl7Status.allComplete, true);

  game.destroy();
});

test('Phase 23: SupercellWorld finale, outpost salvage, dual-roof bunker, mid-storm repairs, and Level 8 completion', () => {
  // 1. Standalone SupercellWorld check (retention basins, 4 outposts, lightning corridors, hearth, scarce resources)
  const world = new SupercellWorld({ width: 2800, height: 1900 });
  const em = new EntityManager();
  const built = world.populate(em);
  assert.equal(world.width, 2800);
  assert.equal(world.height, 1900);
  assert.equal(built.ponds.length, 2);
  assert.equal(built.supplyCaches.length, 4);
  assert.equal(built.strikeZones.length, 4);
  assert.ok(built.hearth);
  assert.equal(built.shelterBounds, null);
  assert.ok(em.queryByTag('tree').length >= 30);
  assert.ok(em.queryByTag('rock').length >= 18);
  assert.equal(world.getZoneAt(1300, 1000), 'Vortex Command Clearing');
  assert.equal(world.getZoneAt(1390, 405), 'North Relay Ruins');

  // 2. Full TitleScene -> LVL 8: SUPERCELL -> Outpost Salvage -> Dual-Roof Bunker -> Blizzard/Hurricane/Lightning -> Victory
  const ctx = createMockCanvasContext();
  const listeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  nowMs += 16;
  game.loop.step(nowMs);
  assert.equal(game.scenes.currentName, 'title');

  const title = game.scenes.currentScene;
  const lvl8Btn = title.levelRects[8];
  assert.equal(lvl8Btn.id, 'supercell_vortex');
  listeners.pointerdown?.({
    clientX: lvl8Btn.x + 10,
    clientY: lvl8Btn.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(title.selectedLevel, 'supercell_vortex');

  listeners.pointerdown?.({
    clientX: title.buttonRect.x + 10,
    clientY: title.buttonRect.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');

  const scene = game.scenes.currentScene;
  assert.equal(scene.levelId, 'supercell_vortex');
  assert.equal(scene.weather.hurricaneMode, true);
  assert.equal(scene.stormPhysics.hurricaneMode, true);
  assert.equal(scene.stormPhysics.lightningMode, true);

  // Salvage 3 outposts
  for (let i = 0; i < 3; i += 1) {
    const cache = scene.supplyCaches[i];
    scene.player.x = cache.x - 24;
    scene.player.y = cache.y;
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.pressKey('KeyE');
    nowMs += 16;
    game.loop.step(nowMs);
    game.input.releaseKey('KeyE');
    assert.equal(cache.looted, true);
  }
  assert.equal(scene.levelSystem.lootedSupplyIds.length, 3);

  // Gather & build dual-roof bunker (2 fnd + 4 walls + 2 roofs + 2 supports)
  scene.inventory.addResource('wood', 30);
  scene.inventory.addResource('stone', 12);
  scene.inventory.addResource('leaves', 8);
  scene.inventory.addResource('fiber', 10);

  const craftCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
  };
  scene.crafting.craft('rope', craftCtx);
  scene.crafting.craft('rope', craftCtx);
  for (let i = 0; i < 8; i += 1) {
    scene.crafting.craft('wooden_planks', craftCtx);
  }

  const cellA = scene.construction.snapToGrid(1340, 1020);
  const cellB = { gridX: cellA.gridX + 1, gridY: cellA.gridY };
  const buildCtx = {
    player: scene.player,
    entities: scene.entities,
    colliders: scene.colliders,
    interactables: scene.interactables,
    structural: scene.structural,
    worldBounds: scene.worldBounds,
  };
  scene.player.x = 1400;
  scene.player.y = 920;
  assert.equal(scene.construction.placePiece('wooden_foundation', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_foundation', cellB.gridX, cellB.gridY, 0, buildCtx).ok, true);
  const w1 = scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 0, buildCtx);
  const w2 = scene.construction.placePiece('wooden_wall', cellA.gridX, cellA.gridY, 270, buildCtx);
  assert.equal(w1.ok, true);
  assert.equal(w2.ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellB.gridX, cellB.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('wooden_wall', cellB.gridX, cellB.gridY, 90, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('roof_panel', cellA.gridX, cellA.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('roof_panel', cellB.gridX, cellB.gridY, 0, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('reinforcement_support', cellA.gridX, cellA.gridY, 180, buildCtx).ok, true);
  assert.equal(scene.construction.placePiece('reinforcement_support', cellB.gridX, cellB.gridY, 180, buildCtx).ok, true);

  // Trigger Supercell storm, perform 2 mid-storm repairs, and finish storm
  scene.storm.remainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'active');

  scene.inventory.addResource('wood', 8);
  w1.piece.hp = Math.round(w1.piece.maxHp * 0.5);
  w2.piece.hp = Math.round(w2.piece.maxHp * 0.5);
  scene.player.x = w1.piece.x;
  scene.player.y = w1.piece.y;
  assert.equal(scene._attemptRepairNearest()?.ok, true);
  scene.player.x = w2.piece.x;
  scene.player.y = w2.piece.y;
  assert.equal(scene._attemptRepairNearest()?.ok, true);
  assert.equal(scene.levelSystem.repairsCount, 2);

  const roof = scene.construction.placedPieces.find((p) => p.pieceId === 'roof_panel');
  scene.player.x = roof.x;
  scene.player.y = roof.y;
  scene.storm.stormRemainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(scene.storm.phase, 'ended');

  const lvl8Status = scene.levelSystem.getStatus(
    scene.construction.placedPieces,
    scene.storm.phase,
    scene.stormPhysics,
    scene.survival,
    scene.inventory
  );
  assert.equal(lvl8Status.completedCount, 4);
  assert.equal(lvl8Status.allComplete, true);

  game.destroy();
});

test('Phase 23 Campaign Progression: sequential unlocking across Levels 1–8, lock rejection, Victory Next-Level, & persistence', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  // Verify SaveSystem initial state & sequential unlocks 1 -> 8
  const save = new SaveSystem(null, mockStorage);
  assert.equal(save.isLevelUnlocked('wilderness'), true);
  assert.equal(save.isLevelUnlocked('abandoned_campsite'), true);
  assert.equal(save.isLevelUnlocked('flooded_forest'), false);
  assert.equal(save.isLevelUnlocked('supercell_vortex'), false);

  const sequence = [
    'abandoned_campsite',
    'flooded_forest',
    'mountain_blizzard',
    'desert_sandstorm',
    'coastal_hurricane',
    'lightning_valley',
    'frozen_wilderness',
    'supercell_vortex',
  ];
  for (let i = 0; i < sequence.length; i += 1) {
    const id = sequence[i];
    assert.equal(save.isLevelUnlocked(id), true);
    const res = save.completeLevel(id, { health: 90, completedCount: 4, totalCount: 4 });
    assert.equal(save.isLevelCompleted(id), true);
    if (i < sequence.length - 1) {
      assert.equal(res.newlyUnlocked, sequence[i + 1]);
      assert.equal(save.isLevelUnlocked(sequence[i + 1]), true);
    } else {
      assert.equal(res.newlyUnlocked, null);
    }
  }
  // Persistence across a fresh SaveSystem instance reading same storage
  const saveReloaded = new SaveSystem(null, mockStorage);
  assert.equal(saveReloaded.getProgression().completedLevels.length, 8);
  assert.equal(saveReloaded.isLevelUnlocked('supercell_vortex'), true);

  // Reset to fresh campaign state and verify TitleScene enforces locks & Victory unlocks Next Level
  save.resetProgression();
  assert.equal(save.isLevelUnlocked('flooded_forest'), false);

  const ctx = createMockCanvasContext();
  const listeners = {};
  const canvas = {
    width: 1280,
    height: 720,
    style: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    removeEventListener: () => {},
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
    focus: () => {},
  };

  let nowMs = 0;
  const game = new Game({
    canvas,
    container: { getBoundingClientRect: () => ({ width: 1280, height: 720 }) },
    win: {
      devicePixelRatio: 1,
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
  game.saveSystem = save;
  game.context.saveSystem = save;

  game.start();
  nowMs += 16;
  game.loop.step(nowMs);

  const title = game.scenes.currentScene;
  const lvl2Btn = title.levelRects[2];
  assert.equal(lvl2Btn.id, 'flooded_forest');
  assert.equal(lvl2Btn.unlocked, false);

  // Clicking locked Level 2 pill must refuse switch and display lock notice
  listeners.pointerdown?.({
    clientX: lvl2Btn.x + 10,
    clientY: lvl2Btn.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(title.selectedLevel, 'wilderness');
  assert.ok(title.lockNotice.includes('LOCKED'));

  // Select unlocked Level 1, clear storm, verify Level 2 unlocks & Victory NEXT button launches Level 2
  const lvl1Btn = title.levelRects[1];
  assert.equal(lvl1Btn.unlocked, true);
  listeners.pointerdown?.({
    clientX: lvl1Btn.x + 10,
    clientY: lvl1Btn.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  assert.equal(title.selectedLevel, 'abandoned_campsite');

  listeners.pointerdown?.({
    clientX: title.buttonRect.x + 10,
    clientY: title.buttonRect.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');
  const lvl1Scene = game.scenes.currentScene;

  lvl1Scene.storm.remainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  lvl1Scene.storm.stormRemainingSeconds = 0.1;
  for (let i = 0; i < 8; i += 1) {
    nowMs += 40;
    game.loop.step(nowMs);
  }
  assert.equal(lvl1Scene.storm.phase, 'ended');
  assert.equal(save.isLevelCompleted('abandoned_campsite'), true);
  assert.equal(save.isLevelUnlocked('flooded_forest'), true);
  assert.ok(lvl1Scene._endHitboxes.nextLevel, 'Victory overlay should expose NEXT LEVEL hitbox');

  // Click NEXT LEVEL on Victory overlay -> launches Level 2 directly!
  listeners.pointerdown?.({
    clientX: lvl1Scene._endHitboxes.nextLevel.x + 10,
    clientY: lvl1Scene._endHitboxes.nextLevel.y + 10,
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
  });
  nowMs += 16;
  game.loop.step(nowMs);
  listeners.pointerup?.({ clientX: 0, clientY: 0, pointerType: 'mouse', pointerId: 1, button: 0 });
  for (let i = 0; i < 20; i += 1) {
    nowMs += 30;
    game.loop.step(nowMs);
  }
  assert.equal(game.scenes.currentName, 'shelter');
  assert.equal(game.scenes.currentScene.levelId, 'flooded_forest');

  // Settings unlockAllLevels override works cleanly
  game.settings.set('unlockAllLevels', true);
  assert.equal(save.isLevelUnlocked('supercell_vortex', game.settings.get('unlockAllLevels')), true);

  game.destroy();
});
