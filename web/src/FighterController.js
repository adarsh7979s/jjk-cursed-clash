/**
 * FighterController.js
 * Shared 3D martial-arts character controller supporting Satoru Gojo & Ryomen Sukuna GLBs,
 * per-character animation clips, Overdrive / Infinity aura visuals, physics, and hit reactions.
 */

import * as THREE from "three";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { HealthSystem } from "./HealthSystem.js";
import { CursedEnergySystem } from "./CursedEnergySystem.js";
import { getMovePhase, getTotalDuration } from "./AttackSystem.js";
import { CombatAnimationFactory } from "./CombatAnimations.js";

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * Math.min(1, t);
}

export class FighterController {
  constructor(id, name, scene, gltf, options = {}) {
    this.id = id;
    this.name = name;
    this.characterId = options.characterId || "gojo";
    this.moveSetKey = options.moveSetKey || this.characterId;
    this.isPlayer = !!options.isPlayer;
    this.scene = scene;
    this.baseSpeedMult = options.speedMult || 1.0;
    this.baseDamageMult = options.damageMult || 1.0;
    this.powerUpMult = options.powerUpMult ?? 1.0;

    this.health = new HealthSystem(options.maxHp || 1000);
    this.energy = new CursedEnergySystem(options.energyOpts);

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.pos = this.root.position;
    this.yaw = options.startYaw ?? Math.PI;
    this.vel = new THREE.Vector3();

    this.bones = {};
    this.actions = {};
    this.mixer = null;
    this.currentAction = null;
    this.curAnimName = "Idle";

    // Combat & movement state flags
    this.isAirborne = false;
    this.isBlocking = false;
    this.blockHeldElapsed = 0;
    this.isDodging = false;
    this.dodgeTimer = 0;
    this.dodgeDir = new THREE.Vector3();
    this.isDashing = false;
    this.dashTimer = 0;
    this.dashDir = new THREE.Vector3();

    this.currentMove = null;
    this.moveElapsed = 0;
    this.movePhase = "idle";
    this.hasHitThisSwing = false;
    this.moveToken = 0;

    this.stunTimer = 0;
    this.sensoryOverloadTimer = 0;
    this.knockdownTimer = 0;
    this.getupTimer = 0;
    this.isLaunched = false;
    this.invincibleTimer = 0;
    this.infinityTimer = 0;
    this.infinityActive = false;
    this.overdriveTimer = 0;
    this.overdriveActive = false;
    this.castLockTimer = 0;
    this.currentCast = "";
    this.heavenlyRestriction = !!options.heavenlyRestriction || this.characterId === "toji";
    this.dashCdMult = options.dashCdMult ?? 1.0;
    this.staggerResist = options.staggerResist ?? 0;
    this.dashCooldown = 0;
    this.heavenlyBuffTimer = 0;
    this.autoProjectileEvadeReady = false;
    this.flyHeadBlindTimer = 0;
    this.frenzyTimer = 0;
    this.blackFlashReadyTimer = 0;
    this.zoneTimer = 0;
    this.enrageActive = false;
    this.masked = options.defaultMasked ?? (this.characterId === "gojo" && this.isPlayer);

    this._initModel(gltf, options);
  }

  _initModel(gltf, options) {
    // Always SkeletonUtils.clone so switching or mirror-matching Gojo/Sukuna never detaches source scene
    const model = SkeletonUtils.clone(gltf.scene);
    this.model = model;
    this.root.add(model);

    const tintRivalUniform = !this.isPlayer && options.mirrorTint;
    const aniso = options.maxAnisotropy || 4;
    this.shadowCasterMeshes = [];
    this.shadowReceiverMeshes = [];

    model.traverse((obj) => {
      if (obj.isMesh) {
        const heavySubmesh = /body001|hair|face|kimono|body_skin|head|obi|hand|shoes|sandals|pants/i.test(obj.name);
        if (heavySubmesh) this.shadowCasterMeshes.push(obj);
        this.shadowReceiverMeshes.push(obj);
        obj.castShadow = !options.useContactShadow && heavySubmesh;
        obj.receiveShadow = !options.useContactShadow;
        obj.frustumCulled = false;

        const matList = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const m of matList) {
          for (const key of ["map", "normalMap", "roughnessMap", "emissiveMap", "aoMap"]) {
            if (m[key]) m[key].anisotropy = Math.max(m[key].anisotropy || 1, aniso);
          }
          // Keep Toji hair/shirt deeply jet-black & matte under bright IBL/sunset twilight lights
          if (this.characterId === "toji") {
            const mName = m.name || "";
            if (mName.includes("Toji_Hair") || mName.includes("UnderHairCap")) {
              m.color?.setHex(0x12141a);
              if ("sheen" in m) m.sheen = 0.0;
              if (m.sheenColor) m.sheenColor.setHex(0x000000);
              if ("specularIntensity" in m) m.specularIntensity = 0.12;
              if ("anisotropy" in m) m.anisotropy = 0.0;
              if ("vertexColors" in m) m.vertexColors = false;
              if ("roughness" in m) m.roughness = 0.84;
              if ("envMapIntensity" in m) m.envMapIntensity = 0.22;
              m.needsUpdate = true;
            } else if (mName.includes("Toji_Shirt")) {
              m.color?.setHex(0x1a1c24);
              if ("sheen" in m) m.sheen = 0.0;
              if (m.sheenColor) m.sheenColor.setHex(0x000000);
              if ("specularIntensity" in m) m.specularIntensity = 0.12;
              if ("roughness" in m) m.roughness = 0.88;
              if ("envMapIntensity" in m) m.envMapIntensity = 0.22;
              m.needsUpdate = true;
            }
          }
        }

        if (tintRivalUniform && obj.material) {
          const clonedMat = obj.material.clone();
          if (clonedMat.name === "Mat_Uniform_Cloth") {
            clonedMat.color.setHex(0x2a0c18);
          } else if (clonedMat.name === "Mat_Hair_Gojo") {
            clonedMat.color.setHex(0x1f2233);
          } else if (clonedMat.name === "Mat_SixEyes") {
            clonedMat.color.setHex(0xff2952);
            clonedMat.emissive?.setHex(0xff1e45);
            if ("emissiveIntensity" in clonedMat) clonedMat.emissiveIntensity = 2.5;
          } else if (/Kimono|Cloth/i.test(clonedMat.name || "")) {
            clonedMat.color.multiplyScalar(0.65);
          }
          obj.material = clonedMat;
        }
      }
      if (obj.isBone) {
        this.bones[obj.name] = obj;
      }
    });

