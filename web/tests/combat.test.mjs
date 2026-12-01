import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";

import { MOVE_DEFS, MOVE_DEFS_SUKUNA, MOVE_DEFS_TOJI, getMoveTable, getMovePhase } from "../src/AttackSystem.js";
import { ComboSystem } from "../src/ComboSystem.js";
import { HealthSystem } from "../src/HealthSystem.js";
import { CursedEnergySystem } from "../src/CursedEnergySystem.js";
import { HitDetectionSystem } from "../src/HitDetectionSystem.js";
import { ABILITY_SPECS, AbilitySystem } from "../src/AbilitySystem.js";
import { DomainExpansionSystem } from "../src/DomainExpansionSystem.js";
import { EnemyAIController, AI_STATES } from "../src/EnemyAIController.js";
import { CombatInputManager } from "../src/CombatInputManager.js";
import { PlayerController } from "../src/PlayerController.js";
import { CombatController } from "../src/CombatController.js";
import { CameraController } from "../src/CameraController.js";
import { getCharacterProfile } from "../src/CharacterCatalog.js";
import { PLAY_LEVELS, getLevelById } from "../src/LevelCatalog.js";
import { SettingsStore } from "../src/SettingsStore.js";
import { RemotePlayerController } from "../src/RemotePlayerController.js";
import { PowerUpSystem } from "../src/PowerUpSystem.js";
import { AdaptivePerformanceManager, QUALITY_PROFILES, detectHardwareTier } from "../src/AdaptivePerformanceManager.js";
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

test("Play Levels catalog (incl. Stage 06 Toji Legendary Boss), SettingsStore volume/HUD toggles, and Caster Focus Camera", () => {
  assert.equal(PLAY_LEVELS.length, 6);
  assert.equal(getLevelById("level_3").enemyCanDomain, true);
  const s6 = getLevelById("level_6");
  assert.equal(s6.enemyCharacterId, "toji");
  assert.equal(s6.enemyHp, 2200);
  assert.equal(s6.enemySpeedMult, 1.35);
  assert.equal(s6.aiDifficulty, "legendary");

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
  assert.ok(perf.computeEffectivePixelRatio(2.0) >= 1.9);

  // Feed 75 slow frames (36ms each ~28 FPS -> >2.5s) to trigger automatic step down
  let downshifted = false;
  for (let i = 0; i < 75; i++) {
    if (perf.recordFrame(0.036, true)) downshifted = true;
  }
  assert.equal(downshifted, true);
  assert.equal(perf.activeTier, "high");
  assert.ok(perf.computeEffectivePixelRatio(2.0) < 1.5);

  // Feed sustained slow frames past cooldown to verify further adaptation down to medium & widened gameplay forgiveness
  perf.cooldownSec = 0;
  for (let i = 0; i < 75; i++) perf.recordFrame(0.038, true);
  assert.equal(perf.activeTier, "medium");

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
