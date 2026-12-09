import {
  TreeProp,
  BushProp,
  RockProp,
  FiberPatchProp,
  PondEntity,
  AbandonedProp,
  BuildingBlock,
} from '../entities/WorldProp.js';

function createRng(seed = 202603) {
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
 * Generates and caches the 3200x2200 Storm Shelter top-down wilderness environment:
 * grass, muddy ground, trails, ponds, forests, bushes, rocks, abandoned locations,
 * and open walkable building areas.
 */
export class WildernessWorld {
  /**
   * @param {{ width: number, height: number }} worldBounds
   * @param {number} [seed=202603]
   */
  constructor(worldBounds, seed = 202603) {
    this.width = worldBounds.width;
    this.height = worldBounds.height;
    this.seed = seed;

    this.shelterBounds = { x: 1200, y: 860, width: 800, height: 380 };
    this.rangerCabinBounds = { x: 460, y: 940, width: 320, height: 240 };
    this.fuelGarageBounds = { x: 2300, y: 760, width: 380, height: 260 };
    this.relayRuinsBounds = { x: 1410, y: 1620, width: 380, height: 250 };

    this.ponds = [
      { x: 520, y: 450, rx: 165, ry: 110, name: 'Northwest Forest Pond' },
      { x: 2560, y: 1680, rx: 185, ry: 120, name: 'Southeast Marsh Pond' },
    ];

    this.mudZones = [
      { x: 520, y: 450, rx: 240, ry: 165 },
      { x: 2560, y: 1680, rx: 260, ry: 185 },
      { x: 1600, y: 1360, rx: 180, ry: 85 },
      { x: 1020, y: 1050, rx: 145, ry: 95 },
      { x: 2150, y: 920, rx: 160, ry: 95 },
      { x: 640, y: 1260, rx: 150, ry: 85 },
    ];

    this.trails = [
      // Main Shelter South door -> South Relay Ruins
      [
        [1600, 1235],
        [1600, 1440],
        [1600, 1620],
      ],
      // Main Shelter West path -> Abandoned Ranger Cabin
      [
        [1200, 1080],
        [980, 1080],
        [780, 1060],
      ],
      // Ranger Cabin North trail -> NW Pond
      [
        [620, 940],
        [580, 720],
        [540, 560],
      ],
      // Main Shelter East airlock -> Old Fuel Garage
      [
        [2000, 1050],
        [2160, 960],
        [2300, 890],
      ],
      // Fuel Garage South path -> SE Marsh Pond
      [
        [2490, 1020],
        [2520, 1340],
        [2540, 1550],
      ],
    ];

    this.zones = [
      { name: 'Main Storm Shelter', ...this.shelterBounds },
      { name: 'Abandoned Ranger Cabin', ...this.rangerCabinBounds },
      { name: 'Old Fuel Garage', ...this.fuelGarageBounds },
      { name: 'South Relay Ruins', ...this.relayRuinsBounds },
      { name: 'Northwest Forest Pond', x: 250, y: 240, width: 540, height: 420 },
      { name: 'Southeast Marsh Pond', x: 2260, y: 1440, width: 600, height: 480 },
      { name: 'North Pine Woods', x: 860, y: 40, width: 1480, height: 640 },
      { name: 'West Timber Thicket', x: 40, y: 700, width: 380, height: 1200 },
      { name: 'East Ridge', x: 2740, y: 120, width: 420, height: 1260 },
    ];

    this.terrainCanvas = null;
  }

  /**
   * Populates EntityManager, colliders, and map metadata cleanly without blocking paths or doorways.
   * @param {import('../systems/EntityManager.js').EntityManager} entityManager
   */
  populate(entityManager) {
    const colliders = [];
    const resourceNodes = [];
    const rng = createRng(this.seed);

    this._buildMainShelter(colliders);
    this._buildOpenBuildings(entityManager, colliders);
    this._buildPonds(entityManager, colliders, resourceNodes);
    this._buildAbandonedProps(entityManager, colliders);
    this._buildWildernessFoliage(entityManager, colliders, resourceNodes, rng);
    this.buildTerrainCanvas();

    return {
      colliders,
      resourceNodes,
      shelterBounds: this.shelterBounds,
      zones: this.zones,
      ponds: this.ponds,
    };
  }

  /**
   * Returns the named wilderness region at world coordinates (x, y).
   * @param {number} x
   * @param {number} y
   */
  getZoneAt(x, y) {
    for (const z of this.zones) {
      if (x >= z.x && x <= z.x + z.width && y >= z.y && y <= z.y + z.height) {
        return z.name;
      }
    }
    return 'Storm Wilderness';
  }

  /**
   * Renders the visible slice of the cached terrain canvas (1 draw call) or fallback background.
   * @param {CanvasRenderingContext2D} ctx
   * @param {import('../systems/Camera2D.js').Camera2D} camera
   */
  renderGround(ctx, camera) {
    if (!this.terrainCanvas) {
      ctx.fillStyle = '#0c1815';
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

  /**
   * Pre-renders grass biomes, muddy ground, dirt paths, open building slabs,
   * and ground micro-details onto an offscreen canvas for high runtime FPS.
   */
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

    const rng = createRng(this.seed + 77);

    // Base storm-soaked grass ground
    ctx.fillStyle = '#0e1b17';
    ctx.fillRect(0, 0, this.width, this.height);

    // Soft organic biome grass variation patches
    for (let i = 0; i < 65; i += 1) {
      const gx = rng() * this.width;
      const gy = rng() * this.height;
      const gr = 90 + rng() * 190;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(24, 48, 36, 0.34)' : 'rgba(11, 22, 19, 0.42)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, gr, gr * (0.65 + rng() * 0.4), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    // Muddy ground zones & rainwater puddles
    for (const mud of this.mudZones) {
      const grad = ctx.createRadialGradient(mud.x, mud.y, 12, mud.x, mud.y, mud.rx);
      grad.addColorStop(0, 'rgba(46, 36, 26, 0.9)');
      grad.addColorStop(0.65, 'rgba(36, 29, 22, 0.68)');
      grad.addColorStop(1, 'rgba(36, 29, 22, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(mud.x, mud.y, mud.rx, mud.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Shallow mud puddles
      for (let p = 0; p < 3; p += 1) {
        const px = mud.x + (rng() - 0.5) * mud.rx * 0.9;
        const py = mud.y + (rng() - 0.5) * mud.ry * 0.9;
        ctx.fillStyle = 'rgba(21, 44, 62, 0.5)';
        ctx.beginPath();
        ctx.ellipse(px, py, 16 + rng() * 20, 9 + rng() * 12, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Worn dirt/gravel wilderness trails
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const path of this.trails) {
      ctx.strokeStyle = 'rgba(48, 40, 31, 0.78)';
      ctx.lineWidth = 64;
      ctx.beginPath();
      path.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.strokeStyle = 'rgba(64, 54, 42, 0.42)';
      ctx.lineWidth = 34;
      ctx.stroke();
    }

    // Open building interior floors (drawn under walls/props)
    this._paintOpenBuildingFloor(ctx, this.rangerCabinBounds, 'timber');
    this._paintOpenBuildingFloor(ctx, this.fuelGarageBounds, 'concrete');
    this._paintOpenBuildingFloor(ctx, this.relayRuinsBounds, 'concrete');

    // Grass blade tufts, pebbles & fallen leaves
    for (let i = 0; i < 950; i += 1) {
      const tx = rng() * this.width;
      const ty = rng() * this.height;

      if (i % 5 === 0) {
        // Small gravel pebble
        ctx.fillStyle = 'rgba(110, 124, 138, 0.28)';
        ctx.beginPath();
        ctx.arc(tx, ty, 1.5 + rng() * 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Grass tuft
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(54, 102, 74, 0.55)' : 'rgba(38, 76, 56, 0.5)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - 3, ty - 6 - rng() * 4);
        ctx.moveTo(tx + 2, ty);
        ctx.lineTo(tx + 5, ty - 5 - rng() * 4);
        ctx.stroke();
      }
    }

    // Subtle map boundary warning border
    ctx.strokeStyle = 'rgba(229, 107, 111, 0.45)';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, this.width - 6, this.height - 6);

    this.terrainCanvas = canvas;
    return canvas;
  }

  _paintOpenBuildingFloor(ctx, rect, material) {
    ctx.save();
    if (material === 'timber') {
      ctx.fillStyle = '#2a2118';
      ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
      ctx.strokeStyle = 'rgba(18, 12, 8, 0.45)';
      ctx.lineWidth = 1;
      for (let y = rect.y + 16; y < rect.y + rect.height; y += 16) {
        ctx.beginPath();
        ctx.moveTo(rect.x, y);
        ctx.lineTo(rect.x + rect.width, y);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#202832';
      ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      for (let x = rect.x + 48; x < rect.x + rect.width; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, rect.y);
        ctx.lineTo(x, rect.y + rect.height);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _buildMainShelter(colliders) {
    const b = this.shelterBounds;
    const wallT = 22;
    const southDoorWidth = 110;
    const southDoorLeft = b.x + b.width / 2 - southDoorWidth / 2;
    const eastDoorHeight = 92;
    const eastDoorTop = b.y + b.height / 2 - eastDoorHeight / 2;
    const westDoorHeight = 84;
    const westDoorTop = b.y + b.height / 2 - westDoorHeight / 2;

    const wallSegments = [
      // North wall (full)
      { x: b.x, y: b.y, width: b.width, height: wallT },
      // West wall (split for doorway toward Ranger Cabin)
      { x: b.x, y: b.y, width: wallT, height: westDoorTop - b.y },
      {
        x: b.x,
        y: westDoorTop + westDoorHeight,
        width: wallT,
        height: b.y + b.height - (westDoorTop + westDoorHeight),
      },
      // South wall (split for doorway)
      { x: b.x, y: b.y + b.height - wallT, width: southDoorLeft - b.x, height: wallT },
      {
        x: southDoorLeft + southDoorWidth,
        y: b.y + b.height - wallT,
        width: b.x + b.width - (southDoorLeft + southDoorWidth),
        height: wallT,
      },
      // East wall (split for airlock doorway)
      { x: b.x + b.width - wallT, y: b.y, width: wallT, height: eastDoorTop - b.y },
      {
        x: b.x + b.width - wallT,
        y: eastDoorTop + eastDoorHeight,
        width: wallT,
        height: b.y + b.height - (eastDoorTop + eastDoorHeight),
      },
      // Interior solid stations
      { x: b.x + 56, y: b.y + 62, width: 108, height: 66 },
      { x: b.x + 345, y: b.y + 52, width: 110, height: 52 },
      { x: b.x + b.width - 178, y: b.y + 66, width: 118, height: 54 },
    ];

    for (const seg of wallSegments) {
      colliders.push({ type: 'rect', ...seg, kind: 'building' });
    }
  }

  _buildOpenBuildings(entityManager, colliders) {
    const rc = this.rangerCabinBounds;
    const fg = this.fuelGarageBounds;
    const rr = this.relayRuinsBounds;

    const wallSpecs = [
      // Abandoned Ranger Cabin (open North doorway & open East doorway)
      { x: rc.x, y: rc.y, width: 110, height: 18, fill: '#3d2d22', stroke: '#694e3a' },
      { x: rc.x + 210, y: rc.y, width: 110, height: 18, fill: '#3d2d22', stroke: '#694e3a' },
      { x: rc.x, y: rc.y, width: 18, height: rc.height, fill: '#3d2d22', stroke: '#694e3a' },
      { x: rc.x, y: rc.y + rc.height - 18, width: rc.width, height: 18, fill: '#3d2d22', stroke: '#694e3a' },
      { x: rc.x + rc.width - 18, y: rc.y, width: 18, height: 76, fill: '#3d2d22', stroke: '#694e3a' },
      { x: rc.x + rc.width - 18, y: rc.y + 168, width: 18, height: 72, fill: '#3d2d22', stroke: '#694e3a' },

      // Old Fuel Garage (open West & East drive-through bays + solid side walls)
      { x: fg.x, y: fg.y, width: fg.width, height: 20, fill: '#283340', stroke: '#52677d', label: 'GARAGE NORTH WALL' },
      { x: fg.x, y: fg.y + fg.height - 20, width: fg.width, height: 20, fill: '#283340', stroke: '#52677d' },
      { x: fg.x, y: fg.y, width: 20, height: 70, fill: '#283340', stroke: '#52677d' },
      { x: fg.x + fg.width - 20, y: fg.y, width: 20, height: 70, fill: '#283340', stroke: '#52677d' },

      // South Relay Ruins (broken concrete perimeter leaving large open gaps)
      { x: rr.x, y: rr.y, width: 130, height: 18, fill: '#26303b', stroke: '#4d6073' },
      { x: rr.x + 250, y: rr.y, width: 130, height: 18, fill: '#26303b', stroke: '#4d6073' },
      { x: rr.x, y: rr.y + rr.height - 18, width: 150, height: 18, fill: '#26303b', stroke: '#4d6073' },
      { x: rr.x + 230, y: rr.y + rr.height - 18, width: 150, height: 18, fill: '#26303b', stroke: '#4d6073' },
      { x: rr.x, y: rr.y + 50, width: 18, height: 140, fill: '#26303b', stroke: '#4d6073' },
    ];

    for (const spec of wallSpecs) {
      const block = entityManager.add(new BuildingBlock(spec));
      colliders.push(block.collider);
    }
  }

  _buildPonds(entityManager, colliders, resourceNodes) {
    for (const p of this.ponds) {
      const pond = entityManager.add(new PondEntity(p.x, p.y, p.rx, p.ry));
      colliders.push(...pond.colliders);
      resourceNodes.push(...pond.waterNodes);
    }
  }

  _buildAbandonedProps(entityManager, colliders) {
    const props = [
      // Ranger Cabin interior/exterior
      new AbandonedProp(515, 1005, 'crate', 0.1),
      new AbandonedProp(555, 1005, 'crate', -0.2),
      new AbandonedProp(665, 1265, 'campfire'),
      // Old Fuel Garage
      new AbandonedProp(2490, 895, 'car_wreck', 0.08),
      new AbandonedProp(2360, 815, 'barrel'),
      new AbandonedProp(2395, 815, 'barrel'),
      new AbandonedProp(2625, 965, 'crate', 0.3),
      // South Relay Ruins
      new AbandonedProp(1475, 1745, 'crate', -0.15),
      new AbandonedProp(1720, 1810, 'barrel'),
      // Roadside abandoned wreck near East trail
      new AbandonedProp(2130, 770, 'car_wreck', -0.45),
    ];

    for (const prop of props) {
      entityManager.add(prop);
      colliders.push(prop.collider);
    }
  }

  _buildWildernessFoliage(entityManager, colliders, resourceNodes, rng) {
    const isClearZone = (x, y, clearance = 65) => {
      const protectedRects = [
        this.shelterBounds,
        this.rangerCabinBounds,
        this.fuelGarageBounds,
        this.relayRuinsBounds,
      ];
      for (const r of protectedRects) {
        if (
          x >= r.x - clearance &&
          x <= r.x + r.width + clearance &&
          y >= r.y - clearance &&
          y <= r.y + r.height + clearance
        ) {
          return true;
        }
      }

      for (const p of this.ponds) {
        const dx = (x - p.x) / (p.rx + clearance);
        const dy = (y - p.y) / (p.ry + clearance);
        if (dx * dx + dy * dy <= 1) return true;
      }

      // Keep trails clear
      for (const path of this.trails) {
        for (let i = 0; i < path.length - 1; i += 1) {
          if (this._pointSegmentDist(x, y, path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]) < 62) {
            return true;
          }
        }
      }

      return false;
    };

    const placed = [];
    const overlapsExisting = (x, y, minDist) => {
      for (const item of placed) {
        if (Math.hypot(x - item.x, y - item.y) < minDist) return true;
      }
      return false;
    };

    // Trees across forest bands and perimeter
    const treeVariants = ['pine', 'pine', 'oak', 'dead'];
    let attempts = 0;
    let treesAdded = 0;
    while (treesAdded < 85 && attempts < 900) {
      attempts += 1;
      const tx = 80 + rng() * (this.width - 160);
      const ty = 80 + rng() * (this.height - 160);
      if (isClearZone(tx, ty, 78) || overlapsExisting(tx, ty, 82)) continue;

      const scale = 0.88 + rng() * 0.42;
      const variant = treeVariants[Math.floor(rng() * treeVariants.length)];
      const tree = entityManager.add(new TreeProp(tx, ty, scale, variant));
      colliders.push(tree.collider);
      resourceNodes.push(tree);
      placed.push({ x: tx, y: ty });
      treesAdded += 1;
    }

    // Bushes around forest edges, trails, and clearings
    const bushVariants = ['bramble', 'fern', 'berry'];
    let bushesAdded = 0;
    attempts = 0;
    while (bushesAdded < 56 && attempts < 700) {
      attempts += 1;
      const bx = 65 + rng() * (this.width - 130);
      const by = 65 + rng() * (this.height - 130);
      if (isClearZone(bx, by, 42) || overlapsExisting(bx, by, 48)) continue;

      const radius = 15 + rng() * 8;
      const variant = bushVariants[Math.floor(rng() * bushVariants.length)];
      const bush = entityManager.add(new BushProp(bx, by, radius, variant));
      colliders.push(bush.collider);
      resourceNodes.push(bush);
      placed.push({ x: bx, y: by });
      bushesAdded += 1;
    }

    // Rocks & boulder clusters
    const rockVariants = ['slate', 'mossy', 'cluster'];
    let rocksAdded = 0;
    attempts = 0;
    while (rocksAdded < 34 && attempts < 500) {
      attempts += 1;
      const rx = 70 + rng() * (this.width - 140);
      const ry = 70 + rng() * (this.height - 140);
      if (isClearZone(rx, ry, 52) || overlapsExisting(rx, ry, 58)) continue;

      const radius = 19 + rng() * 12;
      const variant = rockVariants[Math.floor(rng() * rockVariants.length)];
      const rock = entityManager.add(new RockProp(rx, ry, radius, variant));
      colliders.push(rock.collider);
      resourceNodes.push(rock);
      placed.push({ x: rx, y: ry });
      rocksAdded += 1;
    }

    // Plant fiber reed patches around ponds & clearings (guaranteed bank patches + scattered)
    const bankSpots = [
      [345, 515],
      [690, 395],
      [645, 585],
      [2375, 1615],
      [2745, 1735],
      [2465, 1815],
      [1135, 1140],
      [1485, 1310],
    ];
    for (const [fx, fy] of bankSpots) {
      const patch = entityManager.add(new FiberPatchProp(fx, fy));
      resourceNodes.push(patch);
      placed.push({ x: fx, y: fy });
    }

    let fibersAdded = 0;
    attempts = 0;
    while (fibersAdded < 30 && attempts < 500) {
      attempts += 1;
      const fx = 70 + rng() * (this.width - 140);
      const fy = 70 + rng() * (this.height - 140);
      if (isClearZone(fx, fy, 36) || overlapsExisting(fx, fy, 46)) continue;

      const patch = entityManager.add(new FiberPatchProp(fx, fy));
      resourceNodes.push(patch);
      placed.push({ x: fx, y: fy });
      fibersAdded += 1;
    }
  }

  _pointSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }
}
