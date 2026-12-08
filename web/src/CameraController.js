/**
 * CameraController.js
 * Responsive Third-Person Fighting Camera with Lock-On Framing,
 * Caster Focus Cam for Special Powers & Overdrives, Domain Cinematics,
 * courtyard collision clamping, and configurable shake.
 */

import * as THREE from "three";

const HEAD_CLIP_PATTERN = /head|hair|beard|blindfold|eye|face|hat|brow|lash|helmet/i;
const _CAM_UP = new THREE.Vector3(0, 1, 0);
const _CAM_NEG_Z = new THREE.Vector3(0, 0, -1);
const _CAM_TMP1 = new THREE.Vector3();
const _CAM_TMP2 = new THREE.Vector3();
const _CAM_THIRD_POS = new THREE.Vector3();
const _KO_ANCHOR = new THREE.Vector3();
const _KO_CAM_OFFSET = new THREE.Vector3();

function getSafeWorldBonePos(fighter, boneName, out = new THREE.Vector3(), fallbackY = 1.45) {
  if (!fighter) return out.set(0, fallbackY, 0);
  const bone = fighter.bones?.[boneName] || fighter.model?.getObjectByName?.(boneName);
  if (bone && typeof bone.getWorldPosition === "function") {
    bone.updateMatrixWorld?.(true);
    bone.getWorldPosition(out);
    return out;
  }
  if (typeof fighter.getBoneWorldPos === "function") {
    out.copy(fighter.getBoneWorldPos(boneName, fallbackY));
    return out;
  }
  return out.set(fighter.pos.x, fighter.pos.y + fallbackY, fighter.pos.z);
}

function getSafeChestWorldPos(fighter, out = new THREE.Vector3()) {
  if (!fighter) return out.set(0, 1.24, 0);
  for (const name of ["Chest", "UpperTorso", "UpperChest", "Spine2", "Bip01 Spine2", "Bip001 Spine1"]) {
    const bone = fighter.bones?.[name] || fighter.model?.getObjectByName?.(name);
    if (bone && typeof bone.getWorldPosition === "function") {
      bone.updateMatrixWorld?.(true);
      bone.getWorldPosition(out);
      return out;
    }
  }
  return getSafeWorldBonePos(fighter, "Chest", out, 1.24);
}

/**
 * 4-Phase First-Person Ultimate Camera Director
 * Strict rules:
 * 1. Guarded in trigger(): ONLY abilities with abilityConfig.enableFpvUltimate === true enter FPV.
 * 2. Camera ALWAYS stays mounted to Player's own Head bone:
 *    - Case A ("victim_fpv", Enemy casts Ult): Player sees attack rushing at them (FOV 55 -> 82, recoil kick).
 *    - Case B ("attacker_fpv", Player casts Ult): Camera stays in Player's eyes (+0.14m fwd, +0.04m up),
 *      near = 0.05 so foreground arms/weapons/VFX remain 100% visible, tracks Enemy Chest/UpperTorso,
 *      FOV punches 55 -> 72 on launch, and holds 0.45s on staggering Enemy upon 90ms impact hit-stop.
 */
export class UltimateCameraDirector {
  constructor(cameraController) {
    this.cam = cameraController;
    this.enabled = true;
    this.mode = "victim_fpv"; // victim_fpv (Case A: Enemy Ult) | attacker_fpv (Case B: Player Ult)
    this.phase = "idle"; // idle | phase1_attacker | phase2_victim_fp | phase2_attacker_fp | phase3_impact | phase4_recovery
    this.active = false;
    this.phaseTimer = 0;
    this.totalTimer = 0;

    this.attacker = null;
    this.victim = null;
    this.playerFighter = null;
    this.enemyFighter = null;
    this.mountFighter = null;
    this.abilityId = "";
    this.abilityConfig = null;
    this.config = {};

    this.phase1Dur = 0.45;
    this.maxPhase2Dur = 2.25;
    this.victimPhase3Dur = 0.28;
    this.attackerPhase3Dur = 0.45;
    this.phase3Dur = 0.28;
    this.phase4Dur = 0.35;

    this.trackedProjPos = null;
    this.startThreatDist = 6.0;
    this.victimKOAccelerated = false;
    this.launchStarted = false;
    this.launchTimer = 0;

    this.hiddenMeshes = new Map();
    this.savedVictimMasked = null;
    this.maskedFighter = null;
    this.collapsedHeadBone = null;
    this.savedHeadBoneScale = new THREE.Vector3(1, 1, 1);
    this.savedFov = 54;
    this.savedNear = 0.1;

    this.currentPos = new THREE.Vector3();
    this.currentLookAt = new THREE.Vector3();
    this.recoilDir = new THREE.Vector3(0, 0.15, -1);
    this.impactStartPos = new THREE.Vector3();
    this.impactBaseQuat = new THREE.Quaternion();
    this.recoveryStartPos = new THREE.Vector3();
    this.recoveryStartQuat = new THREE.Quaternion();
    this.recoveryStartFov = 82;

    this._vHead = new THREE.Vector3();
    this._vThreat = new THREE.Vector3();
    this._vTarget = new THREE.Vector3();
    this._vDir = new THREE.Vector3();
    this._vRight = new THREE.Vector3();
    this._vFwd = new THREE.Vector3(0, 0, 1);
    this._vUp = new THREE.Vector3(0, 1, 0);
    this._vAxisTest = new THREE.Vector3();
    this._qHead = new THREE.Quaternion();
    this._eul = new THREE.Euler(0, 0, 0, "YXZ");
    this._qTmp = new THREE.Quaternion();
    this._mTmp = new THREE.Matrix4();

    this.beamFocusTimer = 0;
    this.beamCaster = null;
    this.customDist = 3.65;

    this.onEvent = null;
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
    if (!this.enabled) this.resetCameraState();
  }

  setEventHandler(fn) {
    this.onEvent = fn;
  }

  isActive() {
    return this.phase !== "idle";
  }

  getTimeScale() {
    if (this.phase === "phase1_attacker") return 0.15;
    if (this.phase === "phase2_victim_fp") return this.config.phase2TimeScale ?? 1.0;
    if (this.phase === "phase2_attacker_fp") {
      if (this.phaseTimer < 0.22) return Math.min(0.65, this.config.phase2TimeScale ?? 1.0);
      return this.config.phase2TimeScale ?? 1.0;
    }
    return 1.0;
  }