    this.meshBlindfold = model.getObjectByName("Gojo_Blindfold");
    this.meshHairMasked = model.getObjectByName("Gojo_Hair_Masked");
    this.meshHairUnmasked = model.getObjectByName("Gojo_Hair_Unmasked");
    this.bladeBaseNode = model.getObjectByName("ISOH_BladeBase");
    this.bladeTipNode = model.getObjectByName("ISOH_BladeTip");

    const lightColor = options.auraHex ?? (
      this.characterId === "toji" ? 0xdc1e3c : this.characterId === "sukuna" ? 0xff2848 : 0x3ae8ff
    );
    this.auraLight = new THREE.PointLight(lightColor, 0.9, 2.3);
    this.auraLight.position.set(0, 1.7, 0.25);
    this.root.add(this.auraLight);

    if (this.characterId === "gojo") {
      this.setMasked(this.isPlayer ? this.masked : false);
    }

    const shGeo = new THREE.CircleGeometry(0.46, 18);
    const shMat = new THREE.MeshBasicMaterial({
      color: 0x05070c,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shGeo, shMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.085;
    this.contactShadow.visible = !!options.useContactShadow;
    this.root.add(this.contactShadow);

    this.mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      const act = this.mixer.clipAction(clip);
      if (clip.name === "Idle" || clip.name === "Walk" || clip.name === "Run") {
        act.setLoop(THREE.LoopRepeat);
      } else {
        act.setLoop(THREE.LoopOnce);
        act.clampWhenFinished = true;
      }
      this.actions[clip.name] = act;
    }

    const preserveGlbClips = new Set([
      "Zero_CE_Blitz",
      "Toji_Heavenly_Dash",
      "Toji_FuryCut_Windup",
      "Toji_FuryCut_Blitz",
      "Toji_FuryCut_Finisher",
    ]);
    try {
      const factory = new CombatAnimationFactory(model, gltf.animations);
      const combatClips = factory.buildAll();
      for (const [clipName, clip] of Object.entries(combatClips)) {
        if (preserveGlbClips.has(clipName) && this.actions[clipName]) continue;
        const act = this.mixer.clipAction(clip);
        if (clipName === "Idle_Combat" || clipName === "Idle_Sukuna" || clipName === "Idle_Toji" || clipName === "Guard_Block") {
          act.setLoop(THREE.LoopRepeat);
        } else {
          act.setLoop(THREE.LoopOnce);
          act.clampWhenFinished = true;
        }
        this.actions[clipName] = act;
      }
    } catch (e) {
      console.warn("CombatAnimationFactory failed, using GLB-baked anims:", e);
    }

    const defaultIdle = this._getDefaultIdleAnimName();
    if (this.actions[defaultIdle]) {
      this.actions[defaultIdle].play();
      this.currentAction = this.actions[defaultIdle];
      this.curAnimName = defaultIdle;
    }
  }

  _getDefaultIdleAnimName() {
    if (this.characterId === "toji" && this.actions.Idle_Toji) return "Idle_Toji";
    if (this.characterId === "sukuna" && this.actions.Idle_Sukuna) return "Idle_Sukuna";
    if (this.actions.Idle_Combat) return "Idle_Combat";
    return "Idle";
  }

  dispose() {
    if (this.mixer) {
      this.mixer.stopAllAction();
    }
    if (this.root && this.root.parent) {
      this.root.parent.remove(this.root);
    }
  }

  setQualityProfile(profile) {
    if (!profile) return;
    const useShadows = !!profile.shadowsEnabled;
    for (const m of this.shadowCasterMeshes || []) m.castShadow = useShadows;
    for (const m of this.shadowReceiverMeshes || []) m.receiveShadow = useShadows;
    if (this.contactShadow) this.contactShadow.visible = !useShadows;
    if (this.auraLight) {
      this.auraLight.visible = !!profile.fighterLights && (this.characterId !== "gojo" || !this.masked || !this.isPlayer);
    }
  }

  attachInfinityVisual(vfxManager) {
    this.infinityVis = vfxManager.createInfinityAuraMesh();
    this.root.add(this.infinityVis.group);
    this.overdriveVis = vfxManager.createOverdriveAuraMesh();
    this.root.add(this.overdriveVis.group);
  }

