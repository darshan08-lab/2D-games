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

function createRng(seed = 200505) {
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
 * Generates Level 5 ("The Coastal Hurricane") — a coastal village with 4 damaged
 * beach/village houses, swaying palm trees, an eastern ocean shoreline with rising
 * storm-surge zones, inland rain pond, and a hurricane-braced shelter build site.
 */
export class CoastalWorld {
  /**
   * @param {{ width: number, height: number }} [worldBounds]
   * @param {number} [seed=200505]
   */
  constructor(worldBounds = { width: 2400, height: 1700 }, seed = 200505) {
    this.width = worldBounds.width;
    this.height = worldBounds.height;
    this.seed = seed;

    this.shelterBounds = null;
    this.campsiteCenter = { x: 1000, y: 745 };
    this.buildSiteBounds = { x: 860, y: 760, width: 280, height: 196 };

    // Eastern ocean shoreline & storm surge hazard boundary
    this.oceanStartX = 1880;
    this.dangerCoastX = 1660;

    this.boathouseBounds = { x: 1420, y: 380, width: 260, height: 210 };
    this.cottageBounds = { x: 760, y: 340, width: 260, height: 210 };
    this.storeBounds = { x: 1420, y: 1120, width: 280, height: 220 };
    this.lighthouseBounds = { x: 600, y: 1080, width: 250, height: 210 };

    this.ponds = [{ x: 420, y: 720, rx: 105, ry: 68, name: 'Inland Rain Pond' }];

    // Coastal surge flood basins along the eastern seawall & beach
    this.mudZones = [
      { x: 1760, y: 460, rx: 220, ry: 210 },
      { x: 1770, y: 900, rx: 230, ry: 230 },
      { x: 1750, y: 1320, rx: 220, ry: 210 },
      { x: 420, y: 720, rx: 150, ry: 105 },
    ];

    this.trails = [
      [
        [1000, 745],
        [920, 560],
        [890, 480],
      ],
      [
        [1000, 745],
        [1260, 610],
        [1540, 490],
      ],
      [
        [1000, 820],
        [1260, 1020],
        [1550, 1210],
      ],
      [
        [1000, 820],
        [820, 1000],
        [725, 1170],
      ],
    ];

    this.zones = [
      { name: 'Reinforced Village Pad', ...this.buildSiteBounds },
      { name: 'Pier-Side Boathouse', ...this.boathouseBounds },
      { name: 'Fisherman Cottage', ...this.cottageBounds },
      { name: 'Harbor Store Ruins', ...this.storeBounds },
      { name: 'Lighthouse Shack', ...this.lighthouseBounds },
      { name: 'Storm Surge Coastline', x: 1640, y: 0, width: 760, height: 1700 },
      { name: 'Inland Rain Pond', x: 240, y: 580, width: 360, height: 300 },
    ];

    this.terrainCanvas = null;
  }

  populate(entityManager) {
    const colliders = [];
    const resourceNodes = [];
    const supplyCaches = [];
    const rng = createRng(this.seed);

    this._buildOceanBarrier(colliders);
    this._buildDamagedHouses(entityManager, colliders);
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
      dangerCoastX: this.dangerCoastX,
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
    return 'Coastal Village';
  }

  renderGround(ctx, camera) {
    if (!this.terrainCanvas) {
      ctx.fillStyle = '#193228';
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

    const rng = createRng(this.seed + 42);

    // Coastal turf & village soil base
    ctx.fillStyle = '#162c22';
    ctx.fillRect(0, 0, this.oceanStartX - 180, this.height);

    // Sandy beach & seawall belt
    const beachGrad = ctx.createLinearGradient(this.dangerCoastX - 40, 0, this.oceanStartX, 0);
    beachGrad.addColorStop(0, '#4d4635');
    beachGrad.addColorStop(0.45, '#8c764e');
    beachGrad.addColorStop(1, '#a58a5b');
    ctx.fillStyle = beachGrad;
    ctx.fillRect(this.dangerCoastX - 40, 0, this.oceanStartX - (this.dangerCoastX - 40), this.height);

    // Churning Ocean Water East edge
    const seaGrad = ctx.createLinearGradient(this.oceanStartX, 0, this.width, 0);
    seaGrad.addColorStop(0, '#184b68');
    seaGrad.addColorStop(0.35, '#0f344c');
    seaGrad.addColorStop(1, '#081d2c');
    ctx.fillStyle = seaGrad;
    ctx.fillRect(this.oceanStartX, 0, this.width - this.oceanStartX, this.height);

    // Surf foam lines
    ctx.strokeStyle = 'rgba(210, 238, 255, 0.42)';
    ctx.lineWidth = 4;
    for (let y = 30; y < this.height; y += 72) {
      ctx.beginPath();
      ctx.moveTo(this.oceanStartX - 6, y);
      ctx.quadraticCurveTo(this.oceanStartX + 18, y + 24, this.oceanStartX + 4, y + 48);
      ctx.stroke();
    }

    // Surge warning stripe along coastal seawall edge
    ctx.strokeStyle = 'rgba(229, 107, 111, 0.42)';
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(this.dangerCoastX, 20);
    ctx.lineTo(this.dangerCoastX, this.height - 20);
    ctx.stroke();
    ctx.setLineDash([]);

    // Coastal village gravel roads
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of this.trails) {
      ctx.strokeStyle = 'rgba(62, 58, 50, 0.8)';
      ctx.lineWidth = 52;
      ctx.beginPath();
      path.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Damaged house wooden/stone floors
    for (const b of [
      this.boathouseBounds,
      this.cottageBounds,
      this.storeBounds,
      this.lighthouseBounds,
    ]) {
      ctx.fillStyle = '#38322c';
      ctx.fillRect(b.x, b.y, b.width, b.height);
      ctx.strokeStyle = 'rgba(170, 152, 124, 0.28)';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x + 6, b.y + 6, b.width - 12, b.height - 12);
    }

    // Inland reinforced village shelter pad
    const bs = this.buildSiteBounds;
    ctx.fillStyle = 'rgba(46, 58, 48, 0.65)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.52)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.fillRect(bs.x, bs.y, bs.width, bs.height);
    ctx.strokeRect(bs.x, bs.y, bs.width, bs.height);
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(234, 242, 251, 0.56)';
    ctx.font = '600 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('REINFORCED SHELTER PAD [B]', bs.x + bs.width / 2, bs.y + bs.height / 2 + 4);
    ctx.textAlign = 'left';

    // Scattered coastal grass & seashells
    for (let i = 0; i < 420; i += 1) {
      const gx = rng() * (this.oceanStartX - 30);
      const gy = rng() * this.height;
      ctx.fillStyle = gx > this.dangerCoastX ? 'rgba(215, 200, 165, 0.25)' : 'rgba(62, 114, 78, 0.25)';
      ctx.fillRect(gx, gy, 3, 3);
    }

    this.terrainCanvas = canvas;
    return canvas;
  }

  _buildOceanBarrier(colliders) {
    colliders.push({
      type: 'rect',
      x: this.oceanStartX + 12,
      y: 0,
      width: this.width - this.oceanStartX,
      height: this.height,
      kind: 'ocean',
    });
  }

  _buildDamagedHouses(entityManager, colliders) {
    const addWall = (x, y, w, h, label = '') => {
      const blk = new BuildingBlock({
        x,
        y,
        width: w,
        height: h,
        fill: '#2b3847',
        stroke: '#58718d',
        label,
      });
      entityManager.add(blk);
      colliders.push(blk.collider);
    };

    const buildDamagedHouse = (b, label) => {
      const t = 18;
      // North wall (with hurricane breach gap on right)
      addWall(b.x, b.y, b.width * 0.56, t);
      addWall(b.x + b.width * 0.72, b.y, b.width * 0.28, t);
      addWall(b.x, b.y, t, b.height);
      addWall(b.x + b.width - t, b.y, t, b.height);
      // South doorway opening
      const gapW = 76;
      const sideW = (b.width - gapW) / 2;
      addWall(b.x, b.y + b.height - t, sideW, t);
      addWall(b.x + sideW + gapW, b.y + b.height - t, sideW, t, label);
    };

    buildDamagedHouse(this.boathouseBounds, 'BOATHOUSE');
    buildDamagedHouse(this.cottageBounds, 'COTTAGE');
    buildDamagedHouse(this.storeBounds, 'STORE');
    buildDamagedHouse(this.lighthouseBounds, 'SHACK');

    const props = [
      new AbandonedProp(1190, 725, 'car_wreck', 0.12),
      new AbandonedProp(1685, 680, 'barrel', 0),
      new AbandonedProp(1710, 1020, 'crate', -0.2),
      new AbandonedProp(910, 680, 'crate', 0.1),
    ];
    for (const p of props) {
      entityManager.add(p);
      if (p.collider) colliders.push(p.collider);
    }
  }

  _buildSupplyCaches(entityManager, colliders, supplyCaches) {
    const specs = [
      {
        id: 'coast_boathouse_salvage',
        x: 1550,
        y: 485,
        label: 'Boathouse Timber & Rope',
        variant: 'crate',
        rewards: { wood: 4, wooden_planks: 3, rope: 2 },
      },
      {
        id: 'coast_cottage_salvage',
        x: 890,
        y: 445,
        label: 'Cottage Supply Chest',
        variant: 'chest',
        rewards: { wooden_planks: 3, berries: 2, water: 2 },
      },
      {
        id: 'coast_store_salvage',
        x: 1560,
        y: 1230,
        label: 'Harbor Hardware Crate',
        variant: 'crate',
        rewards: { stone: 4, rope: 2, wooden_planks: 2 },
      },
      {
        id: 'coast_lighthouse_pack',
        x: 725,
        y: 1185,
        label: 'Keeper Emergency Pack',
        variant: 'pack',
        rewards: { wood: 3, stone: 3, water: 2, berries: 2 },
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
    if (x < 68 || y < 68 || x > this.oceanStartX - 48 || y > this.height - 68) return false;
    if (Math.hypot(x - 1000, y - 745) < 120) return false;

    for (const r of [
      this.buildSiteBounds,
      this.boathouseBounds,
      this.cottageBounds,
      this.storeBounds,
      this.lighthouseBounds,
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
      { x: 1550, y: 485, pad: 44 },
      { x: 890, y: 445, pad: 44 },
      { x: 1560, y: 1230, pad: 44 },
      { x: 725, y: 1185, pad: 44 },
      { x: 1190, y: 725, pad: 68 },
    ];

    const addEntity = (entity, pad) => {
      entityManager.add(entity);
      if (entity.collider) colliders.push(entity.collider);
      if (entity.isResourceNode) resourceNodes.push(entity);
      placed.push({ x: entity.x, y: entity.y, pad });
    };

    // Village palm trees, coastal rocks, and shrubs near build clearing
    const starterProps = [
      [new TreeProp(740, 680, 1.0, 'palm'), 40],
      [new TreeProp(1240, 640, 1.05, 'palm'), 40],
      [new TreeProp(1210, 990, 1.0, 'palm'), 40],
      [new TreeProp(760, 960, 1.0, 'oak'), 40],
      [new RockProp(1185, 860, 25, 'boulder'), 35],
      [new RockProp(810, 740, 24, 'mossy'), 35],
      [new RockProp(1165, 920, 24, 'cluster'), 35],
      [new RockProp(680, 825, 24, 'boulder'), 35],
      [new BushProp(790, 800, 17, 'berry'), 26],
      [new BushProp(1170, 790, 17, 'fern'), 26],
      [new FiberPatchProp(755, 900), 22],
      [new FiberPatchProp(1160, 830), 22],
    ];
    for (const [ent, pad] of starterProps) {
      addEntity(ent, pad);
    }

    // Coastal palm trees along beach + inland village trees
    let attempts = 0;
    let treeCount = 0;
    while (treeCount < 48 && attempts < 420) {
      attempts += 1;
      const x = 90 + rng() * (this.oceanStartX - 150);
      const y = 90 + rng() * (this.height - 180);
      if (!this._isClearLocation(x, y, 42, placed)) continue;
      const variant = x >= 1220 || rng() < 0.55 ? 'palm' : rng() < 0.85 ? 'oak' : 'pine';
      addEntity(new TreeProp(x, y, 0.9 + rng() * 0.25, variant), 40);
      treeCount += 1;
    }

    let rockCount = 0;
    attempts = 0;
    while (rockCount < 28 && attempts < 300) {
      attempts += 1;
      const x = 110 + rng() * (this.oceanStartX - 180);
      const y = 110 + rng() * (this.height - 220);
      if (!this._isClearLocation(x, y, 36, placed)) continue;
      const variant = rng() < 0.5 ? 'boulder' : rng() < 0.8 ? 'mossy' : 'cluster';
      addEntity(new RockProp(x, y, 22 + rng() * 10, variant), 35);
      rockCount += 1;
    }

    let bushCount = 0;
    attempts = 0;
    while (bushCount < 24 && attempts < 260) {
      attempts += 1;
      const x = 140 + rng() * (this.oceanStartX - 240);
      const y = 140 + rng() * (this.height - 280);
      if (!this._isClearLocation(x, y, 28, placed)) continue;
      addEntity(new BushProp(x, y, 16 + rng() * 4, rng() < 0.45 ? 'berry' : 'bramble'), 26);
      bushCount += 1;
    }

    let fiberCount = 0;
    attempts = 0;
    while (fiberCount < 18 && attempts < 220) {
      attempts += 1;
      const x = 160 + rng() * (this.oceanStartX - 280);
      const y = 160 + rng() * (this.height - 320);
      if (!this._isClearLocation(x, y, 24, placed)) continue;
      addEntity(new FiberPatchProp(x, y), 22);
      fiberCount += 1;
    }
  }
}