  triggerFirstPersonUltimate(caster, duration = 1.05, target = null, customDist = null) {
    // Non-blocking 3/4 diagonal shoulder framing helper when called directly
    if (!caster || !this.cam || this.isActive()) return;
    this.beamCaster = caster;
    this.beamFocusTimer = Math.max(0.25, duration);
    this.customDist = customDist || 3.65;
    const lookYaw = (caster.yaw || 0) + Math.PI;
    this.cam.yaw = this.cam._pickClearDiagonalYaw(caster.pos, lookYaw, 0.56, this.customDist);
    this.cam.pitch = 0.24;
    this.cam.targetDist = this.customDist;
  }

  /**
   * Canonical entry point for First-Person Ultimates.
   * Strictly guards on `abilityConfig.enableFpvUltimate === true` so regular skills (Slots 1-4)
   * NEVER enter First-Person View.
   */
  trigger({
    attacker,
    victim,
    player = null,
    enemy = null,
    abilityId = "",
    abilityConfig = null,
    title = "ULTIMATE",
    colorCss = "#54e8ff",
    colorHex = 0x54e8ff,
    choreographyMode = "generic",
    targetSocket = "Chest",
    phase2Duration = 2.0,
    phase2TimeScale = 1.0,
    forceUnmask = false,
  } = {}) {
    if (!abilityConfig || abilityConfig.enableFpvUltimate !== true) {
      return false;
    }
    if (!this.enabled || !attacker || !victim || victim === attacker || !this.cam?.camera) {
      return false;
    }

    this.resetCameraState();

    const resolvedPlayer = player || (victim?.isPlayer ? victim : attacker?.isPlayer ? attacker : victim);
    const resolvedEnemy = enemy || (resolvedPlayer === attacker ? victim : attacker);
    const isPlayerCast = attacker === resolvedPlayer;

    this.beamFocusTimer = 0;
    this.beamCaster = null;
    this.attacker = attacker;
    this.victim = victim;
    this.playerFighter = resolvedPlayer;
    this.enemyFighter = resolvedEnemy;
    this.mountFighter = resolvedPlayer; // NEVER swap player into enemy's body!
    this.mode = isPlayerCast ? "attacker_fpv" : "victim_fpv";
    this.abilityId = abilityId;
    this.abilityConfig = abilityConfig;
    this.config = { title, colorCss, colorHex, choreographyMode, targetSocket, phase2TimeScale };
    this.maxPhase2Dur = Math.max(0.55, phase2Duration);
    this.phase3Dur = this.mode === "attacker_fpv" ? this.attackerPhase3Dur : this.victimPhase3Dur;
    this.victimKOAccelerated = false;
    this.trackedProjPos = null;
    this.launchStarted = false;
    this.launchTimer = 0;

    this.savedFov = this.cam.camera.fov || 54;
    this.savedNear = this.cam.camera.near || 0.1;

    if (forceUnmask && attacker.characterId === "gojo" && attacker.setMasked) {
      if (attacker === this.mountFighter) {
        this.savedVictimMasked = attacker.masked;
        this.maskedFighter = attacker;
      }
      attacker.setMasked(false);
    }

    if (this.mode === "attacker_fpv") {
      // Case B: Enter Player's own first-person perspective immediately to watch enemy get hit
      this.active = true;
      this.totalTimer = 0;
      this._enterPhase2AttackerFP();
      this.onEvent?.("phase1_start", {
        attacker,
        victim,
        abilityId,
        title,
        colorCss,
        colorHex,
        mode: this.mode,
      });
      return true;
    }

    // Case A: Enemy casts Ult -> brief attacker dramatic flash before Victim FPV on Player
    this.phase = "phase1_attacker";
    this.active = true;
    this.phaseTimer = 0;
    this.totalTimer = 0;

    this._syncFighterWorldTransform(attacker);
    getSafeWorldBonePos(attacker, "Head", this._vHead, 1.56);
    const fwdX = Math.sin(attacker.yaw || 0);
    const fwdZ = Math.cos(attacker.yaw || 0);
    const rightX = Math.cos(attacker.yaw || 0);
    const rightZ = -Math.sin(attacker.yaw || 0);
    this.currentPos.set(
      this._vHead.x + fwdX * 1.18 + rightX * 0.42,
      Math.max(0.65, this._vHead.y - 0.28),
      this._vHead.z + fwdZ * 1.18 + rightZ * 0.42
    );
    this.currentLookAt.copy(this._vHead);

    this.onEvent?.("phase1_start", {
      attacker,
      victim,
      abilityId,
      title,
      colorCss,
      colorHex,
      mode: this.mode,
    });
    return true;
  }

  startCinematic(opts = {}) {
    return this.trigger(opts);
  }

  notifyAttackLaunch() {
    if (this.mode === "attacker_fpv" && !this.launchStarted) {
      this.launchStarted = true;
      this.launchTimer = 0;
    }
  }

  setTrackedProjectilePos(pos) {
    if (!this.isActive() || !pos) return;
    if (!this.trackedProjPos) this.trackedProjPos = new THREE.Vector3();
    this.trackedProjPos.set(pos.x, pos.y ?? 1.25, pos.z);
  }

  notifyHopSlash(hopPos, colorHex = null) {
    if ((this.phase !== "phase2_victim_fp" && this.phase !== "phase2_attacker_fp") || !this.cam?.camera) return;
    const cam = this.cam.camera;
    let slashPos;
    if (this.mode === "attacker_fpv" && this.enemyFighter) {
      getSafeChestWorldPos(this.enemyFighter, this._vTarget);
      slashPos = _CAM_TMP1.copy(this._vTarget);
    } else {
      _CAM_TMP2.copy(_CAM_NEG_Z).applyQuaternion(cam.quaternion);
      slashPos = _CAM_TMP1.copy(cam.position).addScaledVector(_CAM_TMP2, 0.78);
    }
    this.onEvent?.("lens_slash", {
      attacker: this.attacker,
      victim: this.victim,
      hopPos,
      lensPos: slashPos,
      colorHex: colorHex ?? this.config.colorHex,
      mode: this.mode,
    });
  }