  getDamageMultiplier() {
    let mult = this.baseDamageMult;
    const pu = this.powerUpMult || 1.0;
    if (this.heavenlyBuffTimer > 0) mult *= 1.12;
    else if (this.overdriveActive) mult *= 1.14;
    if (this.frenzyTimer > 0) mult *= 1 + 0.18 * pu;
    if (this.zoneTimer > 0) mult *= 1 + 0.14 * pu;
    if (this.enrageActive) mult *= 1.14;
    return mult;
  }

  getAttackSpeedMultiplier() {
    let mult = 1.0;
    const pu = this.powerUpMult || 1.0;
    if (this.heavenlyBuffTimer > 0) mult *= 1.12;
    else if (this.overdriveActive) mult *= 1.12;
    if (this.frenzyTimer > 0) mult *= 1 + 0.20 * pu;
    if (this.zoneTimer > 0) mult *= 1 + 0.12 * pu;
    return mult;
  }

  getSpeedMultiplier() {
    let mult = this.baseSpeedMult;
    const pu = this.powerUpMult || 1.0;
    if (this.heavenlyBuffTimer > 0) mult *= 1.15;
    else if (this.overdriveActive) mult *= 1.12;
    if (this.frenzyTimer > 0) mult *= 1 + 0.22 * pu;
    if (this.enrageActive) mult *= 1.10;
    return mult;
  }

  serializeSnapshot() {
    const cds = [];
    for (const [k, v] of this.energy.cooldowns.entries()) {
      if (v > 0.05) cds.push([k, Number(v.toFixed(2))]);
    }
    return {
      x: Number(this.pos.x.toFixed(3)),
      y: Number(this.pos.y.toFixed(3)),
      z: Number(this.pos.z.toFixed(3)),
      yaw: Number(this.yaw.toFixed(3)),
      hp: Math.round(this.health.hp),
      maxHp: Math.round(this.health.maxHp),
      ce: Number(this.energy.ce.toFixed(1)),
      dom: Number(this.energy.domainCharge.toFixed(1)),
      cds,
      inf: this.infinityActive,
      infT: Number(this.infinityTimer.toFixed(1)),
      ovd: this.overdriveActive,
      ovdT: Number(this.overdriveTimer.toFixed(1)),
      hrT: Number(this.heavenlyBuffTimer.toFixed(1)),
      blind: Number(this.flyHeadBlindTimer.toFixed(1)),
      frenzy: Number(this.frenzyTimer.toFixed(1)),
      bf: Number(this.blackFlashReadyTimer.toFixed(1)),
      zone: Number(this.zoneTimer.toFixed(1)),
      enr: !!this.enrageActive,
      blk: this.isBlocking,
      ddg: this.isDodging,
      stun: Number(this.stunTimer.toFixed(2)),
      kd: Number(this.knockdownTimer.toFixed(2)),
      getup: Number(this.getupTimer.toFixed(2)),
      lnch: this.isLaunched,
      air: this.isAirborne,
      cast: this.currentCast || "",
      msk: this.masked,
      mv: this.currentMove?.label || "",
      anim: this.curAnimName || "Idle",
    };
  }

  applyRemoteSnapshot(s, dt, isHostTimeStep = false) {
    if (!s) return;
    if (!isHostTimeStep) {
      const distSq = (s.x - this.pos.x) ** 2 + (s.z - this.pos.z) ** 2;
      if (distSq > 9.0) {
        this.pos.set(s.x, s.y, s.z);
        this.yaw = s.yaw;
      } else {
        const k = Math.min(1, dt * 22);
        this.pos.x = THREE.MathUtils.lerp(this.pos.x, s.x, k);
        this.pos.y = THREE.MathUtils.lerp(this.pos.y, s.y, k);
        this.pos.z = THREE.MathUtils.lerp(this.pos.z, s.z, k);
        this.yaw = lerpAngle(this.yaw, s.yaw, k);
      }
      this.root.rotation.y = this.yaw;

      this.health.maxHp = s.maxHp;
      this.health.hp = s.hp;
      this.energy.ce = s.ce;
      this.energy.domainCharge = s.dom;
      this.energy.cooldowns.clear();
      if (Array.isArray(s.cds)) {
        for (const [k, v] of s.cds) this.energy.cooldowns.set(k, v);
      }
      this.infinityActive = !!s.inf;
      this.infinityTimer = s.infT || 0;
      this.overdriveActive = !!s.ovd;
      this.overdriveTimer = s.ovdT || 0;
      this.heavenlyBuffTimer = s.hrT || 0;
      this.flyHeadBlindTimer = s.blind || 0;
      this.frenzyTimer = s.frenzy || 0;
      this.blackFlashReadyTimer = s.bf || 0;
      this.zoneTimer = s.zone || 0;
      this.enrageActive = !!s.enr;
      this.isBlocking = !!s.blk;
      this.isDodging = !!s.ddg;
      this.stunTimer = s.stun || 0;
      this.knockdownTimer = s.kd || 0;
      this.getupTimer = s.getup || 0;
      this.isLaunched = !!s.lnch;
      this.isAirborne = !!s.air;
      this.currentCast = s.cast || "";
      this.remoteMoveLabel = s.mv || "";
      if (this.characterId === "gojo" && typeof s.msk === "boolean" && s.msk !== this.masked) {
        this.setMasked(s.msk);
      }
      if (s.anim && this.actions[s.anim]) {
        const isOneShot = s.anim !== "Idle" && s.anim !== "Idle_Combat" && s.anim !== "Idle_Sukuna" && s.anim !== "Idle_Toji" && s.anim !== "Walk" && s.anim !== "Run" && s.anim !== "Guard_Block";
        if (this.curAnimName !== s.anim) {
          if (isOneShot) this.playOneShotAnim(s.anim, 0.06, 1.0);
          else this.playAnim(s.anim, 0.1, 1.0);
        }
      }
      return;
    }

    // Per-render-frame visual tick on Guest client
    this.health.tick(dt);
    if (this.infinityVis) {
      this.infinityVis.group.visible = this.infinityActive;
      if (this.infinityActive) {
        this.infinityVis.shell.rotation.y += dt * 1.2;
        this.infinityVis.shell.rotation.x += dt * 0.7;
        this.infinityVis.halo.rotation.z -= dt * 2.4;
      }
    }
    if (this.overdriveVis) {
      this.overdriveVis.group.visible = this.overdriveActive;
      if (this.overdriveActive) {
        this.overdriveVis.shell.rotation.y -= dt * 2.1;
        this.overdriveVis.halo.rotation.z += dt * 3.5;
        this.overdriveVis.crownRing.rotation.z -= dt * 4.0;
      }
    }
    if (this.auraLight) {
      this.auraLight.intensity = (this.infinityActive || this.overdriveActive) ? 2.2 : 0.9;
    }
    this._applyAnimAndBones(dt);
    if (this.contactShadow) {
      const inRing = this.pos.x * this.pos.x + this.pos.z * this.pos.z < 40.96;
      this.contactShadow.position.y = (inRing ? 0.084 : 0.005) - this.pos.y;
      const sc = Math.max(0.45, 1.0 - this.pos.y * 0.18);
      this.contactShadow.scale.setScalar(sc);
    }
  }

