import * as THREE from 'three';
import { SceneLifecycle } from './SceneLifecycle.js';

export class BaseScene {
  constructor(id) {
    if (!id) {
      throw new Error('BaseScene constructor requires a valid scene identifier.');
    }

    this.id = id;
    this.state = SceneLifecycle.REGISTERED;
    this.context = null;

    // Standardized root group hierarchy
    this.root = new THREE.Group();
    this.root.name = `SceneRoot_${id}`;

    this.groups = {
      environment: new THREE.Group(),
      entities: new THREE.Group(),
      lights: new THREE.Group(),
      effects: new THREE.Group(),
      debug: new THREE.Group()
    };

    this.groups.environment.name = 'group_environment';
    this.groups.entities.name = 'group_entities';
    this.groups.lights.name = 'group_lights';
    this.groups.effects.name = 'group_effects';
    this.groups.debug.name = 'group_debug';

    this.root.add(
      this.groups.environment,
      this.groups.entities,
      this.groups.lights,
      this.groups.effects,
      this.groups.debug
    );
  }

  get lightsGroup() { return this.groups.lights; }
  get entitiesGroup() { return this.groups.entities; }
  get environmentGroup() { return this.groups.environment; }
  get effectsGroup() { return this.groups.effects; }
  get debugGroup() { return this.groups.debug; }

  // Lifecycle Hooks (Subclasses override as needed)
  async onLoad(context) {
    this.context = context;
  }

  onActivate(context) {
    this.context = context;
  }

  onDeactivate() {
    // Override if scene needs cleanup on deactivation
  }

  onUpdate(delta, elapsed) {
    // Override for per-frame animation logic
  }

  onResize(viewport) {
    // Override for responsive scene adjustments
  }

  onUnload() {
    // Override to release dynamic scene resources
  }

  getCameraFraming() {
    // Default camera framing request
    return {
      mode: 'STATIC',
      position: [0, 4, 8],
      lookAt: [0, 0, 0],
      fov: 60,
      near: 0.1,
      far: 1000
    };
  }


  // SceneManager internal state mutator
  _setState(newState) {
    this.state = newState;
  }

  dispose() {
    // Dispose geometries, materials, and textures in root hierarchy
    if (this.root) {
      this.root.traverse((child) => {
        if (child.isMesh || child.isLine || child.isPoints) {
          if (child.geometry) child.geometry.dispose();
          if (child.material) {
            if (Array.isArray(child.material)) {
              child.material.forEach(mat => mat.dispose());
            } else {
              child.material.dispose();
            }
          }
        }
      });
      this.root.clear();
    }

    this._setState(SceneLifecycle.DISPOSED);
  }
}
