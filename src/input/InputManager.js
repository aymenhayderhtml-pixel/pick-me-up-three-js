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

    // DOM Drag & Drop Tracking State
    this.dragState = {
      isDragging: false,
      heroInstanceId: null,
      sourceSlotIndex: null,
      ghostEl: null,
      startX: 0,
      startY: 0
    };

    // Hover Tracking State
    this.hoveredObject = null;
    this.pickableCache = [];

    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);
    this.onPointerLeave = this.onPointerLeave.bind(this);
    this.onTouchStart = this.onTouchStart.bind(this);
    this.onTouchMove = this.onTouchMove.bind(this);
    this.onTouchEnd = this.onTouchEnd.bind(this);
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onSceneChanged = this.onSceneChanged.bind(this);
    this.onStateEntered = this.onStateEntered.bind(this);
    this.onModalOpened = this.onModalOpened.bind(this);
    this.onModalClosed = this.onModalClosed.bind(this);

    this.init();
  }

  init() {
    window.addEventListener('pointermove', this.onPointerMove, { passive: false });
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointerleave', this.onPointerLeave);

    // Touch Listeners for mobile drag support
    window.addEventListener('touchstart', this.onTouchStart, { passive: false });
    window.addEventListener('touchmove', this.onTouchMove, { passive: false });
    window.addEventListener('touchend', this.onTouchEnd);

    window.addEventListener('keydown', this.onKeyDown);

    this.eventBus.on(EventNames.SCENE_CHANGED, this.onSceneChanged);
    this.eventBus.on(EventNames.STATE_ENTERED, this.onStateEntered);
    this.eventBus.on(EventNames.UI_MODAL_OPENED, this.onModalOpened);
    this.eventBus.on(EventNames.UI_MODAL_CLOSED, this.onModalClosed);

    logger.info('InputManager initialized in WORLD context.');
  }

  onStateEntered({ stateId }) {
    this.currentGameStateId = stateId;
    if (stateId === 'HUB') {
      this.setContext(InputContexts.WORLD, 'game_state_hub');
    } else if (stateId === 'MAIN_MENU' || stateId === 'ROSTER' || stateId === 'SUMMONING' || stateId === 'INVENTORY' || stateId === 'FORMATION' || stateId === 'BATTLE' || stateId === 'VICTORY' || stateId === 'DEFEAT' || stateId === 'CAMPAIGN' || stateId === 'SETTINGS') {
      this.setContext(InputContexts.UI_MODAL, 'game_state_screen');
    }



  }



  onModalOpened() {
    this.setContext(InputContexts.UI_MODAL, 'ui_modal_open');
  }

  onModalClosed() {
    if (this.currentGameStateId === 'HUB') {
      this.setContext(InputContexts.WORLD, 'ui_modal_close');
    } else {
      this.setContext(InputContexts.UI_MODAL, 'ui_modal_close');
    }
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

    if (this.dragState.isDragging) {
      if (e.cancelable) e.preventDefault();
      this.handleDragMove(e.clientX, e.clientY);
      return;
    }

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

    const dragTarget = e.target.closest ? e.target.closest('[data-draggable="hero"]') : null;
    if (dragTarget) {
      this.handleDragStart(dragTarget, e.clientX, e.clientY);
      return;
    }

    if (this.context !== InputContexts.WORLD) return;

    const hit = this.performRaycast();
    this.pointerState.downObjectId = hit ? (hit.object.userData.id || hit.object.uuid) : null;
  }

  onPointerUp(e) {
    this.updateNDC(e.clientX, e.clientY);
    this.pointerState.isDown = false;

    if (this.dragState.isDragging) {
      this.handleDragEnd(e.clientX, e.clientY);
    }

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

  handleDragStart(el, clientX, clientY) {
    const heroInstanceId = el.getAttribute('data-hero-instance-id') || el.getAttribute('data-hero-id');
    if (!heroInstanceId) return;

    const sourceSlotAttr = el.getAttribute('data-source-slot') || el.getAttribute('data-slot-index');
    const sourceSlotIndex = sourceSlotAttr !== null && sourceSlotAttr !== undefined ? parseInt(sourceSlotAttr, 10) : null;

    const ghost = el.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.style.position = 'fixed';
    ghost.style.pointerEvents = 'none';
    ghost.style.zIndex = '10000';
    ghost.style.left = '0';
    ghost.style.top = '0';
    ghost.style.transform = `translate3d(${clientX - 60}px, ${clientY - 30}px, 0)`;

    document.body.appendChild(ghost);

    this.dragState = {
      isDragging: true,
      heroInstanceId,
      sourceSlotIndex,
      ghostEl: ghost,
      startX: clientX,
      startY: clientY
    };

    this.eventBus.emit(EventNames.INPUT_DRAG_START, {
      heroInstanceId,
      sourceSlotIndex,
      screenX: clientX,
      screenY: clientY
    });

    logger.debug(`DOM Drag started: Hero [${heroInstanceId}] from slot [${sourceSlotIndex}]`);
  }

  handleDragMove(clientX, clientY) {
    if (!this.dragState.isDragging || !this.dragState.ghostEl) return;

    this.dragState.ghostEl.style.transform = `translate3d(${clientX - 60}px, ${clientY - 30}px, 0)`;

    // Detect drop target element under cursor
    const elementUnder = document.elementFromPoint(clientX, clientY);
    const dropTarget = elementUnder ? elementUnder.closest('[data-droppable="slot"]') : null;
    const targetSlotAttr = dropTarget ? dropTarget.getAttribute('data-slot-index') : null;
    const targetSlotIndex = targetSlotAttr !== null && targetSlotAttr !== undefined ? parseInt(targetSlotAttr, 10) : null;

    this.eventBus.emit(EventNames.INPUT_DRAG_MOVE, {
      heroInstanceId: this.dragState.heroInstanceId,
      sourceSlotIndex: this.dragState.sourceSlotIndex,
      targetSlotIndex,
      screenX: clientX,
      screenY: clientY
    });
  }

  handleDragEnd(clientX, clientY) {
    if (!this.dragState.isDragging) return;

    const elementUnder = document.elementFromPoint(clientX, clientY);
    const dropTarget = elementUnder ? elementUnder.closest('[data-droppable="slot"]') : null;
    const targetSlotAttr = dropTarget ? dropTarget.getAttribute('data-slot-index') : null;
    const targetSlotIndex = targetSlotAttr !== null && targetSlotAttr !== undefined ? parseInt(targetSlotAttr, 10) : null;

    if (this.dragState.ghostEl && this.dragState.ghostEl.parentNode) {
      this.dragState.ghostEl.parentNode.removeChild(this.dragState.ghostEl);
    }

    const payload = {
      heroInstanceId: this.dragState.heroInstanceId,
      sourceSlotIndex: this.dragState.sourceSlotIndex,
      targetSlotIndex,
      screenX: clientX,
      screenY: clientY
    };

    this.dragState = {
      isDragging: false,
      heroInstanceId: null,
      sourceSlotIndex: null,
      ghostEl: null,
      startX: 0,
      startY: 0
    };

    this.eventBus.emit(EventNames.INPUT_DRAG_END, payload);
    logger.debug(`DOM Drag ended: Target Slot [${targetSlotIndex}]`);
  }

  onTouchStart(e) {
    if (e.touches.length > 0) {
      const touch = e.touches[0];
      const dragTarget = touch.target.closest ? touch.target.closest('[data-draggable="hero"]') : null;
      if (dragTarget) {
        if (e.cancelable) e.preventDefault();
        this.handleDragStart(dragTarget, touch.clientX, touch.clientY);
      }
    }
  }

  onTouchMove(e) {
    if (this.dragState.isDragging && e.touches.length > 0) {
      if (e.cancelable) e.preventDefault();
      const touch = e.touches[0];
      this.handleDragMove(touch.clientX, touch.clientY);
    }
  }

  onTouchEnd(e) {
    if (this.dragState.isDragging) {
      const touch = e.changedTouches && e.changedTouches.length > 0 ? e.changedTouches[0] : { clientX: 0, clientY: 0 };
      this.handleDragEnd(touch.clientX, touch.clientY);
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
    window.removeEventListener('touchstart', this.onTouchStart);
    window.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('touchend', this.onTouchEnd);
    window.removeEventListener('keydown', this.onKeyDown);

    if (this.dragState.ghostEl && this.dragState.ghostEl.parentNode) {
      this.dragState.ghostEl.parentNode.removeChild(this.dragState.ghostEl);
    }

    this.clearHover();
    logger.debug('InputManager disposed.');
  }
}
