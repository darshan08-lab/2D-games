# Storm Shelter

A 2D HTML5 Canvas wilderness survival and shelter-building game built with zero-dependency ES6 modules, adaptive portrait/landscape scaling, procedural Web Audio synthesis, LocalStorage save/load, and offline PWA support.

## Features

- **Top-Down 3200×2200 Wilderness**: Explore forests, bushes, boulder clusters, muddy terrain, two ponds, an Abandoned Ranger Cabin, an Old Fuel Garage, South Relay Ruins, and the Main Storm Shelter with live minimap and cached static ground rendering.
- **Resource Gathering & Tool Progression**: Chop trees for **Wood** (requires **Hatchet / Wooden Axe**), mine rocks for **Stone** (requires **Pickaxe / Stone Hammer**), forage bushes for **Leaves** and **Berries**, harvest wild reeds for **Plant Fibers**, and collect **Water** from pond shorelines or **Rainwater Collectors**.
- **Crafting Workbench**: Craft **Wooden Axe**, **Stone Hammer**, **Rope**, **Wooden Planks**, **Campfire**, **Rainwater Collector**, and **Repair Tools** with material validation and atomic deduction.
- **Grid-Snapped Shelter Construction & Structural Physics**: Build **Foundations**, rotatable **Wooden Walls**, openable **Wooden Doors**, **Roof Panels**, and **Reinforcement Supports**. Directional wind pressure, heavy rainfall, roof leaks, pond overflow flooding, and falling debris stress weak/unsupported structures while strong reinforced shelters endure.
- **Dynamic Weather & Storm Countdown**: Smooth transitions across **Sunny**, **Cloudy**, **Light Rain**, **Heavy Rain**, **Strong Winds**, and **Thunderstorm** with shifting wind direction, moving trees, flying leaves, lightning flashes, reduced visibility, and pause-safe countdown stages.
- **Survival & Difficulty Modes**: Manage **Health**, **Hunger**, **Thirst**, **Energy**, and **Stamina** across **Easy**, **Normal**, and **Hard** *(default)* difficulties.
- **Cross-Platform, Audio & Offline PWA**: Supports desktop keyboard/mouse (including wheel cycling & right-click rotation), mobile multitouch virtual joystick (`portrait` & `landscape` adaptive layouts), procedural Web Audio sound & ambience, LocalStorage save/load, and offline Service Worker caching.

## Setup & Running Locally

Because the game uses native ES modules (`<script type="module">`) and a Service Worker (`./sw.js`), serve the folder over HTTP:

```bash
python -m http.server 8080
```

Open `http://localhost:8080` in Chrome, Safari, Edge, or Firefox (or install directly as a standalone PWA from your browser's address bar / mobile share menu). Once cached, the game runs offline.

### Running Tests

```bash
node --test tests/systems.test.js
```

## Controls

### Desktop (Keyboard & Mouse)
- **Move / Sprint**: `WASD` or `Arrow` keys + hold `Shift`
- **Gather / Open Door / Interact**: `E` or Click highlighted target
- **Tools / Build Pieces**: `1`–`5` or Mouse Wheel
- **Crafting Workbench**: `C`
- **Build Mode**: `B` (`Q` or Right-Click to rotate, Left-Click or `Space` to place)
- **Repair Nearby Structure**: `F`
- **Survival Bag (Inventory)**: `I`
- **Eat Berries / Drink Water / Rest**: `H` / `J` / `K`
- **Cycle Weather Preview**: `T` | **Storm Squall Test**: `R`
- **Pause / Resume**: `P` or `Escape` | **Debug Telemetry**: `F3` / `Tab`

### Mobile & Touch
- **Virtual Thumbstick**: Drag in the lower-left area to steer (auto-enables on touch or toggle via `V` / Settings)
- **Action Buttons**: Hold **`RUN`** to sprint, tap **`ACT`** to gather or open doors
- **HUD Pills**: Tap **`BAG`**, **`PAUSE`**, **`CRAFT`**, **`BUILD`**, **`EAT`**, **`DRINK`**, **`REST`**, **`ROT`**, **`PLACE`**, and **`REPAIR`**

## Gameplay Guide

1. **Choose Difficulty** on the Main Menu (**Hard** is default; **Easy** and **Normal** adjust prep duration, resource yields, and storm intensity) or click **`CONTINUE`** to resume a saved run.
2. **Prepare Before the Storm Hits**: Gather **Wood**, **Stone**, **Fibers**, **Leaves**, **Berries**, and **Water** while watching the top-center countdown timer.
3. **Craft Tools & Build**: Open **`CRAFT [C]`** to make **Wooden Planks**, **Rope**, **Wooden Axe**, **Stone Hammer**, and **Campfires/Collectors**, then switch to **`BUILD [B]`** to lay Foundations, Walls, a Door, Reinforcement Supports, and Roof Panels.
4. **Survive the Tempest**: Keep your shelter repaired (`F`), stay sheltered during thunderstorms to avoid hypothermia/debris hits, manage hunger/thirst/energy (`H`/`J`/`K`), and endure until the storm clears!

## Project Structure

- `index.html`, `manifest.webmanifest`, `sw.js`, `assets/icon.svg`, `styles/main.css` — Host shell, PWA metadata, offline cache worker, and responsive styling
- `src/main.js`, `src/config/gameConfig.js` — Application entry point, worker registration, and central game/difficulty/weather/recipe config
- `src/core/` — `Game.js`, `GameLoop.js`, `CanvasScaler.js`
- `src/systems/` — `EventBus.js`, `InputManager.js`, `VirtualJoystick.js`, `SceneManager.js`, `AssetManager.js`, `EntityManager.js`, `Camera2D.js`, `CollisionSystem.js`, `InventorySystem.js`, `GatheringSystem.js`, `CraftingSystem.js`, `ConstructionSystem.js`, `StructuralSystem.js`, `StormSystem.js`, `WeatherSystem.js`, `StormPhysicsSystem.js`, `SurvivalSystem.js`, `AudioSystem.js`, `SettingsSystem.js`, `SaveSystem.js`
- `src/entities/` — `Entity.js`, `Survivor.js`, `WeatherParticle.js`, `WorldProp.js`, `CraftedStructure.js`, `ShelterPiece.js`
- `src/world/` — `WildernessWorld.js`
- `src/scenes/` & `src/ui/` — `BaseScene.js`, `TitleScene.js`, `ShelterScene.js`, `SettingsModal.js`
- `tests/systems.test.js` — Automated unit, integration, and end-to-end QA test suite
