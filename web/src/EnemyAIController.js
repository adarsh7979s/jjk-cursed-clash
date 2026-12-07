/**
 * EnemyAIController.js
 * Adaptive, Competitive, Level-Scaling Fighting AI (`AdaptiveCombatAI`) +
 * Rolling Player Behavior Analyzer (`PlayerBehaviorProfiler`) +
 * Progressive Stage 1-8 & Preset `DIFFICULTY_PROFILES`.
 *
 * Exports `EnemyAIController` as an alias of `AdaptiveCombatAI` for clean compatibility.
 */

import { getCharacterProfile, getFighterAiConfig } from "./CharacterCatalog.js";

export const AI_STATES = {
  IDLE: "IDLE",
  DECIDE: "DECIDE",
  NEUTRAL_FOOTSIES: "NEUTRAL_FOOTSIES",
  APPROACH: "APPROACH",
  APPROACH_BLITZ: "APPROACH_BLITZ",
  PRESSURE_COMBO: "PRESSURE_COMBO",
  ZONE_SPECIAL: "ZONE_SPECIAL",
  DEFEND_BLOCK: "DEFEND_BLOCK",
  GUARD_PRESERVE_DISENGAGE: "GUARD_PRESERVE_DISENGAGE",
  GUARD_PUNISH_BLITZ: "GUARD_PUNISH_BLITZ",
  EVADE_DASH: "EVADE_DASH",
  WHIFF_PUNISH: "WHIFF_PUNISH",
  ULTIMATE_SETUP: "ULTIMATE_SETUP",
  HITSTUN: "HITSTUN",
  KNOCKDOWN: "KNOCKDOWN",
  RECOVERY: "RECOVERY",
  COUNTERATTACK: "COUNTERATTACK",
  RETREAT: "RETREAT",

  // Legacy aliases preserved for UI badges & existing unit tests
  APPROACHING: "APPROACH",
  SPACING: "NEUTRAL_FOOTSIES",
  ATTACKING: "PRESSURE_COMBO",
  BLOCKING: "DEFEND_BLOCK",
  DODGING: "EVADE_DASH",
  COUNTERATTACKING: "COUNTERATTACK",
  RECOVERING: "RECOVERY",
  STUNNED: "HITSTUN",
  KNOCKED_DOWN: "KNOCKDOWN",
  USING_SPECIAL: "ZONE_SPECIAL",
  RETREATING: "RETREAT",
};

const TRANSIENT_WATCHDOG_LIMITS = {
  [AI_STATES.HITSTUN]: 2.5,
  [AI_STATES.KNOCKDOWN]: 2.5,
  [AI_STATES.PRESSURE_COMBO]: 2.5,
  [AI_STATES.RECOVERY]: 2.5,
  [AI_STATES.DEFEND_BLOCK]: 2.5,
  [AI_STATES.GUARD_PRESERVE_DISENGAGE]: 2.0,
  [AI_STATES.GUARD_PUNISH_BLITZ]: 2.0,
  [AI_STATES.APPROACH_BLITZ]: 2.0,
  [AI_STATES.EVADE_DASH]: 2.5,
  [AI_STATES.WHIFF_PUNISH]: 2.5,
  [AI_STATES.COUNTERATTACK]: 2.5,
  [AI_STATES.RETREAT]: 2.5,
  [AI_STATES.ZONE_SPECIAL]: 4.0,
  [AI_STATES.ULTIMATE_SETUP]: 4.0,
};

// Pre-allocated zero-GC scratch vectors for AI vector math
const _aiToPlayer = { x: 0, z: 0 };
const _aiTangent = { x: 0, z: 0 };

/**
 * Progressive Stage 1-8 + Quick-Match Preset Difficulty Profiles
 */
export const DIFFICULTY_PROFILES = {
  stage_1: {
    id: "stage_1",
    tierName: "GRADE 1 / ROOKIE",
    label: "STAGE 1 · GRADE 1",
    stageRange: [1, 2],
    reactionDelaySec: 0.38,
    blockChance: 0.20,
    dodgeChance: 0.15,
    perfectBlockRatio: 0.08,
    counterChance: 0.24,
    comboExtendChance: 0.35,
    maxComboChain: 2,
    allowSpecialCancel: false,
    specialChance: 0.18,
    whiffPunishChance: 0.22,
    throwVsBlockChance: 0.18,
    aggressionBase: 0.52,
    decideInterval: 0.28,
    adaptSpeed: 0.30,
    comboBreakerHits: 4,
    turtleThresholdSec: 1.4,
    hpMult: 1.0,
    damageMult: 0.90,
    ceRegenMult: 1.0,
    hasPhase2Enrage: false,
  },
  stage_2: {
    id: "stage_2",
    tierName: "GRADE 1 / ROOKIE",
    label: "STAGE 2 · ROOKIE",
    stageRange: [1, 2],
    reactionDelaySec: 0.32,
    blockChance: 0.20,
    dodgeChance: 0.15,
    perfectBlockRatio: 0.10,
    counterChance: 0.30,
    comboExtendChance: 0.45,
    maxComboChain: 2,
    allowSpecialCancel: false,
    specialChance: 0.24,
    whiffPunishChance: 0.32,
    throwVsBlockChance: 0.25,
    aggressionBase: 0.58,
    decideInterval: 0.25,
    adaptSpeed: 0.30,
    comboBreakerHits: 4,
    turtleThresholdSec: 1.4,
    hpMult: 1.0,
    damageMult: 0.90,
    ceRegenMult: 1.0,
    hasPhase2Enrage: false,
  },
  stage_3: {
    id: "stage_3",
    tierName: "SEMI-SPECIAL / CONTENDER",
    label: "STAGE 3 · CONTENDER",
    stageRange: [3, 4],
    reactionDelaySec: 0.26,
    blockChance: 0.40,
    dodgeChance: 0.30,
    perfectBlockRatio: 0.16,
    counterChance: 0.48,
    comboExtendChance: 0.62,
    maxComboChain: 3,
    allowSpecialCancel: true,
    specialChance: 0.36,
    whiffPunishChance: 0.56,
    throwVsBlockChance: 0.44,
    aggressionBase: 0.68,
    decideInterval: 0.20,
    adaptSpeed: 0.60,
    comboBreakerHits: 3,
    turtleThresholdSec: 1.4,
    hpMult: 1.15,
    damageMult: 1.05,
    ceRegenMult: 1.15,
    hasPhase2Enrage: false,
  },
  stage_4: {
    id: "stage_4",
    tierName: "SEMI-SPECIAL / CONTENDER",
    label: "STAGE 4 · CONTENDER",
    stageRange: [3, 4],
    reactionDelaySec: 0.22,
    blockChance: 0.40,
    dodgeChance: 0.30,
    perfectBlockRatio: 0.20,
    counterChance: 0.55,
    comboExtendChance: 0.70,
    maxComboChain: 3,
    allowSpecialCancel: true,
    specialChance: 0.42,
    whiffPunishChance: 0.64,
    throwVsBlockChance: 0.50,
    aggressionBase: 0.74,
    decideInterval: 0.18,
    adaptSpeed: 0.60,
    comboBreakerHits: 3,
    turtleThresholdSec: 1.4,
    hpMult: 1.15,
    damageMult: 1.05,
    ceRegenMult: 1.15,
    hasPhase2Enrage: false,
  },
  stage_5: {
    id: "stage_5",
    tierName: "SPECIAL GRADE / RIVAL",
    label: "STAGE 5 · SPECIAL GRADE",
    stageRange: [5, 6],
    reactionDelaySec: 0.18,
    blockChance: 0.58,
    dodgeChance: 0.48,
    perfectBlockRatio: 0.28,
    counterChance: 0.70,
    comboExtendChance: 0.84,
    maxComboChain: 4,
    allowSpecialCancel: true,
    specialChance: 0.54,
    whiffPunishChance: 0.78,
    throwVsBlockChance: 0.68,
    aggressionBase: 0.84,
    decideInterval: 0.14,
    adaptSpeed: 0.85,
    comboBreakerHits: 3,
    turtleThresholdSec: 1.4,
    hpMult: 1.35,
    damageMult: 1.20,
    ceRegenMult: 1.30,
    hasPhase2Enrage: false,
  },
  stage_6: {
    id: "stage_6",
    tierName: "SPECIAL GRADE / RIVAL",
    label: "STAGE 6 · RIVAL",
    stageRange: [5, 6],
    reactionDelaySec: 0.15,
    blockChance: 0.58,
    dodgeChance: 0.48,
    perfectBlockRatio: 0.34,
    counterChance: 0.78,
    comboExtendChance: 0.88,
    maxComboChain: 4,
    allowSpecialCancel: true,
    specialChance: 0.60,
    whiffPunishChance: 0.82,
    throwVsBlockChance: 0.74,
    aggressionBase: 0.88,
    decideInterval: 0.12,
    adaptSpeed: 0.85,
    comboBreakerHits: 3,
    turtleThresholdSec: 1.4,
    hpMult: 1.35,
    damageMult: 1.20,
    ceRegenMult: 1.30,
    hasPhase2Enrage: false,
  },
  stage_7: {
    id: "stage_7",
    tierName: "SUB-BOSS",
    label: "STAGE 7 · SUB-BOSS",
    stageRange: [7, 7],
    reactionDelaySec: 0.13,
    blockChance: 0.68,
    dodgeChance: 0.60,
    perfectBlockRatio: 0.40,
    counterChance: 0.84,
    comboExtendChance: 0.92,
    maxComboChain: 5,
    allowSpecialCancel: true,
    specialChance: 0.68,
    whiffPunishChance: 0.88,
    throwVsBlockChance: 0.80,
    aggressionBase: 0.92,
    decideInterval: 0.10,
    adaptSpeed: 1.00,
    comboBreakerHits: 3,
    turtleThresholdSec: 1.35,
    hpMult: 1.60,
    damageMult: 1.30,
    ceRegenMult: 1.45,
    hasPhase2Enrage: true,
  },
  stage_8: {
    id: "stage_8",
    tierName: "LEGENDARY FINAL BOSS",
    label: "STAGE 8 · FINAL BOSS",
    stageRange: [8, 8],
    reactionDelaySec: 0.095,
    blockChance: 0.76,
    dodgeChance: 0.70,
    perfectBlockRatio: 0.48,
    counterChance: 0.92,
    comboExtendChance: 0.96,
    maxComboChain: 5,
    allowSpecialCancel: true,
    specialChance: 0.76,
    whiffPunishChance: 0.95,
    throwVsBlockChance: 0.88,
    aggressionBase: 0.97,
    decideInterval: 0.085,
    adaptSpeed: 1.25,
    comboBreakerHits: 3,
    turtleThresholdSec: 1.25,
    hpMult: 2.00,
    damageMult: 1.40,
    ceRegenMult: 1.60,
    hasPhase2Enrage: true,
  },
};

