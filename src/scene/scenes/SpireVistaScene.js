import * as THREE from 'three';
import { BaseScene } from '@/scene/BaseScene.js';
import { SceneIds } from '@/config/SceneIds.js';
import { CameraModes } from '@/camera/CameraModes.js';
import { EventNames } from '@/config/EventNames.js';

export class SpireVistaScene extends BaseScene {
  constructor() {
    super(SceneIds.SPIRE_VISTA);

    this.spireGroup = null;
    this.fragmentsInstancedMesh = null;
    this.fragmentPositions = [];
    this.dummyObject = new THREE.Object3D();
    this.isReducedMotion = false;

    // Interactive Thread Nodes for Input Testing
    this.threadNodesMap = new Map();
    this.onInputHover = this.onInputHover.bind(this);
    this.onInputUnhover = this.onInputUnhover.bind(this);
    this.onInputSelect = this.onInputSelect.bind(this);
  }

  async onLoad(context) {
    await super.onLoad(context);

    // Check accessibility reduced-motion preference
    this.isReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // 1. Environment: Altar Ground Disc (Draw call 1)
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

    // Spire Base & Shaft Shared Material
    const baseGeo = new THREE.CylinderGeometry(1.2, 1.8, 2.5, 8);
    const shaftGeo = new THREE.CylinderGeometry(0.6, 1.0, 3.5, 8);
    const darkStoneMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.3,
      metalness: 0.5,
      flatShading: true
    });

    const baseMesh = new THREE.Mesh(baseGeo, darkStoneMat);
    baseMesh.position.y = -0.25;
    const shaftMesh = new THREE.Mesh(shaftGeo, darkStoneMat);
    shaftMesh.position.y = 2.5;

    this.spireGroup.add(baseMesh, shaftMesh);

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

    // Spire Apex Crystal Cone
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

    // 4. Floating Fragment Rocks (INSTANCED)
    const fragCount = 5;
    const fragGeo = new THREE.IcosahedronGeometry(0.45, 0);
    const fragMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.5,
      metalness: 0.4,
      flatShading: true
    });

    this.fragmentsInstancedMesh = new THREE.InstancedMesh(fragGeo, fragMat, fragCount);
    this.fragmentPositions = [
      { x: -3.2, y: 1.5, z: 1.2, rotX: 0, rotY: 0 },
      { x: 2.8, y: 2.2, z: -1.8, rotX: 1, rotY: 0.5 },
      { x: -2.0, y: 3.8, z: -2.2, rotX: 2, rotY: 1.0 },
      { x: 3.0, y: 0.8, z: 2.0, rotX: 3, rotY: 1.5 },
      { x: -1.5, y: -0.2, z: 3.0, rotX: 4, rotY: 2.0 }
    ];

    this.updateFragmentInstances(0, 0);
    this.groups.entities.add(this.fragmentsInstancedMesh);

    // 5. Interactive Pickable Thread Nodes (v0.4 Input Testing)
    const threadNodePositions = [
      { id: 'thread_node_1', pos: [-2.5, 0.5, 1.8], color: 0x38bdf8 },
      { id: 'thread_node_2', pos: [2.5, 1.8, 1.2], color: 0xe5b849 },
      { id: 'thread_node_3', pos: [0.0, 3.2, -2.0], color: 0xa855f7 }
    ];

    const nodeGeo = new THREE.SphereGeometry(0.28, 16, 16);

    threadNodePositions.forEach(item => {
      const nodeMat = new THREE.MeshStandardMaterial({
        color: item.color,
        emissive: item.color,
        emissiveIntensity: 1.0,
        roughness: 0.2,
        metalness: 0.8
      });

      const nodeMesh = new THREE.Mesh(nodeGeo, nodeMat);
      nodeMesh.position.set(...item.pos);
      nodeMesh.name = item.id;
      nodeMesh.userData = {
        isPickable: true,
        id: item.id,
        baseColor: item.color
      };

      this.groups.entities.add(nodeMesh);
      this.threadNodesMap.set(item.id, nodeMesh);
    });
  }

  onActivate(context) {
    super.onActivate(context);

    // Set atmosphere for Spire Vista Scene
    if (context.renderScene) {
      context.renderScene.background = new THREE.Color(0x050711);
      context.renderScene.fog = new THREE.FogExp2(0x050711, 0.035);
    }

    // Subscribe to Input Events for Visual Pick Feedback
    if (context.events) {
      context.events.on(EventNames.INPUT_HOVER, this.onInputHover);
      context.events.on(EventNames.INPUT_UNHOVER, this.onInputUnhover);
      context.events.on(EventNames.INPUT_SELECT, this.onInputSelect);
    }
  }

  onDeactivate() {
    if (this.context && this.context.events) {
      this.context.events.off(EventNames.INPUT_HOVER, this.onInputHover);
      this.context.events.off(EventNames.INPUT_UNHOVER, this.onInputUnhover);
      this.context.events.off(EventNames.INPUT_SELECT, this.onInputSelect);
    }
    super.onDeactivate();
  }

  onInputHover({ objectId }) {
    if (this.threadNodesMap.has(objectId)) {
      const node = this.threadNodesMap.get(objectId);
      node.scale.set(1.45, 1.45, 1.45);
      node.material.emissiveIntensity = 2.2;
    }
  }

  onInputUnhover({ objectId }) {
    if (this.threadNodesMap.has(objectId)) {
      const node = this.threadNodesMap.get(objectId);
      node.scale.set(1.0, 1.0, 1.0);
      node.material.emissiveIntensity = 1.0;
    }
  }

  onInputSelect({ objectId }) {
    if (this.threadNodesMap.has(objectId)) {
      const node = this.threadNodesMap.get(objectId);
      node.scale.set(1.8, 1.8, 1.8);
      setTimeout(() => {
        if (node && node.scale) {
          node.scale.set(1.45, 1.45, 1.45);
        }
      }, 200);
    }
  }

  updateFragmentInstances(delta, elapsed) {
    const time = elapsed * 0.8;
    this.fragmentPositions.forEach((pos, idx) => {
      const yOffset = this.isReducedMotion ? 0 : Math.sin(time + idx * 1.2) * 0.25;
      const rY = this.isReducedMotion ? pos.rotY : pos.rotY + time * 0.2;

      this.dummyObject.position.set(pos.x, pos.y + yOffset, pos.z);
      this.dummyObject.rotation.set(pos.rotX, rY, 0);
      this.dummyObject.scale.set(1, 1, 1);
      this.dummyObject.updateMatrix();

      this.fragmentsInstancedMesh.setMatrixAt(idx, this.dummyObject.matrix);
    });
    this.fragmentsInstancedMesh.instanceMatrix.needsUpdate = true;
  }

  onUpdate(delta, elapsed) {
    if (!this.isReducedMotion) {
      this.updateFragmentInstances(delta, elapsed);
      if (this.spireGroup) {
        this.spireGroup.rotation.y += delta * 0.05;
      }
    }
  }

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
}
