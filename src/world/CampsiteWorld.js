import {
  TreeProp,
  BushProp,
  RockProp,
  FiberPatchProp,
  PondEntity,
  AbandonedProp,
  AbandonedSupplyProp,
} from '../entities/WorldProp.js';

function createRng(seed = 160101) {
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
 * Generates Level 1 ("The Abandoned Campsite") — an abandoned woodland campsite
 * clearing surrounded by pine/oak forest, rock ridges, creek water, resource clusters,
 * an open shelter build clearing, and 4 searchable abandoned supply caches.
 */
export class CampsiteWorld {
  /**
   * @param {{ width: number, height: number }} [worldBounds]
   * @param {number} [seed=160101]
   */
  constructor(worldBounds = { width: 2200, height: 1600 }, seed = 160101) {
    this.width = worldBounds.width;
    this.height = worldBounds.height;
    this.seed = seed;

    // No pre-built storm roof in Level 1 — player builds a shelter at the clearing
    this.shelterBounds = null;
    this.campsiteCenter = { x: 1100, y: 780 };
    this.buildSiteBounds = { x: 960, y: 840, width: 280, height: 196 };

    this.tentPads = [
      { x: 900, y: 660, width: 96, height: 68, angle: -0.14, label: 'Torn Canvas Tent' },
      { x: 1275, y: 680, width: 92, height: 66, angle: 0.18, label: 'Collapsed Tent' },
    ];

    this.ponds = [{ x: 520, y: 1160, rx: 115, ry: 74, name: 'Campsite Creek' }];

    this.mudZones = [
      { x: 520, y: 1160, rx: 170, ry: 115 },
      { x: 1100, y: 780, rx: 145, ry: 95 },
      { x: 1660, y: 770, rx: 120, ry: 80 },
    ];

    this.trails = [
      [
        [1100, 780],
        [1100, 560],
        [1100, 340],
      ],
      [
        [1100, 780],
        [1400, 780],
        [1690, 770],
      ],
      [
        [1100, 780],
        [840, 760],
        [520, 750],
      ],
      [
        [1040, 840],
        [820, 990],
        [635, 1085],
      ],
    ];

    this.zones = [
      { name: 'Shelter Clearing', ...this.buildSiteBounds },
      { name: 'Abandoned Campsite', x: 820, y: 600, width: 560, height: 460 },
      { name: 'Campsite Creek', x: 320, y: 1000, width: 420, height: 320 },
      { name: 'North Pine Stand', x: 640, y: 120, width: 920, height: 420 },
      { name: 'East Boulder Ridge', x: 1500, y: 360, width: 560, height: 840 },
      { name: 'West Berry Thicket', x: 140, y: 340, width: 580, height: 600 },
    ];

    this.terrainCanvas = null;
  }

  /**
   * Populates trees, rocks, berry/leaf bushes, reeds, creek water, campsite props,
   * and 4 abandoned supply caches without blocking spawn or build clearing.
   * @param {import('../systems/EntityManager.js').EntityManager} entityManager
   */
  populate(entityManager) {
    const colliders = [];
    const resourceNodes = [];
    const supplyCaches = [];
    const rng = createRng(this.seed);

    this._buildCampsiteProps(entityManager, colliders);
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
    return 'Surrounding Woods';
  }

  renderGround(ctx, camera) {
    if (!this.terrainCanvas) {
      ctx.fillStyle = '#0e1d16';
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

    const rng = createRng(this.seed + 55);

    ctx.fillStyle = '#0f2018';
    ctx.fillRect(0, 0, this.width, this.height);

    // Organic woodland floor patches
    for (let i = 0; i < 48; i += 1) {
      const gx = rng() * this.width;
      const gy = rng() * this.height;
      const gr = 75 + rng() * 145;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(28, 56, 38, 0.34)' : 'rgba(11, 24, 19, 0.4)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, gr, gr * (0.65 + rng() * 0.4), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mud & campsite trampled dirt
    for (const mud of this.mudZones) {
      const grad = ctx.createRadialGradient(mud.x, mud.y, 12, mud.x, mud.y, mud.rx);
      grad.addColorStop(0, 'rgba(54, 42, 29, 0.88)');
      grad.addColorStop(0.7, 'rgba(40, 31, 22, 0.62)');
      grad.addColorStop(1, 'rgba(40, 31, 22, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(mud.x, mud.y, mud.rx, mud.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dirt trails
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of this.trails) {
      ctx.strokeStyle = 'rgba(56, 45, 34, 0.78)';
      ctx.lineWidth = 54;
      ctx.beginPath();
      path.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.strokeStyle = 'rgba(72, 58, 44, 0.4)';
      ctx.lineWidth = 28;
      ctx.stroke();
    }

    // Weathered canvas tent pads
    for (const pad of this.tentPads) {
      ctx.save();
      ctx.translate(pad.x, pad.y);
      ctx.rotate(pad.angle);
      ctx.fillStyle = 'rgba(42, 46, 38, 0.85)';
      ctx.strokeStyle = 'rgba(130, 122, 92, 0.55)';
      ctx.lineWidth = 2;
      ctx.fillRect(-pad.width / 2, -pad.height / 2, pad.width, pad.height);
      ctx.strokeRect(-pad.width / 2, -pad.height / 2, pad.width, pad.height);
      ctx.strokeStyle = 'rgba(166, 152, 114, 0.45)';
      ctx.beginPath();
      ctx.moveTo(-pad.width / 2, 0);
      ctx.lineTo(pad.width / 2, 0);
      ctx.stroke();
      ctx.restore();
    }

    // Cleared shelter construction zone markers
    const bs = this.buildSiteBounds;
    ctx.fillStyle = 'rgba(44, 52, 40, 0.56)';
    ctx.strokeStyle = 'rgba(110, 198, 255, 0.35)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.fillRect(bs.x, bs.y, bs.width, bs.height);
    ctx.strokeRect(bs.x, bs.y, bs.width, bs.height);
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(229, 237, 247, 0.45)';
    ctx.font = '600 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CLEARED BUILD SITE [B]', bs.x + bs.width / 2, bs.y + bs.height / 2 + 4);
    ctx.textAlign = 'left';

    // Grass tufts & twigs
    for (let i = 0; i < 620; i += 1) {
      const tx = rng() * this.width;
      const ty = rng() * this.height;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(90, 140, 96, 0.25)' : 'rgba(65, 108, 72, 0.25)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - 2, ty - 5);
      ctx.moveTo(tx + 2, ty);
      ctx.lineTo(tx + 4, ty - 4);
      ctx.stroke();
    }

    this.terrainCanvas = canvas;
    return canvas;
  }

  _buildCampsiteProps(entityManager, colliders) {
    const props = [
      new AbandonedProp(1100, 742, 'campfire'),
      new AbandonedProp(972, 704, 'crate', 0.2),
      new AbandonedProp(1002, 718, 'barrel', 0),
      new AbandonedProp(1214, 712, 'crate', -0.25),
      new AbandonedProp(1352, 650, 'barrel', 0),
    ];

    for (const p of props) {
      entityManager.add(p);
      if (p.collider) colliders.push(p.collider);
    }
  }

  _buildSupplyCaches(entityManager, colliders, supplyCaches) {
    const specs = [
      {
        id: 'camp_tent_stash',
        x: 845,
        y: 668,
        label: 'Tent Supply Pack',
        variant: 'pack',
        rewards: { wood: 4, wooden_planks: 2, berries: 2 },
      },
      {
        id: 'camp_tool_chest',
        x: 1095,
        y: 350,
        label: 'Old Ranger Chest',
        variant: 'chest',
        rewards: { wooden_planks: 3, leaves: 4, wood: 2 },
      },
      {
        id: 'camp_quarry_pack',
        x: 1680,
        y: 770,
        label: 'Quarry Hiker Pack',
        variant: 'pack',
        rewards: { stone: 4, rope: 1, fiber: 3 },
      },
      {
        id: 'camp_creek_crate',
        x: 640,
        y: 1075,
        label: 'Creek Supply Crate',
        variant: 'crate',
        rewards: { water: 2, berries: 2, leaves: 3 },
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
    if (x < 64 || y < 64 || x > this.width - 64 || y > this.height - 64) return false;

    // Keep central campfire, tent pads, player spawn, and shelter build pad clear
    if (Math.hypot(x - 1100, y - 780) < 155) return false;

    const bs = this.buildSiteBounds;
    if (
      x >= bs.x - pad &&
      x <= bs.x + bs.width + pad &&
      y >= bs.y - pad &&
      y <= bs.y + bs.height + pad
    ) {
      return false;
    }

    for (const padObj of this.tentPads) {
      if (Math.hypot(x - padObj.x, y - padObj.y) < 88) return false;
    }

    for (const p of this.ponds) {
      const nx = (x - p.x) / (p.rx + pad);
      const ny = (y - p.y) / (p.ry + pad);
      if (nx * nx + ny * ny <= 1) return false;
    }

    // Keep trails navigable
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
      { x: 845, y: 668, pad: 44 },
      { x: 1095, y: 350, pad: 44 },
      { x: 1680, y: 770, pad: 44 },
      { x: 640, y: 1075, pad: 44 },
    ];

    const addEntity = (entity, pad) => {
      entityManager.add(entity);
      if (entity.collider) colliders.push(entity.collider);
      if (entity.isResourceNode) resourceNodes.push(entity);
      placed.push({ x: entity.x, y: entity.y, pad });
    };

    // Guaranteed accessible ring of Wood, Stone, and Leaves close to campsite
    const guaranteedTrees = [
      [820, 520, 'pine'],
      [1340, 500, 'oak'],
      [760, 880, 'pine'],
      [1410, 920, 'oak'],
      [960, 440, 'dead'],
      [1260, 1080, 'pine'],
      [1010, 1140, 'oak'],
    ];
    for (const [tx, ty, variant] of guaranteedTrees) {
      addEntity(new TreeProp(tx, ty, 1.0, variant), 40);
    }

    const guaranteedRocks = [
      [1420, 620, 'cluster'],
      [1500, 700, 'mossy'],
      [1460, 840, 'boulder'],
      [720, 620, 'mossy'],
      [860, 1080, 'boulder'],
    ];
    for (const [rx, ry, variant] of guaranteedRocks) {
      addEntity(new RockProp(rx, ry, 25, variant), 36);
    }

    const guaranteedBushes = [
      [830, 760, 'berry'],
      [740, 720, 'fern'],
      [1320, 820, 'bramble'],
      [940, 560, 'berry'],
      [1210, 550, 'fern'],
      [790, 970, 'berry'],
    ];
    for (const [bx, by, variant] of guaranteedBushes) {
      addEntity(new BushProp(bx, by, 18, variant), 28);
    }

    // Surrounding pine & oak forest ring
    let attempts = 0;
    let treeCount = 0;
    while (treeCount < 58 && attempts < 450) {
      attempts += 1;
      const x = 90 + rng() * (this.width - 180);
      const y = 90 + rng() * (this.height - 180);
      // Bias slightly toward perimeter woods so the campsite clearing stays open
      const centerDist = Math.hypot(x - 1100, y - 800);
      if (centerDist < 360 && rng() < 0.85) continue;
      if (!this._isClearLocation(x, y, 42, placed)) continue;
      const variant = rng() < 0.56 ? 'pine' : rng() < 0.85 ? 'oak' : 'dead';
      const scale = 0.88 + rng() * 0.28;
      addEntity(new TreeProp(x, y, scale, variant), 40);
      treeCount += 1;
    }

    // Surrounding rocks & boulder ridges
    attempts = 0;
    let rockCount = 0;
    while (rockCount < 28 && attempts < 300) {
      attempts += 1;
      const x = rng() < 0.48 ? 1480 + rng() * 580 : 120 + rng() * (this.width - 240);
      const y = 140 + rng() * (this.height - 280);
      if (!this._isClearLocation(x, y, 36, placed)) continue;
      const variant = rng() < 0.4 ? 'boulder' : rng() < 0.72 ? 'mossy' : 'cluster';
      addEntity(new RockProp(x, y, 22 + rng() * 10, variant), 36);
      rockCount += 1;
    }

    // Wild leaf & berry bushes
    attempts = 0;
    let bushCount = 0;
    while (bushCount < 32 && attempts < 320) {
      attempts += 1;
      const x = 140 + rng() * (this.width - 280);
      const y = 140 + rng() * (this.height - 280);
      if (!this._isClearLocation(x, y, 28, placed)) continue;
      const variant = rng() < 0.45 ? 'berry' : rng() < 0.78 ? 'bramble' : 'fern';
      addEntity(new BushProp(x, y, 16 + rng() * 5, variant), 26);
      bushCount += 1;
    }

    // Wild flax / reed fiber patches
    attempts = 0;
    let fiberCount = 0;
    while (fiberCount < 16 && attempts < 220) {
      attempts += 1;
      const x = 220 + rng() * (this.width - 440);
      const y = 220 + rng() * (this.height - 440);
      if (!this._isClearLocation(x, y, 24, placed)) continue;
      addEntity(new FiberPatchProp(x, y), 22);
      fiberCount += 1;
    }
  }
}
