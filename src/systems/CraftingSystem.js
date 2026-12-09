import { GAME_CONFIG } from '../config/gameConfig.js';
import { CollisionSystem } from './CollisionSystem.js';
import {
  CampfireStructure,
  RainwaterCollectorStructure,
} from '../entities/CraftedStructure.js';

/**
 * Manages crafting recipes, material validation, atomic resource deduction,
 * tool upgrades/repairs, and constructed world structures.
 */
export class CraftingSystem {
  /**
   * @param {import('./InventorySystem.js').InventorySystem} inventory
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   * @param {Array<object>} [recipes]
   */
  constructor(inventory, events = null, recipes = GAME_CONFIG.recipes) {
    this.inventory = inventory;
    this.events = events;
    this.recipes = recipes;
    this.selectedIndex = 0;
    this.lastFeedback = '';
    this.lastFeedbackOk = true;
    this.craftCounts = {};
  }

  /**
   * Currently highlighted recipe in the crafting panel.
   */
  get selectedRecipe() {
    return this.recipes[this.selectedIndex] ?? this.recipes[0];
  }

  /**
   * Moves selection cursor safely.
   * @param {number} index
   */
  selectRecipe(index) {
    if (index >= 0 && index < this.recipes.length) {
      this.selectedIndex = index;
    }
    return this.selectedRecipe;
  }

  /**
   * Looks up a recipe by id.
   * @param {string} recipeId
   */
  getRecipe(recipeId) {
    return this.recipes.find((r) => r.id === recipeId) ?? null;
  }

  /**
   * Returns a map of missing material quantities for a recipe.
   * @param {string} recipeId
   * @returns {Record<string, number>}
   */
  getMissingMaterials(recipeId) {
    const recipe = this.getRecipe(recipeId);
    if (!recipe) return {};
    const missing = {};
    for (const [type, needed] of Object.entries(recipe.ingredients)) {
      const have = this.inventory.getCount(type);
      if (have < needed) {
        missing[type] = needed - have;
      }
    }
    return missing;
  }

  /**
   * Returns true if the inventory currently has enough materials to craft recipeId.
   * @param {string} recipeId
   */
  canCraft(recipeId) {
    const recipe = this.getRecipe(recipeId);
    if (!recipe) return false;
    return this.inventory.hasResources(recipe.ingredients);
  }

  /**
   * Attempts to craft a recipe.
   * Validates materials and preconditions first, and ONLY deducts resources on success.
   *
   * @param {string} recipeId
   * @param {object} [context]
   * @returns {{ ok: boolean, reason?: string, message: string, recipe?: object, missing?: object, created?: any }}
   */
  craft(recipeId, context = {}) {
    const recipe = this.getRecipe(recipeId);
    if (!recipe) {
      return this._fail('unknown-recipe', `Unknown recipe "${recipeId}".`);
    }

    const missing = this.getMissingMaterials(recipeId);
    if (Object.keys(missing).length > 0) {
      return this._fail(
        'insufficient-materials',
        `Missing materials for ${recipe.name}.`,
        { missing }
      );
    }

    const prepared = this._prepareOutcome(recipe, context);
    if (!prepared.ok) {
      return this._fail(prepared.reason ?? 'craft-blocked', prepared.message);
    }

    const consumed = this.inventory.consumeBundle(recipe.ingredients);
    if (!consumed) {
      return this._fail('insufficient-materials', `Missing materials for ${recipe.name}.`);
    }

    const created = prepared.commit();
    this.craftCounts[recipe.id] = (this.craftCounts[recipe.id] ?? 0) + 1;
    const message = `Crafted ${recipe.name}!`;
    this.lastFeedback = message;
    this.lastFeedbackOk = true;

    this.events?.emit('crafting:completed', {
      recipe,
      created,
      resources: { ...this.inventory.resources },
    });

    return { ok: true, recipe, created, message };
  }

  _fail(reason, message, extra = {}) {
    this.lastFeedback = message;
    this.lastFeedbackOk = false;
    return { ok: false, reason, message, ...extra };
  }

  _prepareOutcome(recipe, context) {
    switch (recipe.id) {
      case 'wooden_axe':
        return {
          ok: true,
          commit: () =>
            this.inventory.unlockOrUpgradeTool('axe', {
              name: 'Wooden Axe',
              tier: 2,
              maxDurability: 140,
              chopSpeedMultiplier: 1.45,
              bonusYield: 1,
            }),
        };

      case 'stone_hammer':
        return {
          ok: true,
          commit: () =>
            this.inventory.unlockOrUpgradeTool('stone_hammer', {
              name: 'Stone Hammer',
              tier: 2,
              maxDurability: 160,
              mineSpeedMultiplier: 1.4,
              bonusYield: 1,
              constructionBonus: true,
            }),
        };

      case 'rope':
        return {
          ok: true,
          commit: () => ({ rope: this.inventory.addResource('rope', 1) }),
        };

      case 'wooden_planks':
        return {
          ok: true,
          commit: () => ({ wooden_planks: this.inventory.addResource('wooden_planks', 2) }),
        };

      case 'repair_tools':
        return {
          ok: true,
          commit: () => ({ repaired: this.inventory.repairAllTools() }),
        };

      case 'campfire':
      case 'rainwater_collector':
        return this._prepareStructurePlacement(recipe.id, context);

      default:
        return { ok: false, reason: 'unhandled-recipe', message: `Cannot craft ${recipe.name}.` };
    }
  }

  _prepareStructurePlacement(structureType, context) {
    const pos = this._findPlacementSpot(context);
    if (!pos) {
      return {
        ok: false,
        reason: 'no-space',
        message: 'No clear ground nearby to place structure.',
      };
    }

    const hammer = this.inventory.getTool('stone_hammer');
    const reinforced = Boolean(hammer?.unlocked && hammer.durability > 0);

    return {
      ok: true,
      commit: () => {
        const structure =
          structureType === 'campfire'
            ? new CampfireStructure(pos.x, pos.y, reinforced)
            : new RainwaterCollectorStructure(pos.x, pos.y, reinforced);

        context.entities?.add(structure);
        if (Array.isArray(context.colliders) && structure.collider) {
          context.colliders.push(structure.collider);
        }
        if (Array.isArray(context.interactables)) {
          context.interactables.push(structure);
        }
        if (reinforced) {
          // Stone Hammer construction consumes minor durability when assisting build
          hammer.durability = Math.max(1, hammer.durability - 4);
        }
        return structure;
      },
    };
  }

  _findPlacementSpot(context) {
    if (context.placeAt) {
      return context.placeAt;
    }

    const player = context.player;
    if (!player) {
      return { x: 0, y: 0 };
    }

    const fx = player.facingVector?.x ?? 0;
    const fy = player.facingVector?.y ?? 1;
    const candidates = [
      [fx * 54, fy * 54],
      [54, 0],
      [-54, 0],
      [0, 54],
      [0, -54],
      [54, 54],
      [-54, 54],
    ];

    const colliders = context.colliders ?? [];
    const bounds = player.walkBounds ?? null;

    for (const [ox, oy] of candidates) {
      const cx = player.x + ox;
      const cy = player.y + oy;
      const check = CollisionSystem.resolveMovement(cx, cy, 22, colliders, bounds);
      if (!check.collided && Math.hypot(cx - player.x, cy - player.y) >= 34) {
        return { x: cx, y: cy };
      }
    }

    return null;
  }
}
