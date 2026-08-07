# Aetherfall: Endless Summons

> **IP Statement:** In the shattered realm of Eryndor, endless summons call forth legendary champions to defend the fading light of the Lumen Spire.

A browser-based 3D hero-collection RPG built with **Three.js, Vite, and Vanilla ES Modules**.

## Architectural Principles

1. **Strict Core & UI Separation**: UI components manipulate DOM overlays only and must never import `three`. Core rendering logic does not touch UI framework code.
2. **Event Bus Communication**: Systems decouple via a centralized, safe pub/sub `EventBus`.
3. **Deterministic Scene Management**: Scenes own sub-scene root groups (`environment`, `entities`, `lights`, `effects`, `debug`). The `SceneManager` owns the persistent render scene and environment resetting.
4. **Import Path Convention**: Cross-folder imports within `src/` **MUST** use the `@/` alias (e.g. `import { EventBus } from '@/core/EventBus.js'`). Relative imports (`./` or `../`) are restricted strictly to files within the same folder.

## Setup & Local Development

```bash
# Install dependencies
npm install

# Start Vite dev server
npm run dev

# Build production bundle
npm run build
```
