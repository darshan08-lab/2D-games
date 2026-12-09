# Storm Shelter (Phase 1 — Game Foundation)

A 2D HTML5 Canvas game built with modular ES6 JavaScript systems, responsive DPR-aware scaling, and a `requestAnimationFrame` fixed/variable-step game loop.

## Project Structure

- `index.html` — Canvas host shell and entry module script
- `styles/main.css` — Responsive viewport layout and canvas framing
- `src/main.js` — Application bootstrap and global error guard
- `src/config/gameConfig.js` — Logical resolution, timing, palette, and gameplay constants
- `src/core/GameLoop.js` — `requestAnimationFrame` loop with clamped delta time, fixed-step accumulator, FPS metrics, and pause/visibility handling
- `src/core/CanvasScaler.js` — Responsive aspect-ratio scaling, HiDPI backing store sizing, and client-to-logical coordinate mapping
- `src/core/Game.js` — Top-level orchestrator wiring loop, scaler, input, assets, camera, and scenes
- `src/systems/EventBus.js` — Lightweight pub/sub event bus
- `src/systems/InputManager.js` — Unified keyboard and pointer input with per-frame edge states
- `src/systems/SceneManager.js` — Scene registry, lifecycle hooks, and fade transitions
- `src/systems/AssetManager.js` — Asynchronous asset loader and cache
- `src/systems/EntityManager.js` — Deferred-safe entity registry, tag queries, update/render pipeline
- `src/systems/Camera2D.js` — Smooth-follow 2D camera with bounds clamping and screen shake
- `src/entities/Entity.js` — Base entity class
- `src/entities/WeatherParticle.js` — Procedural rain/ash storm particle
- `src/scenes/BaseScene.js` — Shared scene interface
- `src/scenes/TitleScene.js` — Atmospheric Phase 1 title screen
- `src/scenes/ShelterScene.js` — Interactive Phase 1 shelter foundation scene with debug telemetry
- `tests/systems.test.js` — Automated unit tests (`node --test`)

## Running Locally

Because the project uses native ES modules (`<script type="module">`), serve the directory over HTTP:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080` in your browser.

## Running Tests

```bash
npm test
```
