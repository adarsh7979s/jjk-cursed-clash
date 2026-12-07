/**
 * ComboSystem.js
 * Timing-sensitive combo chain resolver supporting per-character fighting styles,
 * combo damage scaling (anti-infinite), route labels, and combo-escape trigger threshold.
 */

import { MOVE_DEFS, getMoveTable, getMovePhase } from "./AttackSystem.js";

const BASE_COMMON_ROUTES = [
  { seq: ["JAB", "CROSS", "KICK_ROUNDHOUSE"], name: "PUNCH · PUNCH · KICK!" },
  { seq: ["JAB", "KICK_LOW", "CROSS"], name: "SWITCH-HIT COMBO!" },
  { seq: ["JAB", "CROSS", "HEAVY_FINISH"], name: "TRIPLE STRIKE FINISHER!" },
  { seq: ["JAB", "CROSS", "HEAVY_FINISH", "CYCLONE_KICK"], name: "4-HIT CYCLONE COMBO!" },
  { seq: ["JAB", "CROSS", "KICK_ROUNDHOUSE", "LAUNCHER"], name: "HEAVEN LAUNCHER COMBO!" },
  { seq: ["JAB", "KICK_LOW", "CROSS", "KICK_ROUNDHOUSE"], name: "FLAWLESS WEAVE COMBO!" },
  { seq: ["KICK_LOW", "KICK_ROUNDHOUSE", "LAUNCHER"], name: "RISING KICK LAUNCHER!" },
  { seq: ["KICK_LOW", "CROSS", "HEAVY_FINISH"], name: "LOW-HIGH SMASH!" },
  { seq: ["KICK_LOW", "KICK_ROUNDHOUSE", "HEAVY_FINISH", "CYCLONE_KICK"], name: "TEMPEST 4-HIT RUSH!" },
  { seq: ["DASH_STRIKE", "JAB", "CROSS"], name: "FLASH BLITZ RUSH!" },
  { seq: ["AIR_PUNCH", "AIR_KICK"], name: "AERIAL COMBO!" },
  { seq: ["AIR_PUNCH", "AIR_CROSS", "AIR_KICK"], name: "SKY JUGGLE FINISHER!" },
  { seq: ["SWEEP_TRIP", "CROSS", "KICK_ROUNDHOUSE"], name: "SWEEP RESET COMBO!" },
  { seq: ["COUNTER_STRIKE"], name: "PERFECT COUNTER!" },
];

