/**
 * SpecialPowerEngine.js
 * Modular Signature Special Power & Procedural VFX Engine for all Multiverse fighters.
 * - Canonical 52-bone / Mixamo / Bip01 / Bip001 socket normalization
 * - ProceduralPoseOverlay: 0.12s slerped world-space bone aiming + torso/twist overlays
 * - SpecialVFXManager: live-bone-anchored beams, charging orbs, elastic rubber limbs,
 *   Bez-curved micro-missiles, thruster flames, Gear Second steam, Rasengan, Shadow Clones,
 *   Web-Zip lines & Web Snare cages with mandatory interrupt/KO cleanup.
 */

import * as THREE from "three";
import { FlipbookVFXPool } from "./FlipbookVFXPool.js";

const CANONICAL_BONE_ALIASES = {
  Hips: ["Hips", "Pelvis", "Bip01 Pelvis", "Bip01_Pelvis", "Bip001 Pelvis", "Bip001_Pelvis", "hips"],
  Spine: ["Spine", "Bip01 Spine", "Bip01_Spine", "Bip001 Spine", "Bip001_Spine", "spine"],
  Spine1: ["Spine1", "Bip01 Spine1", "Bip01_Spine1", "Bip01 Spine2", "Bip01_Spine2", "spine1"],
  Chest: ["Chest", "UpperChest", "Bip01 Spine3", "Bip01_Spine3", "Bip01 Spine2", "Bip001 Spine1", "Bip001_Spine1", "chest"],
  Neck: ["Neck", "Bip01 Neck", "Bip01_Neck", "Bip001 Neck", "Bip001_Neck", "neck"],
  Head: ["Head", "Bip01 Head", "Bip01_Head", "Bip001 Head", "Bip001_Head", "head"],
  LeftShoulder: ["LeftShoulder", "shoulder.L", "shoulderL", "Bip001 L Clavicle", "Bip001_L_Clavicle", "Bip01 L Arm", "Bip01_L_Arm", "Bip01 L Clavicle", "LeftClavicle"],
  LeftUpperArm: ["LeftUpperArm", "upper_arm.L", "upper_armL", "Bip001 L UpperArm", "Bip001_L_UpperArm", "Bip01 L Arm1", "Bip01_L_Arm1", "Bip01 L UpperArm", "LeftArm"],
  LeftLowerArm: ["LeftLowerArm", "lower_arm.L", "lower_armL", "Bip001 L Forearm", "Bip001_L_Forearm", "Bip01 L Arm2", "Bip01_L_Arm2", "Bip01 L Forearm", "LeftForeArm"],
  LeftHand: ["LeftHand", "hand.L", "handL", "Bip001 L Hand", "Bip001_L_Hand", "Bip01 L Hand", "Bip01_L_Hand"],
  RightShoulder: ["RightShoulder", "shoulder.R", "shoulderR", "Bip001 R Clavicle", "Bip001_R_Clavicle", "Bip01 R Arm", "Bip01_R_Arm", "Bip01 R Clavicle", "RightClavicle"],
  RightUpperArm: ["RightUpperArm", "upper_arm.R", "upper_armR", "Bip001 R UpperArm", "Bip001_R_UpperArm", "Bip01 R Arm1", "Bip01_R_Arm1", "Bip01 R UpperArm", "RightArm"],
  RightLowerArm: ["RightLowerArm", "lower_arm.R", "lower_armR", "Bip001 R Forearm", "Bip001_R_Forearm", "Bip01 R Arm2", "Bip01_R_Arm2", "Bip01 R Forearm", "RightForeArm"],
  RightHand: ["RightHand", "hand.R", "handR", "Bip001 R Hand", "Bip001_R_Hand", "Bip01 R Hand", "Bip01_R_Hand"],
  LeftUpperLeg: ["LeftUpperLeg", "upper_leg.L", "upper_legL", "Bip001 L Thigh", "Bip001_L_Thigh", "Bip01 L Leg", "Bip01_L_Leg", "Bip01 L Thigh", "LeftThigh"],
  LeftLowerLeg: ["LeftLowerLeg", "lower_leg.L", "lower_legL", "Bip001 L Calf", "Bip001_L_Calf", "Bip01 L Leg1", "Bip01_L_Leg1", "Bip01 L Calf", "LeftShin"],
  LeftFoot: ["LeftFoot", "foot.L", "footL", "Bip001 L Foot", "Bip001_L_Foot", "Bip01 L Foot", "Bip01_L_Foot"],
  RightUpperLeg: ["RightUpperLeg", "upper_leg.R", "upper_legR", "Bip001 R Thigh", "Bip001_R_Thigh", "Bip01 R Leg", "Bip01_R_Leg", "Bip01 R Thigh", "RightThigh"],
  RightLowerLeg: ["RightLowerLeg", "lower_leg.R", "lower_legR", "Bip001 R Calf", "Bip001_R_Calf", "Bip01 R Leg1", "Bip01_R_Leg1", "Bip01 R Calf", "RightShin"],
  RightFoot: ["RightFoot", "foot.R", "footR", "Bip001 R Foot", "Bip001_R_Foot", "Bip01 R Foot", "Bip01_R_Foot"],
};

const CHILD_BONE_HINT = {
  RightShoulder: "RightUpperArm",
  RightUpperArm: "RightLowerArm",
  RightLowerArm: "RightHand",
  LeftShoulder: "LeftUpperArm",
  LeftUpperArm: "LeftLowerArm",
  LeftLowerArm: "LeftHand",
  Spine: "Chest",
  Chest: "Neck",
};

function stripBlenderNumericSuffix(name) {
  return String(name || "")
    .replace(/_\d+$/, "")
    .replace(/^mixamorig:?/i, "")
    .replace(/\./g, "")
    .replace(/\s+/g, "_");
}

function normalizeAliasKey(name) {
  return String(name || "")
    .replace(/_\d+$/, "")
    .replace(/\./g, "")
    .replace(/\s+/g, "_")
    .toLowerCase();
}

/**
 * Normalizes rig bone aliases onto fighter.bones using canonical 52-bone names
 * so every character (JJK, Iron Man, Luffy, Goku, Naruto, Spider-Man) exposes identical sockets.
 */
export function bindCanonicalBones(fighter) {
  if (!fighter?.bones) return;
  const rawEntries = Object.entries(fighter.bones);
  for (const [canonical, aliases] of Object.entries(CANONICAL_BONE_ALIASES)) {
    if (fighter.bones[canonical]) continue;
    let resolved = null;
    for (const alias of aliases) {
      if (fighter.bones[alias]) {
        resolved = fighter.bones[alias];
        break;
      }
      const low = normalizeAliasKey(alias);
      for (const [rawName, boneObj] of rawEntries) {
        const clean = stripBlenderNumericSuffix(rawName).toLowerCase();
        if (clean === low || rawName.toLowerCase() === alias.toLowerCase()) {
          resolved = boneObj;
          break;
        }
      }
      if (resolved) break;
    }
    if (resolved) {
      fighter.bones[canonical] = resolved;
    }
  }
}

const _DEFAULT_FWD = new THREE.Vector3(0, 0, 1);
const _AXIS_Z = new THREE.Vector3(0, 0, 1);
const _AXIS_NEG_Z = new THREE.Vector3(0, 0, -1);
const _SCRATCH_V1 = new THREE.Vector3();
const _SCRATCH_V2 = new THREE.Vector3();
const _SCRATCH_V3 = new THREE.Vector3();
const _SCRATCH_V4 = new THREE.Vector3();
const _SCRATCH_Q1 = new THREE.Quaternion();
const _SCRATCH_S1 = new THREE.Vector3();
const _SCRATCH_M1 = new THREE.Matrix4();
const _SCRATCH_COL = new THREE.Color();

export function getFighterBoneWorldPos(fighter, boneName, outVec = new THREE.Vector3(), fallbackY = 1.2) {
  if (!fighter) return outVec.set(0, fallbackY, 0);
  const bone = fighter.bones?.[boneName] || fighter.model?.getObjectByName?.(boneName);
  if (bone && typeof bone.getWorldPosition === "function") {
    bone.updateMatrixWorld?.(true);
    bone.getWorldPosition(outVec);
    return outVec;
  }
  if (typeof fighter.getBoneWorldPos === "function") {
    const res = fighter.getBoneWorldPos(boneName, fallbackY);
    outVec.copy(res);
    return outVec;
  }
  const fwd = fighter.getForward ? fighter.getForward() : _DEFAULT_FWD;
  return outVec.set(fighter.pos.x + fwd.x * 0.45, fighter.pos.y + fallbackY, fighter.pos.z + fwd.z * 0.45);
}

/**
 * ProceduralPoseOverlay
 * Smoothly slerps upper-body / limb bone rotations in world space over `0.12s` on top of
 * any running THREE.AnimationMixer clip, and cleanly releases or hard-resets on interrupt/KO.
 */
