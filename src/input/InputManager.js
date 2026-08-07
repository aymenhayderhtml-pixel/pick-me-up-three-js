import * as THREE from 'three';
import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { InputContexts } from './InputContexts.js';
import { logger } from '@/utils/logger.js';

export class InputManager {
  constructor(eventBus, sceneManager) {
    this.eventBus = eventBus;
    this.sceneManager = sceneManager;

    this.context = InputContexts.WORLD;

    // Raycasting & Preallocated Vectors (Zero Allocation Loop)
    this.raycaster = new THREE.Raycaster();
    this.ndcVector = new THREE.Vector2(-10, -10);

    // Pointer Tracking State
    this.pointerState = {
      screenX: 0,
      screenY: 0,
      ndcX: 0,
      ndcY: 0,
      isDown: false,
      downObjectId: null,
      downTime: 0
    };

    // Hover Tracking State
    this.hoveredObject = null;
    this.pickableCache = [];

    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);
    this.onPointerLeave = this.onPointerLeave.bind(this);
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onSceneChanged = this.onSceneChanged.bind(this);

    this.init();
  }

  init() {
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointerleave', this.onPointerLeave);
    window.addEventListener('keydown', this.onKeyDown);

    this.eventBus.on(EventNames.SCENE_CHANGED, this.onSceneChanged);

    logger.info('InputManager initialized in WORLD context.');
  }

  setContext(newContext, reason = 'user_action') {
    if (this.context === newContext) return;

    const previousContext = this.context;
    this.context = newContext;

    // Clear active hover state when context leaves WORLD
    if (this.context !== InputContexts.WORLD && this.hoveredObject) {
      this.clearHover();
    }

    this.eventBus.emit(EventNames.INPUT_CONTEXT_CHANGED, {
      previousContext,
      currentContext: this.context,
      reason
    });

    logger.info(`Input context changed: ${previousContext} -> ${newContext} (${reason})`);
  }

  getContext() {
    return this.context;
  }

  getPointerState() {
    return {
      ndcX: this.pointerState.ndcX,
      ndcY: this.pointerState.ndcY,
      screenX: this.pointerState.screenX,
      screenY: this.pointerState.screenY,
      isDown: this.pointerState.isDown
    };
  }

  getHoveredObject() {
    return this.hoveredObject;
  }

  updateNDC(clientX, clientY) {
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.pointerState.screenX = clientX;
    this.pointerState.screenY = clientY;

    if (width > 0 && height > 0) {
      this.pointerState.ndcX = (clientX / width) * 2 - 1;
      this.pointerState.ndcY = -(clientY / height) * 2 + 1;
      this.ndcVector.set(this.pointerState.ndcX, this.pointerState.ndcY);
    }
  }

  onPointerMove(e) {
    this.updateNDC(e.clientX, e.clientY);

    this.eventBus.emit(EventNames.INPUT_POINTER_MOVE, {
      ndcX: this.pointerState.ndcX,
      ndcY: this.pointerState.ndcY,
      screenX: e.clientX,
      screenY: e.clientY
    });

    // Only perform 3D raycast hover tracking if in WORLD context
    if (this.context !== InputContexts.WORLD) return;

    this.performRaycast();
  }

  onPointerDown(e) {
    this.updateNDC(e.clientX, e.clientY);
    this.pointerState.isDown = true;
    this.pointerState.downTime = performance.now();

    this.eventBus.emit(EventNames.INPUT_POINTER_DOWN, {
      screenX: e.clientX,
      screenY: e.clientY,
      button: e.button
    });

    if (this.context !== InputContexts.WORLD) return;

    const hit = this.performRaycast();
    this.pointerState.downObjectId = hit ? (hit.object.userData.id || hit.object.uuid) : null;
  }

  onPointerUp(e) {
    this.updateNDC(e.clientX, e.clientY);
    this.pointerState.isDown = false;

    this.eventBus.emit(EventNames.INPUT_POINTER_UP, {
      screenX: e.clientX,
      screenY: e.clientY,
      button: e.button
    });

    if (this.context !== InputContexts.WORLD) {
      this.pointerState.downObjectId = null;
      return;
    }

    const hit = this.performRaycast();
    const upObjectId = hit ? (hit.object.userData.id || hit.object.uuid) : null;

    // Selection occurs when down and up object match
    if (upObjectId && upObjectId === this.pointerState.downObjectId) {
      const hitObject = hit.object;
      const objectId = hitObject.userData.id || hitObject.uuid;
      const objectName = hitObject.name || objectId;

      this.eventBus.emit(EventNames.INPUT_SELECT, {
        objectId,
        objectName,
        hitObject,
        point: hit.point,
        screenX: e.clientX,
        screenY: e.clientY
      });

      logger.debug(`3D Object selected: [${objectId}] (${objectName})`);
    }

    this.pointerState.downObjectId = null;
  }

  onPointerLeave() {
    this.pointerState.isDown = false;
    this.pointerState.downObjectId = null;
    this.clearHover();
  }

  onKeyDown(e) {
    if (e.code === 'Escape') {
      this.eventBus.emit(EventNames.INPUT_CANCEL, {
        context: this.context
      });
      logger.debug('Input cancel event (Esc pressed).');
    }
  }

  performRaycast() {
    const activeScene = this.sceneManager.getActiveScene();
    const camera = this.sceneManager.getActiveCamera();

    if (!activeScene || !camera || this.context !== InputContexts.WORLD) {
      this.clearHover();
      return null;
    }

    // Collect pickable targets in active scene hierarchy
    this.pickableCache.length = 0;
    activeScene.root.traverse((child) => {
      if (child.userData && child.userData.isPickable === true && child.visible) {
        this.pickableCache.push(child);
      }
    });

    if (this.pickableCache.length === 0) {
      this.clearHover();
      return null;
    }

    this.raycaster.setFromCamera(this.ndcVector, camera);
    const intersects = this.raycaster.intersectObjects(this.pickableCache, true);

    if (intersects.length > 0) {
      const topHit = intersects[0];
      const hitObject = topHit.object;

      if (this.hoveredObject !== hitObject) {
        this.clearHover();
        this.hoveredObject = hitObject;

        const objectId = hitObject.userData.id || hitObject.uuid;
        const objectName = hitObject.name || objectId;

        this.eventBus.emit(EventNames.INPUT_HOVER, {
          objectId,
          objectName,
          hitObject,
          distance: topHit.distance
        });
      }
      return topHit;
    } else {
      this.clearHover();
      return null;
    }
  }

  clearHover() {
    if (this.hoveredObject) {
      const previousObject = this.hoveredObject;
      const objectId = previousObject.userData.id || previousObject.uuid;
      this.hoveredObject = null;

      this.eventBus.emit(EventNames.INPUT_UNHOVER, {
        objectId,
        previousObject
      });
    }
  }

  onSceneChanged() {
    this.clearHover();
    this.pointerState.downObjectId = null;
  }

  dispose() {
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointerleave', this.onPointerLeave);
    window.removeEventListener('keydown', this.onKeyDown);

    this.clearHover();
    logger.debug('InputManager disposed.');
  }
}
