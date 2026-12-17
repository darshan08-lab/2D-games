import {
  TreeProp,
  BushProp,
  RockProp,
  FiberPatchProp,
  PondEntity,
} from '../entities/WorldProp.js';

function createRng(seed = 210606) {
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
 * Generates Level 6 ("The Lightning Valley") — a wide wind-swept rocky valley
 * dotted with isolated trees, storm-scarred high-conductance strike zones, scarce
 * limited timber/leaves, abundant valley boulders, and a grounded shelter pad.
 */
export class LightningValleyWorld {
  /**
   * @param {{ width: number, height: number }} [worldBounds]
   * @param {number} [seed=210606]
   */
  constructor(worldBounds = { width: 2400, height: 1700 }, seed = 210606) {
    this.width = worldBounds.width;
    this.height = worldBounds.height;
    this.seed = seed;

    this.shelterBounds = null;
    this.campsiteCenter = { x: 1196, y: 785 };
    this.buildSiteBounds = { x: 1052, y: 800, width: 280, height: 196 };

    this.ponds = [{ x: 640, y: 1220, rx: 110, ry: 70, name: 'Valley Rain Basin' }];

    // Dangerous open valley lightning-prone ridges & scorched ground
    this.strikeZones = [
      { x: 840, y: 520, radius: 135, name: 'North Slate Crag' },
      { x: 1620, y: 540, radius: 145, name: 'East Iron-Rich Ridge' },
      { x: 1660, y: 1140, radius: 140, name: 'South Scree Field' },
      { x: 620, y: 840, radius: 130, name: 'West Exposed Spur' },
      { x: 1200, y: 1280, radius: 135, name: 'South Canyon Rim' },
    ];

    this.mudZones = [
      { x: 640, y: 1220, rx: 165, ry: 110 },
      { x: 1580, y: 860, rx: 150, ry: 100 },
    ];

    this.trails = [
      [
        [1196, 785],
        [980, 620],
        [840, 520],
      ],
      [
        [1196, 785],
        [1460, 680],
        [1640, 560],
      ],
      [
        [1196, 860],
        [940, 1080],
        [700, 1180],
      ],
      [
        [1196, 860],
        [1460, 1060],
        [1650, 1140],
      ],
    ];

    this.zones = [
      { name: 'Grounded Shelter Site', ...this.buildSiteBounds },
      { name: 'Central Valley Trail', x: 960, y: 640, width: 460, height: 420 },
      { name: 'Valley Rain Basin', x: 420, y: 1060, width: 420, height: 320 },
      { name: 'Exposed Strike Ridge', x: 1460, y: 380, width: 420, height: 920 },
    ];

    this.terrainCanvas = null;
  }

  populate(entityManager) {
    const colliders = [];
    const resourceNodes = [];
    const rng = createRng(this.seed);

    this._buildPonds(entityManager, colliders, resourceNodes);
    this._buildFoliageAndRocks(entityManager, colliders, resourceNodes, rng);
    this.buildTerrainCanvas();

    return {
      colliders,
      resourceNodes,
      supplyCaches: [],
      strikeZones: this.strikeZones,
      shelterBounds: null,
      buildSiteBounds: this.buildSiteBounds,
      zones: this.zones,
      ponds: this.ponds,
    };
  }

  getZoneAt(x, y) {
    for (const sz of this.strikeZones) {
      if (Math.hypot(x - sz.x, y - sz.y) <= sz.radius) {
        return `Danger: ${sz.name}`;
      }
    }
    for (const z of this.zones) {
      if (x >= z.x && x <= z.x + z.width && y >= z.y && y <= z.y + z.height) {
        return z.name;
      }
    }
    return 'Open Lightning Valley';
  }

  renderGround(ctx, camera) {
    if (!this.terrainCanvas) {
      ctx.fillStyle = '#1b222c';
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

    const rng = createRng(this.seed + 71);

    // Slate valley stone & weathered highland turf
    ctx.fillStyle = '#1c242c';
    ctx.fillRect(0, 0, this.width, this.height);

    for (let i = 0; i < 65; i += 1) {
      const gx = rng() * this.width;
      const gy = rng() * this.height;
      const gr = 85 + rng() * 175;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(42, 54, 66, 0.36)' : 'rgba(20, 32, 30, 0.42)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, gr, gr * (0.55 + rng() * 0.35), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crushed gravel valley trails
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of this.trails) {
      ctx.strokeStyle = 'rgba(56, 62, 70, 0.8)';
      ctx.lineWidth = 48;
      ctx.beginPath();
      path.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // Scorched lightning strike craters & static warning halos
    for (const sz of this.strikeZones) {
      const grad = ctx.createRadialGradient(sz.x, sz.y, 10, sz.x, sz.y, sz.radius);
      grad.addColorStop(0, 'rgba(18, 20, 26, 0.92)');
      grad.addColorStop(0.55, 'rgba(38, 48, 62, 0.55)');
      grad.addColorStop(1, 'rgba(38, 48, 62, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sz.x, sz.y, sz.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(110, 198, 255, 0.3)';
      ctx.setLineDash([7, 7]);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sz.x, sz.y, sz.radius * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Grounded valley anchor site
    const bs = this.buildSiteBounds;
    ctx.fillStyle = 'rgba(42, 52, 58, 0.68)';
    ctx.strokeStyle = 'rgba(92, 214, 156, 0.55)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2;
    ctx.fillRect(bs.x, bs.y, bs.width, bs.height);
    ctx.strokeRect(bs.x, bs.y, bs.width, bs.height);
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(234, 242, 251, 0.58)';
    ctx.font = '600 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('GROUNDED SHELTER SITE [B]', bs.x + bs.width / 2, bs.y + bs.height / 2 + 4);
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

  _isClearLocation(x, y, pad = 42, placed = []) {
    if (x < 68 || y < 68 || x > this.width - 68 || y > this.height - 68) return false;
    if (Math.hypot(x - 1196, y - 785) < 120) return false;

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

    // Starter isolated trees, slate boulders, and bushes around clearing
    const starterProps = [
      [new TreeProp(940, 690, 1.0, 'dead'), 44],
      [new TreeProp(1440, 710, 1.0, 'oak'), 44],
      [new TreeProp(1430, 1020, 0.95, 'pine'), 44],
      [new TreeProp(945, 1020, 0.95, 'dead'), 44],
      [new RockProp(1365, 765, 25, 'boulder'), 35],
      [new RockProp(1015, 745, 24, 'cluster'), 35],
      [new RockProp(1385, 920, 26, 'boulder'), 35],
      [new RockProp(895, 865, 24, 'cluster'), 35],
      [new BushProp(985, 800, 16, 'berry'), 26],
      [new BushProp(1365, 835, 16, 'fern'), 26],
      [new FiberPatchProp(935, 945), 22],
      [new FiberPatchProp(1375, 875), 22],
    ];
    for (const [ent, pad] of starterProps) {
      addEntity(ent, pad);
    }

    // Isolated valley trees spaced widely (limited wood management)
    let treeCount = 0;
    let attempts = 0;
    while (treeCount < 22 && attempts < 420) {
      attempts += 1;
      const x = 110 + rng() * (this.width - 220);
      const y = 110 + rng() * (this.height - 220);
      if (!this._isClearLocation(x, y, 86, placed)) continue;
      const variant = rng() < 0.55 ? 'dead' : rng() < 0.85 ? 'pine' : 'oak';
      addEntity(new TreeProp(x, y, 0.9 + rng() * 0.25, variant), 72);
      treeCount += 1;
    }

    // Abundant rocky terrain outcrops across the valley
    let rockCount = 0;
    attempts = 0;
    while (rockCount < 48 && attempts < 420) {
      attempts += 1;
      const x = 90 + rng() * (this.width - 180);
      const y = 90 + rng() * (this.height - 180);
      if (!this._isClearLocation(x, y, 36, placed)) continue;
      const variant = rng() < 0.5 ? 'boulder' : rng() < 0.8 ? 'cluster' : 'mossy';
      addEntity(new RockProp(x, y, 22 + rng() * 12, variant), 35);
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
    while (fiberCount < 16 && attempts < 220) {
      attempts += 1;
      const x = 160 + rng() * (this.width - 320);
      const y = 160 + rng() * (this.height - 320);
      if (!this._isClearLocation(x, y, 24, placed)) continue;
      addEntity(new FiberPatchProp(x, y), 22);
      fiberCount += 1;
    }
  }
}
