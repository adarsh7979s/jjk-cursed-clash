import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import * as THREE from "three";

import { MOVE_DEFS, MOVE_DEFS_SUKUNA, MOVE_DEFS_TOJI, getMoveTable, getMovePhase } from "../src/AttackSystem.js";
import { ComboSystem } from "../src/ComboSystem.js";
import { HealthSystem } from "../src/HealthSystem.js";
import { CursedEnergySystem } from "../src/CursedEnergySystem.js";
import { HitDetectionSystem } from "../src/HitDetectionSystem.js";
import { ABILITY_SPECS, AbilitySystem } from "../src/AbilitySystem.js";
import { DomainExpansionSystem } from "../src/DomainExpansionSystem.js";
import { EnemyAIController, AdaptiveCombatAI, PlayerBehaviorProfiler, DIFFICULTY_PROFILES, getDifficultyProfile, AI_STATES } from "../src/EnemyAIController.js";
import { CombatInputManager } from "../src/CombatInputManager.js";
import { PlayerController } from "../src/PlayerController.js";
import { FighterController, sanitizeGlbRigClips } from "../src/FighterController.js";
import { CombatController, computeKoTimeScale } from "../src/CombatController.js";
import { ArenaBuilder } from "../src/ArenaBuilder.js";
import { AudioManager } from "../src/AudioManager.js";
import { CameraController } from "../src/CameraController.js";
import {
  fightersRegistry,
  UNLOCKABLE_FIGHTER_ID,
  getAllFighters,
  getFightersByUniverse,
  getCharacterProfile,
  getFighterAiConfig,
  getFighterArchetypeLabel,
  getFighterOutfits,
  isFighterUnlocked,
} from "../src/CharacterCatalog.js";
import { createPrototypeFighterGltf } from "../src/PrototypeRigBuilder.js";
import {
  ARCADE_LADDER,
  ARENA_THEMES,
  getArenaTheme,
  getArcadeHighestUnlockedRung,
  PLAY_LEVELS,
  getLevelById,
  saveLevelResult,
} from "../src/LevelCatalog.js";
import { SettingsStore } from "../src/SettingsStore.js";
import { RemotePlayerController } from "../src/RemotePlayerController.js";
import { CombatHUD } from "../src/CombatHUD.js";
import { PowerUpSystem } from "../src/PowerUpSystem.js";
import { AdaptivePerformanceManager, QUALITY_PROFILES, detectHardwareTier } from "../src/AdaptivePerformanceManager.js";
import { SpecialPowerEngine, bindCanonicalBones, POSE_PRESETS } from "../src/SpecialPowerEngine.js";
import { FlipbookVFXPool, FLIPBOOK_ROWS, computeAtlasCellUVs } from "../src/FlipbookVFXPool.js";
import { VFXManager } from "../src/VFXManager.js";
import {
  prepareGltfAssetResources,
  disposeObject3D,
  disposeGltfAsset,
} from "../src/WebGLMemory.js";
import { createArenaServer } from "../server.mjs";

function makeMockFighter(id, x = 0, z = 0, yaw = Math.PI, maxHp = 1000) {
  const f = {
    id,
    name: id.toUpperCase(),
    isPlayer: id === "player",
    root: new THREE.Group(),
    pos: new THREE.Vector3(x, 0, z),
    vel: new THREE.Vector3(),
    yaw,
    health: new HealthSystem(maxHp),
    energy: new CursedEnergySystem({ maxCe: 100, startCe: 100, regenPerSec: 4, startDomain: 0 }),
    isAirborne: false,
    isBlocking: false,
    blockHeldElapsed: 0,
    isDodging: false,
    isDashing: false,
    isLaunched: false,
    currentMove: null,
    moveElapsed: 0,
    movePhase: "idle",
    hasHitThisSwing: false,
    moveToken: 0,
    stunTimer: 0,
    sensoryOverloadTimer: 0,
    knockdownTimer: 0,
    getupTimer: 0,
    invincibleTimer: 0,
    infinityActive: false,
    infinityTimer: 0,
    overdriveActive: false,
    overdriveTimer: 0,
    castLockTimer: 0,
    currentCast: "",
    masked: true,
    characterId: "gojo",
    moveSetKey: "gojo",
    attachInfinityVisual() {},
    getDamageMultiplier() { return this.overdriveActive ? 1.28 : 1.0; },
    dispose() {},
    setMasked(v) { this.masked = v; return v; },
    getForward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize(); },
    facePoint(tx, tz) {
      const dx = tx - this.pos.x;
      const dz = tz - this.pos.z;
      if (dx * dx + dz * dz > 1e-4) this.yaw = Math.atan2(dx, dz);
    },
    startMove(m) {
      this.currentMove = m;
      this.moveElapsed = 0;
      this.movePhase = "startup";
      this.hasHitThisSwing = false;
      this.moveToken += 1;
      this.isBlocking = false;
    },
    startDash() { this.isDashing = true; return true; },
    startDodge() { this.isDodging = true; this.invincibleTimer = 0.24; return true; },
    triggerJump() { this.isAirborne = true; this.vel.y = 6; return true; },
    getBoneWorldPos() { return this.pos.clone().add(new THREE.Vector3(0, 1.2, 0)); },
    receiveHitReaction(moveDef) {
      this.currentMove = null;
      this.stunTimer = Math.max(this.stunTimer, moveDef.hitstun || 0.35);
      if (moveDef.causesKnockdown) {
        this.knockdownTimer = 0.85;
        this.stunTimer = 0;
      }
    },
    triggerComboEscapeBurst() {
      this.stunTimer = 0;
      this.knockdownTimer = 0;
      this.invincibleTimer = 0.5;
    },
    reset(nx, nz, nyaw, nhp = 1000) {
      this.health.reset(nhp);
      this.energy.reset();
      this.pos.set(nx, 0, nz);
      this.yaw = nyaw;
      this.currentMove = null;
      this.stunTimer = 0;
      this.knockdownTimer = 0;
      this.getupTimer = 0;
      this.infinityActive = false;
    },
    update(dt, mx, mz, _s, wantsBlock, timeScale = 1.0) {
      const fDt = dt * timeScale;
      this.energy.tick(fDt);
      this.health.tick(dt);
      if (this.invincibleTimer > 0) this.invincibleTimer = Math.max(0, this.invincibleTimer - fDt);
      if (this.sensoryOverloadTimer > 0) this.sensoryOverloadTimer = Math.max(0, this.sensoryOverloadTimer - fDt);
      if (this.knockdownTimer > 0) {
        this.knockdownTimer = Math.max(0, this.knockdownTimer - fDt);
        if (this.knockdownTimer === 0) this.getupTimer = 0.4;
      } else if (this.getupTimer > 0) {
        this.getupTimer = Math.max(0, this.getupTimer - fDt);
      }
      if (this.stunTimer > 0) this.stunTimer = Math.max(0, this.stunTimer - fDt);
      if (this.castLockTimer > 0) this.castLockTimer = Math.max(0, this.castLockTimer - fDt);
      if (this.currentMove) {
        this.moveElapsed += fDt;
        this.movePhase = getMovePhase(this.currentMove, this.moveElapsed);
        if (this.movePhase === "finished") {
          this.currentMove = null;
          this.movePhase = "idle";
        }
      }
      const hardLocked = this.stunTimer > 0 || this.knockdownTimer > 0 || this.getupTimer > 0 || this.castLockTimer > 0;
      const busy = hardLocked || !!this.currentMove;
      this.isBlocking = !busy && !!wantsBlock;
      if (this.isBlocking) this.blockHeldElapsed += fDt;
      else this.blockHeldElapsed = 0;
      if (!hardLocked) {
        const moveScale = this.isBlocking ? 0.58 : this.currentMove ? 0.52 : 1.0;
        this.pos.x += mx * 3.8 * moveScale * fDt;
        this.pos.z += mz * 3.8 * moveScale * fDt;
      }
    },
  };
  return f;
}

test("Attack frame phases transition startup -> active -> recovery -> finished", () => {
  const jab = MOVE_DEFS.JAB;
  assert.equal(getMovePhase(jab, 0.02), "startup");
  assert.equal(getMovePhase(jab, jab.startup + 0.02), "active");
  assert.equal(getMovePhase(jab, jab.startup + jab.active + 0.02), "recovery");
  assert.equal(getMovePhase(jab, jab.startup + jab.active + jab.recovery + 0.01), "finished");
});

test("HitDetection validates clean, blocked, parry, throw-break, perfect dodge, and Infinity deflect", () => {
  const hit = new HitDetectionSystem();
  const p1 = makeMockFighter("p1", 0, 1.0, Math.PI);
  const p2 = makeMockFighter("p2", 0, -0.5, 0);

  assert.equal(hit.evaluateStrike(p1, p2, MOVE_DEFS.JAB).outcome, "clean");

  p2.isBlocking = true;
  p2.blockHeldElapsed = 0.5;
  assert.equal(hit.evaluateStrike(p1, p2, MOVE_DEFS.JAB).outcome, "blocked");

  p2.blockHeldElapsed = 0.08;
  assert.equal(hit.evaluateStrike(p1, p2, MOVE_DEFS.JAB).outcome, "perfect_block");
  assert.equal(hit.evaluateStrike(p1, p2, MOVE_DEFS.GUARD_BREAK_THROW).outcome, "clean");

  p2.isBlocking = false;
  p2.isDodging = true;
  p2.invincibleTimer = 0.2;
  assert.equal(hit.evaluateStrike(p1, p2, MOVE_DEFS.JAB).outcome, "perfect_dodge");

  p2.isDodging = false;
  p2.invincibleTimer = 0;
  p2.infinityActive = true;
  assert.equal(hit.evaluateStrike(p1, p2, MOVE_DEFS.KICK_ROUNDHOUSE).outcome, "infinity_blocked");
});

test("ComboSystem resolves required chains, damage scaling, and anti-infinite escape", () => {
  const combo = new ComboSystem();

  const m1 = combo.resolveRequestedMove("p1", "punch", { currentMove: null, isAirborne: false, isDashing: false, isBlocking: false });
  assert.equal(m1.id, "JAB");
  const m2 = combo.resolveRequestedMove("p1", "punch", {
    currentMove: m1, moveElapsed: m1.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false
  });
  assert.equal(m2.id, "CROSS");
  const m3 = combo.resolveRequestedMove("p1", "kick", {
    currentMove: m2, moveElapsed: m2.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false
  });
  assert.equal(m3.id, "KICK_ROUNDHOUSE");

  assert.equal(combo.resolveRequestedMove("p1", "punch", {
    currentMove: m1, moveElapsed: m1.startup + 0.05, hasHitThisSwing: false, isAirborne: false, isDashing: false, isBlocking: false
  }), null);

  const k1 = combo.resolveRequestedMove("p1", "kick", { currentMove: null, isAirborne: false, isDashing: false, isBlocking: false });
  const k2 = combo.resolveRequestedMove("p1", "kick", { currentMove: k1, moveElapsed: k1.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false });
  const k3 = combo.resolveRequestedMove("p1", "kick", { currentMove: k2, moveElapsed: k2.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false });
  assert.equal(k3.id, "LAUNCHER");

  const d1 = combo.resolveRequestedMove("p1", "punch", { currentMove: null, isAirborne: false, isDashing: true, isBlocking: false });
  assert.equal(d1.id, "DASH_STRIKE");
  const a1 = combo.resolveRequestedMove("p1", "punch", { currentMove: null, isAirborne: true, isDashing: false, isBlocking: false });
  assert.equal(a1.id, "AIR_PUNCH");
  const a2 = combo.resolveRequestedMove("p1", "kick", { currentMove: a1, moveElapsed: a1.startup + 0.05, hasHitThisSwing: true, isAirborne: true, isDashing: false, isBlocking: false });
  assert.equal(a2.id, "AIR_KICK");

  combo.grantCounterWindow("p1", "DODGE", 0.5);
  assert.equal(combo.resolveRequestedMove("p1", "punch", { currentMove: null, isAirborne: false, isDashing: false, isBlocking: false }).id, "COUNTER_STRIKE");

  let escapeTriggered = false;
  let lastScaled = null;
  for (let i = 0; i < 7; i++) {
    lastScaled = combo.registerHit("p1", "p2", "CROSS", 100, false);
    if (lastScaled.triggerEscape) escapeTriggered = true;
  }
  assert.ok(lastScaled.finalDamage < 60);
  assert.equal(escapeTriggered, true);
});

test("Special Abilities (Infinity, Blue, Red, Hollow Purple) pull, detonate, project, and enforce CE/CD", () => {
  const ab = new AbilitySystem();
  const hit = new HitDetectionSystem();
  const gojo = makeMockFighter("p1", 0, 2.0, Math.PI);
  const enemy = makeMockFighter("p2", 0, -2.5, 0);

  assert.equal(ab.activateGojoAbility("infinity", gojo).ok, true);
  assert.equal(gojo.infinityActive, true);
  assert.equal(ab.activateGojoAbility("infinity", gojo).reason, "COOLDOWN");

  assert.equal(ab.activateGojoAbility("blue", gojo, { x: 0, z: 0 }).ok, true);
  const startDist = Math.abs(enemy.pos.z - 0);
  ab.tick(0.25, [gojo, enemy], hit, () => {});
  assert.ok(Math.abs(enemy.pos.z - 0) < startDist);

  // Clear blue so Red detonates cleanly in isolation
  ab.reset();
  gojo.energy.ce = 100;
  enemy.pos.z = 0.6;
  const redHits = [];
  assert.equal(ab.activateGojoAbility("red", gojo).ok, true);
  ab.tick(0.20, [gojo, enemy], hit, (_c, _v, move) => redHits.push(move.id));
  assert.deepEqual(redHits, ["ABILITY_RED"]);

  gojo.energy.ce = 40;
  assert.equal(ab.activateGojoAbility("purple", gojo).reason, "LOW_CE");
  gojo.energy.ce = 100;
  assert.equal(ab.activateGojoAbility("purple", gojo).ok, true);
  const purpleHits = [];
  enemy.pos.z = -3.0;
  for (let i = 0; i < 30; i++) {
    ab.tick(0.04, [gojo, enemy], hit, (_c, _v, move) => purpleHits.push(move.id));
  }
  assert.deepEqual(purpleHits, ["ABILITY_PURPLE"]);
});

test("Domain Expansion Unlimited Void requires 100% charge, unmasks Six Eyes, overloads enemy, and ends", () => {
  const dom = new DomainExpansionSystem();
  const gojo = makeMockFighter("p1", 0, 0, Math.PI);
  const enemy = makeMockFighter("p2", 0, -3, 0);

  assert.equal(dom.activate("unlimited_void", gojo).reason, "LOW_DOMAIN");

  gojo.energy.domainCharge = 100;
  assert.equal(dom.activate("unlimited_void", gojo).ok, true);
  assert.equal(dom.state, "intro");
  assert.equal(gojo.masked, false);

  dom.tick(1.5, [enemy], () => {});
  assert.equal(dom.state, "active");
  assert.equal(dom.isTargetIncapacitated(enemy), true);

  let pulses = 0;
  dom.tick(1.5, [enemy], () => { pulses += 1; });
  assert.ok(pulses >= 1);

  dom.tick(8.5, [enemy], () => {});
  assert.equal(dom.state, "outro");
  dom.tick(1.0, [enemy], () => {});
  assert.equal(dom.state, "idle");
});

test("Enemy AI enforces reaction delay across difficulties and reaches attack, block, retreat, and stun states", () => {
  const aiEasy = new EnemyAIController("easy", () => 0.15);
  const aiHard = new EnemyAIController("hard", () => 0.15);
  const gojo = makeMockFighter("p1", 0, 2.2, Math.PI);
  const rival = makeMockFighter("p2", 0, 0, 0);

  rival.knockdownTimer = 0.5;
  aiHard.update(0.05, rival, gojo);
  assert.equal(aiHard.state, AI_STATES.KNOCKED_DOWN);

  rival.knockdownTimer = 0;
  rival.stunTimer = 0.4;
  aiHard.update(0.05, rival, gojo);
  assert.equal(aiHard.state, AI_STATES.STUNNED);

  rival.stunTimer = 0;
  aiHard.reset();
  aiEasy.reset();
  gojo.currentMove = MOVE_DEFS.JAB;
  gojo.moveToken = 7;

  // Reaction queue keeps 0.05s from instantly reading inputs
  aiHard.update(0.05, rival, gojo);
  aiEasy.update(0.05, rival, gojo);
  assert.notEqual(aiHard.state, AI_STATES.BLOCKING);

  aiHard.update(0.16, rival, gojo);
  aiEasy.update(0.16, rival, gojo);
  assert.equal(aiHard.state, AI_STATES.BLOCKING);
  assert.notEqual(aiEasy.state, AI_STATES.BLOCKING);
});

test("CombatInputManager handles simultaneous keys, buffering, and key remapping", () => {
  const inp = new CombatInputManager();
  inp.handleKeyDown("KeyW", false);
  inp.handleKeyDown("KeyD", false);
  const vec = inp.getMovementVector();
  assert.ok(vec.x > 0.6 && vec.y < -0.6 && Math.abs(vec.magnitude - 1.0) < 0.01);

  inp.handleKeyDown("KeyJ", false);
  assert.equal(inp.consumeAction("punch"), true);
  assert.equal(inp.consumeAction("punch"), false);

  inp.setKeyBind("punch", "KeyU");
  inp.handleKeyDown("KeyU", false);
  assert.equal(inp.consumeAction("punch"), true);
});

test("CombatController end-to-end match loop supports punch victory, player defeat, and clean restart", () => {
  const results = [];
  const noop = () => {};
  const controller = new CombatController({
    scene: {},
    arena: { dummies: [], setPracticeMode: noop, setDomainActive: noop, update: noop },
    cameraController: { lockOn: true, yaw: -0.2, toggleLockOn: () => true, resetBehindPlayer: noop, addShake: noop, setCinematicMode: noop, update: noop, camera: new THREE.PerspectiveCamera() },
    vfxManager: { spawnRing: noop, spawnHitBurst: noop, spawnSlashArc: noop, spawnAfterimage: noop, spawnBlueVortex: noop, spawnRedBlast: noop, spawnHollowPurpleOrb: noop, updateHollowPurpleOrb: noop, removeAbilityVisual: noop, clearAbilityVisuals: noop, update: noop },
    audioManager: { playSwing: noop, playHit: noop, playBlock: noop, playDodge: noop, playJump: noop, playInfinity: noop, playBlue: noop, playRed: noop, playPurplePrep: noop, playPurpleLaunch: noop, playDomainIntro: noop, playDomainEnd: noop, playCountdown: noop, playKO: noop },
    inputManager: new CombatInputManager(),
    hud: { setPracticeModeUI: noop, showCountdown: noop, spawnWorldPopup: noop, triggerScreenFlash: noop, hideResult: noop, update: noop, showResult: (won, stats) => results.push({ won, stats }) },
  });

  const p1 = makeMockFighter("player", 0, 1.5, Math.PI, 300);
  const p2 = makeMockFighter("enemy", 0, 0.2, 0, 80);
  controller.ai.rng = () => 0.99;
  controller.setFighters(p1, p2);
  controller.startMatch("easy");
  // Fast-forward countdown
  for (let i = 0; i < 60; i++) controller.update(0.05);
  assert.equal(controller.matchPhase, "fighting");

  // Knock out low-HP stationary opponent with repeated kicks/punches
  for (let t = 0; t < 40 && controller.matchPhase === "fighting"; t++) {
    p2.pos.set(p1.pos.x, 0, p1.pos.z - 1.2);
    p2.isBlocking = false;
    controller.input.queueAction("kick");
    controller.update(0.05);
  }
  assert.equal(controller.matchPhase, "result");
  assert.equal(results.at(-1).won, true);

  // Restart restores fighters and enters countdown cleanly
  controller.startMatch("normal");
  assert.equal(controller.matchPhase, "countdown");
  assert.equal(p2.health.hp, p2.health.maxHp);

  // Simulate player defeat
  for (let i = 0; i < 60; i++) controller.update(0.05);
  p1.health.applyDamage(1000);
  controller.update(0.016);
  assert.equal(controller.matchPhase, "result");
  assert.equal(results.at(-1).won, false);
});