export class ProceduralPoseOverlay {
  constructor() {
    this.activeOverlays = new Map();
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._v4 = new THREE.Vector3();
    this._q1 = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._q3 = new THREE.Quaternion();
    this._qParent = new THREE.Quaternion();
    this._eul = new THREE.Euler();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  /**
   * Apply a named/custom signature casting pose overlay to a fighter.
   */
  applyPose(fighter, poseSpec, totalDuration = 0.65, options = {}) {
    if (!fighter) return;
    this.activeOverlays.set(fighter.id, {
      fighter,
      poseSpec: poseSpec || {},
      age: 0,
      totalDuration: Math.max(0.16, totalDuration),
      blendIn: options.blendIn ?? 0.12,
      blendOut: options.blendOut ?? 0.14,
      target: options.target || null,
      mixerTimeScale: poseSpec?.mixerTimeScale ?? 1.0,
      released: false,
    });
  }

  hasActivePose(fighter) {
    return !!(fighter && this.activeOverlays.has(fighter.id));
  }

  /**
   * Mandatory cleanup handler: restores all bone scales to (1,1,1), unhides mesh,
   * resets mixer timeScale, and drops active overlay state immediately on interrupt/KO.
   */
  clearFighter(fighter) {
    if (!fighter) return;
    this.activeOverlays.delete(fighter.id);
    if (fighter.model) {
      fighter.model.visible = true;
      fighter.model.traverse?.((obj) => {
        if (obj.isBone && obj.scale) {
          obj.scale.set(1, 1, 1);
        }
      });
    }
    if (fighter.bones) {
      for (const bone of Object.values(fighter.bones)) {
        if (bone?.scale) bone.scale.set(1, 1, 1);
      }
    }
    if (fighter.currentAction?.setEffectiveTimeScale) {
      fighter.currentAction.setEffectiveTimeScale(1.0);
    }
  }

  clearAll() {
    for (const st of this.activeOverlays.values()) {
      this.clearFighter(st.fighter);
    }
    this.activeOverlays.clear();
  }

  _resolveAimDirection(fighter, target, targetType, offsetLocal, outDir) {
    const yaw = fighter.yaw || 0;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    if (targetType === "enemy" && target && !target.health?.isDead()) {
      outDir.set(target.pos.x - fighter.pos.x, 0.05, target.pos.z - fighter.pos.z);
      if (outDir.lengthSq() > 0.01) {
        outDir.normalize();
      } else {
        outDir.set(fwdX, 0.05, fwdZ).normalize();
      }
    } else if (targetType === "back_windup") {
      outDir.set(-fwdX * 0.72 + rightX * 0.55, 0.12, -fwdZ * 0.72 + rightZ * 0.55).normalize();
    } else if (targetType === "hip_cup_right") {
      outDir.set(-fwdX * 0.25 + rightX * 0.85, -0.35, -fwdZ * 0.25 + rightZ * 0.85).normalize();
    } else if (targetType === "hip_cup_left") {
      outDir.set(fwdX * 0.35 + rightX * 0.78, -0.28, fwdZ * 0.35 + rightZ * 0.78).normalize();
    } else if (targetType === "flare_right") {
      outDir.set(rightX * 0.88 - fwdX * 0.2, 0.08, rightZ * 0.88 - fwdZ * 0.2).normalize();
    } else if (targetType === "flare_left") {
      outDir.set(-rightX * 0.88 - fwdX * 0.2, 0.08, -rightZ * 0.88 - fwdZ * 0.2).normalize();
    } else if (targetType === "sweep_back_right") {
      outDir.set(-fwdX * 0.82 + rightX * 0.55, -0.25, -fwdZ * 0.82 + rightZ * 0.55).normalize();
    } else if (targetType === "sweep_back_left") {
      outDir.set(-fwdX * 0.82 - rightX * 0.55, -0.25, -fwdZ * 0.82 - rightZ * 0.55).normalize();
    } else if (targetType === "overhead") {
      outDir.set(fwdX * 0.22, 0.96, fwdZ * 0.22).normalize();
    } else {
      outDir.set(fwdX, 0.08, fwdZ).normalize();
    }

    if (offsetLocal) {
      outDir.x += rightX * (offsetLocal.x || 0) + fwdX * (offsetLocal.z || 0);
      outDir.y += offsetLocal.y || 0;
      outDir.z += rightZ * (offsetLocal.x || 0) + fwdZ * (offsetLocal.z || 0);
      outDir.normalize();
    }
    return outDir;
  }

  _aimBoneWorld(bone, childBone, desiredWorldDir, alpha) {
    if (!bone || !bone.parent || !childBone) return;
    bone.parent.updateMatrixWorld(true);
    bone.getWorldPosition(this._v1);
    childBone.getWorldPosition(this._v2);
    const curAxis = this._v3.subVectors(this._v2, this._v1);
    if (curAxis.lengthSq() < 1e-6) return;
    curAxis.normalize();

    this._q1.setFromUnitVectors(curAxis, desiredWorldDir);
    bone.getWorldQuaternion(this._q2);
    this._q3.multiplyQuaternions(this._q1, this._q2);
    bone.parent.getWorldQuaternion(this._qParent);
    const targetLocalQuat = this._qParent.invert().multiply(this._q3);
    bone.quaternion.slerp(targetLocalQuat, Math.max(0, Math.min(1, alpha)));
    bone.updateMatrixWorld(true);
  }

  /**
   * Apply active pose overlay right after AnimationMixer update.
   */
  applyAfterMixer(fighter, enemy, dt) {
    const st = this.activeOverlays.get(fighter?.id);
    if (!st) return;

    // Auto-interrupt if staggered, dead, or cast ended early
    if (fighter.health?.isDead() || fighter.stunTimer > 0 || fighter.knockdownTimer > 0) {
      this.clearFighter(fighter);
      return;
    }

    st.age += dt;
    if (st.age >= st.totalDuration) {
      this.clearFighter(fighter);
      return;
    }

    const spec = st.poseSpec;
    if (spec.mixerTimeScale && spec.mixerTimeScale !== 1.0 && fighter.currentAction?.setEffectiveTimeScale) {
      fighter.currentAction.setEffectiveTimeScale(spec.mixerTimeScale);
    }

    const fadeIn = Math.min(1, st.age / Math.max(0.02, st.blendIn));
    const rem = Math.max(0, st.totalDuration - st.age);
    const fadeOut = rem < st.blendOut ? Math.max(0, rem / Math.max(0.02, st.blendOut)) : 1.0;
    const alpha = Math.min(fadeIn, fadeOut);

    if (spec.vanishWindow && fighter.model) {
      const [vStart, vEnd] = spec.vanishWindow;
      fighter.model.visible = !(st.age >= vStart && st.age <= vEnd);
    } else if (fighter.model) {
      fighter.model.visible = true;
    }

    const activeTarget = st.target || enemy;
    fighter.model?.updateMatrixWorld?.(true);

    // 1. Torso / Hip posture adjustments in world-safe local Euler space
    if (spec.hipsPitch && fighter.model) {
      fighter.model.rotation.x = THREE.MathUtils.lerp(fighter.model.rotation.x, spec.hipsPitch * alpha, 0.85);
    }
    if (spec.hipsDrop && fighter.model) {
      fighter.model.position.y = THREE.MathUtils.lerp(fighter.model.position.y, -Math.abs(spec.hipsDrop) * alpha, 0.85);
    }
    if (spec.chestTwist && fighter.bones?.Chest) {
      const ch = fighter.bones.Chest;
      const twistVal = typeof spec.chestTwist === "function" ? spec.chestTwist(st.age) : spec.chestTwist;
      this._eul.set(0, twistVal * alpha, 0);
      this._q1.setFromEuler(this._eul);
      ch.quaternion.multiply(this._q1);
    }
    if (spec.chestLean && fighter.bones?.Chest) {
      const ch = fighter.bones.Chest;
      this._eul.set(spec.chestLean * alpha, 0, 0);
      this._q1.setFromEuler(this._eul);
      ch.quaternion.multiply(this._q1);
    }

    // 2. Gatling alternating rapid punch twist if specified
    if (spec.gatlingCycle && fighter.bones?.RightUpperArm && fighter.bones?.LeftUpperArm) {
      const wave = Math.sin(st.age * spec.gatlingCycle.freq);
      const fwdDir = this._resolveAimDirection(fighter, activeTarget, "enemy", null, this._v4);
      const zOffR = wave > 0 ? 0.25 : -0.15;
      const zOffL = wave < 0 ? 0.25 : -0.15;
      const rAim = this._v1.set(fwdDir.x + 0.16, fwdDir.y + wave * 0.14, fwdDir.z + zOffR * 0.05).normalize();
      const lAim = this._v2.set(fwdDir.x - 0.16, fwdDir.y - wave * 0.14, fwdDir.z + zOffL * 0.05).normalize();
      this._aimBoneWorld(fighter.bones.RightUpperArm, fighter.bones.RightLowerArm, rAim, alpha);
      this._aimBoneWorld(fighter.bones.RightLowerArm, fighter.bones.RightHand, rAim, alpha);
      this._aimBoneWorld(fighter.bones.LeftUpperArm, fighter.bones.LeftLowerArm, lAim, alpha);
      this._aimBoneWorld(fighter.bones.LeftLowerArm, fighter.bones.LeftHand, lAim, alpha);
      return;
    }

    // 3. World-space bone aiming list (works across ALL skeleton conventions)
    if (Array.isArray(spec.aims)) {
      for (const item of spec.aims) {
        if (item.window && (st.age < item.window[0] || st.age > item.window[1])) continue;
        const bone = fighter.bones?.[item.bone];
        const childName = item.childBone || CHILD_BONE_HINT[item.bone];
        const child = fighter.bones?.[childName];
        if (!bone || !child) continue;
        const dir = this._resolveAimDirection(fighter, activeTarget, item.targetType || "enemy", item.offsetLocal, this._v4);
        this._aimBoneWorld(bone, child, dir, alpha * (item.weight ?? 1.0));
      }
    }

    // 4. Wrist palm-out flex (Iron Man Repulsor / Goku Kamehameha)
    if (spec.handFlex && fighter.bones?.[spec.handFlex.bone]) {
      const hBone = fighter.bones[spec.handFlex.bone];
      this._eul.set(
        (spec.handFlex.x || 0) * alpha,
        (spec.handFlex.y || 0) * alpha,
        (spec.handFlex.z || 0) * alpha
      );
      this._q1.setFromEuler(this._eul);
      hBone.quaternion.multiply(this._q1);
    }
  }
}

const _STEAM_TINT_COLOR = new THREE.Color(0xff9292);

function _disableShadow(obj) {
  if (!obj) return;
  if (typeof obj.traverse === "function") {
    obj.traverse((c) => {
      c.castShadow = false;
      c.receiveShadow = false;
    });
  } else {
    obj.castShadow = false;
    obj.receiveShadow = false;
  }
}

function _createInstancedBatch(geo, mat, maxCount) {
  const inst = new THREE.InstancedMesh(geo, mat, maxCount);
  inst.count = 0;
  inst.castShadow = false;
  inst.receiveShadow = false;
  inst.frustumCulled = false;
  const white = new THREE.Color(0xffffff);
  for (let i = 0; i < maxCount; i++) {
    inst.setColorAt(i, white);
  }
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  return inst;
}

/**
 * SpecialVFXManager
 * Zero-allocation, pre-pooled + InstancedMesh signature VFX manager:
 * - Fixed pool of 2 permanent scene PointLights (never created/destroyed mid-fight)
 * - Fixed reusable object pools for beams, orbs, rubber arms, missiles, thrusters, Rasengan, clones, webs
 * - InstancedMesh batches for charging sparks, steam/smoke puffs, and Luffy Gatling / Storm arms
 * - Shader pre-warming (`prewarm`) before combat reveal
 */
export class SpecialVFXManager {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.activeEffects = new Map();
    this.nextId = 1;
    this._ownsFlipbook = !options?.flipbookPool;
    this.flipbook = options?.flipbookPool || new FlipbookVFXPool(scene, { poolSize: 28 });

    this._vStart = new THREE.Vector3();
    this._vEnd = new THREE.Vector3();
    this._vDir = new THREE.Vector3();
    this._vMid = new THREE.Vector3();
    this._vAlt = new THREE.Vector3();
    this._vTarget = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._quat = new THREE.Quaternion();
    this._expiredIds = [];

    this._sparkCursor = 0;
    this._puffCursor = 0;
    this._rArmCursor = 0;
    this._rSphCursor = 0;
    this._rRingCursor = 0;

    this._initPools();
  }

  _addToScene(obj) {
    if (obj && typeof this.scene?.add === "function") {
      this.scene.add(obj);
    }
  }