  triggerImpact(impactWorldPos = null, colorHex = null) {
    if (this.phase !== "phase1_attacker" && this.phase !== "phase2_victim_fp" && this.phase !== "phase2_attacker_fp") {
      return false;
    }
    if (this.phase === "phase1_attacker") {
      this._enterPhase2VictimFP();
    }
    this.phase = "phase3_impact";
    this.phaseTimer = 0;
    this.phase3Dur = this.mode === "attacker_fpv" ? this.attackerPhase3Dur : this.victimPhase3Dur;

    const cam = this.cam.camera;
    this.impactStartPos.copy(cam.position);
    this.impactBaseQuat.copy(cam.quaternion);

    if (this.mode === "attacker_fpv") {
      // Impact bursts ON enemy chest while camera stays locked in Player's eyes watching them stagger
      getSafeChestWorldPos(this.enemyFighter, this._vTarget);
      const impactPos = impactWorldPos
        ? _CAM_TMP1.set(impactWorldPos.x, impactWorldPos.y ?? 1.24, impactWorldPos.z)
        : _CAM_TMP1.copy(this._vTarget);
      this.onEvent?.("phase3_impact", {
        attacker: this.attacker,
        victim: this.victim,
        abilityId: this.abilityId,
        hitStop: 0.09,
        colorCss: this.config.colorCss,
        colorHex: colorHex ?? this.config.colorHex,
        lensImpactPos: impactPos,
        mode: this.mode,
      });
      return true;
    }

    getSafeWorldBonePos(this.mountFighter || this.victim, "Head", this._vHead, 1.54);
    const src = impactWorldPos
      ? this._vThreat.set(impactWorldPos.x, impactWorldPos.y ?? 1.35, impactWorldPos.z)
      : this._resolveThreatWorldPos(this._vThreat);
    this.recoilDir.subVectors(this._vHead, src);
    if (this.recoilDir.lengthSq() < 1e-4) {
      this.recoilDir.copy(_CAM_NEG_Z).applyQuaternion(cam.quaternion).multiplyScalar(-1);
    } else {
      this.recoilDir.normalize();
    }
    this.recoilDir.y = Math.max(0.14, this.recoilDir.y + 0.18);
    this.recoilDir.normalize();

    _CAM_TMP2.copy(_CAM_NEG_Z).applyQuaternion(cam.quaternion);
    const lensImpactPos = _CAM_TMP1.copy(cam.position).addScaledVector(_CAM_TMP2, 0.72);

    this.onEvent?.("phase3_impact", {
      attacker: this.attacker,
      victim: this.victim,
      abilityId: this.abilityId,
      hitStop: 0.09,
      colorCss: this.config.colorCss,
      colorHex: colorHex ?? this.config.colorHex,
      lensImpactPos,
      mode: this.mode,
    });
    return true;
  }

  notifyVictimKO() {
    if (!this.isActive() || this.victimKOAccelerated) return;
    this.victimKOAccelerated = true;
    if (this.phase === "phase1_attacker" || this.phase === "phase2_victim_fp" || this.phase === "phase2_attacker_fp") {
      const impactHint = this.mode === "attacker_fpv"
        ? getSafeChestWorldPos(this.enemyFighter, this._vTarget)
        : (this.trackedProjPos || this.attacker?.pos);
      this.triggerImpact(impactHint, this.config.colorHex);
    }
  }

  _syncFighterWorldTransform(fighter) {
    if (!fighter?.root) return;
    if (fighter.pos && fighter.root.position !== fighter.pos) {
      fighter.root.position.copy(fighter.pos);
    }
    if (typeof fighter.yaw === "number") {
      fighter.root.rotation.y = fighter.yaw;
    }
    fighter.root.updateMatrixWorld?.(true);
  }

  _resolveHeadLocalAxes(fighter, outFwd, outUp) {
    const yaw = fighter?.yaw || 0;
    const bodyFwdX = Math.sin(yaw);
    const bodyFwdZ = Math.cos(yaw);
    const headBone = fighter?.bones?.Head || fighter?.model?.getObjectByName?.("Head");

    if (headBone && typeof headBone.getWorldQuaternion === "function") {
      headBone.updateMatrixWorld?.(true);
      headBone.getWorldQuaternion(this._qHead);

      // Standard rig (+Z forward, +Y up); falls back safely on Biped skeletons (e.g. Naruto/Spider-Man)
      outFwd.set(0, 0, 1).applyQuaternion(this._qHead).normalize();
      outUp.set(0, 1, 0).applyQuaternion(this._qHead).normalize();

      const fwdDot = outFwd.x * bodyFwdX + outFwd.z * bodyFwdZ;
      if (fwdDot < 0.35 || outUp.y < 0.35) {
        let bestFwdDot = 0.45;
        let bestUpDot = 0.45;
        let foundFwd = false;
        let foundUp = false;
        const dirs = [
          [1, 0, 0], [-1, 0, 0],
          [0, 1, 0], [0, -1, 0],
          [0, 0, 1], [0, 0, -1],
        ];
        for (const [ax, ay, az] of dirs) {
          this._vAxisTest.set(ax, ay, az).applyQuaternion(this._qHead).normalize();
          const dF = this._vAxisTest.x * bodyFwdX + this._vAxisTest.z * bodyFwdZ;
          if (dF > bestFwdDot) {
            bestFwdDot = dF;
            outFwd.copy(this._vAxisTest);
            foundFwd = true;
          }
          if (this._vAxisTest.y > bestUpDot) {
            bestUpDot = this._vAxisTest.y;
            outUp.copy(this._vAxisTest);
            foundUp = true;
          }
        }
        if (!foundFwd) outFwd.set(bodyFwdX, 0, bodyFwdZ).normalize();
        if (!foundUp) outUp.set(0, 1, 0);
      }
      return;
    }

    outFwd.set(bodyFwdX, 0, bodyFwdZ).normalize();
    outUp.set(0, 1, 0);
  }

  _hideMountHeadMeshes(fighter, allowWholeBodyFallback = true) {
    this.hiddenMeshes.clear();
    this.collapsedHeadBone = null;
    if (!fighter) return;

    if (fighter.characterId === "gojo" && this.savedVictimMasked === null) {
      this.savedVictimMasked = fighter.masked;
      this.maskedFighter = fighter;
    }

    if (fighter.model) {
      const headMatches = [];
      const allMeshes = [];
      fighter.model.traverse((obj) => {
        if (obj.isMesh) {
          allMeshes.push(obj);
          if (HEAD_CLIP_PATTERN.test(obj.name || "")) {
            headMatches.push(obj);
          }
        }
      });

      const targets = headMatches.length > 0
        ? headMatches
        : (allowWholeBodyFallback ? allMeshes : []);
      for (const m of targets) {
        this.hiddenMeshes.set(m, m.visible);
        m.visible = false;
      }

      // Single-mesh rigs in Attacker FPV keep 100% of torso/arms/hands visible while collapsing ONLY the Head leaf bone
      if (!allowWholeBodyFallback && headMatches.length === 0) {
        const headBone = fighter.bones?.Head || fighter.model.getObjectByName?.("Head");
        if (headBone?.scale) {
          this.collapsedHeadBone = headBone;
          this.savedHeadBoneScale.copy(headBone.scale);
          headBone.scale.set(0.001, 0.001, 0.001);
        }
      }
    }
  }

