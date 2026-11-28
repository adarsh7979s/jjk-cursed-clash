/**
 * DomainExpansionSystem.js
 * Modular Domain Expansion architecture. Supports Gojo's "Unlimited Void" (barrier cosmos)
 * and Sukuna's "Malevolent Shrine" (barrierless open slash tempest).
 */

export const UNLIMITED_VOID_SPEC = {
  id: "unlimited_void",
  name: "UNLIMITED VOID",
  subtitle: "DOMAIN EXPANSION · MURYOKUSHO",
  isBarrierless: false,
  activationFreezeDuration: 1.35,
  activeDuration: 8.5,
  outroDuration: 0.70,
  cooldown: 24.0,
  barrierRadius: 12.8,
  enemyTimeScale: 0.16,
  overloadTickInterval: 1.3,
  overloadTickDamage: 16,
  skyColors: {
    top: 0x050314,
    mid: 0x26155e,
    bot: 0x070a1c,
  },
};

export const MALEVOLENT_SHRINE_SPEC = {
  id: "malevolent_shrine",
  name: "MALEVOLENT SHRINE",
  subtitle: "DOMAIN EXPANSION · FUKUMA MIZUSHI",
  isBarrierless: true,
  activationFreezeDuration: 1.50,
  activeDuration: 8.5,
  outroDuration: 0.75,
  cooldown: 24.0,
  barrierRadius: 18.0, // Open barrierless domain spans practically the whole courtyard!
  enemyTimeScale: 0.62, // Targets can still struggle/block briefly inside open range
  overloadTickInterval: 0.65,
  overloadTickDamage: 15,
  skyColors: {
    top: 0x1a0307,
    mid: 0x6e0d16,
    bot: 0x0a0204,
  },
};

export class DomainExpansionSystem {
  constructor() {
    this.registry = new Map();
    this.registerDomain("unlimited_void", UNLIMITED_VOID_SPEC);
    this.registerDomain("malevolent_shrine", MALEVOLENT_SHRINE_SPEC);

    this.state = "idle"; // idle | intro | active | outro
    this.activeDomain = null;
    this.caster = null;
    this.timer = 0;
    this.overloadAccum = 0;
    this.origin = { x: 0, y: 0, z: 0 };
    this.listener = null;
  }

  registerDomain(id, spec) {
    this.registry.set(id, spec);
  }

  setListener(fn) {
    this.listener = fn;
  }

  _emit(type, data) {
    if (this.listener) this.listener(type, data);
  }

  reset() {
    if (this.state !== "idle") {
      this._emit("domain_force_clear", { domain: this.activeDomain });
    }
    this.state = "idle";
    this.activeDomain = null;
    this.caster = null;
    this.timer = 0;
    this.overloadAccum = 0;
  }

  isActive() {
    return this.state === "intro" || this.state === "active" || this.state === "outro";
  }

  isInIntroFreeze() {
    return this.state === "intro";
  }

  isTargetIncapacitated(fighter) {
    if (!fighter || this.state !== "active" || fighter === this.caster || fighter.health.isDead()) return false;
    // Canon Heavenly Restriction: Toji has Zero Cursed Energy, so Unlimited Void's barrier/sure-hit cannot lock onto him!
    if (this.activeDomain?.id === "unlimited_void" && (fighter.heavenlyRestriction || fighter.characterId === "toji")) {
      return false;
    }
    const dx = fighter.pos.x - this.origin.x;
    const dz = fighter.pos.z - this.origin.z;
    return Math.hypot(dx, dz) <= this.activeDomain.barrierRadius;
  }

  interruptByNullification(attacker = null) {
    if (this.state === "idle") return false;
    const prevDomain = this.activeDomain;
    this.state = "idle";
    this.activeDomain = null;
    this.caster = null;
    this.timer = 0;
    this.overloadAccum = 0;
    this._emit("domain_force_clear", { domain: prevDomain, interruptedBy: attacker });
    return true;
  }

  activate(domainId, caster) {
    if (this.isActive()) return { ok: false, reason: "ALREADY_ACTIVE" };
    const spec = this.registry.get(domainId);
    if (!spec || !caster || caster.health.isDead()) return { ok: false, reason: "INVALID" };

    const check = caster.energy.canUse("domain", 0, true);
    if (!check.ok) return check;

    caster.energy.consume("domain", 0, spec.cooldown, true);

    this.activeDomain = spec;
    this.caster = caster;
    this.state = "intro";
    this.timer = spec.activationFreezeDuration;
    this.overloadAccum = 0;
    this.origin = { x: caster.pos.x, y: 0, z: caster.pos.z };

    caster.castLockTimer = spec.activationFreezeDuration;
    caster.currentCast = "domain";
    caster.invincibleTimer = Math.max(caster.invincibleTimer, spec.activationFreezeDuration + 0.5);
    if (domainId === "unlimited_void") {
      caster.setMasked?.(false);
    }

    this._emit("domain_intro", { spec, caster, origin: this.origin });
    return { ok: true, spec };
  }

  tick(dt, fighters, onOverloadPulse) {
    if (this.state === "idle" || !this.activeDomain) return;

    this.timer -= dt;

    if (this.state === "intro") {
      if (this.timer <= 0) {
        this.state = "active";
        this.timer = this.activeDomain.activeDuration;
        this._emit("domain_active", { spec: this.activeDomain, caster: this.caster, origin: this.origin });
      }
      return;
    }

    if (this.state === "active") {
      this.overloadAccum += dt;
      const interval = Math.max(0.1, this.activeDomain.overloadTickInterval);
      let pulses = 0;
      while (this.overloadAccum >= interval && pulses < 4) {
        this.overloadAccum -= interval;
        pulses += 1;
      }

      const isVoid = this.activeDomain.id === "unlimited_void";
      for (const f of fighters) {
        if (this.isTargetIncapacitated(f)) {
          if (isVoid) {
            f.sensoryOverloadTimer = 0.25;
            f.stunTimer = Math.max(f.stunTimer, 0.25);
            f.isBlocking = false;
          }
          for (let p = 0; p < pulses; p++) {
            if (!isVoid) {
              f.stunTimer = Math.max(f.stunTimer, 0.18);
            }
            if (onOverloadPulse) {
              onOverloadPulse(this.caster, f, this.activeDomain.overloadTickDamage, this.activeDomain);
            }
          }
        }
      }

      if (this.timer <= 0 || this.caster.health.isDead()) {
        this.state = "outro";
        this.timer = this.activeDomain.outroDuration;
        this._emit("domain_outro", { spec: this.activeDomain, caster: this.caster });
      }
      return;
    }

    if (this.state === "outro") {
      if (this.timer <= 0) {
        const finishedSpec = this.activeDomain;
        this.state = "idle";
        this.activeDomain = null;
        this.caster = null;
        this._emit("domain_ended", { spec: finishedSpec });
      }
    }
  }

  getRemainingRatio() {
    if (!this.activeDomain || this.state !== "active") return 0;
    return Math.max(0, Math.min(1, this.timer / this.activeDomain.activeDuration));
  }
}