// Direct preset mappings sharing exact balanced tier parameters
DIFFICULTY_PROFILES.easy = {
  ...DIFFICULTY_PROFILES.stage_1,
  id: "easy",
  label: "EASY",
  reactionDelaySec: 0.35,
};
DIFFICULTY_PROFILES.normal = {
  ...DIFFICULTY_PROFILES.stage_3,
  id: "normal",
  label: "NORMAL",
  reactionDelaySec: 0.24,
};
DIFFICULTY_PROFILES.hard = {
  ...DIFFICULTY_PROFILES.stage_5,
  id: "hard",
  label: "HARD",
  reactionDelaySec: 0.165,
};
DIFFICULTY_PROFILES.legendary = {
  ...DIFFICULTY_PROFILES.stage_8,
  id: "legendary",
  label: "LEGENDARY",
};

export function getDifficultyProfile(diffOrStage) {
  if (typeof diffOrStage === "number") {
    const idx = Math.max(1, Math.min(8, Math.round(diffOrStage)));
    return DIFFICULTY_PROFILES[`stage_${idx}`] || DIFFICULTY_PROFILES.normal;
  }
  if (diffOrStage && typeof diffOrStage === "object") {
    if (diffOrStage.index) {
      const idx = Math.max(1, Math.min(8, Math.round(diffOrStage.index)));
      if (DIFFICULTY_PROFILES[`stage_${idx}`]) return DIFFICULTY_PROFILES[`stage_${idx}`];
    }
    return DIFFICULTY_PROFILES[diffOrStage.aiDifficulty] || DIFFICULTY_PROFILES.normal;
  }
  const key = String(diffOrStage || "normal").toLowerCase();
  if (key === "medium") return DIFFICULTY_PROFILES.normal;
  return DIFFICULTY_PROFILES[key] || DIFFICULTY_PROFILES.normal;
}

/**
 * Rolling Player Behavior Profiler
 * Analyzes last 12 seconds / 8-12 player actions & live damage/round momentum to adapt AI weights.
 */
export class PlayerBehaviorProfiler {
  constructor() {
    this._idCounts = new Map();
    this._catCounts = { light: 0, heavy: 0, special: 0, block: 0, dash: 0, jump: 0 };
    this._weightsCache = {
      sampleSize: 0,
      spammedActionId: null,
      spammedCategory: null,
      spamShare: 0,
      spamDetected: false,
      spamDefenseBonus: 0,
      gapCloseBonus: 0,
      isTurtling: false,
      guardBreakWeight: 0,
      flankDashWeight: 0,
      isHyperAggressive: false,
      parryCounterWeight: 0,
      armorReversalWeight: 0,
      momentumTightened: false,
      reactionMult: 1.0,
      extraComboTier: 0,
    };
    this._tickOut = { turtleTriggered: false };
    this.reset();
  }

  reset(keepMomentum = false) {
    this.elapsedSec = 0;
    this.actions = []; // { time, category, actionId }
    this.continuousBlockSec = 0;
    this.consecutiveBlockedStrings = 0;
    this.lastPlayerHpSeen = null;
    this.lastEnemyHpSeen = null;
    this.totalPlayerDamageDealt = 0;
    this.totalPlayerDamageTaken = 0;
    this._dirty = true;
    this._lastEvalTime = -1;
    if (!keepMomentum) {
      this.playerMaxComboStreak = 0;
      this.roundWinHpRatio = 0;
      this.momentumActive = false;
    }
  }

  recordPlayerAction(category, actionId = "") {
    const cleanCat = String(category || "light");
    const cleanId = String(actionId || cleanCat);
    this.actions.push({ time: this.elapsedSec, category: cleanCat, actionId: cleanId });
    this._dirty = true;
    this._prune();
  }

  recordBlockedString() {
    this.consecutiveBlockedStrings += 1;
    this._dirty = true;
  }

  clearBlockedStrings() {
    if (this.consecutiveBlockedStrings !== 0) {
      this.consecutiveBlockedStrings = 0;
      this._dirty = true;
    }
  }

  recordRoundResult({ playerWonRound = false, playerHpRatio = 0, maxComboStreak = 0 } = {}) {
    this.playerMaxComboStreak = Math.max(this.playerMaxComboStreak, maxComboStreak || 0);
    if (playerWonRound) {
      this.roundWinHpRatio = Math.max(this.roundWinHpRatio, playerHpRatio || 0);
    }
    if ((playerWonRound && playerHpRatio > 0.65) || this.playerMaxComboStreak >= 5) {
      this.momentumActive = true;
    }
    this._dirty = true;
  }

  recordPlayerComboStreak(comboCount) {
    if (comboCount > this.playerMaxComboStreak) {
      this.playerMaxComboStreak = comboCount;
    }
    if (comboCount >= 5) {
      this.momentumActive = true;
    }
    this._dirty = true;
  }

  _prune() {
    const cutoff = this.elapsedSec - 12.0;
    while (this.actions.length > 0 && (this.actions[0].time < cutoff || this.actions.length > 12)) {
      this.actions.shift();
    }
  }

  tick(dt, playerFighter, enemyFighter, turtleThresholdSec = 1.4) {
    this.elapsedSec += Math.max(0, dt);

    if (playerFighter?.isBlocking) {
      const wasBelow = this.continuousBlockSec <= turtleThresholdSec;
      this.continuousBlockSec += dt;
      if (wasBelow && this.continuousBlockSec > turtleThresholdSec) this._dirty = true;
    } else if (this.continuousBlockSec !== 0) {
      this.continuousBlockSec = 0;
      this._dirty = true;
    }

    if (playerFighter?.health && enemyFighter?.health) {
      if (this.lastPlayerHpSeen !== null && playerFighter.health.hp < this.lastPlayerHpSeen) {
        this.totalPlayerDamageTaken += this.lastPlayerHpSeen - playerFighter.health.hp;
      }
      if (this.lastEnemyHpSeen !== null && enemyFighter.health.hp < this.lastEnemyHpSeen) {
        this.totalPlayerDamageDealt += this.lastEnemyHpSeen - enemyFighter.health.hp;
      }
      this.lastPlayerHpSeen = playerFighter.health.hp;
      this.lastEnemyHpSeen = enemyFighter.health.hp;
    }

    const perfRatio = (this.totalPlayerDamageDealt + 40) / (this.totalPlayerDamageTaken + 40);
    if (!this.momentumActive && perfRatio >= 2.1 && this.totalPlayerDamageDealt >= 220) {
      this.momentumActive = true;
      this._dirty = true;
    }

    this._tickOut.turtleTriggered = this.continuousBlockSec > turtleThresholdSec;
    return this._tickOut;
  }