  _restoreMountHeadMeshes() {
    for (const [m, wasVis] of this.hiddenMeshes.entries()) {
      if (m) m.visible = wasVis;
    }
    this.hiddenMeshes.clear();
    if (this.collapsedHeadBone?.scale) {
      this.collapsedHeadBone.scale.copy(this.savedHeadBoneScale);
      this.collapsedHeadBone.updateMatrixWorld?.(true);
    }
    this.collapsedHeadBone = null;

    const gojoTarget = this.maskedFighter || this.mountFighter || this.victim;
    if (gojoTarget?.characterId === "gojo" && typeof this.savedVictimMasked === "boolean") {
      gojoTarget.setMasked?.(this.savedVictimMasked);
    }
    this.savedVictimMasked = null;
    this.maskedFighter = null;
  }

  _enterPhase2VictimFP() {
    this.phase = "phase2_victim_fp";
    this.phaseTimer = 0;
    const mount = this.mountFighter || this.victim;
    this._hideMountHeadMeshes(mount, true);

    const cam = this.cam.camera;
    if (cam) {
      cam.fov = 55;
      cam.near = Math.max(0.22, this.savedNear);
      cam.updateProjectionMatrix();
    }
    this._syncFighterWorldTransform(mount);
    this._syncFighterWorldTransform(this.attacker);
    getSafeWorldBonePos(mount, "Head", this._vHead, 1.54);
    this._resolveThreatWorldPos(this._vThreat);
    this.startThreatDist = Math.max(1.8, this._vHead.distanceTo(this._vThreat));
    this.currentLookAt.copy(this._vThreat);
    this.onEvent?.("phase2_start", {
      attacker: this.attacker,
      victim: this.victim,
      abilityId: this.abilityId,
      mode: this.mode,
    });
  }

  _enterPhase2AttackerFP() {
    this.phase = "phase2_attacker_fp";
    this.phaseTimer = 0;
    const mount = this.mountFighter; // Player's own Head bone!
    // Never hide merged body/arms/hands; only hide Player's Head/Hair/Blindfold meshes
    this._hideMountHeadMeshes(mount, false);

    this._syncFighterWorldTransform(mount);
    this._syncFighterWorldTransform(this.enemyFighter);

    const cam = this.cam.camera;
    if (cam) {
      cam.fov = 55;
      cam.near = 0.05; // Prevent near-plane clipping on foreground fists/blades/beams
      cam.updateProjectionMatrix();
      this._computeAttackerEyePos(mount, cam.position);
    }

    getSafeChestWorldPos(this.enemyFighter, this._vTarget);
    this.currentLookAt.copy(this._vTarget);
    cam?.lookAt(this.currentLookAt);

    this.onEvent?.("phase2_start", {
      attacker: this.attacker,
      victim: this.victim,
      abilityId: this.abilityId,
      mode: this.mode,
    });
  }

  _computeAttackerEyePos(mount, outPos) {
    // Sample real Head world position before head bone collapse scale affects children (position stays true on Head)
    if (this.collapsedHeadBone?.scale) {
      this.collapsedHeadBone.scale.copy(this.savedHeadBoneScale);
    }
    this._syncFighterWorldTransform(mount);
    getSafeWorldBonePos(mount, "Head", this._vHead, 1.54);
    this._resolveHeadLocalAxes(mount, this._vFwd, this._vUp);
    if (this.collapsedHeadBone?.scale) {
      this.collapsedHeadBone.scale.set(0.001, 0.001, 0.001);
      this.collapsedHeadBone.updateMatrixWorld?.(true);
    }
    return outPos
      .copy(this._vHead)
      .addScaledVector(this._vFwd, 0.14)
      .addScaledVector(this._vUp, 0.04);
  }

  _enterPhase4Recovery() {
    this.phase = "phase4_recovery";
    this.phaseTimer = 0;
    this._restoreMountHeadMeshes();
    const cam = this.cam.camera;
    if (cam) {
      cam.near = this.savedNear;
      cam.updateProjectionMatrix();
      this.recoveryStartPos.copy(cam.position);
      this.recoveryStartQuat.copy(cam.quaternion);
      this.recoveryStartFov = cam.fov || 72;
    }
    this.onEvent?.("phase4_start", {
      attacker: this.attacker,
      victim: this.victim,
      abilityId: this.abilityId,
      mode: this.mode,
    });
  }

  _resolveThreatWorldPos(out) {
    if (this.config.choreographyMode === "projectile_rush" && this.trackedProjPos) {
      return out.copy(this.trackedProjPos);
    }
    if (this.trackedProjPos && !this.config.preferAttackerBone) {
      return out.copy(this.trackedProjPos);
    }
    const sock = this.config.targetSocket || "Chest";
    if ((sock === "ISOH_BladeTip" || sock === "Axe_BladeTip") && this.attacker?.getSocketWorldPos) {
      return this.attacker.getSocketWorldPos(sock, out);
    }
    return getSafeWorldBonePos(this.attacker, sock, out, 1.32);
  }

  /**
   * Single guaranteed restoration routine called on completion, stagger-interrupt, or Round KO.
   * Always restores Player head/hair/blindfold visibility, Head bone scale, camera.near,
   * camera.fov, timeScale (1.0 when idle), letterbox bars, and combat HUD.
   */
  resetCameraState() {
    const wasActive = this.phase !== "idle" || this.hiddenMeshes.size > 0 || !!this.collapsedHeadBone;
    try {
      this.beamFocusTimer = 0;
      this.beamCaster = null;
      this._restoreMountHeadMeshes();
      const cam = this.cam?.camera;
      if (cam) {
        if (Math.abs((cam.fov || 54) - this.savedFov) > 0.05) {
          cam.fov = this.savedFov;
        }
        cam.near = this.savedNear || 0.1;
        cam.updateProjectionMatrix();
      }
      this.phase = "idle";
      this.active = false;
      this.phaseTimer = 0;
      this.totalTimer = 0;
      this.attacker = null;
      this.victim = null;
      this.playerFighter = null;
      this.enemyFighter = null;
      this.mountFighter = null;
      this.abilityConfig = null;
      this.trackedProjPos = null;
      this.victimKOAccelerated = false;
      this.launchStarted = false;
      if (wasActive) {
        this.onEvent?.("cleanup", {});
      }
    } finally {
      this.phase = "idle";
      this.active = false;
    }
  }

