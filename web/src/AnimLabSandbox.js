/**
 * AnimLabSandbox.js
 * Isolated ?animLab=1 Animation Review Sandbox (`test_fighter`).
 * Zero impact on Toji, the 9 main playable fighters, Arcade/Versus/Online modes,
 * MOVE_DEFS*, CharacterCatalog, or existing unit tests.
 */

import * as THREE from "three";

export const STAGING_GLB_URL = "./assets/anims_staging/test_fighter_clips.glb?v=lab3";
export const STAGING_MANIFEST_URL = "./assets/anims_staging/clips_manifest.json?v=lab3";

// Module-level zero-GC scratch objects (never allocate inside per-frame loops!)
const _LAB_UP = new THREE.Vector3(0, 1, 0);
const _LAB_RIGHT = new THREE.Vector3(1, 0, 0);
const _LAB_Q1 = new THREE.Quaternion();
const _LAB_Q2 = new THREE.Quaternion();
const _LAB_QP = new THREE.Quaternion();
const _LAB_VEC1 = new THREE.Vector3();
const _LAB_VEC2 = new THREE.Vector3();
const _LAB_FWD = new THREE.Vector3();

const BONE_NAMES_52_CHECK = [
  "LeftHand", "RightHand", "LeftFoot", "RightFoot",
  "LeftLowerArm", "RightLowerArm", "LeftLowerLeg", "RightLowerLeg",
  "Hips", "Spine", "Spine1", "Chest", "Neck", "Head",
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * 5 Distinct Close-Combat Styles (3 distinct Punches + 3 distinct Kicks each;
 * ZERO kick or punch clip duplication inside or across styles).
 */
export const COMBAT_STYLES = {
  A: {
    id: "A",
    name: "WING-CHUN / RAPID MARTIAL",
    shortName: "A · WING-CHUN",
    archetype: "Speedster Chain · Crisp 0.04s Blend · Minimal Hold",
    blendIn: 0.04,
    holdMs: 0,
    crouchPitch: 0.0,
    crouchDrop: 0.0,
    punches: [
      { id: "LAB_A_P1", label: "CHAIN JAB", anim: "StyleA_Punch1", kind: "punch", category: "light", startup: 0.11, active: 0.11, recovery: 0.16, reach: 2.05, damage: 34, lungeDist: 0.22, coilDeg: -8, yawDeg: 18, pitchDeg: 4, torsoLead: "right" },
      { id: "LAB_A_P2", label: "WING-CHUN EMPI", anim: "StyleA_Punch2", kind: "punch", category: "light", startup: 0.13, active: 0.12, recovery: 0.18, reach: 2.20, damage: 46, lungeDist: 0.30, coilDeg: -10, yawDeg: -22, pitchDeg: 6, torsoLead: "left" },
      { id: "LAB_A_P3", label: "OIDUKI LUNGE PALM", anim: "StyleA_Punch3", kind: "punch", category: "heavy", startup: 0.15, active: 0.14, recovery: 0.24, reach: 2.40, damage: 72, lungeDist: 0.40, coilDeg: -11, yawDeg: 24, pitchDeg: 8, torsoLead: "right", isHeavyImpact: true },
    ],
    kicks: [
      { id: "LAB_A_K1", label: "YOKOGERI SIDE KICK", anim: "StyleA_Kick1", kind: "kick", category: "heavy", startup: 0.13, active: 0.12, recovery: 0.21, reach: 2.35, damage: 48, lungeDist: 0.26, coilDeg: -10, yawDeg: 20, pitchDeg: -4, torsoLead: "right" },
      { id: "LAB_A_K2", label: "MAWASHIGERI ROUNDHOUSE", anim: "StyleA_Kick2", kind: "kick", category: "heavy", startup: 0.15, active: 0.14, recovery: 0.23, reach: 2.50, damage: 66, lungeDist: 0.32, coilDeg: -12, yawDeg: -24, pitchDeg: -5, torsoLead: "left", isHeavyImpact: true },
      { id: "LAB_A_K3", label: "WUSHU CYCLONE KICK", anim: "StyleA_Kick3", kind: "kick", category: "heavy", startup: 0.17, active: 0.15, recovery: 0.25, reach: 2.65, damage: 88, lungeDist: 0.40, coilDeg: -12, yawDeg: 28, pitchDeg: 3, torsoLead: "right", isHeavyImpact: true, isCritical: true },
    ],
  },
  B: {
    id: "B",
    name: "HEAVY BRAWLER / BOXER",
    shortName: "B · BRAWLER",
    archetype: "Heavy Weight · 55ms Impact Pose Hold · Torque Snap",
    blendIn: 0.06,
    holdMs: 56,
    crouchPitch: 0.05,
    crouchDrop: 0.02,
    punches: [
      { id: "LAB_B_P1", label: "HEAVY HAYMAKER", anim: "StyleB_Punch1", kind: "punch", category: "light", startup: 0.13, active: 0.12, recovery: 0.21, reach: 2.15, damage: 44, lungeDist: 0.28, coilDeg: -12, yawDeg: 25, pitchDeg: 7, torsoLead: "right" },
      { id: "LAB_B_P2", label: "RISING UPPERCUT", anim: "StyleB_Punch2", kind: "punch", category: "heavy", startup: 0.14, active: 0.13, recovery: 0.22, reach: 2.25, damage: 62, lungeDist: 0.32, coilDeg: -13, yawDeg: -24, pitchDeg: -5, torsoLead: "left", isHeavyImpact: true },
      { id: "LAB_B_P3", label: "BODY-BLOW RUSH", anim: "StyleB_Punch3", kind: "punch", category: "heavy", startup: 0.16, active: 0.14, recovery: 0.26, reach: 2.38, damage: 82, lungeDist: 0.42, coilDeg: -12, yawDeg: 22, pitchDeg: 8, torsoLead: "right", isHeavyImpact: true },
    ],
    kicks: [
      { id: "LAB_B_K1", label: "SPARTAN FRONT KICK", anim: "StyleB_Kick1", kind: "kick", category: "heavy", startup: 0.15, active: 0.13, recovery: 0.24, reach: 2.48, damage: 56, lungeDist: 0.34, coilDeg: -10, yawDeg: 18, pitchDeg: -7, torsoLead: "right", isHeavyImpact: true },
      { id: "LAB_B_K2", label: "BRUTAL KNEE / KICK", anim: "StyleB_Kick2", kind: "kick", category: "heavy", startup: 0.14, active: 0.13, recovery: 0.23, reach: 2.25, damage: 60, lungeDist: 0.32, coilDeg: -11, yawDeg: -20, pitchDeg: 6, torsoLead: "left" },
      { id: "LAB_B_K3", label: "BRAWLER ROUNDHOUSE", anim: "StyleB_Kick3", kind: "kick", category: "heavy", startup: 0.17, active: 0.15, recovery: 0.27, reach: 2.58, damage: 90, lungeDist: 0.40, coilDeg: -14, yawDeg: 26, pitchDeg: -4, torsoLead: "right", isHeavyImpact: true, isCritical: true },
    ],
  },
  C: {
    id: "C",
    name: "PREDATOR / FERAL SLASHER",
    shortName: "C · PREDATOR",
    archetype: "Crouched Stance · Wide Claw Sweeps · 42ms Rend Hold",
    blendIn: 0.05,
    holdMs: 42,
    crouchPitch: 0.22,
    crouchDrop: 0.08,
    punches: [
      { id: "LAB_C_P1", label: "FERAL CLAW LEFT", anim: "StyleC_Punch1", kind: "slash", category: "light", isSlash: true, startup: 0.12, active: 0.12, recovery: 0.19, reach: 2.25, damage: 40, lungeDist: 0.34, coilDeg: -12, yawDeg: 24, pitchDeg: 9, torsoLead: "right" },
      { id: "LAB_C_P2", label: "CROSS RAKE RIGHT", anim: "StyleC_Punch2", kind: "slash", category: "light", isSlash: true, startup: 0.13, active: 0.12, recovery: 0.20, reach: 2.32, damage: 52, lungeDist: 0.38, coilDeg: -12, yawDeg: -26, pitchDeg: 9, torsoLead: "left" },
      { id: "LAB_C_P3", label: "LUNGING SHRED", anim: "StyleC_Punch3", kind: "slash", category: "heavy", isSlash: true, startup: 0.19, active: 0.14, recovery: 0.22, reach: 2.55, damage: 84, lungeDist: 0.28, coilDeg: 10, yawDeg: -24, pitchDeg: 11, torsoLead: "left", isHeavyImpact: true },
    ],
    kicks: [
      { id: "LAB_C_K1", label: "LOW PREDATOR SWEEP", anim: "StyleC_Kick1", kind: "kick", category: "heavy", isSlash: true, startup: 0.13, active: 0.13, recovery: 0.21, reach: 2.38, damage: 48, lungeDist: 0.30, coilDeg: -10, yawDeg: 22, pitchDeg: 6, torsoLead: "right" },
      { id: "LAB_C_K2", label: "FERAL SNAP KICK", anim: "StyleC_Kick2", kind: "kick", category: "heavy", isSlash: true, startup: 0.14, active: 0.13, recovery: 0.22, reach: 2.48, damage: 64, lungeDist: 0.36, coilDeg: -12, yawDeg: -24, pitchDeg: -4, torsoLead: "left" },
      { id: "LAB_C_K3", label: "HUNTER WHIP KICK", anim: "StyleC_Kick3", kind: "kick", category: "heavy", isSlash: true, startup: 0.16, active: 0.15, recovery: 0.25, reach: 2.62, damage: 88, lungeDist: 0.44, coilDeg: -13, yawDeg: 28, pitchDeg: -5, torsoLead: "right", isHeavyImpact: true, isCritical: true },
    ],
  },
  D: {
    id: "D",
    name: "ACROBAT / FLIP STRIKER",
    shortName: "D · ACROBAT",
    archetype: "Spring Dash-Jab · Cartwheel Sweep · Aerial Spin Kick",
    blendIn: 0.04,
    holdMs: 18,
    crouchPitch: 0.06,
    crouchDrop: 0.03,
    punches: [
      { id: "LAB_D_P1", label: "SPRING DASH JAB", anim: "StyleD_Punch1", kind: "punch", category: "light", startup: 0.10, active: 0.11, recovery: 0.17, reach: 2.20, damage: 36, lungeDist: 0.42, coilDeg: -9, yawDeg: 20, pitchDeg: 6, torsoLead: "left" },
      { id: "LAB_D_P2", label: "SHADOW COMBO BURST", anim: "StyleD_Punch2", kind: "punch", category: "light", startup: 0.12, active: 0.12, recovery: 0.19, reach: 2.28, damage: 48, lungeDist: 0.34, coilDeg: -10, yawDeg: -22, pitchDeg: 5, torsoLead: "right" },
      { id: "LAB_D_P3", label: "ACROBAT STRIKE", anim: "StyleD_Punch3", kind: "punch", category: "heavy", startup: 0.15, active: 0.14, recovery: 0.24, reach: 2.45, damage: 76, lungeDist: 0.42, coilDeg: -12, yawDeg: 26, pitchDeg: 7, torsoLead: "right", isHeavyImpact: true },
    ],
    kicks: [
      { id: "LAB_D_K1", label: "VERTICAL AXE KICK", anim: "StyleD_Kick1", kind: "kick", category: "heavy", startup: 0.14, active: 0.13, recovery: 0.22, reach: 2.44, damage: 54, lungeDist: 0.30, coilDeg: -10, yawDeg: 18, pitchDeg: 4, torsoLead: "right" },
      { id: "LAB_D_K2", label: "CARTWHEEL ROUNDHOUSE", anim: "StyleD_Kick2", kind: "acro", category: "heavy", startup: 0.16, active: 0.15, recovery: 0.26, reach: 2.60, damage: 72, lungeDist: 0.46, coilDeg: -12, yawDeg: -26, pitchDeg: 6, torsoLead: "right", isHeavyImpact: true },
      { id: "LAB_D_K3", label: "AERIAL TORNADO SPIN", anim: "StyleD_Kick3", kind: "acro", category: "heavy", startup: 0.16, active: 0.14, recovery: 0.25, reach: 2.66, damage: 92, lungeDist: 0.44, coilDeg: -13, yawDeg: 30, pitchDeg: -4, torsoLead: "right", isHeavyImpact: true, isCritical: true },
    ],
  },
  E: {
    id: "E",
    name: "TITAN / HEAVY BRUISER",
    shortName: "E · TITAN",
    archetype: "Crushing Heavyweight · 68ms Impact Hold · Seismic Slam",
    blendIn: 0.075,
    holdMs: 68,
    crouchPitch: 0.04,
    crouchDrop: 0.02,
    punches: [
      { id: "LAB_E_P1", label: "TITAN CROSS HAMMER", anim: "StyleE_Punch1", kind: "punch", category: "light", startup: 0.14, active: 0.13, recovery: 0.23, reach: 2.30, damage: 50, lungeDist: 0.30, coilDeg: -12, yawDeg: 24, pitchDeg: 8, torsoLead: "right" },
      { id: "LAB_E_P2", label: "OVERHEAD CRUSH", anim: "StyleE_Punch2", kind: "slash", category: "heavy", startup: 0.17, active: 0.14, recovery: 0.26, reach: 2.50, damage: 76, lungeDist: 0.38, coilDeg: -11, yawDeg: -16, pitchDeg: 12, torsoLead: "left", isHeavyImpact: true },
      { id: "LAB_E_P3", label: "DOUBLE-FIST SMASH", anim: "StyleE_Punch3", kind: "punch", category: "heavy", startup: 0.18, active: 0.15, recovery: 0.28, reach: 2.60, damage: 94, lungeDist: 0.46, coilDeg: -14, yawDeg: 26, pitchDeg: 11, torsoLead: "left", isHeavyImpact: true, isCritical: true },
    ],
    kicks: [
      { id: "LAB_E_K1", label: "CRUSHING STOMP KICK", anim: "StyleE_Kick1", kind: "kick", category: "heavy", startup: 0.15, active: 0.13, recovery: 0.24, reach: 2.36, damage: 58, lungeDist: 0.30, coilDeg: -10, yawDeg: 18, pitchDeg: 6, torsoLead: "left", isHeavyImpact: true },
      { id: "LAB_E_K2", label: "TITAN FRONT THRUST", anim: "StyleE_Kick2", kind: "kick", category: "heavy", startup: 0.16, active: 0.14, recovery: 0.25, reach: 2.52, damage: 74, lungeDist: 0.38, coilDeg: -12, yawDeg: -22, pitchDeg: -6, torsoLead: "right", isHeavyImpact: true },
      { id: "LAB_E_K3", label: "SEISMIC BACK KICK", anim: "StyleE_Kick3", kind: "kick", category: "heavy", startup: 0.18, active: 0.15, recovery: 0.28, reach: 2.68, damage: 96, lungeDist: 0.44, coilDeg: -14, yawDeg: 28, pitchDeg: -6, torsoLead: "left", isHeavyImpact: true, isCritical: true },
    ],
  },
};

/**
 * 4 Distinct Power-Up / Special Attack Styles (`P1`..`P4`).
 */
export const POWERUP_STYLES = {
  P1: {
    id: "P1",
    label: "1 · SKYWARD AURA ROAR",
    shortName: "P1 · AURA ROAR",
    anim: "PowerUp1_AuraRoar",
    duration: 1.05,
    peakFrac: 0.40,
    colorHex: 0x38bdf8,
    hoverHeight: 0.0,
    vaultHeight: 0.0,
    fovPunch: 9.5,
  },
  P2: {
    id: "P2",
    label: "2 · TWO-HAND BEAM CHARGE",
    shortName: "P2 · BEAM CHARGE",
    anim: "PowerUp2_BeamCharge",
    duration: 1.25,
    peakFrac: 0.46,
    colorHex: 0x60a5fa,
    hoverHeight: 0.0,
    vaultHeight: 0.0,
    fovPunch: 6.5,
  },
  P3: {
    id: "P3",
    label: "3 · MYSTIC CHANNEL",
    shortName: "P3 · MYSTIC CHANNEL",
    anim: "PowerUp3_MysticChannel",
    duration: 1.15,
    peakFrac: 0.44,
    colorHex: 0xc084fc,
    hoverHeight: 0.35,
    vaultHeight: 0.0,
    fovPunch: 4.5,
  },
  P4: {
    id: "P4",
    label: "4 · METEOR LEAP & SLAM",
    shortName: "P4 · METEOR SLAM",
    anim: "PowerUp4_MeteorSlam",
    duration: 1.10,
    peakFrac: 0.45,
    colorHex: 0xf97316,
    hoverHeight: 0.0,
    vaultHeight: 1.55,
    fovPunch: 8.0,
  },
};

const STYLE_ORDER = ["A", "B", "C", "D", "E"];
const POWERUP_ORDER = ["P1", "P2", "P3", "P4"];

export class AnimLabSandbox {
  constructor({ scene, renderer, cameraController, combatController, vfxManager, audioManager, hud }) {
    this.scene = scene;
    this.renderer = renderer;
    this.cam = cameraController;
    this.combat = combatController;
    this.vfx = vfxManager;
    this.audio = audioManager;
    this.hud = hud;

    this.activeStyleId = "A";
    this.activePowerUpId = "P1";
    this.playbackSpeed = 1.0;
    this.freeOrbit = false;
    this.showIndicators = true;

    this.manifest = { fps: 30, skeletonBones: 52, clips: {} };
    this.fighter = null;
    this._loadedClips = [];
    this._clipByName = new Map();

    // Combo button cycling index when user taps J / K keys directly
    this._punchCursor = 0;
    this._kickCursor = 0;

    // Active move / power-up runtime state (Zero-GC scalar state)
    this._holdTimer = 0;
    this._holdConsumed = false;
    this._phase2Active = false;
    this._activeHitboxFlashed = false;
    this._peakMarkerFlashed = false;
    this._activePowerUp = null;
    this._puElapsed = 0;
    this._puBurstFired = false;
    this._savedBaseFov = cameraController?.camera?.fov || 54;

    // Showcase state machine (`F8` / `Audit All`)
    this._showcaseQueue = [];
    this._showcaseDelayTimer = 0;
    this._showcaseRunning = false;
    this._showcaseModeLabel = "";
    this._onShowcaseComplete = null;

    // Zero-GC pre-allocated audit state
    this._audit = {
      active: false,
      label: "",
      kind: "punch",
      slotType: "punch",
      slotIdx: 0,
      styleId: "A",
      resolvedClip: "",
      duration: 0.5,
      elapsed: 0,
      peakElapsed: 0,
      maxDelta: 0,
      animatedBones: 0,
      hitboxStart: 0.1,
      hitboxEnd: 0.25,
      startLimbs: {
        LeftHand: new THREE.Vector3(),
        RightHand: new THREE.Vector3(),
        LeftFoot: new THREE.Vector3(),
        RightFoot: new THREE.Vector3(),
      },
      boneRefs: [],
      startQuats: [],
      boneMoved: [],
    };

    // Public global audit report (`window.__ANIM_AUDIT__`)
    this.report = {
      sandboxActive: true,
      loadedClips: 0,
      drawCalls: 0,
      styles: {},
      powerUps: {},
      lastMove: null,
      summary: { total: 0, passed: 0, failed: 0, allPassed: false },
    };
    window.__ANIM_AUDIT__ = this.report;
    window.__ANIM_LAB__ = this;

    this.ui = {};
  }

  async loadStagingBundle(gltfLoader) {
    const [gltf, manifestRes] = await Promise.all([
      new Promise((resolve, reject) => gltfLoader.load(STAGING_GLB_URL, resolve, undefined, reject)),
      fetch(STAGING_MANIFEST_URL).then((r) => (r.ok ? r.json() : { fps: 30, clips: {} })).catch(() => ({ fps: 30, clips: {} })),
    ]);
    this.manifest = manifestRes || { fps: 30, clips: {} };
    this._loadedClips = Array.isArray(gltf?.animations) ? gltf.animations : [];
    this.report.loadedClips = this._loadedClips.length;
    return { clips: this._loadedClips, manifest: this.manifest };
  }

  bindToFighter(fighter) {
    if (!fighter || !fighter.mixer) return;
    this.fighter = fighter;
    fighter.isAnimLabFighter = true;
    fighter.animLabController = this;
    fighter.name = "TEST FIGHTER (SANDBOX)";

    this._clipByName.clear();
    for (const clip of this._loadedClips) {
      this._clipByName.set(clip.name, clip);
      const act = fighter.mixer.clipAction(clip);
      if (clip.name === "Combat_FightingIdle") {
        act.setLoop(THREE.LoopRepeat);
      } else {
        act.setLoop(THREE.LoopOnce);
        act.clampWhenFinished = true;
      }
      fighter.actions[clip.name] = act;
    }

    // Populate zero-GC audit bone buffers once from bound skeleton
    const entries = Object.values(fighter.bones || {});
    this._audit.boneRefs = entries;
    this._audit.startQuats = entries.map(() => new THREE.Quaternion());
    this._audit.boneMoved = entries.map(() => 0);

    // Switch idle to crisp fighting idle when available
    if (fighter.actions.Combat_FightingIdle) {
      fighter.semanticClipMap = { ...(fighter.semanticClipMap || {}), idle: "Combat_FightingIdle" };
      fighter.playAnim("Combat_FightingIdle", 0.08, 1.0);
    }
    this._syncHudPill();
  }

  setCombatStyle(styleId) {
    if (!COMBAT_STYLES[styleId]) return;
    this.activeStyleId = styleId;
    this._punchCursor = 0;
    this._kickCursor = 0;
    this._syncHudButtons();
  }

  cycleCombatStyle() {
    const idx = (STYLE_ORDER.indexOf(this.activeStyleId) + 1) % STYLE_ORDER.length;
    this.setCombatStyle(STYLE_ORDER[idx]);
    return this.activeStyleId;
  }

  setPowerUpStyle(puId) {
    if (!POWERUP_STYLES[puId]) return;
    this.activePowerUpId = puId;
    this._syncHudButtons();
  }

  cyclePowerUpStyle() {
    const idx = (POWERUP_ORDER.indexOf(this.activePowerUpId) + 1) % POWERUP_ORDER.length;
    this.setPowerUpStyle(POWERUP_ORDER[idx]);
    return this.activePowerUpId;
  }

  setPlaybackSpeed(spd) {
    const v = Number(spd) || 1.0;
    this.playbackSpeed = v;
    this._syncHudButtons();
  }

  cyclePlaybackSpeed() {
    const opts = [1.0, 0.5, 0.25];
    const idx = (opts.indexOf(this.playbackSpeed) + 1) % opts.length;
    this.setPlaybackSpeed(opts[idx]);
    return this.playbackSpeed;
  }

  setFreeOrbit(enabled) {
    this.freeOrbit = !!enabled;
    if (this.cam) {
      this.cam.animLabFreeOrbit = this.freeOrbit;
      this.cam.lockOn = !this.freeOrbit;
    }
    this._syncHudButtons();
  }

  setIndicatorsVisible(enabled) {
    this.showIndicators = !!enabled;
    this._syncHudButtons();
  }

  getPlaybackSpeed() {
    return this.playbackSpeed || 1.0;
  }

  resolveMove(fighter, buttonType) {
    const style = COMBAT_STYLES[this.activeStyleId] || COMBAT_STYLES.A;
    if (buttonType === "kick") {
      const idx = this._kickCursor % style.kicks.length;
      this._kickCursor += 1;
      return style.kicks[idx];
    }
    const idx = this._punchCursor % style.punches.length;
    this._punchCursor += 1;
    return style.punches[idx];
  }

  _keepSubjectFramed(fighter) {
    const enemy = this.combat?.enemy;
    if (!fighter) return;
    if (enemy) {
      // Keep passive dummy close & squarely in front of test_fighter so attacks are visually anchored
      const dist = Math.hypot(fighter.pos.x - enemy.pos.x, fighter.pos.z - enemy.pos.z);
      if (Math.abs(fighter.pos.x) > 5.0 || Math.abs(fighter.pos.z) > 5.0) {
        fighter.pos.set(-1.3, 0, 0);
        fighter.vel.set(0, 0, 0);
      }
      if (dist > 3.2 || dist < 1.3) {
        fighter.facePoint(enemy.pos.x, enemy.pos.z, true);
        if (dist > 3.6) {
          enemy.pos.set(fighter.pos.x + 2.1, 0, fighter.pos.z);
          enemy.yaw = -Math.PI / 2;
          enemy.root.rotation.y = enemy.yaw;
        }
      } else {
        fighter.facePoint(enemy.pos.x, enemy.pos.z, true);
      }
    }
  }

  triggerMoveSlot(slotType, slotIndex) {
    const f = this.fighter;
    if (!f) return;
    const style = COMBAT_STYLES[this.activeStyleId] || COMBAT_STYLES.A;
    const list = slotType === "kick" ? style.kicks : style.punches;
    const moveDef = list[clamp(slotIndex, 0, list.length - 1)];
    if (!moveDef) return;

    this._finalizeAuditIfOpen();
    this._activePowerUp = null;
    f.castLockTimer = 0;
    f.currentCast = "";
    f.model.position.set(0, 0, 0);
    f.model.rotation.set(0, 0, 0);
    this._keepSubjectFramed(f);

    const fWithStyle = {
      ...moveDef,
      blendIn: style.blendIn ?? 0.05,
      holdMs: style.holdMs ?? 0,
      _slotType: slotType,
      _slotIdx: slotIndex,
      _styleId: style.id,
    };
    f.startMove(fWithStyle);
    this.audio?.playSwing?.(moveDef.category !== "light", !!moveDef.isSlash);
    const colHex = moveDef.isSlash ? 0xfbbf24 : 0x38bdf8;
    this.vfx?.spawnSlashArc?.(f.pos, f.yaw, colHex, moveDef.category === "heavy");
    return moveDef;
  }

  triggerPowerUp(puId = null) {
    const f = this.fighter;
    if (!f) return null;
    const id = puId || this.activePowerUpId;
    const pu = POWERUP_STYLES[id] || POWERUP_STYLES.P1;
    this.setPowerUpStyle(pu.id);

    this._finalizeAuditIfOpen();
    f.currentMove = null;
    f.movePhase = "idle";
    f.model.position.set(0, 0, 0);
    f.model.rotation.set(0, 0, 0);
    this._keepSubjectFramed(f);

    const clipObj = this._clipByName?.get(pu.anim);
    const clipMeta = this.manifest?.clips?.[pu.anim];
    const clipDur = clipObj?.duration || clipMeta?.duration || pu.duration;
    const peakRatio = (typeof clipMeta?.idlePeakNorm === "number" && clipMeta.idlePeakNorm >= 0.25 && clipMeta.idlePeakNorm <= 0.62)
      ? clipMeta.idlePeakNorm
      : (clipMeta?.peakNorm ?? pu.peakFrac);
    const clipPeak = clipDur * clamp(peakRatio, 0.25, 0.60);
    const tHit = pu.duration * pu.peakFrac;
    const targetPeak = Math.max(0.14, tHit - 0.02);
    const phase1Speed = clamp(clipPeak / targetPeak, 0.5, 3.2);

    f.stunTimer = 0;
    f.knockdownTimer = 0;
    f.getupTimer = 0;
    f.isDodging = false;
    f.isDashing = false;
    f.currentCast = "animlab_powerup";
    f.castLockTimer = pu.duration;
    this._activePowerUp = pu;
    this._puElapsed = 0;
    this._puBurstFired = false;
    this._phase2Active = false;
    this._holdTimer = 0;
    this._holdConsumed = true;
    this._savedBaseFov = this.cam?.camera?.fov || 54;

    f.playOneShotAnim(pu.anim, 0.04, phase1Speed);
    this._beginAudit(f, pu.label, "powerup", "powerup", POWERUP_ORDER.indexOf(pu.id), pu.id, tHit * 0.65, tHit * 1.4, pu.duration);

    if (pu.id === "P2") {
      this.combat?.powerEngine?.vfx?.spawnChargingOrb?.({
        owner: f,
        boneName: "RightHand",
        colorHex: pu.colorHex,
        radius: 0.24,
        duration: tHit,
        offsetForward: 0.08,
      });
    } else if (pu.id === "P3") {
      this.vfx?.spawnRing?.(f.pos, pu.colorHex, 2.6, 0.45);
    }
    this.audio?.playInfinity?.(true);
    return pu;
  }

  _getClipTiming(animName, fallbackDur = 0.5) {
    const clipObj = this._clipByName?.get(animName);
    const clipMeta = this.manifest?.clips?.[animName];
    const clipDur = clipObj?.duration || clipMeta?.duration || fallbackDur;
    const peakRatio = (typeof clipMeta?.idlePeakNorm === "number" && clipMeta.idlePeakNorm >= 0.25 && clipMeta.idlePeakNorm <= 0.62)
      ? clipMeta.idlePeakNorm
      : (clipMeta?.peakNorm ?? 0.45);
    const clipPeak = clipDur * clamp(peakRatio, 0.25, 0.60);
    return { clipDur, clipPeak };
  }

  /** Called inside FighterController.startMove(moveDef) when this is test_fighter. */
  onStartMove(fighter, moveDef) {
    const style = COMBAT_STYLES[moveDef._styleId || this.activeStyleId] || COMBAT_STYLES.A;
    const slotType = moveDef._slotType || (moveDef.kind === "kick" || moveDef.kind === "acro" ? "kick" : "punch");
    const list = slotType === "kick" ? style.kicks : style.punches;
    const slotIdx = typeof moveDef._slotIdx === "number" ? moveDef._slotIdx : Math.max(0, list.findIndex((m) => m.anim === moveDef.anim));

    const totalDur = (moveDef.startup || 0.12) + (moveDef.active || 0.12) + (moveDef.recovery || 0.22);
    const holdSec = ((moveDef.holdMs ?? style.holdMs ?? 0) || 0) / 1000;
    const tHit = (moveDef.startup || 0.12) + 0.35 * (moveDef.active || 0.12);
    const { clipPeak } = this._getClipTiming(moveDef.anim, totalDur);
    const blendIn = clamp(moveDef.blendIn ?? style.blendIn ?? 0.04, 0.025, 0.045);
    const targetPeak = Math.max(0.08, tHit - blendIn * 0.15);
    const phase1Speed = clamp(clipPeak / targetPeak, 0.55, 4.2);

    this._holdTimer = 0;
    this._holdConsumed = false;
    this._phase2Active = false;
    this._activeHitboxFlashed = false;
    this._peakMarkerFlashed = false;

    fighter.stunTimer = 0;
    fighter.knockdownTimer = 0;
    fighter.getupTimer = 0;
    fighter.playOneShotAnim(moveDef.anim, blendIn, phase1Speed);
    this._beginAudit(
      fighter,
      moveDef.label,
      moveDef.kind || slotType,
      slotType,
      slotIdx,
      style.id,
      moveDef.startup || 0.12,
      (moveDef.startup || 0.12) + (moveDef.active || 0.12),
      totalDur + holdSec
    );
    return true;
  }

  _beginAudit(fighter, label, kind, slotType, slotIdx, styleId, hitboxStart, hitboxEnd, duration) {
    const a = this._audit;
    a.active = true;
    a.label = label;
    a.kind = kind;
    a.slotType = slotType;
    a.slotIdx = slotIdx;
    a.styleId = styleId;
    a.resolvedClip = fighter.curAnimName || "Idle";
    a.duration = Math.max(0.15, duration);
    a.elapsed = 0;
    a.peakElapsed = 0;
    a.maxDelta = 0;
    a.animatedBones = 0;
    a.hitboxStart = hitboxStart;
    a.hitboxEnd = hitboxEnd;

    fighter.model.updateMatrixWorld(true);
    for (const ln of ["LeftHand", "RightHand", "LeftFoot", "RightFoot"]) {
      const bone = fighter.bones?.[ln];
      if (bone) {
        bone.getWorldPosition(a.startLimbs[ln]);
      } else {
        a.startLimbs[ln].copy(fighter.pos);
      }
    }
    for (let i = 0; i < a.boneRefs.length; i++) {
      a.startQuats[i].copy(a.boneRefs[i].quaternion);
      a.boneMoved[i] = 0;
    }
  }

  onPostStep(fighter, rawDt) {
    const simDt = rawDt * this.getPlaybackSpeed();
    this.report.drawCalls = this.renderer?.info?.render?.calls ?? this.report.drawCalls;

    if (this._showcaseRunning && fighter.isAnimLabFighter) {
      fighter.stunTimer = 0;
      fighter.knockdownTimer = 0;
      fighter.getupTimer = 0;
      if (this.combat) this.combat.hitStopTimer = 0;
    }

    // Power-up choreography + camera FOV punch + VFX + levitation
    if (this._activePowerUp && fighter.currentCast === "animlab_powerup") {
      const pu = this._activePowerUp;
      this._puElapsed += simDt;
      const tHit = pu.duration * pu.peakFrac;
      const { clipDur, clipPeak } = this._getClipTiming(pu.anim, pu.duration);

      if (!this._phase2Active && this._puElapsed >= tHit) {
        this._phase2Active = true;
        const remClip = Math.max(0.14, clipDur - clipPeak);
        const remDur = Math.max(0.14, pu.duration - tHit);
        fighter.currentAction?.setEffectiveTimeScale?.(clamp(remClip / remDur, 0.7, 3.4));
      }

      const normT = clamp(this._puElapsed / pu.duration, 0, 1);
      if (pu.hoverHeight > 0) {
        fighter.model.position.y = Math.sin(normT * Math.PI) * pu.hoverHeight;
      } else if (pu.vaultHeight > 0) {
        fighter.model.position.y = Math.sin(normT * Math.PI) * pu.vaultHeight;
      }

      // Camera FOV punch peaking at trigger moment and smoothly decaying back
      if (this.cam?.camera && pu.fovPunch > 0) {
        const fovDelta = Math.sin(normT * Math.PI) * pu.fovPunch;
        this.cam.camera.fov = this._savedBaseFov + fovDelta;
        this.cam.camera.updateProjectionMatrix?.();
      }

      if (!this._puBurstFired && this._puElapsed >= tHit) {
        this._puBurstFired = true;
        this.vfx?.spawnRing?.(fighter.pos, pu.colorHex, pu.id === "P4" ? 5.6 : 4.0, 0.42);
        this.vfx?.spawnHitBurst?.(_LAB_VEC1.set(fighter.pos.x, fighter.pos.y + 1.15, fighter.pos.z), pu.colorHex, 1.8);
        this.cam?.addShake?.(pu.id === "P4" ? 0.34 : 0.22, pu.id === "P4" ? 0.28 : 0.16);
        this.audio?.playHit?.(true, true, false);
        if (pu.id === "P2") {
          this.combat?.powerEngine?.vfx?.spawnEnergyBeam?.({
            owner: fighter,
            boneName: "RightHand",
            secondaryBoneName: "LeftHand",
            target: this.combat?.enemy || null,
            colorHex: pu.colorHex,
            radius: 0.42,
            length: 14.0,
            duration: 0.50,
            ringCount: 3,
            groundDustRings: false,
          });
        } else if (pu.id === "P3") {
          this.vfx?.flipbook?.spawnMagicSigil?.(fighter.pos, pu.colorHex, 2.8, 0.72, true);
        } else if (pu.id === "P4") {
          this.vfx?.spawnRing?.(fighter.pos, 0xfbbf24, 6.4, 0.50);
        }
      }

      if (this._puElapsed >= pu.duration) {
        fighter.model.position.set(0, 0, 0);
        if (this.cam?.camera) {
          this.cam.camera.fov = this._savedBaseFov;
          this.cam.camera.updateProjectionMatrix?.();
        }
        this._activePowerUp = null;
        this._finalizeAuditIfOpen();
      }
    }

    // Two-Phase Hit-Peak Synchronizer + Heavy Impact Hold on active melee move
    const mv = fighter.currentMove;
    if (mv) {
      const style = COMBAT_STYLES[mv._styleId || this.activeStyleId] || COMBAT_STYLES.A;
      const totalDur = (mv.startup || 0.12) + (mv.active || 0.12) + (mv.recovery || 0.22);
      const tHit = (mv.startup || 0.12) + 0.35 * (mv.active || 0.12);
      const holdSec = ((mv.holdMs ?? style.holdMs ?? 0) || 0) / 1000;
      const { clipDur, clipPeak } = this._getClipTiming(mv.anim, totalDur);

      if (this._holdTimer > 0) {
        this._holdTimer = Math.max(0, this._holdTimer - simDt);
        fighter.moveElapsed = Math.max(0, fighter.moveElapsed - simDt);
        fighter.currentAction?.setEffectiveTimeScale?.(0.02);
        if (this._holdTimer === 0) {
          this._phase2Active = true;
          const remClip = Math.max(0.12, clipDur - clipPeak);
          const remMove = Math.max(0.12, totalDur - tHit);
          fighter.currentAction?.setEffectiveTimeScale?.(clamp(remClip / remDurSafe(remMove), 0.72, 3.6));
        }
      } else if (!this._phase2Active && fighter.moveElapsed >= tHit) {
        if (holdSec > 0.01 && !this._holdConsumed) {
          this._holdConsumed = true;
          this._holdTimer = holdSec;
          fighter.currentAction?.setEffectiveTimeScale?.(0.02);
        } else {
          this._phase2Active = true;
          const remClip = Math.max(0.12, clipDur - clipPeak);
          const remMove = Math.max(0.12, totalDur - tHit);
          fighter.currentAction?.setEffectiveTimeScale?.(clamp(remClip / remMove, 0.72, 3.6));
        }
      }

      if (this.showIndicators) {
        if (!this._activeHitboxFlashed && fighter.moveElapsed >= mv.startup) {
          this._activeHitboxFlashed = true;
          this.vfx?.spawnRing?.(fighter.pos, 0x22d3ee, 1.85, 0.18);
          this._flashIndicatorBadge("HITBOX OPEN", "#22d3ee");
        }
        if (!this._peakMarkerFlashed && fighter.moveElapsed >= tHit) {
          this._peakMarkerFlashed = true;
          this.vfx?.spawnHitBurst?.(_LAB_VEC1.set(fighter.pos.x, fighter.pos.y + 1.15, fighter.pos.z), 0xfbbf24, 0.85);
          this._flashIndicatorBadge("MAX REACH PEAK", "#fbbf24");
        }
      }
    }

    // Live frame-by-frame limb displacement & bone angle sampling
    if (this._audit.active) {
      this._sampleAuditFrame(fighter, simDt);
      if (!fighter.currentMove && fighter.currentCast !== "animlab_powerup") {
        this._finalizeAuditIfOpen();
      }
    }

    // Showcase sequencer (F8 / Audit All)
    // Wait until currentMove, castLockTimer, and audit are settled before advancing queue
    if (this._showcaseRunning) {
      const busy = !!fighter.currentMove || fighter.castLockTimer > 0 || this._audit.active;
      if (!busy) {
        this._showcaseDelayTimer -= rawDt;
        if (this._showcaseDelayTimer <= 0) {
          this._advanceShowcaseQueue();
        }
      }
    }
  }

  /** Zero-GC Procedural Strike Torque + Feral Crouch Layer running right after mixer.update(). */
  applyTorqueAfterMixer(fighter, _dt) {
    const bones = fighter.bones;
    if (!bones) return;

    const style = COMBAT_STYLES[this.activeStyleId] || COMBAT_STYLES.A;
    // Apply Predator crouched posture seamlessly when idle/moving/striking
    if (style.crouchPitch > 0.01) {
      this._rotateBoneWorldAxis(bones.Spine, _LAB_RIGHT, fighter.yaw, style.crouchPitch * 0.55);
      this._rotateBoneWorldAxis(bones.Chest, _LAB_RIGHT, fighter.yaw, style.crouchPitch * 0.45);
      if (bones.Hips) bones.Hips.position.y -= style.crouchDrop;
    }

    const mv = fighter.currentMove;
    if (!mv) return;

    const tHit = (mv.startup || 0.12) + 0.35 * (mv.active || 0.12);
    const totalDur = (mv.startup || 0.12) + (mv.active || 0.12) + (mv.recovery || 0.22);
    const t = fighter.moveElapsed || 0;
    const u = t / Math.max(0.05, tHit);

    let yawAngle = 0;
    let pitchAngle = 0;
    let hipDip = 0;
    const coilRad = THREE.MathUtils.degToRad(mv.coilDeg ?? -10);
    const yawRad = THREE.MathUtils.degToRad(mv.yawDeg ?? 22);
    const pitchRad = THREE.MathUtils.degToRad(mv.pitchDeg ?? 6);

    if (u < 0.34) {
      const k = Math.sin((u / 0.34) * Math.PI * 0.5);
      yawAngle = coilRad * k;
      hipDip = -0.04 * k;
    } else if (u <= 1.0) {
      const k = clamp((u - 0.34) / 0.56, 0, 1);
      const snap = k * k * (3 - 2 * k);
      yawAngle = coilRad * (1 - snap) + yawRad * snap;
      pitchAngle = pitchRad * snap;
      hipDip = -0.04 * (1 - snap);
    } else {
      const remFrac = clamp((t - tHit) / Math.max(0.08, totalDur - tHit), 0, 1);
      const decay = Math.exp(-4.6 * remFrac) * (1 - remFrac);
      yawAngle = yawRad * decay;
      pitchAngle = pitchRad * decay;
    }

    this._rotateBoneWorldAxis(bones.Hips, _LAB_UP, 0, yawAngle * 0.42);
    this._rotateBoneWorldAxis(bones.Spine, _LAB_UP, 0, yawAngle * 0.26);
    this._rotateBoneWorldAxis(bones.Chest, _LAB_UP, 0, yawAngle * 0.32);
    if (Math.abs(pitchAngle) > 1e-4) {
      this._rotateBoneWorldAxis(bones.Chest, _LAB_RIGHT, fighter.yaw, pitchAngle);
    }
    if (bones.Hips && Math.abs(hipDip) > 1e-4) {
      bones.Hips.position.y += hipDip;
    }
  }

  _rotateBoneWorldAxis(bone, localAxis, yawRotateY, angleRad) {
    if (!bone || !bone.parent || Math.abs(angleRad) < 1e-5) return;
    _LAB_VEC2.copy(localAxis);
    if (yawRotateY !== 0) _LAB_VEC2.applyAxisAngle(_LAB_UP, yawRotateY);
    _LAB_VEC2.normalize();

    bone.parent.updateMatrixWorld(true);
    bone.parent.getWorldQuaternion(_LAB_QP);
    _LAB_Q1.setFromAxisAngle(_LAB_VEC2, angleRad);
    // localDelta = parentQ^-1 * worldDelta * parentQ
    _LAB_Q2.copy(_LAB_QP).invert().multiply(_LAB_Q1).multiply(_LAB_QP);
    bone.quaternion.premultiply(_LAB_Q2);
    bone.updateMatrixWorld(true);
  }

  _sampleAuditFrame(fighter, simDt) {
    const a = this._audit;
    a.elapsed += simDt;
    fighter.model.updateMatrixWorld(true);

    let stepMaxLimb = 0;
    const limbs = a.kind === "punch" || a.kind === "slash"
      ? ["LeftHand", "RightHand"]
      : a.kind === "kick" || a.kind === "acro"
        ? ["LeftFoot", "RightFoot"]
        : ["LeftHand", "RightHand", "LeftFoot", "RightFoot"];

    for (let i = 0; i < limbs.length; i++) {
      const ln = limbs[i];
      const bone = fighter.bones?.[ln];
      if (!bone) continue;
      bone.getWorldPosition(_LAB_VEC1);
      const d = _LAB_VEC1.distanceTo(a.startLimbs[ln]);
      if (d > stepMaxLimb) stepMaxLimb = d;
    }
    if (stepMaxLimb > a.maxDelta) {
      a.maxDelta = stepMaxLimb;
      a.peakElapsed = a.elapsed;
    }

    const threshRad = 3.0 * (Math.PI / 180);
    let countMoved = 0;
    for (let i = 0; i < a.boneRefs.length; i++) {
      if (a.boneMoved[i]) {
        countMoved += 1;
        continue;
      }
      const ang = a.boneRefs[i].quaternion.angleTo(a.startQuats[i]);
      if (ang > threshRad) {
        a.boneMoved[i] = 1;
        countMoved += 1;
      }
    }
    a.animatedBones = countMoved;
  }

  _finalizeAuditIfOpen() {
    const a = this._audit;
    if (!a.active) return;
    a.active = false;

    const peakNorm = clamp(a.peakElapsed / Math.max(0.1, a.duration), 0, 1);
    const minDelta = a.kind === "kick" || a.kind === "acro" ? 0.55 : 0.35;
    const notIdleFallback = !/^(Idle|Idle_Combat|Combat_FightingIdle)$/i.test(a.resolvedClip || "");

    const checkClip = notIdleFallback;
    const checkTravel = a.maxDelta >= minDelta;
    const checkBones = a.animatedBones >= 10;
    const checkPeakSync = peakNorm >= 0.25 && peakNorm <= 0.65;

    const entry = {
      label: a.label,
      styleId: a.styleId,
      slotType: a.slotType,
      slotIdx: a.slotIdx,
      kind: a.kind,
      clipName: a.resolvedClip,
      maxDelta: Number(a.maxDelta.toFixed(3)),
      animatedBones: a.animatedBones,
      peakNorm: Number(peakNorm.toFixed(3)),
      duration: Number(a.duration.toFixed(3)),
      checks: {
        clipDistinct: checkClip,
        travelOk: checkTravel,
        bonesOk: checkBones,
        peakSyncOk: checkPeakSync,
      },
      passed: checkClip && checkTravel && checkBones && checkPeakSync,
      source: this.manifest?.clips?.[a.resolvedClip]?.source || a.resolvedClip,
    };

    // Enforce anti-kick-duplicate check across active style's 3 kicks & 3 punches!
    if (a.slotType === "kick" || a.slotType === "punch") {
      const styleRec = this.report.styles[a.styleId] || (this.report.styles[a.styleId] = { punches: [], kicks: [], kicksUnique: true });
      const arr = a.slotType === "kick" ? styleRec.kicks : styleRec.punches;
      arr[a.slotIdx] = entry;

      const kickClips = styleRec.kicks.filter(Boolean).map((e) => e.clipName);
      styleRec.kicksUnique = kickClips.length === new Set(kickClips).size;
      if (a.slotType === "kick" && !styleRec.kicksUnique) {
        entry.checks.clipDistinct = false;
        entry.passed = false;
      }
    } else {
      this.report.powerUps[a.styleId] = entry;
    }

    this.report.lastMove = entry;
    this._recomputeAuditSummary();
    this._syncHudPill(entry);
  }

  _recomputeAuditSummary() {
    let total = 0;
    let passed = 0;
    for (const s of Object.values(this.report.styles)) {
      for (const arr of [s.punches || [], s.kicks || []]) {
        for (const e of arr) {
          if (!e) continue;
          total += 1;
          if (e.passed) passed += 1;
        }
      }
    }
    for (const p of Object.values(this.report.powerUps)) {
      if (!p) continue;
      total += 1;
      if (p.passed) passed += 1;
    }
    this.report.summary = {
      total,
      passed,
      failed: total - passed,
      allPassed: total >= 34 && passed === total,
    };
  }

  /** Play Full Showcase (F8): Punch 1 -> 2 -> 3 -> Kick 1 -> 2 -> 3 -> PowerUp (0.6s pause). */
  playShowcase(includeAllStyles = false) {
    this._finalizeAuditIfOpen();
    this._showcaseQueue.length = 0;
    if (includeAllStyles) {
      this.report.styles = {};
      this.report.powerUps = {};
      this.report.lastMove = null;
      this._recomputeAuditSummary();
    }
    if (this.fighter) {
      this.fighter.stunTimer = 0;
      this.fighter.knockdownTimer = 0;
      this.fighter.getupTimer = 0;
      this.fighter.isDodging = false;
      this.fighter.isDashing = false;
      this.fighter.currentMove = null;
      this.fighter.currentCast = "";
      this.fighter.castLockTimer = 0;
      this.fighter.pos.set(-1.3, 0, 0);
      this.fighter.vel.set(0, 0, 0);
    }
    this._holdTimer = 0;
    this._activePowerUp = null;
    if (this.combat) {
      this.combat.hitStopTimer = 0;
      this.combat.abilities?.reset?.();
      this.combat.combo?.resetFighter?.("player");
      this.combat.combo?.resetFighter?.("enemy");
      if (this.combat.enemy) {
        this.combat.enemy.stunTimer = 0;
        this.combat.enemy.knockdownTimer = 0;
        this.combat.enemy.getupTimer = 0;
        this.combat.enemy.vel.set(0, 0, 0);
        this.combat.enemy.pos.set(1.5, 0, 0);
      }
    }
    const styleList = includeAllStyles ? STYLE_ORDER : [this.activeStyleId];
    for (let sIdx = 0; sIdx < styleList.length; sIdx++) {
      const stId = styleList[sIdx];
      this._showcaseQueue.push({ type: "set_style", styleId: stId });
      for (let i = 0; i < 3; i++) this._showcaseQueue.push({ type: "move", slotType: "punch", slotIdx: i });
      for (let i = 0; i < 3; i++) this._showcaseQueue.push({ type: "move", slotType: "kick", slotIdx: i });
      if (!includeAllStyles) {
        this._showcaseQueue.push({ type: "powerup", puId: this.activePowerUpId });
      }
    }
    if (includeAllStyles) {
      for (const puId of POWERUP_ORDER) {
        this._showcaseQueue.push({ type: "powerup", puId });
      }
    }
    this._showcaseRunning = true;
    this._showcaseDelayTimer = 0;
    this._showcaseModeLabel = includeAllStyles ? "AUDIT ALL 5x4" : `SHOWCASE ${this.activeStyleId}`;
    this._syncHudButtons();
    return new Promise((resolve) => {
      this._onShowcaseComplete = resolve;
      this._advanceShowcaseQueue();
    });
  }

  stopShowcase() {
    this._showcaseRunning = false;
    this._showcaseQueue.length = 0;
    this._showcaseDelayTimer = 0;
    this._syncHudButtons();
    const cb = this._onShowcaseComplete;
    this._onShowcaseComplete = null;
    if (cb) cb(this.report);
  }

  _advanceShowcaseQueue() {
    if (!this._showcaseRunning || this._showcaseQueue.length === 0) {
      this.stopShowcase();
      return;
    }
    while (this._showcaseQueue.length > 0) {
      const item = this._showcaseQueue.shift();
      if (item.type === "set_style") {
        this.setCombatStyle(item.styleId);
        if (this.fighter) {
          this.fighter.pos.set(-1.3, 0, 0);
          this.fighter.vel.set(0, 0, 0);
        }
        if (this.combat?.enemy) {
          this.combat.combo?.resetFighter?.("enemy");
          this.combat.enemy.stunTimer = 0;
          this.combat.enemy.knockdownTimer = 0;
          this.combat.enemy.getupTimer = 0;
          this.combat.enemy.vel.set(0, 0, 0);
          this.combat.enemy.pos.set(1.5, 0, 0);
        }
        continue;
      }
      if (item.type === "move") {
        this.triggerMoveSlot(item.slotType, item.slotIdx);
      } else if (item.type === "powerup") {
        this.triggerPowerUp(item.puId);
      }
      // Required exact 0.6s pause between showcase moves!
      this._showcaseDelayTimer = 0.6 / Math.max(0.25, this.playbackSpeed);
      return;
    }
    this.stopShowcase();
  }

  mountHudBar() {
    if (document.getElementById("anim-lab-bar")) return;
    this.combat?.setTrainingOption?.("telemetryEnabled", false);
    const style = document.createElement("style");
    style.textContent = `
      #anim-lab-bar {
        position: fixed;
        top: 122px;
        left: 12px;
        z-index: 950;
        width: min(372px, calc(100vw - 24px));
        background: rgba(9, 14, 28, 0.88);
        border: 1px solid rgba(56, 189, 248, 0.42);
        border-radius: 10px;
        padding: 10px 11px;
        color: #e2f2ff;
        font-family: "Rajdhani", system-ui, -apple-system, sans-serif;
        font-size: 12px;
        backdrop-filter: blur(8px);
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.48);
        user-select: none;
      }
      #anim-lab-bar .lab-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; border-bottom: 1px solid rgba(148, 163, 184, 0.22); padding-bottom: 5px; }
      #anim-lab-bar .lab-title { font-weight: 800; font-size: 12.5px; letter-spacing: 0.06em; color: #5ef2ff; }
      #anim-lab-bar .lab-calls { font: 700 11px monospace; color: #93c5fd; }
      #anim-lab-bar .lab-sec { margin-top: 6px; }
      #anim-lab-bar .lab-lbl { font-size: 10px; font-weight: 700; color: #94a3b8; letter-spacing: 0.08em; margin-bottom: 3px; text-transform: uppercase; display: flex; justify-content: space-between; }
      #anim-lab-bar .lab-row { display: flex; flex-wrap: wrap; gap: 4px; }
      #anim-lab-bar .lab-btn {
        background: rgba(30, 41, 59, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.3);
        color: #e2e8f0;
        border-radius: 5px;
        padding: 4px 7px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        transition: background 0.12s, border-color 0.12s;
      }
      #anim-lab-bar .lab-btn:hover { border-color: #38bdf8; background: rgba(14, 116, 144, 0.45); }
      #anim-lab-bar .lab-btn.active { background: #0284c7; border-color: #7dd3fc; color: #ffffff; box-shadow: 0 0 8px rgba(56, 189, 248, 0.55); }
      #anim-lab-bar .lab-btn.pu.active { background: #7e22ce; border-color: #e879f9; }
      #anim-lab-bar .lab-btn.showcase { background: linear-gradient(90deg, #0ea5e9, #2563eb); border-color: #93c5fd; color: #fff; flex: 1; }
      #anim-lab-bar .lab-btn.audit-all { background: linear-gradient(90deg, #059669, #0d9488); border-color: #5eead4; color: #fff; }
      #anim-lab-bar .audit-pill {
        margin-top: 8px;
        padding: 7px 8px;
        border-radius: 7px;
        background: rgba(15, 23, 42, 0.92);
        border: 1px solid rgba(56, 189, 248, 0.3);
      }
      #anim-lab-bar .audit-pill.fail { border-color: #ef4444; background: rgba(69, 10, 10, 0.62); }
      #anim-lab-bar .audit-pill.pass { border-color: #10b981; background: rgba(6, 78, 59, 0.48); }
      #anim-lab-bar .audit-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 6px; margin-top: 4px; font-family: monospace; font-size: 10.5px; }
      #anim-lab-bar .chk-ok { color: #34d399; font-weight: 700; }
      #anim-lab-bar .chk-bad { color: #f87171; font-weight: 800; }
      #anim-lab-bar .ind-flash { display: inline-block; padding: 1px 5px; border-radius: 4px; font-weight: 800; font-size: 10px; }
    `;
    document.head.appendChild(style);

    const root = document.createElement("aside");
    root.id = "anim-lab-bar";
    root.innerHTML = `
      <div class="lab-head">
        <span class="lab-title">ANIMATION LAB · test_fighter</span>
        <span class="lab-calls" id="lab-draw-calls">DC -- · 35 CLIPS</span>
      </div>
      <div class="lab-sec">
        <div class="lab-lbl"><span>Combat Style [F6]</span><span id="lab-style-desc">Speedster</span></div>
        <div class="lab-row" id="lab-style-row"></div>
      </div>
      <div class="lab-sec">
        <div class="lab-lbl"><span>Power-Up Style [F7]</span><span id="lab-ind-badge" class="ind-flash"></span></div>
        <div class="lab-row" id="lab-pu-row"></div>
      </div>
      <div class="lab-sec">
        <div class="lab-lbl"><span>Individual Moves</span><span>J = Punch · K = Kick · F = Power-Up</span></div>
        <div class="lab-row" id="lab-moves-row"></div>
      </div>
      <div class="lab-sec">
        <div class="lab-row">
          <button class="lab-btn showcase" id="lab-btn-showcase" type="button">▶ Play Full Showcase [F8]</button>
          <button class="lab-btn audit-all" id="lab-btn-audit-all" type="button">Run All 5×4</button>
        </div>
      </div>
      <div class="lab-sec">
        <div class="lab-lbl"><span>Inspection Controls</span></div>
        <div class="lab-row" id="lab-inspect-row"></div>
      </div>
      <div class="audit-pill" id="lab-audit-pill">
        <div class="lab-lbl" style="margin-bottom:2px;"><span id="lab-audit-head">4-CHECK LIVE AUDIT</span><span id="lab-audit-sum">0/0 PASS</span></div>
        <div id="lab-audit-clip" style="font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Ready — trigger any move</div>
        <div class="audit-grid" id="lab-audit-grid">
          <span>Clip: --</span><span>Travel: --</span>
          <span>Bones: --</span><span>Peak Sync: --</span>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    const styleRow = root.querySelector("#lab-style-row");
    for (const id of STYLE_ORDER) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lab-btn";
      btn.dataset.styleId = id;
      btn.textContent = COMBAT_STYLES[id].shortName;
      btn.addEventListener("click", () => this.setCombatStyle(id));
      styleRow.appendChild(btn);
    }

    const puRow = root.querySelector("#lab-pu-row");
    for (const id of POWERUP_ORDER) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lab-btn pu";
      btn.dataset.puId = id;
      btn.textContent = POWERUP_STYLES[id].shortName;
      btn.addEventListener("click", () => {
        this.setPowerUpStyle(id);
        this.triggerPowerUp(id);
      });
      puRow.appendChild(btn);
    }

    const mvRow = root.querySelector("#lab-moves-row");
    for (let i = 0; i < 3; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "lab-btn";
      b.textContent = `Punch ${i + 1}`;
      b.addEventListener("click", () => this.triggerMoveSlot("punch", i));
      mvRow.appendChild(b);
    }
    for (let i = 0; i < 3; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "lab-btn";
      b.textContent = `Kick ${i + 1}`;
      b.addEventListener("click", () => this.triggerMoveSlot("kick", i));
      mvRow.appendChild(b);
    }
    const puTrig = document.createElement("button");
    puTrig.type = "button";
    puTrig.className = "lab-btn pu";
    puTrig.textContent = "Power-Up";
    puTrig.addEventListener("click", () => this.triggerPowerUp());
    mvRow.appendChild(puTrig);

    root.querySelector("#lab-btn-showcase").addEventListener("click", () => {
      if (this._showcaseRunning) this.stopShowcase();
      else this.playShowcase(false);
    });
    root.querySelector("#lab-btn-audit-all").addEventListener("click", () => {
      if (this._showcaseRunning) this.stopShowcase();
      else this.playShowcase(true);
    });

    const inspRow = root.querySelector("#lab-inspect-row");
    for (const spd of [1.0, 0.5, 0.25]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "lab-btn";
      b.dataset.spd = String(spd);
      b.textContent = `${spd.toFixed(spd === 1 ? 1 : 2)}x`;
      b.addEventListener("click", () => this.setPlaybackSpeed(spd));
      inspRow.appendChild(b);
    }
    const orbitBtn = document.createElement("button");
    orbitBtn.type = "button";
    orbitBtn.className = "lab-btn";
    orbitBtn.id = "lab-btn-orbit";
    orbitBtn.textContent = "Free Orbit: OFF";
    orbitBtn.addEventListener("click", () => this.setFreeOrbit(!this.freeOrbit));
    inspRow.appendChild(orbitBtn);

    const indBtn = document.createElement("button");
    indBtn.type = "button";
    indBtn.className = "lab-btn active";
    indBtn.id = "lab-btn-ind";
    indBtn.textContent = "Hitbox/Peak FX: ON";
    indBtn.addEventListener("click", () => this.setIndicatorsVisible(!this.showIndicators));
    inspRow.appendChild(indBtn);

    this.ui = {
      root,
      drawCalls: root.querySelector("#lab-draw-calls"),
      styleDesc: root.querySelector("#lab-style-desc"),
      indBadge: root.querySelector("#lab-ind-badge"),
      showcaseBtn: root.querySelector("#lab-btn-showcase"),
      orbitBtn,
      indBtn,
      auditPill: root.querySelector("#lab-audit-pill"),
      auditHead: root.querySelector("#lab-audit-head"),
      auditSum: root.querySelector("#lab-audit-sum"),
      auditClip: root.querySelector("#lab-audit-clip"),
      auditGrid: root.querySelector("#lab-audit-grid"),
    };
    this._syncHudButtons();
    this._syncHudPill();
  }

  _flashIndicatorBadge(text, colorCss) {
    const el = this.ui?.indBadge;
    if (!el) return;
    el.textContent = text;
    el.style.color = colorCss;
    el.style.background = "rgba(15, 23, 42, 0.9)";
    el.style.border = `1px solid ${colorCss}`;
    setTimeout(() => {
      if (el.textContent === text) el.textContent = "";
    }, 240);
  }

  _syncHudButtons() {
    const root = this.ui?.root;
    if (!root) return;
    root.querySelectorAll("[data-style-id]").forEach((el) => {
      el.classList.toggle("active", el.dataset.styleId === this.activeStyleId);
    });
    root.querySelectorAll("[data-pu-id]").forEach((el) => {
      el.classList.toggle("active", el.dataset.puId === this.activePowerUpId);
    });
    root.querySelectorAll("[data-spd]").forEach((el) => {
      el.classList.toggle("active", Number(el.dataset.spd) === this.playbackSpeed);
    });
    if (this.ui.styleDesc) {
      this.ui.styleDesc.textContent = COMBAT_STYLES[this.activeStyleId]?.archetype || "";
    }
    if (this.ui.orbitBtn) {
      this.ui.orbitBtn.textContent = `Free Orbit: ${this.freeOrbit ? "ON" : "OFF"}`;
      this.ui.orbitBtn.classList.toggle("active", this.freeOrbit);
    }
    if (this.ui.indBtn) {
      this.ui.indBtn.textContent = `Hitbox/Peak FX: ${this.showIndicators ? "ON" : "OFF"}`;
      this.ui.indBtn.classList.toggle("active", this.showIndicators);
    }
    if (this.ui.showcaseBtn) {
      this.ui.showcaseBtn.textContent = this._showcaseRunning ? `⏹ Stop (${this._showcaseModeLabel})` : "▶ Play Full Showcase [F8]";
    }
    if (this.ui.drawCalls) {
      this.ui.drawCalls.textContent = `DC ${this.report.drawCalls || "--"} · ${this.report.loadedClips} CLIPS`;
    }
  }

  _syncHudPill(entry = null) {
    if (!this.ui?.auditPill) return;
    this.ui.drawCalls.textContent = `DC ${this.report.drawCalls || "--"} · ${this.report.loadedClips} CLIPS`;
    const sum = this.report.summary;
    this.ui.auditSum.textContent = `${sum.passed}/${sum.total} PASS`;
    if (!entry) return;

    this.ui.auditPill.classList.remove("pass", "fail");
    this.ui.auditPill.classList.add(entry.passed ? "pass" : "fail");
    this.ui.auditHead.textContent = `AUDIT · ${entry.styleId} ${entry.label}`;
    this.ui.auditClip.textContent = `${entry.clipName} (${entry.source})`;
    const c = entry.checks;
    this.ui.auditGrid.innerHTML = `
      <span class="${c.clipDistinct ? "chk-ok" : "chk-bad"}">Clip: ${c.clipDistinct ? "UNIQUE ✓" : "FALLBACK/DUP ✗"}</span>
      <span class="${c.travelOk ? "chk-ok" : "chk-bad"}">Travel: ${entry.maxDelta.toFixed(2)}m ${c.travelOk ? "✓" : "✗"}</span>
      <span class="${c.bonesOk ? "chk-ok" : "chk-bad"}">Bones: ${entry.animatedBones} ${c.bonesOk ? "✓" : "✗"}</span>
      <span class="${c.peakSyncOk ? "chk-ok" : "chk-bad"}">Peak: ${Math.round(entry.peakNorm * 100)}% ${c.peakSyncOk ? "✓" : "✗"}</span>
    `;
  }

  handleKeyDown(e) {
    if (e.code === "F6") {
      e.preventDefault();
      this.cycleCombatStyle();
      return true;
    }
    if (e.code === "F7") {
      e.preventDefault();
      this.cyclePowerUpStyle();
      return true;
    }
    if (e.code === "F8") {
      e.preventDefault();
      if (this._showcaseRunning) this.stopShowcase();
      else this.playShowcase(false);
      return true;
    }
    return false;
  }
}

function remDurSafe(v) {
  return Math.max(0.12, Number(v) || 0.25);
}
