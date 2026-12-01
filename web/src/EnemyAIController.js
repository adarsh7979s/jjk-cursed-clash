/**
 * EnemyAIController.js
 * 12-state Fighting-Game AI FSM with human-like reaction buffer,
 * Easy / Normal / Hard profiles, anti-spam adaptation, combos, and low-HP aggression.
 */

export const AI_STATES = {
  IDLE: "IDLE",
  APPROACHING: "APPROACHING",
  SPACING: "SPACING",
  ATTACKING: "ATTACKING",
  BLOCKING: "BLOCKING",
  DODGING: "DODGING",
  COUNTERATTACKING: "COUNTERATTACKING",
  RECOVERING: "RECOVERING",
  STUNNED: "STUNNED",
  KNOCKED_DOWN: "KNOCKED_DOWN",
  USING_SPECIAL: "USING_SPECIAL",
  RETREATING: "RETREATING",
};

export const DIFFICULTY_PROFILES = {
  easy: {
    id: "easy",
    label: "EASY",
    reactionDelaySec: 0.42,
    blockChance: 0.24,
    perfectBlockRatio: 0.08,
    dodgeChance: 0.14,
    counterChance: 0.20,
    comboExtendChance: 0.28,
    specialChance: 0.12,
    throwVsBlockChance: 0.15,
    aggressionBase: 0.45,
    decideInterval: 0.34,
  },
  normal: {
    id: "normal",
    label: "NORMAL",
    reactionDelaySec: 0.23,
    blockChance: 0.52,
    perfectBlockRatio: 0.20,
    dodgeChance: 0.30,
    counterChance: 0.48,
    comboExtendChance: 0.62,
    specialChance: 0.32,
    throwVsBlockChance: 0.42,
    aggressionBase: 0.68,
    decideInterval: 0.20,
  },
  hard: {
    id: "hard",
    label: "HARD",
    reactionDelaySec: 0.135,
    blockChance: 0.74,
    perfectBlockRatio: 0.34,
    dodgeChance: 0.46,
    counterChance: 0.76,
    comboExtendChance: 0.86,
    specialChance: 0.54,
    throwVsBlockChance: 0.72,
    aggressionBase: 0.88,
    decideInterval: 0.12,
  },
  legendary: {
    id: "legendary",
    label: "LEGENDARY",
    reactionDelaySec: 0.105, // < 120ms Apex Predator reaction time
    blockChance: 0.72,
    perfectBlockRatio: 0.45,
    dodgeChance: 0.75, // 75% zero-delay sidestep/back-dash on projectiles & heavy whiffs!
    counterChance: 0.88,
    comboExtendChance: 0.94,
    specialChance: 0.72,
    throwVsBlockChance: 0.85,
    aggressionBase: 0.96,
    decideInterval: 0.09,
  },
};

export class EnemyAIController {
  constructor(difficulty = "normal", rng = Math.random) {
    this.rng = rng;
    this.canDomain = true;
    this.adaptivePressureMult = 1.0;
    this.setDifficulty(difficulty);
    this.reset();
  }

  setAdaptivePressure(mult = 1.0) {
    this.adaptivePressureMult = Math.max(0.8, Math.min(1.15, Number(mult) || 1.0));
  }

  setDifficulty(diff) {
    this.difficulty = DIFFICULTY_PROFILES[diff] || DIFFICULTY_PROFILES.normal;
  }

  setLevelModifiers(levelSpec) {
    if (!levelSpec) return;
    this.setDifficulty(levelSpec.aiDifficulty || "normal");
    this.canDomain = levelSpec.enemyCanDomain !== false;
  }

  reset() {
    this.state = AI_STATES.IDLE;
    this.stateTimer = 0.25;
    this.decideCooldown = 0.15;
    this.strafeSign = 1;
    this.pendingReaction = null; // { targetState, triggerIn, extra }
    this.comboQueue = [];
    this.recentPlayerMoves = [];
    this.lastObservedPlayerSwing = null;
    this.lastObservedPlayerCast = "";
    this.playerBlockWatchTimer = 0;
    this.queuedFuryCombo = false;
    this.enrageTriggered = false;
    this.moveInput = { x: 0, z: 0 };
  }

  recordPlayerMove(moveId) {
    if (!moveId) return;
    this.recentPlayerMoves.push(moveId);
    if (this.recentPlayerMoves.length > 5) this.recentPlayerMoves.shift();
  }

