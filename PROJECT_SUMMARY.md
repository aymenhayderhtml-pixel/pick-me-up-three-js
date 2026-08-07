# Project Summary: Aetherfall: Endless Summons

## 1. Project Overview
* **Project Name:** Aetherfall: Endless Summons (`aetherfall-endless-summons`)
* **Version:** `0.1.0`
* **Architecture:** Modular component-based OOP architecture leveraging an Event-Driven EventBus system.
* **Core Tech Stack:** HTML5, CSS3 (Custom Properties & Design Tokens), Vanilla JavaScript (ES Modules / WebGL 2.0), Three.js.

---

## 2. Environment & Tooling
* **Framework:** Vanilla JavaScript (ES Modules)
* **3D Library:** Three.js (`^0.170.0`)
* **Build Tool:** Vite (`^5.4.11` / runtime `5.4.21`)
* **Package Manager:** `npm` (`package.json` & `package-lock.json`)
* **Module Target:** `esnext` with Rollup chunk splitting (`vendor-three` vendor chunk)

---

## 3. Directory & Folder Structure

```
pick me up three js/
├── docs/                           # Documentation & System Architecture Design Specs
│   └── design/                     # Detailed technical specs for v0.1 through v2.0
├── public/                         # Static Assets & Artwork
│   ├── art/                        # UI backgrounds, map textures, title artwork
│   └── .gitkeep
├── src/                            # Application Source Code
│   ├── app/                        # Main Application Bootstrapper (`App.js`)
│   ├── assets/                     # 3D assets & textures directory
│   ├── camera/                     # Camera Controllers (`CameraRig.js`, `CameraModes.js`)
│   ├── config/                     # Application & System Configuration (`AppConfig.js`, `EventNames.js`, etc.)
│   ├── core/                       # Core WebGL Engine & Loop (`Engine.js`, `Clock.js`, `EventBus.js`, `RenderSurface.js`, `ResizeManager.js`)
│   ├── data/                       # Game Content Data (JSON: Heroes, Enemies, Equipment, Missions, Banners, Economy, Audio, VFX)
│   ├── debug/                      # Developer Tools (`DebugOverlay.js`)
│   ├── input/                      # Input & Selection Raycaster (`InputManager.js`, `InputContexts.js`)
│   ├── scene/                      # 3D WebGL Scene Hierarchy
│   │   ├── combat/                 # 3D Combat Visual Presenter (`CombatPresenter.js`)
│   │   ├── lighting/               # Dynamic Ambient & Key Lighting (`MoodDirector.js`)
│   │   ├── scenes/                 # Concrete Scenes (`SpireVistaScene.js`, `BattleScene.js`, `DiagnosticScene.js`)
│   │   ├── vfx/                    # Visual Effects & Particle Manager (`VFXManager.js`)
│   │   ├── BaseScene.js            # Abstract Base Scene
│   │   ├── SceneLifecycle.js       # Scene State Constants
│   │   └── SceneManager.js         # Scene Transition & Lifecycle Manager
│   ├── state/                      # Global State Management (`StateStore.js`, `GameStateManager.js`)
│   ├── styles/                     # CSS Stylesheets (`main.css`)
│   ├── systems/                    # Game Logic Systems (Audio, Combat, Economy, Hero, Inventory, Summoning, Mission, Save, etc.)
│   ├── ui/                         # DOM-based Overlay UI (Screens, Components, Modals, Haven, Summoning)
│   ├── utils/                      # Helper Utilities (Checksum, Formatters, Logger, PRNG, WebGL support check)
│   └── main.js                     # Application Entry Script
├── .editorconfig                   # Code Editor Config
├── .gitignore                      # Git Ignore Definitions
├── index.html                      # Single Page Application HTML Document
├── package-lock.json               # Lockfile for reproducible npm installs
├── package.json                    # Dependencies and scripts configuration
├── README.md                       # Project documentation
└── vite.config.js                  # Vite configuration file
```

---

