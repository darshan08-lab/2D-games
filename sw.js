const CACHE_NAME = 'storm-shelter-cache-v9';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icon.svg',
  './styles/main.css',
  './src/main.js',
  './src/config/gameConfig.js',
  './src/core/CanvasScaler.js',
  './src/core/Game.js',
  './src/core/GameLoop.js',
  './src/entities/CraftedStructure.js',
  './src/entities/Entity.js',
  './src/entities/ShelterPiece.js',
  './src/entities/Survivor.js',
  './src/entities/WeatherParticle.js',
  './src/entities/WorldProp.js',
  './src/scenes/BaseScene.js',
  './src/scenes/ShelterScene.js',
  './src/scenes/TitleScene.js',
  './src/systems/AssetManager.js',
  './src/systems/AudioSystem.js',
  './src/systems/Camera2D.js',
  './src/systems/CollisionSystem.js',
  './src/systems/ConstructionSystem.js',
  './src/systems/CraftingSystem.js',
  './src/systems/EntityManager.js',
  './src/systems/EventBus.js',
  './src/systems/GatheringSystem.js',
  './src/systems/InputManager.js',
  './src/systems/InventorySystem.js',
  './src/systems/LevelSystem.js',
  './src/systems/SaveSystem.js',
  './src/systems/SettingsSystem.js',
  './src/systems/StormPhysicsSystem.js',
  './src/systems/StormSystem.js',
  './src/systems/StructuralSystem.js',
  './src/systems/SurvivalSystem.js',
  './src/systems/VirtualJoystick.js',
  './src/systems/WeatherSystem.js',
  './src/ui/SettingsModal.js',
  './src/world/BlizzardWorld.js',
  './src/world/CampsiteWorld.js',
  './src/world/CoastalWorld.js',
  './src/world/DesertWorld.js',
  './src/world/FloodedForestWorld.js',
  './src/world/FrozenWildernessWorld.js',
  './src/world/LightningValleyWorld.js',
  './src/world/SupercellWorld.js',
  './src/world/WildernessWorld.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        // Refresh cache in background when online
        fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.ok) {
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, networkResponse));
            }
          })
          .catch(() => {});
        return cachedResponse;
      }

      return fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => {
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return Response.error();
        });
    })
  );
});
