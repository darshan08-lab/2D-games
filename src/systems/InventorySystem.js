import { GAME_CONFIG } from '../config/gameConfig.js';

/**
 * Manages collected resources, equipped gathering tool, and slot switching.
 */
export class InventorySystem {
  /**
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   * @param {Array<{ id: string, name: string, key: string, keyCode: string }>} [tools]
   */
  constructor(events = null, tools = GAME_CONFIG.tools) {
    this.events = events;
    this.tools = tools;
    this.equippedIndex = 0;

    this.resources = {
      wood: 0,
      stone: 0,
      leaves: 0,
      berries: 0,
      fiber: 0,
      water: 0,
    };
  }

  /**
   * Currently equipped tool descriptor.
   */
  get equippedTool() {
    return this.tools[this.equippedIndex] ?? this.tools[0];
  }

  /**
   * Equips a tool by slot index or tool id.
   * @param {number | string} indexOrId
   */
  equipTool(indexOrId) {
    let nextIndex = -1;
    if (typeof indexOrId === 'number') {
      if (indexOrId >= 0 && indexOrId < this.tools.length) {
        nextIndex = indexOrId;
      }
    } else {
      nextIndex = this.tools.findIndex((t) => t.id === indexOrId);
    }

    if (nextIndex === -1 || nextIndex === this.equippedIndex) {
      return this.equippedTool;
    }

    this.equippedIndex = nextIndex;
    this.events?.emit('inventory:toolChanged', { tool: this.equippedTool });
    return this.equippedTool;
  }

  /**
   * Checks whether the currently equipped tool satisfies a requiredTool id.
   * @param {string | null | undefined} requiredTool
   */
  hasRequiredTool(requiredTool) {
    if (!requiredTool) return true;
    return this.equippedTool?.id === requiredTool;
  }

  /**
   * Adds a single resource type in positive integer quantity.
   * @param {string} type
   * @param {number} amount
   */
  addResource(type, amount) {
    const qty = Math.max(0, Math.floor(amount));
    if (qty <= 0) return 0;

    if (!(type in this.resources)) {
      this.resources[type] = 0;
    }
    this.resources[type] += qty;
    this.events?.emit('inventory:resourceAdded', {
      type,
      amount: qty,
      total: this.resources[type],
    });
    return this.resources[type];
  }

  /**
   * Adds multiple resources from a yield map e.g. { berries: 2, leaves: 1 }.
   * @param {Record<string, number>} yieldMap
   */
  addBundle(yieldMap = {}) {
    const added = {};
    for (const [type, amount] of Object.entries(yieldMap)) {
      const qty = Math.max(0, Math.floor(amount));
      if (qty > 0) {
        this.addResource(type, qty);
        added[type] = qty;
      }
    }
    return added;
  }

  /**
   * Returns current count of a resource type.
   * @param {string} type
   */
  getCount(type) {
    return this.resources[type] ?? 0;
  }
}