  forceAbort() {
    this.resetCameraState();
  }

  clear() {
    this.resetCameraState();
  }

  /**
   * Drives active First-Person Ult choreography OR fallback beam focus framing.
   * Returns true if CameraController should skip standard 3rd-person positioning this frame.
   */
  updateCinematicFrame(dt, thirdPersonPos, thirdPersonLookAt) {
    if (this.phase === "idle") {
      if (this.beamFocusTimer > 0 && this.beamCaster) {
        this.beamFocusTimer = Math.max(0, this.beamFocusTimer - dt);
        if (this.beamFocusTimer <= 0 || this.beamCaster.health?.isDead()) {
          this.beamCaster = null;
          return false;
        }
        return false;
      }
      return false;
    }

    const cam = this.cam?.camera;
    if (!cam || !this.attacker || !this.victim) {
      this.resetCameraState();
      return false;
    }

    // Stagger-interrupt safety: if the caster gets staggered/KO'd mid-startup before impact, cleanly restore!
    if (
      (this.phase === "phase1_attacker" || this.phase === "phase2_attacker_fp" || this.phase === "phase2_victim_fp") &&
      (this.attacker.health?.isDead() ||
        ((this.attacker.stunTimer > 0 || this.attacker.knockdownTimer > 0) && (this.attacker.castLockTimer || 0) <= 0))
    ) {
      this.resetCameraState();
      return false;
    }

    try {
      this.phaseTimer += dt;
      this.totalTimer += dt;

      if (this.phase === "phase1_attacker") {
        this._syncFighterWorldTransform(this.attacker);
        getSafeWorldBonePos(this.attacker, "Head", this._vHead, 1.56);
        const fwdX = Math.sin(this.attacker.yaw || 0);
        const fwdZ = Math.cos(this.attacker.yaw || 0);
        const rightX = Math.cos(this.attacker.yaw || 0);
        const rightZ = -Math.sin(this.attacker.yaw || 0);
        const u = Math.min(1, this.phaseTimer / this.phase1Dur);
        const desired = this._vThreat.set(
          this._vHead.x + fwdX * (1.26 - u * 0.20) + rightX * (0.44 - u * 0.14),
          Math.max(0.65, this._vHead.y - 0.24),
          this._vHead.z + fwdZ * (1.26 - u * 0.20) + rightZ * (0.44 - u * 0.14)
        );
        this.currentPos.lerp(desired, Math.min(1, dt * 16));
        this.currentLookAt.lerp(this._vHead, Math.min(1, dt * 18));
        cam.position.copy(this.currentPos);
        cam.lookAt(this.currentLookAt);
        cam.fov = THREE.MathUtils.lerp(this.savedFov, 44, u);
        cam.updateProjectionMatrix();

        if (this.phaseTimer >= this.phase1Dur) {
          this._enterPhase2VictimFP();
        }
        return true;
      }

      if (this.phase === "phase2_attacker_fp") {
        // Case B: Camera mounted strictly to Player's Head (+0.14m fwd, +0.04m up), aimed at Enemy Chest
        this._computeAttackerEyePos(this.mountFighter, cam.position);

        this._syncFighterWorldTransform(this.enemyFighter);
        getSafeChestWorldPos(this.enemyFighter, this._vTarget);

        const damp = this.config.choreographyMode === "blitz_hops" ? 28.0 : 18.0;
        this.currentLookAt.lerp(this._vTarget, Math.min(1, dt * damp));

        // Snappy forward FOV punch (55 -> 72) + subtle launch recoil kick on attack release
        if (!this.launchStarted && this.phaseTimer >= 0.24) {
          this.notifyAttackLaunch();
        }
        let punchU = 0;
        if (this.launchStarted) {
          this.launchTimer += dt;
          punchU = Math.min(1, this.launchTimer / Math.max(0.28, this.maxPhase2Dur * 0.45));
          const kickBack = Math.exp(-this.launchTimer * 8.5) * Math.sin(this.launchTimer * 28) * 0.045;
          cam.position.addScaledVector(this._vFwd, -Math.max(0, kickBack));
        }

        cam.lookAt(this.currentLookAt);
        cam.fov = THREE.MathUtils.lerp(55, 72, punchU);
        cam.near = 0.05;
        cam.updateProjectionMatrix();

        if (this.phaseTimer >= this.maxPhase2Dur) {
          this.triggerImpact(this._vTarget, this.config.colorHex);
        }
        return true;
      }

      if (this.phase === "phase2_victim_fp") {
        // Case A: Victim First-Person POV attached to Player's Head (+0.12m forward toward incoming threat)
        const mount = this.mountFighter || this.victim;
        this._syncFighterWorldTransform(mount);
        this._syncFighterWorldTransform(this.attacker);
        getSafeWorldBonePos(mount, "Head", this._vHead, 1.54);
        this._resolveThreatWorldPos(this._vThreat);

        this._vDir.subVectors(this._vThreat, this._vHead);
        const dist = Math.max(0.3, this._vDir.length());
        this._vDir.divideScalar(dist);

        const t = this.totalTimer;
        const swayX = Math.sin(t * 7.8) * 0.015;
        const swayY = Math.cos(t * 11.4) * 0.011;
        this._vRight.crossVectors(this._vDir, _CAM_UP).normalize();

        cam.position
          .copy(this._vHead)
          .addScaledVector(this._vDir, 0.12)
          .addScaledVector(this._vRight, swayX);
        cam.position.y += swayY;

        const trackDamp = this.config.choreographyMode === "blitz_hops" ? 18.0 : 12.5;
        this.currentLookAt.lerp(this._vThreat, Math.min(1, dt * trackDamp));
        cam.lookAt(this.currentLookAt);
        cam.rotateZ(Math.sin(t * 9.5) * 0.032);

        const distRatio = 1 - Math.max(0, Math.min(1, (dist - 0.9) / Math.max(1.8, this.startThreatDist)));
        const timeRatio = Math.min(1, this.phaseTimer / Math.max(0.45, this.maxPhase2Dur * 0.85));
        const widenT = Math.min(1, Math.max(distRatio, timeRatio * 0.72));
        cam.fov = THREE.MathUtils.lerp(55, 82, widenT);
        cam.updateProjectionMatrix();

        if ((this.trackedProjPos && dist < 0.78) || this.phaseTimer >= this.maxPhase2Dur) {
          this.triggerImpact(this._vThreat, this.config.colorHex);
        }
        return true;
      }

      if (this.phase === "phase3_impact") {
        if (this.mode === "attacker_fpv") {
          // Hold Player FPV cleanly locked onto Enemy's staggering chest/torso for 0.45s!
          const u = Math.min(1, this.phaseTimer / this.phase3Dur);
          this._computeAttackerEyePos(this.mountFighter, cam.position);
          this._syncFighterWorldTransform(this.enemyFighter);
          getSafeChestWorldPos(this.enemyFighter, this._vTarget);

          this.currentLookAt.lerp(this._vTarget, Math.min(1, dt * 22.0));
          const sx = (Math.random() - 0.5) * 0.075 * (1 - u);
          const sy = (Math.random() - 0.5) * 0.075 * (1 - u);
          cam.position.x += sx;
          cam.position.y += sy;
          cam.lookAt(this.currentLookAt);
          cam.fov = THREE.MathUtils.lerp(72, 66, u);
          cam.updateProjectionMatrix();

          if (this.phaseTimer >= this.phase3Dur) {
            this._enterPhase4Recovery();
          }
          return true;
        }

        const u = Math.min(1, this.phaseTimer / this.phase3Dur);
        const kick = Math.sin(u * Math.PI * 0.82);
        const sx = (Math.random() - 0.5) * 0.14 * (1 - u);
        const sy = (Math.random() - 0.5) * 0.14 * (1 - u);

        cam.position
          .copy(this.impactStartPos)
          .addScaledVector(this.recoilDir, kick * 0.95);
        cam.position.x += sx;
        cam.position.y += sy;

        this._eul.set(0.24 * kick, 0.0, -0.22 * kick, "YXZ");
        this._qTmp.setFromEuler(this._eul);
        cam.quaternion.copy(this.impactBaseQuat).multiply(this._qTmp);

        if (this.phaseTimer >= this.phase3Dur) {
          this._enterPhase4Recovery();
        }
        return true;
      }

      if (this.phase === "phase4_recovery") {
        const u = Math.min(1, this.phaseTimer / this.phase4Dur);
        const sm = u * u * (3 - 2 * u);

        cam.position.lerpVectors(this.recoveryStartPos, thirdPersonPos, sm);
        this._mTmp.lookAt(thirdPersonPos, thirdPersonLookAt, _CAM_UP);
        this._qTmp.setFromRotationMatrix(this._mTmp);
        cam.quaternion.copy(this.recoveryStartQuat).slerp(this._qTmp, sm);

        cam.fov = THREE.MathUtils.lerp(this.recoveryStartFov, this.savedFov, sm);
        cam.updateProjectionMatrix();

        if (this.phaseTimer >= this.phase4Dur) {
          this.resetCameraState();
        }
        return true;
      }
    } catch (_) {
      this.resetCameraState();
    }
    return false;
  }