  /**
   * Computes live AI counter-adaptation weights from recent player tendencies (reusing pooled containers).
   */
  getWeights(adaptSpeed = 1.0, turtleThresholdSec = 1.4, dist = 3.0) {
    this._prune();
    const len = this.actions.length;
    const startIdx = Math.max(0, len - 8);
    const total = len - startIdx;

    const idCounts = this._idCounts;
    idCounts.clear();
    const catCounts = this._catCounts;
    catCounts.light = 0;
    catCounts.heavy = 0;
    catCounts.special = 0;
    catCounts.block = 0;
    catCounts.dash = 0;
    catCounts.jump = 0;

    let totalWeight = 0;
    for (let i = startIdx; i < len; i++) {
      const a = this.actions[i];
      const age = Math.max(0, this.elapsedSec - (a.time || 0));
      const w = Math.exp(-0.12 * age);
      idCounts.set(a.actionId, (idCounts.get(a.actionId) || 0) + w);
      if (a.category in catCounts) catCounts[a.category] += w;
      totalWeight += w;
    }

    let spammedActionId = null;
    let spammedCategory = null;
    let spamShare = 0;
    if (total >= 3 && totalWeight > 0) {
      for (const [id, count] of idCounts.entries()) {
        const share = count / totalWeight;
        if (share > 0.45 && share > spamShare) {
          spamShare = share;
          spammedActionId = id;
        }
      }
      if (spammedActionId) {
        for (let i = startIdx; i < len; i++) {
          if (this.actions[i].actionId === spammedActionId) {
            spammedCategory = this.actions[i].category;
            break;
          }
        }
      }
    }

    const spamDetected = spamShare > 0.45;
    const spamDefenseBonus = spamDetected ? 0.35 * Math.min(1.25, adaptSpeed) : 0;
    const gapCloseBonus = spamDetected && spammedCategory === "special" ? 0.38 * adaptSpeed : (spamDetected ? 0.25 * adaptSpeed : 0);

    const isTurtling = this.continuousBlockSec > turtleThresholdSec || this.consecutiveBlockedStrings >= 3;
    const guardBreakWeight = isTurtling ? 0.55 * Math.max(0.45, adaptSpeed) : 0;
    const flankDashWeight = isTurtling ? 0.48 * Math.max(0.45, adaptSpeed) : 0;

    const offenseTotal = catCounts.light + catCounts.heavy + catCounts.special;
    const attackRatio = totalWeight > 0 ? offenseTotal / totalWeight : 0;
    const blockRatio = totalWeight > 0 ? catCounts.block / totalWeight : 0;
    const isHyperAggressive = total >= 4 && attackRatio >= 0.72 && blockRatio < 0.14 && dist < 4.2;
    const parryCounterWeight = isHyperAggressive ? 0.34 * adaptSpeed : 0;
    const armorReversalWeight = isHyperAggressive ? 0.32 * adaptSpeed : 0;

    const w = this._weightsCache;
    w.sampleSize = total;
    w.spammedActionId = spammedActionId;
    w.spammedCategory = spammedCategory;
    w.spamShare = spamShare;
    w.spamDetected = spamDetected;
    w.spamDefenseBonus = spamDefenseBonus;
    w.gapCloseBonus = gapCloseBonus;
    w.isTurtling = isTurtling;
    w.guardBreakWeight = guardBreakWeight;
    w.flankDashWeight = flankDashWeight;
    w.isHyperAggressive = isHyperAggressive;
    w.parryCounterWeight = parryCounterWeight;
    w.armorReversalWeight = armorReversalWeight;
    w.momentumTightened = this.momentumActive;
    w.reactionMult = this.momentumActive ? 0.80 : 1.0;
    w.extraComboTier = this.momentumActive ? 1 : 0;
    this._dirty = false;
    return w;
  }
}

function classifyPlayerState(playerFighter) {
  if (!playerFighter) return "NEUTRAL";
  if (playerFighter.currentCast || playerFighter.castLockTimer > 0) return "SPECIAL_CAST";
  if (playerFighter.currentMove) {
    const ph = playerFighter.movePhase || "startup";
    if (ph === "recovery") return "ATTACK_RECOVERY";
    if (ph === "active") return "ATTACK_ACTIVE";
    return "ATTACK_STARTUP";
  }
  if (playerFighter.isBlocking) return "BLOCKING";
  if (playerFighter.isDashing || playerFighter.isDodging) return "DASHING";
  return "NEUTRAL";
}

export class AdaptiveCombatAI {
  constructor(difficultyOrStage = "normal", rng = Math.random) {
    this.rng = rng;
    this.canDomain = true;
    this.adaptivePressureMult = 1.0;
    this.levelIndex = null;
    this.profiler = new PlayerBehaviorProfiler();
    this.stateHistory = [];
    this._intent = { moveX: 0, moveZ: 0, sprint: false, blockHeld: false, actions: [] };
    this._scoreCtx = {};
    this._utilityCadenceAccum = 0.09;
    this.setDifficulty(difficultyOrStage);
    this.reset();
  }

  setAdaptivePressure(mult = 1.0) {
    this.adaptivePressureMult = Math.max(0.8, Math.min(1.15, Number(mult) || 1.0));
  }

  setDifficulty(diffOrStage) {
    this.difficulty = getDifficultyProfile(diffOrStage);
  }

  setLevelModifiers(levelSpec) {
    if (!levelSpec) return;
    this.levelIndex = levelSpec.index || null;
    this.setDifficulty(levelSpec);
    this.canDomain = levelSpec.enemyCanDomain !== false;
  }

  reset(keepProfilerMomentum = false) {
    this.state = AI_STATES.IDLE;
    this.prevState = AI_STATES.IDLE;
    this.stateElapsedTime = 0;
    this.stateTimer = 0.22;
    this.decideCooldown = 0.14;
    this.strafeSign = 1;
    this.pendingReaction = null;
    this.comboQueue = [];
    this.lastObservedPlayerSwing = null;
    this.lastObservedPlayerCast = "";
    this.hitstunTimer = 0;
    this.isBusy = false;
    this.actionLocked = false;
    this.consecutiveHitsTaken = 0;
    this.consecutiveHitWindowTimer = 0;
    this.comboBreakerCooldown = 0;
    this.evasionCooldown = 0;
    this.queuedFuryCombo = false;
    this.enrageTriggered = false;
    this.watchdogResets = 0;
    this._utilityCadenceAccum = 0.09;
    this.guardDisengageHoldTimer = 0;
    this.guardBreakReactionTimer = 0;
    this.lastPlayerGuardCrushSeen = false;
    this.kiteDurationSec = 0;
    this.lowThreatNoSwingSec = 0;
    this.selfGuardEvadeDelay = 0;
    this.guardPunishKind = "amber";
    this.trainingNeutralTimer = 0;
    this.trainingCounterCooldown = 0;
    this.trainingStunExitTimer = 0;
    this.trainingWasInStun = false;
    this.trainingCounterRep = 0;
    this.trainingCloseIdleTimer = 0;
    this.stateHistory.length = 0;
    this.profiler.reset(keepProfilerMomentum);
  }

  _stepTrainingDummy(dt, aiFighter, playerFighter, trainingConfig = null) {
    const intent = this._intent;
    intent.moveX = 0;
    intent.moveZ = 0;
    intent.sprint = false;
    intent.blockHeld = false;
    intent.actions.length = 0;

    if (!aiFighter || !playerFighter) return intent;

    const effDt = Math.max(0.0001, dt);
    const mode = trainingConfig?.dummyMode || "PASSIVE";
    const playerState = classifyPlayerState(playerFighter);
    const dist = Math.hypot(playerFighter.pos.x - aiFighter.pos.x, playerFighter.pos.z - aiFighter.pos.z);

    this.trainingCounterCooldown = Math.max(0, this.trainingCounterCooldown - effDt);

    if (mode === "PASSIVE") {
      this._setState(AI_STATES.IDLE);
      const idleSafe = aiFighter.stunTimer <= 0 && aiFighter.knockdownTimer <= 0 && !aiFighter.isAirborne && !aiFighter.isLaunched;
      if (idleSafe) {
        this.trainingNeutralTimer += effDt;
        if (this.trainingNeutralTimer >= 1.8) {
          if (aiFighter.health && aiFighter.health.hp < aiFighter.health.maxHp) {
            aiFighter.health.hp = aiFighter.health.maxHp;
          }
          aiFighter.guardIntegrity = aiFighter.maxGuard || 100;
          aiFighter.guardTrail = aiFighter.maxGuard || 100;
          aiFighter.guardCrushCooldown = 0;
        }
      } else {
        this.trainingNeutralTimer = 0;
      }
      return intent;
    }

    if (mode === "AUTO_GUARD") {
      const threatNear =
        dist <= 5.8 ||
        playerState === "ATTACK_STARTUP" ||
        playerState === "ATTACK_ACTIVE" ||
        playerState === "SPECIAL_CAST";
      if (threatNear && (aiFighter.guardCrushCooldown || 0) <= 0) {
        intent.blockHeld = true;
        this._setState(AI_STATES.DEFEND_BLOCK);
      } else {
        this._setState(AI_STATES.IDLE);
      }
      if (playerState === "NEUTRAL" && aiFighter.stunTimer <= 0 && (aiFighter.guardCrushCooldown || 0) <= 0) {
        this.trainingNeutralTimer += effDt;
        if (this.trainingNeutralTimer >= 2.2) {
          if (aiFighter.health && aiFighter.health.hp < aiFighter.health.maxHp) {
            aiFighter.health.hp = aiFighter.health.maxHp;
          }
          aiFighter.guardIntegrity = aiFighter.maxGuard || 100;
          aiFighter.guardTrail = aiFighter.maxGuard || 100;
        }
      } else {
        this.trainingNeutralTimer = 0;
      }
      return intent;
    }

    // mode === "COUNTER_ON_HIT"
    const inStun = aiFighter.stunTimer > 0 || aiFighter.isLaunched;
    if (inStun) {
      this.trainingWasInStun = true;
      this.trainingStunExitTimer = 0;
      this.trainingCloseIdleTimer = 0;
      this._setState(AI_STATES.HITSTUN);
      return intent;
    }

    if (this.trainingWasInStun) {
      this.trainingStunExitTimer += effDt;
      if (this.trainingStunExitTimer >= 0.06 && dist <= 3.0 && this.trainingCounterCooldown <= 0 && !aiFighter.currentMove) {
        this.trainingWasInStun = false;
        this.trainingCounterRep += 1;
        this.trainingCounterCooldown = 1.35;
        this.trainingCloseIdleTimer = 0;
        this._setState(AI_STATES.COUNTERATTACK);
        intent.actions.push(this.trainingCounterRep % 3 === 0 ? "kick" : "punch");
        return intent;
      }
    }

    if (dist <= 4.6 && (playerState === "ATTACK_STARTUP" || playerState === "ATTACK_ACTIVE") && (aiFighter.guardCrushCooldown || 0) <= 0) {
      intent.blockHeld = true;
      this._setState(AI_STATES.DEFEND_BLOCK);
      this.trainingCloseIdleTimer = 0;
      return intent;
    }

    if (dist <= 2.8 && playerState === "NEUTRAL" && this.trainingCounterCooldown <= 0 && !aiFighter.currentMove) {
      this.trainingCloseIdleTimer += effDt;
      if (this.trainingCloseIdleTimer >= 2.0) {
        this.trainingCloseIdleTimer = 0;
        this.trainingCounterCooldown = 1.35;
        this._setState(AI_STATES.COUNTERATTACK);
        intent.actions.push("punch");
        return intent;
      }
    } else {
      this.trainingCloseIdleTimer = 0;
    }

    this._setState(AI_STATES.IDLE);
    return intent;
  }

