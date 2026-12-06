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
    sunIntensity: 2.6,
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
    thumbnail: "./assets/ui/stage_4_shinjuku.jpg",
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
    thumbnail: "./assets/ui/stage_3_domain.jpg",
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
    arenaId: "shibuya_gate",
    arenaName: "SHIBUYA GATE",
    name: "SHIBUYA · SPECIAL GRADE CLASH",
    rankLabel: "SPECIAL GRADE / RIVAL",
    thumbnail: "./assets/ui/stage_1_shibuya.jpg",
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
    arenaId: "twilight_courtyard",
    arenaName: "TWILIGHT COURTYARD",
    name: "RIVAL MATCH · DESTINED FOE",
    rankLabel: "SPECIAL GRADE / RIVAL",
    thumbnail: "./assets/ui/portrait_gojo.jpg",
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
    arenaId: "shibuya_gate",
    arenaName: "SHIBUYA GATE",
    name: "SUB-BOSS · KING OF CURSES",
    rankLabel: "SUB-BOSS",
    thumbnail: "./assets/ui/stage_5_sanctum.jpg",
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
    arenaId: "twilight_courtyard",
    arenaName: "TWILIGHT COURTYARD",
    name: "FINAL BOSS · SORCERER KILLER",
    rankLabel: "LEGENDARY FINAL BOSS",
    thumbnail: "./assets/ui/portrait_toji.jpg",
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
  const prev = prog[levelId] || { cleared: false, stars: 0 };
  const stars = hpRatioRemaining >= 0.65 ? 3 : hpRatioRemaining >= 0.30 ? 2 : 1;
  const entry = {
    cleared: true,
    stars: Math.max(prev.stars || 0, stars),
  };
  prog[levelId] = entry;
  memoryLevelProgress[levelId] = entry;

  const lvl = ARCADE_LADDER.find((l) => l.id === levelId);
  if (lvl?.rewardUnlockFighter) {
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
