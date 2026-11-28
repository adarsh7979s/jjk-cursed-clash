/**
 * AbilitySystem.js
 * Modular Jujutsu Kaisen Cursed Technique Ability Registry & Execution Engine.
 * Supports BOTH Satoru Gojo (Infinity, Blue, Red, Hollow Purple)
 * AND Ryomen Sukuna (King's Awakening, Dismantle, Cleave Spiderweb, Divine Flame Fuga).
 */

export const ABILITY_SPECS = {
  // ---------------- SATORU GOJO ----------------
  infinity: {
    id: "infinity",
    character: "gojo",
    name: "Infinity",
    subtitle: "Limitless barrier",
    keyAction: "abilityInfinity",
    ceCost: 22,
    cooldown: 11.0,
    duration: 5.0,
    castTime: 0.34,
    drainPerSec: 2.5,
  },
  blue: {
    id: "blue",
    character: "gojo",
    name: "Blue",
    subtitle: "Attraction",
    keyAction: "abilityBlue",
    ceCost: 26,
    cooldown: 7.5,
    castTime: 0.38,
    fieldDuration: 1.45,
    pullRadius: 6.4,
    pullStrength: 13.5,
    damage: 78,
  },
  red: {
    id: "red",
    character: "gojo",
    name: "Red",
    subtitle: "Repulsion",
    keyAction: "abilityRed",
    ceCost: 30,
    cooldown: 8.5,
    castTime: 0.42,
    blastRadius: 4.5,
    knockbackFwd: 14.5,
    knockbackUp: 3.4,
    damage: 118,
  },
  purple: {
    id: "purple",
    character: "gojo",
    name: "Hollow Purple",
    subtitle: "Imaginary beam",
    keyAction: "abilityPurple",
    ceCost: 62,
    cooldown: 17.5,
    prepTime: 0.64,
    speed: 19.5,
    radius: 1.55,
    blastRadius: 4.8,
    maxRange: 22.0,
    damage: 235,
  },

  // ---------------- RYOMEN SUKUNA ----------------
  shrine_overdrive: {
    id: "shrine_overdrive",
    character: "sukuna",
    name: "King's Awakening",
    subtitle: "RCT heal + overdrive",
    keyAction: "abilityInfinity",
    ceCost: 24,
    cooldown: 12.0,
    duration: 9.0,
    castTime: 0.46,
    healAmount: 85,
  },
  dismantle: {
    id: "dismantle",
    character: "sukuna",
    name: "Dismantle",
    subtitle: "Flying slash triad",
    keyAction: "abilityBlue",
    ceCost: 24,
    cooldown: 5.6,
    castTime: 0.36,
    speed: 24.5,
    maxRange: 18.5,
    bladeRadius: 1.15,
    damage: 48,
  },
  cleave: {
    id: "cleave",
    character: "sukuna",
    name: "Cleave · Spiderweb",
    subtitle: "Guard-shatter flurry",
    keyAction: "abilityRed",
    ceCost: 34,
    cooldown: 8.5,
    castTime: 0.50,
    blastRadius: 4.4,
    damage: 50,
  },
  fuga: {
    id: "fuga",
    character: "sukuna",
    name: "Divine Flame · Fuga",
    subtitle: "Open · Hellfire arrow",
    keyAction: "abilityPurple",
    ceCost: 60,
    cooldown: 16.5,
    prepTime: 0.88,
    speed: 25.5,
    radius: 1.35,
    blastRadius: 5.8,
    maxRange: 22.5,
    arrowDamage: 118,
    blastDamage: 142,
  },

  // ---------------- TOJI FUSHIGURO ("SORCERER KILLER") ----------------
  heavenly_restriction: {
    id: "heavenly_restriction",
    character: "toji",
    name: "Heavenly Restriction",
    subtitle: "+40% spd/+30% atk + proj evade",
    keyAction: "abilityInfinity",
    ceCost: 22,
    cooldown: 11.0,
    duration: 6.0,
    castTime: 0.34,
  },
  isoh_nullify: {
    id: "isoh_nullify",
    character: "toji",
    name: "ISOH: Nullify Thrust",
    subtitle: "Cancels buffs & breaks guard",
    keyAction: "abilityBlue",
    ceCost: 24,
    cooldown: 5.5,
    windupTime: 0.36,
    reach: 3.15,
    damage: 92,
  },
  fly_head_swarm: {
    id: "fly_head_swarm",
    character: "toji",
    name: "Fly Head Swarm",
    subtitle: "Blinds target & backstab dash",
    keyAction: "abilityRed",
    ceCost: 28,
    cooldown: 9.0,
    duration: 3.0,
    castTime: 0.34,
    damage: 42,
  },
  chain_miles: {
    id: "chain_miles",
    character: "toji",
    name: "Chain of a Thousand Miles",
    subtitle: "180° sweeping spear yank",
    keyAction: "abilityPurple",
    ceCost: 34,
    cooldown: 8.5,
    windupTime: 0.18,
    radius: 5.0,
    damage: 108,
  },
  fury_cut: {
    id: "fury_cut",
    character: "toji",
    name: "Fury Cut: Omnidirectional Blitz",
    subtitle: "360° Blitz + Final Impale",
    keyAction: "domain",
    ceCost: 0,
    requiresFullDomain: true,
    cooldown: 20.0,
    windupDuration: 0.40,
    blitzDuration: 1.60,
    finisherDuration: 0.60,
    hopInterval: 0.16,
    totalHops: 10,
    hopRadius: 1.8,
    hopDamage: 16,
    finisherDamage: 72,
  },
};

