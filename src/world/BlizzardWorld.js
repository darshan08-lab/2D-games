import {
  TreeProp,
  BushProp,
  RockProp,
  FiberPatchProp,
  PondEntity,
  AbandonedSupplyProp,
} from '../entities/WorldProp.js';
import { CampfireStructure } from '../entities/CraftedStructure.js';

function createRng(seed = 180303) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates Level 3 ("The Mountain Blizzard") — a snow-blanketed alpine ridge
 * with wind-carved drifts, frosted dry wood & mountain boulders, a stokeable
 * stone Mountain Hearth, 3 warm-clothing & survival supply caches, and an
 * insulated shelter build site.
 */
export class BlizzardWorld {
  /**
   * @param {{ width: number, height: number }} [worldBounds]
   * @param {number} [seed=180303]
   */
  constructor(worldBounds = { width: 2400, height: 1700 }, seed = 180303) {
    this.width = worldBounds.width;
    this.height = worldBounds.height;
    this.seed = seed;

    this.shelterBounds = null;
    this.campsiteCenter = { x: 1196, y: 785 };
    this.buildSiteBounds = { x: 1052, y: 800, width: 280, height: 196 };

    this.ponds = [{ x: 640, y: 1220, rx: 115, ry: 72, name: 'Thermal Ice Spring' }];

    // Snowdrifts & frozen rock scree
    this.mudZones = [
      { x: 640, y: 1220, rx: 165, ry: 110 },
      { x: 1720, y: 540, rx: 180, ry: 120 },
      { x: 780, y: 460, rx: 170, ry: 110 },
    ];

    this.trails = [
      [
        [1196, 785],
        [980, 580],
        [780, 440],
      ],
      [
        [1196, 785],
        [1490, 720],
        [1780, 660],
      ],
      [
        [1196, 860],
        [960, 1060],
        [720, 1170],
      ],
    ];

    this.zones = [
      { name: 'Alpine Shelter Site', ...this.buildSiteBounds },
      { name: 'Summit Base Hearth', x: 960, y: 620, width: 460, height: 420 },
      { name: 'Northwest Ice Pass', x: 460, y: 240, width: 520, height: 380 },
      { name: 'East Crag Ridge', x: 1520, y: 420, width: 620, height: 640 },
      { name: 'Thermal Ice Spring', x: 420, y: 1040, width: 460, height: 340 },
    ];

    this.terrainCanvas = null;
  }

  /**
   * Populates alpine pine/deadwood, slate rocks, warm clothing caches, starter Mountain Hearth,
   * alpine shrubs, reeds, and thermal spring.
   * @param {import('../systems/EntityManager.js').EntityManager} entityManager
   */
  populate(entityManager) {
    const colliders = [];
    const resourceNodes = [];
    const supplyCaches = [];
    const rng = createRng(this.seed);

    // Starter stone-ring Mountain Hearth just north of the shelter build clearing
    const hearth = new CampfireStructure(1196, 736, true);
    hearth.label = 'Mountain Hearth';
    hearth.stokeTimer = 18;
    entityManager.add(hearth);
    if (hearth.collider) colliders.push(hearth.collider);

    this._buildSupplyCaches(entityManager, colliders, supplyCaches);
    this._buildPonds(entityManager, colliders, resourceNodes);
    this._buildFoliageAndRocks(entityManager, colliders, resourceNodes, rng);
    this.buildTerrainCanvas();

    return {
      colliders,
      resourceNodes,
      supplyCaches,
      hearth,
      shelterBounds: null,
      buildSiteBounds: this.buildSiteBounds,
      zones: this.zones,
      ponds: this.ponds,
    };
  }

  getZoneAt(x, y) {
    for (const z of this.zones) {
      if (x >= z.x && x <= z.x + z.width && y >= z.y && y <= z.y + z.height) {
        return z.name;
      }
    }
    return 'Snowy Mountain Slope';
  }

