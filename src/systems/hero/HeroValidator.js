import rarities from '@/data/rarities.json';
import factions from '@/data/factions.json';
import roles from '@/data/roles.json';
import skills from '@/data/skills.json';
import heroes from '@/data/heroes/heroes.json';

export class HeroValidator {
  static validate() {
    const violations = [];

    const rarityIds = new Set(rarities.map(r => r.id));
    const factionIds = new Set(factions.map(f => f.id));
    const roleIds = new Set(roles.map(r => r.id));
    const skillIds = new Set(skills.map(s => s.id));
    const heroIds = new Set();

    // 1. Validate Rarities
    rarities.forEach((r, idx) => {
      if (!r.id) violations.push(`rarities.json[${idx}]: missing 'id' field.`);
      if (!r.levelCap || r.levelCap <= 0) violations.push(`rarities.json[${r.id || idx}]: invalid 'levelCap'.`);
    });

    // 2. Validate Skills
    skills.forEach((s, idx) => {
      if (!s.id) violations.push(`skills.json[${idx}]: missing 'id' field.`);
      if (!s.name) violations.push(`skills.json[${s.id || idx}]: missing 'name'.`);
    });

    // 3. Validate Heroes
    heroes.forEach((h, idx) => {
      const hId = h.id || `index_${idx}`;

      if (!h.id) violations.push(`heroes.json[${idx}]: missing 'id' field.`);
      if (heroIds.has(h.id)) violations.push(`heroes.json[${hId}]: duplicate hero ID.`);
      heroIds.add(h.id);

      if (!h.name) violations.push(`heroes.json[${hId}]: missing 'name'.`);
      if (!rarityIds.has(h.rarity)) violations.push(`heroes.json[${hId}]: unknown rarity '${h.rarity}'.`);
      if (!factionIds.has(h.faction)) violations.push(`heroes.json[${hId}]: unknown faction '${h.faction}'.`);
      if (!roleIds.has(h.role)) violations.push(`heroes.json[${hId}]: unknown role '${h.role}'.`);

      if (!h.baseStats || typeof h.baseStats.hp !== 'number' || typeof h.baseStats.atk !== 'number') {
        violations.push(`heroes.json[${hId}]: invalid 'baseStats'.`);
      }

      if (!h.growthStats || typeof h.growthStats.hp !== 'number' || typeof h.growthStats.atk !== 'number') {
        violations.push(`heroes.json[${hId}]: invalid 'growthStats'.`);
      }

      if (!Array.isArray(h.skillIds) || h.skillIds.length === 0) {
        violations.push(`heroes.json[${hId}]: 'skillIds' must be a non-empty array.`);
      } else {
        h.skillIds.forEach(sId => {
          if (!skillIds.has(sId)) {
            violations.push(`heroes.json[${hId}]: references unknown skill '${sId}'.`);
          }
        });
      }
    });

    return violations;
  }
}
