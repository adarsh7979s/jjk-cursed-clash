/**
 * CombatController.js
 * Coordinates singleplayer (Levels & Free Practice) AND 1v1 Host-Authoritative Multiplayer!
 * Supports Gojo vs Sukuna / mirror fights, Special Focus Camera, full ability & Domain sync,
 * and smooth client visuals/VFX/Audio playback on Guest peers.
 */

import * as THREE from "three";
import { MOVE_DEFS, getMoveTable, getMovePhase } from "./AttackSystem.js";
import { ComboSystem } from "./ComboSystem.js";
import { HitDetectionSystem } from "./HitDetectionSystem.js";
import { AbilitySystem } from "./AbilitySystem.js";
import { DomainExpansionSystem } from "./DomainExpansionSystem.js";
import { EnemyAIController } from "./EnemyAIController.js";
import { PlayerController } from "./PlayerController.js";
import { RemotePlayerController } from "./RemotePlayerController.js";
import { getCharacterProfile, getAbilitySlotConfig } from "./CharacterCatalog.js";
import { PowerUpSystem } from "./PowerUpSystem.js";
import { SpecialPowerEngine } from "./SpecialPowerEngine.js";
import { FLIPBOOK_ROWS } from "./FlipbookVFXPool.js";

const _CC_POPUP_POS = new THREE.Vector3();
const _CC_KO_ANCHOR = new THREE.Vector3();
const _CC_WALL_POS = new THREE.Vector3();
const _CC_CLASH_MID = new THREE.Vector3();
const _CC_CANCEL_POS = new THREE.Vector3();
const _CC_CAM_SHIFT = new THREE.Vector3();

export function computeKoTimeScale(koElapsed) {
  const t = Math.max(0, Number(koElapsed) || 0);
  if (t < 0.14) return 0.04;
  if (t < 1.25) {
    const p = (t - 0.14) / 1.11;
    return 0.22 + (0.42 - 0.22) * (p * p);
  }
  if (t < 1.75) {
    const u = (t - 1.25) / 0.50;
    return 0.42 + (1.0 - 0.42) * u;
  }
  return 1.0;
}

export class CombatController {
  constructor({ scene, arena, cameraController, vfxManager, audioManager, inputManager, hud, networkClient = null, onLevelComplete = null }) {
    this.scene = scene;
    this.arena = arena;
    this.cam = cameraController;
    this.vfx = vfxManager;
    this.audio = audioManager;
    this.input = inputManager;
    this.hud = hud;
    this.network = networkClient;
    this.onLevelComplete = onLevelComplete;

    this.combo = new ComboSystem();
    this.hitDetect = new HitDetectionSystem();
    this.abilities = new AbilitySystem();
    this.domain = new DomainExpansionSystem();
    this.powerUps = new PowerUpSystem();
    this.powerEngine = new SpecialPowerEngine(this.scene, this.cam, this.audio, {
      flipbookPool: this.vfx?.flipbook,
    });
    this.ai = new EnemyAIController("normal");

    this.player = null;
    this.enemy = null;
    this.playerCtrl = null;
    this.remoteCtrl = null;
    this.currentLevel = null;

    this.netMode = "offline"; // offline | online_host | online_guest
    this.hostSyncAccum = 0;
    this.guestInputAccum = 0;
    this.latestNetState = null;
    this.netGuestCombo = null;
    this.netGuestDomain = null;

    this.isPractice = false;
    this.isPaused = false;
    this.inMenu = false;
    this.matchPhase = "countdown"; // menu | countdown | fighting | round_ko | continue | result
    this.bestOf = 1;
    this.roundNumber = 1;
    this.p1Rounds = 0;
    this.p2Rounds = 0;
    this.roundKoTimer = 0;
    this.koElapsed = 0;
    this.continueTimer = 0;
    this.trainingConfig = { dummyMode: "PASSIVE", meterMode: "NORMAL", telemetryEnabled: true };
    this._trainingMeterTimer = 0;
    this._trainingLastResetTapMs = 0;
    this._trainingLastCe = 100;
    this._trainingLastDom = 100;
    this.continueActive = false;
    this.countdownTimer = 2.6;
    this.lastBeepCount = 4;
    this.roundTimer = 99.0;
    this.hitStopTimer = 0;

    this.specialSlowMoTimer = 0;
    this.specialSlowMoScale = 1.0;

    this.stats = { damageDealt: 0, maxCombo: 0, perfectCount: 0, abilitiesUsed: 0 };
    this.p2Stats = { damageDealt: 0, maxCombo: 0, perfectCount: 0, abilitiesUsed: 0 };

    this._tmpBasePos = new THREE.Vector3();
    this._tmpTipPos = new THREE.Vector3();
    this._tmpPopupPos = _CC_POPUP_POS;

    this._wireUltimateDirectorEvents();
    this._wireSystemEvents();
    this._wireNetworkEvents();
  }

  _wireUltimateDirectorEvents() {
    this.cam.ultimateDirector?.setEventHandler?.((evt, data) => {
      if (evt === "phase1_start") {
        this.hud.setCinematicUltState?.({ active: true, letterbox: true, hideHud: true });
        this.hud.showSpecialFocusBanner?.(data.title, data.attacker?.name || "ULTIMATE", data.colorCss || "#54e8ff", 1.8);
        if (data.attacker) this.vfx.spawnSpecialAuraBurst?.(data.attacker.pos, data.colorHex || 0x54e8ff, 1.45);
      } else if (evt === "lens_slash") {
        this.vfx.spawnFurySlashLine?.(data.lensPos);
        const yawRef = data.mode === "attacker_fpv" ? (data.attacker?.yaw || 0) : (data.victim?.yaw || 0);
        this.vfx.spawnSlashArc?.(data.lensPos, yawRef + Math.random() * 1.4, data.colorHex || 0xff1e3e, true);
      } else if (evt === "phase3_impact") {
        this.hitStopTimer = Math.max(this.hitStopTimer, data.hitStop || 0.09);
        this.cam.addShake(0.45, 0.34);
        const overlayCss = data.mode === "attacker_fpv"
          ? "rgba(255, 224, 128, 0.28)"
          : "rgba(255, 72, 108, 0.44)";
        this.hud.triggerCinematicImpactOverlay?.(overlayCss, 0.30);
        if (data.lensImpactPos) {
          this.vfx.spawnHitBurst?.(data.lensImpactPos, data.colorHex || 0xff4868, 1.0);
          this.vfx.spawnRing?.(data.lensImpactPos, 0xffffff, 1.45, 0.26);
        }
      } else if (evt === "phase4_start" || evt === "cleanup") {
        this.hud.setCinematicUltState?.({ active: false, letterbox: false, hideHud: false });
      }
    });
  }

  _startFirstPersonUlt(caster, abilityId, title, overrides = {}) {
    if (this.isPractice || !caster || !this.cam.ultimateDirector?.enabled) return false;
    const victim = caster === this.player ? this.enemy : this.player;
    if (!victim || victim.health?.isDead()) return false;
    const prof = getCharacterProfile(caster.characterId || "gojo");
    const abilityConfig = overrides.abilityConfig || getAbilitySlotConfig(prof, abilityId);
    const cfg = prof.firstPersonUltConfig || {};
    return this.cam.ultimateDirector.trigger({
      attacker: caster,
      victim,
      player: this.localFighter,
      enemy: this.remoteFighter,
      abilityId,
      abilityConfig,
      title,
      colorCss: overrides.colorCss || cfg.colorCss || prof.theme?.primaryCss || "#54e8ff",
      colorHex: overrides.colorHex ?? cfg.colorHex ?? prof.theme?.primaryHex ?? 0x54e8ff,
      choreographyMode: overrides.choreographyMode || cfg.choreographyMode || "generic",
      targetSocket: overrides.targetSocket || cfg.targetSocket || "Chest",
      phase2Duration: overrides.phase2Duration ?? cfg.phase2Duration ?? 1.75,
      phase2TimeScale: overrides.phase2TimeScale ?? cfg.phase2TimeScale ?? 1.0,
      forceUnmask: overrides.forceUnmask ?? cfg.forceUnmask ?? false,
    });
  }

  applyAdaptiveTuning(tuning, qualityProfile = null) {
    if (tuning) {
      this.hitDetect?.setParryWindow?.(tuning.parryWindowSec);
      this.input?.setBufferWindow?.(tuning.inputBufferSec);
      if (this.playerCtrl) this.playerCtrl.autoFaceDist = tuning.autoFaceDist;
      this.ai?.setAdaptivePressure?.(tuning.aiPressureMult);
      if (this.powerUps) this.powerUps.cadenceMult = tuning.powerUpCadenceMult || 1.0;
    }
    if (qualityProfile) {
      this.hud?.setMaxPopupCount?.(qualityProfile.maxPopupCount);
    }
  }

  get localFighter() {
    return this.netMode === "online_guest" ? this.enemy : this.player;
  }

  get remoteFighter() {
    return this.netMode === "online_guest" ? this.player : this.enemy;
  }

  _netEmit(evtName, evtData = {}) {
    if (this.netMode === "online_host" && this.network) {
      this.network.sendCombatEvent(evtName, evtData);
    }
  }

  _wireNetworkEvents() {
    if (!this.network) return;
    this.network.on("relay:input", (pkt) => {
      if (this.netMode === "online_host" && this.remoteCtrl) {
        this.remoteCtrl.applyRemotePacket(pkt);
      }
    });
    this.network.on("relay:state", (snap) => {
      if (this.netMode === "online_guest") {
        this.latestNetState = snap;
      }
    });
    this.network.on("relay:event", (msg) => {
      if (this.netMode === "online_guest") {
        this._handleGuestRemoteEvent(msg.evtName, msg.evtData || {});
      }
    });
  }

  setFighters(playerFighter, enemyFighter, autoStart = true) {
    if (this.player && this.player !== playerFighter) {
      this.player.dispose?.();
    }
    if (this.enemy && this.enemy !== enemyFighter) {
      this.enemy.dispose?.();
    }
    this.player = playerFighter;
    this.enemy = enemyFighter;
    this.player.powerEngine = this.powerEngine;
    this.enemy.powerEngine = this.powerEngine;
    this.player.attachInfinityVisual(this.vfx);
    this.enemy.attachInfinityVisual?.(this.vfx);
    this.playerCtrl = new PlayerController(this.localFighter, this.input);
    this.hud.syncCharacterTheme?.(this.localFighter, this.remoteFighter);
    if (autoStart) {
      this.startMatch();
    } else {
      this.enterMenuMode();
    }
  }

  enterMenuMode() {
    this.netMode = "offline";
    this.menuMode = "menu";
    this.remoteCtrl = null;
    this.latestNetState = null;
    this.inMenu = true;
    this.isPaused = false;
    this.matchPhase = "menu";
    this.abilities.reset();
    this.domain.reset();
    this.arena.setDomainActive?.(false);
    this.arena.setArenaTheme?.(this.lastArenaId || "twilight_courtyard");
    this.vfx.clearAbilityVisuals();
    this.powerEngine?.resetAll();
    this.cam.ultimateDirector?.forceAbort?.();
    this.hud.clearPopups?.();
    this.player?.reset(0, 1.4, 0.28, this.player.health.maxHp);
    if (this.enemy) {
      this.enemy.root.visible = false;
    }
    this.hud.showCountdown("", false);
    this.hud.hideContinue?.();
    this.hud.hideResult();
    if (this.player) {
      this.playerCtrl = new PlayerController(this.player, this.input);
      this.cam.focusOnCaster(this.player, 999, 3.45, 0.04, true);
    }
  }

  _syncSelectStagePositions() {
    if (!this.player) return;
    const aspect = this.cam?.camera?.aspect || 1.77;
    const spread = aspect < 1.0 ? 0.45 : aspect < 1.35 ? 1.02 : aspect >= 2.0 ? 1.44 : 1.22;
    this.player.reset(-spread, 0.25, 0.26, this.player.health.maxHp);
    this.player.root.visible = true;
    if (this.enemy) {
      this.enemy.reset(spread, 0.25, -0.26, this.enemy.health.maxHp);
      this.enemy.root.visible = true;
    }
  }

  _syncSelectStagePositionsIfNeeded() {
    if (!this.player) return;
    const aspect = this.cam?.camera?.aspect || 1.77;
    const spread = aspect < 1.0 ? 0.45 : aspect < 1.35 ? 1.02 : aspect >= 2.0 ? 1.44 : 1.22;
    if (Math.abs(this.player.pos.x + spread) > 0.04) {
      this.player.pos.x = -spread;
      if (this.player.root) this.player.root.position.x = -spread;
    }
    if (this.enemy && Math.abs(this.enemy.pos.x - spread) > 0.04) {
      this.enemy.pos.x = spread;
      if (this.enemy.root) this.enemy.root.position.x = spread;
    }
  }

  setMenuPreviewMode(mode = "menu", arenaId = null) {
    this.menuMode = mode;
    this.cam?.resetKoChoreography?.();
    if (arenaId) {
      this.arena.setArenaTheme?.(arenaId);
    }
    if (!this.inMenu || !this.player) return;
    if (mode === "select") {
      this._selAuraTimer = 0;
      this.vfx.clearAbilityVisuals?.();
      this._syncSelectStagePositions();
      this.cam.focusOnCaster(this.player, 999, 3.92, 0.0, "select");
    } else {
      this.player.reset(0, 1.4, 0.28, this.player.health.maxHp);
      if (this.enemy) this.enemy.root.visible = false;
      this.cam.focusOnCaster(this.player, 999, 3.45, 0.04, true);
    }
  }

  triggerPreviewLockInPose(colorHex = 0x38bdf8, who = "p1") {
    const target = who === "p2" && this.enemy ? this.enemy : this.player;
    if (!target) return;
    target.previewHoldTimer = 0.78;
    if (target.actions?.Kaioken) {
      target.playOneShotAnim("Kaioken", 0.06, 1.15);
    } else if (target.actions?.PowerUp_Roar) {
      target.playOneShotAnim("PowerUp_Roar", 0.08, 1.15);
    } else if (target.actions?.Punch_Heavy) {
      target.playOneShotAnim("Punch_Heavy", 0.06, 1.1);
    } else if (target.actions?.Punch_Cross) {
      target.playOneShotAnim("Punch_Cross", 0.06, 1.1);
    }
    this.vfx?.spawnSpecialAuraBurst?.(target.pos, colorHex, 1.1);
    this.audio.playDodge?.(true);
  }

  setPaused(paused) {
    if (this.netMode !== "offline") return; // Don't freeze real-time multiplayer via pause modal
    this.isPaused = !!paused;
  }

  _triggerCasterFocus(caster, label, colorCss, colorHex, duration = 0.65, dist = 2.85, slowScale = 0.45, forceCam = false) {
    const isLocalCaster = caster === this.localFighter;
    if (isLocalCaster || forceCam) {
      this.cam.focusOnCaster?.(caster, duration, dist, 0.35);
    }
    this.specialSlowMoTimer = Math.max(this.specialSlowMoTimer, duration * 0.62);
    this.specialSlowMoScale = Math.min(this.specialSlowMoScale, slowScale);
    this.vfx.spawnSpecialAuraBurst?.(caster.pos, colorHex, 1.25);
    this.hud.showSpecialFocusBanner?.(label, caster.name, colorCss, duration + 0.35);
    this._netEmit("focus", { side: caster === this.player ? 1 : 2, label, colorCss, colorHex, duration, dist, slowScale, forceCam });
  }

