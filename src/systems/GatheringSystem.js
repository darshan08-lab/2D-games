import { GAME_CONFIG } from '../config/gameConfig.js';

/**
 * Coordinates resource gathering progress, tool validation, particle bursts,
 * floating collection feedback popups, and node respawn updates.
 */
export class GatheringSystem {
  /**
   * @param {import('./InventorySystem.js').InventorySystem} inventory
   * @param {import('./EventBus.js').EventBus | null} [events=null]
   */
  constructor(inventory, events = null, options = {}) {
    this.inventory = inventory;
    this.events = events;
    this.yieldMultiplier = options.yieldMultiplier ?? 1;
    this.respawnMultiplier = options.respawnMultiplier ?? 1;

    this.activeTask = null;
    this.popups = [];
    this.particles = [];
    this._registeredNodes = [];
  }

  /**
   * Updates difficulty scaling multipliers for yields and respawn durations.
   */
  setDifficultyScaling(yieldMultiplier = 1, respawnMultiplier = 1) {
    this.yieldMultiplier = yieldMultiplier;
    this.respawnMultiplier = respawnMultiplier;
    for (const node of this._registeredNodes) {
      if (typeof node.respawnDuration === 'number') {
        node._baseRespawnDuration ??= node.respawnDuration;
        node.respawnDuration = Math.max(2, node._baseRespawnDuration * this.respawnMultiplier);
      }
    }
  }

  /**
   * Registers resource nodes managed for respawning.
   * @param {Array<object>} nodes
   */
  setNodes(nodes) {
    this._registeredNodes = nodes ?? [];
    this.setDifficultyScaling(this.yieldMultiplier, this.respawnMultiplier);
  }

  /**
   * Checks whether a node can currently be gathered by the player.
   * @param {object} node
   * @returns {{ ok: boolean, reason?: string }}
   */
  canGather(node) {
    if (!node || !node.isResourceNode) {
      return { ok: false, reason: 'not-resource' };
    }
    if (node.depleted) {
      return { ok: false, reason: 'depleted' };
    }
    if (
      typeof this.inventory.isMatchingToolBroken === 'function' &&
      this.inventory.isMatchingToolBroken(node.requiredTool)
    ) {
      return {
        ok: false,
        reason: 'tool-broken',
        requiredToolName: 'Repair Tools [C]',
      };
    }
    if (!this.inventory.hasRequiredTool(node.requiredTool)) {
      const toolMeta = this.inventory.tools.find(
        (t) =>
          t.unlocked &&
          (t.id === node.requiredTool || t.capabilities?.includes(node.requiredTool))
      );
      return {
        ok: false,
        reason: 'missing-tool',
        requiredToolName: toolMeta ? `${toolMeta.name} [${toolMeta.key}]` : node.requiredTool,
      };
    }
    return { ok: true };
  }

  /**
   * Attempts to begin gathering from a resource node for a survivor.
   * @param {import('../entities/Survivor.js').Survivor} player
   * @param {object} node
   */
  tryStartGather(player, node) {
    if (!player || !node) return false;
    if (this.activeTask && this.activeTask.node === node) return true;

    const check = this.canGather(node);
    if (!check.ok) {
      if (check.reason === 'tool-broken') {
        this.spawnPopup(node.x, node.y - 36, 'Tool Broken! Repair [C]', '#e56b6f');
      } else if (check.reason === 'missing-tool') {
        this.spawnPopup(node.x, node.y - 36, `Need ${check.requiredToolName}`, '#e56b6f');
      } else if (check.reason === 'depleted') {
        const secs = Math.ceil(node.respawnTimer ?? 0);
        this.spawnPopup(node.x, node.y - 36, `Regrowing (${secs}s)`, '#8ea5c0');
      }
      return false;
    }

    const tool = this.inventory.equippedTool;
    let duration = node.gatherDuration ?? 0.65;
    if (node.gatherAction === 'chop' && tool?.chopSpeedMultiplier) {
      duration /= tool.chopSpeedMultiplier;
    } else if (node.gatherAction === 'mine' && tool?.mineSpeedMultiplier) {
      duration /= tool.mineSpeedMultiplier;
    }

    this.activeTask = {
      player,
      node,
      elapsed: 0,
      duration,
      actionType: node.gatherAction ?? 'forage',
    };

    player.startGatherAnimation(node, this.activeTask.actionType, duration);
    this.spawnBurst(node.x, node.y, node.burstColor ?? '#9fb0c2', 5);
    return true;
  }

  /**
   * Cancels any in-progress gathering action (e.g. if the player walks out of range).
   */
  cancelActiveTask() {
    if (!this.activeTask) return;
    this.activeTask.player.stopGatherAnimation();
    this.activeTask = null;
  }

