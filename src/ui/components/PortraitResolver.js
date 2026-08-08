import { logger } from '@/utils/logger.js';

/**
 * PortraitResolver — M3 Art Pipeline integration layer.
 *
 * Progressive enhancement over PortraitForge: probes for real painted art
 * in /art/ and swaps it in when present; silently falls back to procedural
 * portraits when absent. All probe results are cached (no repeat 404s).
 *
 * Expected art layout (drop files in to activate):
 *   /art/heroes/{heroId}/portrait_256.webp | .jpg
 *   /art/heroes/{heroId}/splash_1024.webp  | .jpg
 *   /art/regions/{regionKey}.webp | .jpg
 */
const probeCache = new Map(); // url -> boolean

function probe(url, timeoutMs = 1500) {
  if (probeCache.has(url)) return Promise.resolve(probeCache.get(url));
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => { probeCache.set(url, false); resolve(false); }, timeoutMs);
    img.onload = () => { clearTimeout(timer); probeCache.set(url, true); resolve(true); };
    img.onerror = () => { clearTimeout(timer); probeCache.set(url, false); resolve(false); };
    img.src = url;
  });
}

export class PortraitResolver {
  static _heroKey(heroDef) {
    return (heroDef.id || '').replace('hero.', '');
  }

  static portraitCandidates(heroDef) {
    const k = this._heroKey(heroDef);
    return [
      `/art/heroes/${k}/portrait_256.webp`,
      `/art/heroes/${k}/portrait_256.jpg`,
      `/art/heroes/${k}/portrait_256.png`
    ];
  }

  static splashCandidates(heroDef) {
    const k = this._heroKey(heroDef);
    return [
      `/art/heroes/${k}/splash_1024.webp`,
      `/art/heroes/${k}/splash_1024.jpg`,
      `/art/heroes/${k}/splash_1024.png`
    ];
  }

  static async resolveFirst(candidates) {
    for (const url of candidates) {
      if (await probe(url)) return url;
    }
    return null;
  }

  /** Swaps an <img> (currently procedural) to real art when available. */
  static upgrade(imgEl, heroDef) {
    if (!imgEl || !heroDef || !heroDef.id) return;
    this.resolveFirst(this.portraitCandidates(heroDef)).then(url => {
      if (url && imgEl.isConnected) imgEl.src = url;
    });
  }

  /** Sets background-image on a host element when real art exists. */
  static upgradeBackground(hostEl, heroDef, kind = 'splash') {
    if (!hostEl || !heroDef || !heroDef.id) return;
    const cands = kind === 'splash' ? this.splashCandidates(heroDef) : this.portraitCandidates(heroDef);
    this.resolveFirst(cands).then(url => {
      if (url && hostEl.isConnected) hostEl.style.backgroundImage = `url('${url}')`;
    });
  }

  /** Replaces a procedural canvas host's content with a real art <img>. */
  static swapHostWithArt(hostEl, heroDef, className = 'card-portrait-img-real') {
    if (!hostEl || !heroDef || !heroDef.id) return;
    this.resolveFirst(this.portraitCandidates(heroDef)).then(url => {
      if (!url || !hostEl.isConnected) return;
      hostEl.innerHTML = `<img class="${className}" src="${url}" alt="${heroDef.name || ''}" />`;
    });
  }

  /** Region splash art for mission modals / campaign nodes. */
  static async resolveRegionSplash(regionId) {
    const key = (regionId || '').replace('region.', '');
    if (!key) return null;
    return this.resolveFirst([
      `/art/regions/${key}.webp`,
      `/art/regions/${key}.jpg`,
      `/art/regions/${key}.png`
    ]);
  }
}