  update(dt, anchor) {
    if (this.phase !== "idle") return false;
    if (this.beamFocusTimer <= 0 || !this.beamCaster) return false;
    const c = this.beamCaster;
    const yaw = c.yaw || 0;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    anchor.set(
      c.pos.x + rightX * 0.52 + fwdX * 1.65,
      c.pos.y + 1.34,
      c.pos.z + rightZ * 0.52 + fwdZ * 1.65
    );
    return true;
  }
}

export class CameraController {
  constructor(camera, domElement) {
    this.camera = camera;
    this.baseFov = camera?.fov || 55;
    this.dom = domElement;

    this.lockOn = true;
    this.shakeEnabled = true;
    this.yaw = 0.35;
    this.pitch = 0.24;
    this.dist = 4.25;
    this.targetDist = 4.25;

    this.lookTarget = new THREE.Vector3(0, 1.35, 0);
    this._tmpAnchor = new THREE.Vector3();
    this.shakeTimer = 0;
    this.shakeMag = 0;
    this._punchOffset = new THREE.Vector3();
    this.cinematicMode = "none"; // none | domain_intro | domain_active
    this.cinematicCaster = null;
    this.cinematicAnimationsEnabled = true;
    this.ultimateDirector = new UltimateCameraDirector(this);

    // Special Ability / Power-Up Focus Camera
    this.focusTarget = null;
    this.focusTimer = 0;
    this.focusDist = 2.85;
    this.focusOrbitSpeed = 1.1;

    this.dragPtrId = null;
    this.lastX = 0;
    this.lastY = 0;

    this.koActive = false;
    this.koElapsed = 0;
    this.koDuration = 1.75;
    this.koStartYaw = 0.35;
    this.koSweepDir = 1;

    if (domElement) this._bindPointerOrbit();
  }

  _bindPointerOrbit() {
    this.dom.addEventListener("pointerdown", (e) => {
      if (e.target !== this.dom) return;
      this.dragPtrId = e.pointerId;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      try { this.dom.setPointerCapture?.(e.pointerId); } catch (_) { }
    });

    window.addEventListener("pointermove", (e) => {
      if (e.pointerId !== this.dragPtrId) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.yaw -= dx * 0.006;
      this.pitch = Math.max(0.05, Math.min(0.68, this.pitch + dy * 0.0045));
    });

    const release = (e) => {
      if (e.pointerId === this.dragPtrId) this.dragPtrId = null;
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);

    this.dom.addEventListener(
      "wheel",
      (e) => {
        this.targetDist = Math.max(2.4, Math.min(7.5, this.targetDist + Math.sign(e.deltaY) * 0.35));
      },
      { passive: true }
    );
  }

  setShakeEnabled(enabled) {
    this.shakeEnabled = !!enabled;
    if (!this.shakeEnabled) {
      this.shakeTimer = 0;
      this.shakeMag = 0;
    }
  }

  addShake(duration = 0.14, magnitude = 0.12) {
    if (!this.shakeEnabled) return;
    this.shakeTimer = Math.max(this.shakeTimer, duration);
    this.shakeMag = Math.max(this.shakeMag, magnitude);
  }

