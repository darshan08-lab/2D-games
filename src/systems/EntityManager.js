/**
 * Manages active entities with deferred add/remove safety and z-index sorting.
 */
export class EntityManager {
  constructor() {
    /** @type {Array<import('../entities/Entity.js').Entity>} */
    this._entities = [];
    this._pendingAdd = [];
    this._pendingRemove = new Set();
    this._isIterating = false;
    this._needsSort = false;
    this.lastRenderedCount = 0;
  }

  /**
   * Number of active entities currently managed.
   */
  get count() {
    return this._entities.length;
  }

  /**
   * Registers an entity. Safe to call during update/render loops.
   * @template T
   * @param {T} entity
   * @returns {T}
   */
  add(entity) {
    if (this._isIterating) {
      this._pendingAdd.push(entity);
    } else {
      this._entities.push(entity);
      this._needsSort = true;
    }
    return entity;
  }

  /**
   * Marks an entity for removal. Safe to call during update/render loops.
   * @param {object} entity
   */
  remove(entity) {
    if (this._isIterating) {
      this._pendingRemove.add(entity);
    } else {
      const index = this._entities.indexOf(entity);
      if (index !== -1) {
        this._entities.splice(index, 1);
      }
    }
  }

  /**
   * Returns all active entities carrying a specific tag.
   * @param {string} tag
   */
  queryByTag(tag) {
    return this._entities.filter((entity) => entity.active && entity.hasTag?.(tag));
  }

  /**
   * Runs fixed-timestep logic on active entities.
   * @param {number} fixedDt
   * @param {object} context
   */
  fixedUpdate(fixedDt, context) {
    this._flushQueues();
    this._isIterating = true;
    for (const entity of this._entities) {
      if (!entity.active || entity.destroyed) continue;
      if (typeof entity.fixedUpdate === 'function') {
        entity.fixedUpdate(fixedDt, context);
      }
      if (entity.destroyed) {
        this._pendingRemove.add(entity);
      }
    }
    this._isIterating = false;
    this._flushQueues();
  }

  /**
   * Updates all active entities.
   * @param {number} dt
   * @param {object} context
   */
  update(dt, context) {
    this._flushQueues();
    this._isIterating = true;
    for (const entity of this._entities) {
      if (!entity.active || entity.destroyed) continue;
      if (typeof entity.update === 'function') {
        entity.update(dt, context);
      }
      if (entity.destroyed) {
        this._pendingRemove.add(entity);
      }
    }
    this._isIterating = false;
    this._flushQueues();
  }

  /**
   * Renders all active entities sorted by zIndex, applying camera frustum culling when available.
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} context
   */
  render(ctx, context = {}) {
    this._flushQueues();
    this._isIterating = true;
    const camera = context.camera;
    const canCull = camera && typeof camera.isRectVisible === 'function';
    let rendered = 0;

    for (const entity of this._entities) {
      if (!entity.active || entity.destroyed) continue;
      if (typeof entity.render !== 'function') continue;

      if (canCull && !entity.skipCulling) {
        const b = typeof entity.getRenderBounds === 'function'
          ? entity.getRenderBounds()
          : {
              x: entity.x - (entity.width ?? 32),
              y: entity.y - (entity.height ?? 32),
              width: (entity.width ?? 32) * 2,
              height: (entity.height ?? 32) * 2,
            };
        if (!camera.isRectVisible(b.x, b.y, b.width, b.height, 96)) {
          continue;
        }
      }

      entity.render(ctx, context);
      rendered += 1;
    }

    this.lastRenderedCount = rendered;
    this._isIterating = false;
    this._flushQueues();
  }

  /**
   * Removes all entities immediately.
   */
  clear() {
    this._entities.length = 0;
    this._pendingAdd.length = 0;
    this._pendingRemove.clear();
    this._needsSort = false;
  }

  _flushQueues() {
    if (this._pendingRemove.size > 0) {
      this._entities = this._entities.filter((entity) => !this._pendingRemove.has(entity));
      this._pendingRemove.clear();
    }

    if (this._pendingAdd.length > 0) {
      this._entities.push(...this._pendingAdd);
      this._pendingAdd.length = 0;
      this._needsSort = true;
    }

    if (this._needsSort) {
      this._entities.sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
      this._needsSort = false;
    }
  }
}
