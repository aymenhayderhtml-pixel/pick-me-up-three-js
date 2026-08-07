import * as THREE from 'three';
import { BaseScene } from '@/scene/BaseScene.js';
import { SceneIds } from '@/config/SceneIds.js';

export class SpireVistaScene extends BaseScene {
  constructor() {
    super(SceneIds.SPIRE_VISTA);

    this.spireGroup = null;
    this.floatingFragments = [];
    this.fragmentBasePositions = [];
    this.isReducedMotion = false;
  }

  async onLoad(context) {
    await super.onLoad(context);

    // Check accessibility reduced-motion preference
    this.isReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // 1. Environment: Altar Ground Disc
    const groundGeo = new THREE.CylinderGeometry(6, 6, 0.3, 32);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.4,
      metalness: 0.6
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.y = -1.5;
    this.groups.environment.add(ground);

    // 2. Lighting: Hemisphere Light + Gold Accent Directional Light
    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x0f172a, 1.2);
    const goldDirLight = new THREE.DirectionalLight(0xe5b849, 2.2);
    goldDirLight.position.set(6, 12, 4);

    this.groups.lights.add(hemiLight, goldDirLight);

    // 3. Spire Architecture -> Entities Group
    this.spireGroup = new THREE.Group();

    // Spire Base Tier
    const baseGeo = new THREE.CylinderGeometry(1.2, 1.8, 2.5, 8);
    const darkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.3,
      metalness: 0.5,
      flatShading: true
    });
    const baseMesh = new THREE.Mesh(baseGeo, darkStoneMat);
    baseMesh.position.y = -0.25;
    this.spireGroup.add(baseMesh);

    // Spire Middle Shaft
    const shaftGeo = new THREE.CylinderGeometry(0.6, 1.0, 3.5, 8);
    const shaftMesh = new THREE.Mesh(shaftGeo, darkStoneMat);
    shaftMesh.position.y = 2.5;
    this.spireGroup.add(shaftMesh);

    // Glowing Lumen Core Ring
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

    // Spire Apex Crystal (Cone)
    const apexGeo = new THREE.ConeGeometry(0.5, 1.8, 6);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.6,
      roughness: 0.1,
      metalness: 0.8,
      flatShading: true
    });
    const apexMesh = new THREE.Mesh(apexGeo, crystalMat);
    apexMesh.position.y = 5.0;
    this.spireGroup.add(apexMesh);

    this.groups.entities.add(this.spireGroup);

    // 4. Floating Shattered Fragment Rocks
    const fragGeo = new THREE.IcosahedronGeometry(0.45, 0);
    const fragMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.5,
      metalness: 0.4,
      flatShading: true
    });

    const positions = [
      [-3.2, 1.5, 1.2],
      [2.8, 2.2, -1.8],
      [-2.0, 3.8, -2.2],
      [3.0, 0.8, 2.0],
      [-1.5, -0.2, 3.0]
    ];

    positions.forEach((pos, idx) => {
      const frag = new THREE.Mesh(fragGeo, fragMat);
      frag.position.set(...pos);
      frag.rotation.set(idx, idx * 0.5, 0);
      this.groups.entities.add(frag);
      this.floatingFragments.push(frag);
      this.fragmentBasePositions.push(new THREE.Vector3(...pos));
    });

    // 5. Thread-Gold Accent Emissive Orbs
    const orbGeo = new THREE.SphereGeometry(0.12, 12, 12);
    const orbMat = new THREE.MeshStandardMaterial({
      color: 0xe5b849,
      emissive: 0xe5b849,
      emissiveIntensity: 1.0
    });

    const orbPositions = [
      [1.5, 4.2, 0.5],
      [-1.8, 2.0, -1.0]
    ];

    orbPositions.forEach(pos => {
      const orb = new THREE.Mesh(orbGeo, orbMat);
      orb.position.set(...pos);
      this.groups.effects.add(orb);
    });
  }

  onActivate(context) {
    super.onActivate(context);
    // Set atmosphere for Spire Vista Scene
    if (context.renderScene) {
      context.renderScene.background = new THREE.Color(0x050711);
      context.renderScene.fog = new THREE.FogExp2(0x050711, 0.035);
    }
  }

  onUpdate(delta, elapsed) {
    if (this.isReducedMotion) return;

    // Slow, serene fragment drift
    const time = elapsed * 0.8;
    this.floatingFragments.forEach((frag, idx) => {
      const basePos = this.fragmentBasePositions[idx];
      frag.position.y = basePos.y + Math.sin(time + idx * 1.2) * 0.25;
      frag.rotation.y += delta * 0.2;
    });

    if (this.spireGroup) {
      this.spireGroup.rotation.y += delta * 0.05;
    }
  }

  getCameraFraming() {
    return {
      position: [0, 3, 10],
      lookAt: [0, 2, 0],
      fov: 55,
      near: 0.1,
      far: 1000
    };
  }
}
