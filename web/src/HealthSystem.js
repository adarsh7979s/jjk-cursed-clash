/**
 * HealthSystem.js
 * Tracks fighter HP, smooth trailing chip/damage values, mitigation, and KO state.
 */

export class HealthSystem {
  constructor(maxHp = 1000) {
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.trailHp = maxHp;
    this.trailHoldTimer = 0;
    this.damageTakenTotal = 0;
  }

  reset(newMaxHp = this.maxHp) {
    this.maxHp = newMaxHp;
    this.hp = newMaxHp;
    this.trailHp = newMaxHp;
    this.trailHoldTimer = 0;
    this.damageTakenTotal = 0;
  }

  applyDamage(amount, multiplier = 1.0) {
    if (this.hp <= 0) return { dealt: 0, defeated: true };
    const dealt = Math.max(0, Math.round(amount * multiplier));
    const prev = this.hp;
    this.hp = Math.max(0, this.hp - dealt);
    if (this.hp < prev) this.trailHoldTimer = 0.28;
    this.damageTakenTotal += prev - this.hp;
    return {
      dealt: prev - this.hp,
      remaining: this.hp,
      defeated: this.hp <= 0,
    };
  }

  heal(amount) {
    this.hp = Math.min(this.maxHp, this.hp + Math.max(0, amount));
  }

  tick(dt) {
    if (this.trailHoldTimer > 0) {
      this.trailHoldTimer = Math.max(0, this.trailHoldTimer - dt);
    }
    if (this.trailHp > this.hp) {
      if (this.trailHoldTimer <= 0) {
        this.trailHp = Math.max(this.hp, this.trailHp - Math.max(85, (this.trailHp - this.hp) * 3.1) * dt);
      }
    } else {
      this.trailHp = this.hp;
    }
  }

  getRatio() {
    return this.maxHp > 0 ? this.hp / this.maxHp : 0;
  }

  getTrailRatio() {
    return this.maxHp > 0 ? this.trailHp / this.maxHp : 0;
  }

  isDead() {
    return this.hp <= 0;
  }
}
