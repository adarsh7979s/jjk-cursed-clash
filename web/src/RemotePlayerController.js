/**
 * RemotePlayerController.js
 * Drives the remote player's FighterController on the Authoritative Host
 * using streamed camera-relative world movement + queued action inputs from Guest,
 * guaranteeing 1:1 combat rule parity with PlayerController.
 */

import { getCharacterProfile } from "./CharacterCatalog.js";

export class RemotePlayerController {
  constructor(fighter) {
    this.fighter = fighter;
    this.moveWorldX = 0;
    this.moveWorldZ = 0;
    this.sprinting = false;
    this.blocking = false;
    this.actionQueue = [];
    this.autoFaceDist = 4.2;
  }

  reset() {
    this.moveWorldX = 0;
    this.moveWorldZ = 0;
    this.sprinting = false;
    this.blocking = false;
    this.actionQueue.length = 0;
  }

  applyRemotePacket(pkt) {
    if (!pkt) return;
    if (typeof pkt.mx === "number") this.moveWorldX = Math.max(-1, Math.min(1, pkt.mx));
    if (typeof pkt.mz === "number") this.moveWorldZ = Math.max(-1, Math.min(1, pkt.mz));
    if (typeof pkt.sp === "boolean") this.sprinting = pkt.sp;
    if (typeof pkt.bl === "boolean") this.blocking = pkt.bl;
    if (Array.isArray(pkt.acts)) {
      for (const a of pkt.acts) {
        if (this.actionQueue.length < 12) this.actionQueue.push(a);
      }
    }
  }

  _consumeAction(name) {
    const idx = this.actionQueue.indexOf(name);
    if (idx === -1) return false;
    this.actionQueue.splice(idx, 1);
    return true;
  }

  _peekAnyQueued(...names) {
    for (const a of this.actionQueue) {
      if (names.includes(a)) return a;
    }
    return null;
  }

  step(dt, ctx) {
    const {
      opponentFighter,
      comboSystem,
      abilitySystem,
      domainSystem,
      audioManager,
      vfxManager,
      matchActive,
    } = ctx;

    const f = this.fighter;
    const profile = getCharacterProfile(f.characterId || "sukuna");

    if (this._consumeAction("toggleEyes")) {
      if (f.characterId === "gojo") {
        f.setMasked(!f.masked);
      }
    }

    if (!matchActive || f.health.isDead()) {
      this.actionQueue.length = 0;
      f.update(dt, 0, 0, false, false, 1.0);
      return;
    }

    const moveMag = Math.hypot(this.moveWorldX, this.moveWorldZ);
    if (opponentFighter && !opponentFighter.health.isDead() && !f.currentMove && !f.isDashing && !f.isDodging) {
      if (this.blocking || moveMag < 0.05) {
        f.facePoint(opponentFighter.pos.x, opponentFighter.pos.z, false, dt * 11);
      }
    }

    const canAct =
      f.stunTimer <= 0 &&
      f.knockdownTimer <= 0 &&
      f.getupTimer <= 0 &&
      f.castLockTimer <= 0;

    if (canAct) {
      const faceTarget = () => {
        if (opponentFighter && !opponentFighter.health.isDead() && f.pos.distanceTo(opponentFighter.pos) <= 14) {
          f.facePoint(opponentFighter.pos.x, opponentFighter.pos.z, true);
        }
      };

      if (this._consumeAction("domain")) {
        if (profile.domainId === "fury_cut") {
          faceTarget();
          abilitySystem.activateAbility("fury_cut", f);
        } else {
          domainSystem.activate(profile.domainId, f);
        }
      } else if (this._consumeAction("abilityPurple")) {
        faceTarget();
        abilitySystem.activateAbility(profile.slots.slot4.abilityId, f);
      } else if (this._consumeAction("abilityRed")) {
        faceTarget();
        abilitySystem.activateAbility(profile.slots.slot3.abilityId, f);
      } else if (this._consumeAction("abilityBlue")) {
        faceTarget();
        const targetPos = opponentFighter && !opponentFighter.health.isDead()
          ? { x: opponentFighter.pos.x, z: opponentFighter.pos.z }
          : null;
        abilitySystem.activateAbility(profile.slots.slot2.abilityId, f, targetPos);
      } else if (this._consumeAction("abilityInfinity")) {
        abilitySystem.activateAbility(profile.slots.slot1.abilityId, f);
      } else if (this._consumeAction("dodge")) {
        if (f.startDodge(this.moveWorldX, this.moveWorldZ)) {
          vfxManager.spawnAfterimage(f.pos, profile.theme.dodgeHex);
          audioManager.playDodge(false);
          ctx.onActionEffect?.("dodge", f, { hex: profile.theme.dodgeHex });
        }
      } else if (this._consumeAction("dash")) {
        if (f.startDash(this.moveWorldX, this.moveWorldZ)) {
          vfxManager.spawnRing(f.pos, profile.theme.primaryHex, 1.55, 0.24);
          audioManager.playDodge(false);
          ctx.onActionEffect?.("dash", f, { hex: profile.theme.primaryHex });
        }
      } else if (this._consumeAction("jump")) {
        if (f.triggerJump()) {
          audioManager.playJump();
          ctx.onActionEffect?.("jump", f, {});
        }
      } else {
        const attackBtn = this._peekAnyQueued("punch", "kick");
        if (attackBtn) {
          const styleKey = f.moveSetKey || f.characterId || "sukuna";
          const moveDef = comboSystem.resolveRequestedMove(f.id, attackBtn, {
            currentMove: f.currentMove,
            moveElapsed: f.moveElapsed,
            hasHitThisSwing: f.hasHitThisSwing,
            isAirborne: f.isAirborne,
            isDashing: f.isDashing,
            isBlocking: this.blocking,
            styleKey,
          });
          if (moveDef) {
            this._consumeAction(attackBtn);
            faceTarget();
            f.startMove(moveDef);
            audioManager.playSwing(moveDef.category !== "light", !!moveDef.isSlash);
            const sHex = moveDef.isCritical ? profile.theme.critHex : profile.theme.slashHex;
            const isHvy = moveDef.category === "heavy" || moveDef.category === "launcher";
            vfxManager.spawnSlashArc(f.pos, f.yaw, sHex, isHvy);
            ctx.onActionEffect?.("swing", f, { heavy: moveDef.category !== "light", slash: !!moveDef.isSlash, hex: sHex, hvyArc: isHvy });
          }
        }
      }
    }

    f.update(dt, this.moveWorldX, this.moveWorldZ, this.sprinting, this.blocking, 1.0);
    if (
      opponentFighter &&
      !opponentFighter.health.isDead() &&
      moveMag > 0.05 &&
      !f.isDashing &&
      !f.currentMove
    ) {
      f.facePoint(opponentFighter.pos.x, opponentFighter.pos.z, false, dt * 8.5);
      f.root.rotation.y = f.yaw;
    }
  }
}