## 4. Main Entry Point
* **HTML Entry:** [`index.html`](file:///c:/Users/hp/Videos/pick%20me%20up%20three%20js/index.html) mount points (`#canvas-container`, `#ui-root`).
* **Script Entry:** [`src/main.js`](file:///c:/Users/hp/Videos/pick%20me%20up%20three%20js/src/main.js) attaches uncaught error handling and bootstraps the `App` instance on `DOMContentLoaded`.
* **Application Shell:** [`src/app/App.js`](file:///c:/Users/hp/Videos/pick%20me%20up%20three%20js/src/app/App.js) initializes core infrastructure (EventBus, Clock, UIManager, RenderSurface, CameraRig, SceneManager, InputManager, Systems, and Engine loop).

---

## 5. Rendering Pipeline & Graphic Architecture
1. **Render Surface (`src/core/RenderSurface.js`):**
   * Configures `THREE.WebGLRenderer` with antialiasing, high-DPI pixel ratio clamping (max 2.0), shadow maps (`THREE.PCFSoftShadowMap`), and tone mapping (`THREE.ACESFilmicToneMapping`).
2. **Engine Game Loop (`src/core/Engine.js`):**
   * Driven by `requestAnimationFrame`, bound to a high-resolution precision clock (`Clock.js`).
   * Synchronizes fixed logic ticks (physics/systems updates) and per-frame scene rendering (`sceneManager.render(renderer)`).
3. **Scene Lifecycle & Management (`src/scene/SceneManager.js`):**
   * Manages scene transitions (`SpireVistaScene`, `BattleScene`, `DiagnosticScene`) across lifecycle states: `INITIALIZING`, `LOADING`, `ACTIVE`, `UNLOADING`, `DISPOSED`.
4. **Lighting & Atmosphere (`src/scene/lighting/MoodDirector.js`):**
   * Controls dynamic ambient light color temperature, intensity ramps, and key light placement tailored to game state transitions.
5. **VFX Engine (`src/scene/vfx/VFXManager.js`):**
   * Handles procedural particle systems, spell cast motes, impact bursts, and floating damage numbers.

---

## 6. Scene Structure
* **`SpireVistaScene` (`src/scene/scenes/SpireVistaScene.js`):**
  * Central HUB background vista featuring a living spire, floating island fragments created with instanced meshes (`THREE.InstancedMesh`), ambient inflow energy particles, and dynamic 3D hero pedestals reflecting top player heroes.
* **`BattleScene` (`src/scene/scenes/BattleScene.js`):**
  * 3D tactical combat environment with arena ground mesh, directional key/fill lights, combatant slot positioning, and real-time spell VFX rendering.
* **`DiagnosticScene` (`src/scene/scenes/DiagnosticScene.js`):**
  * Minimal test environment for verifying WebGL rendering pipeline integrity and performance diagnostics.

---

## 7. Important Systems
1. **EventBus (`src/core/EventBus.js`):** Decoupled pub/sub event bus handling inter-system communication.
2. **GameStateManager (`src/state/GameStateManager.js`):** State machine managing states: `TITLE`, `MAIN_MENU`, `HUB`, `ROSTER`, `SUMMONING`, `INVENTORY`, `FORMATION`, `CAMPAIGN`, `BATTLE`, `SETTINGS`.
3. **SummoningSystem & LoomAttunement (`src/systems/summoning/`):** Gacha summoning mechanics with pity systems, attunement dials, and multi-tier banner data.
4. **CombatSystem & CombatPresenter (`src/systems/combat/` & `src/scene/combat/`):** Turn-based combat engine executing hero/enemy skills, damage calculations, and visual/audio sync.
5. **ProceduralAudioKit & AudioManager (`src/systems/audio/`):** Zero-asset audio engine synthesizing sound effects (UI clicks, whooshes, impacts, ambient chords) via Web Audio API.
6. **SaveSystem & StorageAdapter (`src/systems/save/`):** Handles save data serialization, checksum validation, slot management, and automatic persistence.
7. **IdleSystem & ExpeditionSystem (`src/systems/idle/` & `src/systems/expedition/`):** Real-time/offline resource generation (Aether Flux, Hollow Remnants) and background hero missions.

---

## 8. External Dependencies
* **`three`**: `^0.170.0` (Core 3D WebGL engine)
* **`vite`**: `^5.4.11` (Fast dev server and ESBuild/Rollup production packager)
* **Google Fonts** (Loaded via CDN in `index.html`): `Cinzel`, `Inter`, `JetBrains Mono`

---

## 9. Build Instructions & How to Run

1. **Install Dependencies:**
   ```bash
   npm install
   ```

2. **Start Local Development Server:**
   ```bash
   npm run dev
   ```
   * Open `http://localhost:3000` in browser.

3. **Build for Production:**
   ```bash
   npm run build
   ```
   * Bundled output generated in `dist/`.

4. **Preview Production Build:**
   ```bash
   npm run preview
   ```

---

## 10. Integrity Validation & Warnings
* **Build Verification:** Clean build verified with `npm run build` (111 modules transformed, `0` compilation errors).
* **Import Verification:** `100%` of JavaScript `import` paths resolved successfully (`0` missing modules).
* **Asset Verification:** All required public artwork textures exist in `public/art/`.
* **Warnings:** None. All source files and dependencies are present and fully operational.
