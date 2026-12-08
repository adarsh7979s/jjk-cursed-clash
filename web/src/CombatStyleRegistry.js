/**
 * CombatStyleRegistry.js
 * Maps promoted 30 FPS mocap Combat Styles A, B, C, and E onto real playable characters
 * with Zero-GC procedural strike torque and Two-Phase Hit-Peak speed synchronization.
 *
 * Explicitly leaves Spider-Man (`spiderman`) and Toji (`toji`) 100% untouched.
 */

import * as THREE from "three";

// Module-level Zero-GC scratch objects (never allocate inside per-frame loops!)
const _ROT_UP = new THREE.Vector3(0, 1, 0);
const _ROT_RIGHT = new THREE.Vector3(1, 0, 0);
const _ROT_VEC = new THREE.Vector3();
const _ROT_Q1 = new THREE.Quaternion();
const _ROT_Q2 = new THREE.Quaternion();
const _ROT_QP = new THREE.Quaternion();

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export const COMBAT_CLIP_URLS = {
  gojo: "./assets/combat_clips/gojo_combat.glb?v=p1",
  sukuna: "./assets/combat_clips/sukuna_combat.glb?v=p1",
  awakened_sukuna: "./assets/combat_clips/sukuna_combat.glb?v=p1",
  luffy: "./assets/combat_clips/luffy_combat.glb?v=p1",
  iron_man: "./assets/combat_clips/iron_man_combat.glb?v=p1",
  kratos: "./assets/combat_clips/kratos_combat.glb?v=p1",
  goku: "./assets/combat_clips/goku_combat.glb?v=p1",
  naruto: "./assets/combat_clips/naruto_combat.glb?v=p2",
};

export const CLIP_TIMINGS = {
  // Style A — Rapid Martial Artist (Wing-Chun / Karate)
  StyleA_Punch1: { duration: 0.6333, peakTime: 0.2667 },
  StyleA_Punch2: { duration: 1.5000, peakTime: 0.6333 },
  StyleA_Punch3: { duration: 1.8000, peakTime: 0.9333 },
  StyleA_Kick1: { duration: 0.8667, peakTime: 0.4000 },
  StyleA_Kick2: { duration: 1.1333, peakTime: 0.4000 },
  StyleA_Kick3: { duration: 0.8667, peakTime: 0.3667 },

  // Style B — Heavy Brawler / Boxer
  StyleB_Punch1: { duration: 0.8667, peakTime: 0.4333 },
  StyleB_Punch2: { duration: 0.7333, peakTime: 0.3333 },
  StyleB_Punch3: { duration: 0.8333, peakTime: 0.3333 },
  StyleB_Kick1: { duration: 1.1333, peakTime: 0.4000 },
  StyleB_Kick2: { duration: 0.8667, peakTime: 0.4000 },
  StyleB_Kick3: { duration: 0.8667, peakTime: 0.4000 },

  // Style C — Predator / Feral Slasher
  StyleC_Punch1: { duration: 0.6667, peakTime: 0.3000 },
  StyleC_Punch2: { duration: 1.5667, peakTime: 0.6667 },
  StyleC_Punch3: { duration: 1.5667, peakTime: 0.7000 },
  StyleC_Kick1: { duration: 0.8667, peakTime: 0.4000 },
  StyleC_Kick2: { duration: 0.8667, peakTime: 0.4000 },
  StyleC_Kick3: { duration: 0.7333, peakTime: 0.3333 },

  // Style E — Titan / Heavy Bruiser
  StyleE_Kick1: { duration: 1.6000, peakTime: 0.6667 },
  StyleE_Kick2: { duration: 1.1333, peakTime: 0.4000 },
  StyleE_Kick3: { duration: 0.8667, peakTime: 0.4000 },
};

