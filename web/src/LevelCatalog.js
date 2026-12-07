/**
 * LevelCatalog.js
 * Tekken-Style 8-Stage Multiverse Arcade Ladder progression catalog,
 * rotating Arena Theme metadata (Shibuya, Courtyard, Stark Rooftop, Metropolis),
 * and localStorage progression + unlockable boss persistence.
 */

import { UNLOCKABLE_FIGHTER_ID, unlockFighter } from "./CharacterCatalog.js";

export const ARENA_THEMES = {
  shibuya_gate: {
    id: "shibuya_gate",
    name: "SHIBUYA GATE",
    universe: "JJK",
    topHex: 0x162952,
    midHex: 0x7a4878,
    botHex: 0x141724,
    fogHex: 0x2a233d,
    ringHex: 0x38d8ff,
    rimHex: 0x6cb8ff,
    moteHex: 0xffc88a,
    floorHex: 0xd0d4e2,
    floorRoughness: 0.84,
    floorMetalness: 0.08,
    ringFloorHex: 0xd8e0f0,
    hemiSkyHex: 0x98bfff,
    hemiGroundHex: 0x342f40,
    sunColorHex: 0xffd7cc,
    sunIntensity: 1.9,
  },
  twilight_courtyard: {
    id: "twilight_courtyard",
    name: "TWILIGHT COURTYARD",
    universe: "JJK",
    topHex: 0x284b84,
    midHex: 0xdba88b,
    botHex: 0x232732,
    fogHex: 0xd8b8a4,
    ringHex: 0x28b8ff,
    rimHex: 0x88bcff,
    moteHex: 0xffc88a,
    floorHex: 0xffffff,
    floorRoughness: 0.84,
    floorMetalness: 0.06,
    ringFloorHex: 0xffffff,
    hemiSkyHex: 0xaad2ff,
    hemiGroundHex: 0x3b3536,
    sunColorHex: 0xffe7cb,
    sunIntensity: 2.35,
  },
  stark_rooftop: {
    id: "stark_rooftop",
    name: "STARK ROOFTOP",
    universe: "MARVEL",
    topHex: 0x0b1730,
    midHex: 0x1d4b88,
    botHex: 0x101826,
    fogHex: 0x18345c,
    ringHex: 0x45f0ff,
    rimHex: 0x52e8ff,
    moteHex: 0x62f0ff,
    floorHex: 0x788ea8,
    floorRoughness: 0.42,
    floorMetalness: 0.52,
    ringFloorHex: 0x98b4d2,
    hemiSkyHex: 0x8ad8ff,
    hemiGroundHex: 0x1d2738,
    sunColorHex: 0xd8f0ff,
    sunIntensity: 2.05,
  },
  metropolis: {
    id: "metropolis",
    name: "METROPOLIS SKYLINE",
    universe: "DC",
    topHex: 0x2268c4,
    midHex: 0xffbf70,
    botHex: 0x2b3042,
    fogHex: 0xf0be86,
    ringHex: 0xffc83b,
    rimHex: 0xffd278,
    moteHex: 0xffd27a,
    floorHex: 0xeedcb8,
    floorRoughness: 0.62,
    floorMetalness: 0.16,
    ringFloorHex: 0xfff0cc,
    hemiSkyHex: 0xc2e2ff,
    hemiGroundHex: 0x4b4032,
    sunColorHex: 0xffe0a8,
    sunIntensity: 2.6,
  },
  spartan_caldera: {
    id: "spartan_caldera",
    name: "TEMPLE OF SPARTA",
    universe: "GOD OF WAR",
    topHex: 0x1a0b0e,
    midHex: 0x8c2818,
    botHex: 0x12090c,
    fogHex: 0x2d1012,
    ringHex: 0xff5e2b,
    rimHex: 0xff8a3c,
    moteHex: 0xff6a30,
    floorHex: 0x5e4944,
    floorRoughness: 0.90,
    floorMetalness: 0.10,
    ringFloorHex: 0x78554a,
    hemiSkyHex: 0xff9a6e,
    hemiGroundHex: 0x2c1410,
    sunColorHex: 0xffb382,
    sunIntensity: 2.2,
  },
  cyber_neon_roof: {
    id: "cyber_neon_roof",
    name: "CYBER NEON SKYDECK",
    universe: "CYBER",
    topHex: 0x060b24,
    midHex: 0x421268,
    botHex: 0x080d1e,
    fogHex: 0x18103a,
    ringHex: 0xff2ec4,
    rimHex: 0x28f0ff,
    moteHex: 0x5cf6ff,
    floorHex: 0x586888,
    floorRoughness: 0.30,
    floorMetalness: 0.56,
    ringFloorHex: 0x6c7ea6,
    hemiSkyHex: 0x7ae2ff,
    hemiGroundHex: 0x281236,
    sunColorHex: 0xdcd2ff,
    sunIntensity: 1.85,
  },
  bifrost_glacier: {
    id: "bifrost_glacier",
    name: "FROZEN FJORD SANCTUM",
    universe: "MYTHIC",
    topHex: 0x041d2e,
    midHex: 0x166878,
    botHex: 0x0b1d2e,
    fogHex: 0x184860,
    ringHex: 0x70f8ff,
    rimHex: 0x52ffc8,
    moteHex: 0xa6f8ff,
    floorHex: 0x9ecae2,
    floorRoughness: 0.24,
    floorMetalness: 0.22,
    ringFloorHex: 0xb6e8ff,
    hemiSkyHex: 0x8ef8ff,
    hemiGroundHex: 0x1c384e,
    sunColorHex: 0xddf8ff,
    sunIntensity: 2.3,
  },
  sakura_bamboo_dojo: {
    id: "sakura_bamboo_dojo",
    name: "SHINOBI BAMBOO VALLEY",
    universe: "ANIME",
    topHex: 0x1a1026,
    midHex: 0xb84838,
    botHex: 0x1b1520,
    fogHex: 0x452632,
    ringHex: 0xff8a2b,
    rimHex: 0xffaa55,
    moteHex: 0xffaa66,
    floorHex: 0x887c68,
    floorRoughness: 0.80,
    floorMetalness: 0.06,
    ringFloorHex: 0x9a8c74,
    hemiSkyHex: 0xffc098,
    hemiGroundHex: 0x302624,
    sunColorHex: 0xffcb96,
    sunIntensity: 2.15,
  },
};

