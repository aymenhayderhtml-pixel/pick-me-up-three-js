import * as THREE from 'three';
import { BaseScene } from '@/scene/BaseScene.js';
import { SceneIds } from '@/config/SceneIds.js';
import { CameraModes } from '@/camera/CameraModes.js';
import { EventNames } from '@/config/EventNames.js';
import { MoodDirector } from '@/scene/lighting/MoodDirector.js';
import { VFXManager } from '@/scene/vfx/VFXManager.js';
import { PresentationTimings } from '@/config/PresentationTimings.js';
import { AppConfig } from '@/config/AppConfig.js';
import { UnitModelFactory } from '@/scene/units/UnitModelFactory.js';
import { ArenaBuilder } from '@/scene/arena/ArenaBuilder.js';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const LUNGE_DISTANCE = 0.8;
const LUNGE_DURATION_MS = 120;
const FLASH_DURATION_MS = 150;
const DEATH_SINK_DURATION_MS = 500;
const DEATH_SINK_DEPTH = 0.8;

const FLASH_COLOR_CRIT = 0xf43f5e;
const FLASH_COLOR_NORMAL = 0xffffff;

const DEFAULT_REGION_PROFILE = 'region_glasssteppe';

// ─── Animation State ──────────────────────────────────────────────────────────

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

export class BattleScene extends BaseScene {
  constructor() {
    super(SceneIds.BATTLE);

    // ── Unit Mesh & Model Registry ──
    this.unitMeshes = new Map();       // unitId -> Mesh / Object3D
    this.unitOriginalPos = new Map();  // unitId -> Vector3
    this.unitFactory = new UnitModelFactory();
    this.unitMixers = new Map();       // unitId -> AnimationMixer (GLB only)
    this.unitActions = new Map();      // unitId -> { idle, attack, die }
    this._arenaPropsMesh = null;
    this._groundMat = null;

    // ── Accessibility ──
    this.prefersReducedMotion = typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ── Sub-systems ──
    this.moodDirector = new MoodDirector();
    this.vfxManager = new VFXManager();

    // ── Active Tween List ──
    this._activeTweens = [];

    // ── Unit Animation State ──
    this._unitPhase = new Map();    // unitId -> random bob phase
    this._isLunging = new Set();    // unitIds mid-lunge
    this._sinkingUnits = new Set(); // unitIds mid-death-sink
    this._ashMesh = null;           // instanced ash particle ref

    // ── Stored Context ──
    this._storedContext = null;

    // ── Bound Event Handlers ──
    this._onCombatStarted = this._onCombatStarted.bind(this);
    this._onTurnResolved = this._onTurnResolved.bind(this);
    this._onUnitDied = this._onUnitDied.bind(this);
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

    // ── 2. Lights ──
    const ambientLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.6);
    const mainLight = new THREE.DirectionalLight(0xe5b849, 1.4);
    mainLight.position.set(5, 12, 8);
    const rimLight = new THREE.DirectionalLight(0x8b5cf6, 0.8);
    rimLight.position.set(-6, 8, -10);
    this.lightsGroup.add(ambientLight, mainLight, rimLight);

    const fog = context.renderScene ? context.renderScene.fog : null;
    this.moodDirector.setLights(ambientLight, mainLight, rimLight, fog);

