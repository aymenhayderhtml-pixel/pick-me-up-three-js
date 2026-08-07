import * as THREE from 'three';
import { BaseScene } from '@/scene/BaseScene.js';
import { SceneIds } from '@/config/SceneIds.js';
import { CameraModes } from '@/camera/CameraModes.js';
import { EventNames } from '@/config/EventNames.js';
import { VFXManager } from '@/scene/vfx/VFXManager.js';
import { MoodDirector } from '@/scene/lighting/MoodDirector.js';
import { PresentationTimings } from '@/config/PresentationTimings.js';
import { logger } from '@/utils/logger.js';

/**
 * SpireVistaScene — The Living Hub
 *
 * The default atmospheric scene displayed behind the Haven and all
 * non-battle screens. Features:
 *   - Procedural Lumen Spire architecture
 *   - Instanced floating rock fragments
 *   - Inward-flowing aether mote particles
 *   - Echo Pedestals displaying top-3 roster heroes
 *   - Interactive pickable Thread Nodes (debug/input testing)
 *   - MoodDirector-driven lighting with Veil Tide cycle
 *   - VFXManager pool integration for catalogue effects
 *
 * Draw call budget: ≤ 10 (environment + entities + effects)
 */

// ─── Constants ────────────────────────────────────────────────────────────────

const FRAGMENT_COUNT = 5;
const MOTE_COUNT_DESKTOP = 200;
const MOTE_COUNT_REDUCED = 0;
const THREAD_NODE_COUNT = 3;
const PEDESTAL_COORDS = [
  [-2.2, -1.35, 1.5],
  [2.2, -1.35, 1.5],
  [0.0, -1.35, -2.5]
];

const ROLE_COLORS = Object.freeze({
  vanguard: 0xef4444,
  strikeguard: 0xf97316,
  arcanist: 0x38bdf8,
  shadowstep: 0xa855f7,
  oracle: 0xfbbf24,
  tidechanter: 0x10b981,
  // Legacy role name mappings
  striker: 0xf97316,
  shadow: 0xa855f7,
  warden: 0x10b981,
  mystic: 0x38bdf8
});

const THREAD_NODE_DEFS = Object.freeze([
  { id: 'thread_node_1', pos: [-2.5, 0.5, 1.8], color: 0x38bdf8 },
  { id: 'thread_node_2', pos: [2.5, 1.8, 1.2], color: 0xe5b849 },
  { id: 'thread_node_3', pos: [0.0, 3.2, -2.0], color: 0xa855f7 }
]);

const FRAGMENT_TRANSFORMS = Object.freeze([
  { x: -3.2, y: 1.5, z: 1.2, rotX: 0, rotY: 0 },
  { x: 2.8, y: 2.2, z: -1.8, rotX: 1, rotY: 0.5 },
  { x: -2.0, y: 3.8, z: -2.2, rotX: 2, rotY: 1.0 },
  { x: 3.0, y: 0.8, z: 2.0, rotX: 3, rotY: 1.5 },
  { x: -1.5, y: -0.2, z: 3.0, rotX: 4, rotY: 2.0 }
]);

// ─── Scene Class ──────────────────────────────────────────────────────────────

export class SpireVistaScene extends BaseScene {
  constructor() {
    super(SceneIds.SPIRE_VISTA);

    // Architecture groups
    this.spireGroup = null;
    this.pedestalsGroup = null;

    // Instanced mesh for floating fragments
    this.fragmentsInstancedMesh = null;

    // Particle system for inflow motes
    this.inflowParticles = null;
    this.inflowMoteCount = 0;

    // Interactive thread nodes
    this.threadNodesMap = new Map();

    // Sub-systems
    this.vfxManager = new VFXManager();
    this.moodDirector = new MoodDirector();

    // Accessibility
    this.isReducedMotion = false;

    // Preallocated temporaries (zero-GC update loop)
    this._dummy = new THREE.Object3D();
    this._tempColor = new THREE.Color();

    // Bound event handlers (stable references for add/remove)
    this._onInputHover = this._onInputHover.bind(this);
    this._onInputUnhover = this._onInputUnhover.bind(this);
    this._onInputSelect = this._onInputSelect.bind(this);
    this._onRosterUpdated = this._onRosterUpdated.bind(this);

    // Track whether event listeners are currently active
    this._listenersActive = false;

    // Shared geometries (created once in onLoad, disposed in onUnload)
    this._sharedGeo = {};
    this._sharedMat = {};
  }

  // ─── Lifecycle: Load ──────────────────────────────────────────────────────

