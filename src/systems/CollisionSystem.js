/**
 * Reusable 2D collision helpers for Circle-vs-AABB, Circle-vs-Circle, and world bounds.
 */
export class CollisionSystem {
  /**
   * Resolves a moving circle against an axis-aligned bounding box (AABB).
   * Returns updated { x, y, collided } with smooth wall sliding.
   *
   * @param {number} cx
   * @param {number} cy
   * @param {number} radius
   * @param {{ x: number, y: number, width: number, height: number }} rect
   */
  static resolveCircleRect(cx, cy, radius, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.height));

    const dx = cx - closestX;
    const dy = cy - closestY;
    const distSq = dx * dx + dy * dy;

    if (distSq >= radius * radius) {
      return { x: cx, y: cy, collided: false };
    }

    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const overlap = radius - dist;
      return {
        x: cx + (dx / dist) * overlap,
        y: cy + (dy / dist) * overlap,
        collided: true,
      };
    }

    // Center is inside rect: push out along nearest edge
    const leftPen = cx - rect.x;
    const rightPen = rect.x + rect.width - cx;
    const topPen = cy - rect.y;
    const bottomPen = rect.y + rect.height - cy;
    const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

    if (minPen === leftPen) return { x: rect.x - radius, y: cy, collided: true };
    if (minPen === rightPen) return { x: rect.x + rect.width + radius, y: cy, collided: true };
    if (minPen === topPen) return { x: cx, y: rect.y - radius, collided: true };
    return { x: cx, y: rect.y + rect.height + radius, collided: true };
  }

  /**
   * Resolves a moving circle against a static circular obstacle.
   *
   * @param {number} cx
   * @param {number} cy
   * @param {number} radius
   * @param {{ x: number, y: number, radius: number }} circle
   */
  static resolveCircleCircle(cx, cy, radius, circle) {
    const dx = cx - circle.x;
    const dy = cy - circle.y;
    const minDist = radius + circle.radius;
    const distSq = dx * dx + dy * dy;

    if (distSq >= minDist * minDist) {
      return { x: cx, y: cy, collided: false };
    }

    if (distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const overlap = minDist - dist;
      return {
        x: cx + (dx / dist) * overlap,
        y: cy + (dy / dist) * overlap,
        collided: true,
      };
    }

    return { x: cx + minDist, y: cy, collided: true };
  }

  /**
   * Resolves a moving circle against a list of mixed rect/circle colliders and bounds.
   * Uses 2 solver passes so corners between adjacent colliders resolve cleanly.
   *
   * @param {number} x
   * @param {number} y
   * @param {number} radius
   * @param {Array<{ type: 'rect', x: number, y: number, width: number, height: number } | { type: 'circle', x: number, y: number, radius: number }>} colliders
   * @param {{ minX: number, maxX: number, minY: number, maxY: number } | null} [bounds]
   */
  static resolveMovement(x, y, radius, colliders = [], bounds = null) {
    let nextX = x;
    let nextY = y;
    let collided = false;

    const passes = colliders.length > 0 ? 2 : 0;
    for (let pass = 0; pass < passes; pass += 1) {
      for (const col of colliders) {
        if (col.disabled) continue;
        const res =
          col.type === 'circle'
            ? CollisionSystem.resolveCircleCircle(nextX, nextY, radius, col)
            : CollisionSystem.resolveCircleRect(nextX, nextY, radius, col);
        if (res.collided) {
          nextX = res.x;
          nextY = res.y;
          collided = true;
        }
      }
    }

    if (bounds) {
      const clampedX = Math.min(Math.max(bounds.minX, nextX), bounds.maxX);
      const clampedY = Math.min(Math.max(bounds.minY, nextY), bounds.maxY);
      if (clampedX !== nextX || clampedY !== nextY) {
        collided = true;
      }
      nextX = clampedX;
      nextY = clampedY;
    }

    return { x: nextX, y: nextY, collided };
  }
}