    // ── 3. Ground Disc Arena ──
    const groundGeo = new THREE.CylinderGeometry(8, 9, 0.4, 32);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.8,
      metalness: 0.2
    });
    this._groundMat = groundMat;
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.y = -0.2;
    this.environmentGroup.add(ground);

    // ── 4. Instanced Ash Particles ──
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

    logger.info('BattleScene: Arena built successfully.');
  }

  // ─── Lifecycle: Activate ──────────────────────────────────────────────────

  onActivate(context) {
    super.onActivate(context);
    this._storedContext = context;

    if (context.events) {
      context.events.on(EventNames.COMBAT_STARTED, this._onCombatStarted);
      context.events.on(EventNames.COMBAT_TURN_RESOLVED, this._onTurnResolved);
      context.events.on(EventNames.COMBAT_UNIT_DIED, this._onUnitDied);
    }

    const combatSystem = context.systems?.combatSystem;
    const activeBattle = typeof combatSystem === 'function' ? combatSystem()?.activeBattle : null;

    if (activeBattle && this.unitMeshes.size === 0) {
      this._onCombatStarted(activeBattle);
    }

    // Resolve Region / Tower arena profile
    const missionSystem = context.systems?.missionSystem;
    const towerSystem = context.systems?.towerSystem;
    const activeMission = typeof missionSystem === 'function' ? missionSystem()?.getActiveMission() : null;
    let regionKey = activeMission ? activeMission.regionId : null;
    if (!regionKey && towerSystem && towerSystem.isRunActive && towerSystem.isRunActive()) {
      const f = towerSystem.getCurrentFloor();
      regionKey = f >= 25 ? 'region.abyssal' : f >= 20 ? 'region.ironstar' : f >= 15 ? 'region.drowned_choir'
        : f >= 10 ? 'region.shadowveil' : f >= 5 ? 'region.watchtower' : 'region.glasssteppe';
    }
    regionKey = regionKey || DEFAULT_REGION_PROFILE;
    const profileId = regionKey.replace('.', '_');

    this.moodDirector.applyProfile(profileId, PresentationTimings.T_MOOD_XFADE || 600, this.lightsGroup);
    this.applyArena(profileId);

    logger.info(`BattleScene: Activated regional mood & arena [${profileId}].`);

    if (AppConfig.debug?.sceneSwitcherEnabled) {
      this._performLayerIsolationCheck(context);
    }
  }

  applyArena(profileId) {
    if (this._arenaPropsMesh) {
      this.environmentGroup.remove(this._arenaPropsMesh);
      this._arenaPropsMesh.material.dispose();
      this._arenaPropsMesh = null;
    }
    const arena = ArenaBuilder.build(profileId);
    if (this._groundMat) this._groundMat.color.setHex(arena.groundColor);
    if (arena.propsGeometry) {
      this._arenaPropsMesh = new THREE.Mesh(
        arena.propsGeometry,
        new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.7, metalness: 0.15 })
      );
      this.environmentGroup.add(this._arenaPropsMesh);
    }
  }

  // ─── Lifecycle: Deactivate ────────────────────────────────────────────────

  onDeactivate(context) {
    const ctx = context || this._storedContext;

    if (ctx && ctx.events) {
      ctx.events.off(EventNames.COMBAT_STARTED, this._onCombatStarted);
      ctx.events.off(EventNames.COMBAT_TURN_RESOLVED, this._onTurnResolved);
      ctx.events.off(EventNames.COMBAT_UNIT_DIED, this._onUnitDied);
    }

    this._activeTweens.length = 0;
    this.clearUnitMeshes();
    this._storedContext = null;

    super.onDeactivate();
  }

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

    heroUnits.forEach(unit => {
      const mesh = this.unitFactory.createUnitMesh(unit.role || 'vanguard', 'hero');
      const zPos = (unit.slot % 2 === 0) ? -1.2 : 1.2;
      const xPos = unit.slot < 2 ? -2.5 : -4.5;
      mesh.position.set(xPos, 0, zPos);
      this.entitiesGroup.add(mesh);
      this.unitMeshes.set(unit.unitId, mesh);
      this.unitOriginalPos.set(unit.unitId, mesh.position.clone());
      this._unitPhase.set(unit.unitId, Math.random() * Math.PI * 2);
    });

    enemyUnits.forEach(unit => {
      const shape = UnitModelFactory.enemyShape(unit.behaviorProfile, unit.family);
      const mesh = this.unitFactory.createUnitMesh(shape.role, 'enemy', shape.scale);
      const zPos = ((unit.slot % 3) - 1) * 1.5;
      const xPos = unit.slot < 3 ? 2.5 : 4.5;
      mesh.position.set(xPos, 0, zPos);
      this.entitiesGroup.add(mesh);
      this.unitMeshes.set(unit.unitId, mesh);
      this.unitOriginalPos.set(unit.unitId, mesh.position.clone());
      this._unitPhase.set(unit.unitId, Math.random() * Math.PI * 2);
    });

    // Async GLB override for heroes (drop-in pipeline)
    heroUnits.forEach(unit => {
      const heroSystemGetter = this._storedContext?.systems?.heroSystem;
      const heroDef = typeof heroSystemGetter === 'function' ? heroSystemGetter()?.getDefinition(unit.definitionId) : null;
      if (!heroDef) return;
      this.unitFactory.tryCreateGLBUnit(heroDef).then(res => {
        if (!res) return;
        const old = this.unitMeshes.get(unit.unitId);
        if (!old || !old.parent || !unit.alive) return;
        const orig = this.unitOriginalPos.get(unit.unitId);
        res.object3d.position.copy(orig);
        this.entitiesGroup.add(res.object3d);
        this.entitiesGroup.remove(old);
        if (old.material) old.material.dispose();
        this.unitMeshes.set(unit.unitId, res.object3d);
        this.unitMixers.set(unit.unitId, res.mixer);
        this.unitActions.set(unit.unitId, res.actions);
      });
    });

    logger.info(`BattleScene: Spawned 3D figurine meshes for ${heroUnits.length} heroes and ${enemyUnits.length} enemies.`);
  }

  _onTurnResolved({ actorId, targetId, crit }) {
    if (this.prefersReducedMotion) return;
    const actorMesh = this.unitMeshes.get(actorId);
    const targetMesh = this.unitMeshes.get(targetId);
    const origPos = this.unitOriginalPos.get(actorId);

    const actions = this.unitActions.get(actorId);
    if (actions && actions.attack) {
      actions.attack.reset();
      actions.attack.setLoop(THREE.LoopOnce, 1);
      actions.attack.play();
    } else if (actorMesh && targetMesh && origPos && !this._isLunging.has(actorId)) {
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
            const k = Math.sin(Math.PI * t);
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

    if (targetMesh && targetMesh.material && targetMesh.material.emissive) {
      const origEmissive = targetMesh.material.emissive.getHex();
      targetMesh.material.emissive.setHex(crit ? FLASH_COLOR_CRIT : FLASH_COLOR_NORMAL);
      targetMesh.material.emissiveIntensity = 0.6;
      this._activeTweens.push(new TweenEntry(null, null, 0, 0, FLASH_DURATION_MS, () => {
        if (targetMesh && targetMesh.material && targetMesh.material.emissive) {
          targetMesh.material.emissive.setHex(origEmissive);
          targetMesh.material.emissiveIntensity = 1;
        }
      }));
    }
  }

  _onUnitDied({ unitId }) {
    const mesh = this.unitMeshes.get(unitId);
    if (!mesh) return;
    if (this.prefersReducedMotion) {
      mesh.visible = false;
      return;
    }

    const actions = this.unitActions.get(unitId);
    if (actions && actions.die) {
      actions.die.reset(); actions.die.setLoop(THREE.LoopOnce, 1); actions.die.play();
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

  // ─── Update Loop ──────────────────────────────────────────────────────────

  onUpdate(delta, elapsed) {
    super.onUpdate(delta, elapsed);
    const dtMs = delta * 1000;

    if (this.moodDirector) this.moodDirector.update(dtMs);
    if (this.vfxManager) this.vfxManager.update(dtMs);

    if (this._ashMesh) {
      this._ashMesh.rotation.y += delta * 0.03;
    }

    this.unitMixers.forEach(m => m.update(delta));

    if (!this.prefersReducedMotion) {
      for (const [unitId, mesh] of this.unitMeshes) {
        if (!mesh.visible || this._sinkingUnits.has(unitId)) continue;
        const orig = this.unitOriginalPos.get(unitId);
        if (!orig) continue;
        const phase = this._unitPhase.get(unitId) || 0;
        mesh.position.y = orig.y + Math.sin(elapsed * 2.4 + phase) * 0.06;
      }
    }

    for (let i = this._activeTweens.length - 1; i >= 0; i--) {
      const tween = this._activeTweens[i];
      tween.update(dtMs);
      if (tween.done) this._activeTweens.splice(i, 1);
    }
  }

  // ─── Camera Framing ───────────────────────────────────────────────────────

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
      if (mesh.material) {
        mesh.material.dispose();
      }
      this.entitiesGroup.remove(mesh);
    });
    this.unitMeshes.clear();
    this.unitOriginalPos.clear();
    this.unitMixers.clear();
    this.unitActions.clear();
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
      if (obj.isMesh && (this.unitMeshes.has(obj.uuid) || this._isUnitMesh(obj))) {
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
  }

  _isUnitMesh(obj) {
    for (const mesh of this.unitMeshes.values()) {
      if (mesh === obj) return true;
    }
    return false;
  }

  // ─── Disposal ─────────────────────────────────────────────────────────────

  _disposeSharedAssets() {
    this.unitFactory.dispose();
    if (this._arenaPropsMesh) {
      this._arenaPropsMesh.material.dispose();
      this._arenaPropsMesh = null;
    }
    ArenaBuilder.dispose();
    this._activeTweens.length = 0;
  }
}