test("Distinct Gojo vs Sukuna styles, Sukuna Shrine abilities (Awakening, Dismantle, Cleave, Fuga) & Malevolent Shrine", () => {
  const gojoProf = getCharacterProfile("gojo");
  const sukunaProf = getCharacterProfile("sukuna");
  assert.notEqual(gojoProf.slots.slot1.abilityId, sukunaProf.slots.slot1.abilityId);
  assert.notEqual(gojoProf.domainId, sukunaProf.domainId);
  assert.equal(getMoveTable("sukuna").JAB.anim, "Claw_Slash_L");
  assert.equal(getMoveTable("gojo").JAB.anim, "Punch_Jab");

  const combo = new ComboSystem();
  const sMove = combo.resolveRequestedMove("s1", "punch", {
    currentMove: null, isAirborne: false, isDashing: false, isBlocking: false, styleKey: "sukuna",
  });
  assert.equal(sMove.anim, "Claw_Slash_L");
  assert.equal(sMove.isSlash, true);

  const ab = new AbilitySystem();
  const hit = new HitDetectionSystem();
  const sukuna = makeMockFighter("p1", 0, 2.0, Math.PI);
  sukuna.characterId = "sukuna";
  const target = makeMockFighter("p2", 0, -2.5, 0);

  // 1. King's Awakening heals & applies overdrive
  sukuna.health.applyDamage(200);
  assert.equal(ab.activateAbility("shrine_overdrive", sukuna).ok, true);
  assert.equal(sukuna.overdriveActive, true);
  assert.ok(sukuna.health.hp > 800);

  // 2. Dismantle fires 3 flying slash blades that hit targets along trajectory
  ab.reset();
  sukuna.energy.ce = 100;
  target.pos.set(0, 0, -1.0);
  const dismHits = [];
  assert.equal(ab.activateAbility("dismantle", sukuna).ok, true);
  for (let i = 0; i < 25; i++) {
    ab.tick(0.03, [sukuna, target], hit, (_c, _v, m) => dismHits.push(m.id));
  }
  assert.ok(dismHits.includes("ABILITY_DISMANTLE"));

  // 3. Cleave Spiderweb breaks blocking targets inside core radius
  ab.reset();
  sukuna.energy.ce = 100;
  target.pos.set(0, 0, 0.5);
  target.isBlocking = true;
  target.blockHeldElapsed = 0.5;
  const cleaveHits = [];
  assert.equal(ab.activateAbility("cleave", sukuna).ok, true);
  for (let i = 0; i < 20; i++) {
    ab.tick(0.04, [sukuna, target], hit, (_c, _v, m) => cleaveHits.push(m.id));
  }
  assert.equal(cleaveHits.filter((x) => x === "ABILITY_CLEAVE").length, 3);

  // 4. Divine Flame Fuga ("Open") charges & launches blazing flame arrow + thermobaric nova
  ab.reset();
  sukuna.energy.ce = 100;
  target.isBlocking = false;
  target.pos.set(0, 0, -3.0);
  const fugaHits = [];
  assert.equal(ab.activateAbility("fuga", sukuna).ok, true);
  for (let i = 0; i < 40; i++) {
    ab.tick(0.04, [sukuna, target], hit, (_c, _v, m) => fugaHits.push(m.id));
  }
  assert.ok(fugaHits.includes("ABILITY_FUGA_ARROW"));
  assert.ok(fugaHits.includes("ABILITY_FUGA"));

  // 5. Barrierless Malevolent Shrine ticks slash pulses across wide open radius
  const dom = new DomainExpansionSystem();
  sukuna.energy.domainCharge = 100;
  assert.equal(dom.activate("malevolent_shrine", sukuna).ok, true);
  assert.equal(dom.activeDomain.isBarrierless, true);
  dom.tick(1.6, [sukuna, target], () => {});
  assert.equal(dom.state, "active");
  let shrineSlashes = 0;
  dom.tick(1.5, [sukuna, target], () => { shrineSlashes += 1; });
  assert.ok(shrineSlashes >= 2);
});

test("8-Stage Tekken Arcade Ladder catalog, Arena Themes, SettingsStore & Caster Focus Camera", () => {
  assert.equal(ARCADE_LADDER.length, 8);
  assert.equal(PLAY_LEVELS.length, 8);
  assert.equal(getLevelById("level_3").enemyCanDomain, true);

  const s6 = getLevelById("level_6");
  assert.equal(s6.stageRole, "rival");
  assert.equal(s6.enemyHp, 1350);
  assert.ok(s6.introQuote && s6.introQuote.length > 0);

  const s7 = getLevelById("level_7");
  assert.equal(s7.stageRole, "sub_boss");
  assert.equal(s7.enemyHp, 1600);

  const s8 = getLevelById("level_8");
  assert.equal(s8.stageRole, "final_boss");
  assert.equal(s8.enemyCharacterId, "toji");
  assert.equal(s8.enemyHp, 2000);
  assert.equal(s8.enemySpeedMult, 1.35);
  assert.equal(s8.aiDifficulty, "legendary");
  assert.equal(s8.rewardUnlockFighter, UNLOCKABLE_FIGHTER_ID);

  assert.ok(ARENA_THEMES.stark_rooftop);
  assert.ok(ARENA_THEMES.metropolis);
  assert.equal(getArenaTheme("metropolis").id, "metropolis");

  const store = new SettingsStore();
  store.set("sfxVolume", 0.62);
  store.set("hudShowControls", false);
  assert.equal(store.get("sfxVolume"), 0.62);
  assert.equal(store.get("hudShowControls"), false);
  store.reset();
  assert.equal(store.get("hudShowControls"), true);

  const cam = new CameraController(new THREE.PerspectiveCamera(), null);
  const p = makeMockFighter("player", 0, 2, Math.PI);
  const e = makeMockFighter("enemy", 4, -3, 0);
  cam.focusOnCaster(e, 0.8, 2.75, 1.0);
  assert.equal(cam.focusTarget, e);
  cam.update(0.1, p, e);
  assert.ok(Math.abs(cam.lookTarget.x - e.pos.x) < 0.1);
});

test("Multiplayer server rooms, WebSocket relay & RemotePlayerController execute 1v1 inputs cleanly", async () => {
  // 1. RemotePlayerController drives a fighter using streamed Guest inputs
  const guestF = makeMockFighter("enemy", 0, -1.5, 0, 1050);
  guestF.characterId = "sukuna";
  guestF.moveSetKey = "sukuna";
  const hostF = makeMockFighter("player", 0, 1.5, Math.PI, 1000);
  const rCtrl = new RemotePlayerController(guestF);
  const combo = new ComboSystem();
  const ab = new AbilitySystem();
  const dom = new DomainExpansionSystem();
  const noop = () => {};
  rCtrl.applyRemotePacket({ mx: 0, mz: 0, sp: false, bl: false, acts: ["punch", "abilityBlue"] });
  rCtrl.step(0.05, {
    opponentFighter: hostF,
    comboSystem: combo,
    abilitySystem: ab,
    domainSystem: dom,
    audioManager: { playSwing: noop, playDodge: noop, playJump: noop },
    vfxManager: { spawnAfterimage: noop, spawnRing: noop, spawnSlashArc: noop },
    matchActive: true,
  });
  assert.equal(guestF.currentCast, "dismantle");

  // 2. Real HTTP + WebSocket room creation, joining & relay over createArenaServer
  const srv = createArenaServer({ port: 0, host: "127.0.0.1" });
  const actualPort = await srv.listen();
  try {
    const wsUrl = `ws://127.0.0.1:${actualPort}/ws`;
    const hostWs = new WebSocket(wsUrl);
    const guestWs = new WebSocket(wsUrl);
    await Promise.all([
      new Promise((r) => hostWs.addEventListener("open", r)),
      new Promise((r) => guestWs.addEventListener("open", r)),
    ]);

    const hostInbox = [];
    const guestInbox = [];
    hostWs.addEventListener("message", (ev) => hostInbox.push(JSON.parse(ev.data)));
    guestWs.addEventListener("message", (ev) => guestInbox.push(JSON.parse(ev.data)));

    hostWs.send(JSON.stringify({ type: "create_room", charId: "gojo", name: "P1" }));
    await new Promise((r) => setTimeout(r, 80));
    const created = hostInbox.find((m) => m.type === "room_created");
    assert.ok(created && created.code.length === 4);

    guestWs.send(JSON.stringify({ type: "join_room", code: created.code, charId: "sukuna", name: "P2" }));
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(guestInbox.some((m) => m.type === "room_joined"), true);

    guestWs.send(JSON.stringify({ type: "relay", payload: { kind: "input", acts: ["kick"] } }));
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(hostInbox.some((m) => m.type === "relay" && m.payload.acts?.[0] === "kick"), true);

    hostWs.close();
    guestWs.close();
  } finally {
    await srv.close();
  }
});

test("PlayerController allows guard-walking while blocking, stepping during attacks, and clears held inputs on focus loss", () => {
  const inp = new CombatInputManager();
  const player = makeMockFighter("player", 0, 2.0, Math.PI);
  const enemy = makeMockFighter("enemy", 0, -2.0, 0);
  const pCtrl = new PlayerController(player, inp);
  const combo = new ComboSystem();
  const ab = new AbilitySystem();
  const dom = new DomainExpansionSystem();
  const noop = () => {};
  const ctx = {
    cameraController: { yaw: 0, lockOn: false, toggleLockOn: () => false, resetBehindPlayer: noop },
    enemyFighter: enemy,
    comboSystem: combo,
    abilitySystem: ab,
    domainSystem: dom,
    audioManager: { playSwing: noop, playDodge: noop, playJump: noop },
    vfxManager: { spawnAfterimage: noop, spawnRing: noop, spawnSlashArc: noop },
    matchActive: true,
  };

  // 1. Holding Block + Strafe Right (KeyL + KeyD) guard-walks without dropping block
  inp.handleKeyDown("KeyL", false);
  inp.handleKeyDown("KeyD", false);
  const startX = player.pos.x;
  for (let i = 0; i < 6; i++) pCtrl.step(0.05, ctx);
  assert.equal(player.isBlocking, true);
  assert.ok(player.pos.x > startX + 0.3, `Expected guard-walk X > ${startX + 0.3}, got ${player.pos.x}`);

  // 2. Attacking while holding forward (KeyW) still steps cleanly while currentMove is active
  inp.handleKeyUp("KeyL");
  inp.handleKeyUp("KeyD");
  inp.handleKeyDown("KeyW", false);
  inp.handleKeyDown("KeyJ", false);
  const startZ = player.pos.z;
  pCtrl.step(0.04, ctx);
  assert.ok(player.currentMove, "Expected active attack move");
  pCtrl.step(0.05, ctx);
  assert.ok(player.pos.z < startZ - 0.05, `Expected attack step Z < ${startZ - 0.05}, got ${player.pos.z}`);

  // 3. Focus loss / menu open clearHolds() resets keys, touch block/sprint holds, and virtual stick
  inp.handleKeyDown("KeyL", false);
  inp.touchHold.block = true;
  inp.touchHold.sprint = true;
  inp.virtualStick = { x: 0.7, y: -0.4, active: true };
  inp.clearHolds();
  assert.equal(inp.isBlockingHeld(), false);
  assert.equal(inp.touchHold.block, false);
  assert.equal(inp.touchHold.sprint, false);
  assert.equal(inp.getMovementVector().magnitude, 0);
});

test("Toji Fushiguro kit: Focus/Momentum gauge, ISOH Infinity bypass, Void immunity, 4 skills & Fury Cut Ultimate", () => {
  const tojiProf = getCharacterProfile("toji");
  assert.equal(tojiProf.resourceType, "focus");
  assert.equal(tojiProf.heavenlyRestriction, true);
  assert.equal(tojiProf.maxHp, 1000);
  assert.equal(tojiProf.speedMult, 1.06);
  assert.equal(tojiProf.staggerResist, 0);
  assert.equal(getMoveTable("toji").JAB.anim, "Toji_FuryCut_Blitz");
  assert.equal(MOVE_DEFS_TOJI.HEAVY_1.bypassInfinity, true);

  // 1. Focus / Momentum regenerates aggressively when sprinting/moving vs idle
  const idleFocus = new CursedEnergySystem({ ...tojiProf.energyOpts, startCe: 10 });
  const activeFocus = new CursedEnergySystem({ ...tojiProf.energyOpts, startCe: 10 });
  idleFocus.tick(1.0, 0, 0);
  activeFocus.tick(1.0, 0, 1.4);
  assert.ok(activeFocus.ce > idleFocus.ce * 1.5);

  // 2. Heavenly Restriction Zero-CE immunity inside Gojo's Unlimited Void & ISOH Infinity pierce
  const dom = new DomainExpansionSystem();
  const hit = new HitDetectionSystem();
  const gojo = makeMockFighter("p1", 0, 0, Math.PI);
  const toji = makeMockFighter("p2", 0, -2.5, 0, 2200);
  toji.characterId = "toji";
  toji.moveSetKey = "toji";
  toji.heavenlyRestriction = true;
  toji.energy = new CursedEnergySystem({ ...tojiProf.energyOpts, startCe: 100 });

  gojo.energy.domainCharge = 100;
  dom.activate("unlimited_void", gojo);
  dom.tick(1.5, [toji], () => {});
  assert.equal(dom.state, "active");
  assert.equal(dom.isTargetIncapacitated(toji), false);

  // Regular punch blocked by Infinity, Toji ISOH strike pierces cleanly
  gojo.invincibleTimer = 0;
  gojo.infinityActive = true;
  toji.pos.set(0, 0, -1.6);
  gojo.pos.set(0, 0, 0);
  assert.equal(hit.evaluateStrike(toji, gojo, MOVE_DEFS.JAB).outcome, "infinity_blocked");
  const isohRes = hit.evaluateStrike(toji, gojo, MOVE_DEFS_TOJI.HEAVY_1);
  assert.equal(isohRes.outcome, "clean");
  assert.equal(isohRes.brokeInfinity, true);

  // 3. Heavenly Restriction skill grants buff & automatic perfect-dodge against first incoming projectile!
  const ab = new AbilitySystem();
  assert.equal(ab.activateAbility("heavenly_restriction", toji).ok, true);
  assert.equal(toji.autoProjectileEvadeReady, true);
  assert.ok(toji.heavenlyBuffTimer >= 5.9);
  const projRes = hit.evaluateSphereHit({ x: toji.pos.x, y: 1, z: toji.pos.z }, 1.2, toji, true, true);
  assert.equal(projRes.outcome, "perfect_dodge");
  assert.equal(projRes.autoEvadedProjectile, true);
  assert.equal(toji.autoProjectileEvadeReady, false);

  // 4. ISOH: Nullify Thrust cancels enemy Infinity & Overdrive on impact
  ab.reset();
  gojo.infinityActive = true;
  gojo.overdriveActive = true;
  toji.energy.ce = 100;
  toji.pos.set(0, 0, -2.0);
  const events = [];
  ab.setListener((t, p) => events.push({ t, p }));
  assert.equal(ab.activateAbility("isoh_nullify", toji).ok, true);
  for (let i = 0; i < 20; i++) ab.tick(0.04, [toji, gojo], hit, () => {});
  assert.equal(gojo.infinityActive, false);
  assert.equal(gojo.overdriveActive, false);
  assert.ok(events.some((e) => e.t === "nullify_impact"));

  // 5. Fly Head Swarm blinds target and teleports Toji silently behind target's back!
  ab.reset();
  events.length = 0;
  toji.energy.ce = 100;
  gojo.pos.set(0, 0, 2.0);
  gojo.yaw = Math.PI; // Facing -Z -> back is +Z
  assert.equal(ab.activateAbility("fly_head_swarm", toji, { x: gojo.pos.x, z: gojo.pos.z }).ok, true);
  for (let i = 0; i < 10; i++) ab.tick(0.05, [toji, gojo], hit, () => {});
  assert.ok(gojo.flyHeadBlindTimer > 2.0);
  assert.ok(toji.pos.z > gojo.pos.z + 1.0);

  // 6. Chain of a Thousand Miles catches back-dashing player & yanks into melee range
  ab.reset();
  toji.energy.ce = 100;
  toji.pos.set(0, 0, 0);
  toji.yaw = 0;
  gojo.pos.set(0, 0, 4.4);
  assert.equal(ab.activateAbility("chain_miles", toji).ok, true);
  for (let i = 0; i < 15; i++) ab.tick(0.04, [toji, gojo], hit, () => {});
  assert.ok(gojo.pos.z < 2.2);

  // 7. Fury Cut: Omnidirectional Blitz runs Windup (0.4s) -> 10 Blitz Hops -> Finisher Shatter!
  ab.reset();
  events.length = 0;
  toji.energy.domainCharge = 100;
  gojo.invincibleTimer = 0;
  const furyHits = [];
  assert.equal(ab.activateAbility("fury_cut", toji).ok, true);
  for (let i = 0; i < 70; i++) {
    ab.tick(0.04, [toji, gojo], hit, (_c, _v, m) => furyHits.push(m.id));
  }
  const hopEvents = events.filter((e) => e.t === "fury_hop");
  assert.equal(hopEvents.length, 10);
  assert.ok(events.some((e) => e.t === "fury_shatter"));
  assert.ok(furyHits.includes("ABILITY_FURY_CUT_FINISHER"));
});

test("Legendary Boss AI Phase 2 Enrage, Anti-Guard Nullify, Projectile Dash-Behind & Arena PowerUpSystem", () => {
  const bossAi = new EnemyAIController("legendary", () => 0.25);
  const toji = makeMockFighter("enemy", 0, -2.5, 0, 2200);
  toji.characterId = "toji";
  toji.moveSetKey = "toji";
  toji.energy.ce = 100;
  toji.energy.domainCharge = 100;
  const player = makeMockFighter("player", 0, 0, Math.PI, 1000);

  // 1. Player projectile cast triggers reactive dash_behind / dodge (<75% roll)
  player.currentCast = "purple";
  const evIntent = bossAi.update(0.05, toji, player);
  assert.ok(evIntent.actions.includes("dash_behind"));

  // 2. Holding block > 1.2s triggers immediate ISOH: Nullify Thrust anti-guard counter!
  player.currentCast = "";
  player.isBlocking = true;
  toji.pos.set(0, 0, -2.0);
  const preNullify = bossAi.update(0.7, toji, player);
  assert.equal(preNullify.actions.includes("special_slot2"), false);
  const nullifyIntent = bossAi.update(0.6, toji, player);
  assert.ok(nullifyIntent.actions.includes("special_slot2"));

  // 3. Dropping below 50% HP triggers Phase 2 "Apex Predator" Enrage!
  player.isBlocking = false;
  toji.health.applyDamage(1200); // 1000 / 2200 = 45%
  const enrageIntent = bossAi.update(0.05, toji, player);
  assert.equal(toji.enrageActive, true);
  assert.ok(enrageIntent.actions.includes("enrage"));

  // 4. Arena PowerUpSystem spawns, grants buffs on pickup, and guides AI toward nearby relic!
  const puSys = new PowerUpSystem(() => 0.1);
  const spawned = puSys.forceSpawn("rct_heal", { x: 2.0, z: 0 });
  assert.equal(puSys.pickups.length, 1);
  const aiTgt = puSys.findBestTargetForAI(toji);
  assert.equal(aiTgt.uid, spawned.uid);

  const hpBefore = toji.health.hp;
  toji.pos.set(2.1, 0, 0.2);
  let picked = false;
  puSys.tick(0.05, [toji, player], () => { picked = true; });
  assert.equal(picked, true);
  assert.ok(toji.health.hp > hpBefore);
  assert.equal(puSys.pickups.length, 0);

  const bfOrb = puSys.forceSpawn("black_flash", { x: player.pos.x, z: player.pos.z });
  assert.ok(bfOrb);
  puSys.tick(0.05, [toji, player]);
  assert.ok(player.blackFlashReadyTimer >= 8.5);
});

