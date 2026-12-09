import { GAME_CONFIG } from '../config/gameConfig.js';

/**
 * Manages collected resources, crafted materials, tool slots, upgrades, and durability.
 */
export class InventorySystem {
  /**
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   * @param {Array<object>} [tools]
   */
  constructor(events = null, tools = GAME_CONFIG.tools) {
    this.events = events;
    this.tools = tools.map((t) => ({
      ...t,
      capabilities: [...(t.capabilities ?? [t.id])],
      unlocked: t.unlocked ?? true,
      tier: t.tier ?? 1,
      maxDurability: t.maxDurability ?? Infinity,
      durability: t.durability ?? (t.maxDurability ?? Infinity),
    }));
    this.equippedIndex = 0;

    this.resources = {
      wood: 0,
      stone: 0,
      leaves: 0,
      berries: 0,
      fiber: 0,
      water: 0,
      wooden_planks: 0,
      rope: 0,
    };
  }

  /**
   * Currently equipped tool descriptor.
   */
  get equippedTool() {
    return this.tools[this.equippedIndex] ?? this.tools[0];
  }

  /**
   * Finds a tool object by id.
   * @param {string} id
   */
  getTool(id) {
    return this.tools.find((t) => t.id === id) ?? null;
  }

  /**
   * Equips an unlocked tool by slot index or tool id.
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

    if (nextIndex === -1) return this.equippedTool;
    if (!this.tools[nextIndex].unlocked) return this.equippedTool;
    if (nextIndex === this.equippedIndex) return this.equippedTool;

    this.equippedIndex = nextIndex;
    this.events?.emit('inventory:toolChanged', { tool: this.equippedTool });
    return this.equippedTool;
  }

  /**
   * Unlocks or upgrades a tool slot and restores its durability.
   * @param {string} id
   * @param {object} [updates]
   */
  unlockOrUpgradeTool(id, updates = {}) {
    const idx = this.tools.findIndex((t) => t.id === id);
    if (idx === -1) return null;

    const tool = this.tools[idx];
    Object.assign(tool, updates, { unlocked: true });
    tool.durability = tool.maxDurability;
    this.equippedIndex = idx;
    this.events?.emit('inventory:toolChanged', { tool });
    return tool;
  }

  /**
   * Restores durability on all unlocked finite-durability tools.
   * @returns {number} Count of tools serviced.
   */
  repairAllTools() {
    let repaired = 0;
    for (const tool of this.tools) {
      if (tool.unlocked && Number.isFinite(tool.maxDurability)) {
        tool.durability = tool.maxDurability;
        repaired += 1;
      }
    }
    this.events?.emit('inventory:toolsRepaired', { repaired });
    return repaired;
  }

  /**
   * Reduces durability of the currently equipped tool when used.
   * @param {number} [amount=10]
   */
  damageEquippedTool(amount = 10) {
    const tool = this.equippedTool;
    if (!tool || !Number.isFinite(tool.maxDurability)) return Infinity;
    tool.durability = Math.max(0, tool.durability - amount);
    this.events?.emit('inventory:toolDamaged', { tool });
    return tool.durability;
  }

  /**
   * Checks whether the currently equipped tool satisfies a required capability and is unbroken.
   * @param {string | null | undefined} requiredCapability
   */
  hasRequiredTool(requiredCapability) {
    if (!requiredCapability) return true;
    const tool = this.equippedTool;
    if (!tool || !tool.unlocked) return false;
    const supports =
      tool.id === requiredCapability ||
      (Array.isArray(tool.capabilities) && tool.capabilities.includes(requiredCapability));
    return supports && tool.durability > 0;
  }

  /**
   * Returns true if the equipped tool supports the capability but is broken (0 durability).
   * @param {string | null | undefined} requiredCapability
   */
  isMatchingToolBroken(requiredCapability) {
    if (!requiredCapability) return false;
    const tool = this.equippedTool;
    if (!tool || !tool.unlocked) return false;
    const supports =
      tool.id === requiredCapability ||
      (Array.isArray(tool.capabilities) && tool.capabilities.includes(requiredCapability));
    return supports && tool.durability <= 0;
  }

  /**
   * Checks whether the inventory contains at least all quantities in requirementMap.
   * @param {Record<string, number>} requirementMap
   */
  hasResources(requirementMap = {}) {
    for (const [type, needed] of Object.entries(requirementMap)) {
      if (this.getCount(type) < needed) {
        return false;
      }
    }
    return true;
  }

  /**
   * Atomically deducts all resources in costMap after verifying availability.
   * Returns true if deducted, false if insufficient (leaving inventory unchanged).
   * @param {Record<string, number>} costMap
   */
  consumeBundle(costMap = {}) {
    if (!this.hasResources(costMap)) {
      return false;
    }
    for (const [type, cost] of Object.entries(costMap)) {
      const qty = Math.max(0, Math.floor(cost));
      if (qty > 0) {
        this.resources[type] -= qty;
      }
    }
    this.events?.emit('inventory:resourcesConsumed', { cost: { ...costMap } });
    return true;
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
