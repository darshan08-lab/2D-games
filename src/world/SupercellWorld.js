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

function createRng(seed = 230808) {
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
 * Generates Level 8 Finale ("The Supercell Vortex") — an extreme storm-basin
 * highland featuring two retention flood basins, 4 ruined weather outposts
 * holding supply caches, active lightning corridors, scarce slate/timber,
 * a starter Command Hearth, and an elevated dual-roof bunker build clearing.
 */
export class SupercellWorld {
  /**
   * @param {{ width: number, height: number }} [worldBounds]
   * @param {number} [seed=230808]
   */
  constructor(worldBounds = { width: 2800, height: 1900 }, seed = 230808) {
    this.width = worldBounds.width;
    this.height = worldBounds.height;
    this.seed = seed;

    this.shelterBounds = null;
    this.campsiteCenter = { x: 1400, y: 920 };
    this.buildSiteBounds = { x: 1200, y: 930, width: 400, height: 240 };

    this.northRelayBounds = { x: 1260, y: 310, width: 260, height: 190 };
    this.eastBunkerBounds = { x: 2140, y: 820, width: 260, height: 200 };
    this.southTowerBounds = { x: 1260, y: 1420, width: 260, height: 190 };
    this.westShedBounds = { x: 420, y: 820, width: 260, height: 200 };

    this.ponds = [
      { x: 640, y: 420, rx: 175, ry: 105, name: 'Northwest Surge Basin' },
      { x: 2140, y: 1460, rx: 185, ry: 110, name: 'Southeast Surge Basin' },
    ];

    this.mudZones = [
      { x: 640, y: 420, rx: 245, ry: 155 },
      { x: 2140, y: 1460, rx: 255, ry: 160 },
      { x: 1400, y: 920, rx: 165, ry: 105 },
    ];

    // Lightning strike hazard corridors away from center clearing
    this.strikeZones = [
      { x: 960, y: 600, radius: 130, label: 'West Vortex Corridor' },
      { x: 1860, y: 600, radius: 130, label: 'East Vortex Corridor' },
      { x: 960, y: 1260, radius: 130, label: 'South-West Conduit' },
      { x: 1860, y: 1220, radius: 130, label: 'South-East Conduit' },
    ];

    this.trails = [
      [
        [1400, 920],
        [1400, 680],
        [1390, 500],
      ],
      [
        [1400, 950],
        [1820, 930],
        [2140, 920],
      ],
      [
        [1400, 1020],
        [1400, 1240],
        [1390, 1420],
      ],
      [
        [1300, 950],
        [960, 930],
        [680, 920],
      ],
    ];

    this.zones = [
      { name: 'Vortex Command Clearing', ...this.buildSiteBounds },
      { name: 'North Relay Ruins', ...this.northRelayBounds },
      { name: 'East Weather Bunker', ...this.eastBunkerBounds },
      { name: 'South Watchtower', ...this.southTowerBounds },
      { name: 'West Supply Shed', ...this.westShedBounds },
      { name: 'Northwest Surge Basin', x: 380, y: 240, width: 520, height: 360 },
      { name: 'Southeast Surge Basin', x: 1860, y: 1280, width: 560, height: 360 },
    ];

    this.terrainCanvas = null;
  }

  populate(entityManager) {
    const colliders = [];
    const resourceNodes = [];
    const supplyCaches = [];
    const rng = createRng(this.seed);

    const hearth = new CampfireStructure(1400, 875, true);
    hearth.label = 'Command Hearth';
    hearth.stokeTimer = 15;
    entityManager.add(hearth);
    if (hearth.collider) colliders.push(hearth.collider);

    this._buildOutposts(entityManager, colliders);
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
      strikeZones: this.strikeZones,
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
    return 'Supercell Storm Basin';
  }

  renderGround(ctx, camera) {
    if (!this.terrainCanvas) {
      ctx.fillStyle = '#24303c';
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

    const rng = createRng(this.seed + 17);

    // Dark storm-swept highland turf & slate
    ctx.fillStyle = '#273542';
    ctx.fillRect(0, 0, this.width, this.height);

    for (let i = 0; i < 64; i += 1) {
      const gx = rng() * this.width;
      const gy = rng() * this.height;
      const rx = 65 + rng() * 145;
      const ry = 42 + rng() * 105;
      ctx.fillStyle = rng() < 0.5 ? 'rgba(54, 72, 86, 0.36)' : 'rgba(26, 40, 50, 0.42)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const m of this.mudZones) {
      const g = ctx.createRadialGradient(m.x, m.y, 18, m.x, m.y, Math.max(m.rx, m.ry));
      g.addColorStop(0, 'rgba(66, 56, 44, 0.72)');
      g.addColorStop(1, 'rgba(52, 46, 38, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(m.x, m.y, m.rx, m.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pts of this.trails) {
      ctx.strokeStyle = 'rgba(84, 92, 102, 0.52)';
      ctx.lineWidth = 28;
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();
    }

    // Command Bunker Clearing pad
    const b = this.buildSiteBounds;
    ctx.fillStyle = 'rgba(84, 118, 138, 0.24)';
    ctx.strokeStyle = 'rgba(130, 210, 255, 0.68)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.width, b.height, 14);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(218, 240, 255, 0.88)';
    ctx.font = '700 13px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SUPERCELL BUNKER SITE (BUILD HERE)', b.x + b.width / 2, b.y + 22);

    this.terrainCanvas = canvas;
    return canvas;
  }

  _buildOutposts(entityManager, colliders) {
    const addWall = (x, y, w, h, label = '') => {
      const blk = new BuildingBlock({
        x,
        y,
        width: w,
        height: h,
        fill: '#3c4856',
        stroke: '#6c8096',
        label,
      });
      entityManager.add(blk);
      colliders.push(blk.collider);
    };

    const buildRuin = (b, label) => {
      const t = 18;
      addWall(b.x, b.y, b.width, t);
      addWall(b.x, b.y, t, b.height);
      addWall(b.x + b.width - t, b.y, t, b.height);
      const gapW = 76;
      const sideW = (b.width - gapW) / 2;
      addWall(b.x, b.y + b.height - t, sideW, t);
      addWall(b.x + sideW + gapW, b.y + b.height - t, sideW, t, label);
    };

    buildRuin(this.northRelayBounds, 'NORTH RELAY');
    buildRuin(this.eastBunkerBounds, 'EAST BUNKER');
    buildRuin(this.southTowerBounds, 'WATCHTOWER');
    buildRuin(this.westShedBounds, 'SUPPLY SHED');

    const props = [
      new AbandonedProp(1310, 880, 'crate', 0.1),
      new AbandonedProp(1490, 885, 'barrel', 0),
    ];
    for (const p of props) {
      entityManager.add(p);
      if (p.collider) colliders.push(p.collider);
    }
  }

  _buildSupplyCaches(entityManager, colliders, supplyCaches) {
    const specs = [
      {
        id: 'supercell_north_relay',
        x: 1390,
        y: 405,
        label: 'Relay Core Crate',
        variant: 'crate',
        rewards: { wood: 4, wooden_planks: 3, stone: 2 },
      },
      {
        id: 'supercell_east_bunker',
        x: 2270,
        y: 920,
        label: 'Bunker Salvage Chest',
        variant: 'chest',
        rewards: { stone: 4, rope: 2, wooden_planks: 3, berries: 2 },
      },
      {
        id: 'supercell_south_tower',
        x: 1390,
        y: 1515,
        label: 'Watchtower Field Pack',
        variant: 'pack',
        rewards: { wood: 4, leaves: 4, water: 2, fiber: 3 },
      },
      {
        id: 'supercell_west_shed',
        x: 550,
        y: 920,
        label: 'Shed Emergency Case',
        variant: 'crate',
        rewards: { wood: 3, stone: 3, wooden_planks: 2, berries: 2 },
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

      for (let i = 0; i < 4; i += 1) {
        const angle = (i / 4) * Math.PI * 2 + 0.35;
        const fx = p.x + Math.cos(angle) * (p.rx + 26);
        const fy = p.y + Math.sin(angle) * (p.ry + 22);
        const patch = new FiberPatchProp(fx, fy);
        entityManager.add(patch);
        resourceNodes.push(patch);
      }
    }
  }

  _buildFoliageAndRocks(entityManager, colliders, resourceNodes, rng) {
    const clearZones = [
      { x: 1120, y: 780, width: 560, height: 420 },
      this.northRelayBounds,
      this.eastBunkerBounds,
      this.southTowerBounds,
      this.westShedBounds,
      ...this.ponds.map((p) => ({
        x: p.x - p.rx - 75,
        y: p.y - p.ry - 75,
        width: (p.rx + 75) * 2,
        height: (p.ry + 75) * 2,
      })),
    ];

    const isClear = (x, y, pad = 34) => {
      for (const z of clearZones) {
        if (
          x >= z.x - pad &&
          x <= z.x + z.width + pad &&
          y >= z.y - pad &&
          y <= z.y + z.height + pad
        ) {
          return false;
        }
      }
      return true;
    };

    const occupied = [];
    const farEnough = (x, y, minDist) =>
      occupied.every((p) => (p.x - x) ** 2 + (p.y - y) ** 2 >= minDist * minDist);

    const starterNodes = [
      new TreeProp(1130, 860, 1.05, 'pine'),
      new TreeProp(1640, 860, 1.08, 'oak'),
      new TreeProp(1140, 1140, 1.02, 'oak'),
      new TreeProp(1635, 1145, 1.04, 'pine'),
      new RockProp(1155, 1005, 24, 'slate'),
      new RockProp(1630, 1015, 26, 'cluster'),
      new BushProp(1210, 845, 18, 'berry'),
      new BushProp(1585, 845, 18, 'berry'),
      new FiberPatchProp(1240, 1185),
      new FiberPatchProp(1560, 1185),
    ];
    for (const node of starterNodes) {
      entityManager.add(node);
      if (node.collider) colliders.push(node.collider);
      resourceNodes.push(node);
      occupied.push({ x: node.x, y: node.y });
    }

    let placedTrees = 0;
    let tries = 0;
    while (placedTrees < 36 && tries < 600) {
      tries += 1;
      const x = 110 + rng() * (this.width - 220);
      const y = 110 + rng() * (this.height - 220);
      if (!isClear(x, y, 36) || !farEnough(x, y, 78)) continue;
      const variant = rng() < 0.55 ? 'pine' : rng() < 0.85 ? 'oak' : 'dead';
      const tree = new TreeProp(x, y, 0.92 + rng() * 0.25, variant);
      entityManager.add(tree);
      colliders.push(tree.collider);
      resourceNodes.push(tree);
      occupied.push({ x, y });
      placedTrees += 1;
    }

    let placedRocks = 0;
    tries = 0;
    while (placedRocks < 22 && tries < 400) {
      tries += 1;
      const x = 120 + rng() * (this.width - 240);
      const y = 120 + rng() * (this.height - 240);
      if (!isClear(x, y, 28) || !farEnough(x, y, 66)) continue;
      const rock = new RockProp(x, y, 20 + rng() * 8, rng() < 0.35 ? 'cluster' : 'slate');
      entityManager.add(rock);
      colliders.push(rock.collider);
      resourceNodes.push(rock);
      occupied.push({ x, y });
      placedRocks += 1;
    }

    let placedBushes = 0;
    tries = 0;
    while (placedBushes < 14 && tries < 300) {
      tries += 1;
      const x = 120 + rng() * (this.width - 240);
      const y = 120 + rng() * (this.height - 240);
      if (!isClear(x, y, 22) || !farEnough(x, y, 52)) continue;
      const bVar = rng() < 0.55 ? 'berry' : rng() < 0.8 ? 'fern' : 'bramble';
      const bush = new BushProp(x, y, 16 + rng() * 4, bVar);
      entityManager.add(bush);
      if (bush.collider) colliders.push(bush.collider);
      resourceNodes.push(bush);
      occupied.push({ x, y });
      placedBushes += 1;
    }

    let placedFibers = 0;
    tries = 0;
    while (placedFibers < 12 && tries < 240) {
      tries += 1;
      const x = 130 + rng() * (this.width - 260);
      const y = 130 + rng() * (this.height - 260);
      if (!isClear(x, y, 22) || !farEnough(x, y, 48)) continue;
      const fiber = new FiberPatchProp(x, y);
      entityManager.add(fiber);
      resourceNodes.push(fiber);
      occupied.push({ x, y });
      placedFibers += 1;
    }
  }
}