  _exitDefenseState(nextState, intent = null, duration = 0.25) {
    if (intent) intent.blockHeld = false;
    this.pendingReaction = null;
    this.lowThreatNoSwingSec = 0;
    this.selfGuardEvadeDelay = 0;
    this._setState(nextState);
    this.stateTimer = duration;
  }

  _setState(nextState) {
    if (nextState !== this.state) {
      this.prevState = this.state;
      this.state = nextState;
      this.stateElapsedTime = 0;
      this.stateHistory.push(nextState);
      if (this.stateHistory.length > 32) this.stateHistory.shift();
    }
  }

  recordPlayerMove(moveId, category = null) {
    if (!moveId) return;
    let cat = category;
    if (!cat) {
      const low = String(moveId).toLowerCase();
      if (low.includes("jab") || low.includes("light")) cat = "light";
      else if (low.includes("heavy") || low.includes("kick") || low.includes("throw") || low.includes("launch")) cat = "heavy";
      else if (low.includes("dash") || low.includes("dodge")) cat = "dash";
      else cat = "light";
    }
    this.profiler.recordPlayerAction(cat, moveId);
  }

  recordPlayerAction(category, actionId) {
    this.profiler.recordPlayerAction(category, actionId);
  }

  recordRoundOutcome(outcome) {
    this.profiler.recordRoundResult(outcome);
  }

  recordPlayerComboStreak(count) {
    this.profiler.recordPlayerComboStreak(count);
  }

  recordBlockedPlayerString() {
    this.profiler.recordBlockedString();
  }

  /**
   * Called immediately when AI receives a clean hit in CombatController.
   * Sets deterministic hitstunTimer, cancels active attacks/specials & tracks combo breaker.
   */
  onHitTaken(moveDef, aiFighter = null) {
    this.comboQueue.length = 0;
    this.pendingReaction = null;
    this.profiler.clearBlockedStrings();

    const isKnockdown = !!moveDef?.causesKnockdown && !aiFighter?.isAirborne;
    const isHeavy = !!moveDef?.isHeavyImpact || (moveDef?.category && moveDef.category !== "light");
    const stunMult = aiFighter?.staggerResist ? Math.max(0.45, 1.0 - aiFighter.staggerResist * 0.65) : 1.0;
    const rawDur = isKnockdown ? 0.90 : isHeavy ? 0.45 : 0.28;

    this.hitstunTimer = Math.max(this.hitstunTimer, rawDur * stunMult);
    this.isBusy = true;
    this.actionLocked = true;
    this._setState(isKnockdown ? AI_STATES.KNOCKDOWN : AI_STATES.HITSTUN);

    if (this.consecutiveHitWindowTimer <= 0) {
      this.consecutiveHitsTaken = 0;
    }
    this.consecutiveHitsTaken += 1;
    this.consecutiveHitWindowTimer = 2.5;
  }

  _clearAllLocksAndRecover(aiFighter, hardResetFighter = false) {
    this.hitstunTimer = 0;
    this.isBusy = false;
    this.actionLocked = false;
    this.pendingReaction = null;
    this.comboQueue.length = 0;
    this.decideCooldown = 0;
    this._utilityCadenceAccum = 0.09;
    this.stateTimer = 0;
    this.guardDisengageHoldTimer = 0;
    this.guardBreakReactionTimer = 0;
    this.lowThreatNoSwingSec = 0;
    this.selfGuardEvadeDelay = 0;
    if (hardResetFighter && aiFighter) {
      aiFighter.stunTimer = 0;
      aiFighter.knockdownTimer = 0;
      aiFighter.getupTimer = 0;
      aiFighter.sensoryOverloadTimer = 0;
      aiFighter.castLockTimer = 0;
      aiFighter.isLaunched = false;
      aiFighter.currentMove = null;
      aiFighter.currentCast = "";
      aiFighter.isDashing = false;
      aiFighter.isDodging = false;
      aiFighter.isBlocking = false;
    }
    this._setState(AI_STATES.IDLE);
  }

  _checkStateWatchdog(aiFighter, intent) {
    const limit = TRANSIENT_WATCHDOG_LIMITS[this.state];
    if (!limit || aiFighter.health.isDead()) return false;
    if (this.stateElapsedTime <= limit) return false;

    this.watchdogResets += 1;
    if (typeof console !== "undefined" && console.warn) {
      console.warn(`[AdaptiveCombatAI] Watchdog recovered stuck state "${this.state}" after ${this.stateElapsedTime.toFixed(2)}s`);
    }
    this._clearAllLocksAndRecover(aiFighter, true);
    intent.blockHeld = false;
    return true;
  }