export const STYLE_ARCHETYPES = {
  A: {
    id: "A",
    blendIn: 0.04,
    holdSec: 0.0,
    crouchPitch: 0.0,
    moves: {
      JAB: { anim: "StyleA_Punch1", coilDeg: -8, yawDeg: 18, pitchDeg: 4 },
      CROSS: { anim: "StyleA_Punch2", coilDeg: -10, yawDeg: -22, pitchDeg: 6 },
      HEAVY_FINISH: { anim: "StyleA_Punch3", coilDeg: -11, yawDeg: 24, pitchDeg: 8 },
      KICK_LOW: { anim: "StyleA_Kick1", coilDeg: -10, yawDeg: 20, pitchDeg: -4 },
      KICK_ROUNDHOUSE: { anim: "StyleA_Kick2", coilDeg: -12, yawDeg: -24, pitchDeg: -5 },
      CYCLONE_KICK: { anim: "StyleA_Kick3", coilDeg: -12, yawDeg: 28, pitchDeg: 3 },
      COUNTER_STRIKE: { anim: "StyleA_Punch3", coilDeg: -11, yawDeg: 24, pitchDeg: 8 },
      GUARD_BREAK_THROW: { anim: "StyleA_Punch3", coilDeg: -11, yawDeg: 24, pitchDeg: 8 },
      AIR_PUNCH: { anim: "StyleA_Punch1", coilDeg: -8, yawDeg: 16, pitchDeg: 4 },
      AIR_KICK: { anim: "StyleA_Kick2", coilDeg: -12, yawDeg: -22, pitchDeg: -4 },
    },
  },
  B: {
    id: "B",
    blendIn: 0.055,
    holdSec: 0.052,
    crouchPitch: 0.0,
    moves: {
      JAB: { anim: "StyleB_Punch1", coilDeg: -12, yawDeg: 25, pitchDeg: 7 },
      CROSS: { anim: "StyleB_Punch2", coilDeg: -13, yawDeg: -24, pitchDeg: -5 },
      HEAVY_FINISH: { anim: "StyleB_Punch3", coilDeg: -12, yawDeg: 22, pitchDeg: 8 },
      KICK_LOW: { anim: "StyleB_Kick1", coilDeg: -10, yawDeg: 18, pitchDeg: -7 },
      KICK_ROUNDHOUSE: { anim: "StyleB_Kick2", coilDeg: -11, yawDeg: -20, pitchDeg: 6 },
      CYCLONE_KICK: { anim: "StyleB_Kick3", coilDeg: -14, yawDeg: 26, pitchDeg: -4 },
      COUNTER_STRIKE: { anim: "StyleB_Punch2", coilDeg: -13, yawDeg: -24, pitchDeg: -5 },
      GUARD_BREAK_THROW: { anim: "StyleB_Punch3", coilDeg: -12, yawDeg: 22, pitchDeg: 8 },
      AIR_PUNCH: { anim: "StyleB_Punch1", coilDeg: -10, yawDeg: 20, pitchDeg: 5 },
      AIR_KICK: { anim: "StyleB_Kick3", coilDeg: -12, yawDeg: 24, pitchDeg: -4 },
    },
  },
  C: {
    id: "C",
    blendIn: 0.045,
    holdSec: 0.040,
    crouchPitch: 0.14,
    moves: {
      JAB: { anim: "StyleC_Punch1", coilDeg: -12, yawDeg: 24, pitchDeg: 9 },
      CROSS: { anim: "StyleC_Punch2", coilDeg: -12, yawDeg: -26, pitchDeg: 9 },
      HEAVY_FINISH: { anim: "StyleC_Punch3", coilDeg: 10, yawDeg: -24, pitchDeg: 11 },
      KICK_LOW: { anim: "StyleC_Kick1", coilDeg: -10, yawDeg: 22, pitchDeg: 6 },
      KICK_ROUNDHOUSE: { anim: "StyleC_Kick2", coilDeg: -12, yawDeg: -24, pitchDeg: -4 },
      CYCLONE_KICK: { anim: "StyleC_Kick3", coilDeg: -13, yawDeg: 28, pitchDeg: -5 },
      DASH_STRIKE: { anim: "StyleC_Punch2", coilDeg: -10, yawDeg: -22, pitchDeg: 8 },
      COUNTER_STRIKE: { anim: "StyleC_Punch3", coilDeg: 10, yawDeg: -24, pitchDeg: 11 },
      GUARD_BREAK_THROW: { anim: "StyleC_Punch3", coilDeg: 10, yawDeg: -24, pitchDeg: 11 },
      AIR_PUNCH: { anim: "StyleC_Punch1", coilDeg: -10, yawDeg: 20, pitchDeg: 6 },
      AIR_KICK: { anim: "StyleC_Kick3", coilDeg: -12, yawDeg: 24, pitchDeg: -4 },
    },
  },
  E: {
    id: "E",
    blendIn: 0.06,
    holdSec: 0.058,
    crouchPitch: 0.0,
    // Kratos preserves all bespoke Leviathan Axe clips on punch/axe slots and upgrades kicks to Style E
    moves: {
      KICK_LOW: { anim: "StyleE_Kick1", coilDeg: -10, yawDeg: 18, pitchDeg: 6 },
      KICK_ROUNDHOUSE: { anim: "StyleE_Kick2", coilDeg: -12, yawDeg: -22, pitchDeg: -6 },
      CYCLONE_KICK: { anim: "StyleE_Kick3", coilDeg: -14, yawDeg: 28, pitchDeg: -6 },
    },
  },
};