  reset(x, z, yaw, maxHp = 1000) {
    this.health.reset(maxHp);
    this.energy.reset();
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.root.rotation.y = yaw;
    this.model.rotation.set(0, 0, 0);
    this.model.position.set(0, 0, 0);
    this.vel.set(0, 0, 0);
    this.isAirborne = false;
    this.isBlocking = false;
    this.blockHeldElapsed = 0;
    this.isDodging = false;
    this.dodgeTimer = 0;
    this.isDashing = false;
    this.dashTimer = 0;
    this.currentMove = null;
    this.moveElapsed = 0;
    this.movePhase = "idle";
    this.hasHitThisSwing = false;
    this.stunTimer = 0;
    this.sensoryOverloadTimer = 0;
    this.knockdownTimer = 0;
    this.getupTimer = 0;
    this.isLaunched = false;
    this.invincibleTimer = 0;
    this.infinityTimer = 0;
    this.infinityActive = false;
    this.overdriveTimer = 0;
    this.overdriveActive = false;
    this.castLockTimer = 0;
    this.currentCast = "";
    this.dashCooldown = 0;
    this.heavenlyBuffTimer = 0;
    this.autoProjectileEvadeReady = false;
    this.flyHeadBlindTimer = 0;
    this.frenzyTimer = 0;
    this.blackFlashReadyTimer = 0;
    this.zoneTimer = 0;
    this.enrageActive = false;
    const idleName = this._getDefaultIdleAnimName();
    this.playAnim(idleName, 0.08, 1.0);
  }

  setMasked(val) {
    this.masked = val;
    if (this.meshBlindfold) this.meshBlindfold.visible = val;
    if (this.meshHairMasked) this.meshHairMasked.visible = val;
    if (this.meshHairUnmasked) this.meshHairUnmasked.visible = !val;
    if (this.auraLight && this.characterId === "gojo" && this.isPlayer) this.auraLight.visible = !val;
    return this.masked;
  }

  _transitionAction(name, fade = 0.12, timeScale = 1.0) {
    if (!this.mixer || !this.actions[name]) return;
    const nextAct = this.actions[name];
    const prevAct = this.currentAction;

    // Stop any older lingering fade-outs so rapid combos or domain transitions never freeze bones
    for (const act of Object.values(this.actions)) {
      if (act !== nextAct && act !== prevAct && (act.enabled || act.isRunning())) {
        act.stop();
      }
    }

    nextAct.reset();
    nextAct.enabled = true;
    nextAct.setEffectiveTimeScale(timeScale);
    nextAct.setEffectiveWeight(1);
    if (prevAct && prevAct !== nextAct && fade > 0) {
      prevAct.crossFadeTo(nextAct, fade, false);
    } else if (prevAct && prevAct !== nextAct) {
      prevAct.stop();
    }
    nextAct.play();
    this.currentAction = nextAct;
    this.curAnimName = name;
  }

  playAnim(name, fade = 0.12, timeScale = 1.0) {
    if (!this.mixer || !this.actions[name]) return;
    if (this.curAnimName === name && this.currentAction && this.currentAction.isRunning()) {
      this.currentAction.setEffectiveTimeScale(timeScale);
      return;
    }
    this._transitionAction(name, fade, timeScale);
  }

  playOneShotAnim(name, fade = 0.06, timeScale = 1.0) {
    this._transitionAction(name, fade, timeScale);
  }

