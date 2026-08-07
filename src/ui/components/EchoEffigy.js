import * as THREE from 'three';
import { logger } from '@/utils/logger.js';

// ─── Constants ────────────────────────────────────────────────────────────────

const EFFIGY_WIDTH = 240;
const EFFIGY_HEIGHT = 240;
const MAX_PIXEL_RATIO = 2.0;
const CAMERA_FOV = 45;
const CAMERA_POSITION = Object.freeze([0, 1.2, 4.0]);
const CAMERA_LOOK_AT = Object.freeze([0, 0.8, 0]);
const ROTATION_SPEED = 0.5; // radians per second
const BOB_AMPLITUDE = 0.05;
const BOB_FREQUENCY = 2.0;

// ─── Role Silhouette Builders ─────────────────────────────────────────────────

/**
 * Builds a Vanguard mannequin (cone body + box shield).
 * @param {THREE.Material} mat
 * @returns {THREE.Group}
 */
function buildVanguard(mat) {
  const group = new THREE.Group();

  const bodyGeo = new THREE.ConeGeometry(0.5, 1.4, 6);
  const bodyMesh = new THREE.Mesh(bodyGeo, mat);
  bodyMesh.position.y = 0.8;

  const shieldGeo = new THREE.BoxGeometry(0.5, 0.7, 0.1);
  const shieldMesh = new THREE.Mesh(shieldGeo, mat);
  shieldMesh.position.set(0.4, 0.8, 0.2);

  group.add(bodyMesh, shieldMesh);
  return group;
}

/**
 * Builds a caster mannequin (cylinder body + sphere orb).
 * Used for arcanist and oracle roles.
 * @param {THREE.Material} mat
 * @returns {THREE.Group}
 */
function buildCaster(mat) {
  const group = new THREE.Group();

  const bodyGeo = new THREE.CylinderGeometry(0.2, 0.45, 1.3, 8);
  const bodyMesh = new THREE.Mesh(bodyGeo, mat);
  bodyMesh.position.y = 0.75;

  const orbGeo = new THREE.SphereGeometry(0.25, 16, 16);
  const orbMesh = new THREE.Mesh(orbGeo, mat);
  orbMesh.position.y = 1.6;

  group.add(bodyMesh, orbMesh);
  return group;
}

/**
 * Builds a generic humanoid mannequin (cylinder body + sphere head).
 * @param {THREE.Material} mat
 * @returns {THREE.Group}
 */
function buildHumanoid(mat) {
  const group = new THREE.Group();

  const bodyGeo = new THREE.CylinderGeometry(0.3, 0.5, 1.4, 6);
  const bodyMesh = new THREE.Mesh(bodyGeo, mat);
  bodyMesh.position.y = 0.8;

  const headGeo = new THREE.SphereGeometry(0.25, 12, 12);
  const headMesh = new THREE.Mesh(headGeo, mat);
  headMesh.position.y = 1.6;

  group.add(bodyMesh, headMesh);
  return group;
}

// ─── EchoEffigy ───────────────────────────────────────────────────────────────

/**
 * EchoEffigy — Decoupled 3D Procedural Mannequin Renderer
 *
 * Renders role-specific 3D silhouettes in the Roster detail panel using
 * a secondary THREE.WebGLRenderer. Manages its own render loop and
 * cleanly disposes the WebGL context on panel close to prevent context
 * leakage (browser limit ~8-16 contexts).
 *
 * Fixes applied:
 *   - BUG-034: Added forceContextLoss() to stopAndDispose()
 *   - Error boundary on WebGL context creation
 *   - Proper geometry/material disposal on role switch
 */
export class EchoEffigy {
  /**
   * @param {HTMLElement} canvasContainer - DOM element to attach the canvas to.
   */
  constructor(canvasContainer) {
    this.container = canvasContainer;
    this.canvas = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.mannequin = null;
    this.animationFrameId = null;
    this.elapsed = 0;
    this.isDisposed = false;
    this.isInitialized = false;

    this._init();
  }

  // ─── Initialization ─────────────────────────────────────────────────────────

  _init() {
    try {
      // Create canvas element
      this.canvas = document.createElement('canvas');
      this.canvas.className = 'effigy-3d-canvas';
      this.canvas.width = EFFIGY_WIDTH;
      this.canvas.height = EFFIGY_HEIGHT;
      this.container.appendChild(this.canvas);

      // Create WebGL renderer with error boundary
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power' // Secondary renderer, conserve GPU
      });

      this.renderer.setSize(EFFIGY_WIDTH, EFFIGY_HEIGHT);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;

      // Create scene
      this.scene = new THREE.Scene();

      // Create camera
      this.camera = new THREE.PerspectiveCamera(
        CAMERA_FOV,
        EFFIGY_WIDTH / EFFIGY_HEIGHT,
        0.1,
        100
      );
      this.camera.position.set(...CAMERA_POSITION);
      this.camera.lookAt(new THREE.Vector3(...CAMERA_LOOK_AT));