const NAMED_ROUTES_BY_STYLE = {
  gojo: [
    ...BASE_COMMON_ROUTES,
    { seq: ["JAB", "KICK_LOW", "HEAVY_FINISH"], name: "LIMITLESS PALM COMBO!" },
    { seq: ["JAB", "CROSS", "HEAVY_FINISH", "CYCLONE_KICK"], name: "HONORED ONE CYCLONE!" },
    { seq: ["KICK_LOW", "KICK_ROUNDHOUSE", "LAUNCHER"], name: "SIX EYES LAUNCHER!" },
  ],
  sukuna: [
    ...BASE_COMMON_ROUTES,
    { seq: ["JAB", "CROSS", "KICK_ROUNDHOUSE"], name: "CLAW · REND · CRESCENT!" },
    { seq: ["JAB", "KICK_LOW", "HEAVY_FINISH"], name: "SHRINE X-REND COMBO!" },
    { seq: ["JAB", "CROSS", "HEAVY_FINISH", "CYCLONE_KICK"], name: "MALEVOLENT TORNADO!" },
    { seq: ["KICK_LOW", "KICK_ROUNDHOUSE", "LAUNCHER"], name: "KING'S SLAUGHTER!" },
    { seq: ["DASH_STRIKE", "JAB", "CROSS"], name: "PREDATOR BLITZ!" },
    { seq: ["AIR_PUNCH", "AIR_KICK"], name: "AIR CLEAVE DROP!" },
    { seq: ["COUNTER_STRIKE"], name: "BLACK FLASH COUNTER!" },
  ],
  toji: [
    ...BASE_COMMON_ROUTES,
    { seq: ["JAB", "CROSS", "HEAVY_FINISH"], name: "INVERTED SPEAR REND!" },
    { seq: ["JAB", "CROSS", "HEAVY_FINISH", "CYCLONE_KICK"], name: "SORCERER KILLER CYCLONE!" },
    { seq: ["KICK_LOW", "CROSS", "KICK_ROUNDHOUSE"], name: "HEAVENLY SEVER MIXUP!" },
  ],
  luffy: [
    ...BASE_COMMON_ROUTES,
    { seq: ["JAB", "CROSS", "HEAVY_FINISH"], name: "GOMU PISTOL · BAZOOKA!" },
    { seq: ["JAB", "CROSS", "HEAVY_FINISH", "CYCLONE_KICK"], name: "GUM-GUM TORNADO STORM!" },
    { seq: ["JAB", "KICK_LOW", "CROSS", "KICK_ROUNDHOUSE"], name: "RUBBER WHIP · AXE DROP!" },
  ],
  goku: [
    ...BASE_COMMON_ROUTES,
    { seq: ["JAB", "CROSS", "HEAVY_FINISH"], name: "SONIC METEOR CRASH!" },
    { seq: ["JAB", "CROSS", "HEAVY_FINISH", "CYCLONE_KICK"], name: "SAIYAN HURRICANE RUSH!" },
    { seq: ["KICK_LOW", "KICK_ROUNDHOUSE", "LAUNCHER"], name: "DRAGON ASCENSION!" },
  ],
  naruto: [
    ...BASE_COMMON_ROUTES,
    { seq: ["JAB", "CROSS", "HEAVY_FINISH"], name: "UZUMAKI RASEN SMASH!" },
    { seq: ["JAB", "CROSS", "HEAVY_FINISH", "CYCLONE_KICK"], name: "KONOHA GALE BARRAGE!" },
  ],
  iron_man: [
    ...BASE_COMMON_ROUTES,
    { seq: ["JAB", "CROSS", "HEAVY_FINISH"], name: "THRUSTER REPULSOR SLAM!" },
    { seq: ["JAB", "CROSS", "HEAVY_FINISH", "CYCLONE_KICK"], name: "AFTERBURNER OVERCLOCK!" },
  ],
  spiderman: [
    ...BASE_COMMON_ROUTES,
    { seq: ["JAB", "CROSS", "HEAVY_FINISH"], name: "SPIDER WEB SLAM!" },
    { seq: ["JAB", "CROSS", "HEAVY_FINISH", "CYCLONE_KICK"], name: "ACROBAT WEB TORNADO!" },
  ],
  kratos: [
    ...BASE_COMMON_ROUTES,
    { seq: ["JAB", "CROSS", "HEAVY_FINISH"], name: "LEVIATHAN EXECUTIONER!" },
    { seq: ["JAB", "CROSS", "HEAVY_FINISH", "CYCLONE_KICK"], name: "CYCLONE OF SPARTA!" },
    { seq: ["KICK_LOW", "KICK_ROUNDHOUSE", "LAUNCHER"], name: "SPARTAN KICK ASCENSION!" },
  ],
};

export class ComboSystem {
  constructor() {
    this.attackerStrings = new Map();
    this.defenderComboReceived = new Map();
  }

  resetFighter(fighterId) {
    this.attackerStrings.delete(fighterId);
    this.defenderComboReceived.delete(fighterId);
  }

  _getState(id) {
    if (!this.attackerStrings.has(id)) {
      this.attackerStrings.set(id, {
        seq: [],
        hits: 0,
        totalDamage: 0,
        comboTimer: 0,
        routeTitle: "",
        counterWindow: 0,
        counterSource: "",
      });
    }
    return this.attackerStrings.get(id);
  }

  _getDefenderState(id) {
    if (!this.defenderComboReceived.has(id)) {
      this.defenderComboReceived.set(id, {
        hitsTaken: 0,
        burstCharge: 0,
      });
    }
    return this.defenderComboReceived.get(id);
  }

  tick(dt) {
    for (const st of this.attackerStrings.values()) {
      if (st.comboTimer > 0) {
        st.comboTimer = Math.max(0, st.comboTimer - dt);
        if (st.comboTimer === 0) {
          st.seq.length = 0;
          st.hits = 0;
          st.totalDamage = 0;
          st.routeTitle = "";
        }
      }
      if (st.counterWindow > 0) {
        st.counterWindow = Math.max(0, st.counterWindow - dt);
        if (st.counterWindow === 0) st.counterSource = "";
      }
    }
  }

  grantCounterWindow(fighterId, source = "BLOCK", duration = 0.58) {
    const st = this._getState(fighterId);
    st.counterWindow = Math.max(st.counterWindow, duration);
    st.counterSource = source;
  }

  hasCounterWindow(fighterId) {
    return this._getState(fighterId).counterWindow > 0;
  }

