/**
 * HitDetectionSystem.js
 * Pure 3D spatial hit-evaluation, frontal directional guard & parry detection,
 * invincibility frames, and Infinity barrier deflection logic.
 * Designed with zero heap allocations inside hot combat checks.
 */

export class HitDetectionSystem {
  constructor() {
    this.parryWindowSec = 0.24;
  }

  setParryWindow(sec = 0.24) {
    this.parryWindowSec = Math.max(0.20, Math.min(0.42, Number(sec) || 0.24));
  }

  /**
   * Evaluates whether an attacker's active strike reaches a defender and classifies the outcome.
   * Returns { hit: false } OR { hit: true, outcome: 'clean' | 'blocked' | 'perfect_block' | 'dodged' | 'infinity_blocked' }
   */
  evaluateStrike(attacker, defender, moveDef) {
    if (!attacker || !defender || !moveDef) return { hit: false };
    if (defender.health.isDead()) return { hit: false };

    const dx = defender.pos.x - attacker.pos.x;
    const dz = defender.pos.z - attacker.pos.z;
    const dy = Math.abs(defender.pos.y - attacker.pos.y);

    if (dy > moveDef.maxYDiff) return { hit: false };

    const dist = Math.hypot(dx, dz);
    if (dist > moveDef.reach) return { hit: false };

    // Forward arc check
    const fwdX = Math.sin(attacker.yaw);
    const fwdZ = Math.cos(attacker.yaw);
    let dot = 1.0;
    if (dist > 0.08) {
      dot = (fwdX * dx + fwdZ * dz) / dist;
    }
    const minDot = Math.cos(moveDef.halfAngleRad);
    if (dot < minDot && dist > 0.85) return { hit: false };

    // 1. Invincibility check (Perfect Dodge / Wakeup invuln)
    if (defender.invincibleTimer > 0) {
      if (defender.isDodging) {
        return { hit: true, outcome: "perfect_dodge", dist };
      }
      return { hit: false };
    }

    // 2. Limitless Infinity Passive Barrier
    if (defender.infinityActive && !moveDef.bypassInfinity) {
      return { hit: true, outcome: "infinity_blocked", dist };
    }
    const brokeInfinity = !!(defender.infinityActive && moveDef.bypassInfinity);

    // 3. Directional Block & Perfect Block (Parry)
    if (defender.isBlocking && !moveDef.unblockable && !defender.isAirborne && defender.stunTimer <= 0) {
      // Check defender faces roughly toward attacker (within ~120 deg cone)
      const defFwdX = Math.sin(defender.yaw);
      const defFwdZ = Math.cos(defender.yaw);
      const toAtkDot = dist > 0.08 ? (defFwdX * -dx + defFwdZ * -dz) / dist : 1.0;

      if (toAtkDot >= -0.25) {
        if (defender.blockHeldElapsed <= this.parryWindowSec) {
          return { hit: true, outcome: "perfect_block", dist };
        }
        return { hit: true, outcome: "blocked", dist };
      }
    }

    return { hit: true, outcome: "clean", dist, brokeInfinity };
  }

  /**
   * Evaluates radial area-of-effect or projectile sphere hits (Blue, Red, Hollow Purple, Chains, Slashes).
   */
  evaluateSphereHit(center, radius, defender, bypassBlock = false, isProjectile = true) {
    if (!defender || defender.health.isDead()) return { hit: false };
    const dx = defender.pos.x - center.x;
    const dy = (defender.pos.y + 0.95) - center.y;
    const dz = defender.pos.z - center.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > radius) return { hit: false };

    // Heavenly Restriction automatic perfect-dodge i-frame against first incoming projectile!
    if (isProjectile && defender.autoProjectileEvadeReady) {
      defender.autoProjectileEvadeReady = false;
      defender.invincibleTimer = Math.max(defender.invincibleTimer || 0, 0.35);
      return { hit: true, outcome: "perfect_dodge", dist, autoEvadedProjectile: true };
    }

    if (defender.invincibleTimer > 0) {
      return defender.isDodging ? { hit: true, outcome: "perfect_dodge", dist } : { hit: false };
    }
    if (!bypassBlock && defender.infinityActive) {
      return { hit: true, outcome: "infinity_blocked", dist };
    }
    if (!bypassBlock && defender.isBlocking && defender.stunTimer <= 0) {
      return { hit: true, outcome: defender.blockHeldElapsed <= this.parryWindowSec ? "perfect_block" : "blocked", dist };
    }
    return { hit: true, outcome: "clean", dist };
  }
}
