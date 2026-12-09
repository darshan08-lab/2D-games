/**
 * Base entity class managed by EntityManager.
 */
export class Entity {
  /**
   * @param {object} [options]
   * @param {number} [options.x=0]
   * @param {number} [options.y=0]
   * @param {number} [options.width=32]
   * @param {number} [options.height=32]
   * @param {number} [options.zIndex=0]
   * @param {string[]} [options.tags=[]]
   */
  constructor(options = {}) {
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.width = options.width ?? 32;
    this.height = options.height ?? 32;
    this.vx = 0;
    this.vy = 0;
    this.zIndex = options.zIndex ?? 0;
    this.active = true;
    this.destroyed = false;
    this.tags = new Set(options.tags ?? []);
  }

  /**
   * @param {string} tag
   */
  addTag(tag) {
    this.tags.add(tag);
  }

  /**
   * @param {string} tag
   */
  hasTag(tag) {
    return this.tags.has(tag);
  }

  /**
   * Fixed-timestep update hook.
   * @param {number} _fixedDt
   * @param {object} _context
   */
  fixedUpdate(_fixedDt, _context) {}

  /**
   * Variable-timestep update hook.
   * @param {number} _dt
   * @param {object} _context
   */
  update(_dt, _context) {}

  /**
   * Render hook.
   * @param {CanvasRenderingContext2D} _ctx
   * @param {object} _context
   */
  render(_ctx, _context) {}
}
