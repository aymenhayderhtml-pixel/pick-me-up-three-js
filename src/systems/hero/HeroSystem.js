import rarities from '@/data/rarities.json';
import factions from '@/data/factions.json';
import roles from '@/data/roles.json';
import skills from '@/data/skills.json';
import heroes from '@/data/heroes/heroes.json';
import { HeroValidator } from './HeroValidator.js';
import { logger } from '@/utils/logger.js';

export class HeroSystem {
  constructor() {
    this.heroesMap = new Map();
    this.raritiesMap = new Map();
    this.factionsMap = new Map();
    this.rolesMap = new Map();
    this.skillsMap = new Map();
    this.initialized = false;
  }

  initialize() {
    const violations = HeroValidator.validate();
    if (violations.length > 0) {
      logger.error(`HeroSystem initialization failed with ${violations.length} data violations:`, violations);
      return { success: false, violations };
    }

    rarities.forEach(r => this.raritiesMap.set(r.id, Object.freeze(r)));
    factions.forEach(f => this.factionsMap.set(f.id, Object.freeze(f)));
    roles.forEach(r => this.rolesMap.set(r.id, Object.freeze(r)));
    skills.forEach(s => this.skillsMap.set(s.id, Object.freeze(s)));
    heroes.forEach(h => this.heroesMap.set(h.id, Object.freeze(h)));

    this.initialized = true;
    logger.info(`HeroSystem initialized with ${this.heroesMap.size} hero definitions.`);
    return { success: true, violations: [] };
  }

  getDefinition(id) {
    return this.heroesMap.get(id) || null;
  }

  listDefinitions() {
    return Array.from(this.heroesMap.values());
  }

  getRarity(id) {
    return this.raritiesMap.get(id) || null;
  }

  getFaction(id) {
    return this.factionsMap.get(id) || null;
  }

  getRole(id) {
    return this.rolesMap.get(id) || null;
  }

  getSkill(id) {
    return this.skillsMap.get(id) || null;
  }
}
