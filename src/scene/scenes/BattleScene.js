import * as THREE from 'three';
import { BaseScene } from '@/scene/BaseScene.js';
import { SceneIds } from '@/config/SceneIds.js';
import { CameraModes } from '@/camera/CameraModes.js';
import { EventNames } from '@/config/EventNames.js';
import { MoodDirector } from '@/scene/lighting/MoodDirector.js';
import { VFXManager } from '@/scene/vfx/VFXManager.js';
import { PresentationTimings } from '@/config/PresentationTimings.js';
import { AppConfig } from '@/config/AppConfig.js';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const LUNGE_DISTANCE = 0.8;
const LUNGE_DURATION_MS = 120;
const FLASH_DURATION_MS = 150;
const DEATH_SINK_DURATION_MS = 500;
const DEATH_SINK_DEPTH = 0.8;

const FLASH_COLOR_CRIT = 0xf43f5e;
const FLASH_COLOR_NORMAL = 0xffffff;

const HERO_BASE_COLOR = 0x38bdf8;
const ENEMY_BASE_COLOR = 0xe5b849;

const DEFAULT_REGION_PROFILE = 'region_glasssteppe';

// ─── Animation State ──────────────────────────────────────────────────────────

/**
 * Simple tween entry for per-frame animation updates.
 * Replaces setTimeout/setInterval with frame-synchronized animation.
 */
class TweenEntry {
  constructor(target, property, from, to, durationMs, onComplete) {
    this.target = target;
    this.property = property;
    this.from = from;
    this.to = to;
    this.durationMs = durationMs;
    this.elapsed = 0;
    this.onComplete = onComplete || null;
    this.done = false;
  }

  update(dtMs) {
    if (this.done) return;
    this.elapsed += dtMs;
    const t = Math.min(1.0, this.elapsed / this.durationMs);
    const value = this.from + (this.to - this.from) * t;

    if (this.target && this.property) {
      if (typeof this.property === 'function') {
        this.property(value);
      } else {
        this.target[this.property] = value;
      }
    }

    if (t >= 1.0) {
      this.done = true;
      if (typeof this.onComplete === 'function') {
        this.onComplete();
      }
    }
  }
}

// ─── BattleScene ──────────────────────────────────────────────────────────────

/**
 * BattleScene — 3D Combat Arena
 *
 * Responsibilities:
 *   - Procedural low-poly arena (ground disc, ash particles)
 *   - Hero/enemy unit mesh spawning from active battle snapshot
 *   - Region-tinted mood lighting via MoodDirector
 *   - Turn-resolved animations (lunge, flash, death sink)
 *   - Event-driven combat visual feedback
 *
 * Draw call budget: ≤ 11 (ground + particles + up to 8 units + lights)
 */
export class BattleScene extends BaseScene {
  constructor() {
    super(SceneIds.BATTLE);

    // ── Unit Mesh Registry ──
    this.unitMeshes = new Map(); // unitId -> Mesh
    this.unitOriginalPos = new Map(); // unitId -> Vector3

    // ── Accessibility ──
    this.prefersReducedMotion = typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ── Sub-systems ──
    this.moodDirector = new MoodDirector();
    this.vfxManager = new VFXManager();

    // ── Active Tween List (replaces setTimeout/setInterval) ──
    this._activeTweens = [];

    // ── Unit Animation State (idle bob / lunge / sink tracking) ──
    this._unitPhase = new Map();    // unitId -> random bob phase
    this._isLunging = new Set();    // unitIds mid-lunge
    this._sinkingUnits = new Set(); // unitIds mid-death-sink
    this._ashMesh = null;           // instanced ash particle ref

    // ── Stored Context (for event cleanup in onDeactivate) ──
    this._storedContext = null;

    // ── Bound Event Handlers ──
    this._onCombatStarted = this._onCombatStarted.bind(this);
    this._onTurnResolved = this._onTurnResolved.bind(this);
    this._onUnitDied = this._onUnitDied.bind(this);

    // ── Shared Geometries/Materials (created in onLoad) ──
    this._heroGeo = null;
    this._enemyGeo = null;
    this._heroBaseMat = null;
    this._enemyBaseMat = null;
  }