  _wireSystemEvents() {
    this.abilities.setListener((type, payload) => {
      const caster = payload?.caster;
      const side = caster === this.player ? 1 : 2;
      const isLocalCaster = this.netMode === "online_guest" ? side === 2 : side === 1;
      const statBucket = side === 1 ? this.stats : this.p2Stats;

      if (type === "infinity_start") {
        if (caster === this.player) this.ai?.recordPlayerAction?.("special", "infinity");
        this.audio.playInfinity(isLocalCaster);
        this.vfx.spawnRing(caster.pos, 0x52e8ff, 2.5, 0.4);
        this._triggerCasterFocus(caster, "LIMITLESS · INFINITY", "#4be5ff", 0x4be5ff, 0.62, 2.75, 0.48);
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "infinity_start", side, pos: { x: caster.pos.x, y: caster.pos.y, z: caster.pos.z } });
      } else if (type === "blue_spawn") {
        if (caster === this.player) this.ai?.recordPlayerAction?.("special", "blue");
        this.audio.playBlue(isLocalCaster);
        const uid = `${payload.pos.x}:${payload.pos.z}:${Math.random()}`;
        this.vfx.spawnBlueVortex(uid, payload.pos, payload.duration);
        this._triggerCasterFocus(caster, "CURSED TECHNIQUE · BLUE", "#38d0ff", 0x38d0ff, 0.52, 3.1, 0.52);
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "blue_spawn", side, uid, pos: payload.pos, duration: payload.duration });
      } else if (type === "red_charge") {
        if (caster === this.player) this.ai?.recordPlayerAction?.("special", "red");
        this.vfx.spawnHitBurst(payload.pos, 0xff3555, 0.9);
        this._triggerCasterFocus(caster, "CURSED REVERSAL · RED", "#ff4262", 0xff2848, 0.56, 2.95, 0.42);
        this._netEmit("ability", { subType: "red_charge", side, pos: payload.pos });
      } else if (type === "red_detonate") {
        this.audio.playRed(isLocalCaster);
        this.vfx.spawnRedBlast(payload.pos);
        this.cam.addShake(0.26, 0.24);
        this.hud.triggerScreenFlash("rgba(255, 55, 85, 0.34)", 0.16);
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "red_detonate", side, pos: payload.pos });
      } else if (type === "purple_prep") {
        if (caster === this.player) this.ai?.recordPlayerAction?.("special", "purple");
        this.audio.playPurplePrep(isLocalCaster);
        this.vfx.spawnHollowPurpleOrb("purple_main", caster.pos, payload.prepTime);
        const startedFp = this._startFirstPersonUlt(caster, "purple", "IMAGINARY TECHNIQUE · HOLLOW PURPLE", {
          choreographyMode: "projectile_rush",
          colorCss: "#d48cff",
          colorHex: 0xb94eff,
          phase2Duration: 1.85,
          forceUnmask: true,
        });
        if (!startedFp) {
          this._triggerCasterFocus(caster, "IMAGINARY TECHNIQUE · HOLLOW PURPLE", "#d48cff", 0xb94eff, 0.92, 2.65, 0.32, true);
        }
        this.hud.triggerScreenFlash("rgba(165, 90, 255, 0.26)", 0.24);
        this._netEmit("ability", { subType: "purple_prep", side, pos: { x: caster.pos.x, y: caster.pos.y, z: caster.pos.z }, prepTime: payload.prepTime });
      } else if (type === "purple_launch") {
        this.audio.playPurpleLaunch();
        if (!this.cam.ultimateDirector?.isActive()) this.cam.clearFocus();
        this.cam.addShake(0.28, 0.22);
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "purple_launch", side, pos: payload.pos, dir: payload.dir, speed: payload.speed });
      } else if (type === "purple_move") {
        this.vfx.updateHollowPurpleOrb("purple_main", payload.pos, true);
        if (this.cam.ultimateDirector?.abilityId === "purple") {
          this.cam.ultimateDirector.setTrackedProjectilePos?.(payload.pos);
        }
      } else if (type === "purple_impact") {
        if (this.cam.ultimateDirector?.abilityId === "purple") {
          this.cam.ultimateDirector.triggerImpact?.(payload.pos, 0xd068ff);
        }
        this.vfx.spawnHitBurst(payload.pos, 0xd068ff, 2.6);
        this.vfx.spawnRing(payload.pos, 0xb85eff, 8.2, 0.45, 0, Math.PI / 2);
        this.hud.triggerScreenFlash("rgba(195, 95, 255, 0.45)", 0.25);
        this.cam.addShake(0.38, 0.32);
        this._netEmit("ability", { subType: "purple_impact", side, pos: payload.pos });
      } else if (type === "purple_end") {
        this.vfx.removeAbilityVisual("purple_main");
        this._netEmit("ability", { subType: "remove", uid: "purple_main" });

        // ---- SUKUNA SHRINE EVENTS ----
      } else if (type === "overdrive_start") {
        this.audio.playOverdrive(isLocalCaster);
        this.vfx.spawnHitBurst({ x: caster.pos.x, y: caster.pos.y + 1.2, z: caster.pos.z }, 0xff2848, 1.8);
        this.hud.triggerScreenFlash("rgba(255, 36, 68, 0.32)", 0.22);
        this._triggerCasterFocus(caster, "KING OF CURSES · AWAKENING", "#ff4868", 0xff2848, 0.72, 2.75, 0.38);
        if (payload.healAmount > 0) {
          this.hud.spawnWorldPopup(this.cam.camera, this._tmpPopupPos.set(caster.pos.x, caster.pos.y + 2.0, caster.pos.z), `+${Math.round(payload.healAmount)} RCT HEAL`, "callout");
        }
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "overdrive_start", side, pos: { x: caster.pos.x, y: caster.pos.y, z: caster.pos.z }, healAmount: payload.healAmount });
      } else if (type === "dismantle_cast") {
        this.audio.playDismantle(isLocalCaster);
        this._triggerCasterFocus(caster, "SHRINE · DISMANTLE", "#ff4e6a", 0xff2848, 0.48, 3.1, 0.54);
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "dismantle_cast", side });
      } else if (type === "dismantle_launch") {
        this.vfx.spawnDismantleBlade(payload.uid, payload.pos, payload.yaw, payload.tilt);
        this._netEmit("ability", { subType: "dismantle_launch", side, uid: payload.uid, pos: payload.pos, yaw: payload.yaw, tilt: payload.tilt, dir: payload.dir, speed: payload.speed });
      } else if (type === "dismantle_move") {
        if (payload.type === "multiverse_beam_shot") {
          this.powerEngine?.vfx?.updateSignatureProjectile?.(payload.uid, payload.pos);
        } else {
          this.vfx.updateDismantleBlade(payload.uid, payload.pos);
        }
      } else if (type === "dismantle_hit") {
        this.cam.addShake(0.14, 0.14);
        this.vfx.spawnHitBurst(payload.pos, 0xff2848, 1.4);
        this._netEmit("ability", { subType: "dismantle_hit", pos: payload.pos });
      } else if (type === "dismantle_end") {
        this.vfx.removeAbilityVisual(payload.uid);
        this.powerEngine?.vfx?.removeEffect?.(payload.uid);
        this._netEmit("ability", { subType: "remove", uid: payload.uid });
      } else if (type === "cleave_charge") {
        this.audio.playCleave(isLocalCaster);
        const uid = `${payload.pos.x}:${payload.pos.z}:${Math.random()}`;
        this.vfx.spawnCleaveSpiderweb(uid, payload.pos, payload.radius);
        this._triggerCasterFocus(caster, "SHRINE · CLEAVE SPIDERWEB", "#ff3b58", 0xff2848, 0.62, 2.95, 0.40);
        this.hud.triggerScreenFlash("rgba(255, 36, 64, 0.28)", 0.18);
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "cleave_charge", side, uid, pos: payload.pos, radius: payload.radius });
      } else if (type === "cleave_slash") {
        this.vfx.spawnCleaveSlashBurst(payload.pos, payload.isFinal);
        this.cam.addShake(payload.isFinal ? 0.28 : 0.12, payload.isFinal ? 0.24 : 0.12);
        this._netEmit("ability", { subType: "cleave_slash", pos: payload.pos, isFinal: payload.isFinal });
      } else if (type === "fuga_prep") {
        this.audio.playFugaPrep(isLocalCaster);
        this.vfx.spawnFugaOrb(payload.uid, caster.pos, payload.prepTime);
        const startedFp = this._startFirstPersonUlt(caster, "fuga", "DIVINE FLAME · OPEN (FUGA)", {
          choreographyMode: "projectile_rush",
          colorCss: "#ff9c38",
          colorHex: 0xff7a22,
          phase2Duration: 1.95,
        });
        if (!startedFp) {
          this._triggerCasterFocus(caster, "DIVINE FLAME · OPEN (FUGA)", "#ff9c38", 0xff7a22, 1.05, 2.65, 0.28, true);
        }
        this.hud.triggerScreenFlash("rgba(255, 130, 35, 0.30)", 0.26);
        this._netEmit("ability", { subType: "fuga_prep", side, uid: payload.uid, pos: { x: caster.pos.x, y: caster.pos.y, z: caster.pos.z }, prepTime: payload.prepTime });
      } else if (type === "fuga_launch") {
        if (!this.cam.ultimateDirector?.isActive()) this.cam.clearFocus();
        this.cam.addShake(0.24, 0.22);
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "fuga_launch", side, uid: payload.uid, pos: payload.pos, dir: payload.dir, speed: payload.speed });
      } else if (type === "fuga_move") {
        this.vfx.updateFugaOrb(payload.uid, payload.pos, payload.dir, true);
        if (this.cam.ultimateDirector?.abilityId === "fuga") {
          this.cam.ultimateDirector.setTrackedProjectilePos?.(payload.pos);
        }
      } else if (type === "fuga_detonate") {
        if (this.cam.ultimateDirector?.abilityId === "fuga") {
          this.cam.ultimateDirector.triggerImpact?.(payload.pos, 0xff7a22);
        }
        this.audio.playFugaBoom();
        this.vfx.spawnFugaDetonation(payload.pos, payload.radius);
        this.hud.triggerScreenFlash("rgba(255, 148, 52, 0.56)", 0.34);
        this.cam.addShake(0.55, 0.42);
        this._netEmit("ability", { subType: "fuga_detonate", pos: payload.pos, radius: payload.radius });
      } else if (type === "fuga_end") {
        this.vfx.removeAbilityVisual(payload.uid);
        this._netEmit("ability", { subType: "remove", uid: payload.uid });

        // ---- TOJI FUSHIGURO · SORCERER KILLER EVENTS ----
      } else if (type === "heavenly_start") {
        this.audio.playTojiHeavenly?.(isLocalCaster);
        this.vfx.spawnHitBurst({ x: caster.pos.x, y: caster.pos.y + 1.15, z: caster.pos.z }, 0xdc1e3c, 1.7);
        this.vfx.spawnRing(caster.pos, 0xff2848, 3.0, 0.36);
        this.hud.triggerScreenFlash("rgba(220, 22, 52, 0.30)", 0.20);
        this._triggerCasterFocus(caster, "HEAVENLY RESTRICTION · ZERO CE", "#ff3656", 0xdc1e3c, 0.56, 2.75, 0.42);
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "heavenly_start", side, pos: { x: caster.pos.x, y: caster.pos.y, z: caster.pos.z } });
      } else if (type === "nullify_windup") {
        this.audio.playTojiNullify?.(isLocalCaster);
        const tipPos = caster.getSocketWorldPos?.("ISOH_BladeTip") || { x: caster.pos.x, y: 1.25, z: caster.pos.z };
        this.vfx.spawnHitBurst(tipPos, 0xff183a, 1.3);
        this.vfx.spawnRing(caster.pos, 0xff2848, 2.4, 0.32);
        this.hud.spawnWorldPopup(this.cam.camera, this._tmpPopupPos.set(caster.pos.x, caster.pos.y + 2.05, caster.pos.z), "ISOH TELEGRAPH!", "enemy");
        this._netEmit("ability", { subType: "nullify_windup", side, pos: { x: caster.pos.x, y: caster.pos.y, z: caster.pos.z } });
      } else if (type === "nullify_lunge") {
        this.vfx.spawnAfterimage(payload.pos, 0xdc1e3c);
        this.vfx.spawnSlashArc(caster.pos, caster.yaw, 0xff2848, true);
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "nullify_lunge", side, pos: payload.pos, yaw: caster.yaw });
      } else if (type === "nullify_impact") {
        this.vfx.spawnHitBurst(payload.pos, 0xffffff, 2.1);
        this.vfx.spawnRing(payload.pos, 0xff1e3c, 4.2, 0.32);
        this.cam.addShake(0.24, 0.22);
        this.hud.triggerScreenFlash("rgba(255, 28, 60, 0.36)", 0.20);
        this.hud.spawnWorldPopup(this.cam.camera, this._tmpPopupPos.set(payload.victim.pos.x, payload.victim.pos.y + 2.1, payload.victim.pos.z), "BUFFS NULLIFIED!", "callout");
        this._netEmit("ability", { subType: "nullify_impact", side, pos: payload.pos, vPos: { x: payload.victim.pos.x, y: payload.victim.pos.y, z: payload.victim.pos.z } });
      } else if (type === "flyhead_start") {
        this.audio.playTojiFlyHeads?.(isLocalCaster);
        this.vfx.spawnFlyHeadSwarm?.(payload.uid, payload.pos, payload.duration);
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "flyhead_start", side, uid: payload.uid, pos: payload.pos, duration: payload.duration });
      } else if (type === "flyhead_ambush") {
        this.vfx.spawnAfterimage(payload.pos, 0x26082c);
        this.hud.spawnWorldPopup(this.cam.camera, this._tmpPopupPos.set(payload.victim.pos.x, payload.victim.pos.y + 2.1, payload.victim.pos.z), "FLY HEAD BLIND!", "callout");
        this._netEmit("ability", { subType: "flyhead_ambush", side, pos: payload.pos });
      } else if (type === "flyhead_end") {
        this.vfx.removeAbilityVisual(payload.uid);
        this._netEmit("ability", { subType: "remove", uid: payload.uid });
      } else if (type === "chain_windup") {
        this.vfx.spawnRing(payload.pos, 0xdc1e3c, 2.2, 0.20);
      } else if (type === "chain_sweep") {
        this.audio.playTojiChain?.(isLocalCaster);
        this.vfx.spawnChainWhip?.(payload.uid, payload.pos, payload.yaw, payload.radius);
        this.cam.addShake(0.20, 0.16);
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "chain_sweep", side, uid: payload.uid, pos: payload.pos, yaw: payload.yaw, radius: payload.radius });
      } else if (type === "chain_end") {
        this.vfx.removeAbilityVisual(payload.uid);
      } else if (type === "fury_windup") {
        this.audio.playTojiFuryWindup?.(isLocalCaster);
        const tipPos = caster.getSocketWorldPos?.("ISOH_BladeTip") || { x: caster.pos.x, y: 1.25, z: caster.pos.z };
        this.vfx.spawnHitBurst(tipPos, 0xff1638, 1.8);
        this.hud.triggerScreenFlash("rgba(220, 20, 48, 0.44)", 0.32);
        const startedFp = this._startFirstPersonUlt(caster, "fury_cut", "FURY CUT: OMNIDIRECTIONAL BLITZ", {
          choreographyMode: "blitz_hops",
          targetSocket: "ISOH_BladeTip",
          colorCss: "#ff2c4c",
          colorHex: 0xff1638,
          phase2Duration: 2.35,
          phase2TimeScale: 0.92,
        });
        if (!startedFp) {
          this.specialSlowMoScale = 0.28;
          this.specialSlowMoTimer = 0.36;
          this._triggerCasterFocus(caster, "FURY CUT · OMNIDIRECTIONAL BLITZ", "#ff2c4c", 0xff1638, 0.42, 2.85, 0.35, true);
        }
        statBucket.abilitiesUsed += 1;
        this._netEmit("ability", { subType: "fury_windup", side, pos: tipPos });
      } else if (type === "fury_hop") {
        this.audio.playTojiFurySlash?.();
        this.vfx.spawnAfterimage(payload.prevPos, 0x990f28);
        this.vfx.spawnSlashArc(payload.newPos, caster.yaw, payload.hopIndex % 2 === 0 ? 0xff1e3e : 0xeaf4ff, true);
        this.vfx.spawnFurySlashLine?.(payload.targetPos);
        if (this.cam.ultimateDirector?.abilityId === "fury_cut") {
          this.cam.ultimateDirector.notifyAttackLaunch?.();
          this.cam.ultimateDirector.setTrackedProjectilePos?.({ x: payload.newPos.x, y: payload.newPos.y + 1.15, z: payload.newPos.z });
          this.cam.ultimateDirector.notifyHopSlash?.(payload.newPos, payload.hopIndex % 2 === 0 ? 0xff1e3e : 0xeaf4ff);
        }
        this.cam.addShake(0.08, 0.08);
        this._netEmit("ability", { subType: "fury_hop", side, prevPos: payload.prevPos, newPos: payload.newPos, yaw: caster.yaw, targetPos: payload.targetPos, hopIndex: payload.hopIndex });
      } else if (type === "fury_finisher_pose") {
        const tipPos = caster.getSocketWorldPos?.("ISOH_BladeTip") || payload.caster.pos;
        this.vfx.spawnHitBurst(tipPos, 0xffffff, 1.5);
        if (this.cam.ultimateDirector?.abilityId === "fury_cut") {
          this.cam.ultimateDirector.setTrackedProjectilePos?.({ x: caster.pos.x, y: caster.pos.y + 1.25, z: caster.pos.z });
        }
        this.audio.playTojiNullify?.(false);
        this._netEmit("ability", { subType: "fury_finisher_pose", side, pos: tipPos });
      } else if (type === "fury_shatter") {
        if (this.cam.ultimateDirector?.abilityId === "fury_cut") {
          this.cam.ultimateDirector.triggerImpact?.(payload.pos, 0xff1638);
        }
        this.audio.playBlackFlash?.();
        this.vfx.shatterFurySlashDome?.(payload.pos);
        this.hud.triggerScreenFlash("rgba(255, 255, 255, 0.45)", 0.25);
        this.cam.addShake(0.45, 0.34);
        this._netEmit("ability", { subType: "fury_shatter", side, pos: payload.pos });
      } else if (type === "rival_pulse_detonate") {
        this.audio.playRed(false);
        this.vfx.spawnHitBurst(payload.pos, 0xff2850, 1.8);
        this.vfx.spawnRing(payload.pos, 0xff2850, 4.8, 0.34);
      } else if (type === "rival_wave_prep") {
        this.vfx.spawnHollowPurpleOrb("rival_wave", caster.pos, 0.25);
      } else if (type === "rival_wave_move") {
        this.vfx.updateHollowPurpleOrb("rival_wave", payload.pos, true);
      } else if (type === "rival_wave_end") {
        this.vfx.removeAbilityVisual("rival_wave");
      } else if (type === "sig_cast") {
        const cProf = getCharacterProfile(caster?.characterId || "iron_man");
        const execCfg = cProf.specialExecutors?.[payload.abilityId] || {};
        const abSlotCfg = getAbilitySlotConfig(cProf, payload.abilityId);
        const allowFpv = !!abSlotCfg?.enableFpvUltimate;
        let oppTarget = caster === this.player ? (this.isPractice ? null : this.enemy) : this.player;
        if (!oppTarget && this.isPractice && this.arena?.dummies?.length) {
          const near = this.arena.dummies.reduce((a, b) => (a.root.position.distanceTo(caster.pos) <= b.root.position.distanceTo(caster.pos) ? a : b));
          oppTarget = { id: "dummy_target", pos: near.root.position, yaw: 0, health: { isDead: () => false } };
        }
        this.powerEngine?.handleSignatureEvent(payload, oppTarget, this.vfx);

        const isTriggerPhase = [
          "buff", "charge", "windup", "gatling", "missiles", "volley",
          "instant_vanish", "dash_start", "burst_start", "beam_charge", "ultimate_windup", "axe_windup",
        ].includes(payload.phase);
        if (isTriggerPhase) {
          if (caster === this.player) this.ai?.recordPlayerAction?.("special", payload.abilityId);
          statBucket.abilitiesUsed += 1;
          this.audio.playMultiverseCallout?.(execCfg.sfxKey || "blue", execCfg.callout || payload.spec?.name || "", 1.0, isLocalCaster || allowFpv);
          if (payload.phase === "ultimate_windup" && allowFpv) {
            const startedFp = this._startFirstPersonUlt(caster, payload.abilityId, payload.spec?.name?.toUpperCase() || execCfg.callout || "ULTIMATE", {
              abilityConfig: abSlotCfg,
            });
            if (!startedFp) {
              const ultDist = payload.abilityId === "bajrang_gun" ? 4.65 : null;
              this.cam.ultimateDirector?.triggerFirstPersonUltimate?.(caster, payload.abilityId === "bajrang_gun" ? 2.15 : 1.05, oppTarget, ultDist);
            }
          } else {
            this._triggerCasterFocus(
              caster,
              payload.spec?.name?.toUpperCase() || execCfg.callout || "SIGNATURE POWER",
              execCfg.colorCss || cProf.theme?.primaryCss || "#50ecff",
              execCfg.colorHex || cProf.theme?.primaryHex || 0x50ecff,
              0.52,
              2.95,
              0.48
            );
          }
        }
        if (payload.phase === "luffy_storm_start" && allowFpv) {
          if (this.cam.ultimateDirector?.abilityId === payload.abilityId) {
            this.cam.ultimateDirector.notifyAttackLaunch?.();
          } else if (!this.cam.ultimateDirector?.isActive()) {
            this.cam.ultimateDirector?.triggerFirstPersonUltimate?.(caster, payload.duration || 1.75, oppTarget, 4.65);
          }
        } else if (payload.phase === "luffy_storm_tick") {
          this.audio.playSwing?.(false, false);
          if (allowFpv && this.cam.ultimateDirector?.abilityId === payload.abilityId) {
            this.cam.ultimateDirector.notifyHopSlash?.(payload.pos, 0xff4262);
          }
        }
        if (payload.phase === "beam_fire" && !allowFpv) {
          this.hud.triggerScreenFlash?.(cProf.theme?.flashRgba || "rgba(80,236,255,0.34)", 0.25);
        }
        if (payload.phase === "ultimate_impact") {
          if (allowFpv && this.cam.ultimateDirector?.abilityId === payload.abilityId) {
            this.cam.ultimateDirector.notifyAttackLaunch?.();
            this.cam.ultimateDirector.triggerImpact?.(payload.pos, execCfg.colorHex);
          }
          this.audio.playMultiverseCallout?.(execCfg.sfxKey || "fugaBoom", "", 1.0, false);
          this.hud.triggerScreenFlash?.("rgba(255, 255, 255, 0.42)", 0.28);
          this.cam.addShake(0.45, 0.34);
        } else if (payload.phase === "axe_launch" || payload.phase === "axe_caught") {
          this.audio.playSwing?.(false, payload.phase === "axe_launch");
        } else if (payload.phase === "burst_hit" && (payload.abilityId === "frost_cleave" || payload.abilityId === "leviathan_cyclone")) {
          this.audio.playHit?.(true, true, false);
        }
      }
    });

    this.domain.setListener((type, data) => {
      if (type === "domain_intro") {
        const isShrine = data.spec.id === "malevolent_shrine";
        const caster = data.caster;
        const side = caster === this.player ? 1 : 2;
        const dProf = getCharacterProfile(caster?.characterId || "gojo");
        const opp = caster === this.player ? (this.isPractice ? null : this.enemy) : this.player;
        this.audio.playDomainIntro(data.spec.id, side === 1);
        const startedFp = this._startFirstPersonUlt(caster, data.spec.id, `DOMAIN EXPANSION · ${data.spec.name}`, {
          abilityConfig: dProf?.slots?.domain,
          choreographyMode: "projectile_rush",
          targetSocket: isShrine ? "Chest" : "Head",
          colorCss: isShrine ? "#ff4262" : "#b87cff",
          colorHex: isShrine ? 0xff2848 : 0xc270ff,
          phase2Duration: (data.spec.activationFreezeDuration || 1.35) + 0.35,
          forceUnmask: !isShrine,
        });
        if (startedFp && caster === this.localFighter && opp) {
          this.cam.ultimateDirector?.notifyAttackLaunch?.();
          this.powerEngine?.handleSignatureEvent({
            phase: "domain_attacker_fpv",
            abilityId: data.spec.id,
            caster,
            duration: data.spec.activationFreezeDuration || 1.35,
          }, opp, this.vfx);
        } else if (!startedFp) {
          this.cam.setCinematicMode("domain_intro", caster);
        }
        this.arena.setDomainActive(true, data.spec);
        this.hud.triggerScreenFlash(isShrine ? "rgba(255, 42, 62, 0.58)" : "rgba(145, 195, 255, 0.55)", 0.36);
        this.hud.showSpecialFocusBanner?.(data.spec.name, data.spec.subtitle, isShrine ? "#ff4262" : "#b87cff", 1.32);
        this.vfx.spawnRing(data.origin, isShrine ? 0xff2848 : 0xc270ff, 7.0, 0.65);
        if (side === 1) this.stats.abilitiesUsed += 1;
        else this.p2Stats.abilitiesUsed += 1;
        this._netEmit("domain", { subType: "intro", domainId: data.spec.id, casterSide: side, origin: data.origin, isShrine, spec: data.spec });
      } else if (type === "domain_active") {
        const isShrine = data.spec.id === "malevolent_shrine";
        const side = data.caster === this.player ? 1 : 2;
        if (this.cam.ultimateDirector?.abilityId === data.spec.id) {
          const opp = data.caster === this.player ? this.enemy : this.player;
          const impPos = data.caster === this.localFighter && opp
            ? { x: opp.pos.x, y: (opp.pos.y || 0) + 1.24, z: opp.pos.z }
            : (data.caster?.pos || data.origin);
          this.cam.ultimateDirector.triggerImpact?.(impPos, isShrine ? 0xff2848 : 0x52e8ff);
        }
        this.cam.setCinematicMode("domain_active", data.caster);
        this.cam.addShake(0.36, 0.22);
        this.vfx.spawnRing(data.origin, isShrine ? 0xff6238 : 0x52e8ff, 14.0, 0.65);
        this._netEmit("domain", { subType: "active", casterSide: side, origin: data.origin, isShrine });
      } else if (type === "domain_outro") {
        this.audio.playDomainEnd();
        this.hud.triggerScreenFlash("rgba(220, 235, 255, 0.48)", 0.26);
        this.arena.setDomainActive(false);
        this.cam.setCinematicMode("none");
        this._netEmit("domain", { subType: "outro" });
      } else if (type === "domain_force_clear" || type === "domain_ended") {
        this.arena.setDomainActive(false);
        this.cam.setCinematicMode("none");
        this._netEmit("domain", { subType: "clear" });
      }
    });
  }

  startMatch(difficultyOrLevel = null, fallbackArenaId = null) {
    this.netMode = "offline";
    this.remoteCtrl = null;
    this.latestNetState = null;
    this.inMenu = false;
    this.isPaused = false;
    this.isPractice = false;
    this.continueActive = false;
    this.continueTimer = 0;
    this.roundKoTimer = 0;
    this.koElapsed = 0;
    this.cam?.resetKoChoreography?.();

    let levelSpec = this.currentLevel;
    if (difficultyOrLevel && typeof difficultyOrLevel === "object") {
      levelSpec = difficultyOrLevel;
      this.currentLevel = levelSpec;
      this.ai.setLevelModifiers(levelSpec);
    } else if (typeof difficultyOrLevel === "string") {
      this.currentLevel = null;
      levelSpec = null;
      this.ai.setDifficulty(difficultyOrLevel);
    }

    if (fallbackArenaId) {
      this.lastArenaId = fallbackArenaId;
    } else if (levelSpec?.arenaId) {
      this.lastArenaId = levelSpec.arenaId;
    }

    this.bestOf = levelSpec?.bestOf || 1;
    this.roundNumber = 1;
    this.p1Rounds = 0;
    this.p2Rounds = 0;

    this.arena.setArenaTheme?.(levelSpec?.arenaId || this.lastArenaId || "twilight_courtyard");
    this.arena.setPracticeMode(false);
    this.hud.setPracticeModeUI(false, levelSpec);
    this.hud.hideContinue?.();
    this._resetFightersAndSystems(levelSpec);

    this.matchPhase = "countdown";
    this.countdownTimer = 2.6;
    this.lastBeepCount = 4;
    this.roundTimer = levelSpec?.roundTime || 99.0;

    if (levelSpec?.introQuote && this.enemy) {
      const eProf = getCharacterProfile(this.enemy.characterId || "gojo");
      this.hud.showSpecialFocusBanner?.(levelSpec.introQuote, eProf.name, eProf.theme.primaryCss, 1.5);
    }
  }

  startMultiplayerMatch(role, arenaId = null) {
    this.netMode = role === "host" ? "online_host" : "online_guest";
    this.inMenu = false;
    this.isPaused = false;
    this.isPractice = false;
    this.currentLevel = null;
    this.latestNetState = null;
    this.netGuestCombo = null;
    this.netGuestDomain = null;
    this.hostSyncAccum = 0;
    this.guestInputAccum = 0;
    if (arenaId) this.lastArenaId = arenaId;
    this.arena.setArenaTheme?.(arenaId || this.lastArenaId || "twilight_courtyard");

    this.arena.setPracticeMode(false);
    this.hud.setPracticeModeUI(false, null, role === "host" ? "ONLINE 1V1 · HOST" : "ONLINE 1V1 · GUEST");
    this._resetFightersAndSystems(null);

    this.playerCtrl = new PlayerController(this.localFighter, this.input);
    this.remoteCtrl = this.netMode === "online_host" ? new RemotePlayerController(this.enemy) : null;
    this.hud.syncCharacterTheme?.(this.localFighter, this.remoteFighter);
    this.cam.resetBehindPlayer(this.localFighter, this.remoteFighter);

    this.matchPhase = "countdown";
    this.countdownTimer = 2.6;
    this.lastBeepCount = 4;
    this.roundTimer = 99.0;
  }

  startPractice(arenaId = null) {
    this.netMode = "offline";
    this.remoteCtrl = null;
    this.latestNetState = null;
    this.inMenu = false;
    this.isPaused = false;
    this.isPractice = true;
    this._trainingMeterTimer = 0;
    this._trainingLastResetTapMs = 0;
    if (arenaId) this.lastArenaId = arenaId;
    this.arena.setArenaTheme?.(arenaId || this.lastArenaId || "twilight_courtyard");
    this.arena.setPracticeMode(true);
    this.hud.setPracticeModeUI(true, null);

    this._resetFightersAndSystems(null);
    this.player.energy.ce = 100;
    this.player.energy.domainCharge = 100;
    this._trainingLastCe = 100;
    this._trainingLastDom = 100;
    this.matchPhase = "fighting";
    this.countdownTimer = 0;
    this.roundTimer = 99.0;
    this.hud.showCountdown("", false);
    this.hud.syncTrainingLabUI?.(this.trainingConfig);
  }

  setTrainingOption(key, value) {
    if (!this.trainingConfig) return;
    this.trainingConfig[key] = value;
    this._trainingMeterTimer = 0;
    if (key === "dummyMode" && this.ai) {
      this.ai.trainingNeutralTimer = 0;
      this.ai.trainingCounterCooldown = 0;
      this.ai.trainingWasInStun = false;
      this.ai.trainingStunExitTimer = 0;
      this.ai.trainingCloseIdleTimer = 0;
    }
    if (key === "meterMode" && value === "AUTO_MAX_CE_ULT" && this.player?.energy) {
      this.player.energy.ce = 100;
      this.player.energy.domainCharge = 100;
    }
    this.hud?.syncTrainingLabUI?.(this.trainingConfig);
  }

  resetTrainingPositions(forceCorner = null) {
    if (!this.player || !this.enemy) return "center";
    const nowMs = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
    const isDouble =
      forceCorner === true ||
      (forceCorner === null && this._trainingLastResetTapMs > 0 && nowMs - this._trainingLastResetTapMs <= 1200);
    this._trainingLastResetTapMs = isDouble ? 0 : nowMs;

    this.cam?.resetKoChoreography?.();
    this.abilities?.reset?.();
    this.domain?.reset?.();
    this.powerEngine?.resetAll?.();
    this.vfx?.clearAbilityVisuals?.();
    this.vfx?.flipbook?.clearActive?.();
    this.combo?.resetFighter?.("player");
    this.combo?.resetFighter?.("enemy");
    this.ai?.reset?.(false);
    this.hitStopTimer = 0;
    this._trainingMeterTimer = 0;

    const pHp = this.player.health?.maxHp || 1000;
    const eHp = this.enemy.health?.maxHp || 1000;
    if (isDouble) {
      this.player.reset(8.2, 0, Math.PI / 2, pHp);
      this.enemy.reset(11.4, 0, -Math.PI / 2, eHp);
    } else {
      this.player.reset(-3.2, 0, Math.PI / 2, pHp);
      this.enemy.reset(3.2, 0, -Math.PI / 2, eHp);
    }
    this.player.energy.ce = 100;
    this.player.energy.domainCharge = 100;
    this.enemy.root.visible = true;
    this.cam?.resetBehindPlayer?.(this.player, this.enemy);
    this.hud?.syncTrainingLabUI?.(this.trainingConfig);
    return isDouble ? "corner" : "center";
  }

  _resetFightersAndSystems(levelSpec = null) {
    this.abilities.reset();
    this.domain.reset();
    this.powerUps.reset(5.5);
    this.vfx.clearAbilityVisuals();
    this.powerEngine?.resetAll();
    this.cam.ultimateDirector?.forceAbort?.();
    this.combo.resetFighter("player");
    this.combo.resetFighter("enemy");
    this.ai.reset(!!this._keepAiMomentum);
    this.remoteCtrl?.reset();
    this.hitStopTimer = 0;
    this.specialSlowMoTimer = 0;
    this.specialSlowMoScale = 1.0;
    this.koElapsed = 0;
    this.cam?.resetKoChoreography?.();
    this.stats = { damageDealt: 0, maxCombo: 0, perfectCount: 0, abilitiesUsed: 0 };
    this.p2Stats = { damageDealt: 0, maxCombo: 0, perfectCount: 0, abilitiesUsed: 0 };

    const pProf = getCharacterProfile(this.player.characterId || "gojo");
    const eProf = getCharacterProfile(this.enemy.characterId || "sukuna");

    const pHp = this.player.health.maxHp || pProf.maxHp || 1000;
    const eHp = levelSpec?.enemyHp || this.enemy.health.maxHp || eProf.maxHp || 1000;

    this.player.reset(0, 2.8, Math.PI, pHp);
    this.player.baseDamageMult = pProf.damageMult || 1.0;
    this.player.baseSpeedMult = pProf.speedMult || 1.0;
    this.player.powerUpMult = pProf.powerUpMult ?? 1.0;
    this.player.dashCdMult = pProf.dashCdMult ?? 1.0;
    this.player.staggerResist = pProf.staggerResist ?? 0;
    if (levelSpec?.playerStartCe !== undefined) this.player.energy.ce = levelSpec.playerStartCe;

    this.enemy.reset(0, -2.8, 0, eHp);
    const aiDiff = this.ai?.difficulty || {};
    const baseEnemyRegen = eProf.energyOpts?.regenPerSec || 4.5;
    this.enemy.baseDamageMult = (eProf.damageMult || 1.0) * (aiDiff.damageMult || 1.0);
    this.enemy.baseSpeedMult = eProf.speedMult || 1.0;
    this.enemy.powerUpMult = eProf.powerUpMult ?? 1.0;
    this.enemy.dashCdMult = eProf.dashCdMult ?? 1.0;
    this.enemy.staggerResist = eProf.staggerResist ?? 0;
    this.enemy.energy.regenPerSec = baseEnemyRegen * (aiDiff.ceRegenMult || 1.0);
    if (levelSpec) {
      this.enemy.energy.ce = levelSpec.enemyStartCe ?? this.enemy.energy.startCe;
      this.enemy.energy.regenPerSec = levelSpec.enemyCeRegen ?? (baseEnemyRegen * (levelSpec.enemyCeRegenMult || aiDiff.ceRegenMult || 1.0));
      this.enemy.energy.domainCharge = levelSpec.enemyStartDomain ?? 0;
      this.enemy.baseDamageMult = (eProf.damageMult || 1.0) * (levelSpec.enemyDamageMult || aiDiff.damageMult || 1.0);
      if (levelSpec.enemySpeedMult) this.enemy.baseSpeedMult = levelSpec.enemySpeedMult;
      if (levelSpec.isBossRaid) {
        this.enemy.dashCdMult = 0.58;
        this.enemy.staggerResist = 0.30;
      }
    }

    this.enemy.root.visible = true;

    this.hud.hideResult();
    this.playerCtrl = new PlayerController(this.localFighter, this.input);
    this.hud.syncCharacterTheme?.(this.localFighter, this.remoteFighter);
    this.cam.resetBehindPlayer(this.localFighter, this.remoteFighter);
  }

  async prewarmShaders(renderer, camera) {
    if (!renderer || !camera) return;
    const savedVis = [];
    const reveal = (root) => {
      root?.traverse?.((o) => {
        if (o && "visible" in o) {
          savedVis.push([o, o.visible]);
          o.visible = true;
        }
        if (o?.isMesh && renderer?.initTexture) {
          const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          for (const m of mats) {
            if (!m) continue;
            for (const slot of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"]) {
              if (m[slot]) renderer.initTexture(m[slot]);
            }
          }
        }
      });
    };
    reveal(this.player?.root);
    reveal(this.enemy?.root);
    reveal(this.arena?.domainGroup);

    await this.powerEngine?.prewarm?.(renderer, this.scene, camera);
    await this.vfx?.prewarm?.(renderer, this.scene, camera);
    try {
      if (typeof renderer.compileAsync === "function") {
        await renderer.compileAsync(this.scene, camera);
      } else if (typeof renderer.compile === "function") {
        renderer.compile(this.scene, camera);
      }
    } catch (_) { }

    for (let i = savedVis.length - 1; i >= 0; i--) {
      savedVis[i][0].visible = savedVis[i][1];
    }
  }

  update(rawDt, opts = {}) {
    let rem = Math.max(0, Number(rawDt) || 0);
    if (rem > 0.05) {
      // Preserve dt <= 0.05 per physics/combat step while letting synthetic test steps fast-forward cleanly
      let steps = 0;
      while (rem > 1e-6 && steps < 40) {
        const s = Math.min(0.05, rem);
        rem -= s;
        steps += 1;
        this._updateStep(s, opts);
      }
      return;
    }
    this._updateStep(rem, opts);
  }

  _updateStep(dt, opts = {}) {
    const skipVisualHudUpdate = !!opts?.skipVisualHudUpdate;
    if (!this.player || !this.enemy) return;

    if (this.inMenu) {
      this.vfx.update(dt, this.cam?.camera);
      this.powerEngine?.update(dt, this.cam?.camera);
      this.arena.update(dt);
      this.player.update(dt, 0, 0, false, false, 1.0);
      if (this.menuMode === "select") {
        this._syncSelectStagePositionsIfNeeded();
      }
      if (this.menuMode === "select" && this.enemy?.root?.visible) {
        this.enemy.update(dt, 0, 0, false, false, 1.0);
      }
      if (!skipVisualHudUpdate) this.cam.update(dt, this.player, null);
      return;
    }

    if (this.isPaused) return;

    if (this.netMode === "online_guest") {
      this._updateGuestClient(dt);
      return;
    }

    if (this.specialSlowMoTimer > 0) {
      this.specialSlowMoTimer = Math.max(0, this.specialSlowMoTimer - dt);
      if (this.specialSlowMoTimer === 0) this.specialSlowMoScale = 1.0;
    }

    const ultScale = this.cam.ultimateDirector?.isActive?.() ? this.cam.ultimateDirector.getTimeScale() : 1.0;
    const effDt = dt * Math.min(ultScale, this.specialSlowMoTimer > 0 ? this.specialSlowMoScale : 1.0);
    const vfxDt = this.matchPhase === "round_ko" ? dt : effDt;

    if (this.player) this.player._currentTarget = this.isPractice ? null : this.enemy;
    if (this.enemy) this.enemy._currentTarget = this.player;

    this.combo.tick(effDt);
    this.vfx.update(vfxDt, this.cam?.camera);
    this.powerEngine?.update(vfxDt, this.cam?.camera);
    this.arena.update(dt);

    if (this.matchPhase === "continue") {
      this.continueTimer = Math.max(0, this.continueTimer - dt);
      this.hud.updateContinueTimer?.(this.continueTimer);
      if (this.continueTimer <= 0) {
        this.declineContinue();
      }
      return;
    }

    if (this.matchPhase === "round_ko") {
      this.roundKoTimer -= dt;
      this.koElapsed += dt;
      const koScale = computeKoTimeScale(this.koElapsed);
      this.player.update(dt * koScale, 0, 0, false, false, 1.0);
      if (!this.isPractice) this.enemy.update(dt * koScale, 0, 0, false, false, 1.0);
      if (!skipVisualHudUpdate) {
        this.cam.update(dt, this.player, this.isPractice ? null : this.enemy);
        this.hud.update(dt, this._buildHudState());
      }
      if (this.roundKoTimer <= 0) {
        this._advanceToNextRound();
      }
      return;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      if (!skipVisualHudUpdate) {
        this.cam.update(dt, this.player, this.enemy);
        this.hud.update(dt, this._buildHudState());
      }
      this._maybeBroadcastHostState(dt);
      return;
    }

    const introFreeze = this.domain.isInIntroFreeze();
    const matchFightActive = this.matchPhase === "fighting";

    if (this.matchPhase === "countdown") {
      this.countdownTimer -= dt;
      const ceilVal = Math.ceil(this.countdownTimer);
      if (ceilVal !== this.lastBeepCount && ceilVal >= 1 && ceilVal <= 3) {
        this.lastBeepCount = ceilVal;
        this.audio.playCountdown(false);
        this._netEmit("countdown_beep", { isGo: false });
      }
      if (this.countdownTimer > 0.45) {
        const prefix = this.bestOf > 1 ? `R${this.roundNumber} · ` : "";
        this.hud.showCountdown(`${prefix}${Math.min(3, ceilVal)}`, true);
      } else if (this.countdownTimer > 0) {
        if (this.lastBeepCount !== 0) {
          this.lastBeepCount = 0;
          this.audio.playCountdown(true);
          this._netEmit("countdown_beep", { isGo: true });
        }
        this.hud.showCountdown("FIGHT!", true);
      } else {
        this.matchPhase = "fighting";
        this.hud.showCountdown("", false);
      }
    }

    if (matchFightActive && !this.isPractice) {
      this.roundTimer = Math.max(0, this.roundTimer - effDt);
      if (this.roundTimer <= 0) {
        this._handleRoundEnded(this.player.health.hp >= this.enemy.health.hp);
      }
    }

    const domainTargets = [this.player, this.enemy];
    this.domain.tick(effDt, domainTargets, (caster, victim, pulseDmg, domainSpec) => {
      const isShrine = domainSpec?.id === "malevolent_shrine";
      const scaled = this.combo.registerHit(
        caster.id,
        victim.id,
        isShrine ? "MALEVOLENT_SHRINE" : "UNLIMITED_VOID",
        pulseDmg,
        true,
        caster.moveSetKey || caster.characterId || "gojo"
      );
      victim.health.applyDamage(scaled.finalDamage);
      if (this.isPractice && victim === this.enemy && victim.health.hp < 1) {
        victim.health.hp = 1;
      }
      if (caster === this.player) this.stats.damageDealt += scaled.finalDamage;
      else this.p2Stats.damageDealt += scaled.finalDamage;

      if (isShrine) {
        this.vfx.spawnCleaveSlashBurst?.(victim.pos, false);
        this.audio.playSwing(false, true);
      } else {
        this.vfx.spawnHitBurst({ x: victim.pos.x, y: victim.pos.y + 1.25, z: victim.pos.z }, 0xb968ff, 0.8);
      }

      const popupText = isShrine ? `${scaled.finalDamage} SLASH!` : `${scaled.finalDamage} VOID`;
      const variant = isShrine ? "enemy" : "purple";
      this.hud.spawnWorldPopup(this.cam.camera, this._tmpPopupPos.set(victim.pos.x, victim.pos.y + 1.9, victim.pos.z), popupText, variant);
      this._netEmit("domain", {
        subType: "pulse",
        isShrine,
        vPos: { x: victim.pos.x, y: victim.pos.y, z: victim.pos.z },
        popupText,
        variant,
      });
    });

    const playerTimeScale = (!this.isPractice && this.domain.isTargetIncapacitated(this.player))
      ? (this.domain.activeDomain?.enemyTimeScale || 0.25)
      : 1.0;

    this.playerCtrl.step(effDt * playerTimeScale, {
      cameraController: this.cam,
      enemyFighter: this.enemy,
      dummies: this.isPractice ? [] : this.arena.dummies,
      comboSystem: this.combo,
      abilitySystem: this.abilities,
      domainSystem: this.domain,
      audioManager: this.audio,
      vfxManager: this.vfx,
      matchActive: matchFightActive && !introFreeze,
      onActionEffect: (evt, f, data) => {
        if (evt === "dash_cancel") {
          this._emitDashCancelFx(f, data?.hex || 0x22d3ee);
        }
        if (f === this.player && !this.isPractice) {
          const cat = evt === "swing" ? (data?.heavy ? "heavy" : "light") : evt;
          this.ai?.recordPlayerAction?.(cat, `${evt}${data?.heavy ? "_heavy" : ""}`);
        }
        this._netEmit("action", { evt, side: 1, ...data });
      },
      onDomainBlockedFeedback: (reason) => {
        const msg = reason === "LOW_DOMAIN" ? "DOMAIN NOT READY!" : "COOLDOWN!";
        this.hud.spawnWorldPopup(
          this.cam.camera,
          this._tmpPopupPos.set(this.player.pos.x, this.player.pos.y + 2.0, this.player.pos.z),
          msg,
          "callout"
        );
      },
      onAbilityFeedback: (name, reason) => {
        const msg = reason === "LOW_CE" ? `${name}: LOW CE` : `${name}: COOLDOWN`;
        this.hud.spawnWorldPopup(
          this.cam.camera,
          this._tmpPopupPos.set(this.player.pos.x, this.player.pos.y + 2.0, this.player.pos.z),
          msg,
          "callout"
        );
      },
    });

    const enemyIncapped = this.domain.isTargetIncapacitated(this.enemy);
    const aiTimeScale = enemyIncapped
      ? (this.domain.activeDomain?.enemyTimeScale || 0.16)
      : introFreeze
        ? 0.05
        : 1.0;

    if (this.netMode === "online_host" && this.remoteCtrl) {
      this.remoteCtrl.step(effDt * aiTimeScale, {
        opponentFighter: this.player,
        comboSystem: this.combo,
        abilitySystem: this.abilities,
        domainSystem: this.domain,
        audioManager: this.audio,
        vfxManager: this.vfx,
        matchActive: matchFightActive && !introFreeze,
        onActionEffect: (evt, _f, data) => this._netEmit("action", { evt, side: 2, ...data }),
      });
    } else if (matchFightActive && !introFreeze) {
      const puTarget = this.isPractice ? null : this.powerUps.findBestTargetForAI(this.enemy);
      const aiIntent = this.ai.update(effDt, this.enemy, this.player, aiTimeScale, {
        powerUpTarget: puTarget,
        isPractice: this.isPractice,
        trainingConfig: this.trainingConfig,
      });
      this._applyAiIntent(aiIntent);
      this.enemy.update(effDt, aiIntent.moveX, aiIntent.moveZ, aiIntent.sprint, aiIntent.blockHeld, aiTimeScale);
      if (!this.enemy.currentMove && !this.enemy.stunTimer && !this.enemy.knockdownTimer && !this.enemy.isDodging) {
        this.enemy.facePoint(this.player.pos.x, this.player.pos.z, false, effDt * 8.5 * aiTimeScale);
        this.enemy.root.rotation.y = this.enemy.yaw;
      }
    } else {
      this.enemy.update(effDt, 0, 0, false, false, aiTimeScale);
    }

    this._separateFighters(this.player, this.enemy, 0.96);
    if (this.player.wallBouncedThisFrame) this._emitWallBounceFx(this.player);
    if (this.enemy.wallBouncedThisFrame) this._emitWallBounceFx(this.enemy);

    this.abilities.tick(
      effDt,
      [this.player, this.enemy],
      this.hitDetect,
      (caster, victim, pseudoMove, impactPos, outcome = "clean") => {
        this._resolveHitOutcome(caster, victim, pseudoMove, impactPos, outcome);
      }
    );

    if (!this._checkSimultaneousMeleeClash(this.player, this.enemy)) {
      this._checkMeleeStrike(this.player, this.enemy);
      this._checkMeleeStrike(this.enemy, this.player);
    }

    if (this.isPractice) {
      if (this.enemy.health && this.enemy.health.hp < 1) this.enemy.health.hp = 1;
      if (this.player.health && this.player.health.hp < 1) this.player.health.hp = 1;
      const curCe = this.player.energy?.ce ?? 100;
      const curDom = this.player.energy?.domainCharge ?? 100;
      if (this.trainingConfig?.meterMode === "AUTO_MAX_CE_ULT") {
        if (curCe < this._trainingLastCe - 0.5 || curDom < this._trainingLastDom - 0.5) {
          this._trainingMeterTimer = 0.6;
        }
        if (curCe < 100 || curDom < 100) {
          if (this._trainingMeterTimer > 0) {
            this._trainingMeterTimer = Math.max(0, this._trainingMeterTimer - dt);
          }
          if (this._trainingMeterTimer <= 0 && this.player.energy) {
            this.player.energy.ce = 100;
            this.player.energy.domainCharge = 100;
          }
        }
      }
      this._trainingLastCe = this.player.energy?.ce ?? 100;
      this._trainingLastDom = this.player.energy?.domainCharge ?? 100;
    } else if (matchFightActive && (this.enemy.health.isDead() || this.player.health.isDead())) {
      if (this.cam.ultimateDirector?.isActive?.()) {
        this.cam.ultimateDirector.notifyVictimKO();
        const ph = this.cam.ultimateDirector.phase;
        if (ph === "phase4_recovery" || ph === "idle") {
          this._handleRoundEnded(this.enemy.health.isDead());
        }
      } else {
        this._handleRoundEnded(this.enemy.health.isDead());
      }
    }

    // Courtyard Interactive Power-Up Relics tick (enabled in fights & training!)
    if (matchFightActive) {
      const puFighters = this.isPractice ? [this.player] : [this.player, this.enemy];
      this.powerUps.tick(effDt, puFighters, (collector, pu, spec) => {
        const puBonusTag = (collector.powerUpMult || 1.0) > 1.15 ? " (★ AMPLIFIED!)" : "";
        const popupLabel = `${spec.popup}${puBonusTag}`;
        this.audio.playPowerUp?.();
        this.vfx.spawnHitBurst({ x: pu.x, y: 1.0, z: pu.z }, spec.colorHex, 1.5);
        this.vfx.spawnRing({ x: pu.x, y: 0, z: pu.z }, spec.colorHex, 3.2, 0.34);
        this.hud.spawnWorldPopup(
          this.cam.camera,
          new THREE.Vector3(collector.pos.x, collector.pos.y + 2.15, collector.pos.z),
          popupLabel,
          "callout"
        );
        this._netEmit("powerup_pickup", {
          side: collector === this.player ? 1 : 2,
          pos: { x: pu.x, y: 1.0, z: pu.z },
          colorHex: spec.colorHex,
          popup: popupLabel,
        });
      });
      this.vfx.syncArenaPowerUps?.(this.powerUps.pickups, effDt);
    }

    this._updateBladeRibbonFor(this.player);
    this._updateBladeRibbonFor(this.enemy);

    if (!this.isPractice) {
      for (const d of this.arena.dummies) {
        const dx = this.player.pos.x - d.root.position.x;
        const dz = this.player.pos.z - d.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.72 && dist > 0.001) {
          this.player.pos.x = d.root.position.x + (dx / dist) * 0.72;
          this.player.pos.z = d.root.position.z + (dz / dist) * 0.72;
        }
      }
    }

    if (!skipVisualHudUpdate) {
      this.cam.update(dt, this.player, this.enemy);
      this.hud.update(dt, this._buildHudState());
    }
    this._maybeBroadcastHostState(dt);
  }

  _maybeBroadcastHostState(dt) {
    if (this.netMode !== "online_host" || !this.network) return;
    this.hostSyncAccum += dt;
    if (this.hostSyncAccum < 0.032) return;
    this.hostSyncAccum = 0;

    this.network.sendStateSnapshot({
      phase: this.matchPhase,
      cdTimer: Number(this.countdownTimer.toFixed(2)),
      rTimer: Number(this.roundTimer.toFixed(1)),
      p1: this.player.serializeSnapshot(),
      p2: this.enemy.serializeSnapshot(),
      p2Combo: this.combo.getAttackerCombo(this.enemy.id),
      pups: this.powerUps.serializeList(),
      dom: {
        state: this.domain.state,
        id: this.domain.activeDomain?.id || null,
        name: this.domain.activeDomain?.name || "",
        subtitle: this.domain.activeDomain?.subtitle || "",
        remRatio: Number(this.domain.getRemainingRatio().toFixed(3)),
      },
    });
  }

  _updateGuestClient(dt) {
    if (this.specialSlowMoTimer > 0) {
      this.specialSlowMoTimer = Math.max(0, this.specialSlowMoTimer - dt);
      if (this.specialSlowMoTimer === 0) this.specialSlowMoScale = 1.0;
    }

    const ultScale = this.cam.ultimateDirector?.isActive?.() ? this.cam.ultimateDirector.getTimeScale() : 1.0;
    const effDt = dt * Math.min(ultScale, this.specialSlowMoTimer > 0 ? this.specialSlowMoScale : 1.0);
    this.vfx.update(effDt, this.cam?.camera);
    this.arena.update(dt);

    // Handle Guest local camera controls
    if (this.input.consumeAction("lockOn")) this.cam.toggleLockOn();
    if (this.input.consumeAction("cameraReset")) this.cam.resetBehindPlayer(this.localFighter, this.remoteFighter);

    // Stream Guest inputs cleanly to Authoritative Host
    if (this.network) {
      this.guestInputAccum += dt;
      const acts =
        typeof this.input?.drainCombatActions === "function"
          ? this.matchPhase === "fighting"
            ? this.input.drainCombatActions()
            : (this.input.drainCombatActions(), [])
          : [];
      if (acts.length > 0 || this.guestInputAccum >= 0.024) {
        this.guestInputAccum = 0;
        const dir = this.playerCtrl?.getMovementWorldDir
          ? this.playerCtrl.getMovementWorldDir(this.cam.yaw, this.cam.lockOn, this.remoteFighter)
          : { x: 0, z: 0 };
        this.network.sendInput({
          mx: Number(dir.x.toFixed(3)),
          mz: Number(dir.z.toFixed(3)),
          sp: typeof this.input?.isSprintHeld === "function" ? this.input.isSprintHeld() : false,
          bl: typeof this.input?.isBlockingHeld === "function" ? this.input.isBlockingHeld() : false,
          acts,
        });
      }
    }

    const snap = this.latestNetState;
    if (snap) {
      this.matchPhase = snap.phase;
      this.roundTimer = snap.rTimer;
      if (snap.phase === "countdown") {
        const ceilVal = Math.ceil(snap.cdTimer);
        if (snap.cdTimer > 0.45) this.hud.showCountdown(String(Math.min(3, Math.max(1, ceilVal))), true);
        else if (snap.cdTimer > 0) this.hud.showCountdown("FIGHT!", true);
      } else {
        this.hud.showCountdown("", false);
      }

      this.player.applyRemoteSnapshot(snap.p1, dt, false);
      this.enemy.applyRemoteSnapshot(snap.p2, dt, false);
      this.netGuestCombo = snap.p2Combo || null;
      this.netGuestDomain = snap.dom || null;
      if (Array.isArray(snap.pups)) {
        this.vfx.syncArenaPowerUps?.(snap.pups, effDt);
      }
    }

    this.player.applyRemoteSnapshot(null, effDt, true);
    this.enemy.applyRemoteSnapshot(null, effDt, true);
    this._updateBladeRibbonFor(this.player);
    this._updateBladeRibbonFor(this.enemy);

    this.cam.update(dt, this.localFighter, this.remoteFighter);
    this.hud.update(dt, this._buildHudState());
  }

  _handleGuestRemoteEvent(evtName, data) {
    const caster = data.side === 1 ? this.player : data.side === 2 ? this.enemy : null;
    const isLocalCaster = data.side === 2;

    if (evtName === "countdown_beep") {
      this.audio.playCountdown(!!data.isGo);
      return;
    }

    if (evtName === "focus" && caster) {
      if (caster === this.localFighter || data.forceCam) {
        this.cam.focusOnCaster?.(caster, data.duration, data.dist, 0.35);
      }
      this.specialSlowMoTimer = Math.max(this.specialSlowMoTimer, data.duration * 0.62);
      this.specialSlowMoScale = Math.min(this.specialSlowMoScale, data.slowScale || 0.45);
      this.vfx.spawnSpecialAuraBurst?.(caster.pos, data.colorHex, 1.25);
      this.hud.showSpecialFocusBanner?.(data.label, caster.name, data.colorCss, data.duration + 0.35);
      return;
    }

    if (evtName === "action" && caster) {
      if (data.evt === "swing") {
        this.audio.playSwing(!!data.heavy, !!data.slash);
        this.vfx.spawnSlashArc(caster.pos, caster.yaw, data.hex, !!data.hvyArc);
      } else if (data.evt === "dodge") {
        this.vfx.spawnAfterimage(caster.pos, data.hex);
        this.audio.playDodge(false);
      } else if (data.evt === "dash") {
        this.vfx.spawnRing(caster.pos, data.hex, 1.55, 0.24);
        this.audio.playDodge(false);
      } else if (data.evt === "jump") {
        this.audio.playJump();
      }
      return;
    }

    if (evtName === "hit") {
      const def = data.defSide === 1 ? this.player : this.enemy;
      const anchor = new THREE.Vector3(def.pos.x, def.pos.y + 1.88, def.pos.z);
      const imp = new THREE.Vector3(data.ix, data.iy, data.iz);
      if (data.outcome === "perfect_dodge") {
        this.audio.playDodge(true, isLocalCaster);
        this.vfx.spawnRing(def.pos, 0x52f2ff, 2.0, 0.3);
        this.hud.spawnWorldPopup(this.cam.camera, anchor, "PERFECT DODGE! COUNTER!", "callout");
      } else if (data.outcome === "infinity_blocked") {
        this.audio.playBlock(true, false);
        this.vfx.spawnHitBurst(imp, 0x62f4ff, 0.9);
        this.vfx.spawnRing(def.pos, 0x70f8ff, 2.1, 0.25);
        this.hud.spawnWorldPopup(this.cam.camera, anchor, "INFINITY DEFLECT!", "callout");
      } else if (data.outcome === "perfect_block") {
        this.audio.playBlock(true, false);
        this.vfx.spawnHitBurst(imp, 0xffe46b, 1.4);
        this.vfx.spawnRing(imp, 0xffe46b, 2.2, 0.28);
        this.cam.addShake(0.14, 0.14);
        this.hud.spawnWorldPopup(this.cam.camera, anchor, "PERFECT PARRY!", "callout");
      } else if (data.outcome === "blocked") {
        this.audio.playBlock(false, false);
        this.vfx.spawnHitBurst(imp, 0x82b8ff, 0.65);
        this.hud.spawnWorldPopup(this.cam.camera, anchor, data.popupText, "block");
      } else {
        if (data.esc) {
          this.vfx.spawnRing(def.pos, 0xffaa44, 3.0, 0.35);
          this.hud.spawnWorldPopup(this.cam.camera, anchor, "CURSED ESCAPE!", "callout");
        }
        this.audio.playHit(!!data.heavy, !!data.crit, !!data.isKick);
        this.vfx.spawnHitBurst(imp, data.burstHex, data.crit ? 2.0 : data.heavy ? 1.45 : 0.9);
        this.cam.addShake(data.heavy ? 0.18 : 0.08, data.heavy ? 0.18 : 0.06);
        this.hud.spawnWorldPopup(this.cam.camera, anchor, data.popupText, data.variant);
      }
      return;
    }

    if (evtName === "ability") {
      const s = data.subType;
      if (s === "infinity_start") {
        this.audio.playInfinity(isLocalCaster);
        this.vfx.spawnRing(data.pos, 0x52e8ff, 2.5, 0.4);
      } else if (s === "blue_spawn") {
        this.audio.playBlue(isLocalCaster);
        this.vfx.spawnBlueVortex(data.uid, data.pos, data.duration);
      } else if (s === "red_charge") {
        this.vfx.spawnHitBurst(data.pos, 0xff3555, 0.9);
      } else if (s === "red_detonate") {
        this.audio.playRed(isLocalCaster);
        this.vfx.spawnRedBlast(data.pos);
        this.cam.addShake(0.26, 0.24);
        this.hud.triggerScreenFlash("rgba(255, 55, 85, 0.34)", 0.16);
      } else if (s === "purple_prep") {
        this.audio.playPurplePrep(isLocalCaster);
        this.vfx.spawnHollowPurpleOrb("purple_main", data.pos, data.prepTime);
        this.hud.triggerScreenFlash("rgba(165, 90, 255, 0.26)", 0.24);
      } else if (s === "purple_launch") {
        this.audio.playPurpleLaunch();
        this.cam.clearFocus();
        this.cam.addShake(0.28, 0.22);
        this.vfx.setAbilityAutoMotion("purple_main", data.dir, data.speed, true);
      } else if (s === "purple_impact") {
        this.vfx.spawnHitBurst(data.pos, 0xd068ff, 2.6);
        this.vfx.spawnRing(data.pos, 0xb85eff, 8.2, 0.45, 0, Math.PI / 2);
        this.hud.triggerScreenFlash("rgba(195, 95, 255, 0.45)", 0.25);
        this.cam.addShake(0.38, 0.32);
      } else if (s === "overdrive_start") {
        this.audio.playOverdrive(isLocalCaster);
        this.vfx.spawnHitBurst({ x: data.pos.x, y: data.pos.y + 1.2, z: data.pos.z }, 0xff2848, 1.8);
        this.hud.triggerScreenFlash("rgba(255, 36, 68, 0.32)", 0.22);
        if (data.healAmount > 0) {
          this.hud.spawnWorldPopup(this.cam.camera, new THREE.Vector3(data.pos.x, data.pos.y + 2.0, data.pos.z), `+${Math.round(data.healAmount)} RCT HEAL`, "callout");
        }
      } else if (s === "dismantle_cast") {
        this.audio.playDismantle(isLocalCaster);
      } else if (s === "dismantle_launch") {
        this.vfx.spawnDismantleBlade(data.uid, data.pos, data.yaw, data.tilt);
        this.vfx.setAbilityAutoMotion(data.uid, data.dir, data.speed, true);
      } else if (s === "dismantle_hit") {
        this.cam.addShake(0.14, 0.14);
        this.vfx.spawnHitBurst(data.pos, 0xff2848, 1.4);
      } else if (s === "cleave_charge") {
        this.audio.playCleave(isLocalCaster);
        this.vfx.spawnCleaveSpiderweb(data.uid, data.pos, data.radius);
        this.hud.triggerScreenFlash("rgba(255, 36, 64, 0.28)", 0.18);
      } else if (s === "cleave_slash") {
        this.vfx.spawnCleaveSlashBurst(data.pos, data.isFinal);
        this.cam.addShake(data.isFinal ? 0.28 : 0.12, data.isFinal ? 0.24 : 0.12);
      } else if (s === "fuga_prep") {
        this.audio.playFugaPrep(isLocalCaster);
        this.vfx.spawnFugaOrb(data.uid, data.pos, data.prepTime);
        this.hud.triggerScreenFlash("rgba(255, 130, 35, 0.30)", 0.26);
      } else if (s === "fuga_launch") {
        this.cam.clearFocus();
        this.cam.addShake(0.24, 0.22);
        this.vfx.setAbilityAutoMotion(data.uid, data.dir, data.speed, true);
      } else if (s === "fuga_detonate") {
        this.audio.playFugaBoom();
        this.vfx.spawnFugaDetonation(data.pos, data.radius);
        this.hud.triggerScreenFlash("rgba(255, 148, 52, 0.56)", 0.34);
        this.cam.addShake(0.55, 0.42);
      } else if (s === "heavenly_start") {
        this.audio.playTojiHeavenly?.(isLocalCaster);
        this.vfx.spawnHitBurst({ x: data.pos.x, y: data.pos.y + 1.15, z: data.pos.z }, 0xdc1e3c, 1.7);
        this.vfx.spawnRing(data.pos, 0xff2848, 3.0, 0.36);
      } else if (s === "nullify_windup") {
        this.audio.playTojiNullify?.(isLocalCaster);
        this.vfx.spawnHitBurst(data.pos, 0xff183a, 1.3);
      } else if (s === "nullify_lunge") {
        this.vfx.spawnAfterimage(data.pos, 0xdc1e3c);
        this.vfx.spawnSlashArc(data.pos, data.yaw, 0xff2848, true);
      } else if (s === "nullify_impact") {
        this.vfx.spawnHitBurst(data.pos, 0xffffff, 2.1);
        this.cam.addShake(0.24, 0.22);
      } else if (s === "flyhead_start") {
        this.audio.playTojiFlyHeads?.(isLocalCaster);
        this.vfx.spawnFlyHeadSwarm?.(data.uid, data.pos, data.duration);
      } else if (s === "flyhead_ambush") {
        this.vfx.spawnAfterimage(data.pos, 0x26082c);
      } else if (s === "chain_sweep") {
        this.audio.playTojiChain?.(isLocalCaster);
        this.vfx.spawnChainWhip?.(data.uid, data.pos, data.yaw, data.radius);
      } else if (s === "fury_windup") {
        this.audio.playTojiFuryWindup?.(isLocalCaster);
        this.specialSlowMoScale = 0.28;
        this.specialSlowMoTimer = 0.36;
        this.vfx.spawnHitBurst(data.pos, 0xff1638, 1.8);
      } else if (s === "fury_hop") {
        this.audio.playTojiFurySlash?.();
        this.vfx.spawnAfterimage(data.prevPos, 0x990f28);
        this.vfx.spawnSlashArc(data.newPos, data.yaw, data.hopIndex % 2 === 0 ? 0xff1e3e : 0xeaf4ff, true);
        this.vfx.spawnFurySlashLine?.(data.targetPos);
        this.cam.addShake(0.08, 0.08);
      } else if (s === "fury_shatter") {
        this.audio.playBlackFlash?.();
        this.vfx.shatterFurySlashDome?.(data.pos);
        this.cam.addShake(0.45, 0.34);
      } else if (s === "remove") {
        this.vfx.removeAbilityVisual(data.uid);
      }
      return;
    }

    if (evtName === "powerup_pickup") {
      this.audio.playPowerUp?.();
      this.vfx.spawnHitBurst(data.pos, data.colorHex, 1.5);
      this.vfx.spawnRing(data.pos, data.colorHex, 3.2, 0.34);
      this.hud.spawnWorldPopup(this.cam.camera, new THREE.Vector3(data.pos.x, 2.2, data.pos.z), data.popup, "callout");
      return;
    }

    if (evtName === "black_flash") {
      this.audio.playBlackFlash?.();
      this.vfx.spawnBlackFlash?.(data.pos);
      this.hud.triggerScreenFlash("rgba(255, 16, 48, 0.50)", 0.22);
      this.cam.addShake(0.32, 0.28);
      this.hud.spawnWorldPopup(this.cam.camera, new THREE.Vector3(data.pos.x, data.pos.y + 0.9, data.pos.z), "BLACK FLASH!!", "purple");
      return;
    }

    if (evtName === "domain") {
      if (data.subType === "intro") {
        const dCaster = data.casterSide === 1 ? this.player : this.enemy;
        this.audio.playDomainIntro(data.domainId, data.casterSide === 2);
        this.cam.setCinematicMode("domain_intro", dCaster);
        this.arena.setDomainActive(true, data.spec);
        this.hud.triggerScreenFlash(data.isShrine ? "rgba(255, 42, 62, 0.58)" : "rgba(145, 195, 255, 0.55)", 0.36);
        this.hud.showSpecialFocusBanner?.(data.spec.name, data.spec.subtitle, data.isShrine ? "#ff4262" : "#b87cff", 1.32);
        this.vfx.spawnRing(data.origin, data.isShrine ? 0xff2848 : 0xc270ff, 7.0, 0.65);
      } else if (data.subType === "active") {
        const dCaster = data.casterSide === 1 ? this.player : this.enemy;
        this.cam.setCinematicMode("domain_active", dCaster);
        this.cam.addShake(0.36, 0.22);
        this.vfx.spawnRing(data.origin, data.isShrine ? 0xff6238 : 0x52e8ff, 14.0, 0.65);
      } else if (data.subType === "outro") {
        this.audio.playDomainEnd();
        this.hud.triggerScreenFlash("rgba(220, 235, 255, 0.48)", 0.26);
        this.arena.setDomainActive(false);
        this.cam.setCinematicMode("none");
      } else if (data.subType === "clear") {
        this.arena.setDomainActive(false);
        this.cam.setCinematicMode("none");
      } else if (data.subType === "pulse") {
        if (data.isShrine) {
          this.vfx.spawnCleaveSlashBurst?.(data.vPos, false);
          this.audio.playSwing(false, true);
        } else {
          this.vfx.spawnHitBurst({ x: data.vPos.x, y: data.vPos.y + 1.25, z: data.vPos.z }, 0xb968ff, 0.8);
        }
        this.hud.spawnWorldPopup(this.cam.camera, new THREE.Vector3(data.vPos.x, data.vPos.y + 1.9, data.vPos.z), data.popupText, data.variant);
      }
      return;
    }

    if (evtName === "result") {
      const won = data.winnerSide === 2;
      this.audio.playKO(won, this.localFighter?.characterId || "sukuna");
      this.hud.showResult(won, data.p2Stats || this.stats, this.localFighter?.characterId || "sukuna", null, true, false);
    }
  }

  _applyAiIntent(intent) {
    const enemyProf = getCharacterProfile(this.enemy.characterId || "sukuna");
    const styleKey = this.enemy.moveSetKey || this.enemy.characterId || "gojo";
    const moves = getMoveTable(styleKey);

    for (const act of intent.actions) {
      if (act === "enrage") {
        const rageHex = enemyProf.theme?.primaryHex || 0xff1638;
        const rageCss = enemyProf.theme?.primaryCss || "#ff2a48";
        this.vfx.spawnHitBurst({ x: this.enemy.pos.x, y: 1.3, z: this.enemy.pos.z }, rageHex, 2.4);
        this.vfx.spawnRing(this.enemy.pos, rageHex, 5.8, 0.48);
        this.hud.triggerScreenFlash("rgba(220, 18, 48, 0.42)", 0.3);
        this.hud.showSpecialFocusBanner?.("PHASE 2 · APEX PREDATOR", enemyProf.name || "BOSS ENRAGE", rageCss, 1.15);
        this.audio.playTojiHeavenly?.(false);
      } else if (act === "combo_breaker_burst") {
        const cbHex = enemyProf.theme?.primaryHex || 0xffaa44;
        this.vfx.spawnRing(this.enemy.pos, cbHex, 4.2, 0.34);
        this.vfx.spawnHitBurst({ x: this.enemy.pos.x, y: 1.15, z: this.enemy.pos.z }, cbHex, 1.7);
        this.audio.playBlock?.(true, false);
        const pdx = this.player.pos.x - this.enemy.pos.x;
        const pdz = this.player.pos.z - this.enemy.pos.z;
        const pdist = Math.hypot(pdx, pdz);
        if (pdist < 3.4 && pdist > 0.001) {
          this.player.vel.x = (pdx / pdist) * 9.5;
          this.player.vel.z = (pdz / pdist) * 9.5;
          this.player.stunTimer = Math.max(this.player.stunTimer || 0, 0.24);
        }
        this.hud.spawnWorldPopup(
          this.cam.camera,
          new THREE.Vector3(this.enemy.pos.x, this.enemy.pos.y + 2.1, this.enemy.pos.z),
          "COMBO BREAKER!",
          "callout"
        );
      } else if (act === "dash_behind") {
        this.vfx.spawnAfterimage(this.enemy.pos, enemyProf.theme.dodgeHex);
        const bx = -Math.sin(this.player.yaw);
        const bz = -Math.cos(this.player.yaw);
        this.enemy.pos.x = Math.max(-13.0, Math.min(13.0, this.player.pos.x + bx * 1.75));
        this.enemy.pos.z = Math.max(-12.8, Math.min(12.8, this.player.pos.z + bz * 1.75));
        this.enemy.facePoint(this.player.pos.x, this.player.pos.z, true);
        this.enemy.playOneShotAnim?.(this.enemy.actions?.Toji_Heavenly_Dash ? "Toji_Heavenly_Dash" : "Run", 0.04, 1.7);
        this.audio.playDodge(true, false);
      } else if (act === "dodge") {
        this.enemy.startDodge(intent.moveX, intent.moveZ);
        this.vfx.spawnAfterimage(this.enemy.pos, enemyProf.theme.dodgeHex);
      } else if (act === "dash") {
        if (this.enemy.startDash(intent.moveX, intent.moveZ)) {
          if (this.enemy.lastDashWasCancel) {
            this.audio?.playDashCancel?.();
            this._emitDashCancelFx(this.enemy, enemyProf.theme?.primaryHex || 0x22d3ee);
          }
          if (this.enemy.heavenlyBuffTimer > 0) {
            this.vfx.spawnAfterimage(this.enemy.pos, enemyProf.theme.dodgeHex);
          }
        }
      } else if (act === "domain") {
        this.enemy.facePoint(this.player.pos.x, this.player.pos.z, true);
        if (!this.domain.registry.has(enemyProf.domainId)) {
          this.abilities.activateAbility(enemyProf.domainId, this.enemy);
        } else {
          this.domain.activate(enemyProf.domainId, this.enemy);
        }
      } else if (act === "special_cancel") {
        this.enemy.facePoint(this.player.pos.x, this.player.pos.z, true);
        const dClose = Math.hypot(this.player.pos.x - this.enemy.pos.x, this.player.pos.z - this.enemy.pos.z);
        const slotKey = dClose < 3.4 ? "slot3" : "slot2";
        const abId = enemyProf.slots?.[slotKey]?.abilityId;
        if (abId) {
          this.abilities.activateAbility(abId, this.enemy, { x: this.player.pos.x, z: this.player.pos.z });
        }
      } else if (act === "special_slot1" || act === "special_slot2" || act === "special_slot3" || act === "special_slot4") {
        this.enemy.facePoint(this.player.pos.x, this.player.pos.z, true);
        const slotKey = act.replace("special_", "");
        const abId = enemyProf.slots[slotKey]?.abilityId;
        if (abId) {
          const targetPos = { x: this.player.pos.x, z: this.player.pos.z };
          this.abilities.activateAbility(abId, this.enemy, targetPos);
        }
      } else if (act === "special_pulse") {
        this.enemy.facePoint(this.player.pos.x, this.player.pos.z, true);
        this.abilities.activateRivalSpecial("crimson_pulse", this.enemy);
      } else if (act === "special_wave") {
        this.enemy.facePoint(this.player.pos.x, this.player.pos.z, true);
        this.abilities.activateRivalSpecial("crimson_wave", this.enemy);
      } else if (act === "throw") {
        this.enemy.facePoint(this.player.pos.x, this.player.pos.z, true);
        this.enemy.startMove(moves.GUARD_BREAK_THROW || MOVE_DEFS.GUARD_BREAK_THROW);
      } else if (act === "punch" || act === "kick") {
        const move = this.combo.resolveRequestedMove(this.enemy.id, act, {
          currentMove: this.enemy.currentMove,
          moveElapsed: this.enemy.moveElapsed,
          hasHitThisSwing: this.enemy.hasHitThisSwing,
          isAirborne: this.enemy.isAirborne,
          isDashing: this.enemy.isDashing,
          isBlocking: false,
          styleKey,
        });
        if (move) {
          this.enemy.facePoint(this.player.pos.x, this.player.pos.z, true);
          this.enemy.startMove(move);
          this.audio.playSwing(move.category !== "light", !!move.isSlash);
          this.vfx.spawnSlashArc(this.enemy.pos, this.enemy.yaw, enemyProf.theme.slashHex, move.category !== "light");
        }
      }
    }
  }

  _emitTrainingTelemetry(kind, attacker, defender, moveDef, extra = {}) {
    if (!this.isPractice || !this.trainingConfig?.telemetryEnabled || !this.hud?.recordTrainingTelemetry) return;
    const atkMove = attacker?.currentMove || moveDef;
    const totalDur = atkMove ? (atkMove.startup || 0.08) + (atkMove.active || 0.1) + (atkMove.recovery || 0.18) : 0;
    const atkRecovRem = atkMove ? Math.max(0, totalDur - (attacker?.moveElapsed || 0)) : 0;
    const defStunRem = extra.stunOverride ?? (defender?.stunTimer || 0);
    const frameAdv = Math.round((defStunRem - atkRecovRem) * 60);
    const cancelTag = extra.cancelTag || (
      attacker?.lastDashWasCancel
        ? "DASH CANCEL"
        : atkMove?.chainNext && Object.keys(atkMove.chainNext).length > 0
          ? "CHAIN READY"
          : ""
    );
    this.hud.recordTrainingTelemetry({
      kind,
      moveLabel: (moveDef?.id || atkMove?.id || "SPECIAL").toUpperCase(),
      damage: extra.damage ?? 0,
      comboHits: extra.comboHits ?? 0,
      comboDamage: extra.comboDamage ?? extra.damage ?? 0,
      comboScalePct: extra.comboScalePct ?? 100,
      guardBefore: extra.guardBefore ?? null,
      guardAfter: extra.guardAfter ?? null,
      guardState: extra.guardState ?? "ok",
      frameAdv,
      cancelTag,
      isLethal: !!extra.isLethal,
    });
  }

  _emitDashCancelFx(fighter, accentHex = 0x22d3ee) {
    if (!fighter) return;
    _CC_CANCEL_POS.set(fighter.pos.x, fighter.pos.y + 0.9, fighter.pos.z);
    const dashYaw = Math.atan2(fighter.dashDir?.x || Math.sin(fighter.yaw || 0), fighter.dashDir?.z || Math.cos(fighter.yaw || 0));
    const fb = this.vfx?.flipbook;
    if (fb?.spawnSprite) {
      fb.spawnSprite({ row: FLIPBOOK_ROWS.slash, pos: _CC_CANCEL_POS, colorHex: accentHex || 0x22d3ee, startScale: 0.4, endScale: 1.8, duration: 0.14, mode: "oriented", yaw: dashYaw });
      fb.spawnSprite({ row: FLIPBOOK_ROWS.spark, pos: _CC_CANCEL_POS, colorHex: accentHex || 0x22d3ee, startScale: 0.3, endScale: 1.1, duration: 0.11, mode: "billboard" });
    }
    this._emitTrainingTelemetry?.("DASH_CANCEL", fighter, this.enemy, null, { cancelTag: "DASH CANCEL" });
  }

  _emitWallBounceFx(fighter) {
    if (!fighter) return;
    const nX = fighter.wallBounceNormalX || (fighter.pos.x > 0 ? -1 : 1);
    const nZ = fighter.wallBounceNormalZ || (fighter.pos.z > 0 ? -1 : 1);
    _CC_WALL_POS.set(fighter.pos.x + nX * 0.22, fighter.pos.y + 1.15, fighter.pos.z + nZ * 0.22);
    const bouncePos = (this._tmpPopupPos || _CC_POPUP_POS).set(fighter.pos.x, fighter.pos.y + 1.35, fighter.pos.z);
    const fb = this.vfx?.flipbook;
    if (fb?.spawnSprite) {
      fb.spawnSprite({ row: FLIPBOOK_ROWS.spark, pos: _CC_WALL_POS, colorHex: 0xffe6a7, startScale: 0.5, endScale: 2.2, duration: 0.18, mode: "billboard" });
      fb.spawnSprite({ row: FLIPBOOK_ROWS.flame, pos: _CC_WALL_POS, colorHex: 0xff8c42, startScale: 0.7, endScale: 2.6, duration: 0.34, mode: "billboard" });
    }
    this.vfx?.spawnRing?.(fighter.pos, 0xffaa44, 2.2, 0.28);
    this.cam?.addShake?.(0.14, 0.12);
    this.audio?.playWallBounce?.(fighter.wallBounceImpactSpeed || 1.0);
    this.hitStopTimer = Math.max(this.hitStopTimer || 0, 0.048);
    this.hud?.spawnWorldPopup?.(this.cam.camera, bouncePos, "WALL BOUNCE!", "callout");
  }

  _checkSimultaneousMeleeClash(p1 = this.player, p2 = this.enemy) {
    if (!p1 || !p2 || p1.health?.isDead?.() || p2.health?.isDead?.()) return false;
    const m1 = p1.currentMove;
    const m2 = p2.currentMove;
    if (!m1 || !m2 || p1.hasHitThisSwing || p2.hasHitThisSwing) return false;
    if (getMovePhase(m1, p1.moveElapsed) !== "active") return false;
    if (getMovePhase(m2, p2.moveElapsed) !== "active") return false;
    if (Math.abs(p1.pos.y - p2.pos.y) > 1.4) return false;

    const dx = p2.pos.x - p1.pos.x;
    const dz = p2.pos.z - p1.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > Math.min(m1.reach || 2.4, m2.reach || 2.4)) return false;

    const f1x = Math.sin(p1.yaw);
    const f1z = Math.cos(p1.yaw);
    const f2x = Math.sin(p2.yaw);
    const f2z = Math.cos(p2.yaw);
    const dot1 = dist > 0.08 ? (f1x * dx + f1z * dz) / dist : 1.0;
    const dot2 = dist > 0.08 ? (f2x * -dx + f2z * -dz) / dist : 1.0;
    if (dot1 < Math.cos(m1.halfAngleRad || 1.1) && dist > 0.85) return false;
    if (dot2 < Math.cos(m2.halfAngleRad || 1.1) && dist > 0.85) return false;

    const p1Pri = m1.guardBreak || m1.unblockable ? 2 : m1.category !== "light" ? 1 : 0;
    const p2Pri = m2.guardBreak || m2.unblockable ? 2 : m2.category !== "light" ? 1 : 0;
    if (p1Pri === 2 && p2Pri < 2) {
      p2.hasHitThisSwing = true;
      return false;
    }
    if (p2Pri === 2 && p1Pri < 2) {
      p1.hasHitThisSwing = true;
      return false;
    }

    p1.hasHitThisSwing = true;
    p2.hasHitThisSwing = true;
    p1.currentMove = null;
    p1.movePhase = "idle";
    p2.currentMove = null;
    p2.movePhase = "idle";
    p1.invincibleTimer = Math.max(p1.invincibleTimer || 0, 0.28);
    p2.invincibleTimer = Math.max(p2.invincibleTimer || 0, 0.28);

    const nx = dist > 0.05 ? dx / dist : f1x;
    const nz = dist > 0.05 ? dz / dist : f1z;
    const push = Math.max(4.5, Math.min(8.2, 3.8 + ((m1.damage || 30) + (m2.damage || 30)) * 0.03));
    p1.vel.x = -nx * push;
    p1.vel.z = -nz * push;
    p2.vel.x = nx * push;
    p2.vel.z = nz * push;

    p1.energy?.gainCombatResource?.(8, 6);
    p2.energy?.gainCombatResource?.(8, 6);

    _CC_CLASH_MID.set(
      (p1.pos.x + p2.pos.x) * 0.5,
      (p1.pos.y + p2.pos.y) * 0.5 + 1.05,
      (p1.pos.z + p2.pos.z) * 0.5
    );
    const fb = this.vfx?.flipbook;
    if (fb?.spawnSprite) {
      fb.spawnSprite({ row: FLIPBOOK_ROWS.spark, pos: _CC_CLASH_MID, colorHex: 0xffffff, startScale: 0.5, endScale: 2.4, duration: 0.19, mode: "billboard" });
      fb.spawnSprite({ row: FLIPBOOK_ROWS.slash, pos: _CC_CLASH_MID, colorHex: 0x38bdf8, startScale: 0.6, endScale: 3.0, duration: 0.24, mode: "oriented", yaw: p1.yaw || 0, initialRot: 0.45 });
      fb.spawnSprite({ row: FLIPBOOK_ROWS.slash, pos: _CC_CLASH_MID, colorHex: 0xfacc15, startScale: 0.6, endScale: 3.0, duration: 0.24, mode: "oriented", yaw: (p2.yaw || 0) + Math.PI, initialRot: -0.45 });
    }
    this.hitStopTimer = 0.075;
    this.audio?.playClash?.();
    this.vfx?.spawnHitBurst?.(_CC_CLASH_MID, 0xffe46b, 1.35);
    this.vfx?.spawnRing?.(_CC_CLASH_MID, 0xfff0a0, 2.5, 0.30);
    this.cam?.addShake?.(0.16, 0.14);
    this.cam?.addImpactPunch?.(nx, nz, 0.20);
    this.hud?.spawnWorldPopup?.(this.cam.camera, _CC_CLASH_MID, "CLASH!!", "callout");
    this._emitTrainingTelemetry?.("CLASH", p1, p2, p1.currentMove, { frameAdv: 0 });
    this._netEmit?.("hit", { atkSide: 1, defSide: 2, outcome: "clash", ix: _CC_CLASH_MID.x, iy: _CC_CLASH_MID.y, iz: _CC_CLASH_MID.z });
    return true;
  }

  _checkMeleeStrike(attacker, defender) {
    if (!attacker.currentMove || attacker.hasHitThisSwing) return;
    if (getMovePhase(attacker.currentMove, attacker.moveElapsed) !== "active") return;

    const evalRes = this.hitDetect.evaluateStrike(attacker, defender, attacker.currentMove);
    if (!evalRes.hit) return;

    attacker.hasHitThisSwing = true;
    const boneName = attacker.currentMove.anim.includes("Kick") ? "RightFoot" : "RightHand";
    const impactPos = attacker.getBoneWorldPos(boneName, 1.2);
    this._resolveHitOutcome(attacker, defender, attacker.currentMove, impactPos, evalRes.outcome);
  }

  _resolveHitOutcome(attacker, defender, moveDef, impactPos, outcome) {
    const popupAnchor = new THREE.Vector3(defender.pos.x, defender.pos.y + 1.88, defender.pos.z);
    const atkSide = attacker === this.player ? 1 : 2;
    const defSide = defender === this.player ? 1 : 2;
    const defBucket = defSide === 1 ? this.stats : this.p2Stats;
    const atkBucket = atkSide === 1 ? this.stats : this.p2Stats;

    if (outcome === "perfect_dodge") {
      this.combo.grantCounterWindow(defender.id, "DODGE", 0.65);
      this.audio.playDodge(true, defender.isPlayer);
      this.vfx.spawnRing(defender.pos, 0x52f2ff, 2.0, 0.3);
      defender.energy.gainCombatResource(10, 8);
      defBucket.perfectCount += 1;
      this.hud.spawnWorldPopup(this.cam.camera, popupAnchor, "PERFECT DODGE! COUNTER!", "callout");
      this.hitStopTimer = 0.045;
      this._netEmit("hit", { atkSide, defSide, outcome, ix: impactPos.x, iy: impactPos.y, iz: impactPos.z });
      return;
    }

    if (outcome === "infinity_blocked") {
      this.audio.playBlock(true, defender.isPlayer);
      this.vfx.spawnHitBurst(impactPos, 0x62f4ff, 0.9);
      this.vfx.spawnRing(defender.pos, 0x70f8ff, 2.1, 0.25);
      attacker.vel.x *= -0.4;
      attacker.vel.z *= -0.4;
      this.hud.spawnWorldPopup(this.cam.camera, popupAnchor, "INFINITY DEFLECT!", "callout");
      this._netEmit("hit", { atkSide, defSide, outcome, ix: impactPos.x, iy: impactPos.y, iz: impactPos.z });
      return;
    }

    if (outcome === "perfect_block") {
      this.combo.grantCounterWindow(defender.id, "PARRY", 0.58);
      defender.energy.gainCombatResource(12, 9);
      attacker.stunTimer = Math.max(attacker.stunTimer, 0.34);
      attacker.currentMove = null;
      this.audio.playBlock(true, defender.isPlayer);
      this.vfx.spawnHitBurst(impactPos, 0xffe46b, 1.4);
      this.vfx.spawnRing(impactPos, 0xffe46b, 2.2, 0.28);
      this.hitStopTimer = 0.085;
      this.cam.addShake(0.14, 0.14);
      this.cam.addImpactPunch?.(attacker.pos.x - defender.pos.x, attacker.pos.z - defender.pos.z, 0.16);
      defBucket.perfectCount += 1;
      this.hud.spawnWorldPopup(this.cam.camera, popupAnchor, "PERFECT PARRY!", "callout");
      this._emitTrainingTelemetry?.("PARRY", attacker, defender, moveDef, { stunOverride: 0.34 });
      this._netEmit("hit", { atkSide, defSide, outcome, ix: impactPos.x, iy: impactPos.y, iz: impactPos.z });
      return;
    }

    if (outcome === "blocked") {
      if (attacker === this.player && defender === this.enemy && !this.isPractice) {
        this.ai?.recordBlockedPlayerString?.();
      }
      const dmgVal = moveDef.damage || 30;
      const guardBefore = typeof defender.guardIntegrity === "number" ? Math.round(defender.guardIntegrity) : null;
      const guardDrain = dmgVal * (moveDef.category === "light" ? 0.35 : 0.72) * (moveDef.guardBreak ? 1.8 : 1.0);
      if (typeof defender.guardIntegrity === "number") {
        defender.guardIntegrity = Math.max(0, defender.guardIntegrity - guardDrain);
        defender.guardRegenGraceTimer = 0.65;
        if (typeof defender.guardTrail !== "number") defender.guardTrail = defender.guardIntegrity + guardDrain;
      }
      if (typeof defender.guardIntegrity === "number" && defender.guardIntegrity <= 0) {
        defender.isBlocking = false;
        defender.blockHeldElapsed = 0;
        defender.stunTimer = Math.max(defender.stunTimer || 0, 1.25);
        defender.guardIntegrity = 35;
        defender.guardTrail = Math.max(defender.guardTrail || 0, 72);
        defender.guardCrushCooldown = 1.35;
        defender.guardRegenGraceTimer = 0.65;
        defender.currentMove = null;
        defender.movePhase = "idle";
        defender.hitJitterTimer = 0.14;
        const crushChip = Math.round(dmgVal * 0.35);
        const isLethalCrush = this.isPractice && defender === this.enemy && (defender.health?.hp || 0) - crushChip < 1;
        defender.health?.applyDamage?.(crushChip);
        if (this.isPractice && defender === this.enemy && defender.health && defender.health.hp < 1) defender.health.hp = 1;
        this.audio?.playGuardCrush?.();
        this.vfx?.spawnHitBurst?.(impactPos, 0xff6b35, 1.35);
        this.vfx?.spawnRing?.(defender.pos, 0xff5a2a, 2.6, 0.34);
        this.vfx?.flipbook?.spawnImpactFlash?.(impactPos, 0xff4d2e, 1.85, 0.28);
        this.vfx?.flipbook?.spawnFlameBurst?.(impactPos, 0xffb347, 1.35, 0.32);
        this.cam?.addShake?.(0.20, 0.18);
        this.cam?.addImpactPunch?.(defender.pos.x - attacker.pos.x, defender.pos.z - attacker.pos.z, 0.24);
        this.hitStopTimer = 0.095;
        const popupText = `GUARD CRUSH!! (-${crushChip})`;
        this.hud?.spawnWorldPopup?.(this.cam.camera, popupAnchor, popupText, "callout");
        this._emitTrainingTelemetry?.("BREAK", attacker, defender, moveDef, {
          damage: crushChip,
          guardBefore,
          guardAfter: 0,
          guardState: "CRUSH",
          stunOverride: defender.stunTimer,
          isLethal: isLethalCrush,
        });
        this._netEmit?.("hit", { atkSide, defSide, outcome: "guard_crush", popupText, ix: impactPos.x, iy: impactPos.y, iz: impactPos.z });
        return;
      }
      const chip = moveDef.chipDamage || Math.round(dmgVal * 0.16);
      const isLethalChip = this.isPractice && defender === this.enemy && (defender.health?.hp || 0) - chip < 1;
      defender.health.applyDamage(chip);
      if (this.isPractice && defender === this.enemy && defender.health && defender.health.hp < 1) defender.health.hp = 1;
      defender.stunTimer = Math.max(defender.stunTimer, moveDef.blockstun || 0.16);
      defender.energy.gainCombatResource(4, 3);
      attacker.energy.gainCombatResource(3, 2);
      this.audio.playBlock(false, defender.isPlayer);
      this.vfx.spawnHitBurst(impactPos, 0x82b8ff, 0.65);
      this.hitStopTimer = (moveDef.hitstop || 0.04) * 0.6;
      const popupText = `GUARD (-${chip})`;
      this.hud.spawnWorldPopup(this.cam.camera, popupAnchor, popupText, "block");
      const guardAfter = typeof defender.guardIntegrity === "number" ? Math.round(defender.guardIntegrity) : null;
      this._emitTrainingTelemetry?.("BLOCK", attacker, defender, moveDef, {
        damage: chip,
        guardBefore,
        guardAfter,
        guardState: guardAfter !== null && guardAfter <= 24 ? "CRIMSON" : guardAfter !== null && guardAfter <= 35 ? "AMBER" : "CYAN",
        stunOverride: defender.stunTimer,
        isLethal: isLethalChip,
      });
      this._netEmit("hit", { atkSide, defSide, outcome, popupText, ix: impactPos.x, iy: impactPos.y, iz: impactPos.z });
      return;
    }

    const inDomain = this.domain.isTargetIncapacitated(defender);
    const dmgMult = attacker.getDamageMultiplier?.() || 1.0;

    // ISOH Nullification piercing Gojo's Infinity or interrupting Domain Windup
    if ((moveDef.bypassInfinity || moveDef.cancelsBuffs) && defender.infinityActive) {
      defender.infinityActive = false;
      defender.infinityTimer = 0;
      this.vfx.spawnRing(defender.pos, 0x52f2ff, 3.0, 0.3);
      this.hud.spawnWorldPopup(this.cam.camera, new THREE.Vector3(defender.pos.x, defender.pos.y + 2.25, defender.pos.z), "INFINITY PIERCED!", "callout");
    }
    if (moveDef.interruptDomainWindup && this.domain.state === "intro" && this.domain.caster === defender) {
      this.domain.interruptByNullification(attacker);
      this.hud.spawnWorldPopup(this.cam.camera, new THREE.Vector3(defender.pos.x, defender.pos.y + 2.35, defender.pos.z), "DOMAIN INTERRUPTED!", "callout");
    }

    // BLACK FLASH ("Kokusen") timed crit or ignited power-up crit!
    let isBlackFlash = false;
    if (
      !moveDef.bypassZoneCooldown &&
      (attacker.blackFlashReadyTimer > 0 || (moveDef.category && moveDef.category !== "light" && (moveDef.damage || 0) >= 60 && Math.random() < 0.16))
    ) {
      if (attacker.blackFlashReadyTimer > 0) attacker.blackFlashReadyTimer = 0;
      attacker.zoneTimer = Math.max(attacker.zoneTimer || 0, 6.0);
      attacker.energy.gainCombatResource(18, 22);
      isBlackFlash = true;
    }

    const rawDamage = Math.round((moveDef.damage || 40) * dmgMult * (isBlackFlash ? 1.55 : 1.0));

    const scaled = this.combo.registerHit(
      attacker.id,
      defender.id,
      moveDef.id,
      rawDamage,
      inDomain,
      attacker.moveSetKey || attacker.characterId || "gojo"
    );
    const isLethalHit = this.isPractice && defender === this.enemy && defender.health.hp - scaled.finalDamage < 1;
    defender.health.applyDamage(scaled.finalDamage);
    if (this.isPractice && defender === this.enemy && defender.health.hp < 1) {
      defender.health.hp = 1;
    }
    const domRate = attacker.isPlayer && this.currentLevel?.playerDomainMult ? this.currentLevel.playerDomainMult : 1.0;
    attacker.energy.gainCombatResource(moveDef.ceGainOnHit || 7, (moveDef.domainGainOnHit || 6) * domRate);
    defender.energy.gainCombatResource(3, 4);

    atkBucket.damageDealt += scaled.finalDamage;
    atkBucket.maxCombo = Math.max(atkBucket.maxCombo, scaled.comboCount);

    if (scaled.triggerEscape) {
      defender.triggerComboEscapeBurst(attacker.pos);
      this.abilities.cancelCasterStartups?.(defender);
      this.vfx.spawnRing(defender.pos, 0xffaa44, 3.0, 0.35);
      this.hud.spawnWorldPopup(this.cam.camera, popupAnchor, "CURSED ESCAPE!", "callout");
    } else {
      defender.receiveHitReaction(moveDef, attacker.pos);
      if (defender === this.enemy && !defender.health.isDead()) {
        this.abilities.cancelCasterStartups?.(defender);
        this.ai?.onHitTaken?.(moveDef, defender);
      }
    }
    if (atkSide === 1 && !this.isPractice) {
      this.ai?.recordPlayerComboStreak?.(scaled.comboCount);
    }
    this._emitTrainingTelemetry?.("HIT", attacker, defender, moveDef, {
      damage: scaled.finalDamage,
      comboHits: scaled.comboCount,
      comboDamage: scaled.comboDamage ?? scaled.finalDamage,
      comboScalePct: Math.round((scaled.scale || 1.0) * 100),
      isLethal: isLethalHit,
    });

    const heavy = !!moveDef.isHeavyImpact || moveDef.category !== "light" || isBlackFlash;
    const crit = !!moveDef.isCritical || isBlackFlash;
    const isKick = !!(moveDef.anim && moveDef.anim.includes("Kick"));
    const atkProf = getCharacterProfile(attacker.characterId || "gojo");
    const burstHex = crit ? atkProf.theme.critHex : heavy ? 0xffe46b : atkProf.theme.slashHex;

    if (isBlackFlash) {
      this.audio.playBlackFlash?.();
      this.vfx.spawnBlackFlash?.(impactPos);
      this.hud.triggerScreenFlash("rgba(255, 16, 48, 0.50)", 0.22);
      this.cam.addShake(0.32, 0.28);
      this.hitStopTimer = 0.13;
      this._netEmit("black_flash", { pos: { x: impactPos.x, y: impactPos.y, z: impactPos.z } });
    } else {
      this.audio.playHit(heavy, crit, isKick);
      this.vfx.spawnHitBurst(impactPos, burstHex, crit ? 1.55 : heavy ? 1.25 : 0.85);
      this.cam.addImpactPunch?.(defender.pos.x - attacker.pos.x, defender.pos.z - attacker.pos.z, crit ? 0.28 : heavy ? 0.18 : 0.10);
      if (crit || moveDef.isHeavyImpact) {
        this.cam.addShake(heavy ? 0.18 : 0.10, heavy ? 0.18 : 0.09);
      } else {
        this.cam.addShake(0.08, 0.06);
      }
      this.hitStopTimer = moveDef.hitstop || 0.045;
    }

    const variant = crit ? "purple" : heavy ? "heavy" : attacker.isPlayer ? "light" : "enemy";
    const popupText = isBlackFlash ? `BLACK FLASH! ${scaled.finalDamage}` : `${scaled.finalDamage} ${moveDef.label || ""}`;
    this.hud.spawnWorldPopup(this.cam.camera, popupAnchor, popupText, variant);

    this._netEmit("hit", {
      atkSide,
      defSide,
      outcome: "clean",
      heavy,
      crit,
      isKick,
      burstHex,
      esc: !!scaled.triggerEscape,
      variant,
      popupText,
      ix: impactPos.x,
      iy: impactPos.y,
      iz: impactPos.z,
    });
  }

  _checkDummyStrikes(dt) {
    const p = this.player;
    const atkProf = getCharacterProfile(p.characterId || "gojo");
    if (p.currentMove && !p.hasHitThisSwing && getMovePhase(p.currentMove, p.moveElapsed) === "active") {
      const fwd = p.getForward();
      for (const d of this.arena.dummies) {
        const dx = d.root.position.x - p.pos.x;
        const dz = d.root.position.z - p.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= p.currentMove.reach + 0.35) {
          p.hasHitThisSwing = true;
          d.tiltVel.x += fwd.z * (p.currentMove.category === "light" ? 5.5 : 8.5);
          d.tiltVel.y += -fwd.x * (p.currentMove.category === "light" ? 5.5 : 8.5);
          d.flash = 0.28;
          const res = this.combo.registerHit(p.id, "dummy", p.currentMove.id, p.currentMove.damage, true, p.moveSetKey || p.characterId || "gojo");
          this.audio.playHit(p.currentMove.category !== "light", !!p.currentMove.isCritical);
          const pos = new THREE.Vector3(d.root.position.x, 1.35, d.root.position.z);
          this.vfx.spawnHitBurst(pos, atkProf.theme.slashHex, 1.1);
          this.hud.spawnWorldPopup(this.cam.camera, new THREE.Vector3(d.root.position.x, 2.0, d.root.position.z), `${res.finalDamage} ${p.currentMove.label}`, "heavy");
          break;
        }
      }
    }

    const dummyProxyTargets = this.arena.dummies.map((d, i) => ({
      id: `dummy_${i}`,
      isPlayer: false,
      pos: d.root.position,
      yaw: 0,
      invincibleTimer: 0,
      isBlocking: false,
      infinityActive: false,
      overdriveActive: false,
      stunTimer: 0,
      flyHeadBlindTimer: 0,
      facePoint() { },
      health: { isDead: () => false, applyDamage: () => { } },
    }));
    const needsDummyTargets = this.abilities.activeEntities.some((e) =>
      e.type === "fury_cut" || e.type === "fly_head_swarm" || e.type === "chain_miles" || e.type === "isoh_nullify" || e.type === "leviathan_axe_boomerang" || e.type === "multiverse_burst"
    );
    const closestDummy = needsDummyTargets && dummyProxyTargets.length
      ? [dummyProxyTargets.reduce((a, b) => (a.pos.distanceTo(p.pos) <= b.pos.distanceTo(p.pos) ? a : b))]
      : [];

    this.abilities.tick(dt, closestDummy, this.hitDetect, (_c, victim, pseudoMove, impactPos) => {
      const d = this.arena.dummies.find((dm) => dm.root.position === victim.pos);
      if (d) {
        d.tiltVel.x += 7.5;
        d.flash = 0.28;
        this.audio.playHit(!!pseudoMove.isHeavyImpact, !!pseudoMove.isCritical, false);
        this.vfx.spawnHitBurst(impactPos, atkProf.theme.slashHex, 1.2);
        this.hud.spawnWorldPopup(this.cam.camera, new THREE.Vector3(d.root.position.x, 2.05, d.root.position.z), `${pseudoMove.damage} ${pseudoMove.label}`, "heavy");
      }
    });
    for (const ent of this.abilities.activeEntities) {
      const ePos = ent.pos || ent.caster?.pos;
      if (!ePos) continue;
      for (const d of this.arena.dummies) {
        const dist = Math.hypot(d.root.position.x - ePos.x, d.root.position.z - ePos.z);
        if (ent.type === "blue" && dist < 5.0 && dist > 0.3) {
          d.tiltVel.x += (ePos.z - d.root.position.z) * 0.6;
          d.tiltVel.y -= (ePos.x - d.root.position.x) * 0.6;
          d.flash = 0.2;
        } else if (
          (ent.type === "red" || ent.type === "purple" || ent.type === "dismantle_blade" || ent.type === "cleave_web" || ent.type === "fuga_arrow" || ent.type === "chain_miles" || ent.type === "isoh_nullify" || ent.type === "leviathan_axe_boomerang" || ent.type === "multiverse_burst") &&
          dist < 4.5
        ) {
          d.tiltVel.x += 6.5;
          d.flash = 0.28;
        }
      }
    }
  }

  _separateFighters(a, b, minSep = 0.96) {
    const dx = b.pos.x - a.pos.x;
    const dz = b.pos.z - a.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < minSep && d > 0.0005 && Math.abs(a.pos.y - b.pos.y) < 1.25) {
      const push = (minSep - d) * 0.5;
      const nx = dx / d;
      const nz = dz / d;
      a.pos.x -= nx * push;
      a.pos.z -= nz * push;
      b.pos.x += nx * push;
      b.pos.z += nz * push;
    }
  }

  _updateBladeRibbonFor(fighter) {
    if (!fighter || !this.vfx?.updateBladeRibbon || typeof fighter.getSocketWorldPos !== "function") return;
    const isToji = fighter.characterId === "toji";
    const isKratos = fighter.characterId === "kratos";
    if (!isToji && !isKratos) return;

    const weaponHidden = fighter.weaponMesh && fighter.weaponMesh.visible === false;
    const active =
      !weaponHidden &&
      !!(
        fighter.currentMove?.isWeapon ||
        fighter.isDashing ||
        fighter.currentCast === "fury_blitz" ||
        fighter.currentCast === "fury_finisher" ||
        fighter.currentCast === "isoh_nullify" ||
        fighter.currentCast === "chain_miles" ||
        fighter.currentCast === "frost_cleave" ||
        fighter.currentCast === "leviathan_cyclone" ||
        fighter.currentCast === "wrath_of_sparta"
      );
    const intense = !!(fighter.currentCast?.startsWith("fury") || fighter.heavenlyBuffTimer > 0 || fighter.enrageActive || fighter.overdriveActive);
    const basePos = fighter.getSocketWorldPos(isKratos ? "Axe_BladeBase" : "ISOH_BladeBase", this._tmpBasePos);
    const tipPos = fighter.getSocketWorldPos(isKratos ? "Axe_BladeTip" : "ISOH_BladeTip", this._tmpTipPos);
    const variant = isKratos ? (fighter.overdriveActive ? "rage" : "frost") : "crimson";
    this.vfx.updateBladeRibbon(fighter.id, basePos, tipPos, active, intense, variant);
  }

  _handleRoundEnded(p1WonRound) {
    if (this.matchPhase !== "fighting") return;
    if (p1WonRound) this.p1Rounds += 1;
    else this.p2Rounds += 1;

    this.ai?.recordRoundOutcome?.({
      playerWonRound: !!p1WonRound,
      playerHpRatio: this.player?.health?.getRatio?.() ?? 0,
      maxComboStreak: this.stats?.maxCombo || 0,
    });
    this.cam.ultimateDirector?.resetCameraState?.();

    const roundsNeeded = Math.ceil((this.bestOf || 1) / 2);
    if ((this.bestOf || 1) <= 1 || this.p1Rounds >= roundsNeeded || this.p2Rounds >= roundsNeeded) {
      this._finishMatch(this.p1Rounds >= roundsNeeded);
      return;
    }

    this.matchPhase = "round_ko";
    this.roundKoTimer = 1.75;
    this.koElapsed = 0;
    this.domain.reset();
    this.abilities.reset();
    this.powerEngine?.resetAll();
    this.arena.setDomainActive?.(false);

    const winner = p1WonRound ? this.player : this.enemy;
    const loser = p1WonRound ? this.enemy : this.player;
    _CC_KO_ANCHOR.set(
      ((winner?.pos?.x || 0) + (loser?.pos?.x || 0)) * 0.5,
      ((winner?.pos?.y || 0) + (loser?.pos?.y || 0)) * 0.5 + 1.05,
      ((winner?.pos?.z || 0) + (loser?.pos?.z || 0)) * 0.5
    );
    this.cam?.startKoChoreography?.(_CC_KO_ANCHOR);
    const kx = (loser?.pos?.x || 0) - (winner?.pos?.x || 0);
    const kz = (loser?.pos?.z || 0) - (winner?.pos?.z || 0);
    this.cam?.addImpactPunch?.(kx, kz, 0.32);

    const fb = this.vfx?.flipbook;
    if (fb?.spawnSprite) {
      const camPos = this.cam?.camera?.position;
      if (camPos) {
        _CC_CAM_SHIFT.copy(camPos).sub(_CC_KO_ANCHOR).normalize().multiplyScalar(0.18).add(_CC_KO_ANCHOR);
      } else {
        _CC_CAM_SHIFT.copy(_CC_KO_ANCHOR);
      }
      fb.spawnSprite({ row: FLIPBOOK_ROWS.spark, pos: _CC_CAM_SHIFT, colorHex: 0xffffff, startScale: 0.6, endScale: 3.4, duration: 0.26, mode: "billboard" });
      fb.spawnSprite({ row: FLIPBOOK_ROWS.slash, pos: _CC_CAM_SHIFT, colorHex: 0xff3b5c, startScale: 0.8, endScale: 4.2, duration: 0.32, mode: "oriented", initialRot: 0.733 });
      fb.spawnSprite({ row: FLIPBOOK_ROWS.slash, pos: _CC_CAM_SHIFT, colorHex: 0xffd166, startScale: 0.8, endScale: 4.2, duration: 0.32, mode: "oriented", initialRot: -0.733 });
      fb.spawnSprite({ row: FLIPBOOK_ROWS.flame, pos: _CC_CAM_SHIFT, colorHex: 0xff3b5c, startScale: 0.5, endScale: 2.8, duration: 0.48, mode: "billboard" });
    }
    this.audio.playRoundKO?.();
    this.audio.playKO(p1WonRound, this.localFighter?.characterId || "gojo");
    this.hud.showCountdown(`ROUND ${this.roundNumber} · K.O.!`, true);
  }

  _advanceToNextRound() {
    this.cam?.resetKoChoreography?.();
    this.koElapsed = 0;
    this.roundNumber += 1;
    const savedStats = { ...this.stats };
    const savedP2Stats = { ...this.p2Stats };
    const pDomCarry = Math.min(100, (this.player?.energy?.domainCharge || 0) * 0.6);
    const eDomCarry = Math.min(100, (this.enemy?.energy?.domainCharge || 0) * 0.6);

    this._keepAiMomentum = true;
    try {
      this._resetFightersAndSystems(this.currentLevel);
    } finally {
      this._keepAiMomentum = false;
    }
    this.stats = savedStats;
    this.p2Stats = savedP2Stats;
    if (this.player?.energy) this.player.energy.domainCharge = Math.max(this.player.energy.domainCharge, pDomCarry);
    if (this.enemy?.energy) this.enemy.energy.domainCharge = Math.max(this.enemy.energy.domainCharge, eDomCarry);

    this.matchPhase = "countdown";
    this.countdownTimer = 2.2;
    this.lastBeepCount = 4;
    this.roundTimer = this.currentLevel?.roundTime || 99.0;
  }

  acceptContinue() {
    if (!this.continueActive && this.matchPhase !== "continue") return;
    this.continueActive = false;
    this.continueTimer = 0;
    this.hud.hideContinue?.();
    this.startMatch(this.currentLevel);
  }

  declineContinue() {
    if (this.matchPhase !== "continue" && !this.continueActive) return;
    this.continueActive = false;
    this.continueTimer = 0;
    this.hud.hideContinue?.();
    this.matchPhase = "result";
    const pCharId = this.localFighter?.characterId || "gojo";
    this.hud.showResult(false, this.stats, pCharId, this.currentLevel, false, true);
  }

  _finishMatch(p1Won) {
    if (this.matchPhase === "result" || this.matchPhase === "continue") return;
    this.cam?.resetKoChoreography?.();
    this.koElapsed = 0;
    this.cam.ultimateDirector?.resetCameraState?.();
    const pCharId = this.localFighter?.characterId || "gojo";
    this.audio.playKO(p1Won, pCharId);
    this.domain.reset();
    if (this.netMode === "online_host") {
      this.matchPhase = "result";
      const winnerSide = p1Won ? 1 : 2;
      this._netEmit("result", { winnerSide, p2Stats: this.p2Stats });
      this.hud.showResult(p1Won, this.stats, pCharId, null, true, true);
      return;
    }
    if (!p1Won && this.currentLevel && !this.isPractice && typeof this.hud.showContinue === "function") {
      this.matchPhase = "continue";
      this.continueActive = true;
      this.continueTimer = 10.0;
      this.hud.showContinue(this.continueTimer, this.currentLevel);
      return;
    }
    this.matchPhase = "result";
    if (this.currentLevel && !this.isPractice) {
      this.onLevelComplete?.(this.currentLevel.id, p1Won, this.player.health.getRatio());
    }
    this.hud.showResult(p1Won, this.stats, pCharId, this.currentLevel, false, true);
  }

  _buildHudState() {
    const isGuest = this.netMode === "online_guest";
    const isOnline = this.netMode !== "offline";
    return {
      player: this.localFighter,
      enemy: this.remoteFighter,
      aiController: this.ai,
      comboInfo: isGuest ? (this.netGuestCombo || { hits: 0, totalDamage: 0, active: false }) : this.combo.getAttackerCombo("player"),
      domainSystem: this.domain,
      netDomainState: isGuest ? this.netGuestDomain : null,
      enemyStateOverride: isOnline ? `ONLINE · ${this.network?.rttMs || 1}ms` : null,
      roundTimer: this.roundTimer,
      bestOf: this.bestOf,
      roundNumber: this.roundNumber,
      p1Rounds: isGuest ? this.p2Rounds : this.p1Rounds,
      p2Rounds: isGuest ? this.p1Rounds : this.p2Rounds,
      lockOn: this.cam.lockOn,
      isPractice: this.isPractice,
    };
  }
}
