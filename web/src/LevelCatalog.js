/**
 * LevelCatalog.js
 * Playable progressive stage levels (Play Levels) with distinct enemy ranks,
 * battlefield modifiers, Domain rules, and local progression star saving.
 */

export const PLAY_LEVELS = [
  {
    id: "level_1",
    index: 1,
    name: "SHIBUYA GATE · FIRST CLASH",
    stageTag: "STAGE 01",
    rankLabel: "GRADE 1 WARMUP",
    thumbnail: "./assets/ui/stage_1_shibuya.jpg",
    description: "Master light-heavy chains, parries & dodge counters against an awakened rival.",
    modifierBadge: "+15% DOMAIN BUILD",
    aiDifficulty: "easy",
    enemyHp: 850,
    enemyDamageMult: 0.82,
    enemyStartCe: 35,
    enemyCeRegen: 3.2,
    enemyStartDomain: 0,
    playerStartCe: 75,
    playerDomainMult: 1.15,
    roundTime: 99,
    enemyCanDomain: false,
  },
  {
    id: "level_2",
    index: 2,
    name: "TWILIGHT COURTYARD · CURSED DUEL",
    stageTag: "STAGE 02",
    rankLabel: "SEMI-SPECIAL GRADE",
    thumbnail: "./assets/ui/stage_2_courtyard.jpg",
    description: "Rival adapts to repeated moves, sidesteps strikes, and fires signature techniques.",
    modifierBadge: "TECHNIQUE SURGE",
    aiDifficulty: "normal",
    enemyHp: 1050,
    enemyDamageMult: 0.96,
    enemyStartCe: 55,
    enemyCeRegen: 4.5,
    enemyStartDomain: 15,
    playerStartCe: 70,
    playerDomainMult: 1.05,
    roundTime: 99,
    enemyCanDomain: false,
  },
  {
    id: "level_3",
    index: 3,
    name: "SHRINE & INFINITY · DOMAIN TRIAL",
    stageTag: "STAGE 03",
    rankLabel: "SPECIAL GRADE",
    thumbnail: "./assets/ui/stage_3_domain.jpg",
    description: "Opponent arrives with rising Domain pressure and deploys their Domain Expansion.",
    modifierBadge: "DOMAIN ACTIVE",
    aiDifficulty: "normal",
    enemyHp: 1220,
    enemyDamageMult: 1.0,
    enemyStartCe: 65,
    enemyCeRegen: 5.2,
    enemyStartDomain: 50,
    playerStartCe: 70,
    playerDomainMult: 1.1,
    roundTime: 99,
    enemyCanDomain: true,
  },
  {
    id: "level_4",
    index: 4,
    name: "SHINJUKU SHOWDOWN · OVERDRIVE",
    stageTag: "STAGE 04",
    rankLabel: "APEX SORCERER",
    thumbnail: "./assets/ui/stage_4_shinjuku.jpg",
    description: "Aggressive counters, tight guard breaks, and relentless cursed energy recovery.",
    modifierBadge: "1.4x RIVAL CE",
    aiDifficulty: "hard",
    enemyHp: 1420,
    enemyDamageMult: 1.08,
    enemyStartCe: 80,
    enemyCeRegen: 6.2,
    enemyStartDomain: 60,
    playerStartCe: 75,
    playerDomainMult: 1.15,
    roundTime: 110,
    enemyCanDomain: true,
  },
  {
    id: "level_5",
    index: 5,
    name: "CALAMITY KING · FINAL SANCTUM",
    stageTag: "STAGE 05",
    rankLabel: "FINAL BOSS",
    thumbnail: "./assets/ui/stage_5_sanctum.jpg",
    description: "Maximum-rank duel. Defeat the King of Curses or the Honored One at full power.",
    modifierBadge: "BOSS RAID · 1680 HP",
    aiDifficulty: "hard",
    enemyHp: 1680,
    enemyDamageMult: 1.15,
    enemyStartCe: 95,
    enemyCeRegen: 7.0,
    enemyStartDomain: 78,
    playerStartCe: 85,
    playerDomainMult: 1.25,
    roundTime: 120,
    enemyCanDomain: true,
  },
  {
    id: "level_6",
    index: 6,
    name: "SORCERER KILLER · TOJI FUSHIGURO",
    stageTag: "STAGE 06",
    rankLabel: "LEGENDARY BOSS",
    thumbnail: "./assets/ui/portrait_toji.jpg",
    description: "Peak Heavenly Restriction. 1.35x speed, ISOH buff nullification, Fly Head ambushes & Fury Cut.",
    modifierBadge: "LEGENDARY · 2200 HP",
    aiDifficulty: "legendary",
    enemyCharacterId: "toji",
    enemyHp: 2200,
    enemySpeedMult: 1.35,
    enemyDamageMult: 1.22,
    enemyStartCe: 70,
    enemyCeRegen: 9.0,
    enemyStartDomain: 55,
    playerStartCe: 88,
    playerDomainMult: 1.30,
    roundTime: 135,
    enemyCanDomain: true,
    isBossRaid: true,
  },
];

export function getLevelById(levelId) {
  return PLAY_LEVELS.find((l) => l.id === levelId) || PLAY_LEVELS[0];
}

const PROGRESS_KEY = "JJK_Arena_LevelProgress_v1";

export function loadLevelProgress() {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(PROGRESS_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch (_) {}
  return {};
}

export function saveLevelResult(levelId, won, hpRatioRemaining = 0) {
  const prog = loadLevelProgress();
  if (!won) return prog;
  const prev = prog[levelId] || { cleared: false, stars: 0 };
  const stars = hpRatioRemaining >= 0.7 ? 3 : hpRatioRemaining >= 0.35 ? 2 : 1;
  prog[levelId] = {
    cleared: true,
    stars: Math.max(prev.stars || 0, stars),
  };
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(prog));
    }
  } catch (_) {}
  return prog;
}
