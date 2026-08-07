import * as THREE from 'three';
import { BaseScene } from '@/scene/BaseScene.js';
import { SceneIds } from '@/config/SceneIds.js';
import { CameraModes } from '@/camera/CameraModes.js';

export class DiagnosticScene extends BaseScene {
  constructor() {
    super(SceneIds.DIAGNOSTIC);

    this.gridHelper = null;
    this.coreMesh = null;
    this.outerRing = null;
  }

  async onLoad(context) {
    await super.onLoad(context);

    // 1. Grid Helper -> Environment Group
    this.gridHelper = new THREE.GridHelper(24, 24, 0xe5b849, 0x1e293b);
    this.gridHelper.position.y = -1;
    this.groups.environment.add(this.gridHelper);

    // 2. Lighting -> Lights Group
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    const goldDirLight = new THREE.DirectionalLight(0xe5b849, 2.5);
    goldDirLight.position.set(5, 10, 7);

    const cyanPointLight = new THREE.PointLight(0x38bdf8, 3.0, 15);
    cyanPointLight.position.set(-4, 2, -2);

    const purplePointLight = new THREE.PointLight(0x8b5cf6, 2.5, 15);
    purplePointLight.position.set(4, -1, 3);

    this.groups.lights.add(ambientLight, goldDirLight, cyanPointLight, purplePointLight);

    // 3. Diagnostic Core Mesh & Wireframe Ring -> Entities Group
    const coreGeo = new THREE.OctahedronGeometry(1.2, 0);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xe5b849,
      metalness: 0.8,
      roughness: 0.2,
      flatShading: true
    });
    this.coreMesh = new THREE.Mesh(coreGeo, coreMat);

    const ringGeo = new THREE.TorusGeometry(2.0, 0.04, 16, 64);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      wireframe: true,
      emissive: 0x0284c7,
      emissiveIntensity: 0.5
    });
    this.outerRing = new THREE.Mesh(ringGeo, ringMat);
    this.outerRing.rotation.x = Math.PI / 3;

    this.groups.entities.add(this.coreMesh, this.outerRing);
  }

  onActivate(context) {
    super.onActivate(context);
    if (context.renderScene) {
      context.renderScene.background = new THREE.Color(0x07090e);
      context.renderScene.fog = new THREE.FogExp2(0x07090e, 0.04);
    }
  }

  onUpdate(delta, elapsed) {
    if (!this.coreMesh || !this.outerRing) return;

    this.coreMesh.rotation.y += delta * 0.8;
    this.coreMesh.rotation.x += delta * 0.4;

    this.outerRing.rotation.z -= delta * 0.6;
    this.outerRing.rotation.y += delta * 0.3;

    this.groups.entities.position.y = Math.sin(performance.now() * 0.002) * 0.25;
  }

  getCameraFraming() {
    return {
      mode: CameraModes.STATIC,
      position: [0, 4, 8],
      lookAt: [0, 0, 0],
      fov: 60,
      near: 0.1,
      far: 1000
    };
  }
}