  addImpactPunch(dx = 0, dz = 1, strength = 0.18) {
    if (!this.shakeEnabled) return;
    const len = Math.hypot(dx, dz) || 1;
    const s = Math.min(0.42, Math.max(0.05, Number(strength) || 0.18));
    this._punchOffset.set((dx / len) * s, -s * 0.22, (dz / len) * s);
  }

  _pickClearDiagonalYaw(subjectPos, baseAngle, offsetAbs, testDist) {
    const candA = baseAngle + offsetAbs;
    const candB = baseAngle - offsetAbs;
    const score = (y) => {
      const cx = subjectPos.x + Math.sin(y) * testDist;
      const cz = subjectPos.z + Math.cos(y) * testDist;
      const wallMargin = Math.min(13.2 - Math.abs(cx), 13.0 - Math.abs(cz));
      let d = ((y - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (d < -Math.PI) d += Math.PI * 2;
      // Prefer inside-arena clearance first, then closeness to current camera side to avoid sudden 180 whips
      return (wallMargin < 0 ? wallMargin * 10 : Math.min(wallMargin, 3)) - Math.abs(d) * 0.45;
    };
    return score(candA) >= score(candB) ? candA : candB;
  }

  focusOnCaster(caster, duration = 0.72, dist = 2.85, orbitSpeed = 1.15, menuFraming = false) {
    if (!caster) return;
    if (!this.cinematicAnimationsEnabled && !menuFraming) return;
    this.focusTarget = caster;
    this.focusTimer = Math.max(this.focusTimer, duration);
    this.menuFraming = menuFraming === "select" ? "select" : !!menuFraming;

    if (this.menuFraming) {
      this.focusDist = dist;
      this.focusOrbitSpeed = this.menuFraming === "select" ? 0.0 : orbitSpeed;
      if (this.menuFraming === "select") {
        this.yaw = 0.0;
        this.pitch = 0.06;
      } else {
        this.yaw = caster.yaw - 0.16;
      }
      return;
    }

    // Over-the-shoulder diagonal action camera looking past caster toward the attack & opponent
    const actionDist = Math.max(3.55, dist + 0.65);
    this.focusDist = actionDist;
    this.focusOrbitSpeed = Math.min(0.32, orbitSpeed * 0.3);
    const rearYaw = caster.yaw + Math.PI;
    this.yaw = this._pickClearDiagonalYaw(caster.pos, rearYaw, 0.54, actionDist);
  }

  clearFocus() {
    this.focusTarget = null;
    this.focusTimer = 0;
    this.menuFraming = false;
    this.ultimateDirector?.clear();
  }

  startKoChoreography(anchorVec) {
    this.koActive = true;
    this.koElapsed = 0;
    this.koDuration = 1.75;
    if (anchorVec) {
      _KO_ANCHOR.set(anchorVec.x || 0, anchorVec.y || 1.05, anchorVec.z || 0);
    } else {
      _KO_ANCHOR.set(0, 1.05, 0);
    }
    this.koStartYaw = this.yaw;
    // Pick 22 deg sweep direction away from nearest arena edge
    const edgeA = this._pickClearDiagonalYaw(_KO_ANCHOR, this.koStartYaw, 22 * (Math.PI / 180), this.targetDist * 0.72);
    this.koSweepDir = edgeA >= this.koStartYaw ? 1 : -1;
  }

  resetKoChoreography() {
    this.koActive = false;
    this.koElapsed = 0;
    const base = this.baseFov || 55;
    if (this.camera && Math.abs((this.camera.fov || base) - base) > 0.01) {
      this.camera.fov = base;
      this.camera.updateProjectionMatrix?.();
    }
  }

  resetBehindPlayer(player, enemy = null) {
    this.clearFocus();
    if (enemy && this.lockOn) {
      const dx = enemy.pos.x - player.pos.x;
      const dz = enemy.pos.z - player.pos.z;
      this.yaw = Math.atan2(-dx, -dz) + 0.32;
    } else {
      this.yaw = player.yaw + Math.PI;
    }
    this.pitch = 0.24;
    this.targetDist = 4.15;
  }

  toggleLockOn() {
    this.lockOn = !this.lockOn;
    return this.lockOn;
  }

  setCinematicAnimationsEnabled(enabled) {
    this.cinematicAnimationsEnabled = !!enabled;
    this.ultimateDirector?.setEnabled?.(this.cinematicAnimationsEnabled);
    if (!this.cinematicAnimationsEnabled) {
      if (!this.menuFraming) {
        this.focusTarget = null;
        this.focusTimer = 0;
      }
      if (this.cinematicMode !== "none") {
        this.cinematicMode = "none";
        this.cinematicCaster = null;
      }
    }
  }

  setCinematicMode(mode, caster = null) {
    if (!this.cinematicAnimationsEnabled && mode && mode !== "none") {
      this.cinematicMode = "none";
      this.cinematicCaster = null;
      return;
    }
    this.cinematicMode = mode;
    this.cinematicCaster = caster || null;
    if (mode === "domain_intro" && caster) {
      this.yaw = this._pickClearDiagonalYaw(caster.pos, caster.yaw + Math.PI, 0.62, 3.35);
    }
  }

  update(dt, player, enemy) {
    if (!player) return;

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer === 0) this.shakeMag = 0;
    }
    if (this._punchOffset.lengthSq() > 1e-6) {
      this._punchOffset.multiplyScalar(Math.exp(-16.0 * dt));
    } else {
      this._punchOffset.set(0, 0, 0);
    }

    if (this.focusTimer > 0) {
      this.focusTimer = Math.max(0, this.focusTimer - dt);
      if (this.focusTimer === 0) this.focusTarget = null;
    }

    let desiredDist = this.targetDist;
    const anchor = this._tmpAnchor.set(player.pos.x, player.pos.y + 1.38, player.pos.z);

    if (this.koActive) {
      this.koElapsed = Math.min(this.koDuration, this.koElapsed + dt);
      anchor.copy(_KO_ANCHOR);
      const base = this.baseFov || 55;
      let desiredFov = base;
      if (this.koElapsed < 0.14) {
        desiredFov = base;
        desiredDist = this.targetDist * 0.88;
        this.yaw = this.koStartYaw;
      } else if (this.koElapsed < 1.25) {
        const p = (this.koElapsed - 0.14) / 1.11;
        const pSmooth = p * p * (3 - 2 * p);
        desiredFov = base - (base - 42) * pSmooth;
        desiredDist = this.targetDist * (1.0 - 0.28 * pSmooth);
        this.yaw = this.koStartYaw + this.koSweepDir * (22 * (Math.PI / 180)) * pSmooth;
        this.pitch = THREE.MathUtils.lerp(this.pitch, 0.17, Math.min(1, dt * 7));
      } else {
        const r = Math.min(1, (this.koElapsed - 1.25) / 0.50);
        desiredFov = 42 + (base - 42) * r;
        desiredDist = THREE.MathUtils.lerp(this.targetDist * 0.72, this.targetDist * 0.96, r);
      }
      if (this.camera && Math.abs((this.camera.fov || base) - desiredFov) > 0.02) {
        this.camera.fov = desiredFov;
        this.camera.updateProjectionMatrix?.();
      }
    } else if (this.ultimateDirector?.update(dt, anchor)) {
      desiredDist = this.ultimateDirector.customDist || 3.65;
      this.pitch = THREE.MathUtils.lerp(this.pitch, 0.24, dt * 10);
    } else if (this.cinematicMode === "domain_intro") {
      const subject = this.cinematicCaster || player;
      anchor.set(subject.pos.x, subject.pos.y + 1.32, subject.pos.z);
      this.yaw += dt * 0.48;
      desiredDist = 3.35;
      this.pitch = THREE.MathUtils.lerp(this.pitch, 0.21, dt * 6);
    } else if (this.animLabFreeOrbit) {
      anchor.set(player.pos.x, player.pos.y + 1.18, player.pos.z);
      desiredDist = Math.max(2.2, Math.min(7.5, this.targetDist || 3.6));
    } else if (this.focusTimer > 0 && this.focusTarget) {
      // Action Focus Camera: frames caster pose + attack trajectory/target clearly!
      const subject = this.focusTarget;
      anchor.set(subject.pos.x, subject.pos.y + 1.32, subject.pos.z);
      if (this.menuFraming) {
        if (this.menuFraming === "select") {
          const aspect = this.camera?.aspect || 1.77;
          anchor.set(0, aspect < 1.0 ? 0.56 : 0.78, 0.25);
          this.focusDist = aspect < 1.0 ? 3.55 : aspect < 1.35 ? 3.05 : 2.65;
          this.pitch = THREE.MathUtils.lerp(this.pitch, 0.04, dt * 7);
          this.yaw = THREE.MathUtils.lerp(this.yaw, 0.0, dt * 7);
        } else {
          const rightX = Math.cos(this.yaw);
          const rightZ = -Math.sin(this.yaw);
          anchor.x -= rightX * 1.48;
          anchor.z -= rightZ * 1.48;
          this.pitch = THREE.MathUtils.lerp(this.pitch, 0.11, dt * 7);
        }
      } else {
        this.pitch = THREE.MathUtils.lerp(this.pitch, 0.26, dt * 7);
      }
      this.yaw += dt * this.focusOrbitSpeed;
      desiredDist = this.focusDist;
    } else if (this.lockOn && enemy && !enemy.health.isDead() && this.dragPtrId === null) {
      const dx = enemy.pos.x - player.pos.x;
      const dz = enemy.pos.z - player.pos.z;
      const sep = Math.hypot(dx, dz);

      const midX = player.pos.x + dx * 0.36;
      const midZ = player.pos.z + dz * 0.36;
      const midY = (player.pos.y + enemy.pos.y) * 0.4 + 1.32;
      anchor.set(midX, midY, midZ);

      if (sep > 0.4) {
        const idealYaw = Math.atan2(-dx, -dz) + 0.34;
        let diff = ((idealYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 4.2);
      }

      desiredDist = Math.max(3.4, Math.min(6.4, 3.1 + sep * 0.36));
      if (this.cinematicMode === "domain_active") desiredDist = Math.max(desiredDist, 4.75);
      this.pitch = THREE.MathUtils.lerp(this.pitch, 0.24, Math.min(1, dt * 4));
    }

    const lerpRate = (this.focusTimer > 0 || this.cinematicMode === "domain_intro" || this.ultimateDirector?.beamFocusTimer > 0) ? 9.5 : 6.5;
    this.dist = THREE.MathUtils.lerp(this.dist, desiredDist, Math.min(1, dt * lerpRate));
    this.lookTarget.lerp(anchor, Math.min(1, dt * 12.0));

    const cosP = Math.cos(this.pitch);
    let camX = this.lookTarget.x + Math.sin(this.yaw) * cosP * this.dist;
    let camY = Math.max(this.koActive ? 0.85 : 0.55, this.lookTarget.y + Math.sin(this.pitch) * this.dist);
    let camZ = this.lookTarget.z + Math.cos(this.yaw) * cosP * this.dist;

    if (this.koActive) {
      const hRad = Math.hypot(camX, camZ);
      if (hRad > 12.8 && hRad > 0.001) {
        const s = 12.8 / hRad;
        camX *= s;
        camZ *= s;
      }
      camY = Math.max(0.85, camY);
    } else {
      camX = Math.max(-13.4, Math.min(13.4, camX));
      camZ = Math.max(-13.2, Math.min(13.2, camZ));
    }
    for (const [lx, lz] of [[-6.8, -10.8], [6.8, -10.8], [-10.4, 6.4], [10.4, 6.4]]) {
      const ldx = camX - lx;
      const ldz = camZ - lz;
      const ld = Math.hypot(ldx, ldz);
      if (ld < 1.15 && ld > 0.001 && camY < 2.6) {
        camX = lx + (ldx / ld) * 1.15;
        camZ = lz + (ldz / ld) * 1.15;
      }
    }
    if (Math.hypot(camX - this.lookTarget.x, camZ - this.lookTarget.z) < 1.65) {
      camY = Math.max(camY, this.lookTarget.y + 1.35);
    }

    const sx = (this.shakeEnabled && this.shakeTimer > 0) ? (Math.random() - 0.5) * this.shakeMag : 0;
    const sy = (this.shakeEnabled && this.shakeTimer > 0) ? (Math.random() - 0.5) * this.shakeMag : 0;
    const px = this._punchOffset.x;
    const py = this._punchOffset.y;
    const pz = this._punchOffset.z;

    _CAM_THIRD_POS.set(camX + sx + px, camY + sy + py, camZ + pz);
    if (this.ultimateDirector?.updateCinematicFrame(dt, _CAM_THIRD_POS, this.lookTarget)) {
      return;
    }

    this.camera.position.set(camX + sx + px, camY + sy + py, camZ + pz);
    this.camera.lookAt(this.lookTarget);
  }
}
