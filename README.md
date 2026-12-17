# Storm Shelter

A 2D top-down HTML5 Canvas survival and shelter-construction game built with modular ES6 JavaScript systems, Web Audio synthesized sound effects, responsive portrait/landscape scaling, LocalStorage save/load, and Progressive Web App (PWA) offline support.

## Core Features

- **Wilderness World & 8-Level Unlockable Campaign**: Play Open Wilderness survival (`WildernessWorld`) or progress through all 8 unlockable campaign survival levels from the main menu (`[Tab]` or click; clearing each level unlocks the next, or toggle **Unlock All Campaign Levels** in `Settings`): **LVL 1: CAMPSITE** (`CampsiteWorld`), **LVL 2: FLOODED** (`FloodedForestWorld`), **LVL 3: BLIZZARD** (`BlizzardWorld`), **LVL 4: SANDSTORM** (`DesertWorld`), **LVL 5: HURRICANE** (`CoastalWorld`), **LVL 6: LIGHTNING** (`LightningValleyWorld`), **LVL 7: FROZEN** (`FrozenWildernessWorld`), and **LVL 8: SUPERCELL** (`SupercellWorld` finale combining hurricane winds, lightning corridors, flood basins, outpost salvage, dual-roof bunker building, and mid-storm repairs).
- **Resource Gathering**: Gather **Wood**, **Stone**, **Leaves**, **Berries**, **Plant Fiber**, and **Water** with animated harvesting and tool-tier requirements.
- **Crafting & Tool Progression**: Craft a **Wooden Axe**, **Stone Hammer**, **Rope**, **Wooden Planks**, **Campfire**, **Rainwater Collector**, and **Repair Toolkit**. Tools unlock faster harvesting, bonus yields, and structural repair.
- **Grid Shelter Construction & Structural Durability**: Snap foundations, walls, doors, roofs, and reinforcement supports onto the world grid. Each component tracks health, storm resistance, and support rules—weak or unsupported roofs/walls fail under storm pressure while reinforced shelters keep you safe.
- **Storm Countdown, Dynamic Weather & Physics**: Race a staged preparation timer across **Easy**, **Normal**, and **Hard** (default) difficulties. Experience smooth transitions from sunny skies through cloudy, light/heavy rain, high winds, and severe thunderstorms with shifting wind vectors, tree sway, roof leaks, rising floodwater, and falling branches.
- **Survival & Cross-Platform Controls**: Manage **Health**, **Hunger**, **Thirst**, **Energy**, and **Stamina** with keyboard + mouse or mobile multitouch virtual joystick (`MOVE`, `RUN`, `ACT`), portrait/landscape adaptation, LocalStorage persistence (`SAVE GAME` / `CONTINUE`), synthesized audio ambience, and offline PWA caching.

## Setup & Running Locally

Serve the project over HTTP (required for ES6 modules, PWA manifest, and Service Worker registration):

```bash
python -m http.server 8080
```

Or using Node:

```bash
npx --yes serve .
```

Then open `http://localhost:8080` (or the URL printed by `serve`) in any modern desktop or mobile browser. Once loaded over `http://localhost` or HTTPS, `sw.js` caches the app shell and all modules for offline play and PWA installation.

## Running Automated Tests

```bash
node --test tests/systems.test.js
```

*(or `npm test` where PowerShell script execution is enabled)*

## Controls

### Desktop (Keyboard & Mouse)
- **Move**: `W` `A` `S` `D` or Arrow Keys
- **Sprint**: Hold `Shift`
- **Gather / Interact / Eat Berries / Drink Water**: `E` or Left-Click near target
- **Tools (`1`–`4`)**: Switch between **Hands**, **Axe**, **Hammer**, and **Repair Kit**
- **Inventory Bag**: `I` (or click `[I] BAG`)
- **Crafting Menu**: `C` (or click `[C] CRAFT`)
- **Build Mode**: `B` (select piece `1`–`5`, rotate `Q`/Right-Click, place `Space`/Left-Click, exit `B` or `Esc`)
- **Repair Nearest Damaged Piece**: `F` (when equipped/crafted tools permit)
- **Quick Survival Actions**: `H` Eat Berries | `J` Drink Water | `K` Rest (faster near campfire/shelter)
- **Pause / Save Menu**: `P` or `Esc`
- **Settings / Main Menu**: `S` on Main Menu (or Pause -> `SETTINGS`) | `M` Main Menu
- **Debug Overlay / Weather Preview**: `F3` / `Tab` telemetry | `T` weather cycle | `R` squall test

### Mobile & Touch
- **Left Virtual Analog Stick**: Smooth 360-degree movement (hold `RUN` button to sprint)
- **Right `ACT` Button**: Contextual gather / interact / door toggle
- **Interactive HUD**: Tap hotbar slots, `[C] CRAFT`, `[B] BUILD` piece bar (`ROT`, `PLACE`, `EXIT`), `[I] BAG`, and `[P] PAUSE`
- **Toggle Virtual Controls Anytime**: Press `V` or toggle **Touch Controls** in `Settings`

## How to Play

1. Choose **Easy**, **Normal**, or **Hard** on the main menu and press **ENTER SHELTER** (or **CONTINUE** to resume a saved run).
2. During the **Preparation Countdown**, chop trees for wood, mine rocks for stone, pick berries/leaves, craft essential tools (`[C]`), and build a covered shelter (`[B]`) with foundations, enclosing walls, a door, roof panels, and supports.
3. Monitor Hunger, Thirst, Energy, and Shelter Durability as storm warnings escalate.
4. Shelter indoors, repair damaged walls/roofs (`[F]`), and keep vitals steady until the storm passes to achieve victory (or continue into Freeplay).

## Project Structure

- `index.html`, `manifest.webmanifest`, `sw.js`, `assets/icon.svg` — HTML shell, PWA manifest, and Service Worker offline cache
- `styles/main.css` — Responsive full-viewport layout and safe-area canvas container
- `src/main.js` — Bootstrap entry and Service Worker registration
- `src/config/gameConfig.js` — Difficulty presets, resource definitions, recipes, building pieces, weather & palette config
- `src/core/` — `Game.js`, `GameLoop.js`, `CanvasScaler.js`
- `src/scenes/` — `BaseScene.js`, `TitleScene.js`, `ShelterScene.js`
- `src/world/` — `WildernessWorld.js`, `CampsiteWorld.js`, `FloodedForestWorld.js`, `BlizzardWorld.js`, `DesertWorld.js`, `CoastalWorld.js`, `LightningValleyWorld.js`, `FrozenWildernessWorld.js`, `SupercellWorld.js`
- `src/entities/` — `Entity.js`, `Survivor.js`, `WorldProp.js`, `ShelterPiece.js`, `CraftedStructure.js`, `WeatherParticle.js`
- `src/systems/` — `AudioSystem.js`, `AssetManager.js`, `Camera2D.js`, `CollisionSystem.js`, `ConstructionSystem.js`, `CraftingSystem.js`, `EntityManager.js`, `EventBus.js`, `GatheringSystem.js`, `InputManager.js`, `InventorySystem.js`, `LevelSystem.js`, `SaveSystem.js`, `SceneManager.js`, `SettingsSystem.js`, `StormPhysicsSystem.js`, `StormSystem.js`, `StructuralSystem.js`, `SurvivalSystem.js`, `VirtualJoystick.js`, `WeatherSystem.js`
- `src/ui/` — `SettingsModal.js`
- `tests/systems.test.js` — Automated end-to-end systems and integration tests