  // ─── Lifecycle: Load ──────────────────────────────────────────────────────

  async onLoad(context) {
    await super.onLoad(context);

    logger.info('BattleScene: Building 3D Proving Grounds arena...');

    // ── 1. Atmosphere & Fog ──
    if (context.renderScene) {
      context.renderScene.background = new THREE.Color(0x07090e);
      context.renderScene.fog = new THREE.FogExp2(0x07090e, 0.015);
    }

    // ── 2. Lights (children of scene root per architecture rule) ──
    const ambientLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.6);
    const mainLight = new THREE.DirectionalLight(0xe5b849, 1.4);
    mainLight.position.set(5, 12, 8);
    const rimLight = new THREE.DirectionalLight(0x8b5cf6, 0.8);
    rimLight.position.set(-6, 8, -10);
    this.lightsGroup.add(ambientLight, mainLight, rimLight);

    // Wire lights to MoodDirector
    const fog = context.renderScene ? context.renderScene.fog : null;
    this.moodDirector.setLights(ambientLight, mainLight, rimLight, fog);

    // ── 3. Ground Disc Arena (1 draw call) ──
    const groundGeo = new THREE.CylinderGeometry(8, 9, 0.4, 32);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.8,
      metalness: 0.2
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.y = -0.2;
    this.environmentGroup.add(ground);

