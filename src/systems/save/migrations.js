/**
 * Save migration registry. v1 → v2 backfills fields added after launch:
 * equipment qualityTier, settings.hollowDeathMode.
 */
export const LATEST_SCHEMA = 2;

export function migrateSaveFile(saveFile) {
  if (!saveFile || typeof saveFile !== 'object') return saveFile;
  let version = saveFile.schemaVersion || 1;
  if (version === 1) {
    const s = saveFile.slices || {};
    if (s.inventory && Array.isArray(s.inventory.equipmentInstances)) {
      s.inventory.equipmentInstances = s.inventory.equipmentInstances.map(i =>
        (i && i.qualityTier === undefined) ? { ...i, qualityTier: 1 } : i);
    }
    if (s.settings && s.settings.hollowDeathMode === undefined) {
      s.settings.hollowDeathMode = 'off';
    }
    saveFile.schemaVersion = 2;
    version = 2;
  }
  return saveFile;
}