test("AdaptivePerformanceManager probes GPU/CPU tiers, auto-scales on slow frames, and widens parry/buffer tuning", () => {
  // 1. Hardware probing classifies Software/Low, Mobile/Integrated Medium (even 16T Intel), and High-end Discrete RTX
  assert.equal(detectHardwareTier({ renderer: "Google SwiftShader", cores: 4, ramGb: 8 }).tier, "low");
  const intelProbe = detectHardwareTier({ renderer: "ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00009B41) Direct3D11 vs_5_0 ps_5_0, D3D11)", cores: 16, ramGb: 16 });
  assert.equal(intelProbe.tier, "medium");
  assert.equal(intelProbe.gpuTag, "Intel(R) UHD Graphics 620");
  assert.equal(detectHardwareTier({ renderer: "Adreno (TM) 640", cores: 8, ramGb: 6, isTouch: true }).tier, "medium");
  assert.equal(detectHardwareTier({ renderer: "NVIDIA GeForce RTX 4070", cores: 12, ramGb: 16 }).tier, "ultra");

  // 2. Dynamic frame-time hysteresis steps down from ultra -> high -> medium on sustained slow frames
  const perf = new AdaptivePerformanceManager({ tier: "ultra", gpuTag: "RTX", cores: 12, ramGb: 16, isTouch: false });
  assert.equal(perf.activeTier, "ultra");
  assert.ok(perf.computeEffectivePixelRatio(3.0) <= 1.5, "High-DPI screens must cap at <= 1.5x");
  assert.equal(QUALITY_PROFILES.high.dprCap, 1.5);
  assert.equal(QUALITY_PROFILES.medium.dprCap, 1.25);
  assert.equal(QUALITY_PROFILES.low.dprCap, 1.0);
  assert.equal(QUALITY_PROFILES.low.shadowMapSize, 512);
  assert.equal(QUALITY_PROFILES.medium.shadowMapSize, 1024);
  assert.equal(QUALITY_PROFILES.high.shadowMapSize, 2048);

  // Feed sustained slow frames (36ms each ~28 FPS -> >2.5s) to trigger automatic step down
  let downshifted = false;
  for (let i = 0; i < 75; i++) {
    if (perf.recordFrame(0.036, true)) downshifted = true;
  }
  assert.equal(downshifted, true);
  assert.equal(perf.activeTier, "high");
  assert.equal(perf.computeEffectivePixelRatio(3.0), 1.5);

  // Feed sustained slow frames past cooldown to verify further adaptation down to medium & widened gameplay forgiveness
  perf.cooldownSec = 0;
  for (let i = 0; i < 75; i++) perf.recordFrame(0.038, true);
  assert.equal(perf.activeTier, "medium");
  assert.equal(perf.computeEffectivePixelRatio(3.0), 1.25);

  // 3. Sharp preset invariants, manual quality lock & default 60 FPS cap in SettingsStore
  assert.equal(QUALITY_PROFILES.medium.renderScale, 1.0);
  assert.equal(QUALITY_PROFILES.medium.shadowSkipFrames, 2);
  perf.setMode("high");
  assert.equal(perf.activeTier, "high");
  for (let i = 0; i < 75; i++) perf.recordFrame(0.04, true);
  assert.equal(perf.activeTier, "high", "Manual preset should ignore auto slow-frame downshifts");

  const defaultSettings = new SettingsStore();
  assert.equal(defaultSettings.get("graphicsQuality"), "auto");
  assert.equal(defaultSettings.get("targetFps"), 60);

  const lowPlayer = makeMockFighter("player", 0, 0, Math.PI, 1000);
  lowPlayer.health.applyDamage(820); // 18% HP remaining
  const boss = makeMockFighter("enemy", 0, -2, 0, 2200);
  const tuning = perf.getGameplayTuning(lowPlayer, boss);
  assert.ok(tuning.parryWindowSec > 0.24, `Expected widened parry window, got ${tuning.parryWindowSec}`);
  assert.ok(tuning.inputBufferSec > 0.16, `Expected widened input buffer, got ${tuning.inputBufferSec}`);
  assert.equal(tuning.aiPressureMult < 1.0, true);
  assert.ok(tuning.powerUpCadenceMult > 1.0);

  // HitDetection & InputManager accept adaptive timing updates cleanly
  const hitSys = new HitDetectionSystem();
  hitSys.setParryWindow(tuning.parryWindowSec);
  lowPlayer.isBlocking = true;
  lowPlayer.blockHeldElapsed = 0.30; // Would miss base 0.24s window, lands with adaptive medium/low forgiveness!
  const parryCheck = hitSys.evaluateStrike(boss, lowPlayer, MOVE_DEFS.JAB);
  assert.equal(parryCheck.outcome, "perfect_block");
});

test("Roster balance: equal 1000 HP and distinct Close Combat (Toji), Long Range (Sukuna), and Power-Up (Gojo) archetypes", () => {
  const gojoProf = getCharacterProfile("gojo");
  const sukunaProf = getCharacterProfile("sukuna");
  const tojiProf = getCharacterProfile("toji");

  // 1. Equal base HP for fair PvP/arena balance
  assert.equal(gojoProf.maxHp, 1000);
  assert.equal(sukunaProf.maxHp, 1000);
  assert.equal(tojiProf.maxHp, 1000);

  // 2. Close combat hierarchy: Toji > Gojo > Sukuna
  assert.ok(MOVE_DEFS_TOJI.JAB.damage > MOVE_DEFS.JAB.damage);
  assert.ok(MOVE_DEFS.JAB.damage > MOVE_DEFS_SUKUNA.JAB.damage);
  assert.ok(MOVE_DEFS_TOJI.HEAVY_FINISH.damage > MOVE_DEFS.HEAVY_FINISH.damage);
  assert.ok(MOVE_DEFS.HEAVY_FINISH.damage > MOVE_DEFS_SUKUNA.HEAVY_FINISH.damage);

  // 3. Long-range damage hierarchy: Sukuna > Gojo > Toji
  const fugaTotal = ABILITY_SPECS.fuga.arrowDamage + ABILITY_SPECS.fuga.blastDamage;
  assert.ok(fugaTotal > ABILITY_SPECS.purple.damage);
  assert.ok(ABILITY_SPECS.purple.damage > ABILITY_SPECS.chain_miles.damage);
  assert.ok(ABILITY_SPECS.dismantle.damage * 2 > ABILITY_SPECS.chain_miles.damage);

  // 4. Power-Up specialization: Gojo amplifies courtyard relics & durations above Sukuna & Toji
  assert.ok(gojoProf.powerUpMult > sukunaProf.powerUpMult);
  assert.ok(sukunaProf.powerUpMult > tojiProf.powerUpMult);

  const puSys = new PowerUpSystem();
  const gojoF = makeMockFighter("p1", 0, 0, Math.PI, 1000);
  gojoF.powerUpMult = gojoProf.powerUpMult;
  const tojiF = makeMockFighter("p2", 0, 0, 0, 1000);
  tojiF.powerUpMult = tojiProf.powerUpMult;

  gojoF.health.applyDamage(400);
  tojiF.health.applyDamage(400);
  puSys.applyPickupToFighter({ type: "rct_heal" }, gojoF);
  puSys.applyPickupToFighter({ type: "rct_heal" }, tojiF);
  assert.ok(gojoF.health.hp > tojiF.health.hp, `Expected Gojo HP (${gojoF.health.hp}) > Toji HP (${tojiF.health.hp}) from amplified RCT`);

  puSys.applyPickupToFighter({ type: "speed_frenzy" }, gojoF);
  puSys.applyPickupToFighter({ type: "speed_frenzy" }, tojiF);
  assert.ok(gojoF.frenzyTimer > tojiF.frenzyTimer);
});

test("Multiverse Registry, Real GLB Assets, New Fighter Abilities, AI Recovery & Best-of-3 Continue Flow", () => {
  // 1. Registry separates immutable definitions, universe tags, custom resources & balanced 1000 HP
  const all = getAllFighters();
  assert.ok(all.length >= 8);
  assert.equal(getFightersByUniverse("MARVEL").some((f) => f.id === "iron_man"), true);
  assert.equal(getFightersByUniverse("ANIME").some((f) => f.id === "luffy"), true);
  assert.equal(getFightersByUniverse("ANIME").some((f) => f.id === "goku"), true);
  assert.equal(getFightersByUniverse("ANIME").some((f) => f.id === "naruto"), true);

  for (const id of ["gojo", "sukuna", "toji", "iron_man", "luffy", "goku", "naruto", UNLOCKABLE_FIGHTER_ID]) {
    const prof = getCharacterProfile(id);
    assert.equal(prof.maxHp, 1000, `Expected ${id} to have 1000 maxHp`);
    assert.notEqual(prof.status, "prototype", `Expected ${id} not to be a prototype box`);
    assert.ok(prof.glbPath, `Expected ${id} to reference a real GLB model`);
    const diskPath = path.resolve("d:\\Animations\\jjk_game\\web", prof.glbPath);
    assert.equal(fs.existsSync(diskPath), true, `Missing GLB asset on disk: ${diskPath}`);
    assert.ok(prof.presentation?.clipMap?.idle);
    assert.ok(prof.resourceConfig?.label);
    assert.ok(prof.slots?.slot1?.abilityId);
    assert.ok(getMoveTable(prof.moveSetKey).JAB);
  }
  assert.equal(fightersRegistry.iron_man.resourceConfig.label, "ARC REACTOR %");
  assert.equal(fightersRegistry.luffy.resourceConfig.label, "HAKI RESERVE");
  assert.equal(fightersRegistry.goku.resourceConfig.label, "KI RESERVE");
  assert.equal(fightersRegistry.naruto.resourceConfig.label, "CHAKRA LEVEL");

  // 2. Iron Man, Luffy, Goku & Naruto abilities execute & trigger impacts via AbilitySystem
  const abSys = new AbilitySystem();
  const hitSys = new HitDetectionSystem();
  const ironMan = makeMockFighter("player", 0, 0, Math.PI, 1000);
  ironMan.characterId = "iron_man";
  ironMan.moveSetKey = "iron_man";
  const luffy = makeMockFighter("enemy", 0, -2.0, 0, 1000);
  luffy.characterId = "luffy";
  luffy.moveSetKey = "luffy";
  const goku = makeMockFighter("goku", 0, -2.0, 0, 1000);
  goku.characterId = "goku";
  goku.moveSetKey = "goku";
  const naruto = makeMockFighter("naruto", 0, -2.0, 0, 1000);
  naruto.characterId = "naruto";
  naruto.moveSetKey = "naruto";

  const hits = [];
  const onHit = (_a, _d, move, _pos, out) => hits.push({ id: move.id, dmg: move.damage, out });
  assert.equal(abSys.activateAbility("repulsor_blast", ironMan, luffy.pos).ok, true);
  for (let i = 0; i < 4; i++) abSys.tick(0.1, [ironMan, luffy], hitSys, onHit);
  assert.equal(abSys.activateAbility("red_hawk", luffy, ironMan.pos).ok, true);
  for (let i = 0; i < 4; i++) abSys.tick(0.1, [ironMan, luffy], hitSys, onHit);
  assert.equal(abSys.activateAbility("dragon_fist", goku, luffy.pos).ok, true);
  for (let i = 0; i < 4; i++) abSys.tick(0.1, [goku, luffy], hitSys, onHit);
  assert.equal(abSys.activateAbility("clone_barrage", naruto, luffy.pos).ok, true);
  for (let i = 0; i < 4; i++) abSys.tick(0.1, [naruto, luffy], hitSys, onHit);
  assert.ok(hits.some((h) => h.id === "ABILITY_RED_HAWK"));
  assert.ok(hits.some((h) => h.id === "ABILITY_DRAGON_FIST"));
  assert.ok(hits.some((h) => h.id === "ABILITY_CLONE_BARRAGE"));

  ironMan.energy.domainCharge = 100;
  luffy.energy.domainCharge = 100;
  ironMan.castLockTimer = 0;
  luffy.castLockTimer = 0;
  assert.equal(abSys.activateAbility("house_party", ironMan, luffy.pos).ok, true);
  assert.equal(abSys.activateAbility("bajrang_gun", luffy, ironMan.pos).ok, true);

  // 3. EnemyAIController cleanly transitions out of USING_SPECIAL once castLockTimer expires
  const aiCtrl = new EnemyAIController("normal");
  aiCtrl.state = AI_STATES.USING_SPECIAL;
  aiCtrl.stateTimer = 0;
  luffy.castLockTimer = 0;
  const aiOut = aiCtrl.update(0.1, luffy, ironMan, 1.0, null);
  assert.equal(aiCtrl.state, AI_STATES.SPACING);
  assert.ok(aiOut && typeof aiOut.moveX === "number");

  // 4. Best-of-3 round transitions, 10s Continue prompt, and Stage 8 secret boss unlock
  const cam = new CameraController(new THREE.PerspectiveCamera(), null);
  const noop = () => {};
  const mockHud = {
    update: noop, showCountdown: noop, hideResult: noop, showResult: noop,
    setPracticeModeUI: noop, syncCharacterTheme: noop, spawnWorldPopup: noop,
    triggerScreenFlash: noop, syncPowerUps: noop, showSpecialFocusBanner: noop,
    showContinue: noop, updateContinueTimer: noop, hideContinue: noop,
  };
  const mockVfx = {
    update: noop, clearAbilityVisuals: noop, syncPowerUps: noop, spawnRing: noop,
    spawnHitBurst: noop, spawnAfterimage: noop, removeAbilityVisual: noop,
    updateBladeRibbon: noop,
  };
  const mockArena = {
    update: noop, setArenaTheme: noop, setPracticeMode: noop, setDomainActive: noop,
    clampFighterPosition: noop, dummies: [], pillars: [],
  };
  const mockAudio = {
    playCountdown: noop, playKO: noop, playPowerUp: noop, playBlock: noop, playHit: noop,
  };

  let completedStage = null;
  const ctrl = new CombatController({
    scene: new THREE.Scene(),
    arena: mockArena,
    cameraController: cam,
    vfxManager: mockVfx,
    audioManager: mockAudio,
    inputManager: new CombatInputManager(),
    hud: mockHud,
    networkClient: { on: noop, isConnected: () => false, emitCombatEvent: noop },
    onLevelComplete: (id, won) => { completedStage = { id, won }; },
  });

  const s1 = getLevelById("level_1");
  const pMock = makeMockFighter("player", 0, 2, Math.PI, 1000);
  const eMock = makeMockFighter("enemy", 0, -2, 0, s1.enemyHp);
  ctrl.setFighters(pMock, eMock, false);
  ctrl.startMatch(s1);
  assert.equal(ctrl.bestOf, 3);
  assert.equal(ctrl.roundNumber, 1);

  // Simulate Round 1 finish -> player wins Round 1 -> transitions to round_ko -> Round 2
  ctrl.matchPhase = "fighting";
  ctrl._handleRoundEnded(true);
  assert.equal(ctrl.p1Rounds, 1);
  assert.equal(ctrl.matchPhase, "round_ko");
  ctrl.update(1.75);
  assert.equal(ctrl.roundNumber, 2);
  assert.equal(ctrl.matchPhase, "countdown");

  // Simulate losing 2 straight rounds -> enters 10s Arcade CONTINUE? state
  ctrl.matchPhase = "fighting";
  ctrl._handleRoundEnded(false);
  ctrl.matchPhase = "fighting";
  ctrl._handleRoundEnded(false);
  assert.equal(ctrl.matchPhase, "continue");
  ctrl.acceptContinue();
  assert.equal(ctrl.roundNumber, 1);
  assert.equal(ctrl.p2Rounds, 0);

  // Clearing Stage 8 unlocks secret boss
  const storeStageBefore = getArcadeHighestUnlockedRung();
  assert.ok(storeStageBefore >= 1);
  assert.equal(isFighterUnlocked(UNLOCKABLE_FIGHTER_ID), false);
  saveLevelResult("level_8", true, 0.85);
  assert.equal(isFighterUnlocked(UNLOCKABLE_FIGHTER_ID), true);
  assert.equal(completedStage, null);
});

