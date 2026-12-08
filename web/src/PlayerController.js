/**
 * PlayerController.js
 * Translates CombatInputManager inputs into the selected FighterController's
 * character-specific fighting style, power-ups, 4 special moves, and Domain Expansion.
 */

import { formatKeyCode } from "./CombatInputManager.js";
import { getCharacterProfile } from "./CharacterCatalog.js";

export class PlayerController {
  constructor(fighter, inputManager) {
    this.fighter = fighter;
    this.input = inputManager;
    this.autoFaceDist = 4.2;
  }

  getMovementWorldDir(camYaw, lockOn, targetFighter) {
    const inp = this.input.getMovementVector();
    if (inp.magnitude < 0.05) return { x: 0, z: 0, mag: 0 };

    if (lockOn && targetFighter && !targetFighter.health.isDead()) {
      const dx = targetFighter.pos.x - this.fighter.pos.x;
      const dz = targetFighter.pos.z - this.fighter.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      const toEnemyX = dx / d;
      const toEnemyZ = dz / d;
      const rightX = -toEnemyZ;
      const rightZ = toEnemyX;
      const wx = rightX * inp.x - toEnemyX * inp.y;
      const wz = rightZ * inp.x - toEnemyZ * inp.y;
      const wLen = Math.hypot(wx, wz) || 1;
      return { x: wx / wLen, z: wz / wLen, mag: inp.magnitude };
    }

    const camFwdX = -Math.sin(camYaw);
    const camFwdZ = -Math.cos(camYaw);
    const camRightX = Math.cos(camYaw);
    const camRightZ = -Math.sin(camYaw);

    const wx = camRightX * inp.x - camFwdX * inp.y;
    const wz = camRightZ * inp.x - camFwdZ * inp.y;
    const len = Math.hypot(wx, wz) || 1;
    return { x: wx / len, z: wz / len, mag: inp.magnitude };
  }