  renderGround(ctx, camera) {
    if (!this.terrainCanvas) {
      ctx.fillStyle = '#c8d9e8';
      ctx.fillRect(0, 0, this.width, this.height);
      return;
    }

    const viewW = Math.ceil(camera.viewportWidth / camera.zoom) + 4;
    const viewH = Math.ceil(camera.viewportHeight / camera.zoom) + 4;
    const sx = Math.max(0, Math.floor(camera.x) - 2);
    const sy = Math.max(0, Math.floor(camera.y) - 2);
    const sw = Math.min(this.width - sx, viewW);
    const sh = Math.min(this.height - sy, viewH);

    if (sw > 0 && sh > 0) {
      ctx.drawImage(this.terrainCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
    }
  }

  buildTerrainCanvas() {
    if (typeof document === 'undefined') {
      this.terrainCanvas = null;
      return null;
    }

    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.terrainCanvas = null;
      return null;
    }

    const rng = createRng(this.seed + 91);

    // Snow-covered alpine rock slope base
    ctx.fillStyle = '#9db5cb';
    ctx.fillRect(0, 0, this.width, this.height);

    // Layered snowdrifts and icy slate patches
    for (let i = 0; i < 60; i += 1) {
      const gx = rng() * this.width;
      const gy = rng() * this.height;
      const gr = 90 + rng() * 180;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(222, 236, 248, 0.42)' : 'rgba(122, 146, 170, 0.34)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, gr, gr * (0.55 + rng() * 0.35), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Wind-scoured gravel mountain trails
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of this.trails) {
      ctx.strokeStyle = 'rgba(72, 84, 98, 0.72)';
      ctx.lineWidth = 48;
      ctx.beginPath();
      path.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Cleared stone pad for insulated mountain shelter
    const bs = this.buildSiteBounds;
    ctx.fillStyle = 'rgba(62, 74, 88, 0.72)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.55)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.fillRect(bs.x, bs.y, bs.width, bs.height);
    ctx.strokeRect(bs.x, bs.y, bs.width, bs.height);
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(234, 242, 251, 0.6)';
    ctx.font = '600 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('INSULATED SHELTER PAD [B]', bs.x + bs.width / 2, bs.y + bs.height / 2 + 4);
    ctx.textAlign = 'left';

    this.terrainCanvas = canvas;
    return canvas;
  }

  _buildSupplyCaches(entityManager, colliders, supplyCaches) {
    const specs = [
      {
        id: 'blizz_parka_stash',
        x: 785,
        y: 445,
        label: 'Thermal Parka Cache',
        variant: 'pack',
        warmGear: 1,
        warmGearLabel: 'Thermal Parka',
        rewards: { wood: 3, wooden_planks: 2, berries: 2 },
      },
      {
        id: 'blizz_gear_chest',
        x: 1755,
        y: 660,
        label: 'Mountaineer Gear Chest',
        variant: 'chest',
        warmGear: 1,
        warmGearLabel: 'Insulated Boots & Gloves',
        rewards: { stone: 3, rope: 2, fiber: 3 },
      },
      {
        id: 'blizz_rescue_pack',
        x: 760,
        y: 1140,
        label: 'Alpine Rescue Pack',
        variant: 'pack',
        warmGear: 1,
        warmGearLabel: 'Wool Cloak',
        rewards: { wooden_planks: 2, water: 2, berries: 2 },
      },
    ];

    for (const spec of specs) {
      const cache = new AbandonedSupplyProp(spec.x, spec.y, spec);
      entityManager.add(cache);
      if (cache.collider) colliders.push(cache.collider);
      supplyCaches.push(cache);
    }
  }

  _buildPonds(entityManager, colliders, resourceNodes) {
    for (const p of this.ponds) {
      const pond = new PondEntity(p.x, p.y, p.rx, p.ry);
      entityManager.add(pond);
      colliders.push(...pond.colliders);
      resourceNodes.push(...pond.waterNodes);
    }
  }

  _isClearLocation(x, y, pad = 42, placed = []) {
    if (x < 68 || y < 68 || x > this.width - 68 || y > this.height - 68) return false;

    if (Math.hypot(x - 1196, y - 765) < 125) return false;

    const bs = this.buildSiteBounds;
    if (
      x >= bs.x - pad &&
      x <= bs.x + bs.width + pad &&
      y >= bs.y - pad &&
      y <= bs.y + bs.height + pad
    ) {
      return false;
    }

    for (const p of this.ponds) {
      const nx = (x - p.x) / (p.rx + pad);
      const ny = (y - p.y) / (p.ry + pad);
      if (nx * nx + ny * ny <= 1) return false;
    }

    for (const path of this.trails) {
      for (let i = 0; i < path.length - 1; i += 1) {
        const [x1, y1] = path[i];
        const [x2, y2] = path[i + 1];
        const dx = x2 - x1;
        const dy = y2 - y1;
        const lenSq = dx * dx + dy * dy;
        const t = lenSq > 0 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lenSq)) : 0;
        const dist = Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
        if (dist < 42 + pad * 0.4) return false;
      }
    }