  /**
   * Produces intent object consumed by CombatController every frame.
   */
  update(dt, aiFighter, playerFighter, combatTimeScale = 1.0, tacticalCtx = null) {
    const intent = this._intent;
    intent.moveX = 0;
    intent.moveZ = 0;
    intent.sprint = false;
    intent.blockHeld = false;
    intent.actions.length = 0;

    if (!aiFighter || !playerFighter || aiFighter.health.isDead()) {
      this._setState(AI_STATES.IDLE);
      this.hitstunTimer = 0;
      this.isBusy = false;
      this.actionLocked = false;
      return intent;
    }

    const effDt = Math.max(0.0001, dt * combatTimeScale);
    if (tacticalCtx?.isPractice) {
      return this._stepTrainingDummy(effDt, aiFighter, playerFighter, tacticalCtx.trainingConfig);
    }
    const prof = this.difficulty;

    if (this.comboBreakerCooldown > 0) this.comboBreakerCooldown = Math.max(0, this.comboBreakerCooldown - effDt);
    if (this.evasionCooldown > 0) this.evasionCooldown = Math.max(0, this.evasionCooldown - effDt);
    if (this.consecutiveHitWindowTimer > 0) {
      this.consecutiveHitWindowTimer = Math.max(0, this.consecutiveHitWindowTimer - effDt);
      if (this.consecutiveHitWindowTimer === 0) this.consecutiveHitsTaken = 0;
    }

    this.stateElapsedTime += effDt;
    this.profiler.tick(effDt, playerFighter, aiFighter, prof.turtleThresholdSec || 1.4);

    // Phase 2 Enrage ("Apex Predator") below 50% HP on Stages 7 & 8 / Legendary Boss!
    if ((prof.hasPhase2Enrage || prof.id === "legendary") && !this.enrageTriggered && aiFighter.health.getRatio() < 0.50) {
      this.enrageTriggered = true;
      aiFighter.enrageActive = true;
      aiFighter.energy.reduceCooldowns?.(0.25);
      intent.actions.push("enrage");
    }

    const dx = playerFighter.pos.x - aiFighter.pos.x;
    const dz = playerFighter.pos.z - aiFighter.pos.z;
    const dist = Math.hypot(dx, dz);
    _aiToPlayer.x = dist > 0.01 ? dx / dist : 0;
    _aiToPlayer.z = dist > 0.01 ? dz / dist : 1;
    _aiTangent.x = -_aiToPlayer.z * this.strafeSign;
    _aiTangent.z = _aiToPlayer.x * this.strafeSign;
    const dirX = _aiToPlayer.x;
    const dirZ = _aiToPlayer.z;
    const perpX = _aiTangent.x;
    const perpZ = _aiTangent.z;

    // 0. Watchdog Failsafe: recover if stuck alive in any locked state > 2.5s (4.0s Ult/Special)
    this._checkStateWatchdog(aiFighter, intent);

    // 1. Anti-Stunlock Combo-Breaker Recovery (triggers after 3-4 consecutive uninterrupted hits)
    const breakerThreshold = Math.max(3, prof.comboBreakerHits || 3);
    if (
      this.consecutiveHitsTaken >= breakerThreshold &&
      this.comboBreakerCooldown <= 0 &&
      (this.state === AI_STATES.HITSTUN || this.state === AI_STATES.KNOCKDOWN || aiFighter.stunTimer > 0)
    ) {
      this.consecutiveHitsTaken = 0;
      this.comboBreakerCooldown = 2.4;
      this._clearAllLocksAndRecover(aiFighter, true);

      if ((prof.stageRange?.[1] >= 5 || prof.id === "hard" || prof.id === "legendary") && this.rng() < 0.60) {
        aiFighter.invincibleTimer = Math.max(aiFighter.invincibleTimer || 0, 0.36);
        intent.actions.push("combo_breaker_burst");
        this._setState(AI_STATES.NEUTRAL_FOOTSIES);
      } else if (this.rng() < 0.65) {
        intent.moveX = -dirX * 0.8 + perpX * 0.6;
        intent.moveZ = -dirZ * 0.8 + perpZ * 0.6;
        intent.actions.push("dodge");
        this._setState(AI_STATES.EVADE_DASH);
        this.stateTimer = 0.26;
      } else {
        intent.blockHeld = true;
        this._setState(AI_STATES.DEFEND_BLOCK);
        this.stateTimer = 0.42;
      }
      return intent;
    }

    // 2. Deterministic dt-based Hitstun / Knockdown handling with immediate forced recovery!
    const hadHitstunTimer = this.hitstunTimer > 0;
    if (this.hitstunTimer > 0) {
      this.hitstunTimer = Math.max(0, this.hitstunTimer - effDt);
      if (this.hitstunTimer === 0 && aiFighter.stunTimer > 0 && aiFighter.stunTimer < 0.08) {
        aiFighter.stunTimer = 0;
      }
    }

    if (aiFighter.knockdownTimer > 0 || aiFighter.getupTimer > 0) {
      this._setState(AI_STATES.KNOCKDOWN);
      this.isBusy = true;
      this.actionLocked = true;
      this.pendingReaction = null;
      this.comboQueue.length = 0;
      return intent;
    }

    const physicallyStunned =
      aiFighter.stunTimer > 0 ||
      aiFighter.sensoryOverloadTimer > 0 ||
      aiFighter.isLaunched ||
      this.hitstunTimer > 0;

    if (physicallyStunned) {
      // Ensure non-ticking external hitstun resets cleanly if AI's deterministic timer already elapsed
      if (hadHitstunTimer && this.hitstunTimer <= 0 && !aiFighter.isLaunched && aiFighter.sensoryOverloadTimer <= 0) {
        aiFighter.stunTimer = 0;
      } else {
        this._setState(AI_STATES.HITSTUN);
        this.isBusy = true;
        this.actionLocked = true;
        this.pendingReaction = null;
        this.comboQueue.length = 0;
        return intent;
      }
    }

    // Force-transition immediately out of HITSTUN/KNOCKDOWN when stun reaches zero!
    if (this.state === AI_STATES.HITSTUN || this.state === AI_STATES.KNOCKDOWN) {
      this._clearAllLocksAndRecover(aiFighter, false);
    }

    if (aiFighter.castLockTimer > 0) {
      if (this.state !== AI_STATES.ULTIMATE_SETUP) {
        this._setState(AI_STATES.ZONE_SPECIAL);
      }
      this.isBusy = true;
      this.actionLocked = true;
      return intent;
    }

    this.isBusy = false;
    this.actionLocked = false;

    this._utilityCadenceAccum += effDt;
    const weights = (this._utilityCadenceAccum >= 0.088 || this.profiler._dirty || this.state === AI_STATES.IDLE)
      ? ((this._utilityCadenceAccum = 0), this.profiler.getWeights(prof.adaptSpeed ?? 0.6, prof.turtleThresholdSec || 1.4, dist))
      : this.profiler._weightsCache;
    const reactMult = weights.reactionMult * (aiFighter.enrageActive ? Math.max(0.70, (prof.reactionDelaySec - 0.02) / Math.max(0.05, prof.reactionDelaySec)) : 1.0);
    const effectiveReactDelay = Math.max(0.065, prof.reactionDelaySec * reactMult);
    const effectiveBlockChance = Math.min(0.95, prof.blockChance + weights.spamDefenseBonus * 0.8 + weights.parryCounterWeight * 0.5);
    const effectiveDodgeChance = Math.min(0.90, prof.dodgeChance + weights.spamDefenseBonus + weights.parryCounterWeight * 0.6);

    const playerState = classifyPlayerState(playerFighter);
    const aiRole = getFighterAiConfig(aiFighter.characterId || "gojo");

    const aiGuard = typeof aiFighter.guardIntegrity === "number" ? aiFighter.guardIntegrity : 100;
    const playerGuard = typeof playerFighter.guardIntegrity === "number" ? playerFighter.guardIntegrity : 100;
    const playerCrushCd = playerFighter.guardCrushCooldown || 0;
    const playerCastUlt = /purple|fuga|unlimited_void|malevolent_shrine|unibeam|kamehameha|spartan|rasenshuriken|gear5|fury_cut/i.test(
      String(playerFighter.currentCast || "")
    );
    const blockingLethalUlt = playerCastUlt && aiFighter.health.hp <= 280;

    if (dist > 6.5) {
      this.kiteDurationSec += effDt;
    } else if (dist <= 5.5) {
      this.kiteDurationSec = Math.max(0, this.kiteDurationSec - effDt * 2.5);
    }

    // Delayed perception reaction (210-320ms) when player enters Guard Crush (BREAK)
    if (playerCrushCd > 0.35) {
      if (!this.lastPlayerGuardCrushSeen) {
        this.lastPlayerGuardCrushSeen = true;
        this.guardBreakReactionTimer = Math.max(0.21, Math.min(0.32, effectiveReactDelay));
      }
    } else if (playerCrushCd <= 0.1) {
      this.lastPlayerGuardCrushSeen = false;
      this.guardBreakReactionTimer = 0;
    }
    if (this.lastPlayerGuardCrushSeen && this.guardBreakReactionTimer > 0) {
      this.guardBreakReactionTimer = Math.max(0, this.guardBreakReactionTimer - effDt);
      if (
        this.guardBreakReactionTimer <= 0 &&
        playerCrushCd > 0.15 &&
        !aiFighter.currentMove &&
        this.state !== AI_STATES.ULTIMATE_SETUP
      ) {
        this._exitDefenseState(AI_STATES.GUARD_PUNISH_BLITZ, intent, 1.35);
        this.guardPunishKind = "crush";
        this.comboQueue = ["kick", "punch", "kick"];
        if (dist > 1.8 && aiFighter.dashCooldown <= 0) {
          intent.moveX = dirX;
          intent.moveZ = dirZ;
          intent.actions.push("dash");
        }
        return intent;
      }
    }

    // 3. Reactive Evasion against Player Projectiles / Special Casts!
    const heavyProjCast = ["purple", "red", "dismantle", "fuga", "blue", "repulsor_blast", "unibeam", "kamehameha", "rasenshuriken", "web_snare", "leviathan_throw", "frost_cleave", "leviathan_cyclone"].includes(playerFighter.currentCast);
    if (
      heavyProjCast &&
      playerFighter.currentCast !== this.lastObservedPlayerCast &&
      !aiFighter.currentMove &&
      !this.pendingReaction &&
      this.evasionCooldown <= 0
    ) {
      this.lastObservedPlayerCast = playerFighter.currentCast;
      const evadeProb = prof.id === "stage_8" || prof.id === "legendary"
        ? Math.max(0.75, effectiveDodgeChance)
        : effectiveDodgeChance;
      if (this.rng() < evadeProb) {
        if (effectiveReactDelay <= 0.115 && (aiRole.archetype === "rushdown" || prof.id === "legendary" || prof.id === "stage_8")) {
          this._setState(AI_STATES.EVADE_DASH);
          this.stateTimer = 0.25;
          intent.moveX = perpX;
          intent.moveZ = perpZ;
          intent.actions.push(dist < 6.5 ? "dash_behind" : "dodge");
          return intent;
        }
        this.pendingReaction = {
          type: dist < 6.5 && weights.gapCloseBonus > 0.15 ? "dash_behind" : "dodge",
          in: effectiveReactDelay * 0.8,
        };
      }
    } else if (!heavyProjCast) {
      this.lastObservedPlayerCast = "";
    }

    // 4. Anti-Turtle / Anti-Block-Spam Counter!
    if (
      weights.isTurtling &&
      dist < 4.4 &&
      !aiFighter.currentMove &&
      this.state !== AI_STATES.ULTIMATE_SETUP
    ) {
      const charProf = getCharacterProfile(aiFighter.characterId || "gojo");
      const guardSlot = charProf.slots?.slot2?.guardBreak || charProf.slots?.slot2?.cancelsBuffs ? "special_slot2" : "special_slot3";
      const guardAb = charProf.slots?.[guardSlot.replace("special_", "")]?.abilityId;
      const canGuardAb = guardAb && aiFighter.energy.canUse?.(guardAb, 24)?.ok;

      if (canGuardAb && (this.rng() < 0.70 || prof.id === "legendary" || prof.id === "stage_8")) {
        this.profiler.continuousBlockSec = 0;
        this.profiler.clearBlockedStrings();
        this._setState(AI_STATES.ZONE_SPECIAL);
        this.stateTimer = 0.55;
        intent.actions.push(guardSlot);
        return intent;
      }
      if (dist < 2.2) {
        this.profiler.continuousBlockSec = 0;
        this.profiler.clearBlockedStrings();
        this._setState(AI_STATES.PRESSURE_COMBO);
        this.stateTimer = 0.45;
        this.comboQueue = [];
        intent.actions.push("throw");
        return intent;
      }
      if (this.rng() < weights.flankDashWeight) {
        this.profiler.continuousBlockSec = 0;
        this._setState(AI_STATES.COUNTERATTACK);
        this.stateTimer = 0.48;
        this.comboQueue = this._buildComboQueue(prof, weights, false);
        intent.actions.push("dash_behind");
        return intent;
      }
    }

    // 5. Observe Player Melee Startup / Active with Reaction Buffer (never 0ms cheat reading!)
    if (
      playerFighter.currentMove &&
      playerFighter.moveToken !== this.lastObservedPlayerSwing &&
      dist < 4.0 &&
      !aiFighter.currentMove
    ) {
      this.lastObservedPlayerSwing = playerFighter.moveToken;
      this.recordPlayerMove(playerFighter.currentMove.id, playerFighter.currentMove.category === "light" ? "light" : "heavy");

      if (!this.pendingReaction) {
        const isMatchedSpam = weights.spammedActionId === playerFighter.currentMove.id;
        const spamBoost = isMatchedSpam ? weights.spamDefenseBonus : weights.spamDefenseBonus * 0.4;
        const blkP = aiGuard <= 24 && !blockingLethalUlt ? 0 : Math.min(0.94, effectiveBlockChance + spamBoost);
        const ddgP = Math.min(0.85, effectiveDodgeChance + spamBoost + (aiGuard <= 35 ? 0.25 : 0));
        const r = this.rng();

        if (r < blkP && !playerFighter.currentMove.unblockable) {
          this.pendingReaction = {
            type: "block",
            in: effectiveReactDelay * (0.85 + this.rng() * 0.25),
          };
        } else if (r < blkP + ddgP && this.evasionCooldown <= 0) {
          this.pendingReaction = {
            type: weights.isHyperAggressive && dist < 2.8 ? "dash_behind_punish" : "dodge",
            in: effectiveReactDelay * (0.75 + this.rng() * 0.22),
          };
        }
      }
    }

    // 6. Whiff Punish Window Detection (`ATTACK_RECOVERY` or stunned opponent)
    if (
      !this.pendingReaction &&
      playerState === "ATTACK_RECOVERY" &&
      dist < 5.2 &&
      !aiFighter.currentMove &&
      (this.state === AI_STATES.IDLE || this.state === AI_STATES.NEUTRAL_FOOTSIES || this.state === AI_STATES.DEFEND_BLOCK || this.state === AI_STATES.APPROACH)
    ) {
      const whiffRoll = Math.min(0.96, (prof.whiffPunishChance || 0.4) + (playerFighter.currentMove?.category !== "light" ? 0.18 : 0) + weights.gapCloseBonus);
      if (this.rng() < whiffRoll) {
        this.pendingReaction = {
          type: playerFighter.currentMove?.category !== "light" && (prof.stageRange?.[1] >= 5 || prof.id === "legendary")
            ? "dash_behind_punish"
            : "whiff_punish",
          in: effectiveReactDelay * 0.45,
        };
      }
    }

    // 7. Execute Pending Buffered Reaction
    if (this.pendingReaction) {
      this.pendingReaction.in -= effDt;
      if (this.pendingReaction.in <= 0) {
        const act = this.pendingReaction;
        this.pendingReaction = null;

        if (!aiFighter.currentMove) {
          if (act.type === "block") {
            if (aiGuard <= 24 && !blockingLethalUlt) {
              this._exitDefenseState(AI_STATES.GUARD_PRESERVE_DISENGAGE, intent, 0.22);
              this.guardDisengageHoldTimer = 0.75;
              intent.moveX = -dirX * 0.9;
              intent.moveZ = -dirZ * 0.9;
              if (this.evasionCooldown <= 0) {
                this.evasionCooldown = 1.05;
                intent.actions.push("dodge");
              }
              return intent;
            }
            this._setState(AI_STATES.DEFEND_BLOCK);
            this.stateTimer = 0.36 + this.rng() * 0.22;
            this.lowThreatNoSwingSec = 0;
            this.selfGuardEvadeDelay = 0;
          } else if (act.type === "dodge" || act.type === "dash_behind") {
            this.evasionCooldown = 1.05;
            this._setState(AI_STATES.EVADE_DASH);
            this.stateTimer = 0.26;
            intent.moveX = perpX;
            intent.moveZ = perpZ;
            intent.actions.push(act.type);
            return intent;
          } else if (act.type === "dash_behind_punish") {
            this._setState(AI_STATES.WHIFF_PUNISH);
            this.stateTimer = 0.55;
            this.comboQueue = this._buildComboQueue(prof, weights, true);
            intent.actions.push("dash_behind");
            return intent;
          } else if (act.type === "whiff_punish" || act.type === "counter") {
            this._setState(AI_STATES.WHIFF_PUNISH);
            this.stateTimer = 0.52;
            this.comboQueue = this._buildComboQueue(prof, weights, true);
            if (dist > 2.4 && aiFighter.dashCooldown <= 0) {
              intent.moveX = dirX;
              intent.moveZ = dirZ;
              intent.actions.push("dash");
            }
            return intent;
          }
        }
      }
    }

    this.stateTimer = Math.max(0, this.stateTimer - effDt);
    this.decideCooldown = Math.max(0, this.decideCooldown - effDt);

    // 8. Active State Execution
    if (this.state === AI_STATES.DEFEND_BLOCK) {
      // Guard preservation: never hold block into Crimson Guard Crush (<= 24) unless tanking lethal Ult
      if (aiGuard <= 24 && !blockingLethalUlt) {
        this._exitDefenseState(AI_STATES.GUARD_PRESERVE_DISENGAGE, intent, 0.22);
        this.guardDisengageHoldTimer = 0.75;
        intent.moveX = -dirX * 0.9 + perpX * 0.32;
        intent.moveZ = -dirZ * 0.9 + perpZ * 0.32;
        if (this.evasionCooldown <= 0) {
          this.evasionCooldown = 1.05;
          intent.actions.push("dodge");
        }
        return intent;
      }

      // Amber guard evasion (<= 35): wait 110ms after blockstun ends then radial orbit dodge
      if (aiGuard <= 35 && this.evasionCooldown <= 0 && aiFighter.stunTimer <= 0.05) {
        this.selfGuardEvadeDelay += effDt;
        if (this.selfGuardEvadeDelay >= 0.11) {
          this.evasionCooldown = 1.05;
          this._exitDefenseState(AI_STATES.EVADE_DASH, intent, 0.26);
          intent.moveX = perpX;
          intent.moveZ = perpZ;
          intent.actions.push("dodge");
          return intent;
        }
      } else {
        this.selfGuardEvadeDelay = 0;
      }

      intent.blockHeld = true;
      const incomingThreat =
        playerState === "ATTACK_STARTUP" || playerState === "ATTACK_ACTIVE" || playerState === "SPECIAL_CAST";
      if (!incomingThreat) {
        this.lowThreatNoSwingSec += effDt;
      } else {
        this.lowThreatNoSwingSec = 0;
      }

      if (this.stateTimer <= 0 || this.lowThreatNoSwingSec >= 0.18 || playerState === "ATTACK_RECOVERY") {
        if (dist < 2.6 && this.rng() < prof.counterChance) {
          this._exitDefenseState(AI_STATES.COUNTERATTACK, intent, 0.48);
          this.comboQueue = this._buildComboQueue(prof, weights, false);
        } else {
          this._exitDefenseState(AI_STATES.NEUTRAL_FOOTSIES, intent, 0.22);
        }
      }
      return intent;
    }

    if (this.state === AI_STATES.GUARD_PRESERVE_DISENGAGE) {
      intent.blockHeld = false;
      if (this.stateTimer > 0) {
        intent.moveX = -dirX * 0.92 + perpX * 0.35;
        intent.moveZ = -dirZ * 0.92 + perpZ * 0.35;
        intent.sprint = true;
      } else {
        this.guardDisengageHoldTimer = Math.max(0, this.guardDisengageHoldTimer - effDt);
        intent.moveX = dist < 4.6 ? -dirX * 0.65 + perpX * 0.7 : perpX * 0.85;
        intent.moveZ = dist < 4.6 ? -dirZ * 0.65 + perpZ * 0.7 : perpZ * 0.85;
        if (this.guardDisengageHoldTimer <= 0 || aiGuard >= 52) {
          this._exitDefenseState(AI_STATES.NEUTRAL_FOOTSIES, intent, 0.22);
        }
      }
      return intent;
    }

    if (this.state === AI_STATES.GUARD_PUNISH_BLITZ) {
      intent.blockHeld = false;
      // Abort punish cleanly if BREAK stun ended before contact so AI doesn't whiff into wake-up recovery
      if (this.guardPunishKind === "crush" && playerCrushCd <= 0.15 && playerGuard > 35 && !aiFighter.currentMove) {
        this._exitDefenseState(AI_STATES.NEUTRAL_FOOTSIES, intent, 0.2);
        return intent;
      }
      intent.moveX = dirX;
      intent.moveZ = dirZ;
      intent.sprint = dist > 1.8;

      if (dist > 2.25 && !aiFighter.currentMove) {
        if (aiFighter.dashCooldown <= 0 && !aiFighter.isDashing) {
          intent.actions.push("dash");
          return intent;
        }
      } else if (dist <= 2.35) {
        if (playerFighter.isBlocking && dist < 2.15 && !aiFighter.currentMove && this.rng() < 0.55) {
          intent.actions.push("throw");
          return intent;
        }
        if (this.comboQueue.length > 0) {
          const canCancel =
            !aiFighter.currentMove ||
            (aiFighter.hasHitThisSwing && aiFighter.moveElapsed >= aiFighter.currentMove.cancelAfterHit);
          if (canCancel) {
            if (
              this.comboQueue.length === 1 &&
              prof.allowSpecialCancel &&
              aiFighter.energy.ce >= 30 &&
              this.guardPunishKind === "crush"
            ) {
              this.comboQueue.shift();
              intent.actions.push("special_cancel");
            } else {
              intent.actions.push(this.comboQueue.shift());
            }
          }
        } else if (!aiFighter.currentMove) {
          this._exitDefenseState(AI_STATES.NEUTRAL_FOOTSIES, intent, 0.22);
          return intent;
        }
      }
      if (this.stateTimer <= 0 && !aiFighter.currentMove) {
        this._exitDefenseState(AI_STATES.NEUTRAL_FOOTSIES, intent, 0.22);
      }
      return intent;
    }

    if (this.state === AI_STATES.APPROACH_BLITZ) {
      intent.blockHeld = false;
      // Diagonal radial dash (~35 deg off-axis) to close down kiting zoners safely
      intent.moveX = dirX * 0.82 + perpX * 0.57;
      intent.moveZ = dirZ * 0.82 + perpZ * 0.57;
      intent.sprint = true;
      if (dist > 3.6 && aiFighter.dashCooldown <= 0 && !aiFighter.isDashing) {
        intent.actions.push("dash");
        return intent;
      }
      if (dist <= 2.8) {
        this.kiteDurationSec = 0;
        if (dist <= 2.35) {
          this._startCloseDecision(prof, weights, playerFighter, aiFighter, dist, intent);
        } else {
          this._setState(AI_STATES.ZONE_SPECIAL);
          this.stateTimer = 0.45;
          intent.actions.push("special_slot3");
        }
        return intent;
      }
      if (this.stateTimer <= 0) {
        this._setState(AI_STATES.NEUTRAL_FOOTSIES);
        this.stateTimer = 0.22;
      }
      return intent;
    }

    if (this.state === AI_STATES.EVADE_DASH) {
      intent.moveX = perpX;
      intent.moveZ = perpZ;
      if (this.stateTimer <= 0) {
        if (dist < 3.0 && this.rng() < prof.counterChance) {
          this._setState(AI_STATES.COUNTERATTACK);
          this.stateTimer = 0.45;
          this.comboQueue = this._buildComboQueue(prof, weights, true);
        } else {
          this._setState(AI_STATES.NEUTRAL_FOOTSIES);
          this.stateTimer = 0.28;
        }
      }
      return intent;
    }

    if (
      this.state === AI_STATES.PRESSURE_COMBO ||
      this.state === AI_STATES.COUNTERATTACK ||
      this.state === AI_STATES.WHIFF_PUNISH
    ) {
      intent.moveX = dirX * 0.45;
      intent.moveZ = dirZ * 0.45;
      intent.sprint = dist > 2.25;

      if (dist > 2.45 && !aiFighter.currentMove) {
        if (dist > 3.6 && aiFighter.dashCooldown <= 0 && this.state === AI_STATES.WHIFF_PUNISH) {
          intent.actions.push("dash");
          return intent;
        }
        if (this.stateTimer <= 0) {
          this._setState(AI_STATES.APPROACH);
          this.stateTimer = 0.55;
        }
        return intent;
      }

      if (this.comboQueue.length > 0) {
        const canCancelNext =
          !aiFighter.currentMove ||
          (aiFighter.hasHitThisSwing && aiFighter.moveElapsed >= aiFighter.currentMove.cancelAfterHit);
        if (canCancelNext) {
          const nextAct = this.comboQueue.shift();
          intent.actions.push(nextAct);
        }
      } else if (!aiFighter.currentMove) {
        this._setState(AI_STATES.RECOVERY);
        this.stateTimer = 0.16 + (1.0 - prof.aggressionBase) * 0.22;
      }
      return intent;
    }

    if (this.state === AI_STATES.ZONE_SPECIAL || this.state === AI_STATES.ULTIMATE_SETUP) {
      if (this.state === AI_STATES.ULTIMATE_SETUP && aiFighter.castLockTimer <= 0) {
        if (this.canDomain && aiFighter.energy.isDomainReady?.() && dist <= 9.5) {
          intent.actions.push("domain");
          this._setState(AI_STATES.ZONE_SPECIAL);
          this.stateTimer = 0.9;
          return intent;
        }
        intent.moveX = dirX;
        intent.moveZ = dirZ;
        intent.sprint = true;
        if (this.stateTimer <= 0) {
          this._setState(AI_STATES.NEUTRAL_FOOTSIES);
        }
        return intent;
      }
      if (aiFighter.castLockTimer <= 0 && this.stateTimer <= 0) {
        this._setState(AI_STATES.NEUTRAL_FOOTSIES);
        this.stateTimer = 0.22;
      }
      return intent;
    }

    if (this.state === AI_STATES.RECOVERY) {
      if (dist < 1.8 && aiRole.archetype === "zoner") {
        intent.moveX = -dirX * 0.75 + perpX * 0.45;
        intent.moveZ = -dirZ * 0.75 + perpZ * 0.45;
      } else {
        intent.moveX = perpX * 0.65;
        intent.moveZ = perpZ * 0.65;
      }
      if (this.stateTimer <= 0) {
        this._setState(AI_STATES.NEUTRAL_FOOTSIES);
        this.stateTimer = 0.22;
      }
      return intent;
    }

    if (this.state === AI_STATES.RETREAT) {
      intent.moveX = -dirX;
      intent.moveZ = -dirZ;
      intent.sprint = dist < 3.4;
      if (dist >= aiRole.preferredRange[0] || this.stateTimer <= 0) {
        this._setState(AI_STATES.NEUTRAL_FOOTSIES);
        this.stateTimer = 0.30;
      }
      return intent;
    }

    if (this.state === AI_STATES.APPROACH) {
      intent.moveX = dirX;
      intent.moveZ = dirZ;
      intent.sprint = dist > 3.2;
      if (dist > 4.6 && aiFighter.dashCooldown <= 0 && (aiRole.archetype === "rushdown" || this.rng() < 0.25 * prof.aggressionBase)) {
        intent.actions.push("dash");
      }
      if (dist <= 2.35) {
        this._startCloseDecision(prof, weights, playerFighter, aiFighter, dist, intent);
        return intent;
      }
      if (this.stateTimer <= 0) {
        this._setState(AI_STATES.DECIDE);
        this.decideCooldown = 0;
      }
      return intent;
    }

    // 9. Neutral Footsies / IDLE / DECIDE Utility Scoring Engine
    const [minPref, maxPref] = aiRole.preferredRange;
    if (dist > maxPref) {
      intent.moveX = dirX * 0.85 + perpX * 0.25;
      intent.moveZ = dirZ * 0.85 + perpZ * 0.25;
    } else if (dist < minPref * 0.85) {
      intent.moveX = -dirX * 0.55 + perpX * 0.72;
      intent.moveZ = -dirZ * 0.55 + perpZ * 0.72;
    } else {
      intent.moveX = perpX * 0.88;
      intent.moveZ = perpZ * 0.88;
    }

    if (this.decideCooldown <= 0 || this.state === AI_STATES.IDLE || this.state === AI_STATES.DECIDE) {
      this.decideCooldown = (prof.decideInterval / (this.adaptivePressureMult || 1.0)) * (0.78 + this.rng() * 0.4);
      if (this.rng() < 0.35) this.strafeSign *= -1;
      const sc = this._scoreCtx;
      sc.prof = prof;
      sc.weights = weights;
      sc.aiRole = aiRole;
      sc.aiFighter = aiFighter;
      sc.playerFighter = playerFighter;
      sc.playerState = playerState;
      sc.tacticalCtx = tacticalCtx;
      sc.dist = dist;
      sc.dirX = dirX;
      sc.dirZ = dirZ;
      sc.perpX = perpX;
      sc.perpZ = perpZ;
      sc.intent = intent;
      this._scoreAndSelectAction(sc);
    }

    return intent;
  }

