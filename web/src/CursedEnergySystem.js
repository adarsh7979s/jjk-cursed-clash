/**
 * CursedEnergySystem.js
 * Manages Cursed Energy (CE), passive regeneration, Domain Charge meter,
 * and ability/domain cooldown tracking.
 */

export class CursedEnergySystem {
  constructor({ maxCe = 100, startCe = 65, regenPerSec = 4.2, startDomain = 25 } = {}) {
    this.maxCe = maxCe;
    this.startCe = startCe;
    this.regenPerSec = regenPerSec;
    this.startDomain = startDomain;

    this.ce = startCe;
    this.domainCharge = startDomain;
    this.maxDomain = 100;
    this.cooldowns = new Map();
  }

  reset() {
    this.ce = this.startCe;
    this.domainCharge = this.startDomain;
    this.cooldowns.clear();
  }

  tick(dt, infinityDrainPerSec = 0) {
    if (infinityDrainPerSec > 0) {
      this.ce = Math.max(0, this.ce - infinityDrainPerSec * dt);
    } else {
      this.ce = Math.min(this.maxCe, this.ce + this.regenPerSec * dt);
    }

    // Subtle passive Domain build during tense battles (max 100)
    this.domainCharge = Math.min(this.maxDomain, this.domainCharge + 1.35 * dt);

    for (const [k, rem] of this.cooldowns.entries()) {
      const next = Math.max(0, rem - dt);
      if (next <= 0) this.cooldowns.delete(k);
      else this.cooldowns.set(k, next);
    }
  }

  canUse(abilityId, ceCost = 0, requiresFullDomain = false) {
    const cd = this.cooldowns.get(abilityId) || 0;
    if (cd > 0) return { ok: false, reason: "COOLDOWN", cooldown: cd };
    if (requiresFullDomain && this.domainCharge < this.maxDomain) {
      return { ok: false, reason: "LOW_DOMAIN", charge: this.domainCharge };
    }
    if (this.ce < ceCost) {
      return { ok: false, reason: "LOW_CE", ce: this.ce };
    }
    return { ok: true };
  }

  consume(abilityId, ceCost, cooldownSec, consumeDomain = false) {
    this.ce = Math.max(0, this.ce - ceCost);
    if (cooldownSec > 0) this.cooldowns.set(abilityId, cooldownSec);
    if (consumeDomain) this.domainCharge = 0;
  }

  gainCombatResource(ceGain = 0, domainGain = 0) {
    this.ce = Math.min(this.maxCe, this.ce + ceGain);
    this.domainCharge = Math.min(this.maxDomain, this.domainCharge + domainGain);
  }

  getCooldown(abilityId) {
    return this.cooldowns.get(abilityId) || 0;
  }

  isDomainReady() {
    return this.domainCharge >= this.maxDomain && this.getCooldown("domain") <= 0;
  }
}