test("SpecialPowerEngine: Canonical Sockets, Pose Slerp, Interrupt Cleanup & 5-Fighter Signature VFX", () => {
  const scene = new THREE.Scene();
  const cam = new CameraController(new THREE.PerspectiveCamera(), null);
  const engine = new SpecialPowerEngine(scene, cam, null);

  // 1. Canonical bone normalization across 52-bone, Goku (.L/.R), Naruto (Bip01), and Spider-Man (Bip001)
  const rigStub = {
    id: "goku_test",
    bones: {
      hips_02: new THREE.Bone(),
      spine_03: new THREE.Bone(),
      chest_04: new THREE.Bone(),
      neck_05: new THREE.Bone(),
      head_06: new THREE.Bone(),
      "upper_arm.R_039": new THREE.Bone(),
      "lower_arm.R_040": new THREE.Bone(),
      "hand.R_041": new THREE.Bone(),
      "upper_arm.L_020": new THREE.Bone(),
      "lower_arm.L_021": new THREE.Bone(),
      "hand.L_022": new THREE.Bone(),
      "foot.R_068": new THREE.Bone(),
      "foot.L_064": new THREE.Bone(),
    },
  };
  rigStub.bones["upper_arm.R_039"].add(rigStub.bones["lower_arm.R_040"]);
  rigStub.bones["lower_arm.R_040"].position.set(0, -0.3, 0);
  rigStub.bones["lower_arm.R_040"].add(rigStub.bones["hand.R_041"]);
  rigStub.bones["hand.R_041"].position.set(0, -0.25, 0);
  rigStub.bones.spine_03.add(rigStub.bones["upper_arm.R_039"]);
  bindCanonicalBones(rigStub);
  assert.equal(rigStub.bones.RightHand, rigStub.bones["hand.R_041"]);
  assert.equal(rigStub.bones.LeftHand, rigStub.bones["hand.L_022"]);
  assert.equal(rigStub.bones.Chest, rigStub.bones.chest_04);

  // 2. ProceduralPoseOverlay applies slerp aiming and mandatory cleanup resets scales & visibility on interrupt
  const fA = makeMockFighter("p_test", 0, 0, 0, 1000);
  fA.bones = rigStub.bones;
  fA.bones.RightUpperArm.scale.set(2.5, 2.5, 2.5);
  fA.model = new THREE.Group();
  fA.model.add(fA.bones.spine_03);
  fA.model.visible = false;
  const fB = makeMockFighter("e_test", 0, 5, Math.PI, 1000);

  engine.poses.applyPose(fA, POSE_PRESETS.ironman_repulsor, 0.56, { target: fB });
  assert.equal(engine.poses.hasActivePose(fA), true);
  engine.applyPoseAfterMixer(fA, fB, 0.14);
  assert.equal(fA.model.visible, true);
  engine.interruptFighter(fA);
  assert.equal(engine.poses.hasActivePose(fA), false);
  assert.deepEqual(fA.bones.RightUpperArm.scale.toArray(), [1, 1, 1]);

  // 3. Signature Special Engine + AbilitySystem verify Iron Man, Luffy, Goku, Naruto & Spider-Man
  const abSys = new AbilitySystem();
  const hitSys = new HitDetectionSystem();
  const events = [];
  abSys.setListener((t, p) => {
    events.push({ t, p });
    if (t === "sig_cast") engine.handleSignatureEvent(p, fB, null);
  });

  // Iron Man Repulsor + Unibeam + First-Person Ultimate hook
  const im = makeMockFighter("iron_man", 0, 0, 0, 1000);
  im.characterId = "iron_man";
  im.energy.ce = 100;
  im.energy.domainCharge = 100;
  assert.equal(abSys.activateAbility("repulsor_blast", im, fB.pos).ok, true);
  for (let i = 0; i < 6; i++) { abSys.tick(0.08, [im, fB], hitSys, () => {}); engine.update(0.08); }
  assert.equal(abSys.activateAbility("micro_missiles", im, fB.pos).ok, true);
  for (let i = 0; i < 6; i++) { abSys.tick(0.10, [im, fB], hitSys, () => {}); engine.update(0.10); }
  assert.ok(events.some((e) => e.t === "sig_cast" && e.p.abilityId === "repulsor_blast" && e.p.phase === "fire"));

  im.energy.ce = 100; im.castLockTimer = 0;
  cam.ultimateDirector.triggerFirstPersonUltimate(im, 0.85, fB);
  assert.equal(cam.ultimateDirector.beamFocusTimer > 0, true);
  assert.equal(abSys.activateAbility("unibeam", im, fB.pos).ok, true);
  for (let i = 0; i < 12; i++) { abSys.tick(0.10, [im, fB], hitSys, () => {}); engine.update(0.10); }

  // Luffy Gear Second (+35%), Pistol stretch & 16-streak Gatling
  const lf = makeMockFighter("luffy", 0, 0, 0, 1000);
  lf.characterId = "luffy";
  lf.gearSecondTimer = 6.0;
  assert.equal(fightersRegistry.luffy.slots.slot4.abilityId, "jet_gatling");
  assert.equal(abSys.activateAbility("gum_pistol", lf, fB.pos).ok, true);
  for (let i = 0; i < 6; i++) { abSys.tick(0.08, [lf, fB], hitSys, () => {}); engine.update(0.08); }
  lf.energy.ce = 100; lf.castLockTimer = 0;
  assert.equal(abSys.activateAbility("jet_gatling", lf, fB.pos).ok, true);
  assert.ok(engine.vfx.activeEffects.size >= 1);

  // Luffy Ultimate (bajrang_gun): 360-degree multi-hand rapid rubber-band storm barrage
  lf.energy.domainCharge = 100; lf.castLockTimer = 0;
  const ultHits = [];
  assert.equal(abSys.activateAbility("bajrang_gun", lf, fB.pos).ok, true);
  for (let i = 0; i < 24; i++) {
    abSys.tick(0.10, [lf, fB], hitSys, (_a, _d, m) => ultHits.push(m.id));
    engine.update(0.10);
  }
  assert.ok(ultHits.filter((id) => id === "ABILITY_BAJRANG_GUN").length >= 12, "Luffy Ult hits rapidly across multi-hit barrage + finisher");
  assert.ok(events.some((e) => e.t === "sig_cast" && e.p.abilityId === "bajrang_gun" && e.p.phase === "luffy_storm_start"));

  // Interrupt cleanup removes every VFX attached to lf immediately!
  engine.interruptFighter(lf);
  for (const ent of engine.vfx.activeEffects.values()) {
    assert.notEqual(ent.ownerId, lf.id);
  }

  // Goku Instant Transmission Teleport behind enemy + Kamehameha
  const gk = makeMockFighter("goku", 0, 0, 0, 1000);
  gk.characterId = "goku";
  gk.energy.ce = 100;
  const gHits = [];
  assert.equal(abSys.activateAbility("dragon_fist", gk, fB.pos).ok, true);
  for (let i = 0; i < 5; i++) abSys.tick(0.09, [gk, fB], hitSys, (_a, _d, m) => gHits.push(m.id));
  assert.ok(gHits.includes("ABILITY_DRAGON_FIST"));
  assert.ok(gk.pos.z > fB.pos.z - 0.1, "Instant Transmission teleports Goku behind enemy facing -Z");

  // Naruto Rasengan Dash & Spider-Man Web-Snare 3s slow
  const nr = makeMockFighter("naruto", 0, 0, 0, 1000);
  nr.characterId = "naruto";
  assert.equal(abSys.activateAbility("rasengan_dash", nr, fB.pos).ok, true);
  const sp = makeMockFighter("spiderman", 0, 0, 0, 1000);
  sp.characterId = "spiderman";
  assert.equal(fightersRegistry.spiderman.universe, "MARVEL");
  assert.equal(abSys.activateAbility("web_zip", sp, fB.pos).ok, true);
  sp.castLockTimer = 0;
  assert.equal(abSys.activateAbility("web_snare", sp, fB.pos).ok, true);
  for (let i = 0; i < 6; i++) abSys.tick(0.06, [sp, fB], hitSys, () => {});
  assert.ok(fB.slowTimer > 0, "Web Snare applies slowTimer to struck enemy");
  engine.resetAll();
  assert.equal(engine.vfx.activeEffects.size, 0);
});

test("First-Person UltimateCameraDirector: Single-Ult Registry Guard, Player Attacker FPV vs Enemy Victim FPV, Near-Plane & KO Safety", () => {
  // 1. SettingsStore persists cinematicUltCamera toggle
  const store = new SettingsStore();
  assert.equal(store.get("cinematicUltCamera"), true);
  store.set("cinematicUltCamera", false);
  assert.equal(store.get("cinematicUltCamera"), false);
  store.set("cinematicUltCamera", true);

  // 2. STRICT AUDIT: Every fighter in fightersRegistry allows FPV on ONLY ONE primary Ultimate (Slot 5 / domain)
  const expectedIds = ["gojo", "sukuna", "toji", "iron_man", "luffy", "goku", "naruto", "spiderman", "awakened_sukuna"];
  for (const id of expectedIds) {
    const prof = fightersRegistry[id];
    assert.ok(prof, `Fighter ${id} missing in registry`);
    for (const sKey of ["slot1", "slot2", "slot3", "slot4"]) {
      assert.equal(prof.slots[sKey].enableFpvUltimate, false, `${id}.${sKey} must NOT allow FPV`);
    }
    assert.equal(prof.slots.domain.enableFpvUltimate, true, `${id}.domain MUST enable FPV`);
  }
  assert.ok(!fightersRegistry.iron_man.specialExecutors.unibeam.firstPersonUlt);
  assert.ok(!fightersRegistry.goku.specialExecutors.kamehameha.firstPersonUlt);

  // 3. Build mock Enemy (Toji) + Player (Gojo with split Head/Hair/Blindfold & Uniform meshes)
  const scene = new THREE.Scene();
  const threeCam = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 100);
  const camCtrl = new CameraController(threeCam, null);
  const uiLog = [];
  camCtrl.ultimateDirector.setEventHandler((evt, data) => uiLog.push({ evt, data }));

  const enemy = makeMockFighter("toji_atk", 0, -4, 0, 1000);
  enemy.characterId = "toji";
  enemy.isPlayer = false;
  enemy.bones = { Head: new THREE.Bone(), Chest: new THREE.Bone() };
  enemy.bones.Head.position.set(0, 1.56, 0);
  enemy.bones.Chest.position.set(0, 1.25, 0);
  enemy.model = new THREE.Group();
  const eHead = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)); eHead.name = "Toji_Head";
  const eTorso = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)); eTorso.name = "Toji_Compression_Shirt";
  enemy.model.add(eHead, eTorso, enemy.bones.Head, enemy.bones.Chest);
  enemy.root.add(enemy.model);

  const player = makeMockFighter("gojo_vic", 0, 3, Math.PI, 1000);
  player.characterId = "gojo";
  player.isPlayer = true;
  player.masked = true;
  player.bones = { Head: new THREE.Bone(), Chest: new THREE.Bone() };
  player.bones.Head.position.set(0, 1.55, 0);
  player.bones.Chest.position.set(0, 1.24, 0);
  player.model = new THREE.Group();
  const mHead = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)); mHead.name = "Gojo_Head";
  const mBlind = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)); mBlind.name = "Gojo_Blindfold";
  const mHairM = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)); mHairM.name = "Gojo_Hair_Masked";
  const mHairU = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)); mHairU.name = "Gojo_Hair_Unmasked"; mHairU.visible = false;
  const mUni = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1)); mUni.name = "Gojo_Uniform";
  player.model.add(mHead, mBlind, mHairM, mHairU, mUni, player.bones.Head, player.bones.Chest);
  player.root.add(player.model);
  player.root.updateMatrixWorld(true);
  enemy.root.updateMatrixWorld(true);

  // HARD GUARD: Calling trigger() with enableFpvUltimate !== true MUST immediately return false
  assert.equal(camCtrl.ultimateDirector.trigger({
    attacker: player,
    victim: enemy,
    player,
    enemy,
    abilityId: "purple",
    abilityConfig: fightersRegistry.gojo.slots.slot4,
  }), false);
  assert.equal(camCtrl.ultimateDirector.phase, "idle");

  // CASE A: Enemy Casts Ult -> Keeps Victim FPV (mounted on Player's Head)
  const startedA = camCtrl.ultimateDirector.trigger({
    attacker: enemy,
    victim: player,
    player,
    enemy,
    abilityId: "fury_cut",
    abilityConfig: fightersRegistry.toji.slots.domain,
    title: "FURY CUT: OMNIDIRECTIONAL BLITZ",
    choreographyMode: "blitz_hops",
    phase2Duration: 2.0,
  });
  assert.equal(startedA, true);
  assert.equal(camCtrl.ultimateDirector.mode, "victim_fpv");
  assert.equal(camCtrl.ultimateDirector.phase, "phase1_attacker");
  assert.equal(camCtrl.ultimateDirector.getTimeScale(), 0.15);

  camCtrl.update(0.25, player, enemy);
  camCtrl.update(0.25, player, enemy); // crosses 0.45s -> Phase 2 Victim FPV

  assert.equal(camCtrl.ultimateDirector.phase, "phase2_victim_fp");
  assert.equal(mHead.visible, false, "Player Head sub-mesh hidden in Victim FPV");
  assert.equal(mBlind.visible, false, "Player Blindfold hidden in Victim FPV");
  assert.equal(mHairM.visible, false, "Player Hair hidden in Victim FPV");
  assert.equal(mUni.visible, true, "Player Uniform stays visible");
  assert.equal(eHead.visible, true, "Enemy head NEVER hidden");

  const fovStartA = threeCam.fov;
  camCtrl.ultimateDirector.setTrackedProjectilePos({ x: 0, y: 1.55, z: 2.0 });
  camCtrl.update(0.15, player, enemy);
  assert.ok(threeCam.fov >= fovStartA && threeCam.fov <= 82.1, `Expected widened FOV in [55..82], got ${threeCam.fov}`);

  camCtrl.ultimateDirector.triggerImpact({ x: 0, y: 1.55, z: 2.2 }, 0xff1638);
  assert.equal(camCtrl.ultimateDirector.phase, "phase3_impact");
  assert.equal(uiLog.some((e) => e.evt === "phase3_impact" && e.data.hitStop === 0.09), true);
  camCtrl.update(0.30, player, enemy); // crosses 0.28s recoil -> Phase 4 recovery

  assert.equal(camCtrl.ultimateDirector.phase, "phase4_recovery");
  assert.equal(mHead.visible, true, "Player Head restored cleanly");
  assert.equal(mHairU.visible, false, "Gojo masked hair state preserved");
  camCtrl.update(0.40, player, enemy);
  assert.equal(camCtrl.ultimateDirector.phase, "idle");
  assert.ok(Math.abs(threeCam.fov - 54) < 0.05 && Math.abs(threeCam.near - 0.1) < 1e-4);

  // CASE B: Player Casts Ult -> Attacker FPV mounted ALWAYS in Player's own eyes watching Enemy get hit!
  uiLog.length = 0;
  const startedB = camCtrl.ultimateDirector.trigger({
    attacker: player,
    victim: enemy,
    player,
    enemy,
    abilityId: "unlimited_void",
    abilityConfig: fightersRegistry.gojo.slots.domain,
    title: "DOMAIN EXPANSION · UNLIMITED VOID",
    choreographyMode: "projectile_rush",
    phase2Duration: 1.65,
  });
  assert.equal(startedB, true);
  assert.equal(camCtrl.ultimateDirector.mode, "attacker_fpv");
  assert.equal(camCtrl.ultimateDirector.phase, "phase2_attacker_fp");
  assert.ok(Math.abs(threeCam.near - 0.05) < 1e-4, `Attacker FPV must set camera.near = 0.05, got ${threeCam.near}`);
  assert.equal(mHead.visible, false, "Only Player Head hidden to avoid skull clip");
  assert.equal(mUni.visible, true, "Player Torso/Arms/Uniform remain 100% VISIBLE");
  assert.equal(eHead.visible, true, "Enemy remains 100% VISIBLE (never swapped/hidden)");
  assert.equal(eTorso.visible, true);

  // Camera MUST stay at Player's Head (+0.14m fwd, +0.04m up) — NEVER near Enemy's head!
  const pHeadWorld = new THREE.Vector3();
  const eHeadWorld = new THREE.Vector3();
  player.bones.Head.getWorldPosition(pHeadWorld);
  enemy.bones.Head.getWorldPosition(eHeadWorld);
  assert.ok(threeCam.position.distanceTo(pHeadWorld) < 0.35, "Camera must mount to Player Head");
  assert.ok(threeCam.position.distanceTo(eHeadWorld) > 4.0, "Camera must NEVER swap into Enemy Head");

  // Launch FOV punch (55 -> 72) & forward aim toward Enemy Chest
  camCtrl.ultimateDirector.notifyAttackLaunch();
  camCtrl.update(0.32, player, enemy);
  assert.ok(threeCam.fov > 55 && threeCam.fov <= 72.1, `Expected Attacker FPV launch FOV in (55..72], got ${threeCam.fov}`);

  // Impact triggers 90ms hitstop and holds camera locked on Enemy for 0.45s
  camCtrl.ultimateDirector.triggerImpact({ x: 0, y: 1.25, z: -4 }, 0xc270ff);
  assert.equal(camCtrl.ultimateDirector.phase, "phase3_impact");
  assert.equal(camCtrl.ultimateDirector.phase3Dur, 0.45);
  assert.equal(uiLog.some((e) => e.evt === "phase3_impact" && e.data.hitStop === 0.09 && e.data.mode === "attacker_fpv"), true);
  camCtrl.update(0.30, player, enemy);
  assert.equal(camCtrl.ultimateDirector.phase, "phase3_impact", "Still holding on staggering Enemy before 0.45s elapses");
  camCtrl.update(0.20, player, enemy);
  assert.equal(camCtrl.ultimateDirector.phase, "phase4_recovery");
  camCtrl.update(0.40, player, enemy);
  assert.equal(camCtrl.ultimateDirector.phase, "idle");
  assert.equal(mHead.visible, true);
  assert.ok(Math.abs(threeCam.near - 0.1) < 1e-4, "camera.near restored cleanly to 0.1");

  // 4. CombatController integration: Skills 1-4 NEVER enter FPV, Player & AI Ultimates obey strict rules + KO reset
  const cinEvents = [];
  const noop = () => {};
  const mockHud = {
    update: noop, showCountdown: noop, hideResult: noop, showResult: noop,
    setPracticeModeUI: noop, syncCharacterTheme: noop, spawnWorldPopup: noop,
    triggerScreenFlash: noop, syncPowerUps: noop, showSpecialFocusBanner: noop,
    showContinue: noop, updateContinueTimer: noop, hideContinue: noop,
    setCinematicUltState: (s) => cinEvents.push({ type: "hudState", ...s }),
    triggerCinematicImpactOverlay: (c) => cinEvents.push({ type: "impactFx", c }),
  };
  const mockVfx = {
    update: noop, clearAbilityVisuals: noop, syncPowerUps: noop, spawnRing: noop,
    spawnHitBurst: noop, spawnAfterimage: noop, removeAbilityVisual: noop,
    updateBladeRibbon: noop, spawnSpecialAuraBurst: noop, spawnHollowPurpleOrb: noop,
    updateHollowPurpleOrb: noop, spawnFurySlashLine: noop, spawnSlashArc: noop,
    spawnFugaOrb: noop, updateFugaOrb: noop, spawnFugaDetonation: noop,
  };
  const mockArena = {
    update: noop, setArenaTheme: noop, setPracticeMode: noop, setDomainActive: noop,
    clampFighterPosition: noop, dummies: [], pillars: [],
  };
  const mockAudio = {
    playCountdown: noop, playKO: noop, playPowerUp: noop, playBlock: noop, playHit: noop,
    playPurplePrep: noop, playPurpleLaunch: noop, playDomainIntro: noop, playDomainEnd: noop,
    playFugaPrep: noop, playFugaBoom: noop, playMultiverseCallout: noop, playTojiFuryWindup: noop,
  };

  const ctrl = new CombatController({
    scene,
    arena: mockArena,
    cameraController: camCtrl,
    vfxManager: mockVfx,
    audioManager: mockAudio,
    inputManager: new CombatInputManager(),
    hud: mockHud,
    networkClient: { on: noop, isConnected: () => false, emitCombatEvent: noop },
  });
  ctrl.setFighters(player, enemy, false);
  ctrl.startMatch("normal");
  ctrl.matchPhase = "fighting";

  // Regular Skill 4 (Hollow Purple / Fuga) MUST NEVER trigger FPV
  player.energy.ce = 100;
  ctrl.abilities.activateAbility("purple", player);
  assert.equal(camCtrl.ultimateDirector.isActive(), false, "Gojo Slot 4 Hollow Purple must NOT trigger FPV");
  enemy.energy.ce = 100;
  ctrl.abilities.activateAbility("fuga", enemy);
  assert.equal(camCtrl.ultimateDirector.isActive(), false, "Sukuna Slot 4 Fuga must NOT trigger FPV");

  // Player Slot 5 Domain Expansion (Unlimited Void) MUST enter Attacker FPV
  player.energy.domainCharge = 100;
  player.castLockTimer = 0;
  ctrl.domain.activate("unlimited_void", player);
  assert.equal(camCtrl.ultimateDirector.phase, "phase2_attacker_fp");
  assert.equal(camCtrl.ultimateDirector.mode, "attacker_fpv");

  // Fatal KO mid-Ult accelerates to impact & cleans up cleanly on Round End via resetCameraState()
  enemy.health.applyDamage(1500);
  for (let i = 0; i < 14; i++) ctrl.update(0.1);
  assert.equal(mHead.visible, true, "Player Head restored after KO mid-Ult");
  assert.ok(Math.abs(threeCam.near - 0.1) < 1e-4, "Near plane restored after KO mid-Ult");
  assert.equal(camCtrl.ultimateDirector.phase, "idle");

  // Enemy Slot 5 Fury Cut enters Victim FPV on Player
  ctrl.startMatch("normal");
  ctrl.matchPhase = "fighting";
  enemy.energy.domainCharge = 100;
  ctrl.abilities.activateAbility("fury_cut", enemy);
  assert.equal(camCtrl.ultimateDirector.mode, "victim_fpv");
  assert.equal(camCtrl.ultimateDirector.phase, "phase1_attacker");
  camCtrl.ultimateDirector.resetCameraState();
  assert.equal(mHead.visible, true);

  // Disabled camera-animations toggle skips FPV Ult, Special focus sweeps, and Domain intro sweeps cleanly
  camCtrl.setCinematicAnimationsEnabled(false);
  assert.equal(camCtrl.cinematicAnimationsEnabled, false);
  camCtrl.focusOnCaster(player, 0.72, 2.85, 1.15, false);
  assert.equal(camCtrl.focusTarget, null, "Combat focus sweep suppressed when disabled");
  camCtrl.setCinematicMode("domain_intro", player);
  assert.equal(camCtrl.cinematicMode, "none", "Domain intro camera sweep suppressed when disabled");
  // Menu showcase framing remains active even when combat camera animations are disabled
  camCtrl.focusOnCaster(player, 999, 2.95, 0.45, true);
  assert.equal(camCtrl.focusTarget, player, "Menu showcase focus remains allowed when combat animations disabled");
  camCtrl.clearFocus();

  ctrl.startMatch("normal");
  ctrl.matchPhase = "fighting";
  enemy.energy.domainCharge = 100;
  ctrl.abilities.activateAbility("fury_cut", enemy);
  assert.equal(camCtrl.ultimateDirector.isActive(), false, "FPV Ult suppressed when disabled");

  // Re-enabling camera animations restores focus sweeps, domain intro sweeps, and FPV Ultimates
  camCtrl.setCinematicAnimationsEnabled(true);
  assert.equal(camCtrl.cinematicAnimationsEnabled, true);
  camCtrl.focusOnCaster(player, 0.72, 2.85, 1.15, false);
  assert.equal(camCtrl.focusTarget, player, "Combat focus sweep restored when enabled");
  camCtrl.clearFocus();
  camCtrl.setCinematicMode("domain_intro", player);
  assert.equal(camCtrl.cinematicMode, "domain_intro", "Domain intro camera sweep restored when enabled");
  camCtrl.setCinematicMode("none");
});

