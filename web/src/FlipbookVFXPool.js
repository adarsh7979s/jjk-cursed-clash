/**
 * FlipbookVFXPool.js
 * 60 FPS GPU-friendly animated UV flipbook + AdditiveBlending sprite pool driven by
 * the CC0 Kenney Particle Pack (`vfx_flipbook_atlas.png` 4x4 atlas: flame, spark, slash, magic).
 * Shares ONE GPU texture across all pooled quads with zero per-frame allocations.
 */

import * as THREE from "three";

export const FLIPBOOK_ROWS = {
  flame: 0,
  spark: 1,
  slash: 2,
  magic: 3,
};

const ATLAS_CELL = 0.25;
const ATLAS_PAD = 0.004;

function _createAtlasTexture(url) {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof THREE.TextureLoader !== "function") {
    const data = new Uint8Array([255, 255, 255, 255]);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.needsUpdate = true;
    return tex;
  }
  const loader = new THREE.TextureLoader();
  const tex = loader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  return tex;
}

export function computeAtlasCellUVs(row, col) {
  const r = Math.max(0, Math.min(3, row | 0));
  const c = Math.max(0, Math.min(3, col | 0));
  const u0 = c * ATLAS_CELL + ATLAS_PAD;
  const u1 = (c + 1) * ATLAS_CELL - ATLAS_PAD;
  // GL textures flipY=true -> row 0 (top of image) occupies v in [0.75, 1.0]
  const v1 = 1.0 - r * ATLAS_CELL - ATLAS_PAD;
  const v0 = 1.0 - (r + 1) * ATLAS_CELL + ATLAS_PAD;
  return { u0, u1, v0, v1 };
}

