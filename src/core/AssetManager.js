import { logger } from '@/utils/logger.js';

const probeCache = new Map();

/**
 * AssetManager — Promise-based loader registry (M4).
 * Probes for optional drop-in assets and lazy-loads GLTF models.
 * GLTFLoader is dynamically imported ONLY when a model actually exists,
 * keeping the vendor chunk split intact for asset-free installs.
 */
export class AssetManager {
  constructor() {
    this.cache = new Map(); // url -> Promise<GLTF>
  }

  /** HEAD-style probe via Image-free fetch of binary (cached). */
  static probe(url, timeoutMs = 1200) {
    if (probeCache.has(url)) return Promise.resolve(probeCache.get(url));
    return new Promise((resolve) => {
      const timer = setTimeout(() => { probeCache.set(url, false); resolve(false); }, timeoutMs);
      fetch(url, { method: 'HEAD' })
        .then(res => {
          clearTimeout(timer);
          const ok = res && res.ok;
          probeCache.set(url, ok);
          resolve(ok);
        })
        .catch(() => { clearTimeout(timer); probeCache.set(url, false); resolve(false); });
    });
  }

  async getGLTF(url) {
    if (this.cache.has(url)) return this.cache.get(url);
    const p = (async () => {
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const loader = new GLTFLoader();
      return new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
    })();
    this.cache.set(url, p);
    return p;
  }

  /** Returns parsed GLTF for /models/heroes/{key}.glb or null when absent. */
  async tryHeroModel(heroKey) {
    const url = `/models/heroes/${heroKey}.glb`;
    const exists = await AssetManager.probe(url);
    if (!exists) return null;
    try {
      return await this.getGLTF(url);
    } catch (err) {
      logger.warn(`AssetManager: Failed to parse [${url}]. Falling back to procedural.`, err);
      return null;
    }
  }
}

export const assetManager = new AssetManager();