test("AdaptiveCombatAI: Post-Hit Recovery Stress Test, Watchdog, Combo-Breaker, PlayerBehaviorProfiler & Stage 1-8 Scaling", () => {
  // 1. Progressive Stage 1 vs Stage 8 Scaling Verification
  const s1 = getLevelById("level_1");
  const s8 = getLevelById("level_8");
  const p1 = getDifficultyProfile(s1);
  const p8 = getDifficultyProfile(s8);
  assert.equal(p1.reactionDelaySec, 0.38);
  assert.equal(p1.blockChance, 0.20);
  assert.equal(p1.dodgeChance, 0.15);
  assert.equal(p1.maxComboChain, 2);
  assert.equal(s1.enemyHp, 1000);
  assert.equal(s1.enemyDamageMult, 0.90);

  assert.equal(p8.reactionDelaySec, 0.095);
  assert.equal(p8.blockChance, 0.76);
  assert.equal(p8.dodgeChance, 0.70);
  assert.equal(p8.maxComboChain, 5);
  assert.equal(s8.enemyHp, 2000);
  assert.equal(s8.enemyDamageMult, 1.40);
  assert.equal(s8.enemyCeRegenMult, 1.60);
  assert.equal(p8.hasPhase2Enrage, true);

  // 2. Hit AI 5 times consecutively in live CombatController & verify deterministic recovery + counter-attack
  const noop = () => {};
  const mockHud = {
    update: noop, showCountdown: noop, hideResult: noop, showResult: noop,
    setPracticeModeUI: noop, syncCharacterTheme: noop, spawnWorldPopup: noop,
    triggerScreenFlash: noop, syncPowerUps: noop, showSpecialFocusBanner: noop,
    showContinue: noop, updateContinueTimer: noop, hideContinue: noop,
  };
  const mockVfx = {
    update: noop, clearAbilityVisuals: noop, syncPowerUps: noop, spawnRing: noop,
    spawnHitBurst: noop, spawnAfterimage: noop, removeAbilityVisual: noop,
    updateBladeRibbon: noop, spawnSlashArc: noop,
  };
  const mockArena = {
    update: noop, setArenaTheme: noop, setPracticeMode: noop, setDomainActive: noop,
    clampFighterPosition: noop, dummies: [], pillars: [],
  };
  const mockAudio = {
    playCountdown: noop, playKO: noop, playPowerUp: noop, playBlock: noop, playHit: noop, playSwing: noop, playDodge: noop,
  };

  const ctrl = new CombatController({
    scene: {},
    arena: mockArena,
    cameraController: { lockOn: true, yaw: 0, toggleLockOn: () => true, resetBehindPlayer: noop, focusOnCaster: noop, addShake: noop, setCinematicMode: noop, update: noop, camera: new THREE.PerspectiveCamera() },
    vfxManager: mockVfx,
    audioManager: mockAudio,
    inputManager: new CombatInputManager(),
    hud: mockHud,
  });

  const player = makeMockFighter("player", 0, 1.2, Math.PI, 1000);
  const enemy = makeMockFighter("enemy", 0, 0, 0, 2000);
  enemy.characterId = "toji";
  enemy.moveSetKey = "toji";
  ctrl.setFighters(player, enemy, false);
  ctrl.ai = new AdaptiveCombatAI("stage_5", () => 0.15);
  ctrl.startMatch(getLevelById("level_5"));
  ctrl.matchPhase = "fighting";
  ctrl.countdownTimer = 0;

  // Hit enemy cleanly 5 times via real CombatController._resolveHitOutcome & verify state transitions + recovery!
  const observedStates = new Set();
  for (let h = 0; h < 5; h++) {
    player.pos.set(0, 0, 1.1);
    enemy.pos.set(0, 0, 0);
    enemy.isBlocking = false;
    enemy.invincibleTimer = 0;
    ctrl._resolveHitOutcome(player, enemy, MOVE_DEFS.JAB, { x: 0, y: 1.2, z: 0 }, "clean");
    ctrl.update(0.05);
    observedStates.add(ctrl.ai.state);
  }
  assert.ok(observedStates.has(AI_STATES.HITSTUN) || ctrl.ai.comboBreakerCooldown > 0, "Enemy entered HITSTUN or triggered Combo-Breaker");

  // Step forward 1.5s without player attacking -> Enemy MUST recover cleanly and attack/move back!
  let unlockedFromHitstun = false;
  let enemyFoughtBack = false;
  for (let step = 0; step < 30; step++) {
    ctrl.hitStopTimer = 0;
    ctrl.update(0.05);
    observedStates.add(ctrl.ai.state);
    if (!ctrl.ai.isBusy && !ctrl.ai.actionLocked && ctrl.ai.state !== AI_STATES.HITSTUN && ctrl.ai.state !== AI_STATES.KNOCKDOWN) {
      unlockedFromHitstun = true;
    }
    if (
      ctrl.ai.state === AI_STATES.PRESSURE_COMBO ||
      ctrl.ai.state === AI_STATES.APPROACH ||
      ctrl.ai.state === AI_STATES.COUNTERATTACK ||
      ctrl.ai.state === AI_STATES.ZONE_SPECIAL ||
      enemy.currentMove ||
      enemy.currentCast
    ) {
      enemyFoughtBack = true;
    }
  }
  assert.equal(unlockedFromHitstun, true, `Expected AI to unlock from hitstun cleanly; history=${ctrl.ai.stateHistory.join("->")}`);
  assert.equal(enemyFoughtBack, true, `Expected AI to recover from 5 hits and resume offense; history=${ctrl.ai.stateHistory.join("->")}`);

  // Let any active attack/cast/ultimate wind down cleanly, confirming no permanent lock remains
  player.pos.set(0, 0, 9.5);
  let settledCleanly = false;
  for (let settle = 0; settle < 90; settle++) {
    ctrl.hitStopTimer = 0;
    ctrl.update(0.05);
    if (enemy.stunTimer <= 0 && !enemy.currentMove && enemy.castLockTimer <= 0 && !ctrl.ai.isBusy && !ctrl.ai.actionLocked) {
      settledCleanly = true;
      break;
    }
  }
  assert.equal(settledCleanly, true, "AI must return cleanly to unlocked neutral/approach after active move ends");

  // 3. State Watchdog Failsafe recovers stuck physical stun > 2.5s cleanly
  const wdAi = new AdaptiveCombatAI("normal");
  const wdEnemy = makeMockFighter("enemy", 0, -2, 0, 1000);
  const wdPlayer = makeMockFighter("player", 0, 2, Math.PI, 1000);
  wdEnemy.stunTimer = 99; // Simulate frozen external stun bug
  wdAi.update(0.1, wdEnemy, wdPlayer);
  assert.equal(wdAi.state, AI_STATES.HITSTUN);
  for (let s = 0; s < 30 && wdAi.watchdogResets === 0; s++) {
    wdEnemy.stunTimer = 99; // Keep frozen across ticks until watchdog (>2.5s) steps in
    wdAi.update(0.1, wdEnemy, wdPlayer);
  }
  assert.ok(wdAi.watchdogResets >= 1, "Watchdog must trip after >2.5s locked in HITSTUN");
  assert.equal(wdEnemy.stunTimer, 0, "Watchdog must clear frozen stunTimer");
  assert.notEqual(wdAi.state, AI_STATES.HITSTUN);

  // 4. PlayerBehaviorProfiler adapts dynamically to spam (>45%), turtling (>1.4s), & Round Momentum
  const prof = new PlayerBehaviorProfiler();
  for (let i = 0; i < 6; i++) prof.recordPlayerAction("light", "Punch_Jab");
  const spamW = prof.getWeights(1.0, 1.4, 2.2);
  assert.equal(spamW.spamDetected, true);
  assert.equal(spamW.spammedActionId, "Punch_Jab");
  assert.ok(spamW.spamDefenseBonus >= 0.34, `Expected +35% anti-spam bonus, got ${spamW.spamDefenseBonus}`);

  // Holding block >1.4s triggers turtling detection and elevates guard-break / flank-dash weights
  prof.tick(0.8, { isBlocking: true }, null, 1.4);
  assert.equal(prof.getWeights(1.0, 1.4, 2.2).isTurtling, false);
  prof.tick(0.75, { isBlocking: true }, null, 1.4);
  const turtleW = prof.getWeights(1.0, 1.4, 2.2);
  assert.equal(turtleW.isTurtling, true);
  assert.ok(turtleW.guardBreakWeight >= 0.54, `Expected guardBreakWeight >= 0.54, got ${turtleW.guardBreakWeight}`);
  assert.ok(turtleW.flankDashWeight >= 0.47, `Expected flankDashWeight >= 0.47, got ${turtleW.flankDashWeight}`);

  // Round 1 dominant win (>65% HP) tightens reaction delay by 20% and unlocks combo tier
  prof.recordRoundResult({ playerWonRound: true, playerHpRatio: 0.78, maxComboStreak: 6 });
  const momW = prof.getWeights(1.0, 1.4, 2.2);
  assert.equal(momW.momentumTightened, true);
  assert.equal(momW.reactionMult, 0.80);
  assert.equal(momW.extraComboTier, 1);

  // Zoner vs Rushdown Archetype check
  assert.equal(getFighterAiConfig("iron_man").archetype, "zoner");
  assert.equal(getFighterAiConfig("toji").archetype, "rushdown");
  assert.equal(getFighterAiConfig("sukuna").archetype, "all_rounder");
});

test("WebGL Perf & Memory Pass: 2-Light Pool, InstancedMesh VFX, Strict Disposal, Shader Prewarm & Quality Caps", async () => {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera();
  const engine = new SpecialPowerEngine(scene, null, null);
  const vfx = new VFXManager(scene);

  const countPointLights = () => {
    let n = 0;
    scene.traverse((o) => {
      if (o.isPointLight) n += 1;
    });
    return n;
  };
  assert.equal(countPointLights(), 2, "Scene must keep strictly 2 permanent pooled PointLights");
  assert.equal(engine.vfx.lightPool.length, 2);
  assert.equal(vfx._instSparks.isInstancedMesh, true);
  assert.equal(vfx._instFlyHeads.isInstancedMesh, true);
  assert.equal(vfx._instSparks.castShadow, false);
  assert.equal(vfx._instFlyHeads.castShadow, false);

  const f1 = makeMockFighter("p1", 0, 0, 0, 1000);
  const f2 = makeMockFighter("p2", 0, 4, Math.PI, 1000);
  engine.vfx.spawnChargingOrb({ owner: f1, duration: 0.4 });
  engine.vfx.spawnEnergyBeam({ owner: f1, target: f2, duration: 0.5, groundDustRings: true });
  engine.vfx.spawnAttachedRasengan({ owner: f1, duration: 0.5 });
  engine.vfx.spawnRubberBandStormUlt({ owner: f1, target: f2, duration: 1.5 });
  vfx.spawnHitBurst({ x: 0, y: 1, z: 0 }, 0x45e8ff, 1.5);
  vfx.spawnFlyHeadSwarm("fh_test", { x: 0, y: 1, z: 2 }, 2.0);
  engine.update(0.05);
  vfx.update(0.05);

  assert.equal(countPointLights(), 2, "No extra PointLights may ever be spawned during specials/ultimates");
  assert.ok(vfx._instSparks.count >= 4, "Hit sparks must batch into _instSparks");
  assert.equal(vfx._instFlyHeads.count, 24, "Fly Head Swarm must batch 24 flies into 1 InstancedMesh");
  assert.ok(engine.vfx._instRubberArms.count > 0, "Luffy storm arms must batch into InstancedMesh");
  assert.ok(engine.vfx._instRubberSpheres.count > 0, "Luffy storm fists/joints must batch into InstancedMesh");

  let compiledCalls = 0;
  const mockRenderer = { compileAsync: async () => { compiledCalls += 1; } };
  await engine.prewarm(mockRenderer, scene, cam);
  await vfx.prewarm(mockRenderer, scene, cam);
  assert.equal(compiledCalls, 2);

  engine.resetAll();
  vfx.clearAbilityVisuals();
  assert.equal(vfx._instSparks.count, 0);
  assert.equal(vfx._instFlyHeads.count, 0);
  assert.equal(engine.vfx.lightPool[0].light.intensity, 0);
  assert.equal(engine.vfx.lightPool[1].light.intensity, 0);

  // Strict WebGL disposal + asset resource audit
  const tex = new THREE.Texture();
  tex.image = { width: 2048, height: 1024 };
  let texDisposed = 0;
  let geoDisposed = 0;
  let matDisposed = 0;
  const origTexDisp = tex.dispose.bind(tex);
  tex.dispose = () => { texDisposed += 1; origTexDisp(); };

  const geo = new THREE.BoxGeometry(1, 1, 1);
  const origGeoDisp = geo.dispose.bind(geo);
  geo.dispose = () => { geoDisposed += 1; origGeoDisp(); };

  const mat = new THREE.MeshStandardMaterial({ map: tex });
  const origMatDisp = mat.dispose.bind(mat);
  mat.dispose = () => { matDisposed += 1; origMatDisp(); };

  const mesh = new THREE.Mesh(geo, mat);
  const fakeGltf = { scene: new THREE.Group() };
  fakeGltf.scene.add(mesh);
  prepareGltfAssetResources(fakeGltf, "audit_test");
  assert.equal(fakeGltf.__assetAudit.oversizedTextures.length, 1);
  assert.ok(geo.boundingSphere.radius >= 3.2);

  // Instance clone cleanup keeps shared GLTF assets intact until LRU eviction
  const cloneGroup = new THREE.Group();
  const instMesh = new THREE.Mesh(geo, mat);
  cloneGroup.add(instMesh);
  disposeObject3D(cloneGroup, { keepSharedAssets: true });
  assert.equal(geoDisposed, 0);
  assert.equal(texDisposed, 0);

  // LRU eviction frees every owned geometry, material & texture
  disposeGltfAsset(fakeGltf);
  assert.equal(geoDisposed, 1);
  assert.equal(matDisposed, 1);
  assert.equal(texDisposed, 1);

  assert.equal(QUALITY_PROFILES.low.shadowType, "basic");
  assert.equal(QUALITY_PROFILES.medium.shadowType, "pcf");
  assert.equal(QUALITY_PROFILES.high.shadowType, "pcf_soft");
});

test("Expanded Punch/Kick Multi-Branch Combos, Character Kicks & Clean HUD Settings Defaults", () => {
  // 1. Character kick styles map cleanly onto KICK_LOW & KICK_ROUNDHOUSE (not undefined KICK_1/2)
  assert.equal(getMoveTable("luffy").KICK_LOW.label, "GUM-GUM WHIP");
  assert.equal(getMoveTable("luffy").KICK_ROUNDHOUSE.label, "AXE KICK");
  assert.equal(getMoveTable("goku").KICK_ROUNDHOUSE.label, "DRAGON KICK");
  assert.equal(getMoveTable("toji").KICK_ROUNDHOUSE.bypassInfinity, true);

  // 2. 4-hit Punch->Punch->Punch->Kick Cyclone finisher & Switch-Hit Mixup chains
  const combo = new ComboSystem();
  const c1 = combo.resolveRequestedMove("p1", "punch", { currentMove: null, isAirborne: false, isDashing: false, isBlocking: false, styleKey: "luffy" });
  const c2 = combo.resolveRequestedMove("p1", "punch", { currentMove: c1, moveElapsed: c1.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false, styleKey: "luffy" });
  const c3 = combo.resolveRequestedMove("p1", "punch", { currentMove: c2, moveElapsed: c2.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false, styleKey: "luffy" });
  const c4 = combo.resolveRequestedMove("p1", "kick", { currentMove: c3, moveElapsed: c3.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false, styleKey: "luffy" });
  assert.equal(c3.id, "HEAVY_FINISH");
  assert.equal(c4.id, "CYCLONE_KICK");

  for (const mv of [c1, c2, c3, c4]) {
    var lastReg = combo.registerHit("p1", "p2", mv.id, mv.damage, false, "luffy");
  }
  assert.equal(lastReg.comboCount, 4);
  assert.equal(lastReg.routeTitle, "GUM-GUM TORNADO STORM!");

  // 3. Switch-hit Punch -> Kick -> Punch -> Kick weave & Block+Kick Low Sweep & 3-hit Aerial Juggle
  const k1 = combo.resolveRequestedMove("p1", "kick", { currentMove: c1, moveElapsed: c1.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false });
  assert.equal(k1.id, "KICK_LOW");
  const pFollow = combo.resolveRequestedMove("p1", "punch", { currentMove: k1, moveElapsed: k1.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false });
  assert.equal(pFollow.id, "CROSS");

  const sweep = combo.resolveRequestedMove("p1", "kick", { currentMove: null, isAirborne: false, isDashing: false, isBlocking: true });
  assert.equal(sweep.id, "SWEEP_TRIP");
  assert.equal(sweep.causesKnockdown, true);

  const air1 = combo.resolveRequestedMove("p1", "punch", { currentMove: null, isAirborne: true, isDashing: false, isBlocking: false });
  const air2 = combo.resolveRequestedMove("p1", "punch", { currentMove: air1, moveElapsed: air1.startup + 0.05, hasHitThisSwing: true, isAirborne: true, isDashing: false, isBlocking: false });
  const air3 = combo.resolveRequestedMove("p1", "kick", { currentMove: air2, moveElapsed: air2.startup + 0.05, hasHitThisSwing: true, isAirborne: true, isDashing: false, isBlocking: false });
  assert.equal(air1.id, "AIR_PUNCH");
  assert.equal(air2.id, "AIR_CROSS");
  assert.equal(air3.id, "AIR_KICK");

  // 4. Clean HUD SettingsStore defaults (FPS off by default, HUD scale 1.0, opacity 0.9, joystick enabled)
  const store = new SettingsStore();
  assert.equal(store.get("showFpsMeter"), false);
  assert.equal(store.get("hudScale"), 1.0);
  assert.equal(store.get("hudOpacity"), 0.9);
  assert.equal(store.get("hudShowJoystick"), true);

  // 5. Character Select outfits, archetypes & non-ladder result guard
  assert.equal(getFighterArchetypeLabel("luffy"), "RUSHDOWN / MELEE");
  assert.equal(getFighterArchetypeLabel("gojo"), "ZONER / MID-RANGE");
  const gojoOutfits = getFighterOutfits("gojo");
  assert.ok(gojoOutfits.length >= 2);
  assert.equal(gojoOutfits[0].masked, true);
  assert.equal(gojoOutfits[1].masked, false);
  assert.ok(getFighterOutfits("luffy").length >= 2);

  const progAfterCustom = saveLevelResult("custom_select", true, 0.9);
  assert.equal(progAfterCustom.custom_select, undefined);
});