export const ARCADE_LADDER = [
  {
    id: "level_1",
    index: 1,
    stageTag: "STAGE 01",
    stageRole: "standard",
    arenaId: "shibuya_gate",
    arenaName: "SHIBUYA GATE",
    name: "SHIBUYA GATE · FIRST CLASH",
    rankLabel: "GRADE 1 / ROOKIE",
    thumbnail: "./assets/ui/stage_1_shibuya.jpg",
    description: "Best-of-3 multiverse opener. Master light-heavy chains, parries & dodge counters.",
    modifierBadge: "BEST OF 3 · SHIBUYA",
    aiDifficulty: "stage_1",
    enemyCharacterId: "gojo",
    enemyHp: 1000,
    enemyDamageMult: 0.90,
    enemyCeRegenMult: 1.00,
    enemyStartCe: 40,
    enemyCeRegen: 4.5,
    enemyStartDomain: 0,
    playerStartCe: 70,
    playerDomainMult: 1.15,
    roundTime: 99,
    bestOf: 3,
    enemyCanDomain: false,
  },
  {
    id: "level_2",
    index: 2,
    stageTag: "STAGE 02",
    stageRole: "standard",
    arenaId: "twilight_courtyard",
    arenaName: "TWILIGHT COURTYARD",
    name: "TWILIGHT COURTYARD · DUEL",
    rankLabel: "GRADE 1 / ROOKIE",
    thumbnail: "./assets/ui/stage_2_courtyard.jpg",
    description: "Rival adapts to repeated strings, sidesteps strikes, and fires cursed projectiles.",
    modifierBadge: "TECHNIQUE SURGE",
    aiDifficulty: "stage_2",
    enemyCharacterId: "sukuna",
    enemyHp: 1000,
    enemyDamageMult: 0.90,
    enemyCeRegenMult: 1.00,
    enemyStartCe: 50,
    enemyCeRegen: 4.5,
    enemyStartDomain: 15,
    playerStartCe: 70,
    playerDomainMult: 1.05,
    roundTime: 99,
    bestOf: 3,
    enemyCanDomain: false,
  },
  {
    id: "level_3",
    index: 3,
    stageTag: "STAGE 03",
    stageRole: "standard",
    arenaId: "stark_rooftop",
    arenaName: "STARK ROOFTOP",
    name: "STARK ROOFTOP · ARMOR TEST",
    rankLabel: "SEMI-SPECIAL / CONTENDER",
    thumbnail: "./assets/ui/stage_stark_rooftop.jpg",
    description: "Battle Iron Man MK-85 under Manhattan arc lights. Dodge Repulsor & Unibeam blasts.",
    modifierBadge: "STARK ROOFTOP · 1150 HP",
    aiDifficulty: "stage_3",
    enemyCharacterId: "iron_man",
    enemyHp: 1150,
    enemyDamageMult: 1.05,
    enemyCeRegenMult: 1.15,
    enemyStartCe: 60,
    enemyCeRegen: 5.5,
    enemyStartDomain: 25,
    playerStartCe: 70,
    playerDomainMult: 1.10,
    roundTime: 99,
    bestOf: 3,
    enemyCanDomain: true,
  },
  {
    id: "level_4",
    index: 4,
    stageTag: "STAGE 04",
    stageRole: "standard",
    arenaId: "metropolis",
    arenaName: "GOLDEN TOURNAMENT",
    name: "SUNSET ARENA · SAIYAN CLASH",
    rankLabel: "SEMI-SPECIAL / CONTENDER",
    thumbnail: "./assets/ui/stage_metropolis_skyline.jpg",
    description: "Challenge Son Goku at golden sunset. Watch for Dragon Fist guard-breaks and Kamehameha waves.",
    modifierBadge: "GOLDEN ARENA · 1150 HP",
    aiDifficulty: "stage_4",
    enemyCharacterId: "goku",
    enemyHp: 1150,
    enemyDamageMult: 1.05,
    enemyCeRegenMult: 1.15,
    enemyStartCe: 65,
    enemyCeRegen: 5.5,
    enemyStartDomain: 35,
    playerStartCe: 70,
    playerDomainMult: 1.10,
    roundTime: 99,
    bestOf: 3,
    enemyCanDomain: true,
  },
  {
    id: "level_5",
    index: 5,
    stageTag: "STAGE 05",
    stageRole: "standard",
    arenaId: "cyber_neon_roof",
    arenaName: "CYBER NEON SKYDECK",
    name: "NEON SKYDECK · SPECIAL GRADE",
    rankLabel: "SPECIAL GRADE / RIVAL",
    thumbnail: "./assets/ui/stage_cyber_neon_roof.jpg",
    description: "High-pressure counter AI deploys Domains and contests Arena Power-Up Relics.",
    modifierBadge: "SPECIAL GRADE · 1350 HP",
    aiDifficulty: "stage_5",
    enemyCharacterId: null, // Dynamic counter rival in CombatController/game
    enemyHp: 1350,
    enemyDamageMult: 1.20,
    enemyCeRegenMult: 1.30,
    enemyStartCe: 75,
    enemyCeRegen: 6.2,
    enemyStartDomain: 55,
    playerStartCe: 75,
    playerDomainMult: 1.15,
    roundTime: 99,
    bestOf: 3,
    enemyCanDomain: true,
  },
  {
    id: "level_6",
    index: 6,
    stageTag: "STAGE 06",
    stageRole: "rival",
    arenaId: "sakura_bamboo_dojo",
    arenaName: "SHINOBI BAMBOO VALLEY",
    name: "BAMBOO VALLEY · DESTINED RIVAL",
    rankLabel: "SPECIAL GRADE / RIVAL",
    thumbnail: "./assets/ui/stage_bamboo_valley.jpg",
    introQuote: "RIVAL ENCOUNTER · NO HOLDING BACK!",
    description: "Fated Rival Match! Relentless aggressive rival with pre-match clash intro & full kit.",
    modifierBadge: "RIVAL CLASH · 1350 HP",
    aiDifficulty: "stage_6",
    enemyCharacterId: null, // Uses getRivalCharacterId(playerCharId)
    enemyHp: 1350,
    enemyDamageMult: 1.20,
    enemyCeRegenMult: 1.30,
    enemyStartCe: 85,
    enemyCeRegen: 6.4,
    enemyStartDomain: 65,
    playerStartCe: 75,
    playerDomainMult: 1.20,
    roundTime: 99,
    bestOf: 3,
    enemyCanDomain: true,
  },
  {
    id: "level_7",
    index: 7,
    stageTag: "STAGE 07",
    stageRole: "sub_boss",
    arenaId: "spartan_caldera",
    arenaName: "TEMPLE OF SPARTA",
    name: "SUB-BOSS · CALDERA OF CALAMITY",
    rankLabel: "SUB-BOSS",
    thumbnail: "./assets/ui/stage_spartan_caldera.jpg",
    introQuote: "SUB-BOSS · RYOMEN SUKUNA DESCENDS",
    description: "Sub-Boss gauntlet trial. 1600 HP Shrine barrage, rapid Dismantle & Malevolent Shrine.",
    modifierBadge: "SUB-BOSS · 1600 HP",
    aiDifficulty: "stage_7",
    enemyCharacterId: "sukuna",
    enemyHp: 1600,
    enemyDamageMult: 1.30,
    enemyCeRegenMult: 1.45,
    enemyStartCe: 95,
    enemyCeRegen: 6.8,
    enemyStartDomain: 78,
    playerStartCe: 85,
    playerDomainMult: 1.25,
    roundTime: 99,
    bestOf: 3,
    enemyCanDomain: true,
  },
  {
    id: "level_8",
    index: 8,
    stageTag: "STAGE 08",
    stageRole: "final_boss",
    arenaId: "bifrost_glacier",
    arenaName: "FROZEN FJORD SANCTUM",
    name: "FINAL BOSS · SORCERER KILLER",
    rankLabel: "LEGENDARY FINAL BOSS",
    thumbnail: "./assets/ui/stage_bifrost_glacier.jpg",
    introQuote: "FINAL BOSS · ZERO CURSED ENERGY APEX",
    description: "Final Arcade Raid! 2000 HP, 1.35x speed, Phase 2 Enrage, ISOH Nullify & Fury Cut.",
    modifierBadge: "FINAL BOSS · 2000 HP",
    aiDifficulty: "legendary",
    enemyCharacterId: "toji",
    enemyHp: 2000,
    enemySpeedMult: 1.35,
    enemyDamageMult: 1.40,
    enemyCeRegenMult: 1.60,
    enemyStartCe: 80,
    enemyCeRegen: 7.2,
    enemyStartDomain: 60,
    playerStartCe: 88,
    playerDomainMult: 1.30,
    roundTime: 99,
    bestOf: 3,
    enemyCanDomain: true,
    isBossRaid: true,
    rewardUnlockFighter: UNLOCKABLE_FIGHTER_ID,
  },
];

