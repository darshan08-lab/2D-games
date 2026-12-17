import {
  TreeProp,
  BushProp,
  RockProp,
  FiberPatchProp,
  PondEntity,
  AbandonedProp,
  AbandonedSupplyProp,
  BuildingBlock,
} from '../entities/WorldProp.js';

function createRng(seed = 190404) {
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
 * Generates Level 4 ("The Desert Sandstorm") — arid wind-rippled sand dunes,
 * cracked alkali flats, 3 abandoned sandstone structures, 4 ruin supply caches,
 * scarce desert scrub timber & sandstone boulders, a deep oasis well, and a
 * sand-anchored shelter clearing.
 */
export class DesertWorld {
  /**
   * @param {{ width: number, height: number }} [worldBounds]
   * @param {number} [seed=190404]
   */
  constructor(worldBounds = { width: 2400, height: 1700 }, seed = 190404) {
    this.width = worldBounds.width;
    this.height = worldBounds.height;
    this.seed = seed;

    this.shelterBounds = null;
    this.campsiteCenter = { x: 1196, y: 785 };
    this.buildSiteBounds = { x: 1052, y: 800, width: 280, height: 196 };

    this.outpostBounds = { x: 640, y: 420, width: 280, height: 220 };
    this.caravanBounds = { x: 1620, y: 520, width: 300, height: 230 };
    this.cisternBounds = { x: 1520, y: 1160, width: 280, height: 220 };

    this.ponds = [{ x: 620, y: 1240, rx: 108, ry: 68, name: 'Mirage Oasis Well' }];

    // Alkali sand-trap basins & shifting loose dune drifts
    this.mudZones = [
      { x: 620, y: 1240, rx: 155, ry: 105 },
      { x: 1280, y: 360, rx: 220, ry: 120 },
      { x: 460, y: 820, rx: 200, ry: 140 },
    ];

    this.trails = [
      [
        [1196, 785],
        [980, 620],
        [780, 530],
      ],
      [
        [1196, 785],
        [1460, 700],
        [1760, 635],
      ],
      [
        [1196, 860],
        [940, 1080],
        [710, 1200],
      ],
      [
        [1196, 880],
        [1420, 1060],
        [1640, 1240],
      ],
    ];

    this.zones = [
      { name: 'Shelter Anchor Site', ...this.buildSiteBounds },
      { name: 'Abandoned Outpost', ...this.outpostBounds },
      { name: 'Ruined Caravan Depot', ...this.caravanBounds },
      { name: 'Sunken Cistern Ruins', ...this.cisternBounds },
      { name: 'Mirage Oasis Well', x: 420, y: 1080, width: 420, height: 340 },
    ];

    this.terrainCanvas = null;
  }

  /**
   * Populates abandoned sandstone buildings, searchable caches, oasis water,
   * sparse deadwood timber, sandstone rocks, desert shrubs, and cacti/reeds.
   * @param {import('../systems/EntityManager.js').EntityManager} entityManager
   */
  populate(entityManager) {
    const colliders = [];
    const resourceNodes = [];
    const supplyCaches = [];
    const rng = createRng(this.seed);

    this._buildAbandonedStructures(entityManager, colliders);
    this._buildSupplyCaches(entityManager, colliders, supplyCaches);
    this._buildPonds(entityManager, colliders, resourceNodes);
    this._buildFoliageAndRocks(entityManager, colliders, resourceNodes, rng);
    this.buildTerrainCanvas();

    return {
      colliders,
      resourceNodes,
      supplyCaches,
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
    return 'Scorching Sand Dunes';
  }

  renderGround(ctx, camera) {
    if (!this.terrainCanvas) {
      ctx.fillStyle = '#9a7140';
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

    const rng = createRng(this.seed + 19);

    // Sun-baked ochre desert sand base
    ctx.fillStyle = '#8b6334';
    ctx.fillRect(0, 0, this.width, this.height);

    // Wind-carved sand dune ridges
    for (let i = 0; i < 64; i += 1) {
      const gx = rng() * this.width;
      const gy = rng() * this.height;
      const gr = 95 + rng() * 190;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(186, 138, 76, 0.36)' : 'rgba(98, 68, 36, 0.34)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, gr, gr * 0.42, 0.28 + rng() * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cracked sandstone & caravan dirt tracks
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of this.trails) {
      ctx.strokeStyle = 'rgba(116, 84, 48, 0.78)';
      ctx.lineWidth = 52;
      ctx.beginPath();
      path.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Sandstone foundation slabs inside the 3 abandoned ruins
    for (const b of [this.outpostBounds, this.caravanBounds, this.cisternBounds]) {
      ctx.fillStyle = '#68553f';
      ctx.fillRect(b.x, b.y, b.width, b.height);
      ctx.strokeStyle = 'rgba(210, 178, 128, 0.3)';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x + 6, b.y + 6, b.width - 12, b.height - 12);
    }

    // Shelter anchor site markers
    const bs = this.buildSiteBounds;
    ctx.fillStyle = 'rgba(92, 74, 52, 0.72)';
    ctx.strokeStyle = 'rgba(246, 179, 82, 0.58)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.fillRect(bs.x, bs.y, bs.width, bs.height);
    ctx.strokeRect(bs.x, bs.y, bs.width, bs.height);
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(245, 232, 206, 0.68)';
    ctx.font = '600 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SAND-RESISTANT SHELTER SITE [B]', bs.x + bs.width / 2, bs.y + bs.height / 2 + 4);
    ctx.textAlign = 'left';

    this.terrainCanvas = canvas;
    return canvas;
  }

  _buildAbandonedStructures(entityManager, colliders) {
    const addWallRect = (x, y, w, h, label = '') => {
      const blk = new BuildingBlock({
        x,
        y,
        width: w,
        height: h,
        fill: '#5c4936',
        stroke: '#8c7054',
        label,
      });
      entityManager.add(blk);
      colliders.push(blk.collider);
    };

    // Helper for open sandstone ruin perimeter with accessible South/North gap
    const buildRuin = (b, label) => {
      const t = 18;
      addWallRect(b.x, b.y, b.width, t);
      addWallRect(b.x, b.y, t, b.height);
      addWallRect(b.x + b.width - t, b.y, t, b.height);
      // South doorway opening
      const gapW = 76;
      const sideW = (b.width - gapW) / 2;
      addWallRect(b.x, b.y + b.height - t, sideW, t);
      addWallRect(b.x + sideW + gapW, b.y + b.height - t, sideW, t, label);
    };

    buildRuin(this.outpostBounds, 'OUTPOST');
    buildRuin(this.caravanBounds, 'CARAVAN');
    buildRuin(this.cisternBounds, 'CISTERN');

    const props = [
      new AbandonedProp(1120, 742, 'crate', 0.15),
      new AbandonedProp(1265, 755, 'barrel', 0),
      new AbandonedProp(1760, 790, 'car_wreck', 0.08),
      new AbandonedProp(900, 920, 'barrel', 0),
    ];
    for (const p of props) {
      entityManager.add(p);
      if (p.collider) colliders.push(p.collider);
    }
  }

  _buildSupplyCaches(entityManager, colliders, supplyCaches) {
    const specs = [
      {
        id: 'desert_outpost_crate',
        x: 780,
        y: 520,
        label: 'Outpost Timber Crate',
        variant: 'crate',
        rewards: { wood: 4, wooden_planks: 3, fiber: 2 },
      },
      {
        id: 'desert_caravan_chest',
        x: 1770,
        y: 625,
        label: 'Caravan Salvage Chest',
        variant: 'chest',
        rewards: { stone: 4, rope: 2, wooden_planks: 2 },
      },
      {
        id: 'desert_cistern_water',
        x: 1660,
        y: 1265,
        label: 'Sealed Water Cask',
        variant: 'barrel',
        rewards: { water: 4, berries: 2, leaves: 2 },
      },
      {
        id: 'desert_nomad_pack',
        x: 735,
        y: 1125,
        label: 'Nomad Supply Pack',
        variant: 'pack',
        rewards: { water: 2, wood: 3, rope: 1, berries: 2 },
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
    if (Math.hypot(x - 1196, y - 785) < 120) return false;

    for (const r of [this.buildSiteBounds, this.outpostBounds, this.caravanBounds, this.cisternBounds]) {
      if (
        x >= r.x - pad &&
        x <= r.x + r.width + pad &&
        y >= r.y - pad &&
        y <= r.y + r.height + pad
      ) {
        return false;
      }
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
      { x: 780, y: 520, pad: 44 },
      { x: 1770, y: 625, pad: 44 },
      { x: 1660, y: 1265, pad: 44 },
      { x: 735, y: 1125, pad: 44 },
      { x: 1760, y: 790, pad: 68 },
    ];

    const addEntity = (entity, pad) => {
      entityManager.add(entity);
      if (entity.collider) colliders.push(entity.collider);
      if (entity.isResourceNode) resourceNodes.push(entity);
      placed.push({ x: entity.x, y: entity.y, pad });
    };

    // Scarce dry desert deadwood snags, desert sandstone rocks & succulent bushes near anchor site
    const starterProps = [
      [new TreeProp(945, 705, 0.95, 'dead'), 40],
      [new TreeProp(1425, 735, 1.0, 'dead'), 40],
      [new TreeProp(1415, 1015, 0.95, 'dead'), 40],
      [new TreeProp(960, 1020, 0.95, 'oak'), 40],
      [new RockProp(1365, 770, 25, 'boulder'), 35],
      [new RockProp(1015, 750, 24, 'cluster'), 35],
      [new RockProp(1390, 915, 25, 'boulder'), 35],
      [new RockProp(895, 865, 24, 'cluster'), 35],
      [new BushProp(980, 815, 16, 'berry'), 26],
      [new BushProp(1360, 835, 16, 'bramble'), 26],
      [new FiberPatchProp(935, 955), 22],
      [new FiberPatchProp(1370, 875), 22],
    ];
    for (const [ent, pad] of starterProps) {
      addEntity(ent, pad);
    }

    // Limited desert timber snags across the dunes
    let attempts = 0;
    let treeCount = 0;
    while (treeCount < 24 && attempts < 360) {
      attempts += 1;
      const x = 110 + rng() * (this.width - 220);
      const y = 110 + rng() * (this.height - 220);
      if (!this._isClearLocation(x, y, 48, placed)) continue;
      addEntity(new TreeProp(x, y, 0.85 + rng() * 0.25, rng() < 0.78 ? 'dead' : 'oak'), 44);
      treeCount += 1;
    }

    // Abundant sandstone & canyon boulders
    attempts = 0;
    let rockCount = 0;
    while (rockCount < 40 && attempts < 360) {
      attempts += 1;
      const x = 110 + rng() * (this.width - 220);
      const y = 110 + rng() * (this.height - 220);
      if (!this._isClearLocation(x, y, 36, placed)) continue;
      const variant = rng() < 0.6 ? 'boulder' : 'cluster';
      addEntity(new RockProp(x, y, 22 + rng() * 12, variant), 35);
      rockCount += 1;
    }

    // Sparse desert scrub bushes & wild fibers
    attempts = 0;
    let bushCount = 0;
    while (bushCount < 18 && attempts < 220) {
      attempts += 1;
      const x = 160 + rng() * (this.width - 320);
      const y = 160 + rng() * (this.height - 320);
      if (!this._isClearLocation(x, y, 28, placed)) continue;
      addEntity(new BushProp(x, y, 15 + rng() * 4, rng() < 0.5 ? 'berry' : 'bramble'), 26);
      bushCount += 1;
    }

    attempts = 0;
    let fiberCount = 0;
    while (fiberCount < 18 && attempts < 220) {
      attempts += 1;
      const x = 180 + rng() * (this.width - 360);
      const y = 180 + rng() * (this.height - 360);
      if (!this._isClearLocation(x, y, 24, placed)) continue;
      addEntity(new FiberPatchProp(x, y), 22);
      fiberCount += 1;
    }
  }
}
