import * as THREE from 'three';
import { AppConfig } from '@/config/AppConfig.js';
import { EventNames } from '@/config/EventNames.js';
import { logger } from '@/utils/logger.js';


export class RenderSurface {
  constructor(eventBus, container) {
    this.eventBus = eventBus;
    this.container = container;
    this.renderer = null;
    this.canvas = null;
    this.isContextLost = false;

    this.onContextLost = this.onContextLost.bind(this);
    this.onContextRestored = this.onContextRestored.bind(this);

    this.renderEnabled = true;
    this.init();
  }

  setRenderEnabled(enabled) {
    this.renderEnabled = !!enabled;
    logger.debug(`RenderSurface: 3D Rendering ${this.renderEnabled ? 'ENABLED' : 'PAUSED'}.`);
  }

  init() {
    this.canvas = document.createElement('canvas');
    this.canvas.id = AppConfig.CANVAS_CONTAINER_ID + '-canvas';
    this.container.appendChild(this.canvas);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    // Attach WebGL context loss listeners
    this.canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

    logger.info('RenderSurface initialized WebGLRenderer.');
  }

  setSize(width, height) {
    if (!this.renderer) return;
    this.renderer.setSize(width, height, false);
  }

  setPixelRatio(pixelRatio) {
    if (!this.renderer) return;
    this.renderer.setPixelRatio(pixelRatio);
  }

  render(scene, camera) {
    if (this.isContextLost || !this.renderer || !this.renderEnabled) return;
    this.renderer.render(scene, camera);
  }

  getRenderInfo() {
    if (!this.renderer) return { calls: 0, triangles: 0, lines: 0, points: 0, geometries: 0, textures: 0 };
    return {
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      lines: this.renderer.info.render.lines || 0,
      points: this.renderer.info.render.points || 0,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures
    };
  }


  onContextLost(event) {
    event.preventDefault();
    this.isContextLost = true;
    logger.warn('WebGL context lost!');
    this.eventBus.emit(EventNames.CONTEXT_LOST);
  }

  onContextRestored() {
    this.isContextLost = false;
    logger.info('WebGL context restored.');
    this.eventBus.emit(EventNames.CONTEXT_RESTORED);
  }

  dispose() {
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
      this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    }

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      if (this.canvas && this.canvas.parentNode) {
        this.canvas.parentNode.removeChild(this.canvas);
      }
      this.renderer = null;
      this.canvas = null;
    }

    logger.debug('RenderSurface disposed.');
  }
}
