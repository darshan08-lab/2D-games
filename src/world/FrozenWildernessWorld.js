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
import { CampfireStructure } from '../entities/CraftedStructure.js';

function createRng(seed = 220707) {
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
 * Generates Level 7 ("The Frozen Wilderness") — a remote snowy wilderness
 * featuring 2 icy lakes, snow-covered forests, 3 searchable abandoned cabins,
 * a stokeable base campfire, limited firewood/stone reserves, and a build clearing.
 */
export class FrozenWildernessWorld {
  /**
   * @param {{ width: number, height: number }} [worldBounds]
   * @param {number} [seed=220707]
   */
  constructor(worldBounds = { width: 2600, height: 1800 }, seed = 220707) {
    this.width = worldBounds.width;
    this.height = worldBounds.height;
    this.seed = seed;

    this.shelterBounds = null;
    this.campsiteCenter = { x: 1288, y: 785 };
    this.buildSiteBounds = { x: 1120, y: 800, width: 336, height: 224 };

    this.northCabinBounds = { x: 580, y: 880, width: 280, height: 220 };
    this.eastCabinBounds = { x: 1860, y: 560, width: 280, height: 220 };
    this.southCabinBounds = { x: 1160, y: 1380, width: 280, height: 220 };

    // 2 icy lakes with frozen edges & shoreline water access
    this.ponds = [
      { x: 680, y: 420, rx: 175, ry: 105, name: 'North Mirror Ice Lake' },
      { x: 1920, y: 1340, rx: 185, ry: 110, name: 'South Glacial Lake' },
    ];

    this.mudZones = [
      { x: 680, y: 420, rx: 245, ry: 155 },
      { x: 1920, y: 1340, rx: 255, ry: 160 },
      { x: 1288, y: 760, rx: 150, ry: 95 },
    ];

    this.trails = [
      [
        [1288, 785],
        [980, 920],
        [860, 990],
      ],
      [
        [1288, 785],
        [1620, 720],
        [1860, 670],
      ],
      [
        [1288, 860],
        [1295, 1140],
        [1300, 1380],
      ],
    ];

    this.zones = [
      { name: 'Insulated Shelter Clearing', ...this.buildSiteBounds },
      { name: 'North Pine Cabin', ...this.northCabinBounds },
      { name: 'East Trapper Cabin', ...this.eastCabinBounds },
      { name: 'South Outpost Cabin', ...this.southCabinBounds },
      { name: 'North Mirror Ice Lake', x: 420, y: 240, width: 520, height: 360 },
      { name: 'South Glacial Lake', x: 1640, y: 1160, width: 560, height: 360 },
    ];

    this.terrainCanvas = null;
  }

  populate(entityManager) {
    const colliders = [];
    const resourceNodes = [];
    const supplyCaches = [];
    const rng = createRng(this.seed);

    const hearth = new CampfireStructure(1288, 735, true);
    hearth.label = 'Base Hearth';
    hearth.stokeTimer = 18;
    entityManager.add(hearth);
    if (hearth.collider) colliders.push(hearth.collider);

    this._buildCabins(entityManager, colliders);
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
    return 'Snow-Covered Forest';
  }

  renderGround(ctx, camera) {
    if (!this.terrainCanvas) {
      ctx.fillStyle = '#9bb2c9';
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

    const rng = createRng(this.seed + 13);

    // Remote snow-covered wilderness base
    ctx.fillStyle = '#8fa6bd';
    ctx.fillRect(0, 0, this.width, this.height);

    // Frozen drifts and frosted clearings
    for (let i = 0; i < 66; i += 1) {
      const gx = rng() * this.width;
      const gy = rng() * this.height;
      const gr = 95 + rng() * 195;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(220, 236, 250, 0.38)' : 'rgba(110, 134, 158, 0.34)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, gr, gr * (0.6 + rng() * 0.35), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Frozen ice-rimmed aprons around the 2 icy lakes
    for (const lake of this.ponds) {
      const iceGrad = ctx.createRadialGradient(lake.x, lake.y, lake.rx * 0.7, lake.x, lake.y, lake.rx + 78);
      iceGrad.addColorStop(0, 'rgba(160, 212, 245, 0.68)');
      iceGrad.addColorStop(0.65, 'rgba(182, 224, 248, 0.42)');
      iceGrad.addColorStop(1, 'rgba(182, 224, 248, 0)');
      ctx.fillStyle = iceGrad;
      ctx.beginPath();
      ctx.ellipse(lake.x, lake.y, lake.rx + 78, lake.ry + 62, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Trampled winter forest trails
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of this.trails) {
      ctx.strokeStyle = 'rgba(72, 82, 92, 0.74)';
      ctx.lineWidth = 48;
      ctx.beginPath();
      path.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Weathered plank floors inside the 3 abandoned cabins
    for (const c of [this.northCabinBounds, this.eastCabinBounds, this.southCabinBounds]) {
      ctx.fillStyle = '#3b3025';
      ctx.fillRect(c.x, c.y, c.width, c.height);
      ctx.strokeStyle = 'rgba(186, 152, 114, 0.35)';
      ctx.lineWidth = 2;
      ctx.strokeRect(c.x + 6, c.y + 6, c.width - 12, c.height - 12);
    }

    // Shelter anchor clearing
    const bs = this.buildSiteBounds;
    ctx.fillStyle = 'rgba(60, 72, 86, 0.68)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.56)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.fillRect(bs.x, bs.y, bs.width, bs.height);
    ctx.strokeRect(bs.x, bs.y, bs.width, bs.height);
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(234, 242, 251, 0.62)';
    ctx.font = '600 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('INSULATED FROZEN SHELTER PAD [B]', bs.x + bs.width / 2, bs.y + bs.height / 2 + 4);
    ctx.textAlign = 'left';

    this.terrainCanvas = canvas;
    return canvas;
  }

  _buildCabins(entityManager, colliders) {
    const addLogWall = (x, y, w, h, label = '') => {
      const blk = new BuildingBlock({
        x,
        y,
        width: w,
        height: h,
        fill: '#473626',
        stroke: '#785d42',
        label,
      });
      entityManager.add(blk);
      colliders.push(blk.collider);
    };

    const buildCabin = (b, label) => {
      const t = 18;
      addLogWall(b.x, b.y, b.width, t);
      addLogWall(b.x, b.y, t, b.height);
      addLogWall(b.x + b.width - t, b.y, t, b.height);
      const gapW = 76;
      const sideW = (b.width - gapW) / 2;
      addLogWall(b.x, b.y + b.height - t, sideW, t);
      addLogWall(b.x + sideW + gapW, b.y + b.height - t, sideW, t, label);
    };

    buildCabin(this.northCabinBounds, 'PINE CABIN');
    buildCabin(this.eastCabinBounds, 'TRAPPER CABIN');
    buildCabin(this.southCabinBounds, 'OUTPOST CABIN');

    const props = [
      new AbandonedProp(1195, 745, 'crate', 0.1),
      new AbandonedProp(1375, 740, 'barrel', 0),
    ];
    for (const p of props) {
      entityManager.add(p);
      if (p.collider) colliders.push(p.collider);
    }
  }

  _buildSupplyCaches(entityManager, colliders, supplyCaches) {
    const specs = [
      {
        id: 'frozen_north_cabin',
        x: 720,
        y: 985,
        label: 'Pine Cabin Chest',
        variant: 'chest',
        warmGear: 1,
        warmGearLabel: 'Fur Coat',
        rewards: { wood: 4, wooden_planks: 3, berries: 2 },
      },
      {
        id: 'frozen_east_cabin',
        x: 2000,
        y: 665,
        label: 'Trapper Supply Pack',
        variant: 'pack',
        warmGear: 1,
        warmGearLabel: 'Thermal Lining',
        rewards: { stone: 4, rope: 2, fiber: 3, wooden_planks: 2 },
      },
      {
        id: 'frozen_south_cabin',
        x: 1300,
        y: 1485,
        label: 'Outpost Survival Crate',
        variant: 'crate',
        warmGear: 1,
        warmGearLabel: 'Wool Blanket',
        rewards: { wood: 3, water: 2, berries: 2, wooden_planks: 2 },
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
    if (Math.hypot(x - 1288, y - 765) < 125) return false;

    for (const r of [
      this.buildSiteBounds,
      this.northCabinBounds,
      this.eastCabinBounds,
      this.southCabinBounds,
    ]) {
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
      { x: 1288, y: 735, pad: 44 },
      { x: 720, y: 985, pad: 44 },
      { x: 2000, y: 665, pad: 44 },
      { x: 1300, y: 1485, pad: 44 },
    ];

    const addEntity = (entity, pad) => {
      entityManager.add(entity);
      if (entity.collider) colliders.push(entity.collider);
      if (entity.isResourceNode) resourceNodes.push(entity);
      placed.push({ x: entity.x, y: entity.y, pad });
    };

    // Starter snow-laden pines, deadwood firewood, rocks & winter berry bushes
    const starterProps = [
      [new TreeProp(1020, 710, 1.0, 'pine'), 42],
      [new TreeProp(1530, 725, 1.0, 'dead'), 42],
      [new TreeProp(1520, 1050, 1.0, 'pine'), 42],
      [new TreeProp(1030, 1055, 0.95, 'dead'), 42],
      [new RockProp(1475, 785, 25, 'boulder'), 35],
      [new RockProp(1090, 745, 24, 'cluster'), 35],
      [new RockProp(1485, 960, 25, 'boulder'), 35],
      [new RockProp(960, 880, 24, 'mossy'), 35],
      [new BushProp(1055, 815, 16, 'berry'), 26],
      [new BushProp(1475, 855, 16, 'fern'), 26],
      [new FiberPatchProp(1010, 965), 22],
      [new FiberPatchProp(1480, 905), 22],
    ];
    for (const [ent, pad] of starterProps) {
      addEntity(ent, pad);
    }

    // Sparse snow-covered forest (limited firewood requires cabin scavenging)
    let treeCount = 0;
    let attempts = 0;
    while (treeCount < 38 && attempts < 420) {
      attempts += 1;
      const x = 90 + rng() * (this.width - 180);
      const y = 90 + rng() * (this.height - 180);
      if (!this._isClearLocation(x, y, 52, placed)) continue;
      const variant = rng() < 0.62 ? 'pine' : 'dead';
      addEntity(new TreeProp(x, y, 0.9 + rng() * 0.25, variant), 46);
      treeCount += 1;
    }

    let rockCount = 0;
    attempts = 0;
    while (rockCount < 32 && attempts < 340) {
      attempts += 1;
      const x = 110 + rng() * (this.width - 220);
      const y = 110 + rng() * (this.height - 220);
      if (!this._isClearLocation(x, y, 36, placed)) continue;
      const variant = rng() < 0.5 ? 'boulder' : rng() < 0.8 ? 'cluster' : 'mossy';
      addEntity(new RockProp(x, y, 22 + rng() * 11, variant), 35);
      rockCount += 1;
    }

    let bushCount = 0;
    attempts = 0;
    while (bushCount < 18 && attempts < 240) {
      attempts += 1;
      const x = 140 + rng() * (this.width - 280);
      const y = 140 + rng() * (this.height - 280);
      if (!this._isClearLocation(x, y, 28, placed)) continue;
      addEntity(new BushProp(x, y, 16 + rng() * 4, rng() < 0.45 ? 'berry' : 'bramble'), 26);
      bushCount += 1;
    }

    let fiberCount = 0;
    attempts = 0;
    while (fiberCount < 14 && attempts < 200) {
      attempts += 1;
      const x = 180 + rng() * (this.width - 360);
      const y = 180 + rng() * (this.height - 360);
      if (!this._isClearLocation(x, y, 24, placed)) continue;
      addEntity(new FiberPatchProp(x, y), 22);
      fiberCount += 1;
    }
  }
}