  _getSpamFactor(moveId) {
    if (this.recentPlayerMoves.length < 3) return 0;
    const count = this.recentPlayerMoves.slice(-3).filter((m) => m === moveId).length;
    return count >= 3 ? 0.35 : 0;
  }

  _isSpammingSameAttack() {
    if (this.recentPlayerMoves.length < 3) return false;
    const last3 = this.recentPlayerMoves.slice(-3);
    return last3[0] === last3[1] && last3[1] === last3[2];
  }

  /**
   * Produces intent object consumed by CombatController:
   * { moveDir: {x,z}, sprint, blockHeld, actions: ['punch'|'kick'|'dodge'|'dash'|'special_pulse'|'special_wave'] }
   */
  update(dt, aiFighter, playerFighter, combatTimeScale = 1.0, tacticalCtx = null) {
    const intent = {
      moveX: 0,
      moveZ: 0,
      sprint: false,
      blockHeld: false,
      actions: [],
    };

    if (!aiFighter || !playerFighter || aiFighter.health.isDead()) {
      this.state = AI_STATES.IDLE;
      return intent;
    }

    const effDt = dt * combatTimeScale;
    const prof = this.difficulty;
    const isBossToji = aiFighter.characterId === "toji" && prof.id === "legendary";

    // Phase 2 Enrage ("Apex Predator") below 50% HP!
    if (isBossToji && !this.enrageTriggered && aiFighter.health.getRatio() < 0.50) {
      this.enrageTriggered = true;
      aiFighter.enrageActive = true;
      aiFighter.energy.reduceCooldowns?.(0.25);
      intent.actions.push("enrage");
    }
    const reactDelay = (aiFighter.enrageActive ? Math.min(0.095, prof.reactionDelaySec * 0.78) : prof.reactionDelaySec);

    // Track continuous player block duration for Anti-Turtle Nullify Thrust
    if (playerFighter.isBlocking) {
      this.playerBlockWatchTimer += effDt;
    } else {
      this.playerBlockWatchTimer = 0;
    }

    // 1. Forced physical states ALWAYS override AI cognition
    if (aiFighter.knockdownTimer > 0 || aiFighter.getupTimer > 0) {
      this.state = AI_STATES.KNOCKED_DOWN;
      this.pendingReaction = null;
      this.comboQueue.length = 0;
      return intent;
    }
    if (aiFighter.stunTimer > 0 || aiFighter.sensoryOverloadTimer > 0 || aiFighter.isLaunched) {
      this.state = AI_STATES.STUNNED;
      this.pendingReaction = null;
      this.comboQueue.length = 0;
      return intent;
    }
    if (aiFighter.castLockTimer > 0) {
      this.state = AI_STATES.USING_SPECIAL;
      return intent;
    }

    const dx = playerFighter.pos.x - aiFighter.pos.x;
    const dz = playerFighter.pos.z - aiFighter.pos.z;
    const dist = Math.hypot(dx, dz);
    const dirX = dist > 0.01 ? dx / dist : 0;
    const dirZ = dist > 0.01 ? dz / dist : 1;
    const perpX = -dirZ * this.strafeSign;
    const perpZ = dirX * this.strafeSign;

    const lowHpRage = aiFighter.health.getRatio() < 0.38 ? 0.18 : 0;

    // 1B. Legendary Boss Reactive Evasion on player Projectiles (Purple / Red / Dismantle / Fuga)
    const heavyProjCast = ["purple", "red", "dismantle", "fuga", "blue"].includes(playerFighter.currentCast);
    if (isBossToji && heavyProjCast && playerFighter.currentCast !== this.lastObservedPlayerCast && !aiFighter.currentMove) {
      this.lastObservedPlayerCast = playerFighter.currentCast;
      if (this.rng() < 0.75) {
        this.state = AI_STATES.DODGING;
        this.stateTimer = 0.25;
        intent.moveX = perpX;
        intent.moveZ = perpZ;
        intent.actions.push(dist < 6.5 ? "dash_behind" : "dodge");
        return intent;
      }
    } else if (!heavyProjCast) {
      this.lastObservedPlayerCast = "";
    }

    // 1C. Anti-Spam & Anti-Guard Nullify Thrust Counter!
    if (
      isBossToji &&
      (this.playerBlockWatchTimer > 1.2 || this._isSpammingSameAttack()) &&
      dist < 3.8 &&
      aiFighter.energy.canUse?.("isoh_nullify", 24)?.ok
    ) {
      this.playerBlockWatchTimer = 0;
      this.recentPlayerMoves.length = 0;
      this.state = AI_STATES.USING_SPECIAL;
      this.stateTimer = 0.55;
      intent.actions.push("special_slot2");
      return intent;
    }

    // 2. Observe player attacks with human-like reaction delay buffer (never instant 0ms input reading!)
    if (
      playerFighter.currentMove &&
      playerFighter.moveToken !== this.lastObservedPlayerSwing &&
      dist < 3.8 &&
      this.state !== AI_STATES.STUNNED &&
      this.state !== AI_STATES.KNOCKED_DOWN &&
      !aiFighter.currentMove
    ) {
      this.lastObservedPlayerSwing = playerFighter.moveToken;
      this.recordPlayerMove(playerFighter.currentMove.id);

      if (!this.pendingReaction) {
        const spamBonus = this._getSpamFactor(playerFighter.currentMove.id);
        const r = this.rng();
        const blkP = Math.min(0.92, prof.blockChance + spamBonus);
        const ddgP = Math.min(0.75, prof.dodgeChance + spamBonus * 0.5);

        if (r < blkP && !playerFighter.currentMove.unblockable) {
          this.pendingReaction = {
            type: "block",
            in: reactDelay * (0.85 + this.rng() * 0.35),
          };
        } else if (r < blkP + ddgP) {
          this.pendingReaction = {
            type: "dodge",
            in: reactDelay * (0.75 + this.rng() * 0.25),
          };
        }
      }
    }

    // Also punish player recovery / heavy whiff cleanly if player is stuck in recovery nearby
    if (
      !this.pendingReaction &&
      playerFighter.currentMove &&
      playerFighter.movePhase === "recovery" &&
      dist < 3.6 &&
      (this.state === AI_STATES.SPACING || this.state === AI_STATES.BLOCKING || this.state === AI_STATES.IDLE)
    ) {
      const whiffChance = isBossToji && playerFighter.currentMove.category !== "light" ? 0.75 : prof.counterChance;
      if (this.rng() < whiffChance) {
        this.pendingReaction = {
          type: isBossToji && playerFighter.currentMove.category !== "light" ? "dash_behind_punish" : "counter",
          in: reactDelay * (isBossToji ? 0.35 : 0.65),
        };
      }
    }

    // Consume delayed reaction when timer hits zero
    if (this.pendingReaction) {
      this.pendingReaction.in -= effDt;
      if (this.pendingReaction.in <= 0) {
        const act = this.pendingReaction;
        this.pendingReaction = null;

        if (!aiFighter.currentMove) {
          if (act.type === "block") {
            this.state = AI_STATES.BLOCKING;
            this.stateTimer = 0.38 + this.rng() * 0.25;
          } else if (act.type === "dodge") {
            this.state = AI_STATES.DODGING;
            this.stateTimer = 0.28;
            intent.moveX = perpX;
            intent.moveZ = perpZ;
            intent.actions.push("dodge");
            return intent;
          } else if (act.type === "dash_behind_punish") {
            this.state = AI_STATES.COUNTERATTACKING;
            this.stateTimer = 0.48;
            this.comboQueue = ["punch", "punch", "kick"];
            intent.actions.push("dash_behind");
            return intent;
          } else if (act.type === "counter") {
            this.state = AI_STATES.COUNTERATTACKING;
            this.stateTimer = 0.45;
            this.comboQueue = this.rng() < prof.comboExtendChance ? ["punch", "punch", "kick"] : ["kick"];
          }
        }
      }
    }

    this.stateTimer -= effDt;
    this.decideCooldown -= effDt;

    // 3. Execute active FSM state behavior
    if (this.state === AI_STATES.BLOCKING) {
      intent.blockHeld = true;
      // After taking blockstun or holding briefly, optionally counterattack!
      if (this.stateTimer <= 0 || !playerFighter.currentMove) {
        if (dist < 2.5 && this.rng() < prof.counterChance + lowHpRage) {
          this.state = AI_STATES.COUNTERATTACKING;
          this.stateTimer = 0.42;
          this.comboQueue = ["punch", "kick"];
        } else {
          this.state = AI_STATES.RECOVERING;
          this.stateTimer = 0.18;
        }
      }
      return intent;
    }

    if (this.state === AI_STATES.DODGING) {
      intent.moveX = perpX;
      intent.moveZ = perpZ;
      if (this.stateTimer <= 0) {
        if (dist < 2.8 && this.rng() < prof.counterChance) {
          this.state = AI_STATES.COUNTERATTACKING;
          this.stateTimer = 0.40;
          this.comboQueue = ["kick", "punch"];
        } else {
          this.state = AI_STATES.SPACING;
          this.stateTimer = 0.35;
        }
      }
      return intent;
    }

    if (this.state === AI_STATES.ATTACKING || this.state === AI_STATES.COUNTERATTACKING) {
      // Face player and execute queued combo inputs when attack window allows
      intent.moveX = dirX * 0.25;
      intent.moveZ = dirZ * 0.25;

      if (this.comboQueue.length > 0) {
        if (!aiFighter.currentMove || (aiFighter.hasHitThisSwing && aiFighter.moveElapsed >= aiFighter.currentMove.cancelAfterHit)) {
          const nextBtn = this.comboQueue.shift();
          intent.actions.push(nextBtn);
        }
      } else if (!aiFighter.currentMove) {
        this.state = AI_STATES.RECOVERING;
        this.stateTimer = 0.22 + (1.0 - prof.aggressionBase) * 0.28;
      }
      return intent;
    }

    if (this.state === AI_STATES.RECOVERING) {
      if (dist < 1.8) {
        intent.moveX = -dirX * 0.65 + perpX * 0.5;
        intent.moveZ = -dirZ * 0.65 + perpZ * 0.5;
      } else {
        intent.moveX = perpX * 0.6;
        intent.moveZ = perpZ * 0.6;
      }
      if (this.stateTimer <= 0) {
        this.state = AI_STATES.SPACING;
        this.stateTimer = 0.30;
      }
      return intent;
    }

    if (this.state === AI_STATES.RETREATING) {
      intent.moveX = -dirX;
      intent.moveZ = -dirZ;
      intent.sprint = dist < 3.2;
      if (dist > 5.0 || this.stateTimer <= 0) {
        this.state = AI_STATES.SPACING;
        this.stateTimer = 0.45;
      }
      return intent;
    }

    if (this.state === AI_STATES.APPROACHING) {
      intent.moveX = dirX;
      intent.moveZ = dirZ;
      intent.sprint = dist > 3.9;
      if (dist > 6.5 && this.rng() < 0.04 * prof.aggressionBase) {
        intent.actions.push("dash");
      }
      if (dist <= 2.35) {
        this._enterAttackDecision(prof, lowHpRage, playerFighter.isBlocking, aiFighter, dist, intent);
        return intent;
      }
    }

    // 4. Periodic tactical decision in IDLE / SPACING
    if (this.state === AI_STATES.IDLE || this.state === AI_STATES.SPACING) {
      if (dist > 3.6) {
        intent.moveX = dirX * 0.8 + perpX * 0.35;
        intent.moveZ = dirZ * 0.8 + perpZ * 0.35;
      } else if (dist < 1.9) {
        intent.moveX = -dirX * 0.45 + perpX * 0.75;
        intent.moveZ = -dirZ * 0.45 + perpZ * 0.75;
      } else {
        intent.moveX = perpX * 0.85;
        intent.moveZ = perpZ * 0.85;
      }

      if (this.decideCooldown <= 0) {
        this.decideCooldown = (prof.decideInterval / (this.adaptivePressureMult || 1.0)) * (0.75 + this.rng() * 0.5);
        if (this.rng() < 0.35) this.strafeSign *= -1;

        const r = this.rng();

        // Occasional Retreat when low CE / crowded & not raging
        if (dist < 2.2 && aiFighter.energy.ce < 20 && r < 0.20) {
          this.state = AI_STATES.RETREATING;
          this.stateTimer = 0.65;
          return intent;
        }

        // Phase 2 Enraged Boss Follow-up: After Fly Heads blind player, unleash Fury Cut!
        if (this.queuedFuryCombo && aiFighter.energy.isDomainReady?.()) {
          this.queuedFuryCombo = false;
          this.state = AI_STATES.USING_SPECIAL;
          this.stateTimer = 1.2;
          intent.actions.push("domain");
          return intent;
        }

        // Arena Power-Up Relic Contesting when spacing or needing RCT heal
        const targetPu = tacticalCtx?.powerUpTarget;
        if (targetPu && (aiFighter.health.getRatio() < 0.6 || this.rng() < 0.45)) {
          const px = targetPu.x - aiFighter.pos.x;
          const pz = targetPu.z - aiFighter.pos.z;
          const pd = Math.hypot(px, pz) || 1;
          intent.moveX = px / pd;
          intent.moveZ = pz / pd;
          intent.sprint = pd > 2.4;
          if (pd > 4.0 && this.rng() < 0.35) intent.actions.push("dash");
          return intent;
        }

        // Domain Expansion / Fury Cut Ultimate when ready!
        if (this.canDomain && aiFighter.energy.isDomainReady?.() && dist <= 11.5 && r < 0.34 + lowHpRage) {
          if (isBossToji && aiFighter.enrageActive && aiFighter.energy.canUse?.("fly_head_swarm", 28)?.ok) {
            this.queuedFuryCombo = true;
            this.state = AI_STATES.USING_SPECIAL;
            this.stateTimer = 0.42;
            intent.actions.push("special_slot3");
            return intent;
          }
          this.state = AI_STATES.USING_SPECIAL;
          this.stateTimer = 0.85;
          intent.actions.push("domain");
          return intent;
        }

        // Catch back-dashing / Domain-charging players with Chain of a Thousand Miles!
        if (isBossToji && dist >= 3.2 && dist <= 5.1 && aiFighter.energy.canUse?.("chain_miles", 34)?.ok && r < 0.62) {
          this.state = AI_STATES.USING_SPECIAL;
          this.stateTimer = 0.48;
          intent.actions.push("special_slot4");
          return intent;
        }

        // Power-Up Overdrive / Infinity / Heavenly Restriction when pressured or ramping up
        if (
          dist >= 2.2 &&
          !aiFighter.overdriveActive &&
          !aiFighter.infinityActive &&
          !(aiFighter.heavenlyBuffTimer > 0) &&
          aiFighter.energy.ce >= 24 &&
          r < 0.16 + lowHpRage * 0.45 + (isBossToji ? 0.15 : 0)
        ) {
          this.state = AI_STATES.USING_SPECIAL;
          this.stateTimer = 0.45;
          intent.actions.push("special_slot1");
          return intent;
        }

        // Special Ability from mid/close range (uses character's authentic signature skills!)
        if (dist >= 1.8 && dist <= 9.5 && aiFighter.energy.ce >= 28 && r < prof.specialChance + lowHpRage * 0.5) {
          this.state = AI_STATES.USING_SPECIAL;
          this.stateTimer = 0.48;
          if (aiFighter.energy.ce >= 58 && dist >= 3.0 && this.rng() < 0.38) {
            intent.actions.push("special_slot4");
          } else if (dist < 3.6) {
            intent.actions.push(aiFighter.characterId ? "special_slot3" : "special_pulse");
          } else {
            intent.actions.push(aiFighter.characterId ? "special_slot2" : "special_wave");
          }
          return intent;
        }

        if (dist > 2.65) {
          if (r < prof.aggressionBase + lowHpRage) {
            this.state = AI_STATES.APPROACHING;
            this.stateTimer = 0.9;
          } else {
            this.state = AI_STATES.SPACING;
            this.stateTimer = 0.55;
          }
        } else {
          this._enterAttackDecision(prof, lowHpRage, playerFighter.isBlocking, aiFighter, dist, intent);
        }
      }
    }

    return intent;
  }

  _enterAttackDecision(prof, lowHpRage, playerBlocking, aiFighter, dist, intent) {
    if (playerBlocking && dist < 1.9 && this.rng() < prof.throwVsBlockChance) {
      // Throw breaks player guard!
      this.state = AI_STATES.ATTACKING;
      this.stateTimer = 0.42;
      this.comboQueue = [];
      intent.actions.push("throw");
      return;
    }

    this.state = AI_STATES.ATTACKING;
    this.stateTimer = 0.65;

    const r = this.rng();
    if (r < prof.comboExtendChance + lowHpRage) {
      const patterns = [
        ["punch", "punch", "kick"],
        ["punch", "kick", "punch"],
        ["kick", "kick", "kick"],
      ];
      this.comboQueue = [...patterns[Math.floor(this.rng() * patterns.length)]];
    } else {
      this.comboQueue = [this.rng() < 0.55 ? "punch" : "kick"];
    }
  }
}