test("Kratos Character Integration: Unlocked Registry, Leviathan Axe Moveset, Throw-Recall Boomerang & 1-FPV-Ult Contract", () => {
  // 1. Registry, unlock status, portrait & GLB existence + strict 1-FPV-Ult contract
  const prof = getCharacterProfile("kratos");
  assert.equal(prof.id, "kratos");
  assert.equal(prof.universe, "GOD OF WAR");
  assert.equal(isFighterUnlocked("kratos"), true);
  assert.ok(getFightersByUniverse("GOD OF WAR").some((f) => f.id === "kratos"));
  assert.equal(prof.firstPersonUltConfig?.targetSocket, "Axe_BladeTip");
  assert.equal(prof.slots.slot1.enableFpvUltimate, false);
  assert.equal(prof.slots.slot2.enableFpvUltimate, false);
  assert.equal(prof.slots.slot3.enableFpvUltimate, false);
  assert.equal(prof.slots.slot4.enableFpvUltimate, false);
  assert.equal(prof.slots.domain.enableFpvUltimate, true);
  assert.equal(prof.slots.domain.domainId, "wrath_of_sparta");

  const glbFullPath = path.resolve("d:/Animations/jjk_game/web/assets/kratos_game.glb");
  const portraitFullPath = path.resolve("d:/Animations/jjk_game/web/assets/ui/portrait_kratos.jpg");
  assert.ok(fs.existsSync(glbFullPath), "kratos_game.glb should exist on disk");
  assert.ok(fs.existsSync(portraitFullPath), "portrait_kratos.jpg should exist on disk");

  // 2. Moveset & Named Combo Routes
  const kMoves = getMoveTable("kratos");
  assert.equal(kMoves.JAB.anim, "Axe_Light_Cut");
  assert.equal(kMoves.JAB.isWeapon, true);
  assert.equal(kMoves.CROSS.anim, "Axe_Backhand");
  assert.equal(kMoves.HEAVY_FINISH.anim, "Axe_Overhead_Slam");

  const combo = new ComboSystem();
  const km1 = combo.resolveRequestedMove("k1", "punch", { currentMove: null, isAirborne: false, isDashing: false, isBlocking: false, styleKey: "kratos" });
  const km2 = combo.resolveRequestedMove("k1", "punch", { currentMove: km1, moveElapsed: km1.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false, styleKey: "kratos" });
  const km3 = combo.resolveRequestedMove("k1", "punch", { currentMove: km2, moveElapsed: km2.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false, styleKey: "kratos" });
  const km4 = combo.resolveRequestedMove("k1", "kick", { currentMove: km3, moveElapsed: km3.startup + 0.05, hasHitThisSwing: true, isAirborne: false, isDashing: false, isBlocking: false, styleKey: "kratos" });
  let kReg = null;
  for (const mv of [km1, km2, km3, km4]) {
    kReg = combo.registerHit("k1", "opp1", mv.id, mv.damage, false, "kratos");
  }
  assert.equal(kReg.routeTitle, "CYCLONE OF SPARTA!");

  // 3. Leviathan Axe Throw -> Hit -> Hand Recall -> Weapon Visibility Restore
  let weaponHiddenState = false;
  const kratosMock = {
    id: "kratos_p1",
    pos: { x: 0, y: 0, z: 0 },
    yaw: 0,
    health: new HealthSystem(1120),
    energy: new CursedEnergySystem({ maxCe: 100, startCe: 100, startDomain: 100 }),
    castLockTimer: 0,
    currentCast: "",
    invincibleTimer: 0,
    setWeaponHidden(hidden) { weaponHiddenState = !!hidden; },
    getSocketWorldPos(name) {
      return { x: 0.25, y: 1.25, z: 0.35 };
    },
  };
  const oppMock = {
    id: "opp_p2",
    pos: { x: 0, y: 0, z: 4.0 },
    yaw: Math.PI,
    isBlocking: false,
    isInvincible: false,
    slowTimer: 0,
    radius: 0.55,
    health: new HealthSystem(1000),
    isDodging: false,
  };
  const hitDetect = new HitDetectionSystem();
  const abSys = new AbilitySystem();
  const events = [];
  abSys.setListener((type, payload) => events.push({ type, phase: payload?.phase, abilityId: payload?.abilityId }));

  const resThrow = abSys.activateAbility("leviathan_throw", kratosMock);
  assert.equal(resThrow.ok, true);
  assert.equal(weaponHiddenState, false);

  let hits = 0;
  for (let s = 0; s < 40; s++) {
    abSys.tick(0.05, [kratosMock, oppMock], hitDetect, (_c, victim, move) => {
      hits += 1;
      victim.health.applyDamage(move.damage, { allowZeroFloor: true });
    });
  }
  assert.ok(hits >= 1, "Leviathan Throw must hit enemy along path");
  assert.ok(oppMock.slowTimer >= 2.0, "Leviathan Throw applies frost slow");
  assert.equal(weaponHiddenState, false, "Leviathan Axe returns to hand cleanly");
  assert.equal(abSys.activeEntities.length, 0, "Boomerang entity cleans up after hand recall");
  assert.ok(events.some((e) => e.phase === "axe_launch"));
  assert.ok(events.some((e) => e.phase === "axe_caught"));

  // 4. Regression guard: charging orb instanced sparks & missile/steam puffs stay compact (no giant 2m white spheres!)
  const peScene = new THREE.Scene();
  const peEngine = new SpecialPowerEngine(peScene, null, null);
  const orbMock = {
    id: "kratos_orb",
    pos: { x: 0, y: 0, z: 0 },
    yaw: 0,
    health: { isDead: () => false },
    bones: {},
    getForward: () => new THREE.Vector3(0, 0, 1),
  };
  peEngine.vfx.spawnChargingOrb({ owner: orbMock, radius: 0.28, duration: 0.4 });
  peEngine.update(0.05);
  assert.equal(peEngine.vfx._instSparks.count, 8);
  const tmpM = new THREE.Matrix4();
  const tmpP = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const tmpS = new THREE.Vector3();
  for (let idx = 0; idx < peEngine.vfx._instSparks.count; idx++) {
    peEngine.vfx._instSparks.getMatrixAt(idx, tmpM);
    tmpM.decompose(tmpP, tmpQ, tmpS);
    assert.ok(tmpS.x <= 0.12 && tmpS.y <= 0.12, `Charging orb spark radius ${tmpS.x} must stay <= 0.12m`);
  }
});

test("Polish Upgrades: Ghost HP Hold, Camera Impact Punch, AI Evasion Cooldown & Bespoke Stage Art", () => {
  // 1. HealthSystem holds ghost damage trail for 280ms before smoothly decaying
  const hs = new HealthSystem(1000);
  hs.applyDamage(200);
  assert.equal(hs.hp, 800);
  hs.tick(0.15);
  assert.equal(hs.trailHp, 1000);
  hs.tick(0.25);
  assert.ok(hs.trailHp < 1000 && hs.trailHp >= 800);

  // 2. CameraController impact punch applies offset and decays cleanly via spring damping
  const cam = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 120);
  const camCtrl = new CameraController(cam, null);
  camCtrl.addImpactPunch(1, 0, 0.25);
  assert.ok(camCtrl._punchOffset.x > 0.2);
  camCtrl._punchOffset.multiplyScalar(Math.exp(-16.0 * 0.2));
  assert.ok(camCtrl._punchOffset.x < 0.02);

  // 3. Adaptive AI evasionCooldown initializes & counts down cleanly
  const ai = new AdaptiveCombatAI("normal", () => 0.1);
  assert.equal(ai.evasionCooldown, 0);
  ai.evasionCooldown = 1.05;
  ai.profiler.elapsedSec = 1.0;
  ai.profiler.recordPlayerAction("special", "leviathan_throw");
  assert.equal(ai.profiler.actions.at(-1).actionId, "leviathan_throw");

  // 4. Bespoke Gemini stage thumbnails exist on disk and are wired in LevelCatalog
  assert.ok(fs.existsSync(path.resolve("d:/Animations/jjk_game/web/assets/ui/stage_stark_rooftop.jpg")));
  assert.ok(fs.existsSync(path.resolve("d:/Animations/jjk_game/web/assets/ui/stage_metropolis_skyline.jpg")));
  const lvl3 = getLevelById("level_3");
  const lvl4 = getLevelById("level_4");
  assert.equal(lvl3.thumbnail, "./assets/ui/stage_stark_rooftop.jpg");
  assert.equal(lvl4.thumbnail, "./assets/ui/stage_metropolis_skyline.jpg");
});

test("Combat mechanics upgrade: Mutual Clash, Guard Crush, Dash-Cancel Gate, Juggle/Wall-Bounce, Theme Props & Portraits", () => {
  const makeMockFighter = (id, x, yaw) => ({
    id,
    characterId: id,
    isPlayer: id === "gojo",
    pos: new THREE.Vector3(x, 0, 0),
    vel: new THREE.Vector3(0, 0, 0),
    yaw,
    isBlocking: false,
    blockHeldElapsed: 0,
    guardIntegrity: 100,
    maxGuard: 100,
    guardCrushCooldown: 0,
    hitJitterTimer: 0,
    invincibleTimer: 0,
    stunTimer: 0,
    hasHitThisSwing: false,
    currentMove: null,
    moveElapsed: 0,
    movePhase: "idle",
    health: new HealthSystem(1000),
    energy: new CursedEnergySystem({ startCe: 60 }),
    getBoneWorldPos: () => new THREE.Vector3(x, 1.1, 0),
  });

  const events = [];
  const mockCtrl = {
    player: makeMockFighter("gojo", -0.6, Math.PI / 2),
    enemy: makeMockFighter("kratos", 0.6, -Math.PI / 2),
    hitStopTimer: 0,
    audio: {
      playClash: () => events.push("audio_clash"),
      playGuardCrush: () => events.push("audio_guard_crush"),
      playBlock: () => events.push("audio_block"),
    },
    vfx: {
      spawnHitBurst: () => events.push("vfx_burst"),
      spawnRing: () => events.push("vfx_ring"),
    },
    cam: {
      camera: new THREE.PerspectiveCamera(),
      addShake: () => events.push("cam_shake"),
      addImpactPunch: () => events.push("cam_punch"),
    },
    hud: {
      spawnWorldPopup: (_cam, _pos, text) => events.push(`popup:${text}`),
    },
    ai: {},
    stats: { perfectCount: 0, damageDealt: 0, maxCombo: 0 },
    p2Stats: { perfectCount: 0, damageDealt: 0, maxCombo: 0 },
    _netEmit: () => {},
  };

  // 1. Mutual Strike / Weapon Clash (equal priority active phase)
  const strikeA = { id: "JAB_1", category: "light", damage: 25, reach: 2.3, halfAngleRad: 1.1, startup: 0.08, active: 0.14, recovery: 0.16 };
  const strikeB = { id: "AXE_1", category: "light", damage: 28, reach: 2.3, halfAngleRad: 1.1, startup: 0.08, active: 0.14, recovery: 0.16 };
  mockCtrl.player.currentMove = strikeA;
  mockCtrl.player.moveElapsed = 0.12;
  mockCtrl.enemy.currentMove = strikeB;
  mockCtrl.enemy.moveElapsed = 0.12;
  const clashed = CombatController.prototype._checkSimultaneousMeleeClash.call(mockCtrl, mockCtrl.player, mockCtrl.enemy);
  assert.equal(clashed, true);
  assert.equal(mockCtrl.player.currentMove, null);
  assert.equal(mockCtrl.enemy.currentMove, null);
  assert.ok(mockCtrl.player.vel.x < -3.0 && mockCtrl.enemy.vel.x > 3.0);
  assert.ok(events.includes("audio_clash"));
  assert.ok(events.includes("popup:CLASH!!"));

  // Guard-break priority overpowers light attack instead of clashing
  mockCtrl.player.hasHitThisSwing = false;
  mockCtrl.enemy.hasHitThisSwing = false;
  mockCtrl.player.currentMove = strikeA;
  mockCtrl.player.moveElapsed = 0.12;
  mockCtrl.enemy.currentMove = { ...strikeB, category: "heavy", guardBreak: true };
  mockCtrl.enemy.moveElapsed = 0.12;
  const gbClash = CombatController.prototype._checkSimultaneousMeleeClash.call(mockCtrl, mockCtrl.player, mockCtrl.enemy);
  assert.equal(gbClash, false);
  assert.equal(mockCtrl.player.hasHitThisSwing, true);
  assert.equal(mockCtrl.enemy.hasHitThisSwing, false);

  // 2. Guard Integrity & Guard Crush shatter
  mockCtrl.enemy.isBlocking = true;
  mockCtrl.enemy.guardIntegrity = 20;
  CombatController.prototype._resolveHitOutcome.call(
    mockCtrl,
    mockCtrl.player,
    mockCtrl.enemy,
    { id: "HEAVY_1", category: "heavy", damage: 60 },
    new THREE.Vector3(0, 1.1, 0),
    "blocked"
  );
  assert.equal(mockCtrl.enemy.isBlocking, false);
  assert.ok(mockCtrl.enemy.guardCrushCooldown >= 1.3);
  assert.ok(mockCtrl.enemy.stunTimer >= 1.2);
  assert.equal(mockCtrl.enemy.guardIntegrity, 35);
  assert.ok(events.includes("audio_guard_crush"));
  assert.ok(events.some((e) => e.startsWith("popup:GUARD CRUSH!!")));

  // 3. FighterController: Dash-Cancel resource & post-active timing gate + Aerial Juggle Gravity + Wall-Bounce
  const scene = new THREE.Scene();
  const f = new FighterController("p1", "Gojo", scene, createPrototypeFighterGltf("gojo"), { characterId: "gojo", isPlayer: true });
  f.currentMove = { id: "JAB_1", category: "light", startup: 0.08, active: 0.12, recovery: 0.24 };
  f.hasHitThisSwing = true;
  f.movePhase = "recovery";
  // Too early in recovery (0.21 < 0.08 + 0.12 + 0.05 = 0.25)
  f.moveElapsed = 0.21;
  assert.equal(f.startDash(1, 0), false);
  // Past 50ms post-active, but insufficient CE (< 10)
  f.moveElapsed = 0.26;
  f.energy.ce = 6;
  assert.equal(f.startDash(1, 0), false);
  // Valid dash cancel consumes 10 CE
  f.energy.ce = 25;
  assert.equal(f.startDash(1, 0), true);
  assert.equal(f.energy.ce, 15);
  assert.equal(f.currentMove, null);

  // Aerial juggle gravity scaling & wall bounce
  f.reset(new THREE.Vector3(0, 1.8, 0), 0);
  f.isAirborne = true;
  f.pos.y = 1.8;
  f.receiveHitReaction({ category: "light", damage: 20, knockbackFwd: 10.0, knockbackUp: 3.5, canLaunch: true }, new THREE.Vector3(-2, 0, 0));
  assert.equal(f.airJuggleCount, 1);
  f.receiveHitReaction({ category: "light", damage: 20, knockbackFwd: 10.0, knockbackUp: 3.5, canLaunch: true }, new THREE.Vector3(-2, 0, 0));
  assert.equal(f.airJuggleCount, 2);

  // Move into +X wall at high stunned velocity -> bounce inward & upward
  f.pos.set(13.52, 0.8, 0);
  f.vel.set(11.0, 0.2, 0);
  f.stunTimer = 0.5;
  f.isLaunched = true;
  f.wallBounceCooldown = 0;
  f._applyPhysics(0.016, 0, 0, false, 1.0);
  assert.equal(f.wallBouncedThisFrame, true);
  assert.ok(f.vel.x < -4.0);
  assert.ok(f.vel.y >= 4.3);
  assert.ok(f.wallBounceCooldown > 0.5);

  // Landing resets airJuggleCount
  f.pos.y = 0.01;
  f.vel.set(0, -5.0, 0);
  f._applyPhysics(0.05, 0, 0, false, 1.0);
  assert.equal(f.pos.y, 0);
  assert.equal(f.airJuggleCount, 0);

  // 4. ArenaBuilder theme prop switching
  const prevDoc = globalThis.document;
  const noopCtx = new Proxy(
    {},
    {
      get: (_t, prop) => {
        if (prop === "createRadialGradient" || prop === "createLinearGradient") {
          return () => ({ addColorStop: () => {} });
        }
        return () => {};
      },
    }
  );
  globalThis.document = {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => noopCtx,
    }),
  };
  try {
    const arena = new ArenaBuilder(new THREE.Scene());
    assert.equal(arena.shibuyaPropsGroup.visible, true);
    assert.equal(arena.starkPropsGroup.visible, false);
    assert.equal(arena.metropolisPropsGroup.visible, false);

    arena.setArenaTheme("stark_rooftop");
    assert.equal(arena.shibuyaPropsGroup.visible, false);
    assert.equal(arena.starkPropsGroup.visible, true);
    assert.equal(arena.metropolisPropsGroup.visible, false);

    arena.setArenaTheme("metropolis");
    assert.equal(arena.shibuyaPropsGroup.visible, false);
    assert.equal(arena.starkPropsGroup.visible, false);
    assert.equal(arena.metropolisPropsGroup.visible, true);

    arena.setArenaTheme("twilight_courtyard");
    assert.equal(arena.shibuyaPropsGroup.visible, true);
    assert.equal(arena.starkPropsGroup.visible, false);
    assert.equal(arena.metropolisPropsGroup.visible, false);
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }

  // 5. All playable + unlockable fighters have non-empty unique real portrait files on disk
  const allRoster = getAllFighters(false);
  assert.ok(allRoster.length >= 10);
  const portraitSet = new Set();
  for (const prof of allRoster) {
    assert.ok(prof.portrait && prof.portrait.startsWith("./assets/ui/portrait_"), `${prof.id} missing portrait`);
    portraitSet.add(prof.portrait);
    const absPath = path.resolve("d:/Animations/jjk_game/web", prof.portrait.replace("./", ""));
    assert.ok(fs.existsSync(absPath), `Missing portrait file on disk: ${absPath}`);
  }
  assert.equal(portraitSet.size, allRoster.length);

  // 6. AudioManager Clash & Guard-Crush safety without AudioContext
  const audio = new AudioManager();
  assert.doesNotThrow(() => audio.playClash());
  assert.doesNotThrow(() => audio.playGuardCrush());
});