export const CHARACTER_STYLE_MAP = {
  gojo: "A",
  goku: "A",
  naruto: "A",
  luffy: "B",
  iron_man: "B",
  sukuna: "C",
  awakened_sukuna: "C",
  kratos: "E",
  // toji & spiderman intentionally omitted (100% untouched)
};

function _rotateBoneWorldAxis(bone, localAxis, yawRotateY, angleRad) {
  if (!bone || !bone.parent || Math.abs(angleRad) < 1e-5) return;
  _ROT_VEC.copy(localAxis);
  if (yawRotateY !== 0) _ROT_VEC.applyAxisAngle(_ROT_UP, yawRotateY);
  _ROT_VEC.normalize();

  bone.parent.updateMatrixWorld(true);
  bone.parent.getWorldQuaternion(_ROT_QP);
  _ROT_Q1.setFromAxisAngle(_ROT_VEC, angleRad);
  _ROT_Q2.copy(_ROT_QP).invert().multiply(_ROT_Q1).multiply(_ROT_QP);
  bone.quaternion.premultiply(_ROT_Q2);
  bone.updateMatrixWorld(true);
}

/**
 * Resolve a promoted Style A/B/C/E move config + Two-Phase Hit-Peak speed parameters
 * for the given fighter when the target clip action is present on `fighter.actions`.
 */
export function resolveRosterCombatMove(characterId, moveDef, actions, atkMult = 1.0) {
  if (!characterId || !moveDef || !actions) return null;
  const styleId = CHARACTER_STYLE_MAP[characterId];
  if (!styleId) return null;
  const style = STYLE_ARCHETYPES[styleId];
  const slotCfg = style?.moves?.[moveDef.id];
  if (!slotCfg) return null;
  const action = actions[slotCfg.anim];
  if (!action) return null;

  const clipObj = action.getClip?.();
  const timing = CLIP_TIMINGS[slotCfg.anim];
  const clipDur = Math.max(0.25, clipObj?.duration || timing?.duration || 0.8);
  const clipPeak = Math.min(clipDur - 0.08, Math.max(0.08, timing?.peakTime || clipDur * 0.44));

  const startup = moveDef.startup || 0.12;
  const active = moveDef.active || 0.12;
  const recovery = moveDef.recovery || 0.22;
  const effAtkMult = Math.max(0.4, atkMult);
  // Keep totalDur & tHit in `moveElapsed` units (which increment at `fDt * atkMult`)
  const totalDur = startup + active + recovery;
  const tHit = startup + 0.35 * active;
  const blendIn = style.blendIn;
  const targetRealPeak = Math.max(0.075, tHit / effAtkMult - blendIn * 0.15);
  const phase1Speed = clamp(clipPeak / targetRealPeak, 0.55, 4.2);

  return {
    style,
    anim: slotCfg.anim,
    coilDeg: slotCfg.coilDeg ?? -10,
    yawDeg: slotCfg.yawDeg ?? 20,
    pitchDeg: slotCfg.pitchDeg ?? 5,
    blendIn,
    holdSec: moveDef.category === "heavy" || moveDef.isHeavyImpact ? style.holdSec : 0.0,
    atkMult: effAtkMult,
    clipDur,
    clipPeak,
    tHit,
    totalDur,
    phase1Speed,
    phase2Done: false,
    holdActive: false,
    holdTimer: 0,
  };
}

/**
 * Update Two-Phase Hit-Peak Speed & apex hang-time slow-down cleanly without delaying frame data.
 */