  step(dt, ctx) {
    const {
      cameraController,
      enemyFighter,
      comboSystem,
      abilitySystem,
      domainSystem,
      audioManager,
      vfxManager,
      matchActive,
      onDomainBlockedFeedback,
      onAbilityFeedback,
    } = ctx;

    const f = this.fighter;
    const profile = getCharacterProfile(f.characterId || "gojo");

    // Blindfold toggle applies specifically to Gojo
    if (this.input.consumeAction("toggleEyes")) {
      if (f.characterId === "gojo") {
        f.setMasked(!f.masked);
      }
    }
    if (this.input.consumeAction("lockOn")) {
      cameraController.toggleLockOn();
    }
    if (this.input.consumeAction("cameraReset")) {
      cameraController.resetBehindPlayer(f, enemyFighter);
    }

    if (!matchActive || f.health.isDead()) {
      f.update(dt, 0, 0, false, false, 1.0);
      return;
    }

    const moveWorld = this.getMovementWorldDir(cameraController.yaw, cameraController.lockOn, enemyFighter);
    const blocking = this.input.isBlockingHeld();
    const sprinting = this.input.isSprintHeld();

    if (
      cameraController.lockOn &&
      enemyFighter &&
      !enemyFighter.health.isDead() &&
      !f.currentMove &&
      !f.isDashing &&
      !f.isDodging
    ) {
      if (blocking || moveWorld.mag < 0.05) {
        f.facePoint(enemyFighter.pos.x, enemyFighter.pos.z, false, dt * 11);
      }
    }

    const canAct =
      f.stunTimer <= 0 &&
      f.knockdownTimer <= 0 &&
      f.getupTimer <= 0 &&
      f.castLockTimer <= 0;

    if (canAct) {
      if (this.input.consumeAction("domain")) {
        if (!domainSystem.registry.has(profile.domainId)) {
          this._faceCombatTarget(enemyFighter, ctx.dummies);
          const res = abilitySystem.activateAbility(profile.domainId, f);
          if (!res.ok) onDomainBlockedFeedback?.(res.reason);
        } else {
          const res = domainSystem.activate(profile.domainId, f);
          if (!res.ok) {
            onDomainBlockedFeedback?.(res.reason);
          }
        }
      } else if (this.input.consumeAction("abilityPurple")) {
        this._faceCombatTarget(enemyFighter, ctx.dummies);
        const slot = profile.slots.slot4;
        const res = abilitySystem.activateAbility(slot.abilityId, f);
        if (!res.ok) onAbilityFeedback?.(slot.title, res.reason);
      } else if (this.input.consumeAction("abilityRed")) {
        this._faceCombatTarget(enemyFighter, ctx.dummies);
        const slot = profile.slots.slot3;
        const res = abilitySystem.activateAbility(slot.abilityId, f);
        if (!res.ok) onAbilityFeedback?.(slot.title, res.reason);
      } else if (this.input.consumeAction("abilityBlue")) {
        this._faceCombatTarget(enemyFighter, ctx.dummies);
        const slot = profile.slots.slot2;
        const targetPos =
          enemyFighter && !enemyFighter.health.isDead()
            ? { x: enemyFighter.pos.x, z: enemyFighter.pos.z }
            : null;
        const res = abilitySystem.activateAbility(slot.abilityId, f, targetPos);
        if (!res.ok) onAbilityFeedback?.(slot.title, res.reason);
      } else if (this.input.consumeAction("abilityInfinity")) {
        if (f.animLabController) {
          f.animLabController.triggerPowerUp();
        } else {
          const slot = profile.slots.slot1;
          const res = abilitySystem.activateAbility(slot.abilityId, f);
          if (!res.ok) onAbilityFeedback?.(slot.title, res.reason);
        }
      } else if (this.input.consumeAction("dodge")) {
        let dodgeX = moveWorld.x;
        let dodgeZ = moveWorld.z;
        if (cameraController.lockOn && enemyFighter && !enemyFighter.health.isDead()) {
          const inp = this.input.getMovementVector();
          if (Math.abs(inp.x) > 0.35 && Math.abs(inp.y) < 0.45) {
            const dx = enemyFighter.pos.x - f.pos.x;
            const dz = enemyFighter.pos.z - f.pos.z;
            const d = Math.hypot(dx, dz) || 1;
            const tx = dx / d;
            const tz = dz / d;
            const rx = -tz * Math.sign(inp.x);
            const rz = tx * Math.sign(inp.x);
            // Radial orbit tangent keeps dodge sidesteps circling cleanly around locked-on target
            dodgeX = rx + tx * 0.22;
            dodgeZ = rz + tz * 0.22;
          }
        }
        if (f.startDodge(dodgeX, dodgeZ)) {
          vfxManager.spawnAfterimage(f.pos, profile.theme.dodgeHex);
          audioManager.playDodge(false);
          ctx.onActionEffect?.("dodge", f, { hex: profile.theme.dodgeHex });
        }
      } else if (this.input.consumeAction("dash")) {
        if (f.startDash(moveWorld.x, moveWorld.z)) {
          vfxManager.spawnRing(f.pos, profile.theme.primaryHex, 1.55, 0.24);
          if (f.lastDashWasCancel) {
            audioManager.playDashCancel?.();
            ctx.onActionEffect?.("dash_cancel", f, { hex: profile.theme.primaryHex });
          } else {
            audioManager.playDodge(false);
            ctx.onActionEffect?.("dash", f, { hex: profile.theme.primaryHex });
          }
        }
      } else if (this.input.consumeAction("jump")) {
        if (f.triggerJump()) {
          audioManager.playJump();
          ctx.onActionEffect?.("jump", f, {});
        }
      } else {
        const attackBtn = this.input.peekAnyQueued("punch", "kick");
        if (attackBtn) {
          const styleKey = f.moveSetKey || f.characterId || "gojo";
          const moveDef = f.animLabController
            ? f.animLabController.resolveMove(f, attackBtn)
            : comboSystem.resolveRequestedMove(f.id, attackBtn, {
                currentMove: f.currentMove,
                moveElapsed: f.moveElapsed,
                hasHitThisSwing: f.hasHitThisSwing,
                isAirborne: f.isAirborne,
                isDashing: f.isDashing,
                isBlocking: blocking,
                styleKey,
              });
          if (moveDef) {
            this.input.consumeAction(attackBtn);
            this._faceCombatTarget(enemyFighter, ctx.dummies, this.autoFaceDist);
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

    f.update(dt, moveWorld.x, moveWorld.z, sprinting, blocking, 1.0);
    if (
      cameraController.lockOn &&
      !(f.flyHeadBlindTimer > 0) &&
      enemyFighter &&
      !enemyFighter.health.isDead() &&
      moveWorld.mag > 0.05 &&
      !f.isDashing &&
      !f.currentMove
    ) {
      f.facePoint(enemyFighter.pos.x, enemyFighter.pos.z, false, dt * 8.5);
      f.root.rotation.y = f.yaw;
    }
  }

  _faceCombatTarget(enemyFighter, dummies = [], maxDist = 14) {
    if (enemyFighter && !enemyFighter.health.isDead()) {
      if (this.fighter.pos.distanceTo(enemyFighter.pos) <= maxDist) {
        this.fighter.facePoint(enemyFighter.pos.x, enemyFighter.pos.z, true);
        return;
      }
    }
    let best = null;
    let bestD = 3.8;
    for (const d of dummies) {
      const dist = this.fighter.pos.distanceTo(d.root.position);
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    if (best) {
      this.fighter.facePoint(best.root.position.x, best.root.position.z, true);
    }
  }
}

export function getBindingHint(inputManager, actionName) {
  return formatKeyCode(inputManager.binds[actionName]);
}