export class AbilitySystem {
  constructor() {
    this.activeEntities = [];
    this.listener = null;
    this.nextUid = 1;
  }

  setListener(fn) {
    this.listener = fn;
  }

  _emit(type, payload) {
    if (this.listener) this.listener(type, payload);
  }

  reset() {
    this.activeEntities.length = 0;
  }

  activateGojoAbility(abilityId, caster, targetPos = null) {
    return this.activateAbility(abilityId, caster, targetPos);
  }

  activateAbility(abilityId, caster, targetPos = null) {
    const spec = ABILITY_SPECS[abilityId];
    if (!spec || !caster || caster.health.isDead()) return { ok: false, reason: "INVALID" };

    const check = caster.energy.canUse(abilityId, spec.ceCost, !!spec.requiresFullDomain);
    if (!check.ok) return check;

    const cdScale = caster.enrageActive ? 0.75 : 1.0;
    caster.energy.consume(abilityId, spec.ceCost, spec.cooldown * cdScale, !!spec.requiresFullDomain);
    if (!spec.requiresFullDomain) {
      caster.energy.gainCombatResource(0, 7);
    }

    const fwdX = Math.sin(caster.yaw);
    const fwdZ = Math.cos(caster.yaw);

    // ---- GOJO: INFINITY ----
    if (abilityId === "infinity") {
      caster.infinityTimer = spec.duration;
      caster.infinityActive = true;
      caster.castLockTimer = spec.castTime;
      caster.currentCast = "infinity";
      this._emit("infinity_start", { caster, duration: spec.duration, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- GOJO: BLUE ----
    if (abilityId === "blue") {
      const center = targetPos
        ? { x: targetPos.x, y: 1.25, z: targetPos.z }
        : { x: caster.pos.x + fwdX * 4.0, y: 1.25, z: caster.pos.z + fwdZ * 4.0 };
      caster.castLockTimer = spec.castTime;
      caster.currentCast = "blue";
      this.activeEntities.push({
        type: "blue",
        caster,
        pos: center,
        age: 0,
        duration: spec.fieldDuration,
        pullRadius: spec.pullRadius,
        pullStrength: spec.pullStrength,
        damage: spec.damage,
        impactDone: false,
      });
      this._emit("blue_spawn", { caster, pos: center, duration: spec.fieldDuration, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- GOJO: RED ----
    if (abilityId === "red") {
      caster.castLockTimer = spec.castTime;
      caster.currentCast = "red";
      const burstOrigin = {
        x: caster.pos.x + fwdX * 1.35,
        y: caster.pos.y + 1.25,
        z: caster.pos.z + fwdZ * 1.35,
      };
      this.activeEntities.push({
        type: "red",
        caster,
        pos: burstOrigin,
        dir: { x: fwdX, y: 0, z: fwdZ },
        age: 0,
        triggerTime: 0.16,
        triggered: false,
        blastRadius: spec.blastRadius,
        damage: spec.damage,
      });
      this._emit("red_charge", { caster, pos: burstOrigin, dir: { x: fwdX, z: fwdZ }, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- GOJO: HOLLOW PURPLE ----
    if (abilityId === "purple") {
      caster.castLockTimer = spec.prepTime + 0.24;
      caster.currentCast = "purple";
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.45);
      this.activeEntities.push({
        type: "purple",
        caster,
        pos: { x: caster.pos.x + fwdX * 1.1, y: caster.pos.y + 1.3, z: caster.pos.z + fwdZ * 1.1 },
        dir: { x: fwdX, y: 0, z: fwdZ },
        age: 0,
        prepTime: spec.prepTime,
        launched: false,
        traveled: 0,
        maxRange: spec.maxRange,
        speed: spec.speed,
        radius: spec.radius,
        damage: spec.damage,
        hitIds: new Set(),
      });
      this._emit("purple_prep", { caster, prepTime: spec.prepTime, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- SUKUNA: KING'S AWAKENING POWER-UP ----
    if (abilityId === "shrine_overdrive") {
      caster.overdriveTimer = spec.duration;
      caster.overdriveActive = true;
      caster.castLockTimer = spec.castTime;
      caster.currentCast = "overdrive";
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.42);
      const healed = Math.min(caster.health.maxHp - caster.health.hp, spec.healAmount);
      caster.health.hp = Math.min(caster.health.maxHp, caster.health.hp + spec.healAmount);
      this._emit("overdrive_start", { caster, duration: spec.duration, healAmount: healed, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- SUKUNA: DISMANTLE (3 FLYING SPATIAL SLASHES) ----
    if (abilityId === "dismantle") {
      caster.castLockTimer = spec.castTime;
      caster.currentCast = "dismantle";
      const baseYaw = caster.yaw;
      const spreadAngles = [-0.22, 0, 0.22];
      const spawnIds = [];
      for (let idx = 0; idx < spreadAngles.length; idx++) {
        const a = baseYaw + spreadAngles[idx];
        const dx = Math.sin(a);
        const dz = Math.cos(a);
        const uid = `dism_${this.nextUid++}`;
        spawnIds.push(uid);
        this.activeEntities.push({
          type: "dismantle_blade",
          uid,
          caster,
          pos: { x: caster.pos.x + dx * 0.9, y: caster.pos.y + 1.18 + (idx - 1) * 0.14, z: caster.pos.z + dz * 0.9 },
          dir: { x: dx, y: 0, z: dz },
          yaw: a,
          tilt: idx === 0 ? -0.48 : idx === 2 ? 0.48 : 0.1,
          age: 0,
          delay: idx * 0.05,
          launched: false,
          traveled: 0,
          maxRange: spec.maxRange,
          speed: spec.speed,
          radius: spec.bladeRadius,
          damage: spec.damage,
          hitIds: new Set(),
        });
      }
      this._emit("dismantle_cast", { caster, spawnIds, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- SUKUNA: CLEAVE · SPIDERWEB ----
    if (abilityId === "cleave") {
      caster.castLockTimer = spec.castTime;
      caster.currentCast = "cleave";
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.30);
      const center = {
        x: caster.pos.x + fwdX * 1.65,
        y: caster.pos.y + 0.12,
        z: caster.pos.z + fwdZ * 1.65,
      };
      this.activeEntities.push({
        type: "cleave_web",
        uid: `cleave_${this.nextUid++}`,
        caster,
        pos: center,
        dir: { x: fwdX, z: fwdZ },
        age: 0,
        pulsesDone: 0,
        pulseTimes: [0.16, 0.30, 0.44],
        blastRadius: spec.blastRadius,
        damage: spec.damage,
      });
      this._emit("cleave_charge", { caster, pos: center, radius: spec.blastRadius, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- SUKUNA: DIVINE FLAME · FUGA ("OPEN") ----
    if (abilityId === "fuga") {
      caster.castLockTimer = spec.prepTime + 0.25;
      caster.currentCast = "fuga";
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.58);
      const uid = `fuga_${this.nextUid++}`;
      this.activeEntities.push({
        type: "fuga_arrow",
        uid,
        caster,
        pos: { x: caster.pos.x + fwdX * 0.9, y: caster.pos.y + 1.38, z: caster.pos.z + fwdZ * 0.9 },
        dir: { x: fwdX, y: 0, z: fwdZ },
        age: 0,
        prepTime: spec.prepTime,
        launched: false,
        detonated: false,
        traveled: 0,
        maxRange: spec.maxRange,
        speed: spec.speed,
        radius: spec.radius,
        blastRadius: spec.blastRadius,
        arrowDamage: spec.arrowDamage,
        blastDamage: spec.blastDamage,
        hitIds: new Set(),
      });
      this._emit("fuga_prep", { caster, uid, prepTime: spec.prepTime, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- TOJI: 1. HEAVENLY RESTRICTION (SPEED + ATK + AUTO PROJ EVADE) ----
    if (abilityId === "heavenly_restriction") {
      caster.heavenlyBuffTimer = spec.duration;
      caster.overdriveTimer = Math.max(caster.overdriveTimer || 0, spec.duration);
      caster.overdriveActive = true;
      caster.autoProjectileEvadeReady = true;
      caster.castLockTimer = spec.castTime;
      caster.currentCast = "heavenly_restriction";
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.35);
      this._emit("heavenly_start", { caster, duration: spec.duration, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- TOJI: 2. ISOH: NULLIFY THRUST (GUARD & BUFF BREAKER) ----
    if (abilityId === "isoh_nullify") {
      caster.castLockTimer = spec.windupTime + 0.36;
      caster.currentCast = "isoh_nullify";
      const uid = `nullify_${this.nextUid++}`;
      this.activeEntities.push({
        type: "isoh_nullify",
        uid,
        caster,
        age: 0,
        windupTime: spec.windupTime,
        lunged: false,
        hitDone: false,
        reach: spec.reach,
        damage: spec.damage,
      });
      this._emit("nullify_windup", { caster, uid, windupTime: spec.windupTime, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- TOJI: 3. FLY HEAD SWARM (BLIND + SILENT BEHIND-BACK AMBUSH) ----
    if (abilityId === "fly_head_swarm") {
      caster.castLockTimer = spec.castTime;
      caster.currentCast = "fly_head_swarm";
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.38);
      const center = targetPos
        ? { x: targetPos.x, y: 1.25, z: targetPos.z }
        : { x: caster.pos.x + fwdX * 3.5, y: 1.25, z: caster.pos.z + fwdZ * 3.5 };
      const uid = `flyhead_${this.nextUid++}`;
      this.activeEntities.push({
        type: "fly_head_swarm",
        uid,
        caster,
        pos: center,
        age: 0,
        duration: spec.duration,
        ambushDone: false,
        damage: spec.damage,
      });
      this._emit("flyhead_start", { caster, uid, pos: center, duration: spec.duration, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- TOJI: 4. CHAIN OF A THOUSAND MILES (180° SWEEP + YANK) ----
    if (abilityId === "chain_miles") {
      caster.castLockTimer = spec.windupTime + 0.36;
      caster.currentCast = "chain_miles";
      const uid = `chain_${this.nextUid++}`;
      this.activeEntities.push({
        type: "chain_miles",
        uid,
        caster,
        age: 0,
        windupTime: spec.windupTime,
        swept: false,
        radius: spec.radius,
        damage: spec.damage,
      });
      this._emit("chain_windup", { caster, uid, pos: { x: caster.pos.x, y: 1.1, z: caster.pos.z }, radius: spec.radius, yaw: caster.yaw, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- TOJI: ULTIMATE — FURY CUT: OMNIDIRECTIONAL BLITZ ----
    if (abilityId === "fury_cut") {
      caster.castLockTimer = spec.windupDuration + spec.blitzDuration + spec.finisherDuration;
      caster.currentCast = "fury_windup";
      caster.invincibleTimer = Math.max(caster.invincibleTimer, spec.windupDuration + spec.blitzDuration + spec.finisherDuration + 0.2);
      const uid = `fury_${this.nextUid++}`;
      this.activeEntities.push({
        type: "fury_cut",
        uid,
        caster,
        age: 0,
        phase: "windup",
        hopsDone: 0,
        hopAccum: 0,
        finisherHitDone: false,
        spec,
      });
      this._emit("fury_windup", { caster, uid, duration: spec.windupDuration, spec });
      return { ok: true, abilityId, spec };
    }

    return { ok: false, reason: "UNKNOWN" };
  }

  /**
   * AI Rival Sorcerer Cursed Technique activation (legacy fallback + keeps AI compatibility).
   */
  activateRivalSpecial(specId, caster) {
    if (!caster || caster.health.isDead()) return { ok: false };
    const cost = specId === "crimson_pulse" ? 28 : 34;
    const check = caster.energy.canUse(specId, cost, false);
    if (!check.ok) return check;
    caster.energy.consume(specId, cost, 8.0, false);

    const fwdX = Math.sin(caster.yaw);
    const fwdZ = Math.cos(caster.yaw);
    caster.castLockTimer = 0.34;
    caster.currentCast = "rival_special";

    if (specId === "crimson_pulse") {
      this.activeEntities.push({
        type: "rival_pulse",
        caster,
        pos: { x: caster.pos.x + fwdX * 1.2, y: caster.pos.y + 1.1, z: caster.pos.z + fwdZ * 1.2 },
        dir: { x: fwdX, y: 0, z: fwdZ },
        age: 0,
        triggerTime: 0.20,
        triggered: false,
        blastRadius: 3.6,
        damage: 88,
      });
      this._emit("rival_pulse_charge", { caster });
    } else {
      this.activeEntities.push({
        type: "rival_wave",
        caster,
        pos: { x: caster.pos.x + fwdX * 1.1, y: caster.pos.y + 1.15, z: caster.pos.z + fwdZ * 1.1 },
        dir: { x: fwdX, y: 0, z: fwdZ },
        age: 0,
        prepTime: 0.24,
        launched: false,
        traveled: 0,
        maxRange: 15.0,
        speed: 14.5,
        radius: 0.95,
        damage: 96,
        hitIds: new Set(),
      });
      this._emit("rival_wave_prep", { caster });
    }
    return { ok: true };
  }

  tick(dt, fighters, hitDetection, onAbilityHit) {
    for (let i = this.activeEntities.length - 1; i >= 0; i--) {
      const ent = this.activeEntities[i];
      ent.age += dt;

      if (ent.type === "blue") {
        for (const f of fighters) {
          if (f === ent.caster || f.health.isDead()) continue;
          const dx = ent.pos.x - f.pos.x;
          const dz = ent.pos.z - f.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= ent.pullRadius) {
            if (dist > 0.45) {
              const pull = ent.pullStrength * (1.0 - dist / (ent.pullRadius * 1.35));
              f.pos.x += (dx / dist) * pull * dt;
              f.pos.z += (dz / dist) * pull * dt;
            }
            if (!ent.impactDone && dist < 2.2) {
              ent.impactDone = true;
              onAbilityHit(ent.caster, f, {
                id: "ABILITY_BLUE",
                label: "LAPSE: BLUE!",
                damage: ent.damage,
                hitstun: 0.72,
                blockstun: 0.28,
                hitstop: 0.08,
                knockbackFwd: 0.5,
                knockbackUp: 4.8,
                canLaunch: true,
                causesKnockdown: false,
                isHeavyImpact: true,
                unblockable: false,
              }, ent.pos);
            }
          }
        }
        if (ent.age >= ent.duration) {
          this._emit("blue_end", ent);
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "red" || ent.type === "rival_pulse") {
        if (!ent.triggered && ent.age >= ent.triggerTime) {
          ent.triggered = true;
          const center = {
            x: ent.caster.pos.x + ent.dir.x * 1.6,
            y: ent.caster.pos.y + 1.15,
            z: ent.caster.pos.z + ent.dir.z * 1.6,
          };
          ent.pos = center;
          this._emit(ent.type === "red" ? "red_detonate" : "rival_pulse_detonate", {
            caster: ent.caster,
            pos: center,
            dir: ent.dir,
            radius: ent.blastRadius,
          });
          for (const f of fighters) {
            if (f === ent.caster || f.health.isDead()) continue;
            const res = hitDetection.evaluateSphereHit(center, ent.blastRadius, f, false);
            if (res.hit) {
              onAbilityHit(ent.caster, f, {
                id: ent.type === "red" ? "ABILITY_RED" : "RIVAL_PULSE",
                label: ent.type === "red" ? "REVERSAL: RED!" : "CRIMSON BURST!",
                damage: ent.damage,
                hitstun: 0.78,
                blockstun: 0.34,
                hitstop: 0.11,
                knockbackFwd: ent.type === "red" ? 13.8 : 8.5,
                knockbackUp: 3.6,
                causesKnockdown: true,
                isHeavyImpact: true,
                unblockable: false,
              }, center, res.outcome);
            }
          }
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "purple" || ent.type === "rival_wave") {
        if (!ent.launched) {
          const fwdX = Math.sin(ent.caster.yaw);
          const fwdZ = Math.cos(ent.caster.yaw);
          ent.dir.x = fwdX;
          ent.dir.z = fwdZ;
          ent.pos.x = ent.caster.pos.x + fwdX * 1.15;
          ent.pos.y = ent.caster.pos.y + 1.32;
          ent.pos.z = ent.caster.pos.z + fwdZ * 1.15;

          if (ent.age >= ent.prepTime) {
            ent.launched = true;
            this._emit(ent.type === "purple" ? "purple_launch" : "rival_wave_launch", ent);
          }
        } else {
          const step = ent.speed * dt;
          ent.pos.x += ent.dir.x * step;
          ent.pos.z += ent.dir.z * step;
          ent.traveled += step;

          this._emit(ent.type === "purple" ? "purple_move" : "rival_wave_move", ent);

          for (const f of fighters) {
            if (f === ent.caster || f.health.isDead() || ent.hitIds.has(f.id)) continue;
            const bypassInf = ent.type === "purple";
            const res = hitDetection.evaluateSphereHit(ent.pos, ent.radius + 0.45, f, ent.type === "purple");
            if (res.hit) {
              ent.hitIds.add(f.id);
              onAbilityHit(ent.caster, f, {
                id: ent.type === "purple" ? "ABILITY_PURPLE" : "RIVAL_WAVE",
                label: ent.type === "purple" ? "HOLLOW PURPLE!!" : "CURSED WAVE!",
                damage: ent.damage,
                hitstun: 1.05,
                blockstun: 0.42,
                hitstop: ent.type === "purple" ? 0.16 : 0.08,
                knockbackFwd: ent.type === "purple" ? 15.0 : 9.0,
                knockbackUp: ent.type === "purple" ? 4.8 : 2.5,
                causesKnockdown: true,
                isHeavyImpact: true,
                isCritical: ent.type === "purple",
                unblockable: ent.type === "purple",
                bypassInfinity: bypassInf,
              }, ent.pos, res.outcome);

              if (ent.type === "purple") {
                this._emit("purple_impact", ent);
              } else {
                this._emit("rival_wave_end", ent);
                this.activeEntities.splice(i, 1);
                break;
              }
            }
          }

          if (this.activeEntities[i] === ent && ent.traveled >= ent.maxRange) {
            this._emit(ent.type === "purple" ? "purple_end" : "rival_wave_end", ent);
            this.activeEntities.splice(i, 1);
          }
        }
      } else if (ent.type === "dismantle_blade") {
        if (!ent.launched) {
          if (ent.age >= ent.delay) {
            ent.launched = true;
            this._emit("dismantle_launch", ent);
          }
          continue;
        }
        const step = ent.speed * dt;
        ent.pos.x += ent.dir.x * step;
        ent.pos.z += ent.dir.z * step;
        ent.traveled += step;
        this._emit("dismantle_move", ent);

        let removeBlade = false;
        for (const f of fighters) {
          if (f === ent.caster || f.health.isDead() || ent.hitIds.has(f.id)) continue;
          const res = hitDetection.evaluateSphereHit(ent.pos, ent.radius, f, false);
          if (res.hit) {
            ent.hitIds.add(f.id);
            onAbilityHit(ent.caster, f, {
              id: "ABILITY_DISMANTLE",
              label: "DISMANTLE!",
              isSlash: true,
              damage: ent.damage,
              chipDamage: 14,
              hitstun: 0.44,
              blockstun: 0.24,
              hitstop: 0.055,
              knockbackFwd: 5.5,
              knockbackUp: 1.1,
              causesKnockdown: false,
              isHeavyImpact: true,
              unblockable: false,
            }, ent.pos, res.outcome);
            this._emit("dismantle_hit", ent);
            removeBlade = true;
            break;
          }
        }
        if (removeBlade || ent.traveled >= ent.maxRange) {
          this._emit("dismantle_end", ent);
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "cleave_web") {
        while (ent.pulsesDone < ent.pulseTimes.length && ent.age >= ent.pulseTimes[ent.pulsesDone]) {
          const isFinal = ent.pulsesDone === ent.pulseTimes.length - 1;
          ent.pulsesDone += 1;
          this._emit("cleave_slash", { caster: ent.caster, pos: ent.pos, radius: ent.blastRadius, isFinal });
          for (const f of fighters) {
            if (f === ent.caster || f.health.isDead()) continue;
            // Core hits break guard directly ("Cleave adapts to cut tough targets")
            const dist = Math.hypot(f.pos.x - ent.pos.x, f.pos.z - ent.pos.z);
            const coreBreak = dist <= 2.6;
            const res = hitDetection.evaluateSphereHit(ent.pos, ent.blastRadius, f, coreBreak);
            if (res.hit) {
              onAbilityHit(ent.caster, f, {
                id: "ABILITY_CLEAVE",
                label: isFinal ? "CLEAVE · SPIDERWEB!" : "CLEAVE!",
                isSlash: true,
                damage: isFinal ? ent.damage + 12 : ent.damage,
                chipDamage: 20,
                hitstun: isFinal ? 0.85 : 0.36,
                blockstun: 0.28,
                hitstop: isFinal ? 0.11 : 0.045,
                knockbackFwd: isFinal ? 9.5 : 1.4,
                knockbackUp: isFinal ? 4.4 : 0.4,
                causesKnockdown: isFinal,
                isHeavyImpact: true,
                isCritical: isFinal,
                unblockable: coreBreak,
              }, ent.pos, res.outcome);
            }
          }
        }
        if (ent.pulsesDone >= ent.pulseTimes.length && ent.age >= ent.pulseTimes[ent.pulseTimes.length - 1] + 0.12) {
          this._emit("cleave_end", ent);
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "fuga_arrow") {
        if (!ent.launched) {
          const fwdX = Math.sin(ent.caster.yaw);
          const fwdZ = Math.cos(ent.caster.yaw);
          ent.dir.x = fwdX;
          ent.dir.z = fwdZ;
          ent.pos.x = ent.caster.pos.x + fwdX * 0.92;
          ent.pos.y = ent.caster.pos.y + 1.40;
          ent.pos.z = ent.caster.pos.z + fwdZ * 0.92;
          if (ent.age >= ent.prepTime) {
            ent.launched = true;
            this._emit("fuga_launch", ent);
          }
        } else {
          const step = ent.speed * dt;
          ent.pos.x += ent.dir.x * step;
          ent.pos.z += ent.dir.z * step;
          ent.traveled += step;
          this._emit("fuga_move", ent);

          let shouldDetonate = false;
          for (const f of fighters) {
            if (f === ent.caster || f.health.isDead() || ent.hitIds.has(f.id)) continue;
            const res = hitDetection.evaluateSphereHit(ent.pos, ent.radius + 0.4, f, true);
            if (res.hit) {
              ent.hitIds.add(f.id);
              onAbilityHit(ent.caster, f, {
                id: "ABILITY_FUGA_ARROW",
                label: "DIVINE FLAME!",
                damage: ent.arrowDamage,
                hitstun: 0.75,
                blockstun: 0.35,
                hitstop: 0.08,
                knockbackFwd: 5.5,
                knockbackUp: 2.2,
                causesKnockdown: false,
                isHeavyImpact: true,
                isCritical: true,
                unblockable: true,
                bypassInfinity: true,
              }, ent.pos, res.outcome);
              shouldDetonate = true;
              break;
            }
          }

          if (shouldDetonate || ent.traveled >= ent.maxRange) {
            const center = { x: ent.pos.x, y: 0.8, z: ent.pos.z };
            this._emit("fuga_detonate", { caster: ent.caster, pos: center, radius: ent.blastRadius, uid: ent.uid });
            for (const f of fighters) {
              if (f === ent.caster || f.health.isDead()) continue;
              const res = hitDetection.evaluateSphereHit(center, ent.blastRadius, f, true);
              if (res.hit) {
                onAbilityHit(ent.caster, f, {
                  id: "ABILITY_FUGA",
                  label: "FUGA · THERMOBARIC NOVA!!",
                  damage: ent.blastDamage,
                  hitstun: 1.15,
                  blockstun: 0.45,
                  hitstop: 0.16,
                  knockbackFwd: 14.5,
                  knockbackUp: 7.2,
                  causesKnockdown: true,
                  isHeavyImpact: true,
                  isCritical: true,
                  unblockable: true,
                  bypassInfinity: true,
                }, center, res.outcome);
              }
            }
            this._emit("fuga_end", ent);
            this.activeEntities.splice(i, 1);
          }
        }
      } else if (ent.type === "isoh_nullify") {
        const c = ent.caster;
        if (c.health.isDead()) {
          this.activeEntities.splice(i, 1);
          continue;
        }
        if (!ent.lunged && ent.age >= ent.windupTime) {
          ent.lunged = true;
          const fwdX = Math.sin(c.yaw);
          const fwdZ = Math.cos(c.yaw);
          c.vel.x = fwdX * 16.5;
          c.vel.z = fwdZ * 16.5;
          c.isDashing = true;
          c.dashTimer = 0.18;
          this._emit("nullify_lunge", { caster: c, uid: ent.uid, pos: { x: c.pos.x, y: c.pos.y + 1.0, z: c.pos.z } });
        }
        if (ent.lunged && !ent.hitDone && ent.age >= ent.windupTime + 0.06) {
          const fwdX = Math.sin(c.yaw);
          const fwdZ = Math.cos(c.yaw);
          const probe = { x: c.pos.x + fwdX * 1.45, y: c.pos.y + 1.05, z: c.pos.z + fwdZ * 1.45 };
          for (const f of fighters) {
            if (f === c || f.health.isDead()) continue;
            const res = hitDetection.evaluateSphereHit(probe, ent.reach * 0.65, f, true, false);
            if (res.hit) {
              ent.hitDone = true;
              // Cancels Infinity, Overdrive, Heavenly Buffs, Frenzy, and interrupts Domain Expansion windup!
              f.infinityActive = false;
              f.infinityTimer = 0;
              f.overdriveActive = false;
              f.overdriveTimer = 0;
              f.heavenlyBuffTimer = 0;
              f.frenzyTimer = 0;
              this._emit("nullify_impact", { caster: c, victim: f, pos: probe });
              onAbilityHit(c, f, {
                id: "ABILITY_ISOH_NULLIFY",
                label: "ISOH · TECHNIQUE NULLIFIED!",
                isSlash: true,
                isWeapon: true,
                damage: ent.damage,
                hitstun: 0.72,
                blockstun: 0.35,
                hitstop: 0.11,
                knockbackFwd: 6.2,
                knockbackUp: 1.5,
                isHeavyImpact: true,
                isCritical: true,
                unblockable: true,
                bypassInfinity: true,
                cancelsBuffs: true,
                interruptDomainWindup: true,
              }, probe, res.outcome);
              break;
            }
          }
        }
        if (ent.age >= ent.windupTime + 0.36) {
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "fly_head_swarm") {
        const c = ent.caster;
        const opp = fighters.find((f) => f !== c && !f.health.isDead());
        if (!ent.ambushDone && opp && ent.age >= 0.12) {
          ent.ambushDone = true;
          opp.flyHeadBlindTimer = ent.duration;
          ent.pos.x = opp.pos.x;
          ent.pos.z = opp.pos.z;
          // Silent dash directly behind player's back for ambush backstab!
          const backX = -Math.sin(opp.yaw);
          const backZ = -Math.cos(opp.yaw);
          c.pos.x = Math.max(-13.0, Math.min(13.0, opp.pos.x + backX * 1.65));
          c.pos.z = Math.max(-12.8, Math.min(12.8, opp.pos.z + backZ * 1.65));
          c.facePoint(opp.pos.x, opp.pos.z, true);
          this._emit("flyhead_ambush", { caster: c, victim: opp, uid: ent.uid, pos: { x: opp.pos.x, y: opp.pos.y + 1.25, z: opp.pos.z }, duration: ent.duration });
          onAbilityHit(c, opp, {
            id: "ABILITY_FLY_HEADS",
            label: "FLY HEAD AMBUSH!",
            damage: ent.damage,
            hitstun: 0.38,
            hitstop: 0.04,
            knockbackFwd: 1.5,
            unblockable: true,
            bypassInfinity: true,
          }, ent.pos, "clean");
        }
        if (ent.age >= ent.duration) {
          this._emit("flyhead_end", ent);
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "chain_miles") {
        const c = ent.caster;
        if (!ent.swept && ent.age >= ent.windupTime) {
          ent.swept = true;
          const fwdX = Math.sin(c.yaw);
          const fwdZ = Math.cos(c.yaw);
          this._emit("chain_sweep", { caster: c, uid: ent.uid, pos: { x: c.pos.x, y: 1.05, z: c.pos.z }, yaw: c.yaw, radius: ent.radius });
          for (const f of fighters) {
            if (f === c || f.health.isDead()) continue;
            const dx = f.pos.x - c.pos.x;
            const dz = f.pos.z - c.pos.z;
            const d = Math.hypot(dx, dz);
            const dot = d > 0.05 ? (fwdX * dx + fwdZ * dz) / d : 1.0;
            // Wide 180+ deg front sweep catching back-dashes
            if (d <= ent.radius && dot >= -0.05) {
              const res = hitDetection.evaluateSphereHit(f.pos, 1.5, f, false, false);
              if (res.hit) {
                // Yank target back into melee range right in front of Toji!
                if (res.outcome !== "perfect_dodge") {
                  f.pos.x = Math.max(-13.2, Math.min(13.2, c.pos.x + fwdX * 1.55));
                  f.pos.z = Math.max(-13.0, Math.min(13.0, c.pos.z + fwdZ * 1.55));
                }
                onAbilityHit(c, f, {
                  id: "ABILITY_CHAIN_MILES",
                  label: "CHAIN YANK!",
                  isSlash: true,
                  isWeapon: true,
                  damage: ent.damage,
                  chipDamage: 24,
                  hitstun: 0.65,
                  blockstun: 0.30,
                  hitstop: 0.085,
                  knockbackFwd: 0.5,
                  knockbackUp: 1.2,
                  isHeavyImpact: true,
                  bypassInfinity: true,
                }, f.pos, res.outcome);
              }
            }
          }
        }
        if (ent.age >= ent.windupTime + 0.36) {
          this._emit("chain_end", ent);
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "fury_cut") {
        const c = ent.caster;
        const spec = ent.spec;
        const target = fighters.find((f) => f !== c && !f.health.isDead());
        if (c.health.isDead() || !target) {
          c.currentCast = "";
          c.castLockTimer = 0;
          this._emit("fury_shatter", { caster: c, uid: ent.uid, pos: target?.pos || c.pos });
          this.activeEntities.splice(i, 1);
          continue;
        }

        if (ent.phase === "windup") {
          c.facePoint(target.pos.x, target.pos.z, true);
          if (ent.age >= spec.windupDuration) {
            ent.phase = "blitz";
            ent.hopAccum = spec.hopInterval; // Trigger hop #1 immediately!
            this._emit("fury_blitz_start", { caster: c, target, uid: ent.uid });
          }
        } else if (ent.phase === "blitz") {
          ent.hopAccum += dt;
          while (ent.hopAccum >= spec.hopInterval && ent.hopsDone < spec.totalHops) {
            ent.hopAccum -= spec.hopInterval;
            ent.hopsDone += 1;
            const prevPos = { x: c.pos.x, y: c.pos.y, z: c.pos.z };
            // 360-degree omnidirectional hop + diagonal aerial angles around player
            const ang = (ent.hopsDone * 2.39996) + (Math.random() - 0.5) * 0.45;
            const yHop = ent.hopsDone % 3 === 0 ? 0.85 : ent.hopsDone % 2 === 0 ? 0.35 : 0;
            c.pos.x = Math.max(-13.0, Math.min(13.0, target.pos.x + Math.cos(ang) * spec.hopRadius));
            c.pos.z = Math.max(-12.8, Math.min(12.8, target.pos.z + Math.sin(ang) * spec.hopRadius));
            c.pos.y = yHop;
            c.facePoint(target.pos.x, target.pos.z, true);
            c.currentCast = "fury_blitz";

            this._emit("fury_hop", {
              caster: c,
              target,
              hopIndex: ent.hopsDone,
              prevPos,
              newPos: { x: c.pos.x, y: c.pos.y, z: c.pos.z },
              targetPos: { x: target.pos.x, y: target.pos.y + 1.05, z: target.pos.z },
            });

            const res = hitDetection.evaluateSphereHit(target.pos, 2.5, target, false, false);
            if (res.hit) {
              onAbilityHit(c, target, {
                id: "ABILITY_FURY_CUT_HOP",
                label: "FURY CUT!",
                isSlash: true,
                isWeapon: true,
                damage: spec.hopDamage,
                chipDamage: 5,
                hitstun: 0.24,
                blockstun: 0.12,
                hitstop: 0.022,
                knockbackFwd: 0.3,
                bypassInfinity: true,
                bypassZoneCooldown: true,
              }, { x: target.pos.x, y: target.pos.y + 1.1, z: target.pos.z }, res.outcome);
            }
          }
          if (ent.age >= spec.windupDuration + spec.blitzDuration && ent.hopsDone >= spec.totalHops) {
            ent.phase = "finisher";
            const fwdX = Math.sin(target.yaw);
            const fwdZ = Math.cos(target.yaw);
            c.pos.x = Math.max(-13.0, Math.min(13.0, target.pos.x + fwdX * 1.55));
            c.pos.z = Math.max(-12.8, Math.min(12.8, target.pos.z + fwdZ * 1.55));
            c.pos.y = 0;
            c.facePoint(target.pos.x, target.pos.z, true);
            c.currentCast = "fury_finisher";
            this._emit("fury_finisher_pose", { caster: c, target, uid: ent.uid });
          }
        } else if (ent.phase === "finisher") {
          if (!ent.finisherHitDone && ent.age >= spec.windupDuration + spec.blitzDuration + 0.16) {
            ent.finisherHitDone = true;
            this._emit("fury_shatter", { caster: c, target, uid: ent.uid, pos: { x: target.pos.x, y: target.pos.y + 1.1, z: target.pos.z } });
            const res = hitDetection.evaluateSphereHit(target.pos, 2.8, target, true, false);
            if (res.hit) {
              onAbilityHit(c, target, {
                id: "ABILITY_FURY_CUT_FINISHER",
                label: "FURY CUT · SEVERED!!",
                isSlash: true,
                isWeapon: true,
                damage: spec.finisherDamage,
                chipDamage: 30,
                hitstun: 0.95,
                hitstop: 0.16,
                knockbackFwd: 13.5,
                knockbackUp: 5.8,
                causesKnockdown: true,
                isHeavyImpact: true,
                isCritical: true,
                unblockable: true,
                bypassInfinity: true,
              }, { x: target.pos.x, y: target.pos.y + 1.15, z: target.pos.z }, res.outcome);
            }
          }
          if (ent.age >= spec.windupDuration + spec.blitzDuration + spec.finisherDuration) {
            c.currentCast = "";
            c.castLockTimer = 0;
            this.activeEntities.splice(i, 1);
          }
        }
      }
    }
  }
}
