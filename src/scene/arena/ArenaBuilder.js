import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function mat4(x, y, z, rx = 0, ry = 0, rz = 0, s = 1) {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(s, s, s)
  );
}
function tint(geo, hex, matrix) {
  if (matrix) geo.applyMatrix4(matrix);
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color(hex);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

const ARENAS = {
  region_glasssteppe: { ground: 0x0c1a2b, props: (P) => {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      P.push(tint(new THREE.ConeGeometry(0.25 + (i % 3) * 0.12, 1.2 + (i % 4) * 0.5, 5),
        i % 2 ? '#38bdf8' : '#1e40af', mat4(Math.cos(a) * 7.2, 0.4, Math.sin(a) * 7.2, 0, 0, (i % 2 ? 0.15 : -0.12))));
    }
  }},
  region_watchtower: { ground: 0x151a23, props: (P) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      P.push(tint(new THREE.CylinderGeometry(0.28, 0.36, 1.6 + (i % 3) * 0.6, 7),
        '#475569', mat4(Math.cos(a) * 7, 0.7, Math.sin(a) * 7, i % 2 ? 0.1 : 0, 0, i % 3 ? 0.08 : 0)));
    }
    P.push(tint(new THREE.TorusGeometry(2.2, 0.12, 6, 16, Math.PI), '#334155', mat4(0, 2.2, -7.5)));
  }},
  region_shadowveil: { ground: 0x150a24, props: (P) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      P.push(tint(new THREE.ConeGeometry(0.2, 2.2 + (i % 3), 4),
        i % 2 ? '#7c3aed' : '#4c1d95', mat4(Math.cos(a) * 7.4, 0.8, Math.sin(a) * 7.4, 0, a, 0.1)));
    }
  }},
  region_drowned_choir: { ground: 0x06251f, props: (P) => {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      P.push(tint(new THREE.TorusGeometry(1.1, 0.1, 6, 14, Math.PI),
        '#0d9488', mat4(Math.cos(a) * 6.8, 0.9, Math.sin(a) * 6.8, 0, a + Math.PI / 2, 0)));
    }
  }},
  region_ironstar: { ground: 0x1c100a, props: (P) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      P.push(tint(new THREE.TorusGeometry(0.7 + (i % 2) * 0.4, 0.14, 6, 12),
        '#b45309', mat4(Math.cos(a) * 7, 0.8, Math.sin(a) * 7, Math.PI / 2, 0, a)));
      P.push(tint(new THREE.BoxGeometry(0.8, 0.5, 0.5), '#374151', mat4(Math.cos(a) * 6.2, 0.25, Math.sin(a) * 6.2)));
    }
  }},
  region_abyssal: { ground: 0x0a0d1c, props: (P) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      P.push(tint(new THREE.IcosahedronGeometry(0.5 + (i % 3) * 0.2),
        '#312e81', mat4(Math.cos(a) * 7, 1.4 + (i % 3) * 0.5, Math.sin(a) * 7)));
    }
    P.push(tint(new THREE.TorusGeometry(2.6, 0.1, 8, 24), '#e5b849', mat4(0, 2.6, -7.8)));
  }}
};

const cache = new Map();

/**
 * ArenaBuilder — M4 region-themed procedural arenas (1 merged draw call).
 */
export class ArenaBuilder {
  static build(regionKey) {
    const key = ARENAS[regionKey] ? regionKey : 'region_glasssteppe';
    if (cache.has(key)) return cache.get(key);
    const def = ARENAS[key];
    const parts = [];
    def.props(parts);
    const result = {
      groundColor: def.ground,
      propsGeometry: parts.length ? mergeGeometries(parts, false) : null
    };
    cache.set(key, result);
    return result;
  }
  static dispose() {
    cache.forEach(v => { if (v.propsGeometry) v.propsGeometry.dispose(); });
    cache.clear();
  }
}
