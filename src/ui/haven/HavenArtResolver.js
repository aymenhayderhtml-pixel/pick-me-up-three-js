import { logger } from '@/utils/logger.js';

let hasWarnedEvolution = false;

/**
 * Resets the single dev warning flag (useful for testing).
 */
export function resetEvolutionWarningFlag() {
  hasWarnedEvolution = false;
}

/**
 * Helper to check if an image path resolves and loads cleanly.
 * @param {string} url
 * @param {number} timeoutMs
 * @returns {Promise<boolean>}
 */
function checkImageExists(url, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
    }, timeoutMs);

    img.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(true);
      }
    };

    img.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(false);
      }
    };

    img.src = url;
  });
}

/**
 * Resolves the appropriate Haven key art based on the fallback chain:
 * 1. haven-map-t3..t0 (by current tier) -> artGen: 'v9'
 * 2. haven-map.jpg (legacy floor) -> artGen: 'v8'
 * 3. Degraded dark mode (last resort only) -> artGen: null, degraded: true
 *
 * @param {number} currentTier (0..3)
 * @returns {Promise<{ src: string|null, artGen: 'v9'|'v8'|null, degraded: boolean, tier: number|null }>}
 */
export async function resolveHavenArt(currentTier = 0) {
  const clampedTier = Math.max(0, Math.min(3, currentTier));

  // 1. Try candidate tier arts starting from currentTier down to t0
  const candidateTiers = [clampedTier];
  for (let t = 3; t >= 0; t--) {
    if (!candidateTiers.includes(t)) {
      candidateTiers.push(t);
    }
  }

  for (const t of candidateTiers) {
    const tierUrl = `/art/haven-map-t${t}.jpg`;
    const exists = await checkImageExists(tierUrl);
    if (exists) {
      return {
        src: tierUrl,
        artGen: 'v9',
        degraded: false,
        tier: t
      };
    }
  }

  // 2. Check legacy floor (haven-map.jpg)
  const legacyUrl = '/art/haven-map.jpg';
  const legacyExists = await checkImageExists(legacyUrl);

  if (legacyExists) {
    if (!hasWarnedEvolution) {
      logger.warn('evolution art not installed');
      hasWarnedEvolution = true;
    }
    return {
      src: legacyUrl,
      artGen: 'v8',
      degraded: false,
      tier: null
    };
  }

  // 3. Degraded dark mode (last resort only)
  return {
    src: null,
    artGen: null,
    degraded: true,
    tier: null
  };
}
