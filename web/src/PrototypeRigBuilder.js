/**
 * PrototypeRigBuilder.js
 * Builds normalized 52-bone-compatible articulated 3D prototype rigs for playable
 * Multiverse preview fighters ("iron_man", "superman") so they deform cleanly with
 * CombatAnimationFactory and render crisply until dedicated .glb assets arrive.
 */

import * as THREE from "three";

const FINGER_PARTS = ["Thumb", "Index", "Middle", "Ring", "Little"];
const FINGER_SEGS = ["Proximal", "Intermediate", "Distal"];

function aimBoneY(bone, dirX, dirY, dirZ) {
  const targetDir = new THREE.Vector3(dirX, dirY, dirZ).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), targetDir);
  bone.quaternion.copy(q);
}

function buildTrackForBone(bone, times, swingSpecs) {
  const baseQ = bone.quaternion.clone();
  const values = [];
  const up = new THREE.Vector3(0, 1, 0);
  const qTmp = new THREE.Quaternion();
  for (const [ax, ay, az] of swingSpecs) {
    if (ax === 0 && ay === 0 && az === 0) {
      qTmp.copy(baseQ);
    } else {
      const e = new THREE.Euler(THREE.MathUtils.degToRad(ax), THREE.MathUtils.degToRad(ay), THREE.MathUtils.degToRad(az), "YXZ");
      qTmp.setFromEuler(e).multiply(baseQ);
    }
    // Keep axis reference valid
    void up;
    values.push(qTmp.x, qTmp.y, qTmp.z, qTmp.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values);
}

export function createPrototypeFighterGltf(profile) {
  const isIronMan = profile.id === "iron_man";
  const root = new THREE.Group();
  root.name = `Prototype_${profile.id}`;

  const bones = {};
  const addBone = (name, parent, x, y, z, dir = null) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(x, y, z);
    if (dir) aimBoneY(b, dir[0], dir[1], dir[2]);
    parent.add(b);
    bones[name] = b;
    return b;
  };

  // Standard 52-bone humanoid hierarchy (shared with GLB fighters)
  const hips = addBone("Hips", root, 0, 0.96, 0);
  const spine = addBone("Spine", hips, 0, 0.12, 0);
  const spine1 = addBone("Spine1", spine, 0, 0.14, 0);
  const chest = addBone("Chest", spine1, 0, 0.16, 0);
  const neck = addBone("Neck", chest, 0, 0.22, 0);
  const head = addBone("Head", neck, 0, 0.11, 0);

  const lSh = addBone("LeftShoulder", chest, 0.10, 0.16, 0, [0.95, 0.15, 0]);
  const lUpArm = addBone("LeftUpperArm", lSh, 0.12, 0.0, 0, [0.42, -0.90, 0]);
  const lLoArm = addBone("LeftLowerArm", lUpArm, 0, 0.28, 0, [0.22, -0.96, 0.15]);
  const lHand = addBone("LeftHand", lLoArm, 0, 0.24, 0, [0.2, -0.96, 0.1]);

  const rSh = addBone("RightShoulder", chest, -0.10, 0.16, 0, [-0.95, 0.15, 0]);
  const rUpArm = addBone("RightUpperArm", rSh, -0.12, 0.0, 0, [-0.42, -0.90, 0]);
  const rLoArm = addBone("RightLowerArm", rUpArm, 0, 0.28, 0, [-0.22, -0.96, 0.15]);
  const rHand = addBone("RightHand", rLoArm, 0, 0.24, 0, [-0.2, -0.96, 0.1]);

  for (const side of ["Left", "Right"]) {
    const handBone = side === "Left" ? lHand : rHand;
    for (const part of FINGER_PARTS) {
      let cur = handBone;
      for (const seg of FINGER_SEGS) {
        cur = addBone(`${side}${part}${seg}`, cur, 0, 0.025, 0);
      }
    }
  }

  const lUpLeg = addBone("LeftUpperLeg", hips, 0.10, -0.04, 0, [0.05, -0.99, 0]);
  const lLoLeg = addBone("LeftLowerLeg", lUpLeg, 0, 0.44, 0, [0, -1, 0]);
  const lFoot = addBone("LeftFoot", lLoLeg, 0, 0.42, 0, [0, -0.4, 0.9]);
  addBone("LeftToes", lFoot, 0, 0.10, 0);

  const rUpLeg = addBone("RightUpperLeg", hips, -0.10, -0.04, 0, [-0.05, -0.99, 0]);
  const rLoLeg = addBone("RightLowerLeg", rUpLeg, 0, 0.44, 0, [0, -1, 0]);
  const rFoot = addBone("RightFoot", rLoLeg, 0, 0.42, 0, [0, -0.4, 0.9]);
  addBone("RightToes", rFoot, 0, 0.10, 0);

  // Socket helpers matching Toji / weapon characters cleanly
  const rBase = new THREE.Object3D();
  rBase.name = "ISOH_BladeBase";
  rBase.position.set(0, 0.04, 0.02);
  rHand.add(rBase);
  const rTip = new THREE.Object3D();
  rTip.name = "ISOH_BladeTip";
  rTip.position.set(0, 0.16, 0.08);
  rHand.add(rTip);

  // Materials
  const primaryMat = new THREE.MeshStandardMaterial({
    color: isIronMan ? 0xa31621 : 0x1646a8,
    metalness: isIronMan ? 0.78 : 0.18,
    roughness: isIronMan ? 0.26 : 0.62,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: isIronMan ? 0xd9a441 : 0xbf1b2c,
    metalness: isIronMan ? 0.84 : 0.22,
    roughness: isIronMan ? 0.24 : 0.56,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: isIronMan ? 0x2a2f3a : 0x162447,
    metalness: isIronMan ? 0.55 : 0.15,
    roughness: 0.58,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: isIronMan ? 0x62f4ff : 0xffd84a,
    emissive: isIronMan ? 0x3ad8ff : 0xffaa28,
    emissiveIntensity: isIronMan ? 2.4 : 1.4,
    roughness: 0.2,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b99a, roughness: 0.62 });

  const addSeg = (parent, geo, mat, px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, name = "body_skin") => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.position.set(px, py, pz);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Torso & Pelvis
  addSeg(hips, new THREE.CylinderGeometry(0.145, 0.135, 0.18, 12), secondaryMat, 0, 0.02, 0);
  addSeg(spine, new THREE.CylinderGeometry(0.145, 0.135, 0.20, 12), primaryMat, 0, 0.08, 0);
  addSeg(chest, new THREE.BoxGeometry(0.36, 0.26, 0.22), primaryMat, 0, 0.10, 0);

  if (isIronMan) {
    // Glowing Arc Reactor + shoulder armor pauldrons + MK-85 faceplate
    addSeg(chest, new THREE.CylinderGeometry(0.055, 0.055, 0.03, 16), glowMat, 0, 0.12, 0.105, Math.PI / 2, 0, 0);
    addSeg(lSh, new THREE.SphereGeometry(0.095, 12, 10), primaryMat, 0.04, 0, 0);
    addSeg(rSh, new THREE.SphereGeometry(0.095, 12, 10), primaryMat, -0.04, 0, 0);
    addSeg(head, new THREE.SphereGeometry(0.115, 14, 12), primaryMat, 0, 0.11, 0, 0, 0, 0, "head");
    addSeg(head, new THREE.BoxGeometry(0.14, 0.15, 0.06), secondaryMat, 0, 0.105, 0.088, 0, 0, 0, "face");
    addSeg(head, new THREE.BoxGeometry(0.042, 0.016, 0.02), glowMat, 0.036, 0.125, 0.116, 0, 0, 0, "face");
    addSeg(head, new THREE.BoxGeometry(0.042, 0.016, 0.02), glowMat, -0.036, 0.125, 0.116, 0, 0, 0, "face");
  } else {
    // Superman emblem, gold belt, heroic hair + crimson cape
    addSeg(hips, new THREE.CylinderGeometry(0.152, 0.152, 0.045, 12), glowMat, 0, 0.09, 0);
    addSeg(chest, new THREE.CylinderGeometry(0.075, 0.015, 0.025, 5), glowMat, 0, 0.12, 0.11, Math.PI / 2, Math.PI, 0);
    addSeg(chest, new THREE.BoxGeometry(0.32, 0.72, 0.03), secondaryMat, 0, -0.22, -0.15, 0.16, 0, 0, "kimono");
    addSeg(neck, new THREE.CylinderGeometry(0.055, 0.065, 0.11, 10), skinMat, 0, 0.05, 0);
    addSeg(head, new THREE.SphereGeometry(0.115, 14, 12), skinMat, 0, 0.11, 0, 0, 0, 0, "face");
    addSeg(head, new THREE.SphereGeometry(0.122, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), darkMat, 0, 0.125, -0.01, -0.22, 0, 0, "hair");
  }

  // Arms
  for (const [upB, loB, handB] of [
    [lUpArm, lLoArm, lHand],
    [rUpArm, rLoArm, rHand],
  ]) {
    addSeg(upB, new THREE.CylinderGeometry(0.058, 0.052, 0.27, 10), primaryMat, 0, 0.14, 0);
    addSeg(loB, new THREE.CylinderGeometry(0.052, 0.044, 0.24, 10), secondaryMat, 0, 0.12, 0);
    addSeg(handB, new THREE.SphereGeometry(0.052, 10, 8), isIronMan ? primaryMat : skinMat, 0, 0.05, 0, 0, 0, 0, "hand");
    if (isIronMan) {
      addSeg(handB, new THREE.CylinderGeometry(0.028, 0.028, 0.02, 10), glowMat, 0, 0.06, 0.04, Math.PI / 2, 0, 0);
    }
  }

  // Legs & Boots
  for (const [uL, lL, fB] of [
    [lUpLeg, lLoLeg, lFoot],
    [rUpLeg, rLoLeg, rFoot],
  ]) {
    addSeg(uL, new THREE.CylinderGeometry(0.082, 0.068, 0.42, 10), primaryMat, 0, 0.21, 0);
    addSeg(lL, new THREE.CylinderGeometry(0.068, 0.052, 0.41, 10), secondaryMat, 0, 0.21, 0);
    addSeg(fB, new THREE.BoxGeometry(0.10, 0.08, 0.21), secondaryMat, 0, 0.05, 0.05, 0, 0, 0, "shoes");
  }

  root.updateMatrixWorld(true);

  // Build crisp baseline Walk/Run/Jump/Idle AnimationClips matching our bone orientation
  const walkClip = new THREE.AnimationClip("Walk", 0.72, [
    buildTrackForBone(hips, [0, 0.18, 0.36, 0.54, 0.72], [[0, 3, 0], [0, 0, 0], [0, -3, 0], [0, 0, 0], [0, 3, 0]]),
    buildTrackForBone(lUpLeg, [0, 0.18, 0.36, 0.54, 0.72], [[-28, 0, 0], [0, 0, 0], [24, 0, 0], [0, 0, 0], [-28, 0, 0]]),
    buildTrackForBone(rUpLeg, [0, 0.18, 0.36, 0.54, 0.72], [[24, 0, 0], [0, 0, 0], [-28, 0, 0], [0, 0, 0], [24, 0, 0]]),
    buildTrackForBone(lLoLeg, [0, 0.18, 0.36, 0.54, 0.72], [[6, 0, 0], [28, 0, 0], [10, 0, 0], [6, 0, 0], [6, 0, 0]]),
    buildTrackForBone(rLoLeg, [0, 0.18, 0.36, 0.54, 0.72], [[10, 0, 0], [6, 0, 0], [6, 0, 0], [28, 0, 0], [10, 0, 0]]),
    buildTrackForBone(lUpArm, [0, 0.18, 0.36, 0.54, 0.72], [[18, 0, 0], [0, 0, 0], [-18, 0, 0], [0, 0, 0], [18, 0, 0]]),
    buildTrackForBone(rUpArm, [0, 0.18, 0.36, 0.54, 0.72], [[-18, 0, 0], [0, 0, 0], [18, 0, 0], [0, 0, 0], [-18, 0, 0]]),
  ]);

  const runClip = new THREE.AnimationClip("Run", 0.52, [
    buildTrackForBone(chest, [0, 0.26, 0.52], [[14, 0, 0], [14, 0, 0], [14, 0, 0]]),
    buildTrackForBone(lUpLeg, [0, 0.13, 0.26, 0.39, 0.52], [[-44, 0, 0], [0, 0, 0], [38, 0, 0], [0, 0, 0], [-44, 0, 0]]),
    buildTrackForBone(rUpLeg, [0, 0.13, 0.26, 0.39, 0.52], [[38, 0, 0], [0, 0, 0], [-44, 0, 0], [0, 0, 0], [38, 0, 0]]),
    buildTrackForBone(lLoLeg, [0, 0.13, 0.26, 0.39, 0.52], [[14, 0, 0], [45, 0, 0], [18, 0, 0], [14, 0, 0], [14, 0, 0]]),
    buildTrackForBone(rLoLeg, [0, 0.13, 0.26, 0.39, 0.52], [[18, 0, 0], [14, 0, 0], [14, 0, 0], [45, 0, 0], [18, 0, 0]]),
    buildTrackForBone(lUpArm, [0, 0.13, 0.26, 0.39, 0.52], [[34, 0, 0], [0, 0, 0], [-32, 0, 0], [0, 0, 0], [34, 0, 0]]),
    buildTrackForBone(rUpArm, [0, 0.13, 0.26, 0.39, 0.52], [[-32, 0, 0], [0, 0, 0], [34, 0, 0], [0, 0, 0], [-32, 0, 0]]),
  ]);

  const jumpClip = new THREE.AnimationClip("Jump", 0.5, [
    buildTrackForBone(lUpLeg, [0, 0.25, 0.5], [[-36, 0, 0], [-28, 0, 0], [-14, 0, 0]]),
    buildTrackForBone(lLoLeg, [0, 0.25, 0.5], [[48, 0, 0], [38, 0, 0], [16, 0, 0]]),
    buildTrackForBone(rUpLeg, [0, 0.25, 0.5], [[-18, 0, 0], [-12, 0, 0], [-8, 0, 0]]),
  ]);

  const idleClip = new THREE.AnimationClip("Idle", 1.2, [
    buildTrackForBone(chest, [0, 0.6, 1.2], [[0, 0, 0], [2.5, 0, 0], [0, 0, 0]]),
  ]);

  return {
    scene: root,
    animations: [idleClip, walkClip, runClip, jumpClip],
    isPrototypeProxy: true,
  };
}