  /**
   * Advances active gathering task, node respawns, floating popups, and burst particles.
   * @param {number} dt
   * @param {object} [context]
   */
  update(dt, context = {}) {
    for (const node of this._registeredNodes) {
      if (typeof node.updateResourceState === 'function') {
        node.updateResourceState(dt);
      }
    }

    if (this.activeTask) {
      const { player, node } = this.activeTask;
      const maxRange = (player.interactionRange ?? 76) + (node.interactRadius ?? 0) + 14;
      const dist = Math.hypot(node.x - player.x, node.y - player.y);

      if (node.depleted || dist > maxRange || player.isMoving) {
        this.cancelActiveTask();
      } else {
        this.activeTask.elapsed += dt;
        if (this.activeTask.elapsed >= this.activeTask.duration) {
          this._completeGather(this.activeTask, context);
          this.activeTask = null;
        }
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i -= 1) {
      const p = this.popups[i];
      p.life -= dt;
      p.y += p.vy * dt;
      if (p.life <= 0) {
        this.popups.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.92;
      pt.vy *= 0.92;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }

  /**
   * Spawns a floating world-space text popup.
   */
  spawnPopup(x, y, text, color = '#eaf2fb') {
    this.popups.push({
      x,
      y,
      vy: -32,
      text,
      color,
      life: 1.35,
      maxLife: 1.35,
    });
  }

  /**
   * Spawns gathering impact chips / droplets / leaves.
   */
  spawnBurst(x, y, color = '#c98b55', count = 8) {
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const speed = 45 + Math.random() * 85;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: 2 + Math.random() * 2.4,
        color,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
      });
    }
  }

  /**
   * Renders world-space gathering particles, progress arc, and floating popups.
   * @param {CanvasRenderingContext2D} ctx
   */
  renderWorldFeedback(ctx) {
    ctx.save();

    // Burst particles
    for (const pt of this.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Active gathering progress bar above target
    if (this.activeTask) {
      const { node, elapsed, duration } = this.activeTask;
      const pct = Math.min(1, elapsed / Math.max(0.01, duration));
      const barW = 58;
      const bx = node.x - barW / 2;
      const by = node.y - 44;

      ctx.fillStyle = 'rgba(6, 10, 18, 0.88)';
      ctx.strokeStyle = 'rgba(110, 198, 255, 0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, barW, 8, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#5cd69c';
      ctx.beginPath();
      ctx.roundRect(bx + 1, by + 1, Math.max(0, (barW - 2) * pct), 6, 2);
      ctx.fill();
    }

    // Floating collection popups
    ctx.textAlign = 'center';
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    for (const p of this.popups) {
      const alpha = Math.min(1, p.life / (p.maxLife * 0.45));
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = 'rgba(6, 10, 18, 0.75)';
      ctx.fillText(p.text, p.x + 1, p.y + 1);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }

    ctx.restore();
  }

  _completeGather(task, context) {
    const { player, node } = task;
    player.stopGatherAnimation();

    const tool = this.inventory.equippedTool;
    const yielded = typeof node.harvest === 'function' ? node.harvest() : {};

    if (this.yieldMultiplier !== 1) {
      for (const key of Object.keys(yielded)) {
        yielded[key] = Math.max(1, Math.round(yielded[key] * this.yieldMultiplier));
      }
    }

    // Apply crafted tool bonus yield (e.g. Wooden Axe +1 Wood, Stone Hammer +1 Stone)
    if (node.requiredTool && tool?.bonusYield) {
      const primaryKey = Object.keys(yielded)[0];
      if (primaryKey) {
        yielded[primaryKey] = (yielded[primaryKey] ?? 0) + tool.bonusYield;
      }
    }

    const added = this.inventory.addBundle(yielded);

    if (node.requiredTool && typeof this.inventory.damageEquippedTool === 'function') {
      this.inventory.damageEquippedTool(10);
    }

    this.spawnBurst(node.x, node.y, node.burstColor ?? '#eaf2fb', 10);

    if (task.actionType === 'chop' || task.actionType === 'mine') {
      context.camera?.shake(3.5, 0.14);
    }

    const entries = Object.entries(added);
    entries.forEach(([type, qty], idx) => {
      const meta = GAME_CONFIG.resourceMeta[type] ?? { label: type, color: '#eaf2fb' };
      this.spawnPopup(
        node.x,
        node.y - 28 - idx * 18,
        `+${qty} ${meta.label}`,
        meta.color
      );
    });

    this.events?.emit('resource:gathered', {
      nodeId: node.id,
      nodeTags: node.tags ? [...node.tags] : [],
      yielded: added,
      resources: { ...this.inventory.resources },
    });
  }
}
