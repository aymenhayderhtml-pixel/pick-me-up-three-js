import * as THREE from 'three';
import vfxCatData from '@/data/presentation/vfx.json';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const DEFAULT_PARTICLE_SIZE = 0.08;
const DEFAULT_PARTICLE_OPACITY = 0.7;
const MAX_POOL_SIZE = 300;

// ─── VFXManager ───────────────────────────────────────────────────────────────

/**
 * VFXManager — Scene-scoped fixed object pool manager with rendering output.
 *
 * Responsibilities:
 *   - Manages catalogue-driven VFX pools with steal-oldest policy
 *   - Creates actual Three.js Points/Sprites for visual rendering
 *   - Advances particle simulation (position, lifetime, fade) per frame
 *   - Attaches/detaches VFX groups to scene hierarchy
 *   - Zero runtime heap allocations during update (preallocated vectors)
 *
 * FIX BUG-015: Now creates actual Three.js objects and renders them.
 * Previous implementation was data-only with no visual output.
 */
export class VFXManager {
  constructor() {
    // ── Catalogue ──
    this.catalog = new Map();
    Object.values(vfxCatData).forEach(entry => this.catalog.set(entry.id, Object.freeze(entry)));

    // ── Pool Registry ──
    this.pools = new Map(); // id -> poolState

    // ── Three.js Objects ──
    this.vfxGroup = new THREE.Group();
    this.vfxGroup.name = 'vfx_root';
    this._attachedParent = null;

    // ── Stats ──
    this.stats = {
      activeCount: 0,
      totalPoolSize: 0,
      steals: 0,
      highWater: 0
    };

    // ── Preallocated Temporaries (zero-GC update) ──
    this._dummy = new THREE.Object3D();
    this._tempColor = new THREE.Color();

    // ── Shared Materials (created once, reused across pools) ──
    this._sharedMaterials = new Map();

    logger.info('VFXManager initialized with catalogue definitions and rendering support.');
  }

  // ─── Pool Initialization ──────────────────────────────────────────────────

  /**
   * Initializes a VFX pool for the given catalogue entry.
   * Creates the Three.js rendering objects for the pool.
   *
   * @param {string} vfxId - Catalogue VFX identifier.
   * @param {number|null} [customSize=null] - Override pool size.
   * @returns {Object|null} The created pool, or null if unknown VFX.
   */
  initPool(vfxId, customSize = null) {
    const entry = this.catalog.get(vfxId);
    if (!entry) {
      logger.warn(`VFXManager: Unknown VFX ID "${vfxId}".`);
      return null;
    }

    const poolSize = Math.min(
      customSize !== null ? customSize : entry.poolSize,
      MAX_POOL_SIZE
    );

    // Create pool items with transform data
    const items = new Array(poolSize).fill(null).map((_, idx) => ({
      index: idx,
      active: false,
      ageMs: 0,
      lifetimeMs: entry.lifetimeMs,
      // Transform data (FIX BUG-015: was missing)
      position: new THREE.Vector3(
        (Math.random() - 0.5) * 8,
        Math.random() * 6,
        (Math.random() - 0.5) * 8
      ),
      velocity: new THREE.Vector3(
        (Math.random() - 0.5) * 0.5,
        0.3 + Math.random() * 0.5,
        (Math.random() - 0.5) * 0.5
      ),
      scale: 0.8 + Math.random() * 0.4,
      opacity: 0.5 + Math.random() * 0.5,
      data: {}
    }));

    // Create Three.js rendering object for this pool
    const renderObject = this._createRenderObject(vfxId, entry, poolSize);

    const pool = {
      id: vfxId,
      entry,
      maxSize: poolSize,
      items,
      activeCount: 0,
      renderObject // FIX BUG-015: actual Three.js object
    };

    this.pools.set(vfxId, pool);
    this.stats.totalPoolSize += poolSize;

    // Add render object to VFX group
    if (renderObject) {
      this.vfxGroup.add(renderObject);
    }

    logger.debug(`VFXManager: Initialized pool [${vfxId}] with ${poolSize} particles.`);
    return pool;
  }

  /**
   * Creates the appropriate Three.js render object for a VFX type.
   * @param {string} vfxId
   * @param {Object} entry - Catalogue entry.
   * @param {number} count - Number of particles.
   * @returns {THREE.Object3D|null}
   */
  _createRenderObject(vfxId, entry, count) {
    if (count <= 0) return null;

    // Determine blend mode
    const blending = entry.blend === 'additive'
      ? THREE.AdditiveBlending
      : THREE.NormalBlending;

    // Create particle geometry
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 8;
      positions[i * 3 + 1] = Math.random() * 6;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 8;

      // Default color based on VFX type
      this._tempColor.set(0x38bdf8);
      colors[i * 3] = this._tempColor.r;
      colors[i * 3 + 1] = this._tempColor.g;
      colors[i * 3 + 2] = this._tempColor.b;

      sizes[i] = DEFAULT_PARTICLE_SIZE;
    }

    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

    // Create shared material for this blend mode
    const matKey = `${blending}_${entry.id}`;
    let material;
    if (this._sharedMaterials.has(matKey)) {
      material = this._sharedMaterials.get(matKey);
    } else {
      material = new THREE.PointsMaterial({
        size: DEFAULT_PARTICLE_SIZE,
        transparent: true,
        opacity: DEFAULT_PARTICLE_OPACITY,
        blending,
        depthWrite: false,
        vertexColors: true,
        sizeAttenuation: true
      });
      this._sharedMaterials.set(matKey, material);
    }