    for (const prev of placed) {
      if (Math.hypot(x - prev.x, y - prev.y) < pad + (prev.pad ?? 28)) return false;
    }
    return true;
  }

  _buildFoliageAndRocks(entityManager, colliders, resourceNodes, rng) {
    const placed = [
      { x: 1196, y: 736, pad: 44 },
      { x: 785, y: 445, pad: 44 },
      { x: 1755, y: 660, pad: 44 },
      { x: 760, y: 1140, pad: 44 },
    ];

    const addEntity = (entity, pad) => {
      entityManager.add(entity);
      if (entity.collider) colliders.push(entity.collider);
      if (entity.isResourceNode) resourceNodes.push(entity);
      placed.push({ x: entity.x, y: entity.y, pad });
    };

    // Accessible dry deadwood, mountain pines, boulders, and alpine shrubs
    const starterProps = [
      [new TreeProp(940, 680, 1.0, 'dead'), 40],
      [new TreeProp(1430, 700, 1.05, 'pine'), 40],
      [new TreeProp(1410, 1005, 1.0, 'dead'), 40],
      [new TreeProp(955, 1015, 1.0, 'pine'), 40],
      [new RockProp(1365, 760, 25, 'boulder'), 35],
      [new RockProp(1015, 745, 24, 'cluster'), 35],
      [new RockProp(1385, 920, 26, 'boulder'), 35],
      [new RockProp(885, 865, 24, 'cluster'), 35],
      [new BushProp(985, 795, 17, 'berry'), 26],
      [new BushProp(1365, 835, 17, 'fern'), 26],
      [new FiberPatchProp(930, 945), 22],
      [new FiberPatchProp(1375, 875), 22],
    ];
    for (const [ent, pad] of starterProps) {
      addEntity(ent, pad);
    }

    let attempts = 0;
    let treeCount = 0;
    while (treeCount < 52 && attempts < 420) {
      attempts += 1;
      const x = 90 + rng() * (this.width - 180);
      const y = 90 + rng() * (this.height - 180);
      if (!this._isClearLocation(x, y, 42, placed)) continue;
      const variant = rng() < 0.5 ? 'dead' : rng() < 0.85 ? 'pine' : 'oak';
      addEntity(new TreeProp(x, y, 0.88 + rng() * 0.28, variant), 40);
      treeCount += 1;
    }

    attempts = 0;
    let rockCount = 0;
    while (rockCount < 38 && attempts < 360) {
      attempts += 1;
      const x = 110 + rng() * (this.width - 220);
      const y = 110 + rng() * (this.height - 220);
      if (!this._isClearLocation(x, y, 36, placed)) continue;
      const variant = rng() < 0.5 ? 'boulder' : rng() < 0.8 ? 'cluster' : 'mossy';
      addEntity(new RockProp(x, y, 22 + rng() * 11, variant), 35);
      rockCount += 1;
    }

    attempts = 0;
    let bushCount = 0;
    while (bushCount < 20 && attempts < 240) {
      attempts += 1;
      const x = 150 + rng() * (this.width - 300);
      const y = 150 + rng() * (this.height - 300);
      if (!this._isClearLocation(x, y, 28, placed)) continue;
      const variant = rng() < 0.45 ? 'berry' : 'bramble';
      addEntity(new BushProp(x, y, 16 + rng() * 4, variant), 26);
      bushCount += 1;
    }

    attempts = 0;
    let fiberCount = 0;
    while (fiberCount < 16 && attempts < 200) {
      attempts += 1;
      const x = 180 + rng() * (this.width - 360);
      const y = 180 + rng() * (this.height - 360);
      if (!this._isClearLocation(x, y, 24, placed)) continue;
      addEntity(new FiberPatchProp(x, y), 22);
      fiberCount += 1;
    }
  }
}
