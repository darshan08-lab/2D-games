/**
 * Base class defining the scene lifecycle contract for SceneManager.
 */
export class BaseScene {
  /**
   * Called when the scene becomes active.
   * @param {any} _params
   * @param {object} _context
   */
  onEnter(_params, _context) {}

  /**
   * Called before switching away from this scene.
   * @param {object} _context
   */
  onExit(_context) {}

  /**
   * Fixed-timestep simulation hook.
   * @param {number} _fixedDt
   * @param {object} _context
   */
  fixedUpdate(_fixedDt, _context) {}

  /**
   * Per-frame update hook.
   * @param {number} _dt
   * @param {object} _context
   */
  update(_dt, _context) {}

  /**
   * Render hook in logical canvas coordinates.
   * @param {CanvasRenderingContext2D} _ctx
   * @param {number} _alpha
   * @param {object} _context
   */
  render(_ctx, _alpha, _context) {}

  /**
   * Optional viewport resize notification.
   * @param {object} _layout
   * @param {object} _context
   */
  onResize(_layout, _context) {}
}