// Keep backward-compatible alias for imports expecting PLAY_LEVELS
export const PLAY_LEVELS = ARCADE_LADDER;

export function getLevelById(levelId) {
  return ARCADE_LADDER.find((l) => l.id === levelId) || ARCADE_LADDER[0];
}

export function getArenaTheme(arenaId) {
  return ARENA_THEMES[arenaId] || ARENA_THEMES.twilight_courtyard;
}

const PROGRESS_KEY = "JJK_Arena_LevelProgress_v1";
const memoryLevelProgress = {};

export function loadLevelProgress() {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(PROGRESS_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        Object.assign(memoryLevelProgress, parsed);
      }
    }
  } catch (_) {}
  return { ...memoryLevelProgress };
}

export function getArcadeHighestUnlockedRung() {
  const prog = loadLevelProgress();
  let highest = 1;
  for (const st of ARCADE_LADDER) {
    if (prog[st.id]?.cleared) {
      highest = Math.max(highest, Math.min(ARCADE_LADDER.length, st.index + 1));
    }
  }
  return highest;
}

export function saveLevelResult(levelId, won, hpRatioRemaining = 0) {
  const prog = loadLevelProgress();
  if (!won) return prog;
  const lvl = ARCADE_LADDER.find((l) => l.id === levelId);
  if (!lvl) return prog;
  const prev = prog[levelId] || { cleared: false, stars: 0 };
  const stars = hpRatioRemaining >= 0.65 ? 3 : hpRatioRemaining >= 0.30 ? 2 : 1;
  const entry = {
    cleared: true,
    stars: Math.max(prev.stars || 0, stars),
  };
  prog[levelId] = entry;
  memoryLevelProgress[levelId] = entry;

  if (lvl.rewardUnlockFighter) {
    unlockFighter(lvl.rewardUnlockFighter);
    prog._arcadeCleared = true;
    memoryLevelProgress._arcadeCleared = true;
  }

  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(prog));
    }
  } catch (_) {}
  return prog;
}