  _buildComboQueue(prof, weights, withSpecialFinish = false) {
    const targetLen = Math.min(5, Math.max(2, (prof.maxComboChain || 2) + (weights?.extraComboTier || 0)));
    const pool = targetLen >= 5
      ? ["punch", "punch", "kick", "punch", "kick"]
      : targetLen === 4
      ? ["punch", "punch", "kick", "kick"]
      : targetLen === 3
      ? (this.rng() < 0.5 ? ["punch", "punch", "kick"] : ["punch", "kick", "punch"])
      : ["punch", "kick"];

    const q = [...pool];
    if (withSpecialFinish && prof.allowSpecialCancel && this.rng() < 0.65) {
      q.push("special_cancel");
    }
    return q;
  }

  _scoreAndSelectAction(ctx) {
    const {
      prof, weights, aiRole, aiFighter, playerFighter, playerState, tacticalCtx, dist, dirX, dirZ, perpX, perpZ, intent,
    } = ctx;
    const lowHpRage = aiFighter.health.getRatio() < 0.40 ? 0.16 : 0;
    const hpLowCorner = aiFighter.health.getRatio() < 0.55;
    const r = this.rng();

    // High-priority Boss Combo follow-up after Fly Head swarm
    if (this.queuedFuryCombo && aiFighter.energy.isDomainReady?.()) {
      this.queuedFuryCombo = false;
      this._setState(AI_STATES.ZONE_SPECIAL);
      this.stateTimer = 1.1;
      intent.actions.push("domain");
      return;
    }

    // Utility 1: Tactical Ultimate (Domain / Fury Cut / Multiverse Ult) on openings, stun, whiff, or optimal range
    const isTacticalOpening =
      playerState === "ATTACK_RECOVERY" ||
      playerState === "BLOCKING" ||
      playerFighter.stunTimer > 0 ||
      playerFighter.knockdownTimer > 0 ||
      aiFighter.enrageActive ||
      weights.momentumTightened;
    const optUltDist = aiRole.archetype === "rushdown" ? 6.2 : 9.8;

    if (
      this.canDomain &&
      aiFighter.energy.isDomainReady?.() &&
      dist <= 11.5 &&
      (isTacticalOpening || r < 0.30 + lowHpRage)
    ) {
      if (aiFighter.characterId === "toji" && aiFighter.enrageActive && aiFighter.energy.canUse?.("fly_head_swarm", 28)?.ok) {
        this.queuedFuryCombo = true;
        this._setState(AI_STATES.ZONE_SPECIAL);
        this.stateTimer = 0.42;
        intent.actions.push("special_slot3");
        return;
      }
      if (dist > optUltDist) {
        this._setState(AI_STATES.ULTIMATE_SETUP);
        this.stateTimer = 0.45;
        intent.moveX = dirX;
        intent.moveZ = dirZ;
        intent.sprint = true;
      } else {
        this._setState(AI_STATES.ULTIMATE_SETUP);
        this.stateTimer = 0.90;
        intent.actions.push("domain");
      }
      return;
    }

    // Utility 2: Smart Relic Contesting when close or low HP (never ignore immediate threat < 2.2m)
    const targetPu = tacticalCtx?.powerUpTarget;
    if (targetPu && dist > 2.4) {
      const pd = Math.hypot(targetPu.x - aiFighter.pos.x, targetPu.z - aiFighter.pos.z) || 1;
      if (pd < 5.2 || (hpLowCorner && pd < 8.0)) {
        intent.moveX = (targetPu.x - aiFighter.pos.x) / pd;
        intent.moveZ = (targetPu.z - aiFighter.pos.z) / pd;
        intent.sprint = pd > 2.4;
        this._setState(AI_STATES.NEUTRAL_FOOTSIES);
        if (pd > 4.2 && aiFighter.dashCooldown <= 0 && this.rng() < 0.35) intent.actions.push("dash");
        return;
      }
    }

    // Utility 3: Defensive Power-up Buff (Overdrive / Infinity / Heavenly Restriction / Gear 2 / Kaioken)
    if (
      dist >= 2.2 &&
      !aiFighter.overdriveActive &&
      !aiFighter.infinityActive &&
      !(aiFighter.heavenlyBuffTimer > 0) &&
      !(aiFighter.gearSecondTimer > 0) &&
      aiFighter.energy.ce >= 24 &&
      r < 0.22 + lowHpRage * 0.45
    ) {
      this._setState(AI_STATES.ZONE_SPECIAL);
      this.stateTimer = 0.45;
      intent.actions.push("special_slot1");
      return;
    }

    // Utility 4: Character-Specific Archetype Scoring (Approach vs Zone vs Pressure)
    const scores = {
      approach: aiRole.archetype === "rushdown" ? 0.85 : aiRole.archetype === "all_rounder" ? 0.65 : 0.35,
      zone: aiRole.archetype === "zoner" ? 0.88 : aiRole.archetype === "all_rounder" ? 0.68 : 0.28,
      retreat: aiRole.archetype === "zoner" && dist < 2.1 ? 0.82 : dist < 2.0 && aiFighter.energy.ce < 18 ? 0.40 : 0.10,
      pressure: dist <= 2.45 ? 0.95 : 0.20,
    };

    const playerGuard = typeof playerFighter?.guardIntegrity === "number" ? playerFighter.guardIntegrity : 100;
    const playerCrushCd = playerFighter?.guardCrushCooldown || 0;
    const amberGuardPressure = playerCrushCd <= 0 && playerGuard <= 35 && dist <= 5.5;
    if (amberGuardPressure) {
      scores.pressure += 0.45;
      scores.approach += 0.35;
    }

    // Anti-Kite Ranged Adaptation (> 6.5m for > 1.2s): suppress short whiffs and close via diagonal blitz
    if (this.kiteDurationSec > 1.2 && dist > 6.5) {
      this._setState(AI_STATES.APPROACH_BLITZ);
      this.stateTimer = 0.85;
      intent.moveX = dirX * 0.82 + perpX * 0.57;
      intent.moveZ = dirZ * 0.82 + perpZ * 0.57;
      intent.sprint = true;
      if (aiFighter.dashCooldown <= 0) intent.actions.push("dash");
      return;
    }

    if (amberGuardPressure && dist > 2.25 && aiFighter.dashCooldown <= 0) {
      this._exitDefenseState(AI_STATES.GUARD_PUNISH_BLITZ, intent, 1.4);
      this.guardPunishKind = "amber";
      this.comboQueue = ["kick", "punch", "kick"];
      intent.moveX = dirX;
      intent.moveZ = dirZ;
      intent.actions.push("dash");
      return;
    }

    if (weights.spamDetected && weights.spammedCategory === "special") {
      scores.approach += weights.gapCloseBonus;
    }
    if (weights.isHyperAggressive && dist < 3.0) {
      scores.zone += weights.armorReversalWeight;
      scores.retreat += weights.parryCounterWeight * 0.6;
    }

    // Close combat range
    if (dist <= 2.45 && scores.pressure >= scores.retreat) {
      this._startCloseDecision(prof, weights, playerFighter, aiFighter, dist, intent);
      return;
    }

    // Cornered Zoner disengage
    if (dist < 2.2 && scores.retreat > scores.pressure * 0.9) {
      this._setState(AI_STATES.RETREAT);
      this.stateTimer = 0.55;
      if (aiRole.archetype === "zoner" && aiFighter.dashCooldown <= 0) {
        intent.moveX = -dirX;
        intent.moveZ = -dirZ;
        intent.actions.push("dodge");
      }
      return;
    }

    // Mid/Long Range Special / Zoning Cast — check slot range envelope [minRange, maxRange * 0.9]
    const chooseSlot = dist < 4.0 ? "slot3" : aiFighter.energy.ce >= 58 && dist >= 3.2 && this.rng() < 0.42 ? "slot4" : "slot2";
    const slotMin = chooseSlot === "slot3" ? 1.4 : 2.4;
    const slotMax = chooseSlot === "slot3" ? 4.4 : 11.2;
    if (
      dist >= slotMin &&
      dist <= slotMax * 0.9 &&
      aiFighter.energy.ce >= 26 &&
      r < Math.min(0.88, prof.specialChance * (scores.zone + 0.35) + lowHpRage * 0.4)
    ) {
      this._setState(AI_STATES.ZONE_SPECIAL);
      this.stateTimer = 0.50;
      if (aiFighter.characterId === "toji" && dist >= 3.0 && dist <= 5.2 && aiFighter.energy.canUse?.("chain_miles", 34)?.ok) {
        intent.actions.push("special_slot4");
      } else if (chooseSlot === "slot4") {
        intent.actions.push("special_slot4");
      } else if (chooseSlot === "slot3") {
        intent.actions.push(aiFighter.characterId ? "special_slot3" : "special_pulse");
      } else {
        intent.actions.push(aiFighter.characterId ? "special_slot2" : "special_wave");
      }
      return;
    }

    // Advance or Footsie
    if (dist > 2.45 && (scores.approach >= 0.45 || r < prof.aggressionBase + lowHpRage)) {
      this._setState(AI_STATES.APPROACH);
      this.stateTimer = 0.85;
      intent.moveX = dirX;
      intent.moveZ = dirZ;
      intent.sprint = dist > 3.6;
      if (dist > 5.0 && aiFighter.dashCooldown <= 0 && scores.approach > 0.72) {
        intent.actions.push("dash");
      }
    } else {
      this._setState(AI_STATES.NEUTRAL_FOOTSIES);
      this.stateTimer = 0.45;
    }
  }

  _startCloseDecision(prof, weights, playerFighter, aiFighter, dist, intent) {
    if (playerFighter.isBlocking && dist < 2.2) {
      const throwChance = Math.min(0.95, prof.throwVsBlockChance + (weights?.guardBreakWeight || 0));
      if (this.rng() < throwChance) {
        this._setState(AI_STATES.PRESSURE_COMBO);
        this.stateTimer = 0.45;
        this.comboQueue = [];
        intent.actions.push("throw");
        return;
      }
    }

    this._setState(AI_STATES.PRESSURE_COMBO);
    this.stateTimer = 0.75;
    const doExtend = this.rng() < Math.min(0.98, prof.comboExtendChance + (aiFighter.health.getRatio() < 0.4 ? 0.14 : 0));
    if (doExtend) {
      this.comboQueue = this._buildComboQueue(prof, weights, true);
    } else {
      this.comboQueue = [this.rng() < 0.55 ? "punch" : "kick"];
    }
  }
}

export const EnemyAIController = AdaptiveCombatAI;
