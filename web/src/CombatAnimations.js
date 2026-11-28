/**
 * CombatAnimations.js
 * Generates millisecond-synced, anatomically grounded fighting-game AnimationClips
 * directly against Gojo's live glTF skeleton bind pose (no guesswork local Eulers).
 * Synchronizes every startup, active strike peak, and recovery frame 1:1 with AttackSystem.js.
 */

import * as THREE from "three";

const TORSO_ORDER = ["Hips", "Spine", "Spine1", "Chest", "Neck", "Head"];
const CHAIN_ORDER = [
  ...TORSO_ORDER,
  "LeftShoulder", "LeftUpperArm", "LeftLowerArm", "LeftHand",
  "RightShoulder", "RightUpperArm", "RightLowerArm", "RightHand",
  "LeftUpperLeg", "LeftLowerLeg", "LeftFoot", "LeftToes",
  "RightUpperLeg", "RightLowerLeg", "RightFoot", "RightToes",
];

const FINGER_PARTS = ["Thumb", "Index", "Middle", "Ring", "Little"];
const FINGER_SEGS = ["Proximal", "Intermediate", "Distal"];

function normVec(arr) {
  return new THREE.Vector3(arr[0], arr[1], arr[2]).normalize();
}

export class CombatAnimationFactory {
  constructor(model, sourceClips) {
    this.model = model;
    this.bones = {};
    this.parentName = {};
    this.bindWorldQuat = {};
    this.bindLocalQuat = {};
    this.bindLocalPos = {};
    this.bindAxisY = {};

    model.updateMatrixWorld(true);
    model.traverse((o) => {
      if (o.isBone) {
        this.bones[o.name] = o;
        this.parentName[o.name] = o.parent?.isBone ? o.parent.name : null;
        this.bindLocalQuat[o.name] = o.quaternion.clone();
        this.bindLocalPos[o.name] = o.position.clone();
        const wq = new THREE.Quaternion();
        o.getWorldQuaternion(wq);
        // Convert world quaternion into model-local space relative to model matrixWorld
        const invModelQ = model.getWorldQuaternion(new THREE.Quaternion()).invert();
        const modelQ = invModelQ.multiply(wq);
        this.bindWorldQuat[o.name] = modelQ;

        // Exact +Y bone pointing direction in model space at bind rest pose
        const basisY = new THREE.Vector3(0, 1, 0).applyQuaternion(modelQ).normalize();
        this.bindAxisY[o.name] = basisY;
      }
    });

    this.fistLeft = this._extractFingerPose(sourceClips, "Punch_Jab", "Left", 0.38);
    this.fistRight = this._extractFingerPose(sourceClips, "Punch_Jab", "Right", 0.38);
    this.voidHands = this._extractBothFingerPoses(sourceClips, "Unlimited_Void", 0.5);
    this.shrineHands = this._extractBothFingerPoses(sourceClips, "Malevolent_Shrine", 0.5);
  }

  _extractFingerPose(clips, clipName, side, sampleTime) {
    const out = {};
    const clip = clips.find((c) => c.name === clipName);
    if (!clip) return out;
    for (const part of FINGER_PARTS) {
      for (const seg of FINGER_SEGS) {
        const bname = `${side}${part}${seg}`;
        const tr = clip.tracks.find((t) => t.name === `${bname}.quaternion`);
        if (tr) {
          const q = new THREE.Quaternion();
          this._sampleQuatTrack(tr, sampleTime, q);
          out[bname] = q;
        }
      }
    }
    return out;
  }

  _extractBothFingerPoses(clips, clipName, sampleTime) {
    return {
      ...this._extractFingerPose(clips, clipName, "Left", sampleTime),
      ...this._extractFingerPose(clips, clipName, "Right", sampleTime),
    };
  }

  _sampleQuatTrack(track, t, target) {
    const times = track.times;
    const vals = track.values;
    if (!times.length) return target.identity();
    if (t <= times[0]) return target.fromArray(vals, 0);
    const last = times.length - 1;
    if (t >= times[last]) return target.fromArray(vals, last * 4);
    let idx = 0;
    while (idx < last - 1 && times[idx + 1] < t) idx++;
    const dt = times[idx + 1] - times[idx] || 1;
    const alpha = (t - times[idx]) / dt;
    const qa = new THREE.Quaternion().fromArray(vals, idx * 4);
    const qb = new THREE.Quaternion().fromArray(vals, (idx + 1) * 4);
    return target.copy(qa).slerp(qb, alpha);
  }

  _computeKeyPose(spec) {
    const worldQ = { ...this.bindWorldQuat };
    const localQ = { ...this.bindLocalQuat };

    // Torso twist & lean cleanly distributed from Hips -> Spine -> Spine1 -> Chest -> Neck -> Head
    const yawDeg = spec.torsoYaw || 0;
    const pitchDeg = spec.torsoPitch || 0;
    const rollDeg = spec.torsoRoll || 0;
    const headKeepFwd = spec.headCounter ?? 0.85;

    const torsoWeights = {
      Hips: [0.35, 0.30, 0.35],
      Spine: [0.55, 0.55, 0.55],
      Spine1: [0.78, 0.78, 0.78],
      Chest: [1.0, 1.0, 1.0],
      Neck: [1.0 - headKeepFwd * 0.5, 0.4, 0.3],
      Head: [1.0 - headKeepFwd, -0.1, 0.1],
    };

    for (const bname of CHAIN_ORDER) {
      if (!this.bones[bname]) continue;
      const pName = this.parentName[bname];
      const pWorldQ = pName ? worldQ[pName] : new THREE.Quaternion();

      let targetWorldQ = this.bindWorldQuat[bname].clone();

      if (torsoWeights[bname]) {
        const [wy, wp, wr] = torsoWeights[bname];
        const qTorso = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(
            THREE.MathUtils.degToRad(pitchDeg * wp),
            THREE.MathUtils.degToRad(yawDeg * wy),
            THREE.MathUtils.degToRad(rollDeg * wr),
            "YXZ"
          )
        );
        targetWorldQ = qTorso.multiply(this.bindWorldQuat[bname]);
      } else if (spec.limbs && spec.limbs[bname]) {
        const limbSpec = spec.limbs[bname];
        const aimDir = Array.isArray(limbSpec) ? normVec(limbSpec) : normVec(limbSpec.dir);
        const twistRad = Array.isArray(limbSpec) ? 0 : THREE.MathUtils.degToRad(limbSpec.twist || 0);
        const qSwing = new THREE.Quaternion().setFromUnitVectors(this.bindAxisY[bname], aimDir);
        targetWorldQ = qSwing.multiply(this.bindWorldQuat[bname]);
        if (Math.abs(twistRad) > 1e-4) {
          const qTwist = new THREE.Quaternion().setFromAxisAngle(aimDir, twistRad);
          targetWorldQ = qTwist.multiply(targetWorldQ);
        }
      } else if (pName && torsoWeights[pName]) {
        // Carry shoulder/leg base with parent torso unless explicitly aimed
        targetWorldQ = pWorldQ.clone().multiply(this.bindLocalQuat[bname]);
      }

      worldQ[bname] = targetWorldQ;
      localQ[bname] = pWorldQ.clone().invert().multiply(targetWorldQ);
    }