  getForward() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
  }

  facePoint(tx, tz, immediate = true, t = 1) {
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.z;
    if (dx * dx + dz * dz < 0.0004) return;
    const tgt = Math.atan2(dx, dz);
    this.yaw = immediate ? tgt : lerpAngle(this.yaw, tgt, t);
  }

  startMove(moveDef) {
    if (!moveDef) return;
    this.currentMove = moveDef;
    this.moveElapsed = 0;
    this.movePhase = "startup";
    this.hasHitThisSwing = false;
    this.moveToken += 1;
    this.isBlocking = false;
    this.isDashing = false;
    this.dashTimer = 0;

    if (moveDef.invincibleDuringStartup) {
      this.invincibleTimer = Math.max(this.invincibleTimer, moveDef.startup + 0.08);
    }

    const fwd = this.getForward();
    if (moveDef.lungeDist > 0) {
      const sp = this.overdriveActive ? 1.15 : 1.0;
      this.vel.x = fwd.x * (moveDef.lungeDist * 4.5 * sp);
      this.vel.z = fwd.z * (moveDef.lungeDist * 4.5 * sp);
    }
    if (this.isAirborne && moveDef.category === "aerial") {
      this.vel.y = Math.max(this.vel.y, 2.1);
    }
    const animSpd = (moveDef.animSpeed || 1.0) * this.getAttackSpeedMultiplier();
    this.playOneShotAnim(moveDef.anim, 0.05, animSpd);
  }

  startDash(dirX, dirZ) {
    if (this.dashCooldown > 0 || this.isDodging || this.stunTimer > 0 || this.knockdownTimer > 0 || this.castLockTimer > 0) return false;
    const len = Math.hypot(dirX, dirZ);
    const fwd = this.getForward();
    if (len > 0.05) {
      this.dashDir.set(dirX / len, 0, dirZ / len);
      this.yaw = Math.atan2(this.dashDir.x, this.dashDir.z);
    } else {
      this.dashDir.copy(fwd);
    }
    this.isDashing = true;
    this.dashTimer = this.heavenlyRestriction ? 0.22 : 0.21;
    this.dashCooldown = 0.65 * this.dashCdMult;
    this.isBlocking = false;
    const dashAnim = (this.characterId === "toji" && this.actions.Toji_Heavenly_Dash) ? "Toji_Heavenly_Dash" : "Run";
    this.playOneShotAnim(dashAnim, 0.05, 1.65);
    return true;
  }

  startDodge(dirX, dirZ) {
    if (this.isDodging || this.stunTimer > 0 || this.knockdownTimer > 0 || this.castLockTimer > 0) return false;
    const len = Math.hypot(dirX, dirZ);
    if (len > 0.05) {
      this.dodgeDir.set(dirX / len, 0, dirZ / len);
    } else {
      const fwd = this.getForward();
      this.dodgeDir.set(-fwd.x, 0, -fwd.z);
    }
    this.isDodging = true;
    this.dodgeTimer = 0.26;
    this.invincibleTimer = Math.max(this.invincibleTimer, 0.24);
    this.currentMove = null;
    this.isBlocking = false;
    return true;
  }

  triggerJump() {
    if (this.isAirborne || this.stunTimer > 0 || this.knockdownTimer > 0 || this.castLockTimer > 0) return false;
    this.vel.y = 6.2;
    this.isAirborne = true;
    this.isBlocking = false;
    this.playOneShotAnim("Jump", 0.07, 1.0);
    return true;
  }

  receiveHitReaction(moveDef, attackerPos) {
    // High stagger resistance allows Apex Toji / heavy armor swings to poise through light pokes!
    const poiseActive = this.staggerResist > 0 && ((this.currentMove && this.currentMove.category !== "light") || this.enrageActive);
    const ignoreLightStagger = poiseActive && moveDef.category === "light" && !moveDef.causesKnockdown;
    if (!ignoreLightStagger) {
      this.currentMove = null;
      this.isBlocking = false;
      this.castLockTimer = 0;
    }

    const dx = this.pos.x - attackerPos.x;
    const dz = this.pos.z - attackerPos.z;
    const d = Math.hypot(dx, dz) || 1;
    const awayX = dx / d;
    const awayZ = dz / d;
    const kbResist = 1.0 - Math.min(0.65, this.staggerResist || 0);

    this.vel.x = awayX * (moveDef.knockbackFwd || 2.0) * kbResist;
    this.vel.z = awayZ * (moveDef.knockbackFwd || 2.0) * kbResist;

    if (moveDef.knockbackUp && moveDef.knockbackUp > 0 && !ignoreLightStagger) {
      this.vel.y = Math.max(this.vel.y, moveDef.knockbackUp);
      this.isAirborne = true;
      if (moveDef.canLaunch) this.isLaunched = true;
    } else if (moveDef.knockbackUp && moveDef.knockbackUp < 0 && this.isAirborne) {
      this.vel.y = moveDef.knockbackUp;
    }

    if (!ignoreLightStagger) {
      const stunMult = Math.max(0.45, 1.0 - (this.staggerResist || 0) * 0.65);
      this.stunTimer = Math.max(this.stunTimer, (moveDef.hitstun || 0.35) * stunMult);
      if (moveDef.causesKnockdown && !this.isAirborne) {
        this.knockdownTimer = 0.95;
        this.stunTimer = 0;
      } else if (moveDef.causesKnockdown && this.isAirborne) {
        this.isLaunched = true;
      }
    }
  }

  triggerComboEscapeBurst(attackerPos) {
    this.isLaunched = false;
    this.knockdownTimer = 0;
    this.stunTimer = 0;
    this.currentMove = null;
    this.invincibleTimer = 0.55;
    const dx = this.pos.x - attackerPos.x;
    const dz = this.pos.z - attackerPos.z;
    const d = Math.hypot(dx, dz) || 1;
    this.vel.set((dx / d) * 8.5, 4.4, (dz / d) * 8.5);
    this.isAirborne = true;
    this.playOneShotAnim("Jump", 0.05, 1.3);
  }

  update(dt, moveWorldX, moveWorldZ, isSprinting, wantsBlock, timeScale = 1.0) {
    const fDt = dt * timeScale;
    const moveFactor = Math.min(1.5, Math.hypot(moveWorldX, moveWorldZ) * (isSprinting ? 1.45 : 0.9) + (this.isDashing || this.isDodging ? 1.5 : 0));
    this.energy.tick(fDt, this.infinityActive ? 2.5 : 0, moveFactor);
    this.health.tick(dt);

    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - fDt);
    if (this.heavenlyBuffTimer > 0) {
      this.heavenlyBuffTimer = Math.max(0, this.heavenlyBuffTimer - fDt);
      if (this.heavenlyBuffTimer === 0) this.autoProjectileEvadeReady = false;
    }
    if (this.flyHeadBlindTimer > 0) this.flyHeadBlindTimer = Math.max(0, this.flyHeadBlindTimer - fDt);
    if (this.frenzyTimer > 0) this.frenzyTimer = Math.max(0, this.frenzyTimer - fDt);
    if (this.blackFlashReadyTimer > 0) this.blackFlashReadyTimer = Math.max(0, this.blackFlashReadyTimer - fDt);
    if (this.zoneTimer > 0) this.zoneTimer = Math.max(0, this.zoneTimer - fDt);
    if (this.invincibleTimer > 0) this.invincibleTimer = Math.max(0, this.invincibleTimer - fDt);
    if (this.sensoryOverloadTimer > 0) this.sensoryOverloadTimer = Math.max(0, this.sensoryOverloadTimer - fDt);

    if (this.infinityActive) {
      this.infinityTimer = Math.max(0, this.infinityTimer - fDt);
      if (this.infinityTimer <= 0 || this.energy.ce <= 0.5 || this.health.isDead()) {
        this.infinityActive = false;
        this.infinityTimer = 0;
      }
    }

    if (this.overdriveActive) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - fDt);
      if (this.overdriveTimer <= 0 || this.health.isDead()) {
        this.overdriveActive = false;
        this.overdriveTimer = 0;
      }
    }

    if (this.infinityVis) {
      this.infinityVis.group.visible = this.infinityActive;
      if (this.infinityActive) {
        this.infinityVis.shell.rotation.y += dt * 1.2;
        this.infinityVis.shell.rotation.x += dt * 0.7;
        this.infinityVis.halo.rotation.z -= dt * 2.4;
      }
    }
    if (this.overdriveVis) {
      this.overdriveVis.group.visible = this.overdriveActive;
      if (this.overdriveActive) {
        this.overdriveVis.shell.rotation.y -= dt * 2.1;
        this.overdriveVis.halo.rotation.z += dt * 3.5;
        this.overdriveVis.crownRing.rotation.z -= dt * 4.0;
        const p = 1.0 + Math.sin(performance.now() * 0.01) * 0.06;
        this.overdriveVis.group.scale.setScalar(p);
      }
    }
    if (this.auraLight) {
      this.auraLight.intensity = (this.infinityActive || this.overdriveActive) ? 2.2 : 0.9;
    }

    if (this.health.isDead()) {
      this.isBlocking = false;
      this.currentMove = null;
      this.knockdownTimer = Math.max(this.knockdownTimer, 0.5);
      this._applyPhysics(fDt, 0, 0, false);
      this._applyAnimAndBones(fDt);
      return;
    }

    if (this.knockdownTimer > 0) {
      this.knockdownTimer = Math.max(0, this.knockdownTimer - fDt);
      if (this.knockdownTimer === 0) {
        this.getupTimer = 0.42;
        this.invincibleTimer = Math.max(this.invincibleTimer, 0.48);
      }
    } else if (this.getupTimer > 0) {
      this.getupTimer = Math.max(0, this.getupTimer - fDt);
    }

    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - fDt);
      if (this.stunTimer === 0 && !this.isAirborne) this.isLaunched = false;
    }

    if (this.castLockTimer > 0) {
      this.castLockTimer = Math.max(0, this.castLockTimer - fDt);
      if (this.castLockTimer === 0) this.currentCast = "";
    }

    if (this.currentMove) {
      const spdScale = this.getAttackSpeedMultiplier();
      this.moveElapsed += fDt * spdScale;
      this.movePhase = getMovePhase(this.currentMove, this.moveElapsed);
      if (this.moveElapsed >= getTotalDuration(this.currentMove)) {
        this.currentMove = null;
        this.movePhase = "idle";
      }
    }

    if (this.isDodging) {
      this.dodgeTimer -= fDt;
      this.pos.addScaledVector(this.dodgeDir, (this.heavenlyRestriction ? 12.2 : 10.8) * fDt);
      if (this.dodgeTimer <= 0) this.isDodging = false;
    } else if (this.isDashing) {
      this.dashTimer -= fDt;
      this.pos.addScaledVector(this.dashDir, (this.heavenlyRestriction ? 15.2 : 12.6) * fDt);
      if (this.dashTimer <= 0) this.isDashing = false;
    }

    const hardLocked =
      this.stunTimer > 0 ||
      this.knockdownTimer > 0 ||
      this.getupTimer > 0 ||
      this.castLockTimer > 0 ||
      this.isDodging ||
      this.isDashing;
    const busy = hardLocked || !!this.currentMove;

    this.isBlocking = !busy && !this.isAirborne && !!wantsBlock;
    if (this.isBlocking) {
      this.blockHeldElapsed += fDt;
    } else {
      this.blockHeldElapsed = 0;
    }

    const canMove = !hardLocked;
    const canSteerYaw = canMove && !this.currentMove && !this.isBlocking;
    const allowSprint = !!isSprinting && !this.isBlocking && !this.currentMove;
    const moveScale = this.isBlocking ? 0.58 : this.currentMove ? 0.52 : 1.0;
    this._applyPhysics(
      fDt,
      canMove ? moveWorldX : 0,
      canMove ? moveWorldZ : 0,
      allowSprint,
      moveScale
    );

    if (canSteerYaw && (moveWorldX * moveWorldX + moveWorldZ * moveWorldZ > 0.04)) {
      const tgtYaw = Math.atan2(moveWorldX, moveWorldZ);
      this.yaw = lerpAngle(this.yaw, tgtYaw, 13.0 * fDt);
    }

    this.root.rotation.y = this.yaw;

    // Select animation cleanly based on character + cast action
    if (this.currentCast === "fury_windup" && this.actions.Toji_FuryCut_Windup) {
      this.playAnim("Toji_FuryCut_Windup", 0.05, 1.0);
    } else if (this.currentCast === "fury_blitz" && this.actions.Toji_FuryCut_Blitz) {
      this.playOneShotAnim("Toji_FuryCut_Blitz", 0.03, 1.35);
    } else if (this.currentCast === "fury_finisher" && this.actions.Toji_FuryCut_Finisher) {
      this.playOneShotAnim("Toji_FuryCut_Finisher", 0.04, 1.0);
    } else if (this.currentCast === "isoh_nullify" && this.actions.Toji_Heavenly_Dash) {
      this.playAnim("Toji_Heavenly_Dash", 0.05, 1.35);
    } else if (this.currentCast === "chain_miles" && this.actions.Toji_FuryCut_Blitz) {
      this.playAnim("Toji_FuryCut_Blitz", 0.05, 1.05);
    } else if (this.currentCast === "fly_head_swarm" && this.actions.PowerUp_Roar) {
      this.playAnim("PowerUp_Roar", 0.06, 1.1);
    } else if (this.currentCast === "domain") {
      const domClip = this.characterId === "sukuna" && this.actions.Malevolent_Shrine ? "Malevolent_Shrine" : "Unlimited_Void";
      this.playAnim(domClip, 0.08, 1.0);
    } else if (this.currentCast === "fuga" && this.actions.Fuga_Draw) {
      this.playAnim("Fuga_Draw", 0.08, 1.0);
    } else if (this.currentCast === "purple" && this.actions.Cast_Purple) {
      this.playAnim("Cast_Purple", 0.08, 1.0);
    } else if (this.currentCast === "cleave" && this.actions.Cleave_Tear) {
      this.playAnim("Cleave_Tear", 0.06, 1.0);
    } else if (this.currentCast === "dismantle" && this.actions.Shrine_Point) {
      this.playAnim("Shrine_Point", 0.06, 1.0);
    } else if ((this.currentCast === "overdrive" || this.currentCast === "infinity" || this.currentCast === "heavenly_restriction") && this.actions.PowerUp_Roar) {
      this.playAnim("PowerUp_Roar", 0.06, 1.0);
    } else if ((this.currentCast === "blue" || this.currentCast === "red") && this.actions.Cast_Technique) {
      this.playAnim("Cast_Technique", 0.06, 1.0);
    } else if (this.isBlocking && this.actions.Guard_Block) {
      this.playAnim("Guard_Block", 0.08, timeScale);
    } else if (this.stunTimer > 0 && this.actions.Hit_Flinch && !this.currentMove) {
      this.playAnim("Hit_Flinch", 0.06, timeScale);
    } else if (this.isDodging && this.actions.Dodge_Slip) {
      this.playAnim("Dodge_Slip", 0.05, timeScale);
    } else if (!this.currentMove && !this.isDodging && !this.isDashing && this.knockdownTimer <= 0 && this.getupTimer <= 0) {
      const spdSq = moveWorldX * moveWorldX + moveWorldZ * moveWorldZ;
      if (this.isAirborne) {
        this.playAnim("Jump", 0.12, timeScale);
      } else if (!busy && !this.isBlocking && spdSq > 0.05) {
        this.playAnim(isSprinting ? "Run" : "Walk", 0.12, timeScale);
      } else {
        this.playAnim(this._getDefaultIdleAnimName(), 0.14, timeScale);
      }
    }

    this._applyAnimAndBones(fDt);
    if (this.contactShadow) {
      const inRing = this.pos.x * this.pos.x + this.pos.z * this.pos.z < 40.96;
      this.contactShadow.position.y = (inRing ? 0.084 : 0.005) - this.pos.y;
      const sc = Math.max(0.45, 1.0 - this.pos.y * 0.18);
      this.contactShadow.scale.setScalar(sc);
    }
  }

  _applyPhysics(dt, inputX, inputZ, isSprinting, speedScale = 1.0) {
    const moveMag = Math.hypot(inputX, inputZ);
    const spMult = this.getSpeedMultiplier();
    const maxSpd = (isSprinting ? 7.2 : 3.9) * spMult * speedScale;
    const accel = 28.0;
    const friction = this.isAirborne ? 4.5 : 14.0;

    if (moveMag > 0.04) {
      const targetVx = (inputX / moveMag) * maxSpd * Math.min(1, moveMag);
      const targetVz = (inputZ / moveMag) * maxSpd * Math.min(1, moveMag);
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, targetVx, Math.min(1, accel * dt * 0.45));
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, targetVz, Math.min(1, accel * dt * 0.45));
    } else {
      const damp = Math.exp(-friction * dt);
      this.vel.x *= damp;
      this.vel.z *= damp;
    }

    if (this.isAirborne || this.vel.y > 0.05) {
      this.vel.y -= 17.5 * dt;
    }

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;

    if (this.pos.y <= 0) {
      const wasLaunched = this.isLaunched;
      this.pos.y = 0;
      this.vel.y = 0;
      this.isAirborne = false;
      if (wasLaunched) {
        this.isLaunched = false;
        this.knockdownTimer = 0.85;
        this.stunTimer = 0;
      }
    }

    this.pos.x = Math.max(-13.6, Math.min(13.6, this.pos.x));
    this.pos.z = Math.max(-13.4, Math.min(13.4, this.pos.z));
  }

  _applyAnimAndBones(dt) {
    if (this.mixer) this.mixer.update(dt);

    let targetPitch = 0;
    let targetY = 0;

    if (this.knockdownTimer > 0) {
      targetPitch = -Math.PI * 0.47;
      targetY = 0.16;
    } else if (this.getupTimer > 0) {
      const k = this.getupTimer / 0.42;
      targetPitch = -Math.PI * 0.47 * k;
      targetY = 0.16 * k;
    } else if (this.isLaunched && this.isAirborne) {
      targetPitch = -0.65;
    } else if (this.stunTimer > 0) {
      targetPitch = -0.22 * Math.sin(Math.min(1, this.stunTimer * 5) * Math.PI * 0.5);
    } else if (this.isDodging) {
      targetPitch = 0.18;
    }

    this.model.rotation.x = THREE.MathUtils.lerp(this.model.rotation.x, targetPitch, Math.min(1, dt * 16));
    this.model.position.y = THREE.MathUtils.lerp(this.model.position.y, targetY, Math.min(1, dt * 16));

    if (this.isBlocking && !this.actions.Guard_Block) {
      const bSpine = this.bones.Chest;
      const lArm = this.bones.LeftUpperArm;
      const lFore = this.bones.LeftLowerArm;
      const rArm = this.bones.RightUpperArm;
      const rFore = this.bones.RightLowerArm;
      if (bSpine) bSpine.rotation.x += 0.16;
      if (lArm) {
        lArm.rotation.x -= 0.78;
        lArm.rotation.z += 0.55;
      }
      if (lFore) lFore.rotation.z += 1.25;
      if (rArm) {
        rArm.rotation.x -= 0.85;
        rArm.rotation.z -= 0.48;
      }
      if (rFore) rFore.rotation.z -= 1.3;
    } else if (this.stunTimer > 0) {
      if (this.bones.Spine1) this.bones.Spine1.rotation.x -= 0.25;
      if (this.bones.Head) this.bones.Head.rotation.x -= 0.30;
    } else if (this.castLockTimer > 0 && this.currentCast && this.currentCast !== "domain") {
      const rArm = this.bones.RightUpperArm;
      const lArm = this.bones.LeftUpperArm;
      if (rArm) rArm.rotation.x -= 1.05;
      if ((this.currentCast === "purple" || this.currentCast === "fuga" || this.currentCast === "cleave") && lArm) {
        lArm.rotation.x -= 1.05;
      }
    }
  }

  getBoneWorldPos(boneName, fallbackY = 1.15) {
    if (this.bones[boneName]) {
      const v = new THREE.Vector3();
      this.bones[boneName].getWorldPosition(v);
      return v;
    }
    const fwd = this.getForward();
    return new THREE.Vector3(this.pos.x + fwd.x * 0.6, this.pos.y + fallbackY, this.pos.z + fwd.z * 0.6);
  }

  getSocketWorldPos(socketName, outVec = new THREE.Vector3()) {
    const node =
      socketName === "ISOH_BladeTip"
        ? this.bladeTipNode
        : socketName === "ISOH_BladeBase"
        ? this.bladeBaseNode
        : this.model?.getObjectByName(socketName);
    if (node) {
      node.getWorldPosition(outVec);
      return outVec;
    }
    // Clean deterministic fallback relative to RightHand if socket absent on test rigs
    const hand = this.bones.RightHand;
    if (hand) {
      hand.getWorldPosition(outVec);
      if (socketName === "ISOH_BladeTip") {
        const fwd = this.getForward();
        outVec.addScaledVector(fwd, 0.45);
      }
      return outVec;
    }
    outVec.set(this.pos.x, this.pos.y + 1.05, this.pos.z);
    return outVec;
  }
}