  _initPools() {
    this.poolRoot = new THREE.Group();
    this.poolRoot.name = "SpecialVFX_PoolRoot";
    this._addToScene(this.poolRoot);

    // Part 2: Fixed pool of 2 reusable scene PointLights (permanently mounted at intensity 0)
    this.lightPool = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 8.5, 1.5);
      l.castShadow = false;
      this.poolRoot.add(l);
      this.lightPool.push({ light: l, inUse: false });
    }

    // Shared immutable geometries (disposed only when manager itself is torn down)
    const geoSphere16 = new THREE.SphereGeometry(1, 16, 12);
    const geoSphere12 = new THREE.SphereGeometry(1, 12, 10);
    const geoSphere8 = new THREE.SphereGeometry(1, 8, 8);
    const geoCyl14 = new THREE.CylinderGeometry(1, 0.85, 1.0, 14, 1, false);
    const geoCyl10 = new THREE.CylinderGeometry(0.052, 0.066, 1.0, 10, 1, false);
    const geoCylThin = new THREE.CylinderGeometry(0.022, 0.022, 1.0, 8, 1, false);
    const geoCone10 = new THREE.ConeGeometry(1, 1, 10);
    const geoTorus24 = new THREE.TorusGeometry(1, 0.10, 8, 24);
    const geoTorusThin = new THREE.TorusGeometry(1, 0.052, 6, 20);
    const geoRing24 = new THREE.RingGeometry(0.45, 1.0, 24);
    const geoBladeQuad = new THREE.RingGeometry(0.35, 1.05, 4);
    const geoIcoLow = new THREE.IcosahedronGeometry(0.22, 1);
    const geoCapClone = new THREE.CapsuleGeometry(0.22, 0.85, 6, 10);
    this._sharedGeos = [
      geoSphere16, geoSphere12, geoSphere8, geoCyl14, geoCyl10, geoCylThin,
      geoCone10, geoTorus24, geoTorusThin, geoRing24, geoBladeQuad, geoIcoLow, geoCapClone,
    ];

    // Part 3: InstancedMesh batches (collapse 30-150 particle/limb calls -> 1 draw call each)
    this._instSparks = _createInstancedBatch(
      geoSphere8,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }),
      64
    );
    this._instPuffs = _createInstancedBatch(
      geoSphere8,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }),
      96
    );
    this._instRubberArms = _createInstancedBatch(
      geoCyl10,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82, depthWrite: false }),
      112
    );
    this._instRubberSpheres = _createInstancedBatch(
      geoSphere12,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.34, metalness: 0.28 }),
      112
    );
    this._instRubberRings = _createInstancedBatch(
      geoTorusThin,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.86, blending: THREE.AdditiveBlending, depthWrite: false }),
      64
    );
    this.poolRoot.add(
      this._instSparks,
      this._instPuffs,
      this._instRubberArms,
      this._instRubberSpheres,
      this._instRubberRings
    );

    // 1. Charging Orb pool (4)
    this._orbPool = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const core = new THREE.Mesh(geoSphere16, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96 }));
      const outer = new THREE.Mesh(
        geoSphere16,
        new THREE.MeshBasicMaterial({ color: 0x45e8ff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      g.add(core, outer);
      g.visible = false;
      _disableShadow(g);
      this.poolRoot.add(g);
      this._orbPool.push({ inUse: false, group: g, core, outer });
    }

    // 2. Energy Beam pool (4)
    this._beamPool = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
      const outerMat = new THREE.MeshBasicMaterial({ color: 0x45e8ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false });
      const coreCyl = new THREE.Mesh(geoCyl14, coreMat);
      const outerCyl = new THREE.Mesh(geoCyl14, outerMat);
      const muzzle = new THREE.Mesh(
        geoSphere16,
        new THREE.MeshBasicMaterial({ color: 0x45e8ff, transparent: true, opacity: 0.56, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      const rings = [];
      for (let r = 0; r < 8; r++) {
        const rm = new THREE.Mesh(
          geoTorus24,
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        rings.push(rm);
        g.add(rm);
      }
      const dustRings = [];
      for (let d = 0; d < 4; d++) {
        const dm = new THREE.Mesh(
          geoRing24,
          new THREE.MeshBasicMaterial({ color: 0x45e8ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        dm.rotation.x = -Math.PI / 2;
        dustRings.push(dm);
        g.add(dm);
      }
      g.add(coreCyl, outerCyl, muzzle);
      g.visible = false;
      _disableShadow(g);
      this.poolRoot.add(g);
      this._beamPool.push({ inUse: false, group: g, coreCyl, outerCyl, coreMat, outerMat, muzzle, rings, dustRings });
    }

    // 3. Rubber Arm Stretch pool (4)
    this._rubberPool = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const armMat = new THREE.MeshStandardMaterial({ color: 0xf0b286, metalness: 0.08, roughness: 0.62 });
      const fistMat = new THREE.MeshStandardMaterial({ color: 0xf0b286, metalness: 0.08, roughness: 0.62 });
      const armMesh = new THREE.Mesh(geoCyl14, armMat);
      const fistMesh = new THREE.Mesh(geoSphere16, fistMat);
      const windRings = [];
      for (let w = 0; w < 3; w++) {
        const wr = new THREE.Mesh(
          geoTorusThin,
          new THREE.MeshBasicMaterial({ color: 0xf2f8ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        windRings.push(wr);
        g.add(wr);
      }
      const shockRing = new THREE.Mesh(
        geoTorus24,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      const groundCrack = new THREE.Mesh(
        geoRing24,
        new THREE.MeshBasicMaterial({ color: 0xff2848, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      groundCrack.rotation.x = -Math.PI / 2;
      g.add(armMesh, fistMesh, shockRing, groundCrack);
      g.visible = false;
      _disableShadow(g);
      this.poolRoot.add(g);
      this._rubberPool.push({ inUse: false, group: g, armMesh, armMat, fistMesh, fistMat, windRings, shockRing, groundCrack });
    }

    // 4. Thruster Plumes pool (2)
    this._thrusterPool = [];
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const plumes = [];
      for (let k = 0; k < 4; k++) {
        const pg = new THREE.Group();
        const outer = new THREE.Mesh(
          geoCone10,
          new THREE.MeshBasicMaterial({ color: 0xff8a24, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        outer.rotation.x = Math.PI / 2;
        outer.scale.set(0.11, 0.56, 0.11);
        outer.position.z = 0.28;
        const core = new THREE.Mesh(
          geoCone10,
          new THREE.MeshBasicMaterial({ color: 0x70f8ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        core.rotation.x = Math.PI / 2;
        core.scale.set(0.06, 0.38, 0.06);
        core.position.z = 0.20;
        pg.add(outer, core);
        g.add(pg);
        plumes.push({ boneName: "LeftHand", mesh: pg });
      }
      g.visible = false;
      _disableShadow(g);
      this.poolRoot.add(g);
      this._thrusterPool.push({ inUse: false, group: g, plumes });
    }

    // 5. Shoulder Micro-Missiles pool (2 slots x 6 missiles, trails rendered via _instPuffs)
    this._missilePool = [];
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const bodies = [];
      for (let m = 0; m < 6; m++) {
        const mg = new THREE.Group();
        const body = new THREE.Mesh(
          geoCyl10,
          new THREE.MeshStandardMaterial({ color: 0xe6ecf4, metalness: 0.7, roughness: 0.3, emissive: 0xff6224, emissiveIntensity: 0.6 })
        );
        body.rotation.x = Math.PI / 2;
        body.scale.set(0.75, 0.28, 0.75);
        const tip = new THREE.Mesh(
          geoSphere8,
          new THREE.MeshBasicMaterial({ color: 0xffb84a, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.92 })
        );
        tip.scale.setScalar(0.052);
        tip.position.z = -0.14;
        mg.add(body, tip);
        g.add(mg);
        bodies.push({
          mesh: mg,
          start: new THREE.Vector3(),
          ctrl: new THREE.Vector3(),
          end: new THREE.Vector3(),
          prevPos: new THREE.Vector3(),
          delay: 0,
          trail: [
            { pos: new THREE.Vector3(), age: -99 },
            { pos: new THREE.Vector3(), age: -99 },
            { pos: new THREE.Vector3(), age: -99 },
            { pos: new THREE.Vector3(), age: -99 },
          ],
        });
      }
      g.visible = false;
      _disableShadow(g);
      this.poolRoot.add(g);
      this._missilePool.push({ inUse: false, group: g, bodies });
    }

    // 6. Rasengan pool (2)
    this._rasenganPool = [];
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const core = new THREE.Mesh(geoSphere16, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96 }));
      core.scale.setScalar(0.17);
      const shell = new THREE.Mesh(
        geoSphere16,
        new THREE.MeshBasicMaterial({ color: 0x4ae6ff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      shell.scale.setScalar(0.28);
      const rings = [];
      for (let r = 0; r < 3; r++) {
        const rm = new THREE.Mesh(
          geoTorusThin,
          new THREE.MeshBasicMaterial({ color: 0x9cf6ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        rm.scale.setScalar(0.32);
        rm.rotation.set(r * 1.1, r * 0.9, 0);
        rings.push(rm);
        g.add(rm);
      }
      g.add(core, shell);
      g.visible = false;
      _disableShadow(g);
      this.poolRoot.add(g);
      this._rasenganPool.push({ inUse: false, group: g, core, shell, rings });
    }

    // 7. Shadow Clones pool (2)
    this._clonePool = [];
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const clones = [];
      for (let c = 0; c < 3; c++) {
        const smoke = new THREE.Mesh(
          geoSphere8,
          new THREE.MeshBasicMaterial({ color: 0xf4f8ff, transparent: true, opacity: 0.88, depthWrite: false })
        );
        smoke.scale.setScalar(0.55);
        const cloneMesh = new THREE.Group();
        const body = new THREE.Mesh(
          geoCapClone,
          new THREE.MeshBasicMaterial({ color: 0xff8a24, transparent: true, opacity: 0.72, depthWrite: false })
        );
        body.position.y = 0.85;
        const head = new THREE.Mesh(
          geoSphere8,
          new THREE.MeshBasicMaterial({ color: 0xffd268, transparent: true, opacity: 0.78, depthWrite: false })
        );
        head.scale.setScalar(0.16);
        head.position.y = 1.55;
        cloneMesh.add(body, head);
        g.add(smoke, cloneMesh);
        clones.push({ smoke, cloneMesh, start: new THREE.Vector3(), target: null });
      }
      g.visible = false;
      _disableShadow(g);
      this.poolRoot.add(g);
      this._clonePool.push({ inUse: false, group: g, clones });
    }

    // 8. Web Line pool (4)
    this._webLinePool = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const cyl = new THREE.Mesh(geoCylThin, new THREE.MeshBasicMaterial({ color: 0xf8fbff, transparent: true, opacity: 0.94 }));
      g.add(cyl);
      g.visible = false;
      _disableShadow(g);
      this.poolRoot.add(g);
      this._webLinePool.push({ inUse: false, group: g, cyl });
    }

    // 9. Web Snare pool (2)
    this._webSnarePool = [];
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group();
      const rings = [];
      for (let r = 0; r < 4; r++) {
        const tr = new THREE.Mesh(geoTorusThin, new THREE.MeshBasicMaterial({ color: 0xf5f9ff, transparent: true, opacity: 0.88 }));
        tr.scale.setScalar(0.46);
        tr.rotation.set(r * 0.75, r * 0.62, 0);
        tr.position.y = 0.75 + (r % 2) * 0.35;
        rings.push(tr);
        g.add(tr);
      }
      g.visible = false;
      _disableShadow(g);
      this.poolRoot.add(g);
      this._webSnarePool.push({ inUse: false, group: g, rings });
    }

    // 10. Instant Flash pool (4)
    this._flashPool = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const sphere = new THREE.Mesh(
        geoSphere12,
        new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      sphere.scale.setScalar(0.42);
      const ring = new THREE.Mesh(
        geoTorus24,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      ring.scale.setScalar(0.62);
      g.add(sphere, ring);
      g.visible = false;
      _disableShadow(g);
      this.poolRoot.add(g);
      this._flashPool.push({ inUse: false, group: g, sphere, ring });
    }

    // 11. Signature Projectiles pool (10)
    this._projPool = [];
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const kiGroup = new THREE.Group();
      const kiCore = new THREE.Mesh(geoSphere12, new THREE.MeshBasicMaterial({ color: 0xfff8b0 }));
      kiCore.scale.setScalar(0.18);
      const kiHalo = new THREE.Mesh(
        geoSphere12,
        new THREE.MeshBasicMaterial({ color: 0xffb824, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      kiHalo.scale.setScalar(0.30);
      const kiTail = new THREE.Mesh(
        geoCone10,
        new THREE.MeshBasicMaterial({ color: 0xffcf40, transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      kiTail.rotation.x = Math.PI / 2;
      kiTail.scale.set(0.20, 0.95, 0.20);
      kiTail.position.z = -0.45;
      kiGroup.add(kiCore, kiHalo, kiTail);

      const webGroup = new THREE.Group();
      const webBall = new THREE.Mesh(geoIcoLow, new THREE.MeshBasicMaterial({ color: 0xf4f9ff }));
      const webNet = new THREE.Mesh(geoIcoLow, new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.9 }));
      webNet.scale.setScalar(1.32);
      webGroup.add(webBall, webNet);

      const shuGroup = new THREE.Group();
      const shuOrb = new THREE.Mesh(geoSphere12, new THREE.MeshBasicMaterial({ color: 0xd8fcff }));
      shuOrb.scale.setScalar(0.24);
      const shuDisc = new THREE.Mesh(
        geoBladeQuad,
        new THREE.MeshBasicMaterial({ color: 0x52ebff, side: THREE.DoubleSide, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      shuDisc.rotation.x = -Math.PI / 2;
      shuGroup.add(shuOrb, shuDisc);

      const axeGroup = new THREE.Group();
      const axeSpin = new THREE.Group();
      const axeShaft = new THREE.Mesh(
        geoCyl10,
        new THREE.MeshBasicMaterial({ color: 0x5c3820 })
      );
      axeShaft.scale.set(0.036, 0.92, 0.036);
      const axeCollar = new THREE.Mesh(
        geoCyl10,
        new THREE.MeshBasicMaterial({ color: 0xd8a642 })
      );
      axeCollar.scale.set(0.056, 0.14, 0.056);
      axeCollar.position.y = 0.25;
      const axeHead = new THREE.Mesh(
        geoBladeQuad,
        new THREE.MeshBasicMaterial({ color: 0xcbd5e1, side: THREE.DoubleSide })
      );
      axeHead.scale.set(0.42, 0.26, 1.0);
      axeHead.position.set(0.0, 0.28, 0.16);
      axeHead.rotation.y = Math.PI / 2;
      const axeFrost = new THREE.Mesh(
        geoBladeQuad,
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc, side: THREE.DoubleSide, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      axeFrost.scale.set(0.48, 0.31, 1.0);
      axeFrost.position.set(0.0, 0.28, 0.18);
      axeFrost.rotation.y = Math.PI / 2;
      const axeHalo = new THREE.Mesh(
        geoTorusThin,
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      axeHalo.scale.setScalar(0.56);
      axeHalo.rotation.y = Math.PI / 2;
      axeSpin.add(axeShaft, axeCollar, axeHead, axeFrost, axeHalo);
      axeSpin.rotation.z = 0.38;
      axeGroup.add(axeSpin);

      g.add(kiGroup, webGroup, shuGroup, axeGroup);
      g.visible = false;
      _disableShadow(g);
      this.poolRoot.add(g);
      this._projPool.push({ inUse: false, group: g, kiGroup, webGroup, shuGroup, axeGroup, axeSpin });
    }

    // 12. Descriptor slots for Gatling & Rubber Band Storm (no mesh creation on spawn)
    this._gatlingDescriptors = [];
    for (let i = 0; i < 2; i++) {
      const streaks = [];
      for (let s = 0; s < 16; s++) {
        streaks.push({
          delay: (s / 16) * 1.1,
          life: 0.24,
          side: s % 2 === 0 ? "RightUpperArm" : "LeftUpperArm",
          yawSpread: ((s * 1.618) % 1 - 0.5) * 0.34,
          pitchSpread: ((s * 0.754) % 1 - 0.35) * 0.28,
          reach: 6.4 * (0.82 + ((s * 0.37) % 0.25)),
          armHex: s % 3 === 0 ? 0xffcaa6 : 0xf4b68c,
          fistHex: s % 4 === 0 ? 0xffe4d0 : 0xf6c29d,
        });
      }
      this._gatlingDescriptors.push({ inUse: false, streaks });
    }

    this._stormDescriptors = [];
    for (let i = 0; i < 2; i++) {
      const directHands = [];
      for (let d = 0; d < 14; d++) {
        directHands.push({
          side: d % 2 === 0 ? "R" : "L",
          rate: 3.6 + (d % 4) * 0.35,
          phaseOff: d / 14,
          spreadX: ((d * 1.618) % 1 - 0.5) * 0.55,
          spreadY: ((d * 0.754) % 1 - 0.42) * 0.42,
          armHex: d % 3 === 0 ? 0xffcaa6 : 0xf2b286,
          fistHex: d % 2 === 0 ? 0x221a26 : 0xf4b98d,
          ringHex: d % 2 === 0 ? 0xffffff : 0xffd24a,
        });
      }
      const omniHands = [];
      const omniCount = 22;
      for (let o = 0; o < omniCount; o++) {
        const isHaki = o % 2 === 0;
        omniHands.push({
          isHaki,
          armHex: isHaki ? 0x3b1824 : 0xf0b286,
          jointHex: isHaki ? 0xff3658 : 0xffcaa6,
          fistHex: isHaki ? 0x1a1520 : 0xf2b588,
          ringHex: o % 3 === 0 ? 0xff4262 : 0xffffff,
          azim: (o / omniCount) * Math.PI * 2,
          radius: 2.5 + (o % 4) * 0.45,
          elev: ((o % 5) - 1.5) * 0.55 + 0.35,
          rate: 3.1 + (o % 3) * 0.4,
          phaseOff: (o * 0.27) % 1.0,
        });
      }
      this._stormDescriptors.push({ inUse: false, directHands, omniHands });
    }

    this._steamDescriptors = [];
    for (let i = 0; i < 2; i++) {
      const puffs = [];
      for (let p = 0; p < 14; p++) {
        puffs.push({ phase: p / 14, angle: (p / 14) * Math.PI * 2, r: 0.26 + (p % 3) * 0.09 });
      }
      this._steamDescriptors.push({ inUse: false, puffs });
    }
  }

  _acquirePoolSlot(pool) {
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].inUse) {
        pool[i].inUse = true;
        return pool[i];
      }
    }
    return pool[0];
  }

  _acquireLight(colorHex, intensity, distance) {
    for (let i = 0; i < this.lightPool.length; i++) {
      const slot = this.lightPool[i];
      if (!slot.inUse) {
        slot.inUse = true;
        slot.light.color.setHex(colorHex);
        slot.light.intensity = intensity;
        slot.light.distance = distance;
        return slot;
      }
    }
    // Reuse oldest slot cleanly
    const slot = this.lightPool[0];
    slot.inUse = true;
    slot.light.color.setHex(colorHex);
    slot.light.intensity = intensity;
    slot.light.distance = distance;
    return slot;
  }

  /**
   * Part 2: Pre-compile every pooled VFX material/InstancedMesh shader upfront during match load.
   */
  async prewarm(renderer, scene, camera) {
    if (!renderer || !scene || !camera) return;
    const savedRootVis = [];
    const checkList = [
      ...this._orbPool,
      ...this._beamPool,
      ...this._rubberPool,
      ...this._thrusterPool,
      ...this._missilePool,
      ...this._rasenganPool,
      ...this._clonePool,
      ...this._webLinePool,
      ...this._webSnarePool,
      ...this._flashPool,
      ...this._projPool,
    ];

    camera.updateMatrixWorld?.(true);
    _SCRATCH_V1.set(0, 0, -4).applyMatrix4(camera.matrixWorld);
    _SCRATCH_M1.makeTranslation(_SCRATCH_V1.x, _SCRATCH_V1.y, _SCRATCH_V1.z);

    for (const slot of checkList) {
      if (!slot.group) continue;
      savedRootVis.push({ slot, vis: slot.group.visible, px: slot.group.position.x, py: slot.group.position.y, pz: slot.group.position.z });
      slot.group.position.copy(_SCRATCH_V1);
      slot.group.visible = true;
    }

    const instList = [
      this._instSparks,
      this._instPuffs,
      this._instRubberArms,
      this._instRubberSpheres,
      this._instRubberRings,
    ];
    for (const inst of instList) {
      if (!inst) continue;
      inst.setMatrixAt(0, _SCRATCH_M1);
      inst.count = 1;
      inst.instanceMatrix.needsUpdate = true;
    }

    for (const lp of this.lightPool) {
      lp.light.position.copy(_SCRATCH_V1);
      if (!lp.inUse) lp.light.intensity = 0.01;
    }
    if (this._ownsFlipbook) {
      this.flipbook?.prewarm?.(renderer, scene, camera);
    }

    try {
      if (typeof renderer.compileAsync === "function") {
        await renderer.compileAsync(scene, camera);
      } else if (typeof renderer.compile === "function") {
        renderer.compile(scene, camera);
      }
    } catch (_) {}

    for (const item of savedRootVis) {
      if (!item.slot.inUse) {
        item.slot.group.visible = item.vis;
        item.slot.group.position.set(item.px, item.py, item.pz);
      }
    }
    for (const inst of instList) {
      if (inst) inst.count = 0;
    }
    for (const lp of this.lightPool) {
      if (!lp.inUse) lp.light.intensity = 0;
    }
  }

  _track(owner, entry) {
    const id = entry.id || `spvfx_${this.nextId++}`;
    const existing = this.activeEffects.get(id);
    if (existing) this._releaseEntry(id, existing);
    entry.id = id;
    entry.ownerId = owner?.id || "global";
    entry.owner = owner;
    entry.age = 0;
    if (entry.poolSlot?.group) {
      entry.poolSlot.group.visible = true;
    }
    this.activeEffects.set(id, entry);
    return id;
  }

  _releaseEntry(id, entry) {
    if (!entry) return;
    if (entry.restoreTint) {
      this._restoreMaterialTints(entry.owner);
    }
    if (entry.lightSlot) {
      entry.lightSlot.inUse = false;
      entry.lightSlot.light.intensity = 0;
      entry.lightSlot = null;
    }
    if (entry.poolSlot) {
      entry.poolSlot.inUse = false;
      if (entry.poolSlot.group) {
        entry.poolSlot.group.visible = false;
      }
    }
    if (entry.descSlot) {
      entry.descSlot.inUse = false;
    }
    this.activeEffects.delete(id);
  }

  clearAll() {
    for (const [id, ent] of [...this.activeEffects.entries()]) {
      this._releaseEntry(id, ent);
    }
    this._instSparks.count = 0;
    this._instPuffs.count = 0;
    this._instRubberArms.count = 0;
    this._instRubberSpheres.count = 0;
    this._instRubberRings.count = 0;
    if (this._ownsFlipbook) this.flipbook?.clear?.();
  }

  interruptFighter(fighter) {
    if (!fighter) return;
    for (const [id, ent] of [...this.activeEffects.entries()]) {
      if (ent.ownerId === fighter.id || ent.victimId === fighter.id) {
        this._releaseEntry(id, ent);
      }
    }
    this._restoreMaterialTints(fighter);
  }

  _restoreMaterialTints(fighter) {
    if (!fighter?.model) return;
    fighter.model.traverse?.((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m?.userData?.__origTintColor) {
          m.color?.copy(m.userData.__origTintColor);
          if (m.emissive && m.userData.__origTintEmissive) {
            m.emissive.copy(m.userData.__origTintEmissive);
            m.emissiveIntensity = m.userData.__origTintEmissiveInt ?? 0;
          }
          delete m.userData.__origTintColor;
          delete m.userData.__origTintEmissive;
          delete m.userData.__origTintEmissiveInt;
        }
      }
    });
  }

  _orientCylinderBetween(mesh, a, b, radiusScaleX = 1, radiusScaleZ = 1) {
    this._vDir.subVectors(b, a);
    const len = this._vDir.length();
    if (len < 0.001) return;
    this._vMid.addVectors(a, b).multiplyScalar(0.5);
    mesh.position.copy(this._vMid);
    this._vDir.divideScalar(len);
    mesh.quaternion.setFromUnitVectors(this._up, this._vDir);
    mesh.scale.set(radiusScaleX, len, radiusScaleZ);
  }

  _pushCylinderInstance(inst, cursor, a, b, radiusScale, hexColor) {
    if (cursor >= inst.instanceMatrix.count) return cursor;
    this._vDir.subVectors(b, a);
    const len = this._vDir.length();
    if (len < 0.001) return cursor;
    this._vMid.addVectors(a, b).multiplyScalar(0.5);
    this._vDir.divideScalar(len);
    _SCRATCH_Q1.setFromUnitVectors(this._up, this._vDir);
    _SCRATCH_S1.set(radiusScale, len, radiusScale);
    _SCRATCH_M1.compose(this._vMid, _SCRATCH_Q1, _SCRATCH_S1);
    inst.setMatrixAt(cursor, _SCRATCH_M1);
    inst.setColorAt(cursor, _SCRATCH_COL.setHex(hexColor));
    return cursor + 1;
  }

  _pushSphereInstance(inst, cursor, pos, radius, hexColor) {
    if (cursor >= inst.instanceMatrix.count) return cursor;
    _SCRATCH_Q1.identity();
    _SCRATCH_S1.set(radius, radius, radius);
    _SCRATCH_M1.compose(pos, _SCRATCH_Q1, _SCRATCH_S1);
    inst.setMatrixAt(cursor, _SCRATCH_M1);
    inst.setColorAt(cursor, _SCRATCH_COL.setHex(hexColor));
    return cursor + 1;
  }

  _pushRingInstance(inst, cursor, pos, dir, scale, hexColor) {
    if (cursor >= inst.instanceMatrix.count) return cursor;
    _SCRATCH_Q1.setFromUnitVectors(_AXIS_Z, dir);
    _SCRATCH_S1.set(scale, scale, scale);
    _SCRATCH_M1.compose(pos, _SCRATCH_Q1, _SCRATCH_S1);
    inst.setMatrixAt(cursor, _SCRATCH_M1);
    inst.setColorAt(cursor, _SCRATCH_COL.setHex(hexColor));
    return cursor + 1;
  }

  spawnChargingOrb({
    owner,
    boneName = "RightHand",
    secondaryBoneName = null,
    colorHex = 0x45e8ff,
    coreHex = 0xffffff,
    radius = 0.22,
    duration = 0.24,
    offsetForward = 0.08,
  }) {
    const safeRadius = Math.min(0.18, Math.max(0.06, Number(radius) || 0.14));
    const slot = this._acquirePoolSlot(this._orbPool);
    slot.core.material.color.setHex(coreHex);
    slot.core.material.opacity = 0.72;
    slot.outer.material.color.setHex(colorHex);
    slot.outer.material.opacity = 0.36;
    const lightSlot = this._acquireLight(colorHex, 2.2, 4.5);

    return this._track(owner, {
      type: "charging_orb",
      poolSlot: slot,
      lightSlot,
      baseRadius: safeRadius,
      colorHex,
      coreHex,
      boneName,
      secondaryBoneName,
      offsetForward,
      duration,
    });
  }

  spawnEnergyBeam({
    owner,
    boneName = "RightHand",
    secondaryBoneName = null,
    target = null,
    colorHex = 0x45e8ff,
    coreHex = 0xffffff,
    radius = 0.28,
    length = 12.0,
    duration = 0.42,
    ringCount = 5,
    groundDustRings = false,
  }) {
    const slot = this._acquirePoolSlot(this._beamPool);
    slot.coreMat.color.setHex(coreHex);
    slot.outerMat.color.setHex(colorHex);
    slot.muzzle.material.color.setHex(colorHex);

    const activeRingCount = Math.min(ringCount, slot.rings.length);
    for (let i = 0; i < slot.rings.length; i++) {
      const rm = slot.rings[i];
      rm.visible = i < activeRingCount;
      if (rm.visible) rm.material.color.setHex(i % 2 === 0 ? coreHex : colorHex);
    }
    for (let d = 0; d < slot.dustRings.length; d++) {
      const dm = slot.dustRings[d];
      dm.visible = !!groundDustRings;
      if (dm.visible) dm.material.color.setHex(colorHex);
    }

    const lightSlot = this._acquireLight(colorHex, 3.4, 8.5);
    return this._track(owner, {
      type: "energy_beam",
      poolSlot: slot,
      lightSlot,
      beamRadius: radius,
      activeRingCount,
      groundDustRings,
      boneName,
      secondaryBoneName,
      target,
      length,
      duration,
    });
  }

  spawnRubberArmStretch({
    owner,
    target = null,
    maxReach = 7.2,
    fistRadius = 0.20,
    armRadius = 0.085,
    isHaki = false,
    isRedHawk = false,
    extendDur = 0.12,
    holdDur = 0.08,
    retractDur = 0.18,
  }) {
    const slot = this._acquirePoolSlot(this._rubberPool);
    slot.armMat.color.setHex(isHaki ? 0x1a1822 : 0xf0b286);
    slot.armMat.metalness = isHaki ? 0.65 : 0.08;
    slot.armMat.roughness = isHaki ? 0.25 : 0.62;
    slot.armMat.emissive.setHex(isRedHawk ? 0xff4018 : isHaki ? 0x260612 : 0x000000);
    slot.armMat.emissiveIntensity = isRedHawk ? 1.2 : isHaki ? 0.65 : 0;

    slot.fistMat.color.setHex(isHaki ? 0x16141d : 0xf0b286);
    slot.fistMat.metalness = isHaki ? 0.72 : 0.08;
    slot.fistMat.roughness = isHaki ? 0.22 : 0.62;
    slot.fistMat.emissive.setHex(isRedHawk ? 0xff4b1e : isHaki ? 0x8c122e : 0x000000);
    slot.fistMat.emissiveIntensity = isRedHawk ? 1.45 : isHaki ? 0.85 : 0;
    slot.fistMesh.scale.setScalar(fistRadius);

    const windColor = isRedHawk ? 0xff8028 : isHaki ? 0xff2c52 : 0xf2f8ff;
    for (let w = 0; w < slot.windRings.length; w++) {
      const wr = slot.windRings[w];
      wr.material.color.setHex(windColor);
      wr.material.opacity = 0.85;
      wr.scale.setScalar(fistRadius * (1.25 + w * 0.22));
    }
    slot.shockRing.material.color.setHex(isRedHawk ? 0xff6222 : isHaki ? 0xff2a4c : 0xffffff);
    slot.shockRing.material.opacity = 0;
    slot.shockRing.scale.setScalar(fistRadius * 1.6);
    slot.groundCrack.visible = !!isHaki;
    slot.groundCrack.material.opacity = 0;
    slot.groundCrack.scale.setScalar(1.4);

    return this._track(owner, {
      type: "rubber_stretch",
      poolSlot: slot,
      armRadius,
      fistRadius,
      isHaki,
      target,
      maxReach,
      extendDur,
      holdDur,
      retractDur,
      duration: extendDur + holdDur + retractDur + 0.06,
      shockTriggered: false,
    });
  }

  spawnGatlingBarrage({ owner, target = null, streakCount = 16, duration = 1.4, maxReach = 6.4 }) {
    const desc = this._acquirePoolSlot(this._gatlingDescriptors);
    const activeCount = Math.min(streakCount, desc.streaks.length);
    for (let i = 0; i < activeCount; i++) {
      const st = desc.streaks[i];
      st.delay = (i / activeCount) * (duration * 0.78);
      st.reach = maxReach * (0.82 + ((i * 0.37) % 0.25));
    }
    return this._track(owner, {
      type: "gatling_barrage",
      descSlot: desc,
      streakCount: activeCount,
      target,
      duration,
    });
  }

  spawnThrusterFlames({ owner, boneNames = ["LeftHand", "RightHand", "LeftFoot", "RightFoot"], duration = 0.65 }) {
    const slot = this._acquirePoolSlot(this._thrusterPool);
    for (let i = 0; i < slot.plumes.length; i++) {
      const p = slot.plumes[i];
      if (i < boneNames.length) {
        p.boneName = boneNames[i];
        p.mesh.visible = true;
      } else {
        p.mesh.visible = false;
      }
    }
    return this._track(owner, { type: "thruster_plumes", poolSlot: slot, plumeCount: Math.min(boneNames.length, 4), duration });
  }

  spawnShoulderMissiles({ owner, target = null, count = 5, flightDuration = 0.52 }) {
    const slot = this._acquirePoolSlot(this._missilePool);
    const activeCount = Math.min(count, slot.bodies.length);
    const originL = getFighterBoneWorldPos(owner, "LeftShoulder", this._vStart, 1.48);
    const originR = getFighterBoneWorldPos(owner, "RightShoulder", this._vMid, 1.48);
    const fwd = owner.getForward ? owner.getForward() : _DEFAULT_FWD;
    if (target) {
      this._vTarget.set(target.pos.x, target.pos.y + 1.05, target.pos.z);
    } else {
      this._vTarget.copy(originL).addScaledVector(fwd, 7.0);
    }
    const cosY = Math.cos(owner.yaw || 0);
    const sinY = Math.sin(owner.yaw || 0);

    for (let i = 0; i < slot.bodies.length; i++) {
      const b = slot.bodies[i];
      if (i >= activeCount) {
        b.mesh.visible = false;
        continue;
      }
      const src = i % 2 === 0 ? originR : originL;
      b.start.set(src.x, src.y + 0.22, src.z);
      const sideSign = i % 2 === 0 ? 1 : -1;
      const spreadX = cosY * sideSign * (1.2 + i * 0.45);
      const spreadZ = -sinY * sideSign * (1.2 + i * 0.45);
      b.ctrl.set(
        (b.start.x + this._vTarget.x) * 0.5 + spreadX,
        Math.max(b.start.y, this._vTarget.y) + 1.65 + (i % 3) * 0.45,
        (b.start.z + this._vTarget.z) * 0.5 + spreadZ
      );
      b.end.copy(this._vTarget);
      b.prevPos.copy(b.start);
      b.delay = i * 0.06;
      b.mesh.visible = false;
      for (let t = 0; t < b.trail.length; t++) {
        b.trail[t].age = -99;
      }
    }

    return this._track(owner, {
      type: "bezier_missiles",
      poolSlot: slot,
      missileCount: activeCount,
      flightDuration,
      duration: flightDuration + activeCount * 0.06 + 0.12,
    });
  }

  spawnGearSecondSteam({ owner, duration = 6.0 }) {
    if (owner?.model) {
      owner.model.traverse?.((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m?.color) continue;
          if (!m.userData.__origTintColor) {
            m.userData.__origTintColor = m.color.clone();
            m.userData.__origTintEmissive = m.emissive ? m.emissive.clone() : null;
            m.userData.__origTintEmissiveInt = m.emissiveIntensity ?? 0;
          }
          m.color.lerp(_STEAM_TINT_COLOR, 0.38);
          if (m.emissive) {
            m.emissive.setHex(0x881a1a);
            m.emissiveIntensity = 0.25;
          }
        }
      });
    }
    const desc = this._acquirePoolSlot(this._steamDescriptors);
    return this._track(owner, { type: "gear2_steam", descSlot: desc, duration, restoreTint: true });
  }

  spawnAttachedRasengan({ owner, boneName = "RightHand", duration = 0.65 }) {
    const slot = this._acquirePoolSlot(this._rasenganPool);
    const lightSlot = this._acquireLight(0x4ae6ff, 2.5, 4.0);
    return this._track(owner, { type: "rasengan_hand", poolSlot: slot, lightSlot, boneName, duration });
  }

  spawnShadowClones({ owner, target = null, count = 3, duration = 0.55 }) {
    const slot = this._acquirePoolSlot(this._clonePool);
    const baseFwd = owner.getForward ? owner.getForward() : _DEFAULT_FWD;
    if (target) {
      this._vTarget.copy(target.pos);
    } else {
      this._vTarget.copy(owner.pos).addScaledVector(baseFwd, 3.8);
    }
    const angles = [-0.95, 0.95, 3.05];
    const activeCount = Math.min(count, 3);

    for (let i = 0; i < slot.clones.length; i++) {
      const cl = slot.clones[i];
      const vis = i < activeCount;
      cl.smoke.visible = vis;
      cl.cloneMesh.visible = vis;
      if (!vis) continue;
      const ang = (owner.yaw || 0) + angles[i];
      cl.start.set(
        this._vTarget.x - Math.sin(ang) * 2.8,
        owner.pos.y,
        this._vTarget.z - Math.cos(ang) * 2.8
      );
      cl.smoke.position.set(cl.start.x, cl.start.y + 1.0, cl.start.z);
      cl.smoke.scale.setScalar(0.55);
      cl.smoke.material.opacity = 0.88;
      cl.cloneMesh.position.copy(cl.start);
      cl.cloneMesh.rotation.y = Math.atan2(this._vTarget.x - cl.start.x, this._vTarget.z - cl.start.z);
      cl.target = target;
    }
    return this._track(owner, { type: "shadow_clones", poolSlot: slot, cloneCount: activeCount, duration });
  }

  spawnWebZipLine({ owner, target, boneName = "RightHand", duration = 0.36 }) {
    const slot = this._acquirePoolSlot(this._webLinePool);
    return this._track(owner, { type: "web_line", poolSlot: slot, boneName, target, duration });
  }

  spawnWebSnareOverlay({ owner, victim, duration = 2.8 }) {
    const slot = this._acquirePoolSlot(this._webSnarePool);
    return this._track(owner, { type: "web_snare", poolSlot: slot, victim, victimId: victim?.id, duration });
  }

  spawnRubberBandStormUlt({ owner, target = null, duration = 1.75 }) {
    const desc = this._acquirePoolSlot(this._stormDescriptors);
    return this._track(owner, {
      type: "rubber_band_storm",
      descSlot: desc,
      target,
      duration,
    });
  }

  spawnInstantFlash({ owner, pos, colorHex = 0xffe066, duration = 0.24 }) {
    const slot = this._acquirePoolSlot(this._flashPool);
    slot.group.position.set(pos.x, (pos.y || 0) + 1.15, pos.z);
    slot.group.scale.setScalar(0.5);
    slot.sphere.material.color.setHex(colorHex);
    slot.sphere.material.opacity = 0.92;
    slot.ring.material.opacity = 0.85;
    return this._track(owner, { type: "instant_flash", poolSlot: slot, duration });
  }

  spawnSignatureProjectile({ uid, owner, pos, dir, abilityId }) {
    const slot = this._acquirePoolSlot(this._projPool);
    slot.group.position.set(pos.x, pos.y, pos.z);
    slot.group.rotation.y = dir ? Math.atan2(dir.x, dir.z) : 0;
    slot.kiGroup.visible = abilityId === "ki_barrage";
    slot.webGroup.visible = abilityId === "web_snare";
    slot.axeGroup.visible = abilityId === "leviathan_throw";
    slot.shuGroup.visible = abilityId !== "ki_barrage" && abilityId !== "web_snare" && abilityId !== "leviathan_throw";
    return this._track(owner, { id: uid, type: "proj_custom", poolSlot: slot, abilityId, duration: 2.8 });
  }

  updateSignatureProjectile(uid, pos, returning = false) {
    const ent = this.activeEffects.get(uid);
    if (!ent?.poolSlot?.group || !pos) return;
    ent.poolSlot.group.position.set(pos.x, pos.y, pos.z);
    if (ent.abilityId === "rasenshuriken") {
      ent.poolSlot.group.rotation.y += 0.35;
    } else if (ent.abilityId === "leviathan_throw" && ent.poolSlot.axeSpin) {
      ent.poolSlot.axeSpin.rotation.x += returning ? 0.56 : -0.56;
    }
  }

  removeEffect(uid) {
    const ent = this.activeEffects.get(uid);
    if (ent) this._releaseEntry(uid, ent);
  }

  update(dt, camera = null) {
    this._sparkCursor = 0;
    this._puffCursor = 0;
    this._rArmCursor = 0;
    this._rSphCursor = 0;
    this._rRingCursor = 0;
    this._expiredIds.length = 0;

    for (const [id, ent] of this.activeEffects.entries()) {
      ent.age += dt;
      if (ent.age >= ent.duration || ent.owner?.health?.isDead()) {
        this._expiredIds.push(id);
        continue;
      }
      const owner = ent.owner;
      const fwd = owner.getForward ? owner.getForward() : _DEFAULT_FWD;

      if (ent.type === "charging_orb") {
        const slot = ent.poolSlot;
        getFighterBoneWorldPos(owner, ent.boneName, this._vStart, 1.25);
        if (ent.secondaryBoneName) {
          getFighterBoneWorldPos(owner, ent.secondaryBoneName, this._vEnd, 1.25);
          this._vStart.lerp(this._vEnd, 0.5);
        }
        this._vStart.addScaledVector(fwd, ent.offsetForward || 0);
        slot.group.position.copy(this._vStart);
        if (ent.lightSlot) ent.lightSlot.light.position.copy(this._vStart);
        const p = ent.baseRadius * (0.7 + (ent.age / ent.duration) * 0.8 + Math.sin(ent.age * 36) * 0.14);
        slot.core.scale.setScalar(p * 0.55);
        slot.outer.scale.setScalar(p * 1.18);

        for (let i = 0; i < 8; i++) {
          const spd = 6 + i * 0.6;
          const ang = (i / 8) * Math.PI * 2 + ent.age * spd;
          const rad = ent.baseRadius * 2.4 * Math.max(0.25, 1 - ent.age / ent.duration);
          _SCRATCH_V1.set(
            this._vStart.x + Math.cos(ang) * rad,
            this._vStart.y + Math.sin(ang * 1.3) * rad * 0.65,
            this._vStart.z + Math.sin(ang) * rad
          );
          const sparkRad = 0.024 + Math.min(0.022, ent.baseRadius * 0.09);
          this._sparkCursor = this._pushSphereInstance(
            this._instSparks,
            this._sparkCursor,
            _SCRATCH_V1,
            sparkRad,
            i % 2 === 0 ? ent.coreHex : ent.colorHex
          );
        }
      } else if (ent.type === "energy_beam") {
        const slot = ent.poolSlot;
        getFighterBoneWorldPos(owner, ent.boneName, this._vStart, 1.25);
        if (ent.secondaryBoneName) {
          getFighterBoneWorldPos(owner, ent.secondaryBoneName, this._vMid, 1.25);
          this._vStart.lerp(this._vMid, 0.5);
        }
        if (ent.target && !ent.target.health?.isDead()) {
          this._vDir.set(ent.target.pos.x - this._vStart.x, ent.target.pos.y + 1.05 - this._vStart.y, ent.target.pos.z - this._vStart.z).normalize();
        } else {
          this._vDir.copy(fwd).normalize();
        }
        if (ent.boneName === "Chest") {
          this._vStart.addScaledVector(this._vDir, 0.26);
          this._vStart.y -= 0.08;
        }
        this._vEnd.copy(this._vStart).addScaledVector(this._vDir, ent.length);
        const t = ent.age / ent.duration;
        const pulse = (t > 0.72 ? (1 - t) / 0.28 : 1.0) * (1.0 + Math.sin(ent.age * 42) * 0.10);
        const rBase = ent.beamRadius;
        this._orientCylinderBetween(slot.coreCyl, this._vStart, this._vEnd, rBase * 0.22 * pulse, rBase * 0.22 * pulse);
        this._orientCylinderBetween(slot.outerCyl, this._vStart, this._vEnd, rBase * 0.58 * pulse * 1.05, rBase * 0.58 * pulse * 1.05);
        slot.muzzle.position.copy(this._vStart);
        slot.muzzle.scale.setScalar(rBase * 0.24 * pulse);
        if (ent.lightSlot) {
          ent.lightSlot.light.position.copy(this._vStart).addScaledVector(this._vDir, 2.0);
        }
        slot.coreMat.opacity = Math.min(0.76, pulse * 0.76);
        slot.outerMat.opacity = Math.min(0.28, pulse * 0.26);
        for (let r = 0; r < ent.activeRingCount; r++) {
          const frac = (ent.age * 2.8 + r / ent.activeRingCount) % 1;
          slot.rings[r].position.copy(this._vStart).lerp(this._vEnd, frac);
          slot.rings[r].quaternion.setFromUnitVectors(_AXIS_Z, this._vDir);
          slot.rings[r].scale.setScalar(rBase * 0.92 * pulse * (0.9 + frac * 0.5));
        }
        if (ent.groundDustRings) {
          for (let d = 0; d < slot.dustRings.length; d++) {
            const frac = (ent.age * 2.2 + d / slot.dustRings.length) % 1;
            slot.dustRings[d].position.set(
              THREE.MathUtils.lerp(this._vStart.x, this._vEnd.x, frac),
              owner.pos.y + 0.08,
              THREE.MathUtils.lerp(this._vStart.z, this._vEnd.z, frac)
            );
            slot.dustRings[d].scale.setScalar(0.8 + frac * 2.2);
          }
        }
      } else if (ent.type === "rubber_stretch") {
        const slot = ent.poolSlot;
        getFighterBoneWorldPos(owner, "RightUpperArm", this._vStart, 1.32);
        if (ent.target && !ent.target.health?.isDead()) {
          this._vDir.set(ent.target.pos.x - this._vStart.x, ent.target.pos.y + 1.05 - this._vStart.y, ent.target.pos.z - this._vStart.z);
          const dist = Math.min(ent.maxReach, Math.max(1.8, this._vDir.length()));
          this._vDir.normalize();
          this._currentReach = dist;
        } else {
          this._vDir.copy(fwd).normalize();
          this._currentReach = ent.maxReach;
        }
        const t1 = ent.extendDur;
        const t2 = t1 + ent.holdDur;
        const t3 = t2 + ent.retractDur;
        let reachFrac = 0.08;
        if (ent.age < t1) {
          const k = ent.age / t1;
          reachFrac = 0.1 + 0.9 * (1 - Math.pow(1 - k, 3));
        } else if (ent.age < t2) {
          reachFrac = 1.0;
          if (!ent.shockTriggered) {
            ent.shockTriggered = true;
            slot.shockRing.material.opacity = 0.92;
            if (ent.isHaki) slot.groundCrack.material.opacity = 0.88;
          }
        } else if (ent.age < t3) {
          const k = (ent.age - t2) / ent.retractDur;
          reachFrac = Math.max(0.05, (1 - k) + Math.sin(k * Math.PI * 3.0) * 0.14 * Math.exp(-k * 2.5));
        }
        this._vEnd.copy(this._vStart).addScaledVector(this._vDir, Math.max(0.35, (this._currentReach || ent.maxReach) * reachFrac));
        this._orientCylinderBetween(slot.armMesh, this._vStart, this._vEnd, ent.armRadius, ent.armRadius);
        slot.fistMesh.position.copy(this._vEnd);
        for (let r = 0; r < slot.windRings.length; r++) {
          const rf = 0.35 + (r / slot.windRings.length) * 0.55;
          slot.windRings[r].position.copy(this._vStart).lerp(this._vEnd, rf);
          slot.windRings[r].quaternion.setFromUnitVectors(_AXIS_Z, this._vDir);
        }
        if (ent.shockTriggered) {
          slot.shockRing.position.copy(this._vEnd);
          slot.shockRing.quaternion.setFromUnitVectors(_AXIS_Z, this._vDir);
          slot.shockRing.scale.addScalar(dt * 8.5 * ent.fistRadius);
          slot.shockRing.material.opacity = Math.max(0, slot.shockRing.material.opacity - dt * 4.2);
          if (ent.isHaki) {
            slot.groundCrack.position.set(this._vEnd.x, owner.pos.y + 0.08, this._vEnd.z);
            slot.groundCrack.scale.addScalar(dt * 4.5);
            slot.groundCrack.material.opacity = Math.max(0, slot.groundCrack.material.opacity - dt * 2.4);
          }
        }
      } else if (ent.type === "gatling_barrage") {
        const aimBase = _SCRATCH_V1.copy(fwd);
        if (ent.target && !ent.target.health?.isDead()) {
          aimBase.set(ent.target.pos.x - owner.pos.x, 0.06, ent.target.pos.z - owner.pos.z).normalize();
        }
        const rightVec = _SCRATCH_V2.set(aimBase.z, 0, -aimBase.x);
        const streaks = ent.descSlot.streaks;
        for (let i = 0; i < ent.streakCount; i++) {
          const s = streaks[i];
          const localAge = ent.age - s.delay;
          if (localAge < 0 || localAge > s.life) continue;
          getFighterBoneWorldPos(owner, s.side, this._vStart, 1.3);
          this._vDir.copy(aimBase).addScaledVector(rightVec, s.yawSpread);
          this._vDir.y += s.pitchSpread;
          this._vDir.normalize();
          const p = localAge / s.life;
          const ext = Math.sin(p * Math.PI);
          this._vEnd.copy(this._vStart).addScaledVector(this._vDir, Math.max(0.4, s.reach * ext));

          this._rArmCursor = this._pushCylinderInstance(this._instRubberArms, this._rArmCursor, this._vStart, this._vEnd, 1.0, s.armHex);
          this._rSphCursor = this._pushSphereInstance(this._instRubberSpheres, this._rSphCursor, this._vEnd, 0.145, s.fistHex);
          this._rRingCursor = this._pushRingInstance(this._instRubberRings, this._rRingCursor, this._vEnd, this._vDir, (0.6 + p * 1.4) * 0.85, 0xffffff);
        }
      } else if (ent.type === "thruster_plumes") {
        const fl = 0.88 + Math.sin(ent.age * 55) * 0.24;
        const plumes = ent.poolSlot.plumes;
        for (let i = 0; i < ent.plumeCount; i++) {
          const p = plumes[i];
          getFighterBoneWorldPos(owner, p.boneName, this._vStart, 1.1);
          p.mesh.position.copy(this._vStart);
          p.mesh.rotation.y = owner.yaw || 0;
          p.mesh.scale.set(1, 1, fl);
        }
      } else if (ent.type === "bezier_missiles") {
        const bodies = ent.poolSlot.bodies;
        for (let i = 0; i < ent.missileCount; i++) {
          const m = bodies[i];
          const lt = ent.age - m.delay;
          if (lt < 0 || lt > ent.flightDuration) {
            m.mesh.visible = false;
          } else {
            m.mesh.visible = true;
            const u = lt / ent.flightDuration;
            const inv = 1 - u;
            this._vEnd.set(
              inv * inv * m.start.x + 2 * inv * u * m.ctrl.x + u * u * m.end.x,
              inv * inv * m.start.y + 2 * inv * u * m.ctrl.y + u * u * m.end.y,
              inv * inv * m.start.z + 2 * inv * u * m.ctrl.z + u * u * m.end.z
            );
            this._vDir.subVectors(this._vEnd, m.prevPos);
            if (this._vDir.lengthSq() > 1e-6) {
              this._vDir.normalize();
              m.mesh.quaternion.setFromUnitVectors(_AXIS_NEG_Z, this._vDir);
            }
            m.mesh.position.copy(this._vEnd);
            m.prevPos.copy(this._vEnd);
            const tr = m.trail[Math.floor(u * 12) % m.trail.length];
            if (tr) {
              tr.pos.copy(this._vEnd);
              tr.age = 0;
            }
          }
          for (let t = 0; t < m.trail.length; t++) {
            const tr = m.trail[t];
            if (tr.age < 0) continue;
            tr.age += dt;
            if (tr.age >= 0.25) {
              tr.age = -99;
              continue;
            }
            this._puffCursor = this._pushSphereInstance(this._instPuffs, this._puffCursor, tr.pos, 0.055 + tr.age * 0.16, 0xecf3ff);
          }
        }
      } else if (ent.type === "gear2_steam") {
        getFighterBoneWorldPos(owner, "Chest", this._vStart, 1.25);
        const puffs = ent.descSlot.puffs;
        for (let i = 0; i < puffs.length; i++) {
          const pf = puffs[i];
          const cycle = (ent.age * 1.6 + pf.phase) % 1.0;
          _SCRATCH_V1.set(
            this._vStart.x + Math.cos(pf.angle + ent.age * 2) * pf.r,
            this._vStart.y - 0.1 + cycle * 1.15,
            this._vStart.z + Math.sin(pf.angle + ent.age * 2) * pf.r
          );
          this._puffCursor = this._pushSphereInstance(this._instPuffs, this._puffCursor, _SCRATCH_V1, 0.048 + cycle * 0.09, 0xf4f8ff);
        }
      } else if (ent.type === "rasengan_hand") {
        const slot = ent.poolSlot;
        getFighterBoneWorldPos(owner, ent.boneName, this._vStart, 1.15);
        slot.group.position.copy(this._vStart).addScaledVector(fwd, 0.12);
        if (ent.lightSlot) ent.lightSlot.light.position.copy(slot.group.position);
        slot.shell.rotation.y += dt * 18;
        for (let r = 0; r < slot.rings.length; r++) {
          slot.rings[r].rotation.x += dt * (20 + r * 4);
          slot.rings[r].rotation.y += dt * (15 + r * 3);
        }
      } else if (ent.type === "shadow_clones") {
        const u = Math.min(1, ent.age / ent.duration);
        const clones = ent.poolSlot.clones;
        for (let i = 0; i < ent.cloneCount; i++) {
          const cl = clones[i];
          cl.smoke.scale.setScalar(0.55 * (1 + u * 1.6));
          cl.smoke.material.opacity = Math.max(0, (1 - u * 2.2) * 0.82);
          const endPos = cl.target ? cl.target.pos : cl.start;
          cl.cloneMesh.position.lerpVectors(cl.start, endPos, Math.min(1, u * 1.25));
        }
      } else if (ent.type === "web_line") {
        getFighterBoneWorldPos(owner, ent.boneName, this._vStart, 1.22);
        getFighterBoneWorldPos(ent.target, "Chest", this._vEnd, 1.15);
        this._orientCylinderBetween(ent.poolSlot.cyl, this._vStart, this._vEnd, 1, 1);
      } else if (ent.type === "web_snare" && ent.victim) {
        ent.poolSlot.group.position.set(ent.victim.pos.x, ent.victim.pos.y, ent.victim.pos.z);
        const rings = ent.poolSlot.rings;
        for (let r = 0; r < rings.length; r++) rings[r].rotation.z += dt * 1.2;
      } else if (ent.type === "instant_flash") {
        const u = ent.age / ent.duration;
        const slot = ent.poolSlot;
        slot.group.scale.setScalar(0.5 + u * 2.4);
        slot.sphere.material.opacity = (1 - u) * 0.92;
        slot.ring.material.opacity = (1 - u) * 0.85;
      } else if (ent.type === "rubber_band_storm") {
        getFighterBoneWorldPos(owner, "RightUpperArm", this._vStart, 1.32);
        getFighterBoneWorldPos(owner, "LeftUpperArm", this._vMid, 1.32);
        if (ent.target && !ent.target.health?.isDead()) {
          _SCRATCH_V1.set(ent.target.pos.x, ent.target.pos.y + 1.05, ent.target.pos.z);
        } else {
          _SCRATCH_V1.copy(this._vStart).addScaledVector(fwd, 5.0);
        }
        const directHands = ent.descSlot.directHands;
        for (let i = 0; i < directHands.length; i++) {
          const d = directHands[i];
          const p = (ent.age * d.rate + d.phaseOff) % 1.0;
          const origin = d.side === "L" ? this._vMid : this._vStart;
          this._vDir.subVectors(_SCRATCH_V1, origin).normalize();
          _SCRATCH_V2.set(this._vDir.z, 0, -this._vDir.x);
          this._vDir.addScaledVector(_SCRATCH_V2, d.spreadX);
          this._vDir.y += d.spreadY;
          this._vDir.normalize();
          const distToTgt = origin.distanceTo(_SCRATCH_V1);
          const ext = p < 0.45 ? 1 - Math.pow(1 - p / 0.45, 3) : Math.max(0.08, 1 - (p - 0.45) / 0.55);
          this._vEnd.copy(origin).addScaledVector(this._vDir, Math.max(0.4, (distToTgt + 0.55) * ext));

          this._rArmCursor = this._pushCylinderInstance(this._instRubberArms, this._rArmCursor, origin, this._vEnd, 1.0, d.armHex);
          this._rSphCursor = this._pushSphereInstance(this._instRubberSpheres, this._rSphCursor, this._vEnd, 0.165, d.fistHex);
          if (p > 0.38 && p < 0.65) {
            const rp = (p - 0.38) / 0.27;
            this._rRingCursor = this._pushRingInstance(this._instRubberRings, this._rRingCursor, this._vEnd, this._vDir, (0.6 + rp * 1.4) * 0.95, d.ringHex);
          }
        }

        // B. 360-degree omnidirectional bent elastic rubber-band hands (batched in same InstancedMeshes!)
        _SCRATCH_V2.copy(this._vStart).lerp(this._vMid, 0.5); // shoulderCenter
        const omniHands = ent.descSlot.omniHands;
        for (let i = 0; i < omniHands.length; i++) {
          const o = omniHands[i];
          const p = (ent.age * o.rate + o.phaseOff) % 1.0;
          _SCRATCH_V3.set(
            _SCRATCH_V1.x + Math.cos(o.azim + ent.age * 0.65) * o.radius,
            Math.max(0.45, _SCRATCH_V1.y + o.elev),
            _SCRATCH_V1.z + Math.sin(o.azim + ent.age * 0.65) * o.radius
          );
          if (p < 0.35) {
            const k = p / 0.35;
            _SCRATCH_V4.copy(_SCRATCH_V2).lerp(_SCRATCH_V3, 1 - Math.pow(1 - k, 2));
            this._rArmCursor = this._pushCylinderInstance(this._instRubberArms, this._rArmCursor, _SCRATCH_V2, _SCRATCH_V4, 0.96, o.armHex);
            this._rSphCursor = this._pushSphereInstance(this._instRubberSpheres, this._rSphCursor, _SCRATCH_V4, 0.085, o.jointHex);
            this._rSphCursor = this._pushSphereInstance(this._instRubberSpheres, this._rSphCursor, _SCRATCH_V4, 0.195, o.fistHex);
          } else if (p < 0.72) {
            const k = (p - 0.35) / 0.37;
            const strikeK = k < 0.62 ? 1 - Math.pow(1 - k / 0.62, 3) : 1.0 - ((k - 0.62) / 0.38) * 0.25;
            this._rArmCursor = this._pushCylinderInstance(this._instRubberArms, this._rArmCursor, _SCRATCH_V2, _SCRATCH_V3, 0.96, o.armHex);
            this._rSphCursor = this._pushSphereInstance(this._instRubberSpheres, this._rSphCursor, _SCRATCH_V3, 0.085, o.jointHex);
            _SCRATCH_V4.copy(_SCRATCH_V3).lerp(_SCRATCH_V1, Math.min(1.02, strikeK));
            this._rArmCursor = this._pushCylinderInstance(this._instRubberArms, this._rArmCursor, _SCRATCH_V3, _SCRATCH_V4, 1.04, o.armHex);
            this._rSphCursor = this._pushSphereInstance(this._instRubberSpheres, this._rSphCursor, _SCRATCH_V4, 0.195, o.fistHex);
            if (k > 0.45) {
              this._vDir.subVectors(_SCRATCH_V1, _SCRATCH_V3).normalize();
              const hp = (k - 0.45) / 0.55;
              this._rRingCursor = this._pushRingInstance(this._instRubberRings, this._rRingCursor, _SCRATCH_V4, this._vDir, (0.65 + hp * 1.6) * 1.1, o.ringHex);
            }
          } else {
            const k = (p - 0.72) / 0.28;
            _SCRATCH_V4.copy(_SCRATCH_V3).lerp(_SCRATCH_V2, k);
            this._rArmCursor = this._pushCylinderInstance(this._instRubberArms, this._rArmCursor, _SCRATCH_V2, _SCRATCH_V4, 0.96, o.armHex);
            this._rSphCursor = this._pushSphereInstance(this._instRubberSpheres, this._rSphCursor, _SCRATCH_V4, 0.085, o.jointHex);
            this._rSphCursor = this._pushSphereInstance(this._instRubberSpheres, this._rSphCursor, _SCRATCH_V4, 0.195, o.fistHex);
          }
        }
      }
    }

    for (let i = 0; i < this._expiredIds.length; i++) {
      const id = this._expiredIds[i];
      this._releaseEntry(id, this.activeEffects.get(id));
    }

    // Flush active InstancedMesh draw counts (0 when idle = 0 draw calls!)
    this._commitInstanceBatch(this._instSparks, this._sparkCursor);
    this._commitInstanceBatch(this._instPuffs, this._puffCursor);
    this._commitInstanceBatch(this._instRubberArms, this._rArmCursor);
    this._commitInstanceBatch(this._instRubberSpheres, this._rSphCursor);
    this._commitInstanceBatch(this._instRubberRings, this._rRingCursor);
    if (this._ownsFlipbook) {
      this.flipbook?.update?.(dt, camera);
    }
  }

  _commitInstanceBatch(inst, count) {
    inst.count = count;
    if (count > 0) {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    }
  }
}

export const POSE_PRESETS = {
  ironman_repulsor: {
    chestLean: -0.14,
    handFlex: { bone: "RightHand", x: -0.95 },
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "enemy" },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "enemy" },
    ],
  },
  ironman_thruster: {
    hipsPitch: 0.52, // ~30 degrees forward flight pitch
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "sweep_back_right" },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "sweep_back_right" },
      { bone: "LeftUpperArm", childBone: "LeftLowerArm", targetType: "sweep_back_left" },
      { bone: "LeftLowerArm", childBone: "LeftHand", targetType: "sweep_back_left" },
    ],
  },
  ironman_shoulder_open: {
    chestLean: -0.10,
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "flare_right" },
      { bone: "LeftUpperArm", childBone: "LeftLowerArm", targetType: "flare_left" },
    ],
  },
  ironman_unibeam: {
    chestLean: -0.22,
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "flare_right" },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "flare_right" },
      { bone: "LeftUpperArm", childBone: "LeftLowerArm", targetType: "flare_left" },
      { bone: "LeftLowerArm", childBone: "LeftHand", targetType: "flare_left" },
    ],
  },
  luffy_pistol: {
    chestTwist: (t) => (t < 0.15 ? -0.45 : 0.25),
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "back_windup", window: [0, 0.15] },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "back_windup", window: [0, 0.15] },
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "enemy", window: [0.15, 0.65] },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "enemy", window: [0.15, 0.65] },
    ],
  },
  luffy_gatling: {
    mixerTimeScale: 2.2,
    chestTwist: (t) => Math.sin(t * 26) * 0.28,
    gatlingCycle: { freq: 28, amp: 0.9 },
  },
  luffy_ult_gatling: {
    mixerTimeScale: 3.0,
    hipsPitch: 0.14,
    chestTwist: (t) => Math.sin(t * 48) * 0.34,
    gatlingCycle: { freq: 48, amp: 1.15 },
  },
  luffy_gear2_crouch: {
    hipsDrop: 0.26,
    hipsPitch: 0.24,
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "hip_cup_right" },
      { bone: "LeftUpperArm", childBone: "LeftLowerArm", targetType: "hip_cup_left" },
    ],
  },
  luffy_elephant_gun: {
    chestLean: 0.16,
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "overhead", window: [0, 0.36] },
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "enemy", window: [0.36, 1.3] },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "enemy", window: [0.36, 1.3] },
    ],
  },
  goku_kaioken: {
    hipsDrop: 0.14,
    chestLean: -0.22,
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "flare_right" },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "overhead" },
      { bone: "LeftUpperArm", childBone: "LeftLowerArm", targetType: "flare_left" },
      { bone: "LeftLowerArm", childBone: "LeftHand", targetType: "overhead" },
    ],
  },
  goku_ki_volley: {
    chestTwist: (t) => Math.sin(t * 20) * 0.22,
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "enemy" },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "enemy" },
      { bone: "LeftUpperArm", childBone: "LeftLowerArm", targetType: "enemy" },
      { bone: "LeftLowerArm", childBone: "LeftHand", targetType: "enemy" },
    ],
  },
  goku_instant_hit: {
    vanishWindow: [0.0, 0.10],
    chestLean: 0.18,
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "enemy", window: [0.10, 0.5] },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "enemy", window: [0.10, 0.5] },
      { bone: "LeftUpperArm", childBone: "LeftLowerArm", targetType: "back_windup", window: [0.10, 0.5] },
    ],
  },
  goku_kame_charge: {
    hipsDrop: 0.14,
    chestTwist: -0.45,
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "hip_cup_right" },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "hip_cup_right" },
      { bone: "LeftUpperArm", childBone: "LeftLowerArm", targetType: "hip_cup_left" },
      { bone: "LeftLowerArm", childBone: "LeftHand", targetType: "hip_cup_left" },
    ],
  },
  goku_kame_fire: {
    hipsDrop: 0.10,
    chestLean: -0.14,
    handFlex: { bone: "RightHand", x: -0.85 },
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "enemy" },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "enemy" },
      { bone: "LeftUpperArm", childBone: "LeftLowerArm", targetType: "enemy" },
      { bone: "LeftLowerArm", childBone: "LeftHand", targetType: "enemy" },
    ],
  },
  goku_spirit_bomb: {
    hipsDrop: 0.08,
    chestLean: -0.18,
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "overhead" },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "overhead" },
      { bone: "LeftUpperArm", childBone: "LeftLowerArm", targetType: "overhead" },
      { bone: "LeftLowerArm", childBone: "LeftHand", targetType: "overhead" },
    ],
  },
  naruto_rasengan: {
    chestLean: 0.14,
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "enemy" },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "enemy" },
    ],
  },
  naruto_clone_rush: {
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "hip_cup_left" },
      { bone: "LeftUpperArm", childBone: "LeftLowerArm", targetType: "hip_cup_right" },
    ],
  },
  spiderman_webshoot: {
    handFlex: { bone: "RightHand", x: -0.9 },
    aims: [
      { bone: "RightUpperArm", childBone: "RightLowerArm", targetType: "enemy" },
      { bone: "RightLowerArm", childBone: "RightHand", targetType: "enemy" },
    ],
  },
};