    // Apply curled fist or hand-sign finger pose cleanly
    if (spec.fistRight) Object.assign(localQ, this.fistRight);
    if (spec.fistLeft) Object.assign(localQ, this.fistLeft);
    if (spec.voidHands) Object.assign(localQ, this.voidHands);
    if (spec.shrineHands) Object.assign(localQ, this.shrineHands);

    const hipPos = this.bindLocalPos.Hips ? this.bindLocalPos.Hips.clone() : new THREE.Vector3(0, 1, 0);
    if (spec.hipOffset) {
      hipPos.x += spec.hipOffset[0] || 0;
      hipPos.y += spec.hipOffset[1] || 0;
      hipPos.z += spec.hipOffset[2] || 0;
    }

    return { localQ, hipPos };
  }

  _buildClip(name, keyframes) {
    // keyframes: [{ t, pose }]
    const times = keyframes.map((k) => k.t);
    const computed = keyframes.map((k) => this._computeKeyPose(k.pose));
    const tracks = [];

    const trackBones = new Set();
    for (const c of computed) {
      for (const b of Object.keys(c.localQ)) trackBones.add(b);
    }

    for (const bname of trackBones) {
      const vals = new Float32Array(times.length * 4);
      for (let i = 0; i < times.length; i++) {
        const q = computed[i].localQ[bname] || this.bindLocalQuat[bname];
        vals[i * 4] = q.x;
        vals[i * 4 + 1] = q.y;
        vals[i * 4 + 2] = q.z;
        vals[i * 4 + 3] = q.w;
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${bname}.quaternion`, times, vals));
    }

    if (this.bones.Hips) {
      const hVals = new Float32Array(times.length * 3);
      for (let i = 0; i < times.length; i++) {
        const p = computed[i].hipPos;
        hVals[i * 3] = p.x;
        hVals[i * 3 + 1] = p.y;
        hVals[i * 3 + 2] = p.z;
      }
      tracks.push(new THREE.VectorKeyframeTrack("Hips.position", times, hVals));
    }

    const duration = times[times.length - 1] || 0.4;
    return new THREE.AnimationClip(name, duration, tracks);
  }

  buildAll() {
    // Shared Orthodox Boxing/JJK Guard Stance (Facing +Z, Left +X, Right -X, Up +Y)
    const GUARD_POSE = {
      torsoYaw: -20,
      torsoPitch: 7,
      hipOffset: [0, -0.05, 0],
      fistLeft: true,
      fistRight: true,
      limbs: {
        LeftUpperLeg: [0.10, -0.88, 0.44],
        LeftLowerLeg: [0.04, -0.96, -0.22],
        LeftFoot: [0.10, -0.35, 0.92],
        RightUpperLeg: [-0.14, -0.88, -0.42],
        RightLowerLeg: [-0.06, -0.82, -0.55],
        RightFoot: [-0.12, -0.25, 0.95],
        // Lead Left Arm raised protecting cheek
        LeftUpperArm: { dir: [0.35, -0.65, 0.65], twist: 20 },
        LeftLowerArm: { dir: [-0.18, 0.72, 0.66], twist: 35 },
        LeftHand: { dir: [-0.15, 0.85, 0.48], twist: 25 },
        // Rear Right Arm tucked covering ribs/chin
        RightUpperArm: { dir: [-0.40, -0.65, 0.62], twist: -20 },
        RightLowerArm: { dir: [0.22, 0.68, 0.68], twist: -35 },
        RightHand: { dir: [0.18, 0.82, 0.54], twist: -25 },
      },
    };

    const GUARD_BOB_POSE = {
      ...GUARD_POSE,
      torsoPitch: 9,
      hipOffset: [0, -0.085, 0.02],
      limbs: {
        ...GUARD_POSE.limbs,
        LeftUpperLeg: [0.12, -0.82, 0.55],
        LeftLowerLeg: [0.05, -0.92, -0.38],
        RightUpperLeg: [-0.15, -0.82, -0.54],
        RightLowerLeg: [-0.06, -0.76, -0.64],
      },
    };

    // 1. IDLE_COMBAT (Alive fighting bounce stance!)
    const Idle_Combat = this._buildClip("Idle_Combat", [
      { t: 0.00, pose: GUARD_POSE },
      { t: 0.45, pose: GUARD_BOB_POSE },
      { t: 0.90, pose: GUARD_POSE },
    ]);

    // 2. PUNCH_JAB (Fast lead Left snap jab — active peak 0.08..0.19s!)
    const jabImpact = {
      torsoYaw: -34,
      torsoPitch: 11,
      hipOffset: [0, -0.06, 0.09],
      fistLeft: true,
      fistRight: true,
      limbs: {
        ...GUARD_POSE.limbs,
        LeftUpperLeg: [0.08, -0.84, 0.52],
        LeftLowerLeg: [0.04, -0.94, -0.32],
        RightUpperLeg: [-0.12, -0.84, -0.52],
        RightLowerLeg: [-0.05, -0.78, -0.62],
        LeftShoulder: [0.35, 0.12, 0.92],
        LeftUpperArm: { dir: [-0.08, 0.18, 0.98], twist: 40 },
        LeftLowerArm: { dir: [-0.04, 0.12, 0.99], twist: 65 },
        LeftHand: { dir: [-0.04, 0.10, 0.99], twist: 75 },
        RightUpperArm: { dir: [-0.36, -0.60, 0.68], twist: -15 },
        RightLowerArm: { dir: [0.28, 0.68, 0.66], twist: -35 },
      },
    };
    const Punch_Jab = this._buildClip("Punch_Jab", [
      { t: 0.00, pose: GUARD_POSE },
      { t: 0.09, pose: jabImpact },
      { t: 0.18, pose: jabImpact },
      { t: 0.36, pose: GUARD_POSE },
    ]);

    // 3. PUNCH_CROSS (Explosive rear Right cross — active peak 0.10..0.22s!)
    const crossWindup = {
      ...GUARD_POSE,
      torsoYaw: -32,
      hipOffset: [0, -0.06, 0.03],
    };
    const crossImpact = {
      torsoYaw: 38,
      torsoPitch: 13,
      hipOffset: [0, -0.07, 0.14],
      fistLeft: true,
      fistRight: true,
      limbs: {
        ...GUARD_POSE.limbs,
        LeftUpperLeg: [0.08, -0.80, 0.58],
        LeftLowerLeg: [0.03, -0.90, -0.42],
        RightUpperLeg: [-0.14, -0.82, -0.54],
        RightLowerLeg: [-0.06, -0.76, -0.64],
        RightShoulder: [-0.35, 0.15, 0.92],
        RightUpperArm: { dir: [0.08, 0.14, 0.99], twist: -40 },
        RightLowerArm: { dir: [0.06, 0.08, 0.99], twist: -65 },
        RightHand: { dir: [0.04, 0.06, 0.99], twist: -75 },
        LeftUpperArm: { dir: [0.42, -0.55, 0.70], twist: 20 },
        LeftLowerArm: { dir: [-0.28, 0.72, 0.62], twist: 35 },
      },
    };
    const Punch_Cross = this._buildClip("Punch_Cross", [
      { t: 0.00, pose: GUARD_POSE },
      { t: 0.05, pose: crossWindup },
      { t: 0.11, pose: crossImpact },
      { t: 0.22, pose: crossImpact },
      { t: 0.43, pose: GUARD_POSE },
    ]);

    // 4. PUNCH_HEAVY (Stepping heavy lunging palm/uppercut — active 0.16..0.30s!)
    const heavyCoil = {
      torsoYaw: -48,
      torsoPitch: 4,
      hipOffset: [0, -0.09, -0.06],
      fistLeft: true,
      fistRight: true,
      limbs: {
        ...GUARD_POSE.limbs,
        RightUpperArm: { dir: [-0.72, -0.35, -0.58], twist: 15 },
        RightLowerArm: { dir: [-0.35, 0.55, 0.75], twist: -20 },
      },
    };
    const heavyImpact = {
      torsoYaw: 45,
      torsoPitch: 16,
      hipOffset: [0, -0.09, 0.20],
      fistLeft: true,
      fistRight: true,
      limbs: {
        ...crossImpact.limbs,
        RightUpperArm: { dir: [0.12, 0.26, 0.95], twist: -45 },
        RightLowerArm: { dir: [0.08, 0.22, 0.97], twist: -65 },
        RightHand: { dir: [0.05, 0.18, 0.98], twist: -75 },
      },
    };
    const Punch_Heavy = this._buildClip("Punch_Heavy", [
      { t: 0.00, pose: GUARD_POSE },
      { t: 0.09, pose: heavyCoil },
      { t: 0.17, pose: heavyImpact },
      { t: 0.30, pose: heavyImpact },
      { t: 0.60, pose: GUARD_POSE },
    ]);

    // 5. KICK_LOW (Fast Mid Snap Kick — active 0.11..0.23s!)
    const kickChamber = {
      torsoYaw: 18,
      torsoPitch: -4,
      hipOffset: [0, -0.03, 0],
      fistLeft: true,
      fistRight: true,
      limbs: {
        ...GUARD_POSE.limbs,
        LeftUpperLeg: [0.05, -0.98, 0.12],
        LeftLowerLeg: [0.03, -0.99, -0.06],
        LeftFoot: [0.04, -0.15, 0.98],
        RightUpperLeg: [-0.08, 0.35, 0.92],
        RightLowerLeg: [-0.05, -0.78, -0.62],
        RightFoot: [-0.05, -0.55, 0.83],
      },
    };
    const kickLowStrike = {
      torsoYaw: 28,
      torsoPitch: -8,
      hipOffset: [0, -0.03, 0.08],
      fistLeft: true,
      fistRight: true,
      limbs: {
        ...kickChamber.limbs,
        RightUpperLeg: [-0.12, 0.10, 0.98],
        RightLowerLeg: [-0.10, 0.08, 0.99],
        RightFoot: [-0.08, 0.22, 0.97],
      },
    };
    const Kick_Low = this._buildClip("Kick_Low", [
      { t: 0.00, pose: GUARD_POSE },
      { t: 0.06, pose: kickChamber },
      { t: 0.12, pose: kickLowStrike },
      { t: 0.22, pose: kickLowStrike },
      { t: 0.45, pose: GUARD_POSE },
    ]);

    // 6. KICK_ROUNDHOUSE (Spinning High Roundhouse Whip — active 0.15..0.29s!)
    const roundChamber = {
      torsoYaw: 46,
      torsoPitch: -6,
      torsoRoll: -16,
      hipOffset: [0.04, -0.04, 0.02],
      fistLeft: true,
      fistRight: true,
      limbs: {
        ...GUARD_POSE.limbs,
        LeftUpperLeg: [0.06, -0.98, 0.08],
        LeftLowerLeg: [0.04, -0.99, -0.05],
        LeftFoot: [0.06, -0.12, 0.99],
        RightUpperLeg: [-0.72, 0.32, 0.62],
        RightLowerLeg: [-0.15, -0.65, -0.74],
      },
    };
    const roundExtension = {
      torsoYaw: 62,
      torsoPitch: -12,
      torsoRoll: -24,
      hipOffset: [0.06, -0.04, 0.06],
      fistLeft: true,
      fistRight: true,
      limbs: {
        ...GUARD_POSE.limbs,
        LeftUpperLeg: [0.06, -0.98, 0.05],
        LeftLowerLeg: [0.04, -0.99, -0.04],
        LeftFoot: [0.06, -0.12, 0.99],
        // Whipping high roundhouse leg forward/upward at chest/head height!
        RightUpperLeg: [-0.26, 0.42, 0.87],
        RightLowerLeg: [-0.22, 0.40, 0.89],
        RightFoot: [-0.18, 0.42, 0.89],
        LeftUpperArm: { dir: [0.55, -0.35, 0.75], twist: 20 },
        RightUpperArm: { dir: [-0.55, -0.25, -0.78], twist: -20 },
      },
    };
    const Kick_Roundhouse = this._buildClip("Kick_Roundhouse", [
      { t: 0.00, pose: GUARD_POSE },
      { t: 0.08, pose: roundChamber },
      { t: 0.16, pose: roundExtension },
      { t: 0.28, pose: roundExtension },
      { t: 0.55, pose: GUARD_POSE },
    ]);

    // 7. LAUNCHER (Rising Explosive Uppercut — active 0.17..0.30s!)
    const launchCrouch = {
      torsoYaw: -38,
      torsoPitch: 20,
      hipOffset: [0, -0.22, 0],
      fistLeft: true,
      fistRight: true,
      limbs: {
        ...GUARD_BOB_POSE.limbs,
        LeftUpperLeg: [0.12, -0.65, 0.74],
        LeftLowerLeg: [0.06, -0.78, -0.62],
        RightUpperLeg: [-0.14, -0.68, -0.70],
        RightLowerLeg: [-0.06, -0.65, -0.75],
        RightUpperArm: { dir: [-0.45, -0.82, 0.34], twist: -20 },
        RightLowerArm: { dir: [-0.15, -0.25, 0.95], twist: -35 },
      },
    };
    const launchRise = {
      torsoYaw: 32,
      torsoPitch: -10,
      hipOffset: [0, 0.06, 0.12],
      fistLeft: true,
      fistRight: true,
      limbs: {
        ...GUARD_POSE.limbs,
        LeftUpperLeg: [0.06, -0.98, 0.12],
        LeftLowerLeg: [0.03, -0.99, -0.05],
        RightUpperLeg: [-0.12, -0.88, -0.44],
        RightShoulder: [-0.25, 0.72, 0.64],
        RightUpperArm: { dir: [-0.08, 0.78, 0.62], twist: -35 },
        RightLowerArm: { dir: [0.04, 0.92, 0.38], twist: -45 },
        RightHand: { dir: [0.04, 0.95, 0.30], twist: -45 },
      },
    };
    const Launcher = this._buildClip("Launcher", [
      { t: 0.00, pose: GUARD_POSE },
      { t: 0.09, pose: launchCrouch },
      { t: 0.18, pose: launchRise },
      { t: 0.30, pose: launchRise },
      { t: 0.61, pose: GUARD_POSE },
    ]);

    // 8. DASH_BLITZ (Forward Cursed Blitz Lunge — active 0.09..0.23s!)
    const Dash_Blitz = this._buildClip("Dash_Blitz", [
      { t: 0.00, pose: GUARD_POSE },
      { t: 0.10, pose: { ...heavyImpact, torsoPitch: 22, hipOffset: [0, -0.11, 0.22] } },
      { t: 0.22, pose: { ...heavyImpact, torsoPitch: 18, hipOffset: [0, -0.10, 0.18] } },
      { t: 0.45, pose: GUARD_POSE },
    ]);

    // 9. AIR_PUNCH & AIR_KICK
    const Air_Punch = this._buildClip("Air_Punch", [
      { t: 0.00, pose: { ...GUARD_POSE, limbs: { ...GUARD_POSE.limbs, LeftUpperLeg: [0.08, -0.45, 0.88], RightUpperLeg: [-0.12, -0.75, -0.64] } } },
      { t: 0.08, pose: { ...jabImpact, limbs: { ...jabImpact.limbs, LeftUpperLeg: [0.08, -0.45, 0.88], RightUpperLeg: [-0.12, -0.75, -0.64] } } },
      { t: 0.20, pose: { ...jabImpact, limbs: { ...jabImpact.limbs, LeftUpperLeg: [0.08, -0.45, 0.88], RightUpperLeg: [-0.12, -0.75, -0.64] } } },
      { t: 0.38, pose: GUARD_POSE },
    ]);

    const Air_Kick = this._buildClip("Air_Kick", [
      { t: 0.00, pose: roundChamber },
      { t: 0.11, pose: { ...roundExtension, torsoPitch: 8, limbs: { ...roundExtension.limbs, RightUpperLeg: [-0.15, -0.25, 0.95], RightLowerLeg: [-0.12, -0.22, 0.96] } } },
      { t: 0.25, pose: { ...roundExtension, torsoPitch: 8, limbs: { ...roundExtension.limbs, RightUpperLeg: [-0.15, -0.25, 0.95], RightLowerLeg: [-0.12, -0.22, 0.96] } } },
      { t: 0.48, pose: GUARD_POSE },
    ]);

    // 10. GUARD_BLOCK (Crisp Tight X-Guard Shield!)
    const Guard_Block = this._buildClip("Guard_Block", [
      {
        t: 0.0,
        pose: {
          torsoYaw: -10,
          torsoPitch: 12,
          hipOffset: [0, -0.11, -0.03],
          fistLeft: true,
          fistRight: true,
          limbs: {
            ...GUARD_BOB_POSE.limbs,
            LeftUpperArm: { dir: [0.22, -0.45, 0.86], twist: 35 },
            LeftLowerArm: { dir: [-0.55, 0.72, 0.42], twist: 40 },
            LeftHand: { dir: [-0.55, 0.78, 0.28], twist: 30 },
            RightUpperArm: { dir: [-0.22, -0.45, 0.86], twist: -35 },
            RightLowerArm: { dir: [0.52, 0.74, 0.42], twist: -40 },
            RightHand: { dir: [0.52, 0.78, 0.28], twist: -30 },
          },
        },
      },
      {
        t: 0.4,
        pose: {
          torsoYaw: -10,
          torsoPitch: 12,
          hipOffset: [0, -0.11, -0.03],
          fistLeft: true,
          fistRight: true,
          limbs: {
            ...GUARD_BOB_POSE.limbs,
            LeftUpperArm: { dir: [0.22, -0.45, 0.86], twist: 35 },
            LeftLowerArm: { dir: [-0.55, 0.72, 0.42], twist: 40 },
            LeftHand: { dir: [-0.55, 0.78, 0.28], twist: 30 },
            RightUpperArm: { dir: [-0.22, -0.45, 0.86], twist: -35 },
            RightLowerArm: { dir: [0.52, 0.74, 0.42], twist: -40 },
            RightHand: { dir: [0.52, 0.78, 0.28], twist: -30 },
          },
        },
      },
    ]);

    // 11. DODGE_SLIP
    const Dodge_Slip = this._buildClip("Dodge_Slip", [
      { t: 0.00, pose: GUARD_POSE },
      { t: 0.11, pose: { ...GUARD_BOB_POSE, torsoPitch: 18, torsoRoll: 18, hipOffset: [0.06, -0.14, 0] } },
      { t: 0.26, pose: GUARD_POSE },
    ]);

    // 12. HIT_FLINCH (Dramatic chest/head snap backward on impact!)
    const Hit_Flinch = this._buildClip("Hit_Flinch", [
      { t: 0.00, pose: GUARD_POSE },
      {
        t: 0.07,
        pose: {
          torsoYaw: 12,
          torsoPitch: -26,
          torsoRoll: -8,
          hipOffset: [0, -0.06, -0.10],
          limbs: {
            ...GUARD_POSE.limbs,
            LeftUpperArm: { dir: [0.68, -0.35, 0.62], twist: 0 },
            LeftLowerArm: { dir: [0.52, 0.45, 0.72], twist: 0 },
            RightUpperArm: { dir: [-0.68, -0.35, 0.62], twist: 0 },
            RightLowerArm: { dir: [-0.52, 0.45, 0.72], twist: 0 },
          },
        },
      },
      { t: 0.34, pose: GUARD_POSE },
    ]);

    // 13. CAST ABILITIES (Blue / Red / Hollow Purple / Infinity)
    const Cast_Blue_Red = this._buildClip("Cast_Technique", [
      { t: 0.00, pose: GUARD_POSE },
      {
        t: 0.12,
        pose: {
          torsoYaw: 28,
          torsoPitch: 6,
          hipOffset: [0, -0.05, 0.04],
          limbs: {
            ...GUARD_POSE.limbs,
            RightShoulder: [-0.30, 0.12, 0.94],
            RightUpperArm: { dir: [0.02, 0.14, 0.99], twist: -20 },
            RightLowerArm: { dir: [0.0, 0.12, 0.99], twist: -20 },
            RightHand: { dir: [0.0, 0.15, 0.99], twist: -20 },
            LeftUpperArm: { dir: [0.45, -0.58, 0.68], twist: 15 },
            LeftLowerArm: { dir: [-0.25, 0.70, 0.66], twist: 25 },
          },
        },
      },
      {
        t: 0.30,
        pose: {
          torsoYaw: 32,
          torsoPitch: 4,
          hipOffset: [0, -0.05, 0.04],
          limbs: {
            ...GUARD_POSE.limbs,
            RightShoulder: [-0.30, 0.15, 0.94],
            RightUpperArm: { dir: [0.02, 0.16, 0.99], twist: -20 },
            RightLowerArm: { dir: [0.0, 0.14, 0.99], twist: -20 },
            RightHand: { dir: [0.0, 0.18, 0.98], twist: -20 },
          },
        },
      },
      { t: 0.45, pose: GUARD_POSE },
    ]);

    // Hollow Purple: Two arms open wide gathering Blue + Red -> Snap together dead center -> Thrust beam!
    const purpleOpen = {
      torsoYaw: 0,
      torsoPitch: -2,
      hipOffset: [0, -0.06, -0.02],
      limbs: {
        ...GUARD_POSE.limbs,
        LeftUpperArm: { dir: [0.78, 0.25, 0.56], twist: 10 },
        LeftLowerArm: { dir: [0.55, 0.35, 0.75], twist: 15 },
        RightUpperArm: { dir: [-0.78, 0.25, 0.56], twist: -10 },
        RightLowerArm: { dir: [-0.55, 0.35, 0.75], twist: -15 },
      },
    };
    const purpleConverge = {
      torsoYaw: 10,
      torsoPitch: 6,
      hipOffset: [0, -0.07, 0.08],
      limbs: {
        ...GUARD_POSE.limbs,
        LeftUpperArm: { dir: [0.18, 0.12, 0.97], twist: 25 },
        LeftLowerArm: { dir: [-0.08, 0.14, 0.98], twist: 25 },
        RightUpperArm: { dir: [-0.18, 0.12, 0.97], twist: -25 },
        RightLowerArm: { dir: [0.08, 0.14, 0.98], twist: -25 },
      },
    };
    const Cast_Purple = this._buildClip("Cast_Purple", [
      { t: 0.00, pose: GUARD_POSE },
      { t: 0.18, pose: purpleOpen },
      { t: 0.48, pose: purpleConverge },
      { t: 0.65, pose: { ...purpleConverge, torsoYaw: 30, limbs: { ...purpleConverge.limbs, RightHand: { dir: [0.02, 0.22, 0.97], twist: -30 } } } },
      { t: 0.85, pose: GUARD_POSE },
    ]);

    // ==================== SUKUNA PREDATOR & SHRINE ANIMATIONS ====================
    const SUKUNA_STANCE = {
      torsoYaw: -14,
      torsoPitch: 10,
      hipOffset: [0, -0.07, 0.02],
      limbs: {
        ...GUARD_POSE.limbs,
        LeftUpperLeg: [0.16, -0.84, 0.50],
        RightUpperLeg: [-0.18, -0.84, -0.48],
        // Low ominous clawed stance rather than high boxing guard
        LeftUpperArm: { dir: [0.46, -0.68, 0.55], twist: 25 },
        LeftLowerArm: { dir: [-0.08, 0.25, 0.96], twist: 30 },
        LeftHand: { dir: [-0.05, 0.18, 0.98], twist: 35 },
        RightUpperArm: { dir: [-0.48, -0.66, 0.56], twist: -25 },
        RightLowerArm: { dir: [0.10, 0.22, 0.96], twist: -30 },
        RightHand: { dir: [0.05, 0.15, 0.98], twist: -35 },
      },
    };
    const Idle_Sukuna = this._buildClip("Idle_Sukuna", [
      { t: 0.00, pose: SUKUNA_STANCE },
      { t: 0.50, pose: { ...SUKUNA_STANCE, torsoPitch: 13, hipOffset: [0, -0.095, 0.04] } },
      { t: 1.00, pose: SUKUNA_STANCE },
    ]);

    // Claw Slash Left: backhand wide horizontal swipe
    const clawLWindup = {
      torsoYaw: 36,
      torsoPitch: 12,
      hipOffset: [0, -0.08, 0.0],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        LeftUpperArm: { dir: [-0.25, -0.35, 0.90], twist: 55 },
        LeftLowerArm: { dir: [-0.42, 0.08, 0.88], twist: 80 },
      },
    };
    const clawLSwipe = {
      torsoYaw: -48,
      torsoPitch: 14,
      hipOffset: [0, -0.09, 0.14],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        LeftShoulder: [0.35, 0.10, 0.92],
        LeftUpperArm: { dir: [0.68, 0.18, 0.70], twist: -25 },
        LeftLowerArm: { dir: [0.45, 0.12, 0.88], twist: -45 },
        LeftHand: { dir: [0.40, 0.08, 0.91], twist: -40 },
      },
    };
    const Claw_Slash_L = this._buildClip("Claw_Slash_L", [
      { t: 0.00, pose: SUKUNA_STANCE },
      { t: 0.06, pose: clawLWindup },
      { t: 0.14, pose: clawLSwipe },
      { t: 0.22, pose: clawLSwipe },
      { t: 0.37, pose: SUKUNA_STANCE },
    ]);

    // Claw Slash Right: tearing inward diagonal claw slash
    const clawRWindup = {
      torsoYaw: -42,
      torsoPitch: 10,
      hipOffset: [0, -0.08, -0.02],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        RightUpperArm: { dir: [-0.82, 0.28, -0.45], twist: -20 },
        RightLowerArm: { dir: [-0.62, 0.35, 0.68], twist: -40 },
      },
    };
    const clawRSwipe = {
      torsoYaw: 48,
      torsoPitch: 16,
      hipOffset: [0, -0.09, 0.18],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        RightShoulder: [-0.36, 0.14, 0.92],
        RightUpperArm: { dir: [0.48, -0.14, 0.86], twist: -55 },
        RightLowerArm: { dir: [0.58, -0.18, 0.79], twist: -70 },
        RightHand: { dir: [0.62, -0.15, 0.77], twist: -80 },
      },
    };
    const Claw_Slash_R = this._buildClip("Claw_Slash_R", [
      { t: 0.00, pose: SUKUNA_STANCE },
      { t: 0.06, pose: clawRWindup },
      { t: 0.14, pose: clawRSwipe },
      { t: 0.23, pose: clawRSwipe },
      { t: 0.43, pose: SUKUNA_STANCE },
    ]);

    // Predator Sweep: low sinister kick
    const sweepExtension = {
      torsoYaw: 52,
      torsoPitch: -18,
      torsoRoll: -26,
      hipOffset: [0.05, -0.18, 0.08],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        LeftUpperLeg: [0.10, -0.82, 0.56],
        LeftLowerLeg: [0.04, -0.92, -0.36],
        RightUpperLeg: [-0.32, -0.25, 0.91],
        RightLowerLeg: [-0.26, -0.22, 0.94],
        RightFoot: [-0.22, -0.15, 0.96],
      },
    };
    const Predator_Sweep = this._buildClip("Predator_Sweep", [
      { t: 0.00, pose: SUKUNA_STANCE },
      { t: 0.07, pose: kickChamber },
      { t: 0.14, pose: sweepExtension },
      { t: 0.24, pose: sweepExtension },
      { t: 0.45, pose: SUKUNA_STANCE },
    ]);

    // Spin Slash Kick: ruthless overhead heel/axe arc
    const spinSlashPeak = {
      torsoYaw: 72,
      torsoPitch: -16,
      torsoRoll: -28,
      hipOffset: [0.04, -0.02, 0.12],
      limbs: {
        ...roundExtension.limbs,
        RightUpperLeg: [-0.12, 0.62, 0.77],
        RightLowerLeg: [-0.08, 0.58, 0.81],
        RightFoot: [-0.08, 0.60, 0.79],
      },
    };
    const Spin_Slash_Kick = this._buildClip("Spin_Slash_Kick", [
      { t: 0.00, pose: SUKUNA_STANCE },
      { t: 0.08, pose: roundChamber },
      { t: 0.16, pose: spinSlashPeak },
      { t: 0.29, pose: spinSlashPeak },
      { t: 0.55, pose: SUKUNA_STANCE },
    ]);

    // Cleave Tear (X-cross double claw slam + Spiderweb rend)
    const cleaveCrossed = {
      torsoYaw: 0,
      torsoPitch: 18,
      hipOffset: [0, -0.14, 0.04],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        LeftUpperArm: { dir: [-0.45, 0.25, 0.85], twist: 45 },
        LeftLowerArm: { dir: [-0.32, 0.52, 0.79], twist: 55 },
        RightUpperArm: { dir: [0.45, 0.25, 0.85], twist: -45 },
        RightLowerArm: { dir: [0.32, 0.52, 0.79], twist: -55 },
      },
    };
    const cleaveRipOpen = {
      torsoYaw: 0,
      torsoPitch: 24,
      hipOffset: [0, -0.18, 0.20],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        LeftUpperArm: { dir: [0.85, -0.25, 0.46], twist: -35 },
        LeftLowerArm: { dir: [0.65, -0.35, 0.67], twist: -40 },
        RightUpperArm: { dir: [-0.85, -0.25, 0.46], twist: 35 },
        RightLowerArm: { dir: [-0.65, -0.35, 0.67], twist: 40 },
      },
    };
    const Cleave_Tear = this._buildClip("Cleave_Tear", [
      { t: 0.00, pose: SUKUNA_STANCE },
      { t: 0.09, pose: cleaveCrossed },
      { t: 0.19, pose: cleaveRipOpen },
      { t: 0.34, pose: cleaveRipOpen },
      { t: 0.60, pose: SUKUNA_STANCE },
    ]);

    // Dismantle: icy contemptuous point / slash flick
    const dismantleFlick = {
      torsoYaw: 34,
      torsoPitch: 4,
      hipOffset: [0, -0.04, 0.06],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        RightShoulder: [-0.34, 0.16, 0.92],
        RightUpperArm: { dir: [-0.14, 0.22, 0.96], twist: -20 },
        RightLowerArm: { dir: [0.22, 0.18, 0.95], twist: -70 },
        RightHand: { dir: [0.35, 0.15, 0.92], twist: -90 },
      },
    };
    const Shrine_Point = this._buildClip("Shrine_Point", [
      { t: 0.00, pose: SUKUNA_STANCE },
      { t: 0.10, pose: { ...dismantleFlick, torsoYaw: 18 } },
      { t: 0.24, pose: dismantleFlick },
      { t: 0.44, pose: SUKUNA_STANCE },
    ]);

    // Divine Flame (Fuga): iconic bow-draw flame compression -> piercing fire arrow loose!
    const fugaHoldOrb = {
      torsoYaw: -38,
      torsoPitch: 8,
      hipOffset: [0, -0.10, 0],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        LeftUpperArm: { dir: [0.22, 0.15, 0.96], twist: 20 },
        LeftLowerArm: { dir: [-0.18, 0.18, 0.96], twist: 35 },
        RightUpperArm: { dir: [-0.32, 0.12, 0.93], twist: -20 },
        RightLowerArm: { dir: [0.22, 0.18, 0.95], twist: -35 },
      },
    };
    const fugaBowPull = {
      torsoYaw: -62,
      torsoPitch: 4,
      hipOffset: [0, -0.11, -0.04],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        // Lead Left Arm aimed forward holding bow flame origin
        LeftUpperArm: { dir: [0.02, 0.18, 0.98], twist: 15 },
        LeftLowerArm: { dir: [0.02, 0.16, 0.98], twist: 20 },
        // Rear Right Arm pulling arrow string far back across ear/cheek!
        RightUpperArm: { dir: [-0.88, 0.22, -0.40], twist: -35 },
        RightLowerArm: { dir: [0.15, 0.28, -0.94], twist: -45 },
      },
    };
    const fugaRelease = {
      torsoYaw: 32,
      torsoPitch: 12,
      hipOffset: [0, -0.08, 0.14],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        RightUpperArm: { dir: [0.04, 0.16, 0.98], twist: -25 },
        RightLowerArm: { dir: [0.02, 0.16, 0.98], twist: -25 },
      },
    };
    const Fuga_Draw = this._buildClip("Fuga_Draw", [
      { t: 0.00, pose: SUKUNA_STANCE },
      { t: 0.22, pose: fugaHoldOrb },
      { t: 0.72, pose: fugaBowPull },
      { t: 0.88, pose: fugaRelease },
      { t: 1.15, pose: SUKUNA_STANCE },
    ]);

    // Power-Up Aura Burst (King's Awakening / Infinity flare / Heavenly Restriction)
    const PowerUp_Roar = this._buildClip("PowerUp_Roar", [
      { t: 0.00, pose: SUKUNA_STANCE },
      {
        t: 0.18,
        pose: {
          torsoYaw: 0,
          torsoPitch: -18,
          hipOffset: [0, -0.12, 0],
          limbs: {
            ...SUKUNA_STANCE.limbs,
            LeftUpperArm: { dir: [0.85, -0.35, -0.35], twist: 20 },
            LeftLowerArm: { dir: [0.52, -0.55, 0.65], twist: 15 },
            RightUpperArm: { dir: [-0.85, -0.35, -0.35], twist: -20 },
            RightLowerArm: { dir: [-0.52, -0.55, 0.65], twist: -15 },
          },
        },
      },
      { t: 0.52, pose: SUKUNA_STANCE },
    ]);

    // ==================== TOJI FUSHIGURO ASSASSIN & ISOH ANIMATIONS ====================
    const TOJI_STANCE = {
      torsoYaw: -24,
      torsoPitch: 13,
      hipOffset: [0, -0.09, 0.03],
      limbs: {
        ...SUKUNA_STANCE.limbs,
        LeftUpperLeg: [0.22, -0.82, 0.52],
        RightUpperLeg: [-0.24, -0.82, -0.52],
        LeftUpperArm: { dir: [0.36, -0.58, 0.72], twist: 22 },
        LeftLowerArm: { dir: [-0.14, 0.52, 0.84], twist: 35 },
        LeftHand: { dir: [-0.10, 0.58, 0.80], twist: 30 },
        RightUpperArm: { dir: [-0.46, -0.70, 0.52], twist: -18 },
        RightLowerArm: { dir: [-0.25, -0.45, 0.85], twist: -35 },
        RightHand: { dir: [-0.12, -0.35, 0.92], twist: -40 },
      },
    };
    const Idle_Toji = this._buildClip("Idle_Toji", [
      { t: 0.00, pose: TOJI_STANCE },
      { t: 0.55, pose: { ...TOJI_STANCE, torsoPitch: 16, hipOffset: [0, -0.12, 0.05] } },
      { t: 1.10, pose: TOJI_STANCE },
    ]);

    const Toji_Heavenly_Dash = this._buildClip("Toji_Heavenly_Dash", [
      { t: 0.00, pose: TOJI_STANCE },
      {
        t: 0.09,
        pose: {
          torsoYaw: -28,
          torsoPitch: 32,
          hipOffset: [0, -0.16, 0.14],
          limbs: {
            ...TOJI_STANCE.limbs,
            RightUpperArm: { dir: [-0.42, -0.48, -0.76], twist: -22 },
            RightLowerArm: { dir: [-0.24, -0.58, -0.78], twist: -25 },
            RightHand: { dir: [-0.15, -0.62, -0.76], twist: -30 },
            LeftUpperArm: { dir: [0.34, 0.25, 0.90], twist: 20 },
          },
        },
      },
      { t: 0.34, pose: TOJI_STANCE },
    ]);

    const Toji_FuryCut_Windup = this._buildClip("Toji_FuryCut_Windup", [
      { t: 0.00, pose: TOJI_STANCE },
      {
        t: 0.18,
        pose: {
          torsoYaw: -48,
          torsoPitch: 20,
          hipOffset: [0, -0.18, -0.05],
          limbs: {
            ...TOJI_STANCE.limbs,
            RightUpperArm: { dir: [-0.62, -0.35, -0.68], twist: -28 },
            RightLowerArm: { dir: [-0.30, -0.48, -0.82], twist: -35 },
            RightHand: { dir: [-0.18, -0.52, -0.83], twist: -40 },
          },
        },
      },
      {
        t: 0.40,
        pose: {
          torsoYaw: -52,
          torsoPitch: 22,
          hipOffset: [0, -0.19, -0.06],
          limbs: {
            ...TOJI_STANCE.limbs,
            RightUpperArm: { dir: [-0.66, -0.32, -0.66], twist: -30 },
            RightLowerArm: { dir: [-0.32, -0.44, -0.84], twist: -40 },
          },
        },
      },
    ]);

    const furyBlitzSwipe = {
      torsoYaw: 52,
      torsoPitch: 14,
      torsoRoll: -12,
      hipOffset: [0, -0.12, 0.15],
      limbs: {
        ...TOJI_STANCE.limbs,
        RightUpperArm: { dir: [0.58, 0.24, 0.78], twist: 55 },
        RightLowerArm: { dir: [0.54, 0.18, 0.82], twist: 72 },
        RightHand: { dir: [0.46, 0.15, 0.87], twist: 82 },
        LeftUpperArm: { dir: [0.56, -0.42, -0.71], twist: 15 },
      },
    };
    const Toji_FuryCut_Blitz = this._buildClip("Toji_FuryCut_Blitz", [
      { t: 0.00, pose: Toji_FuryCut_Windup.tracks.length ? { ...TOJI_STANCE, torsoYaw: -40, limbs: { ...TOJI_STANCE.limbs, RightUpperArm: { dir: [-0.62, -0.30, -0.70], twist: -25 } } } : TOJI_STANCE },
      { t: 0.08, pose: furyBlitzSwipe },
      { t: 0.20, pose: furyBlitzSwipe },
      { t: 0.34, pose: TOJI_STANCE },
    ]);

    const furyFinishImpale = {
      torsoYaw: 34,
      torsoPitch: 18,
      hipOffset: [0, -0.14, 0.22],
      limbs: {
        ...TOJI_STANCE.limbs,
        RightShoulder: [-0.28, 0.14, 0.94],
        RightUpperArm: { dir: [0.06, 0.16, 0.98], twist: -24 },
        RightLowerArm: { dir: [0.04, 0.14, 0.99], twist: -30 },
        RightHand: { dir: [0.02, 0.12, 0.99], twist: -36 },
        LeftUpperArm: { dir: [0.52, -0.45, -0.72], twist: 20 },
      },
    };
    const Toji_FuryCut_Finisher = this._buildClip("Toji_FuryCut_Finisher", [
      { t: 0.00, pose: { ...TOJI_STANCE, torsoYaw: -46, limbs: { ...TOJI_STANCE.limbs, RightUpperArm: { dir: [-0.68, -0.32, -0.66], twist: -20 } } } },
      { t: 0.16, pose: furyFinishImpale },
      { t: 0.42, pose: furyFinishImpale },
      { t: 0.60, pose: TOJI_STANCE },
    ]);

    return {
      Idle_Combat,
      Idle_Sukuna,
      Idle_Toji,
      Toji_Heavenly_Dash,
      Toji_FuryCut_Windup,
      Toji_FuryCut_Blitz,
      Toji_FuryCut_Finisher,
      Punch_Jab,
      Punch_Cross,
      Punch_Heavy,
      Kick_Low,
      Kick_Roundhouse,
      Launcher,
      Dash_Blitz,
      Air_Punch,
      Air_Kick,
      Guard_Block,
      Dodge_Slip,
      Hit_Flinch,
      Cast_Technique: Cast_Blue_Red,
      Cast_Purple,
      Claw_Slash_L,
      Claw_Slash_R,
      Predator_Sweep,
      Spin_Slash_Kick,
      Cleave_Tear,
      Shrine_Point,
      Fuga_Draw,
      PowerUp_Roar,
    };
  }
}
