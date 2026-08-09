import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assetManager } from '@/core/AssetManager.js';
import { logger } from '@/utils/logger.js';

const ROLE_COLORS = {
  vanguard: '#ef4444', striker: '#f97316', artificer: '#f97316',
  warden: '#10b981', shadow: '#a855f7', mystic: '#38bdf8', oracle: '#fbbf24'
};
const HERO_PAL = { trim: '#e5b849', steel: '#cbd5e1', head: '#e2e8f0' };
const ENEMY_PAL = { body: '#166534', trim: '#ea580c', steel: '#334155', head: '#22c55e' };

function mat4(x, y, z, rx = 0, ry = 0, rz = 0, s = 1) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(s, s, s)
  );
}

/** Tints a primitive with a vertex-color attribute (single merged draw call). */
function tint(geo, hex, matrix) {
  const g = geo; // primitives are indexed with pos/normal/uv — consistent for merge
  if (matrix) g.applyMatrix4(matrix);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function buildParts(shapeRole, pal) {
  const body = pal.body || ROLE_COLORS[shapeRole] || '#38bdf8';
  const P = [];
  const head = (y = 0.95) => tint(new THREE.SphereGeometry(0.16, 10, 10), pal.head, mat4(0, y, 0));
  switch (shapeRole) {
    case 'vanguard':
      P.push(tint(new THREE.ConeGeometry(0.34, 0.8, 8), body, mat4(0, 0.4, 0)));
      P.push(head());
      P.push(tint(new THREE.BoxGeometry(0.34, 0.5, 0.07), pal.trim, mat4(-0.42, 0.5, 0.1)));
      P.push(tint(new THREE.BoxGeometry(0.05, 0.55, 0.02), pal.steel, mat4(0.4, 0.55, 0, 0, 0, -0.4)));
      break;
    case 'striker':
      P.push(tint(new THREE.CylinderGeometry(0.2, 0.3, 0.75, 8), body, mat4(0, 0.42, 0)));
      P.push(head(0.9));
      P.push(tint(new THREE.BoxGeometry(0.04, 0.7, 0.02), pal.steel, mat4(0.36, 0.6, 0, 0, 0, -0.9)));
      P.push(tint(new THREE.BoxGeometry(0.12, 0.04, 0.03), pal.trim, mat4(0.3, 0.42, 0)));
      break;
    case 'artificer':
      P.push(tint(new THREE.CylinderGeometry(0.24, 0.34, 0.75, 8), body, mat4(0, 0.42, 0)));
      P.push(head(0.9));
      P.push(tint(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6), pal.steel, mat4(0.38, 0.55, 0, 0, 0, -0.3)));
      P.push(tint(new THREE.BoxGeometry(0.22, 0.14, 0.14), pal.trim, mat4(0.46, 0.9, 0)));
      break;
    case 'warden':
      P.push(tint(new THREE.ConeGeometry(0.3, 0.85, 8), body, mat4(0, 0.42, 0)));
      P.push(head(0.95));
      P.push(tint(new THREE.CylinderGeometry(0.025, 0.025, 1.1, 6), pal.steel, mat4(0.38, 0.55, 0)));
      P.push(tint(new THREE.SphereGeometry(0.09, 8, 8), pal.trim, mat4(0.38, 1.12, 0)));
      break;
    case 'shadow':
      P.push(tint(new THREE.CylinderGeometry(0.16, 0.26, 0.8, 8), body, mat4(0, 0.45, 0)));
      P.push(head(0.95));
      P.push(tint(new THREE.BoxGeometry(0.03, 0.4, 0.02), pal.steel, mat4(0.3, 0.5, 0, 0, 0, -0.5)));
      P.push(tint(new THREE.BoxGeometry(0.03, 0.4, 0.02), pal.steel, mat4(-0.3, 0.5, 0, 0, 0, 0.5)));
      break;
    case 'mystic':
      P.push(tint(new THREE.ConeGeometry(0.32, 0.9, 8), body, mat4(0, 0.45, 0)));
      P.push(head(1.0));
      P.push(tint(new THREE.SphereGeometry(0.12, 10, 10), pal.trim, mat4(0, 1.25, 0.15)));
      P.push(tint(new THREE.TorusGeometry(0.2, 0.02, 6, 20), pal.steel, mat4(0, 1.25, 0.15, Math.PI / 2)));
      break;
    case 'oracle':
    default:
      P.push(tint(new THREE.ConeGeometry(0.3, 0.9, 8), body, mat4(0, 0.45, 0)));
      P.push(head(1.0));
      P.push(tint(new THREE.TorusGeometry(0.24, 0.025, 6, 20), pal.trim, mat4(0, 1.28, 0, Math.PI / 2)));
      P.push(tint(new THREE.ConeGeometry(0.06, 0.22, 4), pal.steel, mat4(0.32, 1.1, 0, 0, 0, 0.4)));
      break;
  }
  return P;
}

/**
 * UnitModelFactory — M4 stylized figurine builder + GLB override pipeline.
 * Procedural path: ONE merged vertex-colored geometry per side+role (1 draw call).
 * GLB path: drop /models/heroes/{key}.glb → auto-override with AnimationMixer.
 */
export class UnitModelFactory {
  constructor() {
    this.geoCache = new Map();
  }

  getGeometry(shapeRole, side) {
    const key = `${side}:${shapeRole}`;
    if (this.geoCache.has(key)) return this.geoCache.get(key);
    const pal = side === 'hero'
      ? { ...HERO_PAL, body: ROLE_COLORS[shapeRole] || '#38bdf8' }
      : ENEMY_PAL;
    const merged = mergeGeometries(buildParts(shapeRole, pal), false);
    this.geoCache.set(key, merged);
    return merged;
  }

  createUnitMesh(shapeRole, side, scale = 1) {
    const geo = this.getGeometry(shapeRole, side);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.55, metalness: 0.2
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.setScalar(scale);
    return mesh;
  }

  /** Enemy behaviorProfile → figurine shape mapping. */
  static enemyShape(profile, family) {
    if (profile === 'boss' || family === 'colossus') return { role: 'mystic', scale: 1.6 };
    if (profile === 'tank') return { role: 'vanguard', scale: 1.2 };
    if (profile === 'ranged') return { role: 'striker', scale: 1.0 };
    return { role: 'shadow', scale: 1.05 };
  }

  /**
   * Optional GLB override. Authored spec: origin at feet, ≤6k tris,
   * clips named exactly: idle / attack / die.
   * @returns {Promise<{object3d, mixer, actions}|null>}
   */
  async tryCreateGLBUnit(heroDef) {
    if (!heroDef || !heroDef.id) return null;
    const key = heroDef.id.replace('hero.', '');
    const gltf = await assetManager.tryHeroModel(key);
    if (!gltf) return null;
    const root = gltf.scene.clone();
    const mixer = new THREE.AnimationMixer(root);
    const actions = {};
    (gltf.animations || []).forEach(clip => { actions[clip.name] = mixer.clipAction(clip); });
    if (actions.idle) { actions.idle.play(); }
    logger.info(`UnitModelFactory: GLB override engaged for [${key}].`);
    return { object3d: root, mixer, actions };
  }

  dispose() {
    this.geoCache.forEach(g => g.dispose());
    this.geoCache.clear();
  }
}
