import recipesData from '@/data/forge/recipes.json';
import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';

const MAX_FORGE_LEVEL = 10;
const CRIT_PITY_LIMIT = 5;           // guaranteed Epic+ after 5 non-Epic crafts
const QUALITY_WEIGHTS = [50, 30, 14, 5, 1]; // Common..Legendary

const xpToNextLevel = (level) => level * 100;

/**
 * ForgeSystem — M6 crafting orchestrator.
 * Multi-material recipes, quality-tier RNG with crit pity,
 * forge leveling (1–10) with recipe unlocks.
 */
export class ForgeSystem {
  constructor(eventBus, stateStore, economySystem, inventorySystem, equipmentSystem) {
    this.eventBus = eventBus;
    this.economySystem = economySystem;
    this.inventorySystem = inventorySystem;
    this.equipmentSystem = equipmentSystem;
    this.recipesMap = new Map();
    recipesData.forEach(r => this.recipesMap.set(r.id, Object.freeze(r)));
    this.sliceHandle = stateStore.registerSlice('forge', {
      level: 1, xp: 0, craftCount: 0, critPity: 0
    });
    logger.info(`ForgeSystem initialized with ${this.recipesMap.size} recipes.`);
  }

  collectSaveState() { return this.sliceHandle.get(); }
  applySaveState(state) {
    if (state && typeof state === 'object') {
      this.sliceHandle.update((d) => Object.assign(d, state), 'hydrate_forge');
    }
  }

  getForge() { return this.sliceHandle.get(); }
  listRecipes() { return Array.from(this.recipesMap.values()); }
  getRecipe(id) { return this.recipesMap.get(id) || null; }

  /**
   * Checks whether a recipe can be crafted right now.
   * @returns {{ ok: boolean, levelLocked: boolean, missing: Array, alloyMissing: boolean }}
   */
  canCraft(recipe) {
    const f = this.getForge();
    const levelLocked = f.level < recipe.forgeLevelRequired;
    const missing = [];
    recipe.materials.forEach(m => {
      const owned = this.inventorySystem.getItemCount(m.itemId);
      if (owned < m.amount) missing.push({ itemId: m.itemId, owned, need: m.amount });
    });
    const alloyMissing = this.economySystem.getBalance('starforge_alloys') < recipe.alloyCost;
    return { ok: !levelLocked && missing.length === 0 && !alloyMissing, levelLocked, missing, alloyMissing };
  }

  /**
   * Executes a craft: consumes materials, rolls quality (with pity),
   * grants the relic, awards forge XP.
   */
  craft(recipeId) {
    const recipe = this.getRecipe(recipeId);
    if (!recipe) return { success: false, reason: 'unknown_recipe' };
    const check = this.canCraft(recipe);
    if (!check.ok) return { success: false, reason: 'requirements', check };

    // 1. Consume materials + alloys
    recipe.materials.forEach(m => this.inventorySystem.consumeItem(m.itemId, m.amount, 'forge_craft'));
    this.economySystem.spend('starforge_alloys', recipe.alloyCost, 'forge_craft');

    // 2. Quality roll (forge level nudges weights upward)
    const f = this.getForge();
    const weights = [...QUALITY_WEIGHTS];
    weights[3] += f.level;                    // Epic weight grows with level
    weights[4] += Math.floor(f.level / 3);    // Legendary weight grows slower
    let tier = 0;
    if (f.critPity >= CRIT_PITY_LIMIT) {
      tier = Math.random() < 0.8 ? 4 : 5;     // pity: guaranteed Epic/Legendary
    } else {
      const total = weights.reduce((a, b) => a + b, 0);
      let roll = Math.random() * total;
      for (let i = 0; i < weights.length; i++) {
        if (roll < weights[i]) { tier = i + 1; break; }
        roll -= weights[i];
      }
      tier = tier || 1;
    }

    // 3. Grant relic with quality tier
    const instance = this.equipmentSystem.grantEquipment(recipe.outputEquipmentId, 'forge_craft', { qualityTier: tier });

    // 4. Pity bookkeeping + XP + level-ups
    const newPity = tier >= 4 ? 0 : f.critPity + 1;
    let level = f.level;
    let xp = f.xp + recipe.craftXp;
    let leveled = false;
    while (level < MAX_FORGE_LEVEL && xp >= xpToNextLevel(level)) {
      xp -= xpToNextLevel(level);
      level++;
      leveled = true;
    }
    if (level >= MAX_FORGE_LEVEL) xp = 0;

    this.sliceHandle.update((d) => {
      d.critPity = newPity;
      d.xp = xp;
      d.level = level;
      d.craftCount = (d.craftCount || 0) + 1;
    }, 'forge_craft');

    const def = this.equipmentSystem.getEquipmentDef(recipe.outputEquipmentId);
    const qualityNames = ['Common', 'Fine', 'Rare', 'Epic', 'Legendary'];
    logger.info(`FORGE CRAFT: ${def ? def.name : recipe.outputEquipmentId} [${qualityNames[tier - 1]}] (Forge L${level}).`);
    this.eventBus.emit(EventNames.FORGE_CRAFTED, {
      recipeId, itemName: def ? def.name : recipe.outputEquipmentId,
      qualityTier: tier, qualityName: qualityNames[tier - 1], instance
    });
    if (leveled) this.eventBus.emit(EventNames.FORGE_LEVELED, { level });
    return { success: true, qualityTier: tier, qualityName: qualityNames[tier - 1], instance };
  }
}