/**
 * SpecialPowerEngine
 * Coordinates ProceduralPoseOverlay + SpecialVFXManager + UltimateCameraDirector hooks.
 */
export class SpecialPowerEngine {
  constructor(scene, cameraController = null, audioManager = null, options = {}) {
    this.poses = new ProceduralPoseOverlay();
    this.vfx = new SpecialVFXManager(scene, options);
    this.cam = cameraController;
    this.audio = audioManager;
  }

  interruptFighter(fighter) {
    this.poses.clearFighter(fighter);
    this.vfx.interruptFighter(fighter);
  }

  resetAll() {
    this.poses.clearAll();
    this.vfx.clearAll();
  }

  async prewarm(renderer, scene, camera) {
    await this.vfx.prewarm(renderer, scene, camera);
  }

  update(dt, camera = null) {
    this.vfx.update(dt, camera || this.cam?.camera || null);
  }

  applyPoseAfterMixer(fighter, enemy, dt) {
    this.poses.applyAfterMixer(fighter, enemy, dt);
  }

  handleSignatureEvent(payload, target, coreVfx = null) {
    const { phase, abilityId, caster } = payload || {};
    if (!caster) return;

    if (abilityId === "thruster_dash" && phase === "buff") {
      this.poses.applyPose(caster, POSE_PRESETS.ironman_thruster, 0.56, { target });
      this.vfx.spawnThrusterFlames({ owner: caster, duration: 0.62 });
    } else if (abilityId === "repulsor_blast") {
      if (phase === "charge") {
        this.poses.applyPose(caster, POSE_PRESETS.ironman_repulsor, 0.56, { target });
        this.vfx.spawnChargingOrb({ owner: caster, boneName: "RightHand", colorHex: 0x45e8ff, radius: 0.22, duration: 0.22 });
      } else if (phase === "fire") {
        this.vfx.spawnEnergyBeam({ owner: caster, boneName: "RightHand", target, colorHex: 0x45e8ff, radius: 0.16, length: 14.0, duration: 0.36, ringCount: 4 });
        coreVfx?.spawnRing?.(caster.pos, 0x45e8ff, 2.2, 0.25);
        if (target) coreVfx?.spawnHitBurst?.({ x: target.pos.x, y: 1.15, z: target.pos.z }, 0x45e8ff, 1.4);
      }
    } else if (abilityId === "micro_missiles") {
      if (phase === "missiles") {
        this.poses.applyPose(caster, POSE_PRESETS.ironman_shoulder_open, 0.45, { target });
        this.vfx.spawnShoulderMissiles({ owner: caster, target, count: 5, flightDuration: 0.52 });
      } else if (phase === "missile_hit" && payload.pos) {
        coreVfx?.spawnHitBurst?.(payload.pos, 0xff9e38, 1.4);
        coreVfx?.spawnRing?.(payload.pos, 0x52e8ff, 2.8, 0.28);
      }
    } else if (abilityId === "unibeam") {
      if (phase === "beam_charge") {
        this.poses.applyPose(caster, POSE_PRESETS.ironman_unibeam, (payload.prepTime || 0.5) + (payload.fireDur || 0.68), { target });
        this.vfx.spawnChargingOrb({ owner: caster, boneName: "Chest", colorHex: 0x56f0ff, radius: 0.34, duration: payload.prepTime || 0.50, offsetForward: 0.18 });
      } else if (phase === "beam_fire") {
        this.vfx.spawnEnergyBeam({ owner: caster, boneName: "Chest", target, colorHex: 0x45e8ff, radius: 0.48, length: 18.0, duration: payload.duration || 0.68, ringCount: 7, groundDustRings: true });
        this.cam?.addShake?.(0.42, 0.28);
      }
    } else if (abilityId === "house_party") {
      if (phase === "ultimate_windup") {
        // Hold Unibeam chest-flare pose cleanly across windup + beam blast + impact
        this.poses.applyPose(caster, POSE_PRESETS.ironman_unibeam, 1.35, { target });
        this.vfx.spawnChargingOrb({ owner: caster, boneName: "Chest", colorHex: 0x56f0ff, radius: 0.22, duration: payload.duration || 0.48, offsetForward: 0.24 });
        this.vfx.spawnShoulderMissiles({ owner: caster, target, count: 6, flightDuration: 0.48 });
      } else if (phase === "ultimate_impact") {
        this.vfx.spawnEnergyBeam({ owner: caster, boneName: "Chest", target, colorHex: 0x3ae2ff, coreHex: 0xbef9ff, radius: 0.22, length: 18.0, duration: 0.62, ringCount: 8, groundDustRings: true });
        coreVfx?.spawnHitBurst?.(payload.pos, 0x50ecff, 1.9);
        coreVfx?.spawnRing?.(payload.pos, 0x50ecff, 5.8, 0.42);
      }
    } else if (abilityId === "gear_second" && phase === "buff") {
      this.poses.applyPose(caster, POSE_PRESETS.luffy_gear2_crouch, 0.34, { target });
      this.vfx.spawnGearSecondSteam({ owner: caster, duration: payload.duration || 6.0 });
    } else if (abilityId === "gum_pistol") {
      if (phase === "windup") {
        this.poses.applyPose(caster, POSE_PRESETS.luffy_pistol, 0.52, { target });
        this.vfx.spawnRubberArmStretch({ owner: caster, target, maxReach: 7.4, fistRadius: 0.20, extendDur: 0.12, holdDur: 0.08, retractDur: 0.18 });
      }
    } else if (abilityId === "red_hawk" && phase === "burst_start") {
      this.poses.applyPose(caster, POSE_PRESETS.luffy_pistol, 0.48, { target });
      this.vfx.spawnRubberArmStretch({ owner: caster, target, maxReach: 4.5, fistRadius: 0.26, isHaki: true, isRedHawk: true, extendDur: 0.12, holdDur: 0.08, retractDur: 0.18 });
    } else if (abilityId === "jet_gatling" && phase === "gatling") {
      this.poses.applyPose(caster, POSE_PRESETS.luffy_gatling, payload.duration || 1.4, { target });
      this.vfx.spawnGatlingBarrage({ owner: caster, target, streakCount: 16, duration: payload.duration || 1.4, maxReach: 6.4 });
    } else if (abilityId === "bajrang_gun") {
      if (phase === "ultimate_windup") {
        this.poses.applyPose(caster, POSE_PRESETS.luffy_gear2_crouch, payload.duration || 0.22, { target });
        coreVfx?.spawnRing?.(caster.pos, 0xff4262, 3.2, 0.28);
      } else if (phase === "luffy_storm_start") {
        const dur = payload.duration || 1.68;
        this.poses.applyPose(caster, POSE_PRESETS.luffy_ult_gatling, dur, { target });
        this.vfx.spawnRubberBandStormUlt({ owner: caster, target, duration: dur + 0.12 });
      } else if (phase === "luffy_storm_tick" && payload.pos) {
        coreVfx?.spawnHitBurst?.(payload.pos, payload.tickIndex % 2 === 0 ? 0xff4262 : 0xffd24a, 0.95);
        this.cam?.addShake?.(0.06, 0.05);
      } else if (phase === "ultimate_impact") {
        // Massive Armament Haki finisher fist punches forward from right side into enemy
        this.poses.applyPose(caster, POSE_PRESETS.luffy_pistol, 0.46, { target });
        this.vfx.spawnRubberArmStretch({ owner: caster, target, maxReach: 7.5, fistRadius: 0.60, armRadius: 0.24, isHaki: true, isRedHawk: true, extendDur: 0.10, holdDur: 0.18, retractDur: 0.20 });
        coreVfx?.spawnHitBurst?.(payload.pos, 0xff2848, 2.5);
        coreVfx?.spawnRing?.(payload.pos, 0xffd24a, 7.6, 0.46);
        this.cam?.addShake?.(0.48, 0.34);
      }
    } else if (abilityId === "ki_barrage") {
      if (phase === "volley") {
        if (!caster.actions?.Ki_Barrage) {
          this.poses.applyPose(caster, POSE_PRESETS.goku_ki_volley, payload.duration || 0.55, { target });
        }
      } else if (phase === "proj_launch") {
        this.vfx.spawnSignatureProjectile({ uid: payload.uid, owner: caster, pos: payload.pos, dir: payload.dir, abilityId });
      }
    } else if (abilityId === "dragon_fist") {
      if (phase === "instant_vanish") {
        if (!caster.actions?.Dragon_Fist) {
          this.poses.applyPose(caster, POSE_PRESETS.goku_instant_hit, 0.42, { target });
        }
        this.vfx.spawnInstantFlash({ owner: caster, pos: caster.pos, colorHex: 0xffe066 });
      } else if (phase === "instant_appear") {
        this.vfx.spawnInstantFlash({ owner: caster, pos: payload.pos || caster.pos, colorHex: 0xffffff });
        coreVfx?.spawnRing?.(payload.pos || caster.pos, 0xffd24a, 3.4, 0.32);
      }
    } else if (abilityId === "kamehameha") {
      if (phase === "beam_charge") {
        if (!caster.actions?.Kamehameha) {
          this.poses.applyPose(caster, POSE_PRESETS.goku_kame_charge, payload.prepTime || 0.60, { target });
        }
        this.vfx.spawnChargingOrb({ owner: caster, boneName: "RightHand", secondaryBoneName: "LeftHand", colorHex: 0x3ad8ff, radius: 0.26, duration: payload.prepTime || 0.60, offsetForward: 0.06 });
        this.vfx.flipbook?.spawnMagicSigil?.(caster.pos, 0x3ad8ff, 2.2, payload.prepTime || 0.55, true);
      } else if (phase === "beam_fire") {
        if (!caster.actions?.Kamehameha) {
          this.poses.applyPose(caster, POSE_PRESETS.goku_kame_fire, payload.duration || 0.68, { target });
        }
        this.vfx.spawnEnergyBeam({ owner: caster, boneName: "RightHand", secondaryBoneName: "LeftHand", target, colorHex: 0x2ca8ff, radius: 0.46, length: 18.0, duration: payload.duration || 0.68, ringCount: 7, groundDustRings: true });
        this.vfx.flipbook?.spawnImpactFlash?.({ x: caster.pos.x, y: caster.pos.y + 1.25, z: caster.pos.z }, 0x62f4ff, 1.35, 0.30);
        this.cam?.addShake?.(0.44, 0.30);
      }
    } else if (abilityId === "spirit_bomb") {
      if (phase === "ultimate_windup") {
        if (!caster.actions?.Spirit_Bomb) {
          this.poses.applyPose(caster, POSE_PRESETS.goku_spirit_bomb, payload.duration || 0.56, { target });
        }
        this.vfx.spawnChargingOrb({ owner: caster, boneName: "RightHand", secondaryBoneName: "LeftHand", colorHex: 0x58e8ff, radius: 0.32, duration: payload.duration || 0.56, offsetForward: 0.22 });
        this.vfx.flipbook?.spawnMagicSigil?.(caster.pos, 0x58e8ff, 2.8, payload.duration || 0.56, true);
      } else if (phase === "ultimate_impact") {
        if (!caster.actions?.Spirit_Bomb) {
          this.poses.applyPose(caster, POSE_PRESETS.goku_kame_fire, 0.62, { target });
        }
        this.vfx.spawnEnergyBeam({ owner: caster, boneName: "RightHand", secondaryBoneName: "LeftHand", target, colorHex: 0x4ae6ff, radius: 0.24, length: 18.0, duration: 0.56, ringCount: 7, groundDustRings: true });
        coreVfx?.spawnHitBurst?.(payload.pos, 0x58e8ff, 2.0);
        coreVfx?.spawnRing?.(payload.pos, 0x58e8ff, 6.2, 0.44);
        this.vfx.flipbook?.spawnFlameBurst?.(payload.pos, 0x58e8ff, 2.0, 0.42);
      }
    } else if (abilityId === "rasengan_dash") {
      if (phase === "dash_start") {
        this.poses.applyPose(caster, POSE_PRESETS.naruto_rasengan, payload.duration || 0.48, { target });
        this.vfx.spawnAttachedRasengan({ owner: caster, boneName: "RightHand", duration: payload.duration || 0.48 });
      } else if (phase === "dash_impact" && payload.pos) {
        coreVfx?.spawnHitBurst?.(payload.pos, 0x4ae6ff, 2.0);
        coreVfx?.spawnRing?.(payload.pos, 0x9cf6ff, 4.4, 0.36);
      }
    } else if (abilityId === "clone_barrage" && phase === "burst_start") {
      this.poses.applyPose(caster, POSE_PRESETS.naruto_clone_rush, 0.48, { target });
      this.vfx.spawnShadowClones({ owner: caster, target, count: 3, duration: 0.48 });
    } else if (abilityId === "rasenshuriken" && phase === "proj_launch") {
      this.poses.applyPose(caster, POSE_PRESETS.naruto_rasengan, 0.36, { target });
      this.vfx.spawnSignatureProjectile({ uid: payload.uid, owner: caster, pos: payload.pos, dir: payload.dir, abilityId });
    } else if (abilityId === "web_zip") {
      if (phase === "dash_start") {
        this.poses.applyPose(caster, POSE_PRESETS.spiderman_webshoot, payload.duration || 0.44, { target });
        if (target) this.vfx.spawnWebZipLine({ owner: caster, target, boneName: "RightHand", duration: payload.duration || 0.44 });
      } else if (phase === "dash_impact" && payload.pos) {
        coreVfx?.spawnHitBurst?.(payload.pos, 0xf2f8ff, 1.6);
        coreVfx?.spawnRing?.(payload.pos, 0xff3858, 3.2, 0.30);
      }
    } else if (abilityId === "web_snare") {
      if (phase === "volley") {
        this.poses.applyPose(caster, POSE_PRESETS.spiderman_webshoot, payload.duration || 0.42, { target });
      } else if (phase === "proj_launch") {
        this.vfx.spawnSignatureProjectile({ uid: payload.uid, owner: caster, pos: payload.pos, dir: payload.dir, abilityId });
      } else if (phase === "web_snared" && payload.victim) {
        this.vfx.spawnWebSnareOverlay({ owner: caster, victim: payload.victim, duration: payload.duration || 3.0 });
      }
    } else if (abilityId === "baryon_rush") {
      if (phase === "ultimate_windup") {
        this.poses.applyPose(caster, POSE_PRESETS.naruto_rasengan, (payload.duration || 0.54) + 0.45, { target });
        this.vfx.spawnChargingOrb({ owner: caster, boneName: "RightHand", colorHex: 0xff7a28, coreHex: 0xfff0a8, radius: 0.24, duration: payload.duration || 0.54, offsetForward: 0.14 });
      } else if (phase === "ultimate_impact") {
        this.vfx.spawnEnergyBeam({ owner: caster, boneName: "RightHand", target, colorHex: 0xff7a28, coreHex: 0xfff0b2, radius: 0.24, length: 18.0, duration: 0.54, ringCount: 7, groundDustRings: true });
        coreVfx?.spawnHitBurst?.(payload.pos, 0xff8a24, 2.0);
        coreVfx?.spawnRing?.(payload.pos, 0xffdf68, 6.2, 0.44);
      }
    } else if (abilityId === "maximum_spider") {
      if (phase === "ultimate_windup") {
        this.poses.applyPose(caster, POSE_PRESETS.spiderman_webshoot, (payload.duration || 0.46) + 0.50, { target });
        if (target) {
          this.vfx.spawnWebZipLine({ owner: caster, target, boneName: "RightHand", duration: 0.58 });
          this.vfx.spawnWebZipLine({ owner: caster, target, boneName: "LeftHand", duration: 0.58 });
        }
        this.vfx.spawnChargingOrb({ owner: caster, boneName: "RightHand", colorHex: 0xff3858, coreHex: 0xf4f9ff, radius: 0.20, duration: payload.duration || 0.46, offsetForward: 0.12 });
      } else if (phase === "ultimate_impact") {
        this.vfx.spawnEnergyBeam({ owner: caster, boneName: "RightHand", target, colorHex: 0xf0f7ff, coreHex: 0xff3858, radius: 0.18, length: 14.0, duration: 0.42, ringCount: 6 });
        coreVfx?.spawnHitBurst?.(payload.pos, 0xff3858, 2.0);
        coreVfx?.spawnRing?.(payload.pos, 0xf0f7ff, 6.0, 0.44);
      }
    } else if (abilityId === "unlimited_void" && phase === "domain_attacker_fpv") {
      const dur = payload.duration || 1.35;
      this.poses.applyPose(caster, POSE_PRESETS.goku_kame_fire, dur + 0.35, { target });
      this.vfx.spawnChargingOrb({ owner: caster, boneName: "RightHand", colorHex: 0xc270ff, coreHex: 0x56f0ff, radius: 0.20, duration: Math.max(0.35, dur * 0.55), offsetForward: 0.14 });
      this.vfx.spawnEnergyBeam({ owner: caster, boneName: "RightHand", target, colorHex: 0x9b54ff, coreHex: 0x70f8ff, radius: 0.20, length: 16.0, duration: Math.max(0.55, dur * 0.65), ringCount: 6 });
    } else if (abilityId === "malevolent_shrine" && phase === "domain_attacker_fpv") {
      const dur = payload.duration || 1.50;
      this.poses.applyPose(caster, POSE_PRESETS.goku_ki_volley, dur + 0.35, { target });
      this.vfx.spawnChargingOrb({ owner: caster, boneName: "RightHand", secondaryBoneName: "LeftHand", colorHex: 0xff2848, coreHex: 0xffb84a, radius: 0.20, duration: Math.max(0.4, dur * 0.55), offsetForward: 0.16 });
      this.vfx.spawnEnergyBeam({ owner: caster, boneName: "RightHand", secondaryBoneName: "LeftHand", target, colorHex: 0xff2848, coreHex: 0xffe49c, radius: 0.20, length: 16.0, duration: Math.max(0.55, dur * 0.65), ringCount: 7 });
    } else if (abilityId === "spartan_rage") {
      if (phase === "buff") {
        this.vfx.spawnChargingOrb({ owner: caster, boneName: "RightHand", colorHex: 0xff4820, coreHex: 0xfde047, radius: 0.08, duration: 0.34, offsetForward: 0.03 });
        this.vfx.spawnChargingOrb({ owner: caster, boneName: "LeftHand", colorHex: 0xff4820, coreHex: 0xfde047, radius: 0.08, duration: 0.34, offsetForward: 0.03 });
        coreVfx?.spawnSpecialAuraBurst?.(caster.pos, 0xff4820, 0.9);
        coreVfx?.spawnRing?.(caster.pos, 0xf97316, 3.2, 0.34);
      }
    } else if (abilityId === "leviathan_throw") {
      if (phase === "axe_windup") {
        this.vfx.spawnChargingOrb({ owner: caster, boneName: "Axe_BladeTip", colorHex: 0x38bdf8, coreHex: 0xe0f7ff, radius: 0.09, duration: payload.duration || 0.14, offsetForward: 0.02 });
      } else if (phase === "axe_launch") {
        this.vfx.spawnSignatureProjectile({ uid: payload.uid, owner: caster, pos: payload.pos, dir: payload.dir, abilityId });
        coreVfx?.spawnRing?.(payload.pos, 0x38bdf8, 1.8, 0.24);
      } else if (phase === "axe_move") {
        this.vfx.updateSignatureProjectile(payload.uid, payload.pos, !!payload.returning);
      } else if (phase === "axe_caught" && payload.pos) {
        coreVfx?.spawnHitBurst?.(payload.pos, 0x7dd3fc, 0.85);
        coreVfx?.spawnRing?.(payload.pos, 0xe0f7ff, 1.6, 0.20);
      }
    } else if (abilityId === "frost_cleave" || abilityId === "leviathan_cyclone") {
      if (phase === "burst_start") {
        const isCyclone = abilityId === "leviathan_cyclone";
        this.vfx.spawnChargingOrb({
          owner: caster,
          boneName: "Axe_BladeTip",
          colorHex: isCyclone ? 0xf97316 : 0x38bdf8,
          coreHex: 0xe0f7ff,
          radius: 0.10,
          duration: Math.min(0.24, payload.duration || 0.22),
          offsetForward: 0.03,
        });
        if (isCyclone) coreVfx?.spawnRing?.(caster.pos, 0x38bdf8, 3.0, 0.28);
      } else if (phase === "burst_hit" && payload.pos) {
        coreVfx?.spawnHitBurst?.(payload.pos, 0x38bdf8, 1.15);
        coreVfx?.spawnRing?.(payload.pos, 0x7dd3fc, abilityId === "leviathan_cyclone" ? 4.4 : 3.8, 0.36);
        this.vfx.flipbook?.spawnSlashFlare?.(payload.pos, caster?.yaw || 0, abilityId === "leviathan_cyclone" ? 0xf97316 : 0x7dd3fc, 2.0, 0.28);
        if (abilityId === "leviathan_cyclone") {
          coreVfx?.spawnRing?.(payload.pos, 0xf97316, 3.4, 0.30);
          this.vfx.flipbook?.spawnFlameBurst?.(payload.pos, 0xf97316, 1.7, 0.36);
        }
        this.cam?.addShake?.(0.28, 0.22);
      }
    } else if (abilityId === "wrath_of_sparta") {
      if (phase === "ultimate_windup") {
        this.vfx.spawnChargingOrb({ owner: caster, boneName: "RightHand", colorHex: 0xef4444, coreHex: 0xfde047, radius: 0.12, duration: Math.min(0.42, payload.duration || 0.42), offsetForward: 0.10 });
        coreVfx?.spawnRing?.(caster.pos, 0xf97316, 3.6, 0.34);
        this.vfx.flipbook?.spawnMagicSigil?.(caster.pos, 0xef4444, 2.8, payload.duration || 0.48, true);
      } else if (phase === "ultimate_impact" && payload.pos) {
        this.vfx.spawnEnergyBeam({ owner: caster, boneName: "RightHand", target, colorHex: 0xef4444, coreHex: 0xfde047, radius: 0.16, length: 14.0, duration: 0.46, ringCount: 6, groundDustRings: true });
        coreVfx?.spawnHitBurst?.(payload.pos, 0xef4444, 1.35);
        coreVfx?.spawnRing?.(payload.pos, 0x38bdf8, 5.4, 0.42);
        coreVfx?.spawnRing?.(payload.pos, 0xf97316, 4.4, 0.36);
        this.vfx.flipbook?.spawnFlameBurst?.(payload.pos, 0xff5a20, 2.2, 0.44);
      }
    } else if (abilityId === "kaioken" || abilityId === "kurama_cloak" || abilityId === "spider_sense" || abilityId === "iron_spider_flurry") {
      if (phase === "ultimate_impact") {
        coreVfx?.spawnHitBurst?.(payload.pos, 0xff8a24, 2.4);
        coreVfx?.spawnRing?.(payload.pos, 0xffdf68, 7.2, 0.46);
        this.vfx.flipbook?.spawnFlameBurst?.(payload.pos, 0xff7024, 2.1, 0.42);
      } else if (phase === "buff") {
        if (abilityId === "kaioken" || abilityId === "kurama_cloak") {
          if (!(abilityId === "kaioken" && caster.actions?.Kaioken)) {
            this.poses.applyPose(caster, POSE_PRESETS.goku_kaioken, 0.44, { target });
          }
          this.vfx.spawnChargingOrb({ owner: caster, boneName: "Chest", colorHex: abilityId === "kurama_cloak" ? 0xffa938 : 0xff3b28, coreHex: 0xffe49e, radius: 0.22, duration: 0.36, offsetForward: 0.04 });
          this.vfx.flipbook?.spawnFlameBurst?.({ x: caster.pos.x, y: caster.pos.y + 0.95, z: caster.pos.z }, abilityId === "kurama_cloak" ? 0xffa938 : 0xff4820, 1.75, 0.42);
        } else if (abilityId === "spider_sense") {
          this.poses.applyPose(caster, POSE_PRESETS.spiderman_webshoot, 0.36, { target });
        }
        coreVfx?.spawnSpecialAuraBurst?.(caster.pos, abilityId === "kurama_cloak" ? 0xffa938 : 0xff4838, 1.3);
        coreVfx?.spawnRing?.(caster.pos, abilityId === "kurama_cloak" ? 0xffa938 : 0xff4838, 3.4, 0.34);
      } else if (phase === "burst_hit" && payload.pos) {
        coreVfx?.spawnRedBlast?.(payload.pos);
        this.vfx.flipbook?.spawnImpactFlash?.(payload.pos, 0xff4838, 1.4, 0.28);
      }
    }
  }
}
