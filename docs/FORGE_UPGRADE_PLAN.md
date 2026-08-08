# Starforge Vault → Forge: AAA Upgrade Plan

## Overview
This document outlines a comprehensive upgrade plan to transform the current "Starforge Vault" (now renamed to "Forge") into a AAA-quality equipment crafting and artifact forging system. This plan is designed for review by a specialized AI agent focused on game systems design.

---

## 1. Visual & UX Enhancements

### 1.1 Environment Design
- **3D Interactive Forge Scene**: Replace static UI with a WebGL-rendered forge environment
  - Animated flames and particle effects
  - Dynamic lighting that reacts to player actions
  - Rotating 3D model of the item being crafted
- **Camera Transitions**: Smooth fly-to camera when entering Forge from Haven
- **Ambient Audio**: Blacksmith ambience (hammering, fire crackling, metal cooling)

### 1.2 UI Polish
- **Material Quality Indicators**: Visual rarity borders (Common→Legendary)
- **Crafting Progress Animations**: Animated progress bars with particle bursts on completion
- **Haptic Feedback**: Controller vibration on successful craft/crit
- **Sound Design**: Unique SFX for each crafting tier and material type

---

## 2. Core Crafting System Overhaul

### 2.1 Multi-Material Recipes
```javascript
// Current: Simple single-item crafting
// Proposed: Complex multi-material recipes
{
  recipeId: "legendary_sword_001",
  materials: [
    { itemId: "star_metal", quantity: 5 },
    { itemId: "dragon_scale", quantity: 3 },
    { itemId: "essence_fire", quantity: 10 }
  ],
  craftTimeMs: 300000, // 5 minutes
  successChance: 0.85,
  critChance: 0.15,
  outputVariants: ["normal", "masterwork", "legendary"]
}
```

### 2.2 Crafting Mechanics
- **Active Crafting Mini-game**: 
  - Timing-based hammer strikes
  - Temperature management mechanic
  - Pattern matching for enchantment runes
- **Passive/Idle Crafting**: 
  - Queue multiple items
  - Auto-craft common materials
  - Offline progression support

### 2.3 Quality Tiers & RNG
| Tier | Name | Stat Bonus | Visual Effect | Drop Glow |
|------|------|------------|---------------|-----------|
| 1 | Common | +0% | None | Gray |
| 2 | Uncommon | +10-20% | Subtle shine | Green |
| 3 | Rare | +25-40% | Animated texture | Blue |
| 4 | Epic | +45-60% | Particle aura | Purple |
| 5 | Legendary | +65-80% | Full VFX showcase | Gold/Orange |
| 6 | Artifact | +85-100%+ | Unique model variant | Rainbow |

---

## 3. Equipment System Depth

### 3.1 Stat Randomization (Affixes)
- **Prefix System**: "Brutal", "Merciless", "Divine" (+damage variants)
- **Suffix System**: "of the Bear", "of Speed", "of Protection" (defensive/utility)
- **Reforging**: Allow players to re-roll specific affixes at a cost
- **Stat Locking**: Preserve desired affixes during reforging (premium feature)

### 3.2 Set Bonuses
- 2-piece, 4-piece, 6-piece set bonuses
- Visual armor set previews in 3D
- Collection tracker for incomplete sets

### 3.3 Transmog System
- Separate appearance from stats
- Wardrobe collection UI
- Save multiple loadouts for different content types

---

## 4. Progression & Economy

### 4.1 Forge Leveling
- **Experience per Craft**: Higher tier items = more XP
- **Unlockable Perks**:
  - Reduced craft time
  - Increased crit chance
  - Material efficiency (chance to not consume materials)
  - Unlock legendary recipes
- **Visual Upgrades**: Forge appearance evolves with level

### 4.2 Resource Sinks & Faucets
- **Primary Currency**: Gold (basic crafts)
- **Premium Currency**: Shards (reforging, locks, cosmetics)
- **Rare Materials**: Expedition-only drops, boss rewards
- **Recycling System**: Disenchant unwanted gear into crafting materials

### 4.3 Daily/Weekly Crafts
- Limited high-value crafts per day
- Rotating special recipes
- Community goals (server-wide material contributions unlock rare recipes)

---

## 5. Social & Meta Systems

### 5.1 Crafting Orders (Asynchronous Multiplayer)
- Players can request specific items from friends
- Fulfill orders for rewards (reputation, currency)
- Crafting leaderboards (items crafted, quality achieved)

### 5.2 Blueprint Discovery
- Explore missions to find ancient blueprints
- Decode fragmented recipes through mini-games
- Tradeable blueprint fragments between players

### 5.3 Prestige System
- Reset forge level for permanent bonuses
- Exclusive prestige cosmetic auras
- Leaderboard placement based on prestige stars

---

## 6. Technical Implementation Phases

### Phase 1: Foundation (Weeks 1-3)
- [ ] Rename Starforge Vault → Forge in all UI/data
- [ ] Implement basic multi-material recipe system
- [ ] Add quality tier RNG logic
- [ ] Create new Forge screen layout

### Phase 2: Visual Upgrade (Weeks 4-6)
- [ ] Build 3D forge scene with Three.js
- [ ] Implement particle VFX for crafting events
- [ ] Add sound effects and ambient audio
- [ ] Create rarity-specific shaders for items

### Phase 3: Deep Mechanics (Weeks 7-9)
- [ ] Develop active crafting mini-game
- [ ] Implement affix generation system
- [ ] Build set bonus tracking
- [ ] Add reforging and stat locking

### Phase 4: Progression (Weeks 10-12)
- [ ] Forge leveling system
- [ ] Daily/weekly quest integration
- [ ] Economy balancing
- [ ] Recycling/disenchant feature

### Phase 5: Social Features (Weeks 13-15)
- [ ] Crafting orders system
- [ ] Blueprint discovery missions
- [ ] Leaderboards and achievements
- [ ] Prestige system

### Phase 6: Polish & Optimization (Weeks 16-18)
- [ ] Performance optimization (LOD, batching)
- [ ] Mobile responsiveness
- [ ] Accessibility features (colorblind modes, reduced motion)
- [ ] Analytics integration for tuning

---

## 7. Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| Daily Active Crafters | 60% of DAU | Analytics event tracking |
| Average Session Time in Forge | 8+ minutes | Session duration logs |
| Craft Completion Rate | >85% | Funnel analysis |
| Player Satisfaction (Crafting) | 4.5/5 stars | In-game survey |
| Revenue from Crafting | 25% of total IAP | Revenue analytics |

---

## 8. Risk Mitigation

| Risk | Impact | Mitigation Strategy |
|------|--------|---------------------|
| Crafting economy inflation | High | Strict material sinks, dynamic pricing |
| RNG frustration | Medium | Pity system (guaranteed crit after N fails) |
| Performance issues on low-end devices | Medium | Scalable VFX, optional 3D toggle |
| Content exhaustion | Medium | Procedural recipe generation, seasonal updates |

---

## 9. Open Questions for Review

1. Should active crafting mini-games be skill-based or purely RNG?
2. What's the optimal balance between free and premium crafting features?
3. How do we prevent pay-to-win perceptions while monetizing crafting?
4. Should there be cross-progression for crafting unlocks across accounts?
5. What anti-botting measures are needed for crafting economies?

---

**Document Version**: 1.0  
**Created For**: Aetherfall v2.1 Feature Planning  
**Status**: Pending AI Specialist Review  