test("8-Arena Catalog, Unique 3D Prop Groups, Floor/Lighting Theme Switching & Bespoke Stage Thumbnails", () => {
  const arenaIds = [
    "shibuya_gate",
    "twilight_courtyard",
    "stark_rooftop",
    "metropolis",
    "spartan_caldera",
    "cyber_neon_roof",
    "bifrost_glacier",
    "sakura_bamboo_dojo",
  ];
  assert.equal(Object.keys(ARENA_THEMES).length, 8);
  for (const id of arenaIds) {
    const th = getArenaTheme(id);
    assert.equal(th.id, id);
    assert.ok(typeof th.floorHex === "number");
    assert.ok(typeof th.moteHex === "number");
    assert.ok(typeof th.hemiSkyHex === "number");
  }

  // All 8 Arcade Ladder stages map to distinct arenaIds across the multiverse
  const arcadeArenas = new Set(ARCADE_LADDER.map((lvl) => lvl.arenaId));
  assert.equal(arcadeArenas.size, 8);

  // Verify all 4 new Gemini stage thumbnails exist on disk and match LevelCatalog
  const newThumbs = [
    ["level_5", "./assets/ui/stage_cyber_neon_roof.jpg"],
    ["level_6", "./assets/ui/stage_bamboo_valley.jpg"],
    ["level_7", "./assets/ui/stage_spartan_caldera.jpg"],
    ["level_8", "./assets/ui/stage_bifrost_glacier.jpg"],
  ];
  for (const [lvlId, thumbPath] of newThumbs) {
    assert.equal(getLevelById(lvlId).thumbnail, thumbPath);
    const abs = path.resolve("d:/Animations/jjk_game/web", thumbPath.replace("./", ""));
    assert.ok(fs.existsSync(abs), `Missing stage thumbnail: ${abs}`);
    assert.ok(fs.statSync(abs).size > 25000);
  }

  // Verify ArenaBuilder switches all 7 prop groups + floor tint + mote color cleanly across all 8 realms
  const prevDoc = globalThis.document;
  const noopCtx = new Proxy(
    {},
    {
      get: (_t, prop) => {
        if (prop === "createRadialGradient" || prop === "createLinearGradient") {
          return () => ({ addColorStop: () => {} });
        }
        return () => {};
      },
    }
  );
  globalThis.document = {
    createElement: () => ({
      width: 64,
      height: 64,
      getContext: () => noopCtx,
    }),
  };
  try {
    const arena = new ArenaBuilder(new THREE.Scene());
    const expectGroupVisible = (activeName) => {
      const groups = {
        shibuya: arena.shibuyaPropsGroup.visible,
        stark: arena.starkPropsGroup.visible,
        metro: arena.metropolisPropsGroup.visible,
        sparta: arena.spartaPropsGroup.visible,
        cyber: arena.cyberPropsGroup.visible,
        glacier: arena.glacierPropsGroup.visible,
        bamboo: arena.bambooPropsGroup.visible,
      };
      for (const [k, v] of Object.entries(groups)) {
        assert.equal(v, k === activeName, `Expected group "${k}" visible=${k === activeName} when active="${activeName}"`);
      }
    };

    expectGroupVisible("shibuya");
    arena.setArenaTheme("stark_rooftop");
    expectGroupVisible("stark");
    arena.setArenaTheme("metropolis");
    expectGroupVisible("metro");
    arena.setArenaTheme("spartan_caldera");
    expectGroupVisible("sparta");
    assert.equal(arena.baseSkyColors.moteHex, 0xff6a30);
    arena.setArenaTheme("cyber_neon_roof");
    expectGroupVisible("cyber");
    arena.update(0.05);
    assert.ok(arena.cyberHoloRing.rotation.z > 0);
    arena.setArenaTheme("bifrost_glacier");
    expectGroupVisible("glacier");
    arena.update(0.05);
    assert.ok(arena.glacierPrism.rotation.y > 0);
    arena.setArenaTheme("sakura_bamboo_dojo");
    expectGroupVisible("bamboo");
    arena.setArenaTheme("twilight_courtyard");
    expectGroupVisible("shibuya");
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }

  // Verify index.html has zero duplicate id attributes (e.g. btn-pause-menu / btn-pause-restart)
  const htmlSrc = fs.readFileSync(path.resolve("d:/Animations/jjk_game/web/index.html"), "utf8");
  const seenIds = new Set();
  for (const m of htmlSrc.matchAll(/\bid="([^"]+)"/g)) {
    assert.equal(seenIds.has(m[1]), false, `Duplicate HTML id detected in index.html: ${m[1]}`);
    seenIds.add(m[1]);
  }
  assert.ok(seenIds.has("btn-pause-menu") && seenIds.has("btn-pause-restart"));
});

test("Goku special animations: canonical Blender bones, rebuilt Kamehameha/Spirit_Bomb/Kaioken/Ki_Barrage/Dragon_Fist clips & fallback pose overlay", () => {
  const scene = new THREE.Scene();
  const gltf = createPrototypeFighterGltf("gojo");
  // Rename standard 52-bone prototype bones into Goku Blender _0NN naming convention
  const renameMap = {
    Hips: "hips_02",
    Spine: "spine_03",
    Chest: "chest_04",
    Neck: "neck_05",
    Head: "head_06",
    LeftShoulder: "shoulderL_019",
    LeftUpperArm: "upper_armL_020",
    LeftLowerArm: "lower_armL_021",
    LeftHand: "handL_022",
    RightShoulder: "shoulderR_038",
    RightUpperArm: "upper_armR_039",
    RightLowerArm: "lower_armR_040",
    RightHand: "handR_041",
    LeftUpperLeg: "upper_legL_062",
    LeftLowerLeg: "lower_legL_063",
    LeftFoot: "footL_064",
    RightUpperLeg: "upper_legR_066",
    RightLowerLeg: "lower_legR_067",
    RightFoot: "footR_068",
  };
  gltf.scene.traverse((o) => {
    if (o.isBone && renameMap[o.name]) o.name = renameMap[o.name];
  });
  const idleClip = gltf.animations.find((a) => a.name === "Idle");
  for (const cname of ["Kamehameha", "Spirit_Bomb", "Kaioken", "Ki_Barrage", "Dragon_Fist", "Guard_Block", "Punch_Cross", "Hit_Flinch", "KO_Fall"]) {
    const cloned = idleClip.clone();
    cloned.name = cname;
    gltf.animations.push(cloned);
  }
  for (const anim of gltf.animations) {
    for (const tr of anim.tracks) {
      const [bn, prop] = tr.name.split(".");
      if (renameMap[bn]) tr.name = `${renameMap[bn]}.${prop}`;
    }
  }

  const engine = new SpecialPowerEngine(scene);
  const goku = new FighterController("p1", "Son Goku", scene, gltf, { characterId: "goku", isPlayer: true });
  const enemy = new FighterController("p2", "Enemy", scene, createPrototypeFighterGltf("gojo"), { characterId: "gojo", isPlayer: false });
  goku.powerEngine = engine;
  goku._currentTarget = enemy;

  // 1. Canonical bone bindings resolve Three.js dot-stripped Blender _0NN suffixes
  assert.equal(goku.bones.Hips?.name, "hips_02");
  assert.equal(goku.bones.RightUpperArm?.name, "upper_armR_039");
  assert.equal(goku.bones.RightHand?.name, "handR_041");
  assert.equal(goku.bones.LeftHand?.name, "handL_022");

  // 2. Rebuilt Goku clips play natively without conflicting ProceduralPoseOverlay overrides
  goku.currentCast = "kamehameha";
  goku.castLockTimer = 1.2;
  engine.handleSignatureEvent({ abilityId: "kamehameha", phase: "beam_charge", caster: goku, prepTime: 0.6, fireDur: 0.68 }, enemy, null);
  goku.update(0.2, 0, 0, false, false, 1.0);
  assert.equal(goku.curAnimName, "Kamehameha");
  assert.equal(engine.poses.hasActivePose(goku), false, "Rebuilt native Kamehameha clip drives torso/arms without double pose rotation");

  // 3. Kaioken triggers native Kaioken clip
  engine.interruptFighter(goku);
  goku.currentCast = "kaioken";
  goku.castLockTimer = 0.5;
  engine.handleSignatureEvent({ abilityId: "kaioken", phase: "buff", caster: goku, duration: 6.0 }, enemy, null);
  goku.update(0.15, 0, 0, false, false, 1.0);
  assert.equal(goku.curAnimName, "Kaioken");

  // 4. Spirit Bomb activates native Spirit_Bomb clip
  engine.interruptFighter(goku);
  goku.currentCast = "spirit_bomb";
  goku.castLockTimer = 1.0;
  engine.handleSignatureEvent({ abilityId: "spirit_bomb", phase: "ultimate_windup", caster: goku, duration: 0.6 }, enemy, null);
  goku.update(0.15, 0, 0, false, false, 1.0);
  assert.equal(goku.curAnimName, "Spirit_Bomb");

  // 5. Ki Barrage & Dragon Fist switch cleanly into native Ki_Barrage & Dragon_Fist clips
  engine.interruptFighter(goku);
  goku.currentCast = "ki_barrage";
  goku.update(0.1, 0, 0, false, false, 1.0);
  assert.equal(goku.curAnimName, "Ki_Barrage");

  goku.currentCast = "dragon_fist";
  goku.update(0.1, 0, 0, false, false, 1.0);
  assert.equal(goku.curAnimName, "Dragon_Fist");

  // 6. When native clip absent on legacy fallback rig, ProceduralPoseOverlay activates properly
  delete goku.actions.Kamehameha;
  goku.currentCast = "kamehameha";
  engine.handleSignatureEvent({ abilityId: "kamehameha", phase: "beam_charge", caster: goku, prepTime: 0.6, fireDur: 0.68 }, enemy, null);
  goku.update(0.2, 0, 0, false, false, 1.0);
  assert.equal(engine.poses.hasActivePose(goku), true);
  assert.ok(goku.model.position.y < -0.05, "Expected fallback Kamehameha hipsDrop crouch to apply when native clip missing");
});

test("Goku Rig Clip Sanitization + Clean Un-Decimated Core Assets + CharSelect Confirmation Flow", () => {
  // 1. Verify sanitizeGlbRigClips repairs Goku's Kamehameha/Taunt root orientation & 100x hip translation
  const fakeIdle = new THREE.AnimationClip("Idle", 10, [
    new THREE.QuaternionKeyframeTrack("root_01.quaternion", [0, 1], [0.7071, 0, 0, 0.7071, 0.7071, 0, 0, 0.7071]),
    new THREE.VectorKeyframeTrack("hips_02.position", [0, 1], [0, 0.8523, 0, 0, 0.8523, 0]),
  ]);
  const fakeKame = new THREE.AnimationClip("Kamehameha", 10, [
    new THREE.QuaternionKeyframeTrack("root_01.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
    new THREE.VectorKeyframeTrack("hips_02.position", [0, 1], [0, 0.8523, 0, 0, 0.8523, 0]),
  ]);
  const fakeTaunt = new THREE.AnimationClip("Taunt", 10, [
    new THREE.QuaternionKeyframeTrack("root_01.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
    new THREE.VectorKeyframeTrack("hips_02.position", [0, 1], [0, 85.2324, 0, 0, 85.2324, 0]),
  ]);
  sanitizeGlbRigClips([fakeIdle, fakeKame, fakeTaunt]);
  assert.ok(Math.abs(fakeKame.tracks[0].values[0] - 0.7071) < 0.01 && Math.abs(fakeKame.tracks[0].values[3] - 0.7071) < 0.01);
  assert.ok(Math.abs(fakeTaunt.tracks[0].values[0] - 0.7071) < 0.01);
  assert.ok(fakeTaunt.tracks[1].values[1] < 1.2 && fakeTaunt.tracks[1].values[1] > 0.6);

  // 2. Verify two-step Preview -> Confirm -> Explicit Match Confirm flow on CombatHUD
  const launches = [];
  const previewSpecs = [];
  const cs = {
    active: true,
    mode: "arcade",
    stage: "p1",
    p1Confirmed: false,
    p2Confirmed: false,
    p1CharId: "gojo",
    p2CharId: "luffy",
    hoveredCharId: "gojo",
    p1OutfitIdx: 0,
    p2OutfitIdx: 0,
    arenaIndex: 0,
    difficulty: "normal",
    launchTimer: null,
  };
  const hudCtx = {
    _charSelect: cs,
    csVsTransition: null,
    cb: {
      onConfirmCharSelectStep: () => {},
      onPreviewCharacter: (spec) => previewSpecs.push(spec),
      onLaunchCustomMatch: (p) => launches.push(p),
    },
    _getActiveOutfit: CombatHUD.prototype._getActiveOutfit,
    _getDualPreviewSpec: CombatHUD.prototype._getDualPreviewSpec,
    _renderCharSelectAll: () => {},
    _renderCharSelectHeaderAndCards: () => {},
    _triggerCharSelectMatchLaunch() {
      launches.push({ p1: cs.p1CharId, p2: cs.p2CharId });
    },
    closeCharacterSelect() { cs.active = false; },
  };
  CombatHUD.prototype.confirmCurrentCharSelect.call(hudCtx);
  assert.equal(cs.stage, "p2");
  assert.equal(cs.p1Confirmed, true);
  assert.equal(previewSpecs.at(-1)?.p1Id, "gojo");
  assert.equal(previewSpecs.at(-1)?.p2Id, "luffy");
  assert.equal(previewSpecs.at(-1)?.focusWho, "p2");
  assert.equal(launches.length, 0);

  CombatHUD.prototype.confirmCurrentCharSelect.call(hudCtx);
  assert.equal(cs.stage, "ready");
  assert.equal(cs.p2Confirmed, true);
  assert.equal(launches.length, 0, "Should wait for explicit final match confirmation before launching");

  CombatHUD.prototype.backCharSelect.call(hudCtx);
  assert.equal(cs.stage, "p2");
  CombatHUD.prototype.confirmCurrentCharSelect.call(hudCtx);
  assert.equal(cs.stage, "ready");
  CombatHUD.prototype.confirmCurrentCharSelect.call(hudCtx);
  assert.equal(launches.length, 1);
  assert.equal(launches[0].p1, "gojo");

  // 3. Verify FlipbookVFXPool + Kenney Sprites + Kamehameha / Beam Sigil VFX preserved
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 2, 6);
  cam.lookAt(0, 1, 0);
  cam.updateMatrixWorld(true);
  const vfx = new VFXManager(scene);
  const engine = new SpecialPowerEngine(scene, null, null, { flipbookPool: vfx.flipbook });
  assert.equal(engine.vfx.flipbook, vfx.flipbook);
  assert.equal(vfx.flipbook.slots[0].mat.blending, THREE.AdditiveBlending);
  const uv0 = computeAtlasCellUVs(0, 0);
  assert.ok(uv0.u0 > 0 && uv0.u1 < 0.25);
  vfx.spawnHitBurst(new THREE.Vector3(0, 1.1, 0), 0x52f2ff, 1.3);
  assert.ok(vfx.flipbook.slots.some((sl) => sl.active && sl.row === FLIPBOOK_ROWS.spark));
  vfx.flipbook.spawnMagicSigil({ x: 0, y: 0, z: 0 }, 0x3ad8ff, 2.2, 0.55, true);
  assert.ok(vfx.flipbook.slots.some((sl) => sl.active && sl.row === FLIPBOOK_ROWS.magic));
  vfx.flipbook.update(0.2, cam);
  vfx.flipbook.dispose();
});

test("Iteration 1: Guard Integrity HUD bands & 650ms block-release grace regen", () => {
  // 1) Guard band thresholds: 100-51 ok, 50-25 low (<=35 pulseLow), 24-1 danger, crush when cooldown > 0
  assert.equal(CombatHUD.prototype._classifyGuardBand(80, 100, 0).state, "ok");
  const lowMid = CombatHUD.prototype._classifyGuardBand(45, 100, 0);
  assert.equal(lowMid.state, "low");
  assert.equal(lowMid.pulseLow, false);
  const lowPulse = CombatHUD.prototype._classifyGuardBand(35, 100, 0);
  assert.equal(lowPulse.state, "low");
  assert.equal(lowPulse.pulseLow, true);
  assert.equal(CombatHUD.prototype._classifyGuardBand(24, 100, 0).state, "danger");
  assert.equal(CombatHUD.prototype._classifyGuardBand(35, 100, 0.8).state, "crush");

  // 2) Quantized dirty-flag HUD sync avoids redundant DOM writes
  let attrWrites = 0;
  const makeEl = () => {
    const el = {
      style: { transform: "", borderColor: "", boxShadow: "" },
      textContent: "",
      attrs: {},
      classes: new Set(),
      setAttribute(k, v) {
        attrWrites += 1;
        this.attrs[k] = v;
      },
      classList: {
        toggle(c, force) {
          if (force) el.classes.add(c);
          else el.classes.delete(c);
        },
      },
    };
    return el;
  };
  const row = makeEl();
  const card = makeEl();
  const els = { row, fill: makeEl(), trail: makeEl(), val: makeEl(), card, blockBtn: makeEl() };
  const hudMock = { _hudCache: {}, _classifyGuardBand: CombatHUD.prototype._classifyGuardBand };
  const fMock = { guardIntegrity: 32, guardTrail: 64, maxGuard: 100, guardCrushCooldown: 0 };

  assert.equal(CombatHUD.prototype._syncFighterGuardMeter.call(hudMock, fMock, "p", els), "low");
  assert.equal(row.attrs["data-guard-state"], "low");
  assert.equal(row.classes.has("pulse-low"), true);
  assert.equal(els.val.textContent, "32");
  CombatHUD.prototype._syncFighterGuardMeter.call(hudMock, fMock, "p", els);
  assert.equal(attrWrites, 1);

  fMock.guardCrushCooldown = 1.1;
  assert.equal(CombatHUD.prototype._syncFighterGuardMeter.call(hudMock, fMock, "p", els), "crush");
  assert.equal(els.val.textContent, "BREAK");
  assert.equal(card.classes.has("guard-crush-flash"), true);

  // 3) FighterController 650ms block-release grace delay & +12/sec guard regen + trailing drain
  const scene = new THREE.Scene();
  const f = new FighterController("p1", "Gojo", scene, createPrototypeFighterGltf("gojo"), {
    characterId: "gojo",
    isPlayer: true,
  });
  f.guardIntegrity = 50;
  f.guardTrail = 85;
  f.update(0.1, 0, 0, false, true, 1.0);
  assert.equal(f.isBlocking, true);
  assert.ok(f.guardIntegrity <= 50.001);
  assert.ok(f.guardTrail < 85 && f.guardTrail >= 50);

  // Release block -> stays flat during first 0.30s of 0.65s grace delay
  f.update(0.3, 0, 0, false, false, 1.0);
  assert.equal(f.isBlocking, false);
  assert.ok(Math.abs(f.guardIntegrity - 50) < 0.01);

  // Step 0.55s -> 0.20s past grace delay -> +2.4 at +12/sec
  f.update(0.55, 0, 0, false, false, 1.0);
  assert.ok(f.guardIntegrity > 52.0 && f.guardIntegrity < 53.0);

  // 4) Guard Crush triggers hitBurst + ring & 95ms hitstop
  let burstCalls = 0;
  let ringCalls = 0;
  const atk = {
    pos: new THREE.Vector3(0, 0, 0),
    vel: new THREE.Vector3(0, 0, 0),
    characterId: "sukuna",
    currentMove: null,
    moveElapsed: 0,
    energy: { gainOnHit: () => {}, gainCombatResource: () => {} },
    getBoneWorldPos: () => new THREE.Vector3(0, 1.1, 0),
  };
  const def = {
    pos: new THREE.Vector3(0, 0, 1.2),
    vel: new THREE.Vector3(0, 0, 0),
    characterId: "gojo",
    isBlocking: true,
    blockHeldElapsed: 0.4,
    perfectBlockWindow: 0.14,
    invincibleTimer: 0,
    stunTimer: 0,
    guardIntegrity: 15,
    guardTrail: 45,
    maxGuard: 100,
    guardCrushCooldown: 0,
    guardRegenGraceTimer: 0,
    health: { applyDamage: () => {} },
    energy: { addDomainCharge: () => {}, gainOnHit: () => {}, gainCombatResource: () => {} },
    getBoneWorldPos: () => new THREE.Vector3(0, 1.1, 1.2),
  };
  const crushCtrl = {
    player: atk,
    enemy: def,
    ai: {},
    domain: { isTargetIncapacitated: () => false },
    cam: { camera: new THREE.PerspectiveCamera(), addShake: () => {}, addImpactPunch: () => {} },
    hud: { spawnWorldPopup: () => {}, notifyImpact: () => {} },
    audio: { playGuardCrush: () => {} },
    vfx: {
      spawnHitBurst: () => { burstCalls += 1; },
      spawnRing: () => { ringCalls += 1; },
    },
    hitStopTimer: 0,
    _netEmit: () => {},
    _recordHitTelemetry: () => {},
  };
  CombatController.prototype._resolveHitOutcome.call(
    crushCtrl,
    atk,
    def,
    { id: "HEAVY_FINISH", category: "heavy", damage: 70 },
    new THREE.Vector3(0, 1.1, 1.0),
    "blocked"
  );
  assert.equal(burstCalls, 1);
  assert.equal(ringCalls, 1);
  assert.ok(crushCtrl.hitStopTimer >= 0.09);
  assert.equal(def.guardRegenGraceTimer, 0.65);
});

test("Iteration 2: Adaptive AI Guard-Crush Awareness, Counterplay, Anti-Kite Blitz & Clip Fallback Bridge", () => {
  const makeAiFighter = (overrides = {}) => ({
    characterId: "gojo",
    pos: new THREE.Vector3(0, 0, 2.0),
    vel: new THREE.Vector3(0, 0, 0),
    yaw: 0,
    isBlocking: false,
    isDashing: false,
    isDodging: false,
    isAirborne: false,
    isLaunched: false,
    stunTimer: 0,
    knockdownTimer: 0,
    getupTimer: 0,
    sensoryOverloadTimer: 0,
    castLockTimer: 0,
    dashCooldown: 0,
    guardIntegrity: 100,
    maxGuard: 100,
    guardCrushCooldown: 0,
    currentMove: null,
    currentCast: "",
    movePhase: "idle",
    moveElapsed: 0,
    moveToken: 0,
    hasHitThisSwing: false,
    health: { hp: 1000, maxHp: 1000, getRatio: () => 1.0, isDead: () => false },
    energy: { ce: 70, canUse: () => ({ ok: true }), isDomainReady: () => false },
    ...overrides,
  });

  // 1) Self-Guard Evasion (ai.guardIntegrity <= 35 while blocking & evasionCooldown <= 0)
  const ai1 = new EnemyAIController("normal", () => 0.5);
  ai1.canDomain = false;
  const enemyF1 = makeAiFighter({ pos: new THREE.Vector3(0, 0, 0), guardIntegrity: 32 });
  const playerF1 = makeAiFighter({
    pos: new THREE.Vector3(0, 0, 1.9),
    currentMove: { id: "CROSS", category: "light" },
    movePhase: "active",
  });
  ai1.state = AI_STATES.DEFEND_BLOCK;
  ai1.stateTimer = 0.5;
  let intent = ai1.update(0.06, enemyF1, playerF1);
  assert.equal(intent.blockHeld, true);
  intent = ai1.update(0.06, enemyF1, playerF1);
  assert.equal(ai1.state, AI_STATES.EVADE_DASH);
  assert.equal(intent.blockHeld, false);
  assert.ok(intent.actions.includes("dodge"));
  assert.ok(ai1.evasionCooldown >= 1.0);

  // 2) Critical Guard Disengage (ai.guardIntegrity <= 24) + 750ms regen hold clears 650ms grace
  const ai2 = new EnemyAIController("hard", () => 0.5);
  ai2.canDomain = false;
  const enemyF2 = makeAiFighter({ pos: new THREE.Vector3(0, 0, 0), guardIntegrity: 20 });
  const playerF2 = makeAiFighter({
    pos: new THREE.Vector3(0, 0, 1.9),
    currentMove: { id: "HEAVY_FINISH", category: "heavy" },
    movePhase: "startup",
  });
  ai2.state = AI_STATES.DEFEND_BLOCK;
  ai2.stateTimer = 0.5;
  intent = ai2.update(0.05, enemyF2, playerF2);
  assert.equal(ai2.state, AI_STATES.GUARD_PRESERVE_DISENGAGE);
  assert.equal(intent.blockHeld, false);
  assert.ok(ai2.guardDisengageHoldTimer >= 0.74);

  // Advance backdash (0.22s) + neutral hold (0.76s) without holding block while spacing out
  for (let i = 0; i < 10; i++) {
    enemyF2.pos.z -= 0.4;
    intent = ai2.update(0.1, enemyF2, playerF2);
    assert.equal(intent.blockHeld, false);
  }
  assert.equal(ai2.state, AI_STATES.NEUTRAL_FOOTSIES);

  // 3) Player Guard-Crush (BREAK) Punish obeys >=210ms perception floor then dashes in with GUARD_PUNISH_BLITZ
  const ai3 = new EnemyAIController("stage_6", () => 0.5);
  ai3.canDomain = false;
  const enemyF3 = makeAiFighter({ pos: new THREE.Vector3(0, 0, 0), guardIntegrity: 95 });
  const playerF3 = makeAiFighter({ pos: new THREE.Vector3(0, 0, 3.8), guardIntegrity: 35, guardCrushCooldown: 1.3 });
  ai3.update(0.1, enemyF3, playerF3);
  assert.notEqual(ai3.state, AI_STATES.GUARD_PUNISH_BLITZ); // still within >=210ms perception delay
  intent = ai3.update(0.2, enemyF3, playerF3);
  assert.equal(ai3.state, AI_STATES.GUARD_PUNISH_BLITZ);
  assert.ok(intent.actions.includes("dash"));

  // 4) Anti-Kite Diagonal Radial Blitz (dist > 6.5m for > 1.2s)
  const ai4 = new EnemyAIController("normal", () => 0.99);
  ai4.canDomain = false;
  const enemyF4 = makeAiFighter({ pos: new THREE.Vector3(0, 0, 0) });
  const playerF4 = makeAiFighter({ pos: new THREE.Vector3(0, 0, 7.6) });
  for (let i = 0; i < 14; i++) {
    intent = ai4.update(0.1, enemyF4, playerF4);
  }
  assert.equal(ai4.state, AI_STATES.APPROACH_BLITZ);
  assert.ok(Math.abs(intent.moveX) > 0.45 && Math.abs(intent.moveZ) > 0.7);

  // 5) Animation Alias Bridge: Dash_Blitz & Dodge_Slip resolve cleanly on minimal GLB rigs
  const scene = new THREE.Scene();
  const f = new FighterController("p1", "Gojo", scene, createPrototypeFighterGltf("gojo"), { characterId: "gojo" });
  delete f.actions.Dash_Blitz;
  delete f.actions.Dash_Strike;
  delete f.actions.Dodge_Slip;
  assert.ok(["Dash", "Punch_Cross", "Run"].includes(f.resolveClip("Dash_Blitz")));
  assert.ok(["Dash", "Run"].includes(f.resolveClip("Dodge_Slip")));
});

test("Iteration 3: Three-Phase KO Choreography, Camera Boundary Guard, Flipbook Impact Stacks & Rate-Limited DSP SFX", () => {
  // 1) computeKoTimeScale phases: 0.04 freeze -> 0.22..0.42 quadratic orbit -> 0.42..1.0 release
  assert.equal(computeKoTimeScale(0.05), 0.04);
  const midPhase2 = computeKoTimeScale(0.14 + 1.11 * 0.5);
  assert.ok(midPhase2 > 0.25 && midPhase2 < 0.30);
  const latePhase3 = computeKoTimeScale(1.50);
  assert.ok(latePhase3 > 0.65 && latePhase3 < 0.78);
  assert.equal(computeKoTimeScale(1.8), 1.0);

  // 2) CameraController KO Choreography: FOV tighten (55 -> 42 -> 55), boundary clamp, single clean reset
  const cam = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 200);
  const camCtrl = new CameraController(cam, null);
  camCtrl.startKoChoreography(new THREE.Vector3(12.2, 1.05, 6.0));
  assert.equal(camCtrl.koActive, true);
  camCtrl.update(0.75, { pos: new THREE.Vector3(12.2, 0, 6.0) }, null);
  assert.ok(cam.fov < 54 && cam.fov >= 42);
  assert.ok(cam.position.y >= 0.85);
  assert.ok(Math.hypot(cam.position.x, cam.position.z) <= 12.85);
  camCtrl.resetKoChoreography();
  assert.equal(camCtrl.koActive, false);
  assert.equal(cam.fov, 55);

  // 3) AudioManager rate-limiting & headless safety for Wall-Bounce, Dash-Cancel & Round KO
  const audio = new AudioManager();
  assert.equal(audio.playWallBounce(0.9), true);
  assert.equal(audio.playWallBounce(0.9), false); // blocked inside 45ms rate limit
  assert.equal(audio.playDashCancel(), true);
  assert.equal(audio.playDashCancel(), false); // blocked inside 45ms rate limit
  assert.doesNotThrow(() => audio.playRoundKO());

  // 4) Wall-Bounce, Mutual Clash, Dash-Cancel & Round KO without sprite overlays
  let coreRings = 0;
  let coreBursts = 0;
  const p1 = {
    id: "p1",
    pos: new THREE.Vector3(13.3, 0, 0),
    vel: new THREE.Vector3(0, 0, 0),
    yaw: 0,
    dashDir: new THREE.Vector3(1, 0, 0),
    wallBounceNormalX: -1,
    wallBounceNormalZ: 0,
    wallBounceImpactSpeed: 0.95,
    currentMove: { category: "heavy", startup: 0.1, active: 0.1 },
    movePhase: "active",
    moveElapsed: 0.12,
    hasHitThisSwing: false,
    energy: { ce: 50, consume: () => {} },
    getBoneWorldPos: () => new THREE.Vector3(0, 1.05, 0),
  };
  const p2 = {
    id: "p2",
    pos: new THREE.Vector3(13.1, 0, 0.8),
    vel: new THREE.Vector3(0, 0, 0),
    yaw: Math.PI,
    currentMove: { category: "heavy", startup: 0.1, active: 0.1 },
    movePhase: "active",
    moveElapsed: 0.12,
    hasHitThisSwing: false,
    getBoneWorldPos: () => new THREE.Vector3(0, 1.05, 0.8),
  };
  const mockCtrl = {
    player: p1,
    enemy: p2,
    roundNumber: 1,
    p1Rounds: 0,
    p2Rounds: 0,
    bestOf: 3,
    matchPhase: "fighting",
    isPractice: false,
    cam: camCtrl,
    audio,
    hud: { spawnWorldPopup: () => {}, showCountdown: () => {} },
    domain: { reset: () => {} },
    abilities: { reset: () => {} },
    powerEngine: { resetAll: () => {} },
    arena: { setDomainActive: () => {} },
    ai: { recordRoundOutcome: () => {} },
    vfx: {
      spawnRing: () => { coreRings += 1; },
      spawnHitBurst: () => { coreBursts += 1; },
    },
    _emitDashCancelFx: CombatController.prototype._emitDashCancelFx,
    _finishMatch: () => {},
    _netEmit: () => {},
  };

  CombatController.prototype._emitWallBounceFx.call(mockCtrl, p1);
  assert.equal(coreRings, 1);

  CombatController.prototype._emitDashCancelFx.call(mockCtrl, p1, 0x22d3ee);

  CombatController.prototype._checkSimultaneousMeleeClash.call(mockCtrl, p1, p2);
  assert.equal(coreBursts, 1);
  assert.equal(coreRings, 2);

  CombatController.prototype._handleRoundEnded.call(mockCtrl, true);
  assert.equal(mockCtrl.matchPhase, "round_ko");
  assert.equal(camCtrl.koActive, true);
});