export function stepRosterCombatTiming(fighter, simDt) {
  const st = fighter?._activeRosterStyle;
  if (!st || !fighter.currentMove) {
    if (fighter) fighter._activeRosterStyle = null;
    return;
  }
  const elapsed = fighter.moveElapsed || 0;
  const curAtkMult = Math.max(0.4, fighter.getAttackSpeedMultiplier?.() || st.atkMult || 1.0);

  if (st.holdTimer > 0) {
    st.holdTimer = Math.max(0, st.holdTimer - simDt);
    fighter.currentAction?.setEffectiveTimeScale?.(0.22);
    if (st.holdTimer === 0) {
      st.phase2Done = true;
      const remClip = Math.max(0.10, st.clipDur - (st.clipPeak + st.holdSec * 0.22));
      const remRealDur = Math.max(0.10, (st.totalDur - elapsed) / curAtkMult);
      fighter.currentAction?.setEffectiveTimeScale?.(clamp(remClip / remRealDur, 0.72, 3.6));
    }
    return;
  }

  if (!st.phase2Done && elapsed >= st.tHit) {
    if (st.holdSec > 0.01 && !st.holdActive) {
      st.holdActive = true;
      st.holdTimer = st.holdSec;
      fighter.currentAction?.setEffectiveTimeScale?.(0.22);
    } else {
      st.phase2Done = true;
      const remClip = Math.max(0.10, st.clipDur - st.clipPeak);
      const remRealDur = Math.max(0.10, (st.totalDur - elapsed) / curAtkMult);
      fighter.currentAction?.setEffectiveTimeScale?.(clamp(remClip / remRealDur, 0.72, 3.6));
    }
  }
}

/**
 * Zero-GC Procedural Strike Torque + subtle Feral Predator crouch applied right after `mixer.update()`.
 * Returns vertical hip dip in meters for `FighterController`'s model-Y ground/dip alignment.
 */
export function applyRosterStrikeTorque(fighter) {
  const st = fighter?._activeRosterStyle;
  if (!st || !fighter?.currentMove || !fighter.bones) return 0;

  const bones = fighter.bones;
  if (st.style?.crouchPitch > 0.01) {
    _rotateBoneWorldAxis(bones.Spine, _ROT_RIGHT, fighter.yaw, st.style.crouchPitch * 0.55);
    _rotateBoneWorldAxis(bones.Chest, _ROT_RIGHT, fighter.yaw, st.style.crouchPitch * 0.45);
  }

  const u = (fighter.moveElapsed || 0) / Math.max(0.05, st.tHit);
  const coilRad = THREE.MathUtils.degToRad(st.coilDeg);
  const yawRad = THREE.MathUtils.degToRad(st.yawDeg);
  const pitchRad = THREE.MathUtils.degToRad(st.pitchDeg);

  let yawAngle = 0;
  let pitchAngle = 0;
  let hipDip = 0;

  if (u < 0.34) {
    const k = Math.sin((u / 0.34) * Math.PI * 0.5);
    yawAngle = coilRad * k;
    hipDip = -0.035 * k;
  } else if (u <= 1.0) {
    const k = clamp((u - 0.34) / 0.56, 0, 1);
    const snap = k * k * (3 - 2 * k);
    yawAngle = coilRad * (1 - snap) + yawRad * snap;
    pitchAngle = pitchRad * snap;
    hipDip = -0.035 * (1 - snap);
  } else {
    const remFrac = clamp(((fighter.moveElapsed || 0) - st.tHit) / Math.max(0.08, st.totalDur - st.tHit), 0, 1);
    const decay = Math.exp(-4.6 * remFrac) * (1 - remFrac);
    yawAngle = yawRad * decay;
    pitchAngle = pitchRad * decay;
  }

  _rotateBoneWorldAxis(bones.Hips, _ROT_UP, 0, yawAngle * 0.42);
  _rotateBoneWorldAxis(bones.Spine, _ROT_UP, 0, yawAngle * 0.26);
  _rotateBoneWorldAxis(bones.Chest, _ROT_UP, 0, yawAngle * 0.32);
  if (Math.abs(pitchAngle) > 1e-4) {
    _rotateBoneWorldAxis(bones.Chest, _ROT_RIGHT, fighter.yaw, pitchAngle);
  }
  return hipDip;
}