export class FlipbookVFXPool {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.poolSize = options.poolSize || 28;
    this.atlasUrl = options.atlasUrl || "./assets/vfx/vfx_flipbook_atlas.png";
    this.atlasTex = _createAtlasTexture(this.atlasUrl);
    this.slots = [];
    this._cursor = 0;
    this._tmpQ = new THREE.Quaternion();
    this._tmpEuler = new THREE.Euler();
    this._initPool();
  }

  _initPool() {
    for (let i = 0; i < this.poolSize; i++) {
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({
        map: this.atlasTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.visible = false;
      if (this.scene && typeof this.scene.add === "function") {
        this.scene.add(mesh);
      }
      this.slots.push({
        active: false,
        mesh,
        geo,
        mat,
        row: 0,
        col: -1,
        age: 0,
        duration: 0.28,
        startScale: 0.5,
        endScale: 1.5,
        baseOpacity: 0.88,
        spinSpeed: 0,
        spinAngle: 0,
        loops: 1,
        mode: "billboard",
        vel: new THREE.Vector3(),
      });
    }
  }

  _applyCellUV(slot, row, col) {
    if (slot.row === row && slot.col === col) return;
    slot.row = row;
    slot.col = col;
    const { u0, u1, v0, v1 } = computeAtlasCellUVs(row, col);
    const uv = slot.geo.attributes.uv;
    if (!uv) return;
    const arr = uv.array;
    // PlaneGeometry vertex order: (TL, TR, BL, BR)
    arr[0] = u0; arr[1] = v1;
    arr[2] = u1; arr[3] = v1;
    arr[4] = u0; arr[5] = v0;
    arr[6] = u1; arr[7] = v0;
    uv.needsUpdate = true;
  }

  _acquireSlot() {
    for (let i = 0; i < this.slots.length; i++) {
      if (!this.slots[i].active) return this.slots[i];
    }
    const slot = this.slots[this._cursor % this.slots.length];
    this._cursor = (this._cursor + 1) % this.slots.length;
    return slot;
  }

  spawnSprite({
    row = FLIPBOOK_ROWS.spark,
    pos = null,
    colorHex = 0x62f4ff,
    startScale = 0.55,
    endScale = 1.65,
    duration = 0.28,
    opacity = 0.88,
    spin = 0,
    initialRot = 0,
    loops = 1,
    mode = "billboard",
    yaw = 0,
    tiltX = 0,
    vel = null,
  } = {}) {
    const slot = this._acquireSlot();
    slot.active = true;
    slot.age = 0;
    slot.duration = Math.max(0.08, duration);
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.baseOpacity = opacity;
    slot.spinSpeed = spin;
    slot.spinAngle = initialRot;
    slot.loops = Math.max(1, loops);
    slot.mode = mode;
    slot.vel.set(vel?.x || 0, vel?.y || 0, vel?.z || 0);

    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = opacity;
    slot.mesh.position.set(pos?.x || 0, pos?.y || 0.9, pos?.z || 0);
    slot.mesh.scale.setScalar(startScale);
    if (mode === "ground") {
      slot.mesh.rotation.set(-Math.PI / 2, 0, initialRot);
    } else if (mode === "oriented") {
      slot.mesh.rotation.set(tiltX, yaw, initialRot);
    }
    slot.col = -1;
    this._applyCellUV(slot, row, 0);
    slot.mesh.visible = true;
    return slot;
  }

  spawnImpactFlash(pos, colorHex = 0x52f2ff, scale = 1.25, duration = 0.24) {
    return this.spawnSprite({
      row: FLIPBOOK_ROWS.spark,
      pos,
      colorHex,
      startScale: 0.48 * scale,
      endScale: 1.55 * scale,
      duration,
      opacity: 0.86,
      spin: (Math.random() - 0.5) * 3.5,
      initialRot: Math.random() * Math.PI * 2,
      mode: "billboard",
    });
  }

  spawnFlameBurst(pos, colorHex = 0xff7030, scale = 1.35, duration = 0.34) {
    return this.spawnSprite({
      row: FLIPBOOK_ROWS.flame,
      pos,
      colorHex,
      startScale: 0.52 * scale,
      endScale: 1.65 * scale,
      duration,
      opacity: 0.82,
      spin: (Math.random() - 0.5) * 1.8,
      initialRot: Math.random() * Math.PI,
      vel: { x: 0, y: 0.95, z: 0 },
      mode: "billboard",
    });
  }

  spawnSlashFlare(pos, yaw = 0, colorHex = 0x70f8ff, scale = 1.65, duration = 0.22) {
    return this.spawnSprite({
      row: FLIPBOOK_ROWS.slash,
      pos,
      colorHex,
      startScale: 0.85 * scale,
      endScale: 1.85 * scale,
      duration,
      opacity: 0.88,
      mode: "oriented",
      yaw,
      tiltX: (Math.random() - 0.5) * 0.45,
      initialRot: (Math.random() - 0.5) * 0.65,
      spin: 2.2,
    });
  }

  spawnMagicSigil(pos, colorHex = 0x9b54ff, scale = 2.4, duration = 0.45, onGround = true) {
    return this.spawnSprite({
      row: FLIPBOOK_ROWS.magic,
      pos: { x: pos?.x || 0, y: onGround ? Math.max(0.06, (pos?.y || 0) + 0.06) : (pos?.y || 1.0), z: pos?.z || 0 },
      colorHex,
      startScale: 0.65 * scale,
      endScale: 1.45 * scale,
      duration,
      opacity: 0.84,
      mode: onGround ? "ground" : "billboard",
      spin: 2.8,
    });
  }

  prewarm(renderer, scene, camera) {
    if (!renderer || !scene || !camera || this.slots.length === 0) return;
    const slot = this.slots[0];
    if (slot.active) return;
    const prevPos = slot.mesh.position.clone();
    slot.mesh.position.set(0, 0, -4).applyMatrix4(camera.matrixWorld || new THREE.Matrix4());
    slot.mat.opacity = 0.05;
    slot.mesh.visible = true;
    try {
      renderer.compile?.(scene, camera);
    } catch (_) {}
    slot.mesh.visible = false;
    slot.mat.opacity = 0;
    slot.mesh.position.copy(prevPos);
  }

  update(dt, camera = null) {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.duration) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const u = Math.max(0, Math.min(1, s.age / s.duration));
      const frame = Math.min(3, Math.floor(u * 4 * s.loops) % 4);
      this._applyCellUV(s, s.row, frame);

      const scale = s.startScale + (s.endScale - s.startScale) * (1 - Math.pow(1 - u, 2));
      s.mesh.scale.setScalar(scale);
      s.mat.opacity = s.baseOpacity * (u < 0.2 ? u / 0.2 : Math.max(0, 1 - (u - 0.2) / 0.8));

      s.mesh.position.x += s.vel.x * dt;
      s.mesh.position.y += s.vel.y * dt;
      s.mesh.position.z += s.vel.z * dt;
      s.spinAngle += s.spinSpeed * dt;

      if (s.mode === "billboard" && camera?.quaternion) {
        s.mesh.quaternion.copy(camera.quaternion);
        if (s.spinAngle !== 0) {
          this._tmpEuler.set(0, 0, s.spinAngle);
          this._tmpQ.setFromEuler(this._tmpEuler);
          s.mesh.quaternion.multiply(this._tmpQ);
        }
      } else if (s.mode === "ground") {
        s.mesh.rotation.z = s.spinAngle;
      } else if (s.mode === "oriented") {
        s.mesh.rotation.z = s.spinAngle;
      }
    }
  }

  clear() {
    for (const s of this.slots) {
      s.active = false;
      s.mesh.visible = false;
    }
  }

  clearActive() {
    this.clear();
  }

  dispose() {
    for (const s of this.slots) {
      this.scene?.remove?.(s.mesh);
      s.geo.dispose();
      s.mat.dispose();
    }
    this.slots.length = 0;
    this.atlasTex?.dispose?.();
  }
}