  async onLoad(context) {
    await super.onLoad(context);

    // Detect reduced motion preference
    this.isReducedMotion = typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this._createSharedAssets();
    this._buildEnvironment();
    this._buildLights();
    this._buildSpire();
    this._buildFragments();
    this._buildInflowMotes();
    this._buildPedestals(context);
    this._buildThreadNodes();

    logger.info('SpireVistaScene: Scene graph constructed successfully.');
  }

  // ─── Asset Creation ───────────────────────────────────────────────────────

  _createSharedAssets() {
    // Shared geometries for thread nodes (all same sphere)
    this._sharedGeo.threadNode = new THREE.SphereGeometry(0.28, 16, 16);
    this._sharedGeo.pedestalBase = new THREE.CylinderGeometry(0.6, 0.7, 0.2, 16);
    this._sharedGeo.pedestalRing = new THREE.TorusGeometry(0.55, 0.05, 8, 24);

    // Shared materials
    this._sharedMat.pedestalBase = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.6
    });
  }

  _buildEnvironment() {
    // Ground disc (1 draw call)
    const groundGeo = new THREE.CylinderGeometry(6, 6, 0.3, 32);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.4,
      metalness: 0.6
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.y = -1.5;
    this.groups.environment.add(ground);
  }

  _buildLights() {
    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x0f172a, 1.2);
    const keyLight = new THREE.DirectionalLight(0xf59e0b, 1.5);
    keyLight.position.set(6, 12, 4);
    const accentLight = new THREE.PointLight(0x0284c7, 0.6, 20);
    accentLight.position.set(0, 4, 0);

    this.groups.lights.add(hemiLight, keyLight, accentLight);

    // Wire to MoodDirector with fog
    const sceneFog = new THREE.FogExp2(0x121020, 0.012);
    this.moodDirector.setLights(hemiLight, keyLight, accentLight, sceneFog);
    this.moodDirector.applyProfile('hub_dusk', 0);
    this.moodDirector.startVeilTide();
  }

  _buildSpire() {
    this.spireGroup = new THREE.Group();

    // Base + Shaft
    const darkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.3,
      metalness: 0.5,
      flatShading: true
    });

    const baseGeo = new THREE.CylinderGeometry(1.2, 1.8, 2.5, 8);
    const baseMesh = new THREE.Mesh(baseGeo, darkStoneMat);
    baseMesh.position.y = -0.25;

    const shaftGeo = new THREE.CylinderGeometry(0.6, 1.0, 3.5, 8);
    const shaftMesh = new THREE.Mesh(shaftGeo, darkStoneMat);
    shaftMesh.position.y = 2.5;

    this.spireGroup.add(baseMesh, shaftMesh);

    // Lumen Core Ring
    const lumenRingGeo = new THREE.TorusGeometry(0.85, 0.08, 12, 32);
    const lumenRingMat = new THREE.MeshStandardMaterial({
      color: 0xe5b849,
      emissive: 0xe5b849,
      emissiveIntensity: 0.8,
      metalness: 0.9,
      roughness: 0.1
    });
    const lumenRing = new THREE.Mesh(lumenRingGeo, lumenRingMat);
    lumenRing.rotation.x = Math.PI / 2;
    lumenRing.position.y = 1.0;
    this.spireGroup.add(lumenRing);

    // Apex Crystal
    const apexGeo = new THREE.ConeGeometry(0.5, 1.8, 6);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x1e40af,
      emissive: 0x0284c7,
      emissiveIntensity: 0.6,
      roughness: 0.2,
      metalness: 0.8,
      flatShading: true
    });
    const apexMesh = new THREE.Mesh(apexGeo, crystalMat);
    apexMesh.position.y = 5.0;
    this.spireGroup.add(apexMesh);

    this.groups.entities.add(this.spireGroup);
  }

  _buildFragments() {
    const fragGeo = new THREE.IcosahedronGeometry(0.45, 0);
    const fragMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.5,
      metalness: 0.4,
      flatShading: true
    });

    this.fragmentsInstancedMesh = new THREE.InstancedMesh(fragGeo, fragMat, FRAGMENT_COUNT);
    this._updateFragmentInstances(0);
    this.groups.entities.add(this.fragmentsInstancedMesh);
  }

  _buildInflowMotes() {
    this.inflowMoteCount = this.isReducedMotion ? MOTE_COUNT_REDUCED : MOTE_COUNT_DESKTOP;
    if (this.inflowMoteCount <= 0) return;

    const moteGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(this.inflowMoteCount * 3);

    for (let i = 0; i < this.inflowMoteCount; i++) {
      const radius = 2.0 + Math.random() * 4.0;
      const angle = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = Math.random() * 5.0;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
    }

    moteGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const moteMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.08,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    this.inflowParticles = new THREE.Points(moteGeo, moteMat);
    // FIX: Use groups.effects (not groups.vfx which doesn't exist)
    this.groups.effects.add(this.inflowParticles);
  }

  _buildPedestals(context) {
    this.pedestalsGroup = new THREE.Group();
    this.groups.entities.add(this.pedestalsGroup);
    this.rebuildEchoPedestals(context);
  }

  _buildThreadNodes() {
    for (const def of THREAD_NODE_DEFS) {
      const nodeMat = new THREE.MeshStandardMaterial({
        color: def.color,
        emissive: def.color,
        emissiveIntensity: 1.0,
        roughness: 0.2,
        metalness: 0.8
      });

      const nodeMesh = new THREE.Mesh(this._sharedGeo.threadNode, nodeMat);
      nodeMesh.position.set(...def.pos);
      nodeMesh.name = def.id;
      nodeMesh.userData = {
        isPickable: true,
        id: def.id,
        baseColor: def.color
      };

      this.groups.entities.add(nodeMesh);
      this.threadNodesMap.set(def.id, nodeMesh);
    }
  }

  // ─── Lifecycle: Activate ──────────────────────────────────────────────────

  onActivate(context) {
    super.onActivate(context);

    // Set atmosphere
    if (context.renderScene) {
      context.renderScene.background = new THREE.Color(0x050711);
      context.renderScene.fog = this.moodDirector.fog;
    }

    // Subscribe to events
    this._subscribeEvents(context.events);
  }

  // ─── Lifecycle: Deactivate ────────────────────────────────────────────────

  onDeactivate() {
    this._unsubscribeEvents();
    this.vfxManager.killAll();
    this.moodDirector.stopVeilTide();
    super.onDeactivate();
  }

  // ─── Lifecycle: Unload ────────────────────────────────────────────────────

  onUnload() {
    this._unsubscribeEvents();
    this._disposeSharedAssets();
    super.onUnload();
  }

  // ─── Event Management ─────────────────────────────────────────────────────

  _subscribeEvents(eventBus) {
    if (!eventBus || this._listenersActive) return;
    eventBus.on(EventNames.INPUT_HOVER, this._onInputHover);
    eventBus.on(EventNames.INPUT_UNHOVER, this._onInputUnhover);
    eventBus.on(EventNames.INPUT_SELECT, this._onInputSelect);
    eventBus.on(EventNames.ROSTER_UPDATED, this._onRosterUpdated);
    this._listenersActive = true;
  }

  _unsubscribeEvents() {
    if (!this._listenersActive || !this.context?.events) return;
    const events = this.context.events;
    events.off(EventNames.INPUT_HOVER, this._onInputHover);
    events.off(EventNames.INPUT_UNHOVER, this._onInputUnhover);
    events.off(EventNames.INPUT_SELECT, this._onInputSelect);
    events.off(EventNames.ROSTER_UPDATED, this._onRosterUpdated);
    this._listenersActive = false;
  }

  // ─── Event Handlers ───────────────────────────────────────────────────────

  _onRosterUpdated() {
    this.rebuildEchoPedestals(this.context);
  }

  _onInputHover({ objectId }) {
    const node = this.threadNodesMap.get(objectId);
    if (!node) return;
    node.scale.setScalar(1.45);
    node.material.emissiveIntensity = 2.2;
  }

  _onInputUnhover({ objectId }) {
    const node = this.threadNodesMap.get(objectId);
    if (!node) return;
    node.scale.setScalar(1.0);
    node.material.emissiveIntensity = 1.0;
  }

  _onInputSelect({ objectId }) {
    const node = this.threadNodesMap.get(objectId);
    if (!node) return;
    node.scale.setScalar(1.8);
    setTimeout(() => {
      if (node && node.scale) {
        node.scale.setScalar(1.45);
      }
    }, 200);
  }

  // ─── Echo Pedestals ───────────────────────────────────────────────────────

  /**
   * Rebuilds the Echo Pedestal group from the top-3 roster heroes.
   * Disposes previous pedestal meshes before rebuilding.
   */
  rebuildEchoPedestals(context) {
    if (!this.pedestalsGroup) return;

    // Dispose existing pedestal children
    this._disposePedestalChildren();

    const getPedestalHeroes = this.getPedestalHeroes ||
      (context && context.getPedestalHeroes) ||
      null;

    const topHeroes = typeof getPedestalHeroes === 'function'
      ? getPedestalHeroes()
      : [];

    if (!topHeroes || topHeroes.length === 0) return;

    const count = Math.min(topHeroes.length, PEDESTAL_COORDS.length);

    for (let idx = 0; idx < count; idx++) {
      const hero = topHeroes[idx];
      const pos = PEDESTAL_COORDS[idx];
      const pGroup = new THREE.Group();
      pGroup.position.set(...pos);

      // Base disc
      const pMesh = new THREE.Mesh(
        this._sharedGeo.pedestalBase,
        this._sharedMat.pedestalBase
      );
      pGroup.add(pMesh);

      // Role-flamed emissive ring
      const roleColor = ROLE_COLORS[hero.role] || 0xe5b849;
      const ringMat = new THREE.MeshStandardMaterial({
        color: roleColor,
        emissive: roleColor,
        emissiveIntensity: 1.2,
        roughness: 0.2
      });
      const ringMesh = new THREE.Mesh(this._sharedGeo.pedestalRing, ringMat);
      ringMesh.rotation.x = Math.PI / 2;
      ringMesh.position.y = 0.11;
      pGroup.add(ringMesh);

      this.pedestalsGroup.add(pGroup);
    }
  }

  _disposePedestalChildren() {
    while (this.pedestalsGroup.children.length > 0) {
      const child = this.pedestalsGroup.children[0];
      this.pedestalsGroup.remove(child);
      child.traverse((obj) => {
        if (obj.isMesh) {
          // Don't dispose shared geometries/materials
          if (obj.geometry !== this._sharedGeo.pedestalBase &&
            obj.geometry !== this._sharedGeo.pedestalRing) {
            obj.geometry?.dispose();
          }
          if (obj.material !== this._sharedMat.pedestalBase &&
            !Array.isArray(obj.material)) {
            obj.material?.dispose();
          }
        }
      });
    }
  }

  // ─── Update Loop ──────────────────────────────────────────────────────────

  onUpdate(delta, elapsed) {
    const dtMs = delta * 1000;

    // Update mood lighting crossfade / veil tide
    this.moodDirector.update(dtMs);

    // Update VFX pools
    this.vfxManager.update(dtMs);

    // Skip animations if reduced motion
    if (this.isReducedMotion) return;

    // Animate floating fragments
    this._updateFragmentInstances(elapsed);

    // Slow spire rotation
    if (this.spireGroup) {
      this.spireGroup.rotation.y += delta * 0.05;
    }

    // Rotate inflow motes
    if (this.inflowParticles) {
      this.inflowParticles.rotation.y -= delta * 0.1;
    }
  }

  /**
   * Updates instanced fragment transforms. Zero allocations.
   * @param {number} elapsed - Total elapsed time in seconds.
   */
  _updateFragmentInstances(elapsed) {
    if (!this.fragmentsInstancedMesh) return;

    const time = elapsed * 0.8;

    for (let idx = 0; idx < FRAGMENT_COUNT; idx++) {
      const t = FRAGMENT_TRANSFORMS[idx];
      const yOffset = this.isReducedMotion ? 0 : Math.sin(time + idx * 1.2) * 0.25;
      const rY = this.isReducedMotion ? t.rotY : t.rotY + time * 0.2;

      this._dummy.position.set(t.x, t.y + yOffset, t.z);
      this._dummy.rotation.set(t.rotX, rY, 0);
      this._dummy.scale.setScalar(1);
      this._dummy.updateMatrix();
      this.fragmentsInstancedMesh.setMatrixAt(idx, this._dummy.matrix);
    }

    this.fragmentsInstancedMesh.instanceMatrix.needsUpdate = true;
  }

  // ─── Camera Framing ───────────────────────────────────────────────────────

  getCameraFraming() {
    return {
      mode: CameraModes.ORBIT_SLOW,
      position: [0, 3, 10],
      lookAt: [0, 2, 0],
      fov: 55,
      near: 0.1,
      far: 1000,
      blendSeconds: 0.6
    };
  }

  // ─── Disposal ─────────────────────────────────────────────────────────────

  _disposeSharedAssets() {
    // Dispose shared geometries
    for (const geo of Object.values(this._sharedGeo)) {
      geo?.dispose();
    }
    this._sharedGeo = {};

    // Dispose shared materials
    for (const mat of Object.values(this._sharedMat)) {
      mat?.dispose();
    }
    this._sharedMat = {};

    // Clear thread node references
    this.threadNodesMap.clear();

    // Null heavy references
    this.inflowParticles = null;
    this.fragmentsInstancedMesh = null;
    this.spireGroup = null;
    this.pedestalsGroup = null;
  }
}