/**
 * VFXManager.js
 * Object-pooled particle, ring, slash arc, Infinity distortion shell,
 * Sukuna Overdrive aura, Blue/Red/Hollow Purple, Dismantle blades,
 * Cleave Spiderweb ground fractures, and Divine Flame (Fuga) arrow & thermobaric nova.
 */

import * as THREE from "three";
import { FlipbookVFXPool } from "./FlipbookVFXPool.js";

const _VFX_M4 = new THREE.Matrix4();
const _VFX_Q = new THREE.Quaternion();
const _VFX_EUL = new THREE.Euler();
const _VFX_POS = new THREE.Vector3();
const _VFX_SCL = new THREE.Vector3();
const _VFX_COL = new THREE.Color();

export class VFXManager {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.ringPool = [];
    this.sparkSlots = [];
    this.slashPool = [];
    this.ghostPool = [];
    this.furyLinePool = [];
    this.abilityVisuals = new Map();
    this.qualityScale = 1.0;
    this._expiredIds = [];
    this._flyCursor = 0;

    this._initPools();
    this._ownsFlipbook = !options.flipbookPool;
    this.flipbook = options.flipbookPool || new FlipbookVFXPool(scene, { poolSize: 28 });
  }

  _addToScene(obj) {
    if (obj && typeof this.scene?.add === "function") {
      this.scene.add(obj);
    }
  }

  setQualityScale(scale = 1.0) {
    this.qualityScale = Math.max(0.35, Math.min(1.0, Number(scale) || 1.0));
  }

  _initPools() {
    this._sharedFuryCrimsonGeo = new THREE.PlaneGeometry(3.8, 0.085);
    this._sharedFurySilverGeo = new THREE.PlaneGeometry(3.9, 0.025);
    this._sharedOrbCrystalGeo = new THREE.IcosahedronGeometry(0.36, 0);
    this._sharedOrbRingGeo = new THREE.TorusGeometry(0.56, 0.045, 8, 28);
    this._sharedOrbPadGeo = new THREE.RingGeometry(0.65, 0.88, 24);
    this._sharedBlueCoreGeo = new THREE.SphereGeometry(0.42, 18, 14);
    this._sharedBlueGlowGeo = new THREE.SphereGeometry(0.64, 18, 14);
    this._sharedBlueRingGeo = new THREE.TorusGeometry(1.15, 0.05, 8, 36);
    this._sharedPurpleMiniGeo = new THREE.SphereGeometry(0.26, 14, 10);
    this._sharedPurpleCoreGeo = new THREE.SphereGeometry(0.85, 22, 16);
    this._sharedPurpleOuterGeo = new THREE.TorusGeometry(1.25, 0.09, 10, 36);
    this._sharedDismantleInnerGeo = new THREE.TorusGeometry(0.85, 0.045, 6, 20, Math.PI * 0.9);
    this._sharedDismantleOuterGeo = new THREE.TorusGeometry(0.92, 0.09, 6, 20, Math.PI * 0.95);
    this._sharedFugaCoreGeo = new THREE.SphereGeometry(0.32, 16, 12);
    this._sharedFugaHaloGeo = new THREE.SphereGeometry(0.62, 18, 14);
    this._sharedFugaArrowGeo = new THREE.ConeGeometry(0.28, 1.85, 12);
    this._sharedFugaRingGeo = new THREE.TorusGeometry(0.92, 0.055, 8, 32);

    const ringGeo = new THREE.TorusGeometry(0.48, 0.055, 10, 32);
    for (let i = 0; i < 22; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x3ad8ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.rotation.x = Math.PI / 2;
      mesh.visible = false;
      this._addToScene(mesh);
      this.ringPool.push({ mesh, mat, active: false, age: 0, duration: 0.3, maxScale: 2 });
    }

    // Instanced hit-spark bursts (collapses up to 64 sphere draw calls into 1 InstancedMesh call)
    const sphereGeo = new THREE.SphereGeometry(0.14, 12, 8);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this._instSparks = new THREE.InstancedMesh(sphereGeo, sparkMat, 64);
    this._instSparks.count = 0;
    this._instSparks.castShadow = false;
    this._instSparks.receiveShadow = false;
    this._instSparks.frustumCulled = false;
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < 64; i++) {
      this._instSparks.setColorAt(i, white);
      this.sparkSlots.push({
        active: false,
        age: 0,
        duration: 0.25,
        maxScale: 2,
        colorHex: 0x55ebff,
        scale: 0.5,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
      });
    }
    if (this._instSparks.instanceColor) this._instSparks.instanceColor.needsUpdate = true;
    this._addToScene(this._instSparks);

    // Instanced Fly Head Swarm (collapses 24-48 octahedral meshes into 1 draw call)
    const flyGeo = new THREE.OctahedronGeometry(0.085, 0);
    const flyMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.94 });
    this._instFlyHeads = new THREE.InstancedMesh(flyGeo, flyMat, 48);
    this._instFlyHeads.count = 0;
    this._instFlyHeads.castShadow = false;
    this._instFlyHeads.receiveShadow = false;
    this._instFlyHeads.frustumCulled = false;
    for (let i = 0; i < 48; i++) this._instFlyHeads.setColorAt(i, white);
    if (this._instFlyHeads.instanceColor) this._instFlyHeads.instanceColor.needsUpdate = true;
    this._addToScene(this._instFlyHeads);

    const slashGeo = new THREE.TorusGeometry(0.85, 0.045, 8, 28, Math.PI * 0.85);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x70f4ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(slashGeo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.visible = false;
      this._addToScene(mesh);
      this.slashPool.push({ mesh, mat, active: false, age: 0, duration: 0.22, spinVel: 4 });
    }

    const ghostGeo = new THREE.CapsuleGeometry(0.24, 1.05, 6, 12);
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x3fe0ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ghostGeo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.visible = false;
      this._addToScene(mesh);
      this.ghostPool.push({ mesh, mat, active: false, age: 0, duration: 0.26 });
    }

    // Pre-allocated Fury Cut slash lines pool (zero new Mesh/Group per hop)
    for (let i = 0; i < 16; i++) {
      const group = new THREE.Group();
      const crimsonBeam = new THREE.Mesh(
        this._sharedFuryCrimsonGeo,
        new THREE.MeshBasicMaterial({
          color: 0xff1e3e,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      crimsonBeam.castShadow = false;
      crimsonBeam.receiveShadow = false;
      crimsonBeam.userData.sharedGeo = true;
      const silverEdge = new THREE.Mesh(
        this._sharedFurySilverGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.98,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      silverEdge.castShadow = false;
      silverEdge.receiveShadow = false;
      silverEdge.userData.sharedGeo = true;
      group.add(crimsonBeam, silverEdge);
      group.visible = false;
      this._addToScene(group);
      this.furyLinePool.push({ group, active: false, age: 0, duration: 1.75 });
    }
  }

  async prewarm(renderer, scene, camera) {
    if (!renderer || !scene || !camera) return;
    camera.updateMatrixWorld?.(true);
    _VFX_POS.set(0, 0, -4).applyMatrix4(camera.matrixWorld);
    _VFX_M4.makeTranslation(_VFX_POS.x, _VFX_POS.y, _VFX_POS.z);

    const touched = [];
    for (const pool of [this.ringPool, this.slashPool, this.ghostPool, this.furyLinePool]) {
      const item = pool[0];
      const obj = item?.mesh || item?.group;
      if (obj && !item.active) {
        touched.push(obj);
        obj.position.copy(_VFX_POS);
        obj.visible = true;
      }
    }
    this._instSparks.setMatrixAt(0, _VFX_M4);
    this._instSparks.count = 1;
    this._instSparks.instanceMatrix.needsUpdate = true;

    this._instFlyHeads.setMatrixAt(0, _VFX_M4);
    this._instFlyHeads.count = 1;
    this._instFlyHeads.instanceMatrix.needsUpdate = true;

    try {
      if (typeof renderer.compileAsync === "function") {
        await renderer.compileAsync(scene, camera);
      } else if (typeof renderer.compile === "function") {
        renderer.compile(scene, camera);
      }
    } catch (_) {}

    if (this._ownsFlipbook) {
      this.flipbook?.prewarm?.(renderer, scene, camera);
    }

    for (const obj of touched) {
      obj.visible = false;
    }
    this._instSparks.count = 0;
    this._instFlyHeads.count = 0;
  }

  _acquire(pool) {
    for (const item of pool) {
      if (!item.active) return item;
    }
    return pool[0];
  }

  spawnRing(pos, colorHex = 0x3ad8ff, maxScale = 1.8, duration = 0.28, yOffset = 0.08, tiltX = Math.PI / 2) {
    const r = this._acquire(this.ringPool);
    r.active = true;
    r.age = 0;
    r.duration = duration;
    r.maxScale = maxScale;
    r.mat.color.setHex(colorHex);
    r.mat.opacity = 0.9;
    r.mesh.position.set(pos.x, (pos.y || 0) + yOffset, pos.z);
    r.mesh.rotation.set(tiltX, 0, Math.random() * Math.PI);
    r.mesh.scale.setScalar(0.35);
    r.mesh.visible = true;
  }

  spawnHitBurst(pos, colorHex = 0x56ecff, intensity = 1.0) {
    const clampedInt = Math.min(1.6, Math.max(0.4, Number(intensity) || 1.0));
    const core = this._acquire(this.sparkSlots);
    core.active = true;
    core.age = 0;
    core.duration = 0.16 + clampedInt * 0.06;
    core.maxScale = 1.0 + clampedInt * 0.85;
    core.vel.set(0, 0, 0);
    core.colorHex = colorHex;
    core.pos.set(pos.x, pos.y, pos.z);
    core.scale = 0.45;

    const count = Math.max(1, Math.min(8, Math.round((3 + clampedInt * 3) * this.qualityScale)));
    for (let i = 0; i < count; i++) {
      const sp = this._acquire(this.sparkSlots);
      sp.active = true;
      sp.age = 0;
      sp.duration = 0.22 + Math.random() * 0.14;
      sp.maxScale = 0.30;
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.8 + Math.random() * 4.2 * clampedInt;
      sp.vel.set(Math.cos(a) * spd, (Math.random() - 0.15) * 3.5, Math.sin(a) * spd);
      sp.colorHex = i % 2 === 0 ? colorHex : 0xffffff;
      sp.pos.set(pos.x, pos.y, pos.z);
      sp.scale = 0.38;
    }

    this.spawnRing(pos, colorHex, 1.15 + clampedInt * 0.72, 0.24, 0, Math.PI * (0.35 + Math.random() * 0.3));
    this.flipbook?.spawnImpactFlash?.(pos, colorHex, Math.min(1.45, 0.8 + clampedInt * 0.42), 0.22);
    if (clampedInt >= 1.1) {
      this.flipbook?.spawnSlashFlare?.(pos, Math.random() * Math.PI * 2, colorHex, 1.25, 0.20);
    }
  }

  spawnSpecialAuraBurst(pos, colorHex = 0x4be5ff, intensity = 1.2) {
    const clamped = Math.min(1.15, intensity);
    this.spawnRing(pos, colorHex, 2.5 * clamped, 0.44, 0.12, Math.PI / 2);
    this.spawnRing(pos, 0xffffff, 1.8 * clamped, 0.32, 1.0, Math.PI / 2);
    this.spawnHitBurst({ x: pos.x, y: (pos.y || 0) + 1.15, z: pos.z }, colorHex, Math.min(0.95, clamped));
  }

  spawnSlashArc(pos, yaw, colorHex = 0x62f2ff, isKick = false) {
    const s = this._acquire(this.slashPool);
    s.active = true;
    s.age = 0;
    s.duration = 0.20;
    s.spinVel = isKick ? 8.5 : 11.0;
    s.mat.color.setHex(colorHex);
    s.mat.opacity = 0.92;
    s.mesh.position.set(pos.x + Math.sin(yaw) * 0.45, pos.y + (isKick ? 1.15 : 1.32), pos.z + Math.cos(yaw) * 0.45);
    s.mesh.rotation.set(isKick ? 0.22 : -0.35, yaw - 0.6, isKick ? 0.25 : 0.75);
    s.mesh.scale.setScalar(isKick ? 1.35 : 1.0);
    s.mesh.visible = true;
    this.flipbook?.spawnSlashFlare?.(
      { x: pos.x + Math.sin(yaw) * 0.52, y: (pos.y || 0) + (isKick ? 1.12 : 1.28), z: pos.z + Math.cos(yaw) * 0.52 },
      yaw,
      colorHex,
      isKick ? 1.48 : 1.22,
      0.20
    );
  }

  spawnAfterimage(pos, colorHex = 0x3fe0ff) {
    const g = this._acquire(this.ghostPool);
    g.active = true;
    g.age = 0;
    g.duration = 0.28;
    g.mat.color.setHex(colorHex);
    g.mat.opacity = 0.48;
    g.mesh.position.set(pos.x, pos.y + 0.92, pos.z);
    g.mesh.visible = true;
  }

  createInfinityAuraMesh() {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.78, 2),
      new THREE.MeshBasicMaterial({
        color: 0x52e8ff,
        wireframe: true,
        transparent: true,
        opacity: 0.26,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shell.castShadow = false;
    shell.receiveShadow = false;
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.025, 8, 36),
      new THREE.MeshBasicMaterial({
        color: 0x9df8ff,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.castShadow = false;
    halo.receiveShadow = false;
    halo.rotation.x = Math.PI / 2;
    group.add(shell, halo);
    group.position.y = 1.05;
    group.visible = false;
    return { group, shell, halo };
  }

  createOverdriveAuraMesh() {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.84, 1),
      new THREE.MeshBasicMaterial({
        color: 0xff2848,
        wireframe: true,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shell.castShadow = false;
    shell.receiveShadow = false;
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.78, 0.036, 8, 36),
      new THREE.MeshBasicMaterial({
        color: 0xff9a38,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.castShadow = false;
    halo.receiveShadow = false;
    halo.rotation.x = Math.PI / 2;
    const crownRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.54, 0.024, 8, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff3b5c,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    crownRing.castShadow = false;
    crownRing.receiveShadow = false;
    crownRing.rotation.x = Math.PI / 2;
    crownRing.position.y = 0.72;
    group.add(shell, halo, crownRing);
    group.position.y = 0.95;
    group.visible = false;
    return { group, shell, halo, crownRing };
  }

  spawnBlueVortex(id, pos, duration) {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    const core = new THREE.Mesh(
      this._sharedBlueCoreGeo,
      new THREE.MeshBasicMaterial({ color: 0x05184a, transparent: true, opacity: 0.95 })
    );
    core.userData.sharedGeo = true;
    const glow = new THREE.Mesh(
      this._sharedBlueGlowGeo,
      new THREE.MeshBasicMaterial({
        color: 0x35c8ff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    glow.userData.sharedGeo = true;
    const ring1 = new THREE.Mesh(
      this._sharedBlueRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0x62ecff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring1.userData.sharedGeo = true;
    ring1.rotation.x = 0.8;
    const ring2 = ring1.clone();
    ring2.userData.sharedGeo = true;
    ring2.rotation.set(-0.7, 0.6, 0);

    group.add(core, glow, ring1, ring2);
    group.traverse((c) => { c.castShadow = false; c.receiveShadow = false; });
    this._addToScene(group);
    this.abilityVisuals.set(id, { type: "blue", group, ring1, ring2, age: 0, duration });
  }

  spawnRedBlast(pos) {
    this.spawnHitBurst(pos, 0xff2848, 2.2);
    this.spawnRing(pos, 0xff4262, 7.2, 0.42, 0.0, Math.PI / 2);
    this.spawnRing(pos, 0xff9ea8, 5.2, 0.34, 0.0, 0.3);
  }

  spawnHollowPurpleOrb(id, pos, prepTime) {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    const blueMini = new THREE.Mesh(
      this._sharedPurpleMiniGeo,
      new THREE.MeshBasicMaterial({ color: 0x38d0ff, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.9 })
    );
    blueMini.userData.sharedGeo = true;
    const redMini = new THREE.Mesh(
      this._sharedPurpleMiniGeo,
      new THREE.MeshBasicMaterial({ color: 0xff2c55, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.9 })
    );
    redMini.userData.sharedGeo = true;
    const purpleCore = new THREE.Mesh(
      this._sharedPurpleCoreGeo,
      new THREE.MeshBasicMaterial({ color: 0xb94eff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    purpleCore.userData.sharedGeo = true;
    const purpleOuter = new THREE.Mesh(
      this._sharedPurpleOuterGeo,
      new THREE.MeshBasicMaterial({ color: 0xe39cff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    purpleOuter.userData.sharedGeo = true;

    group.add(blueMini, redMini, purpleCore, purpleOuter);
    group.traverse((c) => { c.castShadow = false; c.receiveShadow = false; });
    this._addToScene(group);
    this.abilityVisuals.set(id, {
      type: "purple",
      group,
      blueMini,
      redMini,
      purpleCore,
      purpleOuter,
      age: 0,
      prepTime,
      launched: false,
    });
  }

  updateHollowPurpleOrb(id, pos, launched) {
    const vis = this.abilityVisuals.get(id);
    if (!vis) return;
    vis.group.position.set(pos.x, pos.y, pos.z);
    vis.launched = launched;
  }

  // ---- SUKUNA: DISMANTLE CRESCENT AIR SLASH BLADE ----
  spawnDismantleBlade(id, pos, yaw, tilt = 0) {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);
    group.rotation.y = yaw;

    const innerBlade = new THREE.Mesh(
      this._sharedDismantleInnerGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    innerBlade.userData.sharedGeo = true;
    innerBlade.rotation.set(Math.PI / 2 + tilt, 0, -Math.PI * 0.45);
    const outerBlade = new THREE.Mesh(
      this._sharedDismantleOuterGeo,
      new THREE.MeshBasicMaterial({ color: 0xff2848, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    outerBlade.userData.sharedGeo = true;
    outerBlade.rotation.set(Math.PI / 2 + tilt, 0, -Math.PI * 0.47);

    group.add(outerBlade, innerBlade);
    group.traverse((c) => { c.castShadow = false; c.receiveShadow = false; });
    this._addToScene(group);
    this.abilityVisuals.set(id, { type: "dismantle", group, age: 0 });
  }

  updateDismantleBlade(id, pos) {
    const vis = this.abilityVisuals.get(id);
    if (!vis) return;
    vis.group.position.set(pos.x, pos.y, pos.z);
  }

  setAbilityAutoMotion(id, dir, speed, launched = true) {
    const vis = this.abilityVisuals.get(id);
    if (!vis) return;
    vis.launched = launched;
    if (dir && speed) {
      vis.autoVel = { x: dir.x * speed, z: dir.z * speed };
      if (vis.type === "fuga" || vis.type === "dismantle") {
        vis.group.rotation.y = Math.atan2(dir.x, dir.z);
      }
    }
  }

  // ---- SUKUNA: CLEAVE SPIDERWEB FRACTURE DECS + MULTI-SLASH BURSTS ----
  spawnCleaveSpiderweb(id, pos, radius) {
    const group = new THREE.Group();
    group.position.set(pos.x, 0.11, pos.z);

    // Web rings + radial crack spokes
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff324c,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (const r of [radius * 0.35, radius * 0.65, radius * 0.95]) {
      const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.05, r + 0.05, 24), ringMat.clone());
      m.rotation.x = -Math.PI / 2;
      group.add(m);
    }
    const spokeGeo = new THREE.BoxGeometry(0.06, 0.02, radius * 1.9);
    for (let k = 0; k < 6; k++) {
      const spoke = new THREE.Mesh(spokeGeo, ringMat.clone());
      spoke.rotation.y = (k / 6) * Math.PI;
      group.add(spoke);
    }
    this.scene.add(group);
    this.abilityVisuals.set(id, { type: "cleave_web", group, age: 0, duration: 0.95 });
    this.spawnRing(pos, 0xff2848, radius * 1.3, 0.35, 0.1, Math.PI / 2);
  }

  spawnCleaveSlashBurst(pos, isFinal = false) {
    for (let k = 0; k < (isFinal ? 4 : 2); k++) {
      const randYaw = Math.random() * Math.PI * 2;
      this.spawnSlashArc(
        { x: pos.x + (Math.random() - 0.5) * 1.1, y: pos.y + Math.random() * 0.9, z: pos.z + (Math.random() - 0.5) * 1.1 },
        randYaw,
        k % 2 === 0 ? 0xff2848 : 0xffaa44,
        isFinal
      );
    }
    this.spawnHitBurst({ x: pos.x, y: 1.05, z: pos.z }, isFinal ? 0xff9a38 : 0xff2848, isFinal ? 1.85 : 1.0);
  }

  // ---- SUKUNA: DIVINE FLAME (FUGA) CORE + HELLFIRE ARROW + THERMOBARIC NOVA ----
  spawnFugaOrb(id, pos, prepTime) {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    const whiteCore = new THREE.Mesh(
      this._sharedFugaCoreGeo,
      new THREE.MeshBasicMaterial({ color: 0xfff4c2, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    whiteCore.userData.sharedGeo = true;
    const infernoHalo = new THREE.Mesh(
      this._sharedFugaHaloGeo,
      new THREE.MeshBasicMaterial({ color: 0xff5a12, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    infernoHalo.userData.sharedGeo = true;
    const arrowShaft = new THREE.Mesh(
      this._sharedFugaArrowGeo,
      new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    arrowShaft.userData.sharedGeo = true;
    arrowShaft.rotation.x = Math.PI / 2;
    const fireRing = new THREE.Mesh(
      this._sharedFugaRingGeo,
      new THREE.MeshBasicMaterial({ color: 0xff7a22, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    fireRing.userData.sharedGeo = true;

    group.add(whiteCore, infernoHalo, arrowShaft, fireRing);
    group.traverse((c) => { c.castShadow = false; c.receiveShadow = false; });
    this._addToScene(group);
    this.abilityVisuals.set(id, {
      type: "fuga",
      group,
      whiteCore,
      infernoHalo,
      arrowShaft,
      fireRing,
      age: 0,
      prepTime,
      launched: false,
    });
  }

  updateFugaOrb(id, pos, dir, launched) {
    const vis = this.abilityVisuals.get(id);
    if (!vis) return;
    vis.group.position.set(pos.x, pos.y, pos.z);
    if (dir) {
      vis.group.rotation.y = Math.atan2(dir.x, dir.z);
    }
    vis.launched = launched;
  }

  spawnFugaDetonation(pos, radius) {
    const uid = `fuga_nova_${Date.now()}_${Math.random()}`;
    const group = new THREE.Group();
    group.position.set(pos.x, 0.05, pos.z);

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.52, radius * 0.72, 13.0, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff6218,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    pillar.position.y = 6.5;

    const corePillar = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.24, radius * 0.36, 14.0, 16),
      new THREE.MeshBasicMaterial({
        color: 0xffe49c,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    corePillar.position.y = 7.0;

    group.add(pillar, corePillar);
    this.scene.add(group);
    this.abilityVisuals.set(uid, { type: "fuga_nova", group, pillar, corePillar, age: 0, duration: 0.95 });

    this.spawnRing(pos, 0xff5a12, radius * 2.1, 0.55, 0.12, Math.PI / 2);
    this.spawnRing(pos, 0xffcc66, radius * 1.4, 0.44, 0.5, Math.PI / 2);
    this.spawnHitBurst({ x: pos.x, y: 1.8, z: pos.z }, 0xff7e22, 3.0);
  }

  removeAbilityVisual(id) {
    const vis = this.abilityVisuals.get(id);
    if (!vis) return;
    if (vis.group) {
      if (vis.group.parent) vis.group.parent.remove(vis.group);
      vis.group.traverse((o) => {
        if (o.geometry && !o.userData?.sharedGeo) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) m.dispose?.();
        }
      });
    }
    this.abilityVisuals.delete(id);
  }

  // ---- BLACK FLASH CRACKLING LIGHTNING IMPACT ----
  spawnBlackFlash(pos) {
    this.spawnHitBurst(pos, 0x050108, 2.2);
    this.spawnHitBurst(pos, 0xff1638, 1.9);
    this.spawnRing(pos, 0xff1638, 5.2, 0.36, 0.05, Math.PI / 2);
    this.spawnRing(pos, 0x09020e, 3.8, 0.30, 0.05, 0.35);
    for (let k = 0; k < 5; k++) {
      this.spawnSlashArc(pos, (k / 5) * Math.PI * 2, k % 2 === 0 ? 0xff183a : 0xffffff, true);
    }
    this.flipbook?.spawnMagicSigil?.(pos, 0xff183a, 2.35, 0.38, false);
    this.flipbook?.spawnFlameBurst?.(pos, 0xff2848, 1.65, 0.32);
  }

  // ---- DYNAMIC ISOH BLADE RIBBON TRAIL (ISOH_BladeBase -> ISOH_BladeTip) ----
  updateBladeRibbon(id, basePos, tipPos, active, intense = false, variant = "crimson") {
    let rib = this.abilityVisuals.get(`rib_${id}`);
    if (!rib) {
      const segs = 12;
      const positions = new Float32Array(segs * 2 * 3);
      const colors = new Float32Array(segs * 2 * 3);
      const indices = [];
      for (let i = 0; i < segs - 1; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geo.setIndex(indices);
      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      rib = {
        type: "blade_ribbon",
        group: mesh,
        mesh,
        geo,
        mat,
        segs,
        history: [],
        age: 0,
        lastActiveAge: 0,
        active: false,
      };
      this.abilityVisuals.set(`rib_${id}`, rib);
    }

    if (active && basePos && tipPos) {
      rib.history.unshift({
        bx: basePos.x, by: basePos.y, bz: basePos.z,
        tx: tipPos.x, ty: tipPos.y, tz: tipPos.z,
      });
      if (rib.history.length > rib.segs) rib.history.length = rib.segs;
      rib.active = true;
      rib.lastActiveAge = rib.age;
    } else {
      rib.active = false;
      if (rib.history.length > 0 && rib.age - rib.lastActiveAge > 0.03) {
        rib.history.pop();
      }
    }

    const len = rib.history.length;
    if (len < 2) {
      rib.mesh.visible = false;
      return;
    }
    rib.mesh.visible = true;
    rib.mat.opacity = intense ? 0.96 : 0.78;
    const posAttr = rib.geo.attributes.position;
    const colAttr = rib.geo.attributes.color;
    for (let i = 0; i < rib.segs; i++) {
      const sample = rib.history[Math.min(i, len - 1)];
      const fade = Math.max(0, 1 - i / Math.max(1, len));
      posAttr.setXYZ(i * 2, sample.bx, sample.by, sample.bz);
      posAttr.setXYZ(i * 2 + 1, sample.tx, sample.ty, sample.tz);
      if (variant === "frost") {
        // Icy Leviathan frost edge gradient
        colAttr.setXYZ(i * 2, (intense ? 0.20 : 0.10) * fade, (intense ? 0.85 : 0.65) * fade, 1.0 * fade);
        colAttr.setXYZ(i * 2 + 1, 0.90 * fade, 0.97 * fade, 1.0 * fade);
      } else if (variant === "rage") {
        // Fiery Spartan Rage amber-crimson edge gradient
        colAttr.setXYZ(i * 2, 1.0 * fade, (intense ? 0.25 : 0.14) * fade, 0.05 * fade);
        colAttr.setXYZ(i * 2 + 1, 1.0 * fade, 0.82 * fade, 0.28 * fade);
      } else {
        // Deep crimson base -> gleaming silver-crimson tip!
        colAttr.setXYZ(i * 2, (intense ? 0.95 : 0.75) * fade, 0.05 * fade, 0.14 * fade);
        colAttr.setXYZ(i * 2 + 1, 1.0 * fade, (intense ? 0.85 : 0.45) * fade, (intense ? 0.90 : 0.55) * fade);
      }
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  // ---- FLY HEAD SWARM CLOUD (InstancedMesh: 24 flies in 1 shared draw call) ----
  spawnFlyHeadSwarm(id, pos, duration = 3.0) {
    const flies = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r = 0.55 + (i % 5) * 0.24;
      flies.push({
        a,
        r,
        spd: 3.8 + (i % 4) * 1.1,
        yOff: ((i % 7) - 3) * 0.16,
        colorHex: i % 3 === 0 ? 0xff2848 : 0x1a0c24,
        rotY: (i / 24) * Math.PI,
      });
    }
    this.abilityVisuals.set(id, {
      type: "flyhead_swarm",
      center: { x: pos.x, y: pos.y || 0, z: pos.z },
      flies,
      age: 0,
      duration,
    });
  }

  // ---- CHAIN OF A THOUSAND MILES SWEEP ----
  spawnChainWhip(id, pos, yaw, radius = 5.0) {
    const group = new THREE.Group();
    group.position.set(pos.x, 1.05, pos.z);
    group.rotation.y = yaw;
    const sweepArc = new THREE.Mesh(
      new THREE.RingGeometry(1.2, radius, 28, 1, -Math.PI * 0.5, Math.PI),
      new THREE.MeshBasicMaterial({
        color: 0xdc1e3c,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    sweepArc.rotation.x = -Math.PI / 2;
    const edgeArc = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.14, radius + 0.06, 28, 1, -Math.PI * 0.5, Math.PI),
      new THREE.MeshBasicMaterial({
        color: 0xeaf2ff,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    edgeArc.rotation.x = -Math.PI / 2;
    group.add(sweepArc, edgeArc);
    group.traverse((c) => { c.castShadow = false; c.receiveShadow = false; });
    this._addToScene(group);
    this.abilityVisuals.set(id, { type: "chain_whip", group, sweepArc, edgeArc, age: 0, duration: 0.42 });
  }

  // ---- FURY CUT CRISSCROSS SLASH DOME (Pre-pooled) ----
  spawnFurySlashLine(targetPos) {
    const item = this._acquire(this.furyLinePool);
    item.active = true;
    item.age = 0;
    item.duration = 1.75;
    item.group.position.set(targetPos.x, targetPos.y, targetPos.z);
    item.group.rotation.set((Math.random() - 0.5) * 2.2, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 2.2);
    item.group.scale.set(1, 1, 1);
    item.group.visible = true;
  }

  shatterFurySlashDome(centerPos) {
    for (let i = 0; i < this.furyLinePool.length; i++) {
      const fl = this.furyLinePool[i];
      fl.active = false;
      fl.group.visible = false;
    }
    this.spawnHitBurst(centerPos, 0xff2244, 2.8);
    this.spawnRing(centerPos, 0xffd2d8, 6.8, 0.48, 0.1, Math.PI / 2);
  }

  // ---- INTERACTIVE 3D ARENA POWER-UP RELIC ORBS ----
  syncArenaPowerUps(pickups = [], dt = 0.016) {
    if (!this._livePuIds) this._livePuIds = new Set();
    this._livePuIds.clear();
    for (let i = 0; i < pickups.length; i++) {
      this._livePuIds.add(`puvis_${pickups[i].uid}`);
    }
    this._expiredIds.length = 0;
    for (const [id, vis] of this.abilityVisuals.entries()) {
      if (vis.type === "powerup_orb" && !this._livePuIds.has(id)) {
        this._expiredIds.push(id);
      }
    }
    for (let i = 0; i < this._expiredIds.length; i++) {
      this.removeAbilityVisual(this._expiredIds[i]);
    }
    const colors = {
      black_flash: 0xff1e3c,
      ce_surge: 0x38e2ff,
      rct_heal: 0x38f29e,
      speed_frenzy: 0xc268ff,
    };
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      const id = `puvis_${p.uid}`;
      let vis = this.abilityVisuals.get(id);
      if (!vis) {
        const col = colors[p.type] || 0x38e2ff;
        const group = new THREE.Group();
        const crystal = new THREE.Mesh(
          this._sharedOrbCrystalGeo,
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending })
        );
        crystal.userData.sharedGeo = true;
        crystal.castShadow = false;
        crystal.receiveShadow = false;
        crystal.position.y = 0.95;
        const ring = new THREE.Mesh(
          this._sharedOrbRingGeo,
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        ring.userData.sharedGeo = true;
        ring.castShadow = false;
        ring.receiveShadow = false;
        ring.position.y = 0.95;
        const padRing = new THREE.Mesh(
          this._sharedOrbPadGeo,
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
        );
        padRing.userData.sharedGeo = true;
        padRing.castShadow = false;
        padRing.receiveShadow = false;
        padRing.rotation.x = -Math.PI / 2;
        padRing.position.y = 0.11;
        group.add(crystal, ring, padRing);
        this._addToScene(group);
        vis = { type: "powerup_orb", group, crystal, ring, age: p.age || 0 };
        this.abilityVisuals.set(id, vis);
      }
      vis.group.position.set(p.x, 0, p.z);
      vis.crystal.rotation.y += dt * 2.4;
      vis.crystal.position.y = 0.95 + Math.sin(vis.age * 3.8) * 0.16;
      vis.ring.rotation.x += dt * 2.8;
      vis.ring.rotation.y -= dt * 1.9;
      vis.ring.position.y = vis.crystal.position.y;
    }
  }

  clearAbilityVisuals() {
    for (const id of [...this.abilityVisuals.keys()]) {
      this.removeAbilityVisual(id);
    }
    for (let i = 0; i < this.furyLinePool.length; i++) {
      this.furyLinePool[i].active = false;
      this.furyLinePool[i].group.visible = false;
    }
    for (let i = 0; i < this.sparkSlots.length; i++) {
      this.sparkSlots[i].active = false;
    }
    if (this._instSparks) this._instSparks.count = 0;
    if (this._instFlyHeads) this._instFlyHeads.count = 0;
    if (this._ownsFlipbook) this.flipbook?.clear?.();
  }

  update(dt, camera = null) {
    for (let i = 0; i < this.ringPool.length; i++) {
      const r = this.ringPool[i];
      if (!r.active) continue;
      r.age += dt;
      const t = Math.min(1, r.age / r.duration);
      const sc = 0.4 + r.maxScale * (1 - Math.pow(1 - t, 2));
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = (1 - t) * 0.68;
      if (r.age >= r.duration) {
        r.active = false;
        r.mesh.visible = false;
      }
    }

    let sparkCount = 0;
    for (let i = 0; i < this.sparkSlots.length; i++) {
      const sp = this.sparkSlots[i];
      if (!sp.active) continue;
      sp.age += dt;
      if (sp.age >= sp.duration) {
        sp.active = false;
        continue;
      }
      const t = Math.min(1, sp.age / sp.duration);
      sp.pos.addScaledVector(sp.vel, dt);
      const sc = (0.5 + sp.maxScale * t) * Math.max(0.05, 1 - t);
      _VFX_Q.identity();
      _VFX_SCL.setScalar(sc);
      _VFX_M4.compose(sp.pos, _VFX_Q, _VFX_SCL);
      this._instSparks.setMatrixAt(sparkCount, _VFX_M4);
      this._instSparks.setColorAt(sparkCount, _VFX_COL.setHex(sp.colorHex));
      sparkCount += 1;
    }
    this._instSparks.count = sparkCount;
    if (sparkCount > 0) {
      this._instSparks.instanceMatrix.needsUpdate = true;
      if (this._instSparks.instanceColor) this._instSparks.instanceColor.needsUpdate = true;
    }

    for (let i = 0; i < this.slashPool.length; i++) {
      const s = this.slashPool[i];
      if (!s.active) continue;
      s.age += dt;
      const t = Math.min(1, s.age / s.duration);
      s.mesh.rotation.z += s.spinVel * dt;
      s.mat.opacity = (1 - t) * 0.92;
      if (s.age >= s.duration) {
        s.active = false;
        s.mesh.visible = false;
      }
    }

    for (let i = 0; i < this.ghostPool.length; i++) {
      const g = this.ghostPool[i];
      if (!g.active) continue;
      g.age += dt;
      const t = Math.min(1, g.age / g.duration);
      g.mat.opacity = (1 - t) * 0.48;
      if (g.age >= g.duration) {
        g.active = false;
        g.mesh.visible = false;
      }
    }

    for (let i = 0; i < this.furyLinePool.length; i++) {
      const fl = this.furyLinePool[i];
      if (!fl.active) continue;
      fl.age += dt;
      const t = Math.min(1, fl.age / fl.duration);
      fl.group.scale.set(1.0 + t * 0.12, 1.0 - t * 0.25, 1.0);
      if (fl.age >= fl.duration) {
        fl.active = false;
        fl.group.visible = false;
      }
    }

    this._flyCursor = 0;
    this._expiredIds.length = 0;
    for (const [id, vis] of this.abilityVisuals.entries()) {
      vis.age += dt;
      if (vis.autoVel && vis.launched && vis.group) {
        vis.group.position.x += vis.autoVel.x * dt;
        vis.group.position.z += vis.autoVel.z * dt;
      }
      if (vis.type === "blue") {
        vis.ring1.rotation.z += dt * 7.5;
        vis.ring2.rotation.y -= dt * 6.2;
        const pulse = 0.92 + Math.sin(vis.age * 16) * 0.12;
        vis.group.scale.setScalar(pulse);
        if (vis.age >= vis.duration + 0.15) this._expiredIds.push(id);
      } else if (vis.type === "purple") {
        const t = Math.min(1, vis.age / Math.max(0.05, vis.prepTime));
        if (!vis.launched) {
          const sep = (1 - t) * 0.95;
          const angle = vis.age * 10;
          vis.blueMini.position.set(Math.cos(angle) * sep, Math.sin(angle) * sep * 0.4, 0);
          vis.redMini.position.set(-Math.cos(angle) * sep, -Math.sin(angle) * sep * 0.4, 0);
          vis.purpleCore.material.opacity = t * 0.85;
          vis.purpleCore.scale.setScalar(0.3 + t * 0.7);
          vis.purpleOuter.material.opacity = t * 0.8;
        } else {
          vis.blueMini.visible = false;
          vis.redMini.visible = false;
          vis.purpleCore.material.opacity = 0.96;
          vis.purpleCore.scale.setScalar(1.35 + Math.sin(vis.age * 24) * 0.08);
          vis.purpleOuter.material.opacity = 0.9;
          vis.purpleOuter.rotation.x += dt * 9;
          vis.purpleOuter.rotation.y += dt * 7;
        }
      } else if (vis.type === "dismantle") {
        vis.group.scale.setScalar(1.0 + Math.sin(vis.age * 30) * 0.06);
      } else if (vis.type === "cleave_web") {
        const fade = Math.max(0, 1 - vis.age / vis.duration);
        vis.group.traverse((o) => {
          if (o.material) o.material.opacity = fade * 0.85;
        });
        if (vis.age >= vis.duration) this._expiredIds.push(id);
      } else if (vis.type === "fuga") {
        const t = Math.min(1, vis.age / Math.max(0.05, vis.prepTime));
        vis.fireRing.rotation.z += dt * 11;
        if (!vis.launched) {
          const comp = 0.35 + t * 0.85;
          vis.whiteCore.scale.setScalar(comp);
          vis.infernoHalo.scale.setScalar(comp * (1.05 + Math.sin(vis.age * 28) * 0.14));
          vis.fireRing.scale.setScalar(1.4 - t * 0.55);
          vis.arrowShaft.material.opacity = Math.max(0, (t - 0.55) * 1.9);
        } else {
          vis.whiteCore.scale.setScalar(1.25);
          vis.infernoHalo.scale.setScalar(1.65);
          vis.arrowShaft.material.opacity = 0.96;
          vis.arrowShaft.scale.set(1.3, 1.8, 1.3);
        }
      } else if (vis.type === "fuga_nova") {
        const t = Math.min(1, vis.age / vis.duration);
        const expand = 0.7 + t * 1.35;
        vis.pillar.scale.set(expand, 1.0 + t * 0.35, expand);
        vis.pillar.material.opacity = (1 - t) * 0.82;
        vis.corePillar.material.opacity = (1 - t) * 0.92;
        vis.pillar.rotation.y += dt * 4.5;
        if (vis.age >= vis.duration) this._expiredIds.push(id);
      } else if (vis.type === "flyhead_swarm") {
        for (let f = 0; f < vis.flies.length; f++) {
          const fl = vis.flies[f];
          fl.a += fl.spd * dt;
          fl.rotY += dt * 10;
          if (this._flyCursor < 48) {
            _VFX_POS.set(
              vis.center.x + Math.cos(fl.a) * fl.r,
              vis.center.y + fl.yOff + Math.sin(vis.age * 9 + fl.a) * 0.15,
              vis.center.z + Math.sin(fl.a) * fl.r
            );
            _VFX_EUL.set(0, fl.rotY, 0);
            _VFX_Q.setFromEuler(_VFX_EUL);
            _VFX_SCL.setScalar(1.0);
            _VFX_M4.compose(_VFX_POS, _VFX_Q, _VFX_SCL);
            this._instFlyHeads.setMatrixAt(this._flyCursor, _VFX_M4);
            this._instFlyHeads.setColorAt(this._flyCursor, _VFX_COL.setHex(fl.colorHex));
            this._flyCursor += 1;
          }
        }
        if (vis.age >= vis.duration) this._expiredIds.push(id);
      } else if (vis.type === "chain_whip") {
        const t = Math.min(1, vis.age / vis.duration);
        const sc = 0.35 + t * 0.85;
        vis.group.scale.set(sc, 1, sc);
        vis.sweepArc.material.opacity = (1 - t) * 0.75;
        vis.edgeArc.material.opacity = (1 - t) * 0.95;
        if (vis.age >= vis.duration) this._expiredIds.push(id);
      }
    }
    this._instFlyHeads.count = this._flyCursor;
    if (this._flyCursor > 0) {
      this._instFlyHeads.instanceMatrix.needsUpdate = true;
      if (this._instFlyHeads.instanceColor) this._instFlyHeads.instanceColor.needsUpdate = true;
    }
    for (let i = 0; i < this._expiredIds.length; i++) {
      this.removeAbilityVisual(this._expiredIds[i]);
    }
    if (this._ownsFlipbook) {
      this.flipbook?.update?.(dt, camera);
    }
  }
}