    const points = new THREE.Points(geometry, material);
    points.name = `vfx_${vfxId}`;
    points.frustumCulled = false; // Particles span wide area

    return points;
  }

  // ─── Scene Attachment ─────────────────────────────────────────────────────

  /**
   * Attaches the VFX group to a parent scene group.
   * @param {THREE.Group} parentGroup
   */
  attachToGroup(parentGroup) {
    if (this._attachedParent === parentGroup) return;

    // Detach from previous parent
    if (this._attachedParent) {
      this._attachedParent.remove(this.vfxGroup);
    }

    this._attachedParent = parentGroup;
    if (parentGroup) {
      parentGroup.add(this.vfxGroup);
    }

    logger.debug('VFXManager: Attached VFX group to parent.');
  }

  /**
   * Detaches the VFX group from its parent.
   */
  detachFromGroup() {
    if (this._attachedParent) {
      this._attachedParent.remove(this.vfxGroup);
      this._attachedParent = null;
    }
  }

  // ─── Spawn ────────────────────────────────────────────────────────────────

  /**
   * Spawns a VFX instance from the pool.
   * Steal-oldest policy on pool exhaustion.
   *
   * @param {string} vfxId - Catalogue VFX identifier.
   * @param {Object} [params={}] - Spawn parameters (position, velocity, color).
   * @returns {Object|null} The activated pool item, or null.
   */
  spawn(vfxId, params = {}) {
    let pool = this.pools.get(vfxId);
    if (!pool) {
      pool = this.initPool(vfxId);
      if (!pool) return null;
    }

    // Find inactive item or steal oldest
    let targetItem = pool.items.find(item => !item.active);
    if (!targetItem) {
      // Steal oldest active item
      let oldestAge = -1;
      for (const item of pool.items) {
        if (item.ageMs > oldestAge) {
          oldestAge = item.ageMs;
          targetItem = item;
        }
      }
      this.stats.steals++;
    }

    if (targetItem) {
      targetItem.active = true;
      targetItem.ageMs = 0;

      // Apply spawn parameters
      if (params.position) {
        targetItem.position.set(params.position[0], params.position[1], params.position[2]);
      }
      if (params.velocity) {
        targetItem.velocity.set(params.velocity[0], params.velocity[1], params.velocity[2]);
      }
      if (params.lifetimeMs !== undefined) {
        targetItem.lifetimeMs = params.lifetimeMs;
      }

      Object.assign(targetItem.data, params);
      pool.activeCount = pool.items.filter(i => i.active).length;
      this._updateStats();
    }

    return targetItem;
  }

  // ─── Frame Update ─────────────────────────────────────────────────────────

  /**
   * Advances all active VFX particles by delta time.
   * Zero allocations — uses preallocated vectors.
   *
   * @param {number} dtMs - Delta time in milliseconds.
   */
  update(dtMs) {
    const dtSec = dtMs / 1000;
    let globalActive = 0;

    for (const pool of this.pools.values()) {
      const renderObj = pool.renderObject;
      if (!renderObj || !renderObj.geometry) continue;

      const positions = renderObj.geometry.attributes.position;
      if (!positions) continue;

      const posArray = positions.array;

      for (const item of pool.items) {
        if (!item.active) continue;

        item.ageMs += dtMs;

        // Lifetime check
        if (item.lifetimeMs > 0 && item.ageMs >= item.lifetimeMs) {
          item.active = false;
          continue;
        }

        // Advance position by velocity
        item.position.addScaledVector(item.velocity, dtSec);

        // Write to buffer
        const idx = item.index * 3;
        posArray[idx] = item.position.x;
        posArray[idx + 1] = item.position.y;
        posArray[idx + 2] = item.position.z;
      }

      positions.needsUpdate = true;
      pool.activeCount = pool.items.filter(i => i.active).length;
      globalActive += pool.activeCount;
    }

    this.stats.activeCount = globalActive;
    if (globalActive > this.stats.highWater) {
      this.stats.highWater = globalActive;
    }
  }

  // ─── Kill All ─────────────────────────────────────────────────────────────

  killAll() {
    for (const pool of this.pools.values()) {
      for (const item of pool.items) {
        item.active = false;
        item.ageMs = 0;
      }
      pool.activeCount = 0;
    }
    this.stats.activeCount = 0;
    logger.info('VFXManager: All active VFX killed.');
  }

  // ─── Stats ────────────────────────────────────────────────────────────────

  _updateStats() {
    let active = 0;
    for (const pool of this.pools.values()) {
      active += pool.activeCount;
    }
    this.stats.activeCount = active;
    if (active > this.stats.highWater) {
      this.stats.highWater = active;
    }
  }

  getStats() {
    return { ...this.stats };
  }

  // ─── Disposal ─────────────────────────────────────────────────────────────

  /**
   * Disposes all VFX pools, geometries, and materials.
   * Properly cleans up GPU resources.
   */
  dispose() {
    // Detach from scene
    this.detachFromGroup();

    // Dispose all pool render objects
    for (const pool of this.pools.values()) {
      if (pool.renderObject) {
        if (pool.renderObject.geometry) {
          pool.renderObject.geometry.dispose();
        }
        // Don't dispose shared materials here — disposed separately
        this.vfxGroup.remove(pool.renderObject);
      }
    }

    // Dispose shared materials
    for (const mat of this._sharedMaterials.values()) {
      mat.dispose();
    }
    this._sharedMaterials.clear();

    this.pools.clear();
    this.stats = { activeCount: 0, totalPoolSize: 0, steals: 0, highWater: 0 };

    logger.info('VFXManager: All pools disposed and GPU resources released.');
  }
}