      // 2-Light Rig (Key + Rim + Ambient)
      const keyLight = new THREE.DirectionalLight(0xf59e0b, 1.5);
      keyLight.position.set(2, 4, 3);

      const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.2);
      rimLight.position.set(-2, 3, -2);

      const ambient = new THREE.AmbientLight(0x1e293b, 0.8);

      this.scene.add(keyLight, rimLight, ambient);

      this.isInitialized = true;
      logger.debug('EchoEffigy: WebGL renderer initialized successfully.');

    } catch (err) {
      logger.warn('EchoEffigy: Failed to initialize WebGL renderer.', err);
      this.isInitialized = false;

      // Graceful degradation: show a placeholder message
      if (this.container) {
        this.container.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:center;
                      width:100%;height:100%;color:#64748b;font-size:12px;
                      text-align:center;">
            3D preview unavailable
          </div>
        `;
      }
    }
  }

  // ─── Role Silhouette Loading ────────────────────────────────────────────────

  /**
   * Loads a role-specific 3D mannequin silhouette.
   * Disposes the previous mannequin before building the new one.
   *
   * @param {string} role - Hero role identifier (vanguard, arcanist, oracle, etc.)
   * @param {number} colorHex - Hex color for the mannequin material.
   */
  loadRoleSilhouette(role = 'vanguard', colorHex = 0x38bdf8) {
    if (!this.isInitialized || this.isDisposed) return;

    // Dispose previous mannequin if it exists
    this._disposeMannequin();

    // Create shared material for this silhouette
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.3,
      roughness: 0.3,
      metalness: 0.7,
      flatShading: true
    });

    // Build base pedestal
    this.mannequin = new THREE.Group();

    const baseGeo = new THREE.CylinderGeometry(0.8, 0.9, 0.2, 16);
    const baseMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.5
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.1;
    this.mannequin.add(baseMesh);

    // Build role-specific silhouette
    let roleGroup;
    const normalizedRole = (role || 'vanguard').toLowerCase();

    if (normalizedRole === 'vanguard') {
      roleGroup = buildVanguard(mat);
    } else if (normalizedRole === 'arcanist' || normalizedRole === 'oracle') {
      roleGroup = buildCaster(mat);
    } else {
      roleGroup = buildHumanoid(mat);
    }

    this.mannequin.add(roleGroup);
    this.scene.add(this.mannequin);

    // Start render loop
    this._startLoop();
  }

  // ─── Render Loop ────────────────────────────────────────────────────────────

  _startLoop() {
    if (this.animationFrameId || this.isDisposed || !this.isInitialized) return;

    let lastTime = performance.now();

    const loop = (now) => {
      if (this.isDisposed) return;

      const dt = Math.min((now - lastTime) / 1000, 0.1); // Clamp delta
      lastTime = now;
      this.elapsed += dt;

      // Idle rotation and bobbing
      if (this.mannequin) {
        this.mannequin.rotation.y += dt * ROTATION_SPEED;
        this.mannequin.position.y = Math.sin(this.elapsed * BOB_FREQUENCY) * BOB_AMPLITUDE;
      }

      // Render
      if (this.renderer && this.scene && this.camera) {
        this.renderer.render(this.scene, this.camera);
      }

      this.animationFrameId = requestAnimationFrame(loop);
    };

    this.animationFrameId = requestAnimationFrame(loop);
  }

  // ─── Disposal ───────────────────────────────────────────────────────────────

  /**
   * Disposes the previous mannequin group and all its children.
   */
  _disposeMannequin() {
    if (!this.mannequin) return;

    this.scene.remove(this.mannequin);

    this.mannequin.traverse((child) => {
      if (child.isMesh) {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) {
            child.material.forEach(m => m.dispose());
          } else {
            child.material.dispose();
          }
        }
      }
    });

    this.mannequin = null;
  }

  /**
   * Stops the render loop and disposes all WebGL resources.
   * FIX BUG-034: Calls forceContextLoss() to truly release the WebGL context.
   */
  stopAndDispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;

    // Cancel animation frame
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    // Dispose mannequin
    this._disposeMannequin();

    // Dispose scene
    if (this.scene) {
      this.scene.traverse((child) => {
        if (child.isMesh) {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) {
              child.material.forEach(m => m.dispose());
            } else {
              child.material.dispose();
            }
          }
        }
      });
      this.scene.clear();
      this.scene = null;
    }

    // Dispose renderer with forceContextLoss (FIX BUG-034)
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss(); // ← Critical: truly release the WebGL context
      this.renderer = null;
    }

    // Remove canvas from DOM
    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
      this.canvas = null;
    }

    this.camera = null;
    this.container = null;

    logger.debug('EchoEffigy: Disposed secondary WebGLRenderer context cleanly (forceContextLoss).');
  }
}