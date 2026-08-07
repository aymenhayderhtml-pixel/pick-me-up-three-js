import enemiesData from '@/data/enemies/enemies.json';
import { logger } from '@/utils/logger.js';

export class EnemySystem {
  constructor() {
    this.enemiesMap = new Map();
    enemiesData.forEach(e => this.enemiesMap.set(e.id, Object.freeze(e)));
    logger.info('EnemySystem initialized with enemy definitions.');
  }

  getDefinition(enemyId) {
    return this.enemiesMap.get(enemyId) || null;
  }

  listDefinitions() {
    return Array.from(this.enemiesMap.values());
  }

  composeWave(tier = 1) {
    let enemyIds = [];
    if (tier === 1) {
      enemyIds = ['enemy.hollow_lurker', 'enemy.hollow_lurker', 'enemy.hollow_shell', 'enemy.threadworm'];
    } else if (tier === 2) {
      enemyIds = ['enemy.unmade_chanter', 'enemy.unmade_chanter', 'enemy.echo_corruptor', 'enemy.hollow_lurker', 'enemy.hollow_lurker'];
    } else {
      enemyIds = ['enemy.tide_colossus', 'enemy.unmade_chanter', 'enemy.hollow_shell', 'enemy.hollow_shell'];
    }

    return enemyIds.map((id, idx) => {
      const def = this.getDefinition(id);
      return {
        unitId: `enemy_unit_${tier}_${idx + 1}`,
        definition: def,
        tier
      };
    });
  }
}