test("Iteration 4: Training Lab Dummy Modes, Center/Corner Reset & Host-Only Online Arena Sync", async () => {
  // 1) AUTO_GUARD dummy holds block, breaks to GUARD_CRUSH, and recovers after 2.2s neutral
  const ai = new EnemyAIController("normal", () => 0.5);
  const makeDummyF = (x = 3.2) => ({
    id: "enemy",
    pos: new THREE.Vector3(x, 0, 0),
    vel: new THREE.Vector3(0, 0, 0),
    yaw: -Math.PI / 2,
    isBlocking: false,
    isDashing: false,
    isDodging: false,
    isAirborne: false,
    isLaunched: false,
    stunTimer: 0,
    knockdownTimer: 0,
    getupTimer: 0,
    sensoryOverloadTimer: 0,
    castLockTimer: 0,
    guardIntegrity: 100,
    guardTrail: 100,
    maxGuard: 100,
    guardCrushCooldown: 0,
    currentMove: null,
    currentCast: "",
    movePhase: "idle",
    health: { hp: 820, maxHp: 1000, isDead: () => false },
    energy: { ce: 100, domainCharge: 100 },
  });
  const dummy = makeDummyF(3.2);
  const player = {
    ...makeDummyF(-3.2),
    id: "player",
    currentMove: { category: "heavy" },
    movePhase: "active",
  };
  let dIntent = ai.update(0.1, dummy, player, 1.0, {
    isPractice: true,
    trainingConfig: { dummyMode: "AUTO_GUARD" },
  });
  assert.equal(dIntent.blockHeld, true);
  dummy.guardIntegrity = 20;
  player.currentMove = null;
  player.movePhase = "idle";
  // After 2.3s of neutral out of stun -> restores guard to 100 & HP to 1000
  for (let i = 0; i < 24; i++) {
    ai.update(0.1, dummy, player, 1.0, {
      isPractice: true,
      trainingConfig: { dummyMode: "AUTO_GUARD" },
    });
  }
  assert.equal(dummy.guardIntegrity, 100);
  assert.equal(dummy.health.hp, 1000);

  // 2) COUNTER_ON_HIT respects 60ms stun exit + 1.35s counterCooldown
  dummy.pos.set(1.2, 0, 0);
  player.pos.set(-1.2, 0, 0);
  dummy.stunTimer = 0.2;
  ai.update(0.05, dummy, player, 1.0, { isPractice: true, trainingConfig: { dummyMode: "COUNTER_ON_HIT" } });
  dummy.stunTimer = 0;
  dIntent = ai.update(0.08, dummy, player, 1.0, { isPractice: true, trainingConfig: { dummyMode: "COUNTER_ON_HIT" } });
  assert.ok(dIntent.actions.includes("punch"));
  assert.ok(ai.trainingCounterCooldown >= 1.3);

  // 3) Training Center vs Double-Tap Wall-Bounce Corner reset
  const scene = new THREE.Scene();
  const pF = new FighterController("p1", "Gojo", scene, createPrototypeFighterGltf("gojo"), { characterId: "gojo", isPlayer: true });
  const eF = new FighterController("p2", "Sukuna", scene, createPrototypeFighterGltf("sukuna"), { characterId: "sukuna" });
  const clearCalls = [];
  const tCtrl = {
    player: pF,
    enemy: eF,
    trainingConfig: { dummyMode: "PASSIVE", meterMode: "AUTO_MAX_CE_ULT", telemetryEnabled: true },
    _trainingLastResetTapMs: 0,
    _trainingMeterTimer: 0,
    cam: { resetKoChoreography: () => clearCalls.push("ko"), resetBehindPlayer: () => {} },
    abilities: { reset: () => clearCalls.push("ab") },
    domain: { reset: () => clearCalls.push("dom") },
    powerEngine: { resetAll: () => clearCalls.push("pe") },
    vfx: { clearAbilityVisuals: () => { clearCalls.push("vfx"); } },
    combo: { resetFighter: () => {} },
    ai,
    hud: { syncTrainingLabUI: () => {} },
    hitStopTimer: 0.1,
  };
  const mode1 = CombatController.prototype.resetTrainingPositions.call(tCtrl, null);
  assert.equal(mode1, "center");
  assert.equal(pF.pos.x, -3.2);
  assert.equal(eF.pos.x, 3.2);
  assert.ok(clearCalls.includes("vfx") && clearCalls.includes("ko"));
  const mode2 = CombatController.prototype.resetTrainingPositions.call(tCtrl, null);
  assert.equal(mode2, "corner");
  assert.equal(pF.pos.x, 8.2);
  assert.equal(eF.pos.x, 11.4);

  // 4) server.mjs Host-Only updateConfig + invalid arenaId rejection + match_start arenaId
  const srv = createArenaServer({ port: 0, host: "127.0.0.1" });
  const port = await srv.listen();
  try {
    const wsUrl = `ws://127.0.0.1:${port}/ws`;
    const hWs = new WebSocket(wsUrl);
    const gWs = new WebSocket(wsUrl);
    await Promise.all([
      new Promise((r) => hWs.addEventListener("open", r)),
      new Promise((r) => gWs.addEventListener("open", r)),
    ]);
    const hMsgs = [];
    const gMsgs = [];
    hWs.addEventListener("message", (e) => hMsgs.push(JSON.parse(e.data)));
    gWs.addEventListener("message", (e) => gMsgs.push(JSON.parse(e.data)));

    // Create with bogus arenaId -> falls back cleanly to shibuya_gate
    hWs.send(JSON.stringify({ type: "create_room", name: "Host", charId: "goku", arenaId: "not_a_real_map" }));
    await new Promise((r) => setTimeout(r, 40));
    const created = hMsgs.find((m) => m.type === "room_created");
    assert.equal(created.room.arenaId, "shibuya_gate");
    assert.equal(created.room.host.charId, "goku");

    gWs.send(JSON.stringify({ type: "join_room", code: created.code, name: "Guest", charId: "luffy" }));
    await new Promise((r) => setTimeout(r, 40));

    // Guest tries to mutate arenaId -> rejected cleanly, arenaId unchanged
    gWs.send(JSON.stringify({ type: "set_player_config", arenaId: "stark_rooftop" }));
    await new Promise((r) => setTimeout(r, 40));
    assert.ok(gMsgs.some((m) => m.type === "room_error"));

    // Host sends invalid arenaId -> rejected cleanly
    hWs.send(JSON.stringify({ type: "set_player_config", arenaId: "fake_stage" }));
    await new Promise((r) => setTimeout(r, 40));
    assert.ok(hMsgs.some((m) => m.type === "room_error"));

    // Host selects valid stark_rooftop -> broadcast to both, included in match_start
    hWs.send(JSON.stringify({ type: "set_player_config", arenaId: "stark_rooftop" }));
    await new Promise((r) => setTimeout(r, 40));
    const updatedGuest = [...gMsgs].reverse().find((m) => m.type === "room_state");
    assert.equal(updatedGuest.room.arenaId, "stark_rooftop");

    hWs.send(JSON.stringify({ type: "start_match" }));
    await new Promise((r) => setTimeout(r, 40));
    const matchStart = gMsgs.find((m) => m.type === "match_start");
    assert.equal(matchStart.arenaId, "stark_rooftop");
    assert.equal(matchStart.room.arenaId, "stark_rooftop");

    hWs.close();
    gWs.close();
  } finally {
    await srv.close();
  }
});

test("Restored Original Fighter GLBs Integrity & WebGLMemory Preparation", () => {
  const okTex = new THREE.Texture({ width: 1024, height: 1024 });
  const okGeo = new THREE.BoxGeometry(1, 1, 1);
  const okMat = new THREE.MeshStandardMaterial({ map: okTex });
  const okMesh = new THREE.Mesh(okGeo, okMat);
  const g1 = { scene: new THREE.Group() };
  g1.scene.add(okMesh);
  prepareGltfAssetResources(g1, "clean_test");
  assert.ok(g1.__assetAudit.triangles > 0);
  disposeGltfAsset(g1);

  const assetsDir = path.resolve(process.cwd(), "jjk_game/web/assets");
  const resolvedAssetsDir = fs.existsSync(assetsDir) ? assetsDir : path.resolve(process.cwd(), "assets");
  const activeGlbs = [
    ["gojo_satoru_game.glb", 45000],
    ["sukuna_game.glb", 38000],
    ["Toji_Fushiguro.glb", 10000],
    ["iron_man_game.glb", 70000],
    ["luffy_game.glb", 55000],
    ["kratos_game.glb", 38000],
    ["goku_game.glb", 5000],
    ["naruto_game.glb", 2000],
    ["spiderman_game.glb", 4000],
  ];
  for (const [fn, minTris] of activeGlbs) {
    const buf = fs.readFileSync(path.join(resolvedAssetsDir, fn));
    assert.equal(buf.readUInt32LE(0), 0x46546c67, `${fn} invalid glTF magic`);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
    let tris = 0;
    for (const m of gltf.meshes || []) {
      for (const p of m.primitives || []) {
        const accIdx = typeof p.indices === "number" ? gltf.accessors[p.indices] : gltf.accessors[p.attributes.POSITION];
        tris += accIdx ? Math.floor(accIdx.count / 3) : 0;
      }
    }
    assert.ok(tris >= minTris, `${fn} tris=${tris} below clean original mesh minimum ${minTris}`);
    assert.ok((gltf.animations || []).length >= 9, `${fn} missing animation clips`);
    if (fn === "goku_game.glb") {
      const clipNames = new Set((gltf.animations || []).map((a) => a.name));
      for (const req of ["Idle", "Walk", "Run", "Jump", "Punch_Jab", "Punch_Cross", "Kick_Roundhouse", "Guard_Block", "Kamehameha", "Spirit_Bomb", "Kaioken", "Ki_Barrage", "Dragon_Fist", "Hit_Flinch", "KO_Fall"]) {
        assert.ok(clipNames.has(req), `goku_game.glb missing rebuilt clip ${req}`);
      }
      assert.equal(clipNames.has("Taunt"), false, "goku_game.glb should not retain broken Taunt clip");
      assert.equal(clipNames.has("Idle_Stance"), false, "goku_game.glb should not retain broken Idle_Stance clip");
    }
  }
});
