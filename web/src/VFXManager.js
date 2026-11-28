/**
 * VFXManager.js
 * Object-pooled particle, ring, slash arc, Infinity distortion shell,
 * Sukuna Overdrive aura, Blue/Red/Hollow Purple, Dismantle blades,
 * Cleave Spiderweb ground fractures, and Divine Flame (Fuga) arrow & thermobaric nova.
 */

import * as THREE from "three";

export class VFXManager {
  constructor(scene) {
    this.scene = scene;
    this.ringPool = [];
    this.spherePool = [];
    this.slashPool = [];
    this.ghostPool = [];
    this.abilityVisuals = new Map();

    this._initPools();
  }

  _initPools() {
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
      mesh.rotation.x = Math.PI / 2;
      mesh.visible = false;
      this.scene.add(mesh);
      this.ringPool.push({ mesh, mat, active: false, age: 0, duration: 0.3, maxScale: 2 });
    }

    const sphereGeo = new THREE.SphereGeometry(0.14, 14, 10);
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x55ebff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.spherePool.push({
        mesh,
        mat,
        active: false,
        age: 0,
        duration: 0.25,
        maxScale: 2,
        vel: new THREE.Vector3(),
      });
    }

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
      mesh.visible = false;
      this.scene.add(mesh);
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
      mesh.visible = false;
      this.scene.add(mesh);
      this.ghostPool.push({ mesh, mat, active: false, age: 0, duration: 0.26 });
    }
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
    const core = this._acquire(this.spherePool);
    core.active = true;
    core.age = 0;
    core.duration = 0.18 + intensity * 0.08;
    core.maxScale = 1.8 + intensity * 1.4;
    core.vel.set(0, 0, 0);
    core.mat.color.setHex(colorHex);
    core.mat.opacity = 0.95;
    core.mesh.position.set(pos.x, pos.y, pos.z);
    core.mesh.scale.setScalar(0.6);
    core.mesh.visible = true;

    const count = Math.min(8, Math.round(3 + intensity * 3));
    for (let i = 0; i < count; i++) {
      const sp = this._acquire(this.spherePool);
      sp.active = true;
      sp.age = 0;
      sp.duration = 0.22 + Math.random() * 0.14;
      sp.maxScale = 0.35;
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.8 + Math.random() * 4.2 * intensity;
      sp.vel.set(Math.cos(a) * spd, (Math.random() - 0.15) * 3.5, Math.sin(a) * spd);
      sp.mat.color.setHex(i % 2 === 0 ? colorHex : 0xffffff);
      sp.mat.opacity = 0.95;
      sp.mesh.position.set(pos.x, pos.y, pos.z);
      sp.mesh.scale.setScalar(0.45);
      sp.mesh.visible = true;
    }

    this.spawnRing(pos, colorHex, 1.3 + intensity * 0.9, 0.24, 0, Math.PI * (0.35 + Math.random() * 0.3));
  }

  spawnSpecialAuraBurst(pos, colorHex = 0x4be5ff, intensity = 1.2) {
    this.spawnRing(pos, colorHex, 2.8 * intensity, 0.48, 0.12, Math.PI / 2);
    this.spawnRing(pos, 0xffffff, 2.0 * intensity, 0.35, 1.0, Math.PI / 2);
    this.spawnHitBurst({ x: pos.x, y: (pos.y || 0) + 1.15, z: pos.z }, colorHex, intensity);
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
      new THREE.SphereGeometry(0.42, 18, 14),
      new THREE.MeshBasicMaterial({ color: 0x05184a, transparent: true, opacity: 0.95 })
    );
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(0.64, 18, 14),
      new THREE.MeshBasicMaterial({
        color: 0x35c8ff,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.05, 8, 36),
      new THREE.MeshBasicMaterial({
        color: 0x62ecff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring1.rotation.x = 0.8;
    const ring2 = ring1.clone();
    ring2.rotation.set(-0.7, 0.6, 0);

    group.add(core, glow, ring1, ring2);
    this.scene.add(group);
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
      new THREE.SphereGeometry(0.26, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0x38d0ff, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.9 })
    );
    const redMini = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xff2c55, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.9 })
    );
    const purpleCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 22, 16),
      new THREE.MeshBasicMaterial({ color: 0xb94eff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    const purpleOuter = new THREE.Mesh(
      new THREE.TorusGeometry(1.25, 0.09, 10, 36),
      new THREE.MeshBasicMaterial({ color: 0xe39cff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })
    );

    group.add(blueMini, redMini, purpleCore, purpleOuter);
    this.scene.add(group);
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
      new THREE.TorusGeometry(0.85, 0.045, 6, 20, Math.PI * 0.9),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    innerBlade.rotation.set(Math.PI / 2 + tilt, 0, -Math.PI * 0.45);
    const outerBlade = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.09, 6, 20, Math.PI * 0.95),
      new THREE.MeshBasicMaterial({ color: 0xff2848, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    outerBlade.rotation.set(Math.PI / 2 + tilt, 0, -Math.PI * 0.47);

    group.add(outerBlade, innerBlade);
    this.scene.add(group);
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
      new THREE.SphereGeometry(0.32, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff4c2, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    const infernoHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 18, 14),
      new THREE.MeshBasicMaterial({ color: 0xff5a12, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    const arrowShaft = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 1.85, 12),
      new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    arrowShaft.rotation.x = Math.PI / 2;
    const fireRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.92, 0.055, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xff7a22, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })
    );

    group.add(whiteCore, infernoHalo, arrowShaft, fireRing);
    this.scene.add(group);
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
    this.scene.remove(vis.group);
    vis.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    this.abilityVisuals.delete(id);
  }

  clearAbilityVisuals() {
    for (const id of [...this.abilityVisuals.keys()]) {
      this.removeAbilityVisual(id);
    }
  }

  update(dt) {
    for (const r of this.ringPool) {
      if (!r.active) continue;
      r.age += dt;
      const t = Math.min(1, r.age / r.duration);
      const sc = 0.4 + r.maxScale * (1 - Math.pow(1 - t, 2));
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = (1 - t) * 0.9;
      if (r.age >= r.duration) {
        r.active = false;
        r.mesh.visible = false;
      }
    }

    for (const sp of this.spherePool) {
      if (!sp.active) continue;
      sp.age += dt;
      const t = Math.min(1, sp.age / sp.duration);
      sp.mesh.position.addScaledVector(sp.vel, dt);
      sp.mesh.scale.setScalar(0.5 + sp.maxScale * t);
      sp.mat.opacity = (1 - t) * 0.95;
      if (sp.age >= sp.duration) {
        sp.active = false;
        sp.mesh.visible = false;
      }
    }

    for (const s of this.slashPool) {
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

    for (const g of this.ghostPool) {
      if (!g.active) continue;
      g.age += dt;
      const t = Math.min(1, g.age / g.duration);
      g.mat.opacity = (1 - t) * 0.48;
      if (g.age >= g.duration) {
        g.active = false;
        g.mesh.visible = false;
      }
    }

    for (const [id, vis] of this.abilityVisuals.entries()) {
      vis.age += dt;
      if (vis.autoVel && vis.launched) {
        vis.group.position.x += vis.autoVel.x * dt;
        vis.group.position.z += vis.autoVel.z * dt;
      }
      if (vis.type === "blue") {
        vis.ring1.rotation.z += dt * 7.5;
        vis.ring2.rotation.y -= dt * 6.2;
        const pulse = 0.92 + Math.sin(vis.age * 16) * 0.12;
        vis.group.scale.setScalar(pulse);
        if (vis.age >= vis.duration + 0.15) this.removeAbilityVisual(id);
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
        if (vis.age >= vis.duration) this.removeAbilityVisual(id);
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
        if (vis.age >= vis.duration) this.removeAbilityVisual(id);
      }
    }
  }
}