  resolveRequestedMove(fighterId, buttonType, context) {
    const {
      currentMove,
      moveElapsed,
      hasHitThisSwing,
      isAirborne,
      isDashing,
      isBlocking,
      styleKey = "gojo",
    } = context;

    const moves = getMoveTable(styleKey);
    const st = this._getState(fighterId);

    // Block + Punch close grab throw breaks opponent guard; Block + Kick executes quick Low Sweep
    if (isBlocking && buttonType === "punch" && !isAirborne) {
      return moves.GUARD_BREAK_THROW;
    }
    if (isBlocking && buttonType === "kick" && !isAirborne) {
      return moves.SWEEP_TRIP;
    }

    // Perfect Dodge / Perfect Block counterattack
    if ((buttonType === "punch" || buttonType === "kick") && st.counterWindow > 0 && !currentMove && !isAirborne) {
      st.counterWindow = 0;
      st.counterSource = "";
      return moves.COUNTER_STRIKE;
    }

    // Aerial transitions
    if (isAirborne) {
      if (!currentMove) {
        return buttonType === "kick" ? moves.AIR_KICK : moves.AIR_PUNCH;
      }
      if (hasHitThisSwing && currentMove.chainNext && currentMove.chainNext[buttonType]) {
        const nextId = currentMove.chainNext[buttonType];
        return moves[nextId] || null;
      }
      return null;
    }

    // Dash strike opener
    if (isDashing && !currentMove && (buttonType === "punch" || buttonType === "kick")) {
      return moves.DASH_STRIKE;
    }

    // Fresh ground neutral opener
    if (!currentMove) {
      return buttonType === "kick" ? moves.KICK_LOW : moves.JAB;
    }

    // Timing-sensitive cancel window
    const phase = getMovePhase(currentMove, moveElapsed);
    const canCancel =
      hasHitThisSwing &&
      (phase === "active" || phase === "recovery") &&
      moveElapsed >= currentMove.cancelAfterHit;

    if (!canCancel) return null;

    const nextId = currentMove.chainNext?.[buttonType];
    return nextId ? moves[nextId] || null : null;
  }

  getDamageScale(nextHitIndex) {
    if (nextHitIndex <= 1) return 1.0;
    const table = [1.0, 1.0, 0.90, 0.80, 0.70, 0.60, 0.50, 0.42, 0.35];
    return table[Math.min(nextHitIndex, table.length - 1)];
  }

  registerHit(attackerId, defenderId, moveId, rawDamage, isSensoryOverload = false, styleKey = "gojo") {
    const st = this._getState(attackerId);
    const def = this._getDefenderState(defenderId);
    const moves = getMoveTable(styleKey);

    const nextHitNumber = st.hits + 1;
    const scale = this.getDamageScale(nextHitNumber);
    const finalDamage = Math.max(4, Math.round(rawDamage * scale));

    st.hits = nextHitNumber;
    st.totalDamage += finalDamage;
    st.comboTimer = 2.35;
    st.seq.push(moveId);
    if (st.seq.length > 5) st.seq.shift();

    const routes = NAMED_ROUTES_BY_STYLE[styleKey] || NAMED_ROUTES_BY_STYLE.gojo;
    st.routeTitle = "";
    for (const r of routes) {
      if (st.seq.length >= r.seq.length) {
        const tail = st.seq.slice(st.seq.length - r.seq.length);
        if (r.seq.every((m, idx) => tail[idx] === m)) {
          st.routeTitle = r.name;
        }
      }
    }

    def.hitsTaken += 1;
    def.burstCharge += isSensoryOverload ? 8 : 22;

    const shouldEscape = !isSensoryOverload && def.hitsTaken >= 6 && def.burstCharge >= 100;
    if (shouldEscape) {
      def.hitsTaken = 0;
      def.burstCharge = 0;
    }

    return {
      finalDamage,
      scale,
      comboCount: st.hits,
      totalDamage: st.totalDamage,
      routeTitle: st.routeTitle || (moves[moveId]?.label ?? MOVE_DEFS[moveId]?.label ?? moveId),
      triggerEscape: shouldEscape,
    };
  }

  clearDefenderCombo(defenderId) {
    const def = this._getDefenderState(defenderId);
    def.hitsTaken = 0;
    def.burstCharge = 0;
  }

  getAttackerCombo(fighterId) {
    const st = this._getState(fighterId);
    return {
      hits: st.hits,
      totalDamage: st.totalDamage,
      routeTitle: st.routeTitle,
      active: st.comboTimer > 0 && st.hits > 0,
      hasCounter: st.counterWindow > 0,
    };
  }
}