    // ── 4. Instanced Ash Particles (1 draw call) ──
    const particleCount = 100;
    const partGeo = new THREE.DodecahedronGeometry(0.04);
    const partMat = new THREE.MeshBasicMaterial({
      color: 0x8b5cf6,
      transparent: true,
      opacity: 0.6
    });
    const partMesh = new THREE.InstancedMesh(partGeo, partMat, particleCount);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < particleCount; i++) {
      dummy.position.set(
        (Math.random() - 0.5) * 16,
        Math.random() * 6,
        (Math.random() - 0.5) * 16
      );
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      dummy.updateMatrix();
      partMesh.setMatrixAt(i, dummy.matrix);
    }
    partMesh.instanceMatrix.needsUpdate = true;
    this.environmentGroup.add(partMesh);
    this._ashMesh = partMesh;

    // ── 5. Shared Unit Geometries/Materials ──
    this._heroGeo = new THREE.CapsuleGeometry(0.3, 0.8, 4, 8);
    this._enemyGeo = new THREE.IcosahedronGeometry(0.45);
    this._heroBaseMat = new THREE.MeshStandardMaterial({
      color: HERO_BASE_COLOR,
      roughness: 0.4
    });
    this._enemyBaseMat = new THREE.MeshStandardMaterial({
      color: ENEMY_BASE_COLOR,
      roughness: 0.5,
      metalness: 0.3
    });

    logger.info('BattleScene: Arena built successfully.');
  }

  // ─── Lifecycle: Activate ──────────────────────────────────────────────────

  onActivate(context) {
    super.onActivate(context);
    this._storedContext = context;

    // ── 1. Subscribe Event Bus Listeners ──
    if (context.events) {
      context.events.on(EventNames.COMBAT_STARTED, this._onCombatStarted);
      context.events.on(EventNames.COMBAT_TURN_RESOLVED, this._onTurnResolved);
      context.events.on(EventNames.COMBAT_UNIT_DIED, this._onUnitDied);
    }

    // ── 2. Guarantee Unit Meshes for Active Combat Snapshot ──
    const combatSystem = context.systems?.combatSystem;
    const activeBattle = typeof combatSystem === 'function' ? combatSystem()?.activeBattle : null;

    if (activeBattle && this.unitMeshes.size === 0) {
      this._onCombatStarted(activeBattle);
    }

    // ── 3. Apply Region Profile via MoodDirector ──
    const missionSystem = context.systems?.missionSystem;
    const activeMission = typeof missionSystem === 'function' ? missionSystem()?.getActiveMission() : null;
    const rawRegionId = activeMission ? activeMission.regionId : DEFAULT_REGION_PROFILE;
    const profileId = rawRegionId.replace('.', '_');

    this.moodDirector.applyProfile(
      profileId,
      PresentationTimings.T_MOOD_XFADE || 600,
      this.lightsGroup
    );

    logger.info(
      `BattleScene: Activated regional mood profile [${profileId}] ` +
      `for mission [${activeMission ? activeMission.name : 'Neutral'}].`
    );

    // ── 4. Layer Isolation Check (dev only) ──
    if (AppConfig.debug?.sceneSwitcherEnabled) {
      this._performLayerIsolationCheck(context);
    }
  }

  // ─── Lifecycle: Deactivate (fixes BUG-008) ────────────────────────────────

  onDeactivate(context) {
    // Use stored context if parameter is undefined (backward compat)
    const ctx = context || this._storedContext;

    // ── Unsubscribe Event Listeners ──
    if (ctx && ctx.events) {
      ctx.events.off(EventNames.COMBAT_STARTED, this._onCombatStarted);
      ctx.events.off(EventNames.COMBAT_TURN_RESOLVED, this._onTurnResolved);
      ctx.events.off(EventNames.COMBAT_UNIT_DIED, this._onUnitDied);
    }

    // ── Clear active tweens ──
    this._activeTweens.length = 0;

    // ── Clear unit meshes ──
    this.clearUnitMeshes();

    // ── Reset stored context ──
    this._storedContext = null;

    super.onDeactivate();
  }

  // ─── Lifecycle: Unload ────────────────────────────────────────────────────

  onUnload() {
    this.clearUnitMeshes();
    this._disposeSharedAssets();
    super.onUnload();
  }

  // ─── Event Handlers ───────────────────────────────────────────────────────

  _onCombatStarted({ heroUnits, enemyUnits }) {
    this.clearUnitMeshes();
    this._sinkingUnits.clear();
    this._isLunging.clear();

    // ── Spawn Hero Meshes (Left Side) ──
    heroUnits.forEach(unit => {
      const mesh = new THREE.Mesh(this._heroGeo, this._heroBaseMat.clone());
      const zPos = (unit.slot % 2 === 0) ? -1.2 : 1.2;
      const xPos = unit.slot < 2 ? -2.5 : -4.5;
      mesh.position.set(xPos, 0.6, zPos);
      this.entitiesGroup.add(mesh);
      this.unitMeshes.set(unit.unitId, mesh);
      this.unitOriginalPos.set(unit.unitId, mesh.position.clone());
      this._unitPhase.set(unit.unitId, Math.random() * Math.PI * 2);
    });

    // ── Spawn Enemy Meshes (Right Side) ──
    enemyUnits.forEach(unit => {
      const mesh = new THREE.Mesh(this._enemyGeo, this._enemyBaseMat.clone());
      const zPos = ((unit.slot % 3) - 1) * 1.5;
      const xPos = unit.slot < 3 ? 2.5 : 4.5;
      mesh.position.set(xPos, 0.6, zPos);
      this.entitiesGroup.add(mesh);
      this.unitMeshes.set(unit.unitId, mesh);
      this.unitOriginalPos.set(unit.unitId, mesh.position.clone());
      this._unitPhase.set(unit.unitId, Math.random() * Math.PI * 2);
    });

    logger.info(
      `BattleScene: Spawned 3D unit meshes for ` +
      `${heroUnits.length} heroes and ${enemyUnits.length} enemies.`
    );
  }

  _onTurnResolved({ actorId, targetId, crit }) {
    if (this.prefersReducedMotion) return;
    const actorMesh = this.unitMeshes.get(actorId);
    const targetMesh = this.unitMeshes.get(targetId);
    const origPos = this.unitOriginalPos.get(actorId);

    // ── Smooth Lunge: sine arc out-and-back (no teleport snap) ──
    if (actorMesh && targetMesh && origPos && !this._isLunging.has(actorId)) {
      const dir = new THREE.Vector3().subVectors(targetMesh.position, origPos);
      dir.y = 0;
      const fullDist = dir.length();
      if (fullDist > 0.001) {
        dir.normalize();
        const lungeDist = Math.min(LUNGE_DISTANCE, fullDist * 0.45);
        this._isLunging.add(actorId);
        this._activeTweens.push(new TweenEntry(
          null,
          (t) => {
            const k = Math.sin(Math.PI * t); // 0 → 1 → 0
            actorMesh.position.x = origPos.x + dir.x * lungeDist * k;
            actorMesh.position.z = origPos.z + dir.z * lungeDist * k;
          },
          0, 1, LUNGE_DURATION_MS * 2,
          () => {
            actorMesh.position.x = origPos.x;
            actorMesh.position.z = origPos.z;
            this._isLunging.delete(actorId);
          }
        ));
      }
    }

    // ── Target Emissive Flash (unchanged) ──
    if (targetMesh && targetMesh.material) {
      const origColor = targetMesh.material.color.getHex();
      targetMesh.material.color.setHex(crit ? FLASH_COLOR_CRIT : FLASH_COLOR_NORMAL);
      this._activeTweens.push(new TweenEntry(
        null, null, 0, 0, FLASH_DURATION_MS,
        () => {
          if (targetMesh && targetMesh.material) {
            targetMesh.material.color.setHex(origColor);
          }
        }
      ));
    }
  }

  _onUnitDied({ unitId }) {
    const mesh = this.unitMeshes.get(unitId);
    if (!mesh) return;
    if (this.prefersReducedMotion) {
      mesh.visible = false;
      return;
    }
    this._sinkingUnits.add(unitId);
    const startY = mesh.position.y;
    this._activeTweens.push(new TweenEntry(
      null,
      (value) => { mesh.position.y = value; },
      startY,
      startY - DEATH_SINK_DEPTH,
      DEATH_SINK_DURATION_MS,
      () => {
        mesh.visible = false;
        this._sinkingUnits.delete(unitId);
      }
    ));
  }

  // ─── Update Loop (fixes BUG-018 signature) ────────────────────────────────

  /**
   * Per-frame update.
   * @param {number} delta - Frame delta in seconds.
   * @param {number} elapsed - Total elapsed time in seconds.
   */
  onUpdate(delta, elapsed) {
    super.onUpdate(delta, elapsed);
    const dtMs = delta * 1000;

    if (this.moodDirector) this.moodDirector.update(dtMs);
    if (this.vfxManager) this.vfxManager.update(dtMs);

    // ── Ambient: slow ash drift so arena never looks frozen ──
    if (this._ashMesh) {
      this._ashMesh.rotation.y += delta * 0.03;
    }

    // ── Idle bob: alive units breathe (skips sinking units) ──
    if (!this.prefersReducedMotion) {
      for (const [unitId, mesh] of this.unitMeshes) {
        if (!mesh.visible || this._sinkingUnits.has(unitId)) continue;
        const orig = this.unitOriginalPos.get(unitId);
        if (!orig) continue;
        const phase = this._unitPhase.get(unitId) || 0;
        mesh.position.y = orig.y + Math.sin(elapsed * 2.4 + phase) * 0.06;
      }
    }

    // ── Process active tweens ──
    for (let i = this._activeTweens.length - 1; i >= 0; i--) {
      const tween = this._activeTweens[i];
      tween.update(dtMs);
      if (tween.done) this._activeTweens.splice(i, 1);
    }
  }

  // ─── Camera Framing ───────────────────────────────────────────────────────

  /**
   * Returns camera framing for battle scene.
   * This is the method called by SceneManager (not getRecommendedCameraConfig).
   */
  getCameraFraming() {
    return {
      mode: CameraModes.BATTLE,
      position: [0, 6, 12],
      lookAt: [0, 0, 0],
      fov: 55,
      near: 0.1,
      far: 1000,
      blendSeconds: 0.6
    };
  }

  // ─── Unit Mesh Management ─────────────────────────────────────────────────

  clearUnitMeshes() {
    this.unitMeshes.forEach(mesh => {
      // Don't dispose shared geometries
      if (mesh.material) {
        mesh.material.dispose();
      }
      this.entitiesGroup.remove(mesh);
    });
    this.unitMeshes.clear();
    this.unitOriginalPos.clear();
    this._unitPhase.clear();
    this._isLunging.clear();
    this._sinkingUnits.clear();
  }

  // ─── Layer Isolation Check (Dev Only) ─────────────────────────────────────

  _performLayerIsolationCheck(context) {
    const activeCam = context.camera || this.context?.camera;
    if (!activeCam) return;

    activeCam.updateMatrixWorld();
    const projScreenMatrix = new THREE.Matrix4().multiplyMatrices(
      activeCam.projectionMatrix,
      activeCam.matrixWorldInverse
    );
    const frustum = new THREE.Frustum();
    frustum.setFromProjectionMatrix(projScreenMatrix);

    let lightsFound = 0;
    let unitsFound = 0;
    let inFrustum = 0;
    const renderTarget = context.renderScene || this.root;

    renderTarget.traverse((obj) => {
      if (obj.isLight && obj.visible && obj.intensity > 0) {
        lightsFound++;
      }
      if (obj.isMesh && this.unitMeshes.has(obj.uuid) || this._isUnitMesh(obj)) {
        unitsFound++;
        const worldPos = new THREE.Vector3();
        obj.getWorldPosition(worldPos);
        if (frustum.containsPoint(worldPos)) {
          inFrustum++;
        }
      }
    });

    logger.info(
      `BattleScene Phase 4 Traversal Audit: ` +
      `lightsFound=${lightsFound}, unitsFound=${unitsFound}, inFrustum=${inFrustum}`
    );

    if (lightsFound === 0) {
      logger.warn(
        'BattleScene SEVERE: Light rig detached from render graph! ' +
        'Re-attaching lightsGroup to scene root...'
      );
      this.root.add(this.lightsGroup);
      this.moodDirector.ensureLightsExist(this.lightsGroup);
    }

    // Occlusion check
    if (typeof document !== 'undefined') {
      setTimeout(() => {
        const centerX = window.innerWidth / 2;
        const centerY = window.innerHeight / 2;
        const topEl = document.elementFromPoint(centerX, centerY);
        const canvas = document.querySelector('canvas');

        if (canvas && topEl && topEl !== canvas && !topEl.closest('#ui-root')) {
          logger.warn(
            `BattleScene Viewport Occluded! Element under cursor is ` +
            `<${topEl.tagName.toLowerCase()} class="${topEl.className}"> instead of canvas.`
          );
        } else {
          logger.info('BattleScene Layer Isolation Check: Canvas is unoccluded at screen center.');
        }
      }, 100);
    }
  }

  _isUnitMesh(obj) {
    for (const mesh of this.unitMeshes.values()) {
      if (mesh === obj) return true;
    }
    return false;
  }

  // ─── Disposal ─────────────────────────────────────────────────────────────

  _disposeSharedAssets() {
    if (this._heroGeo) {
      this._heroGeo.dispose();
      this._heroGeo = null;
    }
    if (this._enemyGeo) {
      this._enemyGeo.dispose();
      this._enemyGeo = null;
    }
    if (this._heroBaseMat) {
      this._heroBaseMat.dispose();
      this._heroBaseMat = null;
    }
    if (this._enemyBaseMat) {
      this._enemyBaseMat.dispose();
      this._enemyBaseMat = null;
    }
    this._activeTweens.length = 0;
  }
}