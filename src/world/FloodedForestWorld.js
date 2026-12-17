import {
  TreeProp,
  BushProp,
  RockProp,
  FiberPatchProp,
  PondEntity,
  FloatingWoodProp,
} from '../entities/WorldProp.js';

function createRng(seed = 170202) {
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
 * Generates Level 2 ("The Flooded Forest") — saturated marshland & forest ridges
 * with muddy trails, rising low-ground flood basins, drifting floating wood bundles,
 * creek ponds, and an elevated clearing for building a flood-proof shelter.
 */
export class FloodedForestWorld {
  /**
   * @param {{ width: number, height: number }} [worldBounds]
   * @param {number} [seed=170202]
   */
  constructor(worldBounds = { width: 2400, height: 1700 }, seed = 170202) {
    this.width = worldBounds.width;
    this.height = worldBounds.height;
    this.seed = seed;

    this.shelterBounds = null;
    this.campsiteCenter = { x: 1196, y: 785 };
    this.highGroundBounds = { x: 990, y: 710, width: 410, height: 300 };
    this.buildSiteBounds = { x: 1052, y: 800, width: 280, height: 196 };

    this.ponds = [
      { x: 660, y: 460, rx: 145, ry: 92, name: 'North Backwater' },
      { x: 1840, y: 920, rx: 155, ry: 96, name: 'East Flooded Channel' },
      { x: 880, y: 1320, rx: 165, ry: 98, name: 'South Marsh Basin' },
    ];

    // Saturated mud basins & low-lying channels that rise steadily as rainfall worsens
    this.mudZones = [
      { x: 660, y: 460, rx: 290, ry: 210 },
      { x: 1840, y: 920, rx: 320, ry: 225 },
      { x: 880, y: 1320, rx: 330, ry: 220 },
      { x: 1580, y: 440, rx: 260, ry: 180 },
      { x: 520, y: 960, rx: 250, ry: 185 },
      { x: 1520, y: 1300, rx: 280, ry: 190 },
    ];

    this.trails = [
      [
        [1196, 800],
        [960, 620],
        [780, 520],
      ],
      [
        [1196, 800],
        [1480, 860],
        [1690, 910],
      ],
      [
        [1196, 980],
        [1060, 1150],
        [960, 1240],
      ],
      [
        [1040, 840],
        [760, 920],
        [560, 960],
      ],
    ];

    this.zones = [
      { name: 'Elevated Clearing', ...this.buildSiteBounds },
      { name: 'High Timber Ridge', ...this.highGroundBounds },
      { name: 'North Backwater', x: 380, y: 240, width: 560, height: 420 },
      { name: 'East Flooded Channel', x: 1500, y: 680, width: 660, height: 480 },
      { name: 'South Marsh Basin', x: 560, y: 1100, width: 680, height: 440 },
      { name: 'West Mud Flats', x: 240, y: 740, width: 540, height: 420 },
    ];

    this.terrainCanvas = null;
  }

  /**
   * Populates trees, rocks, berry/leaf bushes, reeds, creek ponds,
   * and storm-drifted floating wood bundles.
   * @param {import('../systems/EntityManager.js').EntityManager} entityManager
   */
  populate(entityManager) {
    const colliders = [];
    const resourceNodes = [];
    const floatingWoodNodes = [];
    const rng = createRng(this.seed);

    this._buildPonds(entityManager, colliders, resourceNodes);
    this._buildFloatingWood(entityManager, resourceNodes, floatingWoodNodes);
    this._buildFoliageAndRocks(entityManager, colliders, resourceNodes, rng);
    this.buildTerrainCanvas();

    return {
      colliders,
      resourceNodes,
      supplyCaches: [],
      floatingWoodNodes,
      shelterBounds: null,
      buildSiteBounds: this.buildSiteBounds,
      highGroundBounds: this.highGroundBounds,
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
    return 'Flooded Forest';
  }

  renderGround(ctx, camera) {
    if (!this.terrainCanvas) {
      ctx.fillStyle = '#0c1b18';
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

    const rng = createRng(this.seed + 31);

    ctx.fillStyle = '#0b1a16';
    ctx.fillRect(0, 0, this.width, this.height);

    // Saturated moss & wetland grass variation
    for (let i = 0; i < 56; i += 1) {
      const gx = rng() * this.width;
      const gy = rng() * this.height;
      const gr = 80 + rng() * 160;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(20, 48, 38, 0.38)' : 'rgba(10, 26, 28, 0.45)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, gr, gr * (0.65 + rng() * 0.4), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Deep muddy flood basins
    for (const mud of this.mudZones) {
      const grad = ctx.createRadialGradient(mud.x, mud.y, 18, mud.x, mud.y, mud.rx);
      grad.addColorStop(0, 'rgba(38, 32, 22, 0.94)');
      grad.addColorStop(0.6, 'rgba(42, 34, 24, 0.72)');
      grad.addColorStop(1, 'rgba(36, 29, 20, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(mud.x, mud.y, mud.rx, mud.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Standing surface puddles
      for (let p = 0; p < 5; p += 1) {
        const px = mud.x + (rng() - 0.5) * mud.rx * 1.1;
        const py = mud.y + (rng() - 0.5) * mud.ry * 1.1;
        ctx.fillStyle = 'rgba(22, 54, 76, 0.54)';
        ctx.beginPath();
        ctx.ellipse(px, py, 20 + rng() * 24, 11 + rng() * 14, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Muddy trails radiating from High Timber Ridge
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of this.trails) {
      ctx.strokeStyle = 'rgba(54, 42, 30, 0.8)';
      ctx.lineWidth = 52;
      ctx.beginPath();
      path.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Elevated earthen ridge contour around build clearing
    const hg = this.highGroundBounds;
    ctx.fillStyle = 'rgba(50, 62, 46, 0.72)';
    ctx.strokeStyle = 'rgba(132, 160, 120, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(hg.x, hg.y, hg.width, hg.height, 26);
    ctx.fill();
    ctx.stroke();

    // Elevated shelter foundation zone marker
    const bs = this.buildSiteBounds;
    ctx.fillStyle = 'rgba(38, 48, 40, 0.58)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.42)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.fillRect(bs.x, bs.y, bs.width, bs.height);
    ctx.strokeRect(bs.x, bs.y, bs.width, bs.height);
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(229, 237, 247, 0.48)';
    ctx.font = '600 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ELEVATED SHELTER ZONE [B]', bs.x + bs.width / 2, bs.y + bs.height / 2 + 4);
    ctx.textAlign = 'left';

    this.terrainCanvas = canvas;
    return canvas;
  }

  _buildPonds(entityManager, colliders, resourceNodes) {
    for (const p of this.ponds) {
      const pond = new PondEntity(p.x, p.y, p.rx, p.ry);
      entityManager.add(pond);
      colliders.push(...pond.colliders);
      resourceNodes.push(...pond.waterNodes);
    }
  }

  _buildFloatingWood(entityManager, resourceNodes, floatingWoodNodes) {
    const spots = [
      [815, 540, 'Floating Driftwood'],
      [535, 580, 'Waterlogged Planks'],
      [1540, 780, 'Drifted Timber'],
      [1655, 960, 'Floating Driftwood'],
      [1510, 520, 'Storm Driftwood'],
      [965, 1185, 'Floating Driftwood'],
      [1120, 1275, 'Salvaged Planks'],
      [660, 995, 'Drifted Timber'],
      [560, 880, 'Floating Driftwood'],
      [1460, 1210, 'Waterlogged Planks'],
    ];

    for (const [fx, fy, label] of spots) {
      const node = new FloatingWoodProp(fx, fy, {
        label,
        yields: label.includes('Planks')
          ? { wood: 2, wooden_planks: 2 }
          : { wood: 3, wooden_planks: 1 },
      });
      entityManager.add(node);
      resourceNodes.push(node);
      floatingWoodNodes.push(node);
    }
  }

  _isClearLocation(x, y, pad = 42, placed = []) {
    if (x < 68 || y < 68 || x > this.width - 68 || y > this.height - 68) return false;

    const bs = this.buildSiteBounds;
    if (
      x >= bs.x - pad &&
      x <= bs.x + bs.width + pad &&
      y >= bs.y - pad &&
      y <= bs.y + bs.height + pad
    ) {
      return false;
    }
    if (Math.hypot(x - this.campsiteCenter.x, y - this.campsiteCenter.y) < 110) return false;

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
    const placed = [];

    const addEntity = (entity, pad) => {
      entityManager.add(entity);
      if (entity.collider) colliders.push(entity.collider);
      if (entity.isResourceNode) resourceNodes.push(entity);
      placed.push({ x: entity.x, y: entity.y, pad });
    };

    // High-ridge & trailside guaranteed trees, stones, bushes, and reeds
    const starterProps = [
      [new TreeProp(920, 680, 1.0, 'oak'), 40],
      [new TreeProp(1440, 720, 1.05, 'pine'), 40],
      [new TreeProp(1410, 1020, 1.0, 'oak'), 40],
      [new TreeProp(940, 1050, 0.95, 'dead'), 40],
      [new RockProp(1355, 745, 24, 'mossy'), 34],
      [new RockProp(1015, 740, 23, 'cluster'), 34],
      [new RockProp(1390, 940, 26, 'boulder'), 34],
      [new RockProp(870, 880, 24, 'mossy'), 34],
      [new BushProp(960, 760, 18, 'berry'), 26],
      [new BushProp(1375, 815, 18, 'fern'), 26],
      [new BushProp(1025, 1015, 18, 'bramble'), 26],
      [new BushProp(1300, 1025, 18, 'berry'), 26],
      [new FiberPatchProp(935, 930), 22],
      [new FiberPatchProp(1360, 875), 22],
    ];
    for (const [ent, pad] of starterProps) {
      addEntity(ent, pad);
    }

    let attempts = 0;
    let treeCount = 0;
    while (treeCount < 64 && attempts < 480) {
      attempts += 1;
      const x = 90 + rng() * (this.width - 180);
      const y = 90 + rng() * (this.height - 180);
      if (!this._isClearLocation(x, y, 42, placed)) continue;
      const variant = rng() < 0.52 ? 'pine' : rng() < 0.85 ? 'oak' : 'dead';
      addEntity(new TreeProp(x, y, 0.88 + rng() * 0.28, variant), 40);
      treeCount += 1;
    }

    attempts = 0;
    let rockCount = 0;
    while (rockCount < 24 && attempts < 300) {
      attempts += 1;
      const x = 120 + rng() * (this.width - 240);
      const y = 120 + rng() * (this.height - 240);
      if (!this._isClearLocation(x, y, 36, placed)) continue;
      const variant = rng() < 0.38 ? 'boulder' : rng() < 0.72 ? 'mossy' : 'cluster';
      addEntity(new RockProp(x, y, 22 + rng() * 9, variant), 35);
      rockCount += 1;
    }

    attempts = 0;
    let bushCount = 0;
    while (bushCount < 30 && attempts < 300) {
      attempts += 1;
      const x = 140 + rng() * (this.width - 280);
      const y = 140 + rng() * (this.height - 280);
      if (!this._isClearLocation(x, y, 28, placed)) continue;
      const variant = rng() < 0.44 ? 'berry' : rng() < 0.76 ? 'fern' : 'bramble';
      addEntity(new BushProp(x, y, 16 + rng() * 5, variant), 26);
      bushCount += 1;
    }

    attempts = 0;
    let fiberCount = 0;
    while (fiberCount < 20 && attempts < 240) {
      attempts += 1;
      const x = 180 + rng() * (this.width - 360);
      const y = 180 + rng() * (this.height - 360);
      if (!this._isClearLocation(x, y, 24, placed)) continue;
      addEntity(new FiberPatchProp(x, y), 22);
      fiberCount += 1;
    }
  }
}
