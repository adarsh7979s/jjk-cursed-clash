/**
 * CameraController.js
 * Responsive Third-Person Fighting Camera with Lock-On Framing,
 * Caster Focus Cam for Special Powers & Overdrives, Domain Cinematics,
 * courtyard collision clamping, and configurable shake.
 */

import * as THREE from "three";

export class CameraController {
  constructor(camera, domElement) {
    this.camera = camera;
    this.dom = domElement;

    this.lockOn = true;
    this.shakeEnabled = true;
    this.yaw = 0.35;
    this.pitch = 0.24;
    this.dist = 4.25;
    this.targetDist = 4.25;

    this.lookTarget = new THREE.Vector3(0, 1.35, 0);
    this.shakeTimer = 0;
    this.shakeMag = 0;
    this.cinematicMode = "none"; // none | domain_intro | domain_active
    this.cinematicCaster = null;

    // Special Ability / Power-Up Focus Camera
    this.focusTarget = null;
    this.focusTimer = 0;
    this.focusDist = 2.85;
    this.focusOrbitSpeed = 1.1;

    this.dragPtrId = null;
    this.lastX = 0;
    this.lastY = 0;

    if (domElement) this._bindPointerOrbit();
  }

  _bindPointerOrbit() {
    this.dom.addEventListener("pointerdown", (e) => {
      if (e.target !== this.dom) return;
      this.dragPtrId = e.pointerId;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      try { this.dom.setPointerCapture?.(e.pointerId); } catch (_) { }
      try { this.dom.setPointerCapture?.(e.pointerId); } catch (_) {}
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

  focusOnCaster(caster, duration = 0.72, dist = 2.85, orbitSpeed = 1.15, menuFraming = false) {
    if (!caster) return;
    this.focusTarget = caster;
    this.focusTimer = Math.max(this.focusTimer, duration);
    this.focusDist = dist;
    this.focusOrbitSpeed = orbitSpeed;
    this.menuFraming = !!menuFraming;
    // Frame toward caster front-quarter so face, aura, and casting mudra/bow read clearly
    this.yaw = caster.yaw + 0.48;
  }

  clearFocus() {
    this.focusTarget = null;
    this.focusTimer = 0;
    this.menuFraming = false;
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

  setCinematicMode(mode, caster = null) {
    this.cinematicMode = mode;
    this.cinematicCaster = caster || null;
    if (mode === "domain_intro" && caster) {
      this.yaw = caster.yaw + 0.38;
    }
  }

  update(dt, player, enemy) {
    if (!player) return;

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      if (this.shakeTimer === 0) this.shakeMag = 0;
    }

    if (this.focusTimer > 0) {
      this.focusTimer = Math.max(0, this.focusTimer - dt);
      if (this.focusTimer === 0) this.focusTarget = null;
    }

    let desiredDist = this.targetDist;
    const anchor = new THREE.Vector3(player.pos.x, player.pos.y + 1.38, player.pos.z);

    if (this.cinematicMode === "domain_intro") {
      const subject = this.cinematicCaster || player;
      anchor.set(subject.pos.x, subject.pos.y + 1.34, subject.pos.z);
      this.yaw += dt * 0.95;
      desiredDist = 2.55;
      this.pitch = THREE.MathUtils.lerp(this.pitch, 0.13, dt * 6);
    } else if (this.focusTimer > 0 && this.focusTarget) {
      // Dramatic Special Power / Overdrive Focus Camera on caster!
      const subject = this.focusTarget;
      anchor.set(subject.pos.x, subject.pos.y + 1.34, subject.pos.z);
      if (this.menuFraming) {
        // Offset anchor slightly to camera-left so the hero stands clearly in the right viewport beside the menu
        const rightX = Math.cos(this.yaw);
        const rightZ = -Math.sin(this.yaw);
        anchor.x -= rightX * 0.85;
        anchor.z -= rightZ * 0.85;
      }
      this.yaw += dt * this.focusOrbitSpeed;
      desiredDist = this.focusDist;
      this.pitch = THREE.MathUtils.lerp(this.pitch, 0.11, dt * 7);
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

    const lerpRate = (this.focusTimer > 0 || this.cinematicMode === "domain_intro") ? 9.5 : 6.5;
    this.dist = THREE.MathUtils.lerp(this.dist, desiredDist, Math.min(1, dt * lerpRate));
    this.lookTarget.lerp(anchor, Math.min(1, dt * 12.0));

    const cosP = Math.cos(this.pitch);
    let camX = this.lookTarget.x + Math.sin(this.yaw) * cosP * this.dist;
    const camY = Math.max(0.55, this.lookTarget.y + Math.sin(this.pitch) * this.dist);
    let camZ = this.lookTarget.z + Math.cos(this.yaw) * cosP * this.dist;

    camX = Math.max(-13.4, Math.min(13.4, camX));
    camZ = Math.max(-13.2, Math.min(13.2, camZ));
    for (const [lx, lz] of [[-6.8, -10.8], [6.8, -10.8], [-10.4, 6.4], [10.4, 6.4]]) {
      const ldx = camX - lx;
      const ldz = camZ - lz;
      const ld = Math.hypot(ldx, ldz);
      if (ld < 1.15 && ld > 0.001 && camY < 2.6) {
        camX = lx + (ldx / ld) * 1.15;
        camZ = lz + (ldz / ld) * 1.15;
      }
    }

    const sx = (this.shakeEnabled && this.shakeTimer > 0) ? (Math.random() - 0.5) * this.shakeMag : 0;
    const sy = (this.shakeEnabled && this.shakeTimer > 0) ? (Math.random() - 0.5) * this.shakeMag : 0;

    this.camera.position.set(camX + sx, camY + sy, camZ);
    this.camera.lookAt(this.lookTarget);
  }
}
