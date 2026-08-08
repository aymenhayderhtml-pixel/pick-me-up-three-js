# 🎨 Aetherfall: Endless Summons — Art Generation Prompt & File Specification

> **Instructions for AI Art Generators & Agents:**  
> Read this document to generate painted artwork assets for *Aetherfall: Endless Summons*.  
> Generate each image adhering strictly to the **Series Style Bible** below and save the generated file to the designated target path (`.png`, `.jpg`, or `.webp` format).

---

## 🏛️ Series Style Bible

Apply these stylistic rules to **every generated image** for visual coherence:

- **Art Style:** Painterly dark fantasy, stained-glass linework with thread-gold trim.
- **Background Palette:** Deep navy-black background (`#07090e`).
- **Lighting:** Single warm golden key light + cool cyan rim light, subtle glowing runes.
- **Contrast & Formatting:** High contrast, no text, no watermark, no logo, no frame border.

---

## 🗡️ Hero Bust Portraits (Square 1:1 Aspect Ratio)

Generate a **square 1:1 bust portrait** for each hero listed below and save it to the specified target filepath:

### 1. Sable (Frontline Knight)
- **Target File:** `public/art/heroes/sable_dawn_knot/portrait_256.png`
- **Description:** Female frontline knight, silver-gold armor, large tower shield wrapped in glowing golden thread-knots, dawn light behind her, determined eyes.

### 2. Torvun (Clockwork Artificer)
- **Target File:** `public/art/heroes/torvun_furnace_warden/portrait_256.png`
- **Description:** Grizzled clockwork artificer, star-bronze furnace gauntlet, brass goggles on forehead, ember sparks, dwarf-like sturdy build.

### 3. Veyra (Obsidian Assassin)
- **Target File:** `public/art/heroes/veyra_quiet_veil/portrait_256.png`
- **Description:** Hooded female assassin, obsidian veil, twin black daggers, purple mist swirling, eyes glowing faint violet.

### 4. Lira (Thread-Singer Bard)
- **Target File:** `public/art/heroes/lira_thread_singer/portrait_256.png`
- **Description:** Gentle female bard-druid, singing, glowing green lumen-bramble vines curling around her, light motes floating.

### 5. Maro (Swordsman Pilgrim)
- **Target File:** `public/art/heroes/maro_glassstep_pilgrim/portrait_256.png`
- **Description:** Wandering swordsman pilgrim, worn cloak, katana-like blade, crystalline glass shards floating underfoot, calm smile.

### 6. Nym (Drowned Choir Mystic)
- **Target File:** `public/art/heroes/nym_drowned_chorus/portrait_256.png`
- **Description:** Eerie choir mystic, drowned robes dripping abyssal water, tidal halo of floating water rings, pale blue glow.

### 7. Ilex (Bramble Warden Knight)
- **Target File:** `public/art/heroes/ilex_bramble_warden/portrait_256.png`
- **Description:** Stoic tree-warden knight, living ironwood bark armor, small green sprouts and roots growing from shoulders.

### 8. Kellen (Ashwright Striker)
- **Target File:** `public/art/heroes/kellen_ashwright/portrait_256.png`
- **Description:** Young blacksmith striker, star-ash forge hammer trailing embers, soot on cheek, fiery orange glow.

### 9. Aurel (Court Shard Oracle)
- **Target File:** `public/art/heroes/aurel_court_shard/portrait_256.png`
- **Description:** Regal cosmic oracle, floating crystal shards orbiting, golden celestial regalia, third-eye glow, mythic grandeur (most ornate of the set).

### 10. Edd (Lantern Bearer)
- **Target File:** `public/art/heroes/edd_lantern_bearer/portrait_256.png`
- **Description:** Humble old lantern-bearer, simple brown robe, small warm oil lantern, faint light in overwhelming darkness (simplest of the set).

---

## 🏞️ Region Environment Splashes (16:9 Aspect Ratio)

Generate a **16:9 landscape environment painting** (no characters) for each region below and save it to the specified target filepath:

### 1. Glasssteppe
- **Target File:** `public/art/regions/glasssteppe.png`
- **Description:** Crystalline glass plains under hollow purple sky, shattered mirror-like ground reflecting cyan light.

### 2. Watchtower
- **Target File:** `public/art/regions/watchtower.png`
- **Description:** Ruined stone watchtower on a cliff, frayed banners, pale moon.

### 3. Shadowveil
- **Target File:** `public/art/regions/shadowveil.png`
- **Description:** Narrow mountain pass drowned in violet mist, glowing purple flora.

### 4. Drowned Choir
- **Target File:** `public/art/regions/drowned_choir.png`
- **Description:** Sunken cathedral interior, teal god-rays through water, drowned arches.

### 5. Ironstar
- **Target File:** `public/art/regions/ironstar.png`
- **Description:** Volcanic forge mines, orange lava veins, giant clockwork gears half-buried.

### 6. Abyssal
- **Target File:** `public/art/regions/abyssal.png`
- **Description:** Void gate citadel, black-purple abyss, golden seal rings floating over the gate.

---

## 🔄 Hot-Reloading Note

The game engine's `PortraitResolver` automatically probes for these files at runtime.  
After placing generated image files into these target paths, **perform a hard refresh (`Ctrl + Shift + R`)** in your browser to load the painted artwork live across cards, unit HP bars, modals, and screens!
