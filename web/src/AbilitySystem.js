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
    duration: 5.5,
    castTime: 0.34,
    drainPerSec: 2.2,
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
    damage: 74,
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
    damage: 112,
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
    damage: 210,
  },

  // ---------------- RYOMEN SUKUNA ----------------
  shrine_overdrive: {
    id: "shrine_overdrive",
    character: "sukuna",
    name: "King's Awakening",
    subtitle: "Moderate RCT heal + buff",
    keyAction: "abilityInfinity",
    ceCost: 24,
    cooldown: 12.5,
    duration: 7.5,
    castTime: 0.46,
    healAmount: 75,
  },
  dismantle: {
    id: "dismantle",
    character: "sukuna",
    name: "Dismantle",
    subtitle: "High-dmg flying slash triad",
    keyAction: "abilityBlue",
    ceCost: 24,
    cooldown: 5.8,
    castTime: 0.36,
    speed: 25.0,
    maxRange: 19.5,
    bladeRadius: 1.15,
    damage: 62,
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
    damage: 52,
  },
  fuga: {
    id: "fuga",
    character: "sukuna",
    name: "Divine Flame · Fuga",
    subtitle: "Apex long-range hellfire arrow",
    keyAction: "abilityPurple",
    ceCost: 60,
    cooldown: 16.5,
    prepTime: 0.88,
    speed: 26.0,
    radius: 1.35,
    blastRadius: 5.8,
    maxRange: 23.0,
    arrowDamage: 128,
    blastDamage: 156,
  },

  // ---------------- TOJI FUSHIGURO ("SORCERER KILLER") ----------------
  heavenly_restriction: {
    id: "heavenly_restriction",
    character: "toji",
    name: "Heavenly Restriction",
    subtitle: "+15% spd/+12% atk + proj evade",
    keyAction: "abilityInfinity",
    ceCost: 24,
    cooldown: 12.5,
    duration: 6.0,
    castTime: 0.34,
  },
  isoh_nullify: {
    id: "isoh_nullify",
    character: "toji",
    name: "ISOH: Nullify Thrust",
    subtitle: "Strong close thrust & buff break",
    keyAction: "abilityBlue",
    ceCost: 26,
    cooldown: 8.0,
    windupTime: 0.36,
    reach: 2.85,
    damage: 88,
  },
  fly_head_swarm: {
    id: "fly_head_swarm",
    character: "toji",
    name: "Fly Head Swarm",
    subtitle: "Light blind & ambush dash",
    keyAction: "abilityRed",
    ceCost: 30,
    cooldown: 10.5,
    duration: 2.6,
    castTime: 0.34,
    damage: 28,
  },
  chain_miles: {
    id: "chain_miles",
    character: "toji",
    name: "Chain of a Thousand Miles",
    subtitle: "Gap-closer yank (low range dmg)",
    keyAction: "abilityPurple",
    ceCost: 36,
    cooldown: 10.0,
    windupTime: 0.18,
    radius: 4.6,
    damage: 68,
  },
  fury_cut: {
    id: "fury_cut",
    character: "toji",
    name: "Fury Cut: Omnidirectional Blitz",
    subtitle: "360° Blitz + Final Impale",
    keyAction: "domain",
    ceCost: 0,
    requiresFullDomain: true,
    cooldown: 24.0,
    windupDuration: 0.40,
    blitzDuration: 1.60,
    finisherDuration: 0.60,
    hopInterval: 0.16,
    totalHops: 10,
    hopRadius: 1.8,
    hopDamage: 11,
    finisherDamage: 55,
  },

  // ---------------- IRON MAN · MK-85 (MARVEL PROTOTYPE) ----------------
  thruster_dash: {
    id: "thruster_dash",
    character: "iron_man",
    name: "Thruster Dash",
    subtitle: "Flight overdrive + proj evade",
    keyAction: "abilityInfinity",
    ceCost: 22,
    cooldown: 10.5,
    duration: 5.5,
    castTime: 0.28,
  },
  repulsor_blast: {
    id: "repulsor_blast",
    character: "iron_man",
    name: "Repulsor Blast",
    subtitle: "Twin palm arc-beam projectiles",
    keyAction: "abilityBlue",
    ceCost: 24,
    cooldown: 5.5,
    castTime: 0.30,
    speed: 25.0,
    maxRange: 19.0,
    radius: 1.05,
    damage: 54,
  },
  micro_missiles: {
    id: "micro_missiles",
    character: "iron_man",
    name: "Micro-Missiles",
    subtitle: "Multi-warhead pod salvo",
    keyAction: "abilityRed",
    ceCost: 30,
    cooldown: 8.0,
    castTime: 0.36,
    blastRadius: 4.2,
    damage: 42,
  },
  unibeam: {
    id: "unibeam",
    character: "iron_man",
    name: "Unibeam",
    subtitle: "Chest reactor piercing laser",
    keyAction: "abilityPurple",
    ceCost: 54,
    cooldown: 14.5,
    prepTime: 0.56,
    speed: 28.0,
    radius: 1.45,
    blastRadius: 4.5,
    maxRange: 22.0,
    damage: 195,
  },
  house_party: {
    id: "house_party",
    character: "iron_man",
    name: "House Party Barrage",
    subtitle: "Armor Protocol · Orbital Salvo",
    keyAction: "domain",
    ceCost: 0,
    requiresFullDomain: true,
    cooldown: 24.0,
    windupDuration: 0.45,
    salvoCount: 6,
    blastRadius: 5.2,
    damage: 34,
  },

  // ---------------- MONKEY D. LUFFY (ONE PIECE) ----------------
  gear_second: {
    id: "gear_second",
    character: "luffy",
    name: "Gear Second",
    subtitle: "Haki speed + proj evade",
    keyAction: "abilityInfinity",
    ceCost: 22,
    cooldown: 11.0,
    duration: 6.0,
    castTime: 0.30,
  },
  gum_pistol: {
    id: "gum_pistol",
    character: "luffy",
    name: "Gum-Gum Pistol",
    subtitle: "High-speed Haki shockwave",
    keyAction: "abilityBlue",
    ceCost: 24,
    cooldown: 5.8,
    castTime: 0.30,
    speed: 26.0,
    maxRange: 19.0,
    radius: 1.15,
    damage: 58,
  },
  red_hawk: {
    id: "red_hawk",
    character: "luffy",
    name: "Red Hawk",
    subtitle: "Igneous Haki guard-break",
    keyAction: "abilityRed",
    ceCost: 30,
    cooldown: 8.5,
    castTime: 0.36,
    blastRadius: 4.6,
    damage: 104,
  },
  jet_gatling: {
    id: "jet_gatling",
    character: "luffy",
    name: "Jet Gatling",
    subtitle: "Supersonic Haki cannon",
    keyAction: "abilityPurple",
    ceCost: 52,
    cooldown: 14.0,
    prepTime: 0.50,
    speed: 24.0,
    radius: 1.45,
    blastRadius: 4.6,
    maxRange: 21.0,
    damage: 185,
  },
  bajrang_gun: {
    id: "bajrang_gun",
    character: "luffy",
    name: "Gomu Gomu no · Jet Gatling Storm",
    subtitle: "360° Omnidirectional Rubber Barrage",
    keyAction: "domain",
    ceCost: 0,
    requiresFullDomain: true,
    cooldown: 24.0,
    windupDuration: 0.22,
    barrageDuration: 1.68,
    finisherDuration: 0.35,
    tickInterval: 0.14,
    totalTicks: 12,
    tickDamage: 12,
    finisherDamage: 58,
    blastRadius: 8.5,
    damage: 202,
  },

  // ---------------- SON GOKU (DRAGON BALL Z) ----------------
  kaioken: {
    id: "kaioken",
    character: "goku",
    name: "Kaioken x10",
    subtitle: "Ki surge + heal + overdrive",
    keyAction: "abilityInfinity",
    ceCost: 24,
    cooldown: 12.0,
    duration: 6.5,
    castTime: 0.34,
    healAmount: 55,
  },
  ki_barrage: {
    id: "ki_barrage",
    character: "goku",
    name: "Ki Blast Volley",
    subtitle: "Twin golden plasma bolts",
    keyAction: "abilityBlue",
    ceCost: 24,
    cooldown: 5.5,
    castTime: 0.30,
    speed: 26.0,
    maxRange: 20.0,
    radius: 1.15,
    damage: 58,
  },
  dragon_fist: {
    id: "dragon_fist",
    character: "goku",
    name: "Dragon Fist",
    subtitle: "Shockwave guard-shatter",
    keyAction: "abilityRed",
    ceCost: 30,
    cooldown: 8.5,
    castTime: 0.38,
    blastRadius: 4.8,
    damage: 108,
  },
  kamehameha: {
    id: "kamehameha",
    character: "goku",
    name: "Kamehameha",
    subtitle: "Piercing azure Ki wave",
    keyAction: "abilityPurple",
    ceCost: 58,
    cooldown: 15.5,
    prepTime: 0.60,
    speed: 27.0,
    radius: 1.55,
    blastRadius: 5.0,
    maxRange: 23.0,
    damage: 206,
  },
  spirit_bomb: {
    id: "spirit_bomb",
    character: "goku",
    name: "Super Spirit Bomb",
    subtitle: "Planetary Genkidama Nova",
    keyAction: "domain",
    ceCost: 0,
    requiresFullDomain: true,
    cooldown: 24.0,
    windupDuration: 0.56,
    blastRadius: 7.8,
    damage: 204,
  },

  // ---------------- NARUTO UZUMAKI (NARUTO SHIPPUDEN) ----------------
  kurama_cloak: {
    id: "kurama_cloak",
    character: "naruto",
    name: "Kurama Link Mode",
    subtitle: "Heal + Nine-Tails speed",
    keyAction: "abilityInfinity",
    ceCost: 24,
    cooldown: 12.0,
    duration: 7.0,
    castTime: 0.32,
    healAmount: 65,
  },
  rasengan_dash: {
    id: "rasengan_dash",
    character: "naruto",
    name: "Rasengan Dash",
    subtitle: "Spinning chakra spiral dash",
    keyAction: "abilityBlue",
    ceCost: 24,
    cooldown: 5.8,
    castTime: 0.48,
    reach: 2.2,
    damage: 78,
  },
  rasenshuriken: {
    id: "rasenshuriken",
    character: "naruto",
    name: "Rasenshuriken",
    subtitle: "Wind-style cutting vortex",
    keyAction: "abilityPurple",
    ceCost: 52,
    cooldown: 14.0,
    castTime: 0.38,
    speed: 25.5,
    maxRange: 21.0,
    radius: 1.45,
    damage: 148,
  },
  clone_barrage: {
    id: "clone_barrage",
    character: "naruto",
    name: "Shadow Clone Rush",
    subtitle: "Multi-clone flank crush",
    keyAction: "abilityRed",
    ceCost: 30,
    cooldown: 8.2,
    castTime: 0.50,
    blastRadius: 4.5,
    damage: 98,
  },
  odama_rasengan: {
    id: "odama_rasengan",
    character: "naruto",
    name: "Odama Rasengan",
    subtitle: "Massive chakra sphere blast",
    keyAction: "abilityPurple",
    ceCost: 54,
    cooldown: 14.5,
    prepTime: 0.54,
    speed: 24.5,
    radius: 1.5,
    blastRadius: 4.8,
    maxRange: 21.5,
    damage: 192,
  },
  baryon_rush: {
    id: "baryon_rush",
    character: "naruto",
    name: "Six Paths · Beast Bomb",
    subtitle: "Bijudama Cataclysm",
    keyAction: "domain",
    ceCost: 0,
    requiresFullDomain: true,
    cooldown: 24.0,
    windupDuration: 0.54,
    blastRadius: 7.6,
    damage: 200,
  },

  // ---------------- SPIDER-MAN (MARVEL WEB-SHOOTER) ----------------
  spider_sense: {
    id: "spider_sense",
    character: "spiderman",
    name: "Spider-Sense",
    subtitle: "+15% agility + proj evade",
    keyAction: "abilityInfinity",
    ceCost: 22,
    cooldown: 10.5,
    duration: 5.5,
    castTime: 0.28,
  },
  web_zip: {
    id: "web_zip",
    character: "spiderman",
    name: "Web-Zip Strike",
    subtitle: "Tensile pull + flying kick",
    keyAction: "abilityBlue",
    ceCost: 24,
    cooldown: 6.2,
    castTime: 0.44,
    reach: 2.3,
    damage: 72,
  },
  web_snare: {
    id: "web_snare",
    character: "spiderman",
    name: "Web Snare Shot",
    subtitle: "Rapid web shots + 3s slow",
    keyAction: "abilityRed",
    ceCost: 28,
    cooldown: 8.0,
    castTime: 0.34,
    speed: 24.0,
    maxRange: 17.0,
    radius: 1.0,
    slowDuration: 3.0,
    damage: 22,
  },
  iron_spider_flurry: {
    id: "iron_spider_flurry",
    character: "spiderman",
    name: "Acrobat Web Slam",
    subtitle: "Aerial guard-break crash",
    keyAction: "abilityPurple",
    ceCost: 48,
    cooldown: 13.5,
    castTime: 0.45,
    blastRadius: 4.5,
    damage: 132,
  },
  maximum_spider: {
    id: "maximum_spider",
    character: "spiderman",
    name: "Maximum Spider",
    subtitle: "Web-Swinger Omni Blitz",
    keyAction: "domain",
    ceCost: 0,
    requiresFullDomain: true,
    cooldown: 24.0,
    windupDuration: 0.46,
    blastRadius: 7.0,
    damage: 190,
  },

  // ---------------- KRATOS (GOD OF WAR · LEVIATHAN AXE) ----------------
  spartan_rage: {
    id: "spartan_rage",
    character: "kratos",
    name: "Spartan Rage",
    subtitle: "+22% atk/spd surge & poise",
    keyAction: "abilityInfinity",
    ceCost: 24,
    cooldown: 11.5,
    duration: 6.0,
    castTime: 0.34,
    healAmount: 55,
  },
  leviathan_throw: {
    id: "leviathan_throw",
    character: "kratos",
    name: "Leviathan Throw",
    subtitle: "Frost axe throw + hand recall",
    keyAction: "abilityBlue",
    ceCost: 22,
    cooldown: 5.5,
    castTime: 0.40,
    windupDelay: 0.14,
    speed: 25.5,
    returnSpeed: 30.0,
    maxRange: 16.5,
    radius: 1.05,
    slowDuration: 2.5,
    damage: 78,
    returnDamage: 46,
  },
  frost_cleave: {
    id: "frost_cleave",
    character: "kratos",
    name: "Frost Cleave",
    subtitle: "Overhead slam + frost shockwave",
    keyAction: "abilityRed",
    ceCost: 30,
    cooldown: 8.2,
    castTime: 0.48,
    blastRadius: 3.9,
    slowDuration: 3.0,
    damage: 112,
  },
  leviathan_cyclone: {
    id: "leviathan_cyclone",
    character: "kratos",
    name: "Leviathan Cyclone",
    subtitle: "360° whirlwind frost-rage cleave",
    keyAction: "abilityPurple",
    ceCost: 44,
    cooldown: 12.0,
    castTime: 0.50,
    blastRadius: 4.3,
    slowDuration: 2.0,
    damage: 138,
  },
  wrath_of_sparta: {
    id: "wrath_of_sparta",
    character: "kratos",
    name: "Wrath of Sparta",
    subtitle: "God-Slayer Frost & Rage Calamity",
    keyAction: "domain",
    ceCost: 0,
    requiresFullDomain: true,
    cooldown: 24.0,
    windupDuration: 0.48,
    blastRadius: 7.4,
    damage: 215,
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
    for (const ent of this.activeEntities) {
      if (ent.type === "leviathan_axe_boomerang") {
        ent.caster?.setWeaponHidden?.(false);
        this._emit("dismantle_end", ent);
      }
    }
    this.activeEntities.length = 0;
  }

  cancelCasterStartups(caster) {
    if (!caster) return;
    for (let i = this.activeEntities.length - 1; i >= 0; i--) {
      const ent = this.activeEntities[i];
      if (ent.caster !== caster) continue;
      const inStartup =
        (ent.type === "purple" && !ent.launched) ||
        (ent.type === "fuga_arrow" && !ent.launched) ||
        (ent.type === "red" && !ent.triggered) ||
        (ent.type === "rival_pulse" && !ent.triggered) ||
        (ent.type === "isoh_nullify" && !ent.lunged) ||
        (ent.type === "chain_miles" && !ent.swept) ||
        (ent.type === "sig_beam_shot" && !ent.fired) ||
        (ent.type === "sig_heavy_beam" && !ent.fired) ||
        (ent.type === "sig_rubber_punch" && !ent.launched) ||
        ent.type === "sig_gatling" ||
        (ent.type === "sig_instant_strike" && !ent.teleported && !ent.hitDone) ||
        (ent.type === "leviathan_axe_boomerang" && ent.phase === "windup") ||
        (ent.type === "multiverse_burst" && !ent.triggered) ||
        (ent.type === "multiverse_ultimate" && !ent.triggered) ||
        (ent.type === "sig_luffy_storm_ult" && ent.phase === "windup");
      if (!inStartup) continue;
      if (ent.type === "purple") this._emit("purple_end", ent);
      else if (ent.type === "fuga_arrow") this._emit("fuga_end", ent);
      else if (ent.type === "chain_miles") this._emit("chain_end", ent);
      else if (ent.type === "leviathan_axe_boomerang") {
        caster.setWeaponHidden?.(false);
        this._emit("dismantle_end", ent);
      }
      this.activeEntities.splice(i, 1);
    }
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
    if (caster.currentMove) {
      caster.currentMove = null;
      caster.movePhase = "idle";
    }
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
      caster.autoProjectileEvadeReady = true;
      caster.castLockTimer = spec.castTime;
      caster.currentCast = "heavenly_restriction";
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.25);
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

    // ---- MULTIVERSE SIGNATURE POWERS (IRON MAN / LUFFY / GOKU / NARUTO / SPIDER-MAN) ----
    if (abilityId === "thruster_dash" || abilityId === "gear_second" || abilityId === "spider_sense") {
      caster.heavenlyBuffTimer = spec.duration;
      caster.autoProjectileEvadeReady = true;
      caster.castLockTimer = spec.castTime;
      caster.currentCast = abilityId;
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.32);
      if (abilityId === "gear_second") {
        caster.gearSecondTimer = spec.duration;
      } else if (abilityId === "thruster_dash") {
        caster.vel.x = fwdX * 14.5;
        caster.vel.z = fwdZ * 14.5;
        caster.isDashing = true;
        caster.dashTimer = 0.38;
      }
      this._emit("sig_cast", { phase: "buff", abilityId, caster, duration: spec.duration, targetPos, spec });
      return { ok: true, abilityId, spec };
    }

    if (abilityId === "kaioken" || abilityId === "kurama_cloak" || abilityId === "spartan_rage") {
      caster.overdriveTimer = spec.duration;
      caster.overdriveActive = true;
      if (abilityId === "spartan_rage") {
        caster.heavenlyBuffTimer = Math.max(caster.heavenlyBuffTimer || 0, spec.duration);
      }
      caster.castLockTimer = spec.castTime;
      caster.currentCast = abilityId;
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.36);
      const healed = spec.healAmount ? Math.min(caster.health.maxHp - caster.health.hp, spec.healAmount) : 0;
      if (spec.healAmount) caster.health.hp = Math.min(caster.health.maxHp, caster.health.hp + spec.healAmount);
      this._emit("sig_cast", { phase: "buff", abilityId, caster, duration: spec.duration, healAmount: healed, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- KRATOS: LEVIATHAN AXE THROW & HAND RECALL ----
    if (abilityId === "leviathan_throw") {
      caster.castLockTimer = spec.castTime;
      caster.currentCast = "leviathan_throw";
      const uid = `axe_${this.nextUid++}`;
      const startPos = { x: caster.pos.x + fwdX * 0.8, y: caster.pos.y + 1.32, z: caster.pos.z + fwdZ * 0.8 };
      this.activeEntities.push({
        type: "leviathan_axe_boomerang",
        abilityId,
        uid,
        caster,
        pos: startPos,
        dir: { x: fwdX, y: 0, z: fwdZ },
        yaw: caster.yaw,
        age: 0,
        windupDelay: spec.windupDelay || 0.14,
        phase: "windup",
        speed: spec.speed || 25.5,
        returnSpeed: spec.returnSpeed || 30.0,
        traveled: 0,
        maxRange: spec.maxRange || 16.5,
        radius: spec.radius || 1.05,
        slowDuration: spec.slowDuration || 2.5,
        damage: spec.damage || 78,
        returnDamage: spec.returnDamage || 46,
        embedTimer: 0,
        hitIdsOut: new Set(),
        hitIdsBack: new Set(),
      });
      this._emit("sig_cast", { phase: "axe_windup", abilityId, uid, caster, pos: startPos, duration: spec.windupDelay || 0.14, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- IRON MAN: REPULSOR BLAST ----
    if (abilityId === "repulsor_blast") {
      caster.castLockTimer = 0.46;
      caster.currentCast = "repulsor_blast";
      const uid = `rep_${this.nextUid++}`;
      this.activeEntities.push({
        type: "sig_beam_shot",
        abilityId,
        uid,
        caster,
        age: 0,
        chargeDur: 0.20,
        activeDur: 0.38,
        fired: false,
        hitDone: false,
        maxRange: spec.maxRange || 19.0,
        radius: spec.radius || 1.1,
        damage: spec.damage,
      });
      this._emit("sig_cast", { phase: "charge", abilityId, uid, caster, duration: 0.20, targetPos, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- IRON MAN: SHOULDER MICRO-MISSILES ----
    if (abilityId === "micro_missiles") {
      caster.castLockTimer = 0.42;
      caster.currentCast = "micro_missiles";
      const uid = `msl_${this.nextUid++}`;
      this.activeEntities.push({
        type: "sig_missiles",
        abilityId,
        uid,
        caster,
        targetPos: targetPos ? { x: targetPos.x, y: 1.0, z: targetPos.z } : { x: caster.pos.x + fwdX * 7.0, y: 1.0, z: caster.pos.z + fwdZ * 7.0 },
        age: 0,
        pulseTimes: [0.34, 0.44, 0.54],
        pulsesDone: 0,
        blastRadius: spec.blastRadius || 4.2,
        damage: Math.round(spec.damage * 0.65),
      });
      this._emit("sig_cast", { phase: "missiles", abilityId, uid, caster, targetPos, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- LUFFY: GOMU GOMU NO PISTOL (RUBBER STRETCH PUNCH) ----
    if (abilityId === "gum_pistol") {
      caster.castLockTimer = 0.48;
      caster.currentCast = "gum_pistol";
      const uid = `pistol_${this.nextUid++}`;
      this.activeEntities.push({
        type: "sig_rubber_punch",
        abilityId,
        uid,
        caster,
        age: 0,
        windupDur: 0.15,
        extendDur: 0.12,
        holdDur: 0.08,
        retractDur: 0.18,
        launched: false,
        hitDone: false,
        reach: 7.5,
        damage: spec.damage,
      });
      this._emit("sig_cast", { phase: "windup", abilityId, uid, caster, duration: 0.15, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- LUFFY: GOMU GOMU NO GATLING (16 STREAK MULTI-HIT CONE) ----
    if (abilityId === "jet_gatling") {
      caster.castLockTimer = 1.42;
      caster.currentCast = "jet_gatling";
      const uid = `gat_${this.nextUid++}`;
      this.activeEntities.push({
        type: "sig_gatling",
        abilityId,
        uid,
        caster,
        age: 0,
        tickTimes: [0.22, 0.46, 0.70, 0.94, 1.18],
        ticksDone: 0,
        duration: 1.40,
        maxRange: 6.8,
        damage: Math.round(spec.damage / 4.2),
      });
      this._emit("sig_cast", { phase: "gatling", abilityId, uid, caster, duration: 1.40, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- GOKU: RAPID KI BLAST VOLLEY ----
    if (abilityId === "ki_barrage" || abilityId === "web_snare" || abilityId === "rasenshuriken") {
      caster.castLockTimer = spec.castTime;
      caster.currentCast = abilityId;
      const count = abilityId === "rasenshuriken" ? 1 : abilityId === "web_snare" ? 3 : 4;
      for (let idx = 0; idx < count; idx++) {
        const spread = count === 1 ? 0 : (idx - (count - 1) * 0.5) * 0.12;
        const a = caster.yaw + spread;
        const dx = Math.sin(a);
        const dz = Math.cos(a);
        const uid = `${abilityId}_${this.nextUid++}`;
        this.activeEntities.push({
          type: "multiverse_beam_shot",
          abilityId,
          uid,
          caster,
          pos: { x: caster.pos.x + dx * 0.9, y: caster.pos.y + 1.24, z: caster.pos.z + dz * 0.9 },
          dir: { x: dx, y: 0, z: dz },
          yaw: a,
          age: 0,
          delay: idx * 0.08,
          launched: false,
          traveled: 0,
          maxRange: spec.maxRange || 19.0,
          speed: spec.speed || 25.0,
          radius: spec.radius || 1.15,
          damage: count > 2 ? Math.round(spec.damage * 0.6) : spec.damage,
          slowDuration: spec.slowDuration || 0,
          handBone: idx % 2 === 0 ? "RightHand" : "LeftHand",
          hitIds: new Set(),
        });
      }
      this._emit("sig_cast", { phase: "volley", abilityId, caster, count, duration: spec.castTime + count * 0.08, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- GOKU: INSTANT TRANSMISSION STRIKE (`dragon_fist`) ----
    if (abilityId === "dragon_fist") {
      caster.castLockTimer = 0.42;
      caster.currentCast = "dragon_fist";
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.25);
      const uid = `it_${this.nextUid++}`;
      this.activeEntities.push({
        type: "sig_instant_strike",
        abilityId,
        uid,
        caster,
        age: 0,
        vanishDur: 0.12,
        teleported: false,
        hitDone: false,
        damage: spec.damage,
      });
      this._emit("sig_cast", { phase: "instant_vanish", abilityId, uid, caster, duration: 0.36, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- NARUTO RASENGAN DASH / SPIDER-MAN WEB-ZIP STRIKE ----
    if (abilityId === "rasengan_dash" || abilityId === "web_zip") {
      caster.castLockTimer = spec.castTime;
      caster.currentCast = abilityId;
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.28);
      const uid = `dash_${this.nextUid++}`;
      this.activeEntities.push({
        type: "sig_targeted_dash",
        abilityId,
        uid,
        caster,
        age: 0,
        duration: spec.castTime,
        hitDone: false,
        reach: spec.reach || 2.2,
        damage: spec.damage,
      });
      this._emit("sig_cast", { phase: "dash_start", abilityId, uid, caster, duration: spec.castTime, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- RED HAWK / SHADOW CLONE RUSH / ACROBAT WEB SLAM / FROST CLEAVE / LEVIATHAN CYCLONE ----
    if (
      abilityId === "red_hawk" ||
      abilityId === "clone_barrage" ||
      abilityId === "iron_spider_flurry" ||
      abilityId === "frost_cleave" ||
      abilityId === "leviathan_cyclone"
    ) {
      caster.castLockTimer = spec.castTime;
      caster.currentCast = abilityId;
      const fwdOffset = abilityId === "leviathan_cyclone" ? 0.85 : 2.2;
      const center = {
        x: caster.pos.x + fwdX * fwdOffset,
        y: caster.pos.y + 1.0,
        z: caster.pos.z + fwdZ * fwdOffset,
      };
      this.activeEntities.push({
        type: "multiverse_burst",
        abilityId,
        uid: `${abilityId}_${this.nextUid++}`,
        caster,
        pos: center,
        dir: { x: fwdX, y: 0, z: fwdZ },
        age: 0,
        triggerTime: abilityId === "clone_barrage" ? 0.30 : abilityId === "frost_cleave" || abilityId === "leviathan_cyclone" ? 0.24 : 0.20,
        triggered: false,
        blastRadius: spec.blastRadius,
        damage: spec.damage,
        slowDuration: spec.slowDuration || 0,
      });
      this._emit("sig_cast", { phase: "burst_start", abilityId, caster, pos: center, duration: spec.castTime, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- IRON MAN UNIBEAM / GOKU KAMEHAMEHA / NARUTO ODAMA RASENGAN (SWEEPING SIGNATURE BEAM) ----
    if (abilityId === "unibeam" || abilityId === "kamehameha" || abilityId === "odama_rasengan") {
      const prep = spec.prepTime || 0.50;
      const fireDur = 0.68;
      caster.castLockTimer = prep + fireDur;
      caster.currentCast = abilityId;
      caster.invincibleTimer = Math.max(caster.invincibleTimer, 0.48);
      const uid = `beam_${this.nextUid++}`;
      this.activeEntities.push({
        type: "sig_heavy_beam",
        abilityId,
        uid,
        caster,
        age: 0,
        prepTime: prep,
        fireDur,
        fired: false,
        tickTimes: [prep + 0.06, prep + 0.22, prep + 0.38, prep + 0.54],
        ticksDone: 0,
        maxRange: spec.maxRange || 22.0,
        radius: spec.radius || 1.6,
        damage: Math.round(spec.damage / 3.4),
      });
      this._emit("sig_cast", { phase: "beam_charge", abilityId, uid, caster, prepTime: prep, fireDur, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- LUFFY: GOMU GOMU NO JET GATLING STORM (ALL-DIRECTIONS RUBBER BAND ULT) ----
    if (abilityId === "bajrang_gun") {
      const total = spec.windupDuration + spec.barrageDuration + spec.finisherDuration;
      caster.castLockTimer = total;
      caster.currentCast = "bajrang_gun";
      caster.invincibleTimer = Math.max(caster.invincibleTimer, total + 0.15);
      const uid = `luffy_ult_${this.nextUid++}`;
      this.activeEntities.push({
        type: "sig_luffy_storm_ult",
        abilityId,
        uid,
        caster,
        age: 0,
        phase: "windup",
        ticksDone: 0,
        tickAccum: spec.tickInterval,
        finisherDone: false,
        spec,
      });
      this._emit("sig_cast", { phase: "ultimate_windup", abilityId, uid, caster, duration: spec.windupDuration, spec });
      return { ok: true, abilityId, spec };
    }

    // ---- MULTIVERSE ULTIMATES (HOUSE PARTY / SPIRIT BOMB / BEAST BOMB / MAX SPIDER / WRATH OF SPARTA) ----
    if (abilityId === "house_party" || abilityId === "spirit_bomb" || abilityId === "baryon_rush" || abilityId === "maximum_spider" || abilityId === "wrath_of_sparta") {
      caster.castLockTimer = spec.windupDuration + 0.68;
      caster.currentCast = abilityId;
      caster.invincibleTimer = Math.max(caster.invincibleTimer, spec.windupDuration + 0.55);
      const center = { x: caster.pos.x + fwdX * 2.2, y: 1.0, z: caster.pos.z + fwdZ * 2.2 };
      const uid = `${abilityId}_${this.nextUid++}`;
      this.activeEntities.push({
        type: "multiverse_ultimate",
        abilityId,
        uid,
        caster,
        pos: center,
        age: 0,
        windupDuration: spec.windupDuration,
        triggered: false,
        blastRadius: spec.blastRadius,
        damage: abilityId === "house_party" ? spec.damage * spec.salvoCount : spec.damage,
      });
      this._emit("sig_cast", { phase: "ultimate_windup", abilityId, uid, caster, duration: spec.windupDuration, spec });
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
      } else if (ent.type === "sig_beam_shot") {
        const c = ent.caster;
        if (c.health.isDead()) { this.activeEntities.splice(i, 1); continue; }
        if (!ent.fired && ent.age >= ent.chargeDur) {
          ent.fired = true;
          const opp = fighters.find((f) => f !== c && !f.health.isDead());
          if (opp) c.facePoint(opp.pos.x, opp.pos.z, true);
          this._emit("sig_cast", { phase: "fire", abilityId: ent.abilityId, uid: ent.uid, caster: c, duration: ent.activeDur });
          const fwdX = Math.sin(c.yaw);
          const fwdZ = Math.cos(c.yaw);
          for (const f of fighters) {
            if (f === c || f.health.isDead()) continue;
            const dx = f.pos.x - c.pos.x;
            const dz = f.pos.z - c.pos.z;
            const dist = Math.hypot(dx, dz);
            const dot = dist > 0.05 ? (fwdX * dx + fwdZ * dz) / dist : 1.0;
            if (dist <= ent.maxRange && dot >= 0.72) {
              const res = hitDetection.evaluateSphereHit(f.pos, 1.4, f, false);
              if (res.hit) {
                onAbilityHit(c, f, {
                  id: `ABILITY_${ent.abilityId.toUpperCase()}`,
                  label: ABILITY_SPECS[ent.abilityId]?.name?.toUpperCase() || "REPULSOR BLAST!",
                  damage: ent.damage,
                  hitstun: 0.45,
                  blockstun: 0.22,
                  hitstop: 0.05,
                  knockbackFwd: 5.5,
                  knockbackUp: 1.4,
                  isHeavyImpact: true,
                }, { x: f.pos.x, y: f.pos.y + 1.15, z: f.pos.z }, res.outcome);
              }
            }
          }
        }
        if (ent.age >= ent.chargeDur + ent.activeDur) {
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "sig_missiles") {
        const c = ent.caster;
        const opp = fighters.find((f) => f !== c && !f.health.isDead());
        if (opp) {
          ent.targetPos.x = opp.pos.x;
          ent.targetPos.z = opp.pos.z;
        }
        while (ent.pulsesDone < ent.pulseTimes.length && ent.age >= ent.pulseTimes[ent.pulsesDone]) {
          ent.pulsesDone += 1;
          this._emit("sig_cast", { phase: "missile_hit", abilityId: ent.abilityId, caster: c, pos: { ...ent.targetPos } });
          for (const f of fighters) {
            if (f === c || f.health.isDead()) continue;
            const res = hitDetection.evaluateSphereHit(ent.targetPos, ent.blastRadius, f, true, false);
            if (res.hit) {
              onAbilityHit(c, f, {
                id: "ABILITY_MICRO_MISSILES",
                label: "MICRO-MISSILE!",
                damage: ent.damage,
                hitstun: 0.35,
                blockstun: 0.16,
                hitstop: 0.03,
                knockbackFwd: ent.pulsesDone === ent.pulseTimes.length ? 6.5 : 1.5,
                knockbackUp: ent.pulsesDone === ent.pulseTimes.length ? 2.8 : 0.4,
                isHeavyImpact: ent.pulsesDone === ent.pulseTimes.length,
              }, ent.targetPos, res.outcome);
            }
          }
        }
        if (ent.age >= 0.72) this.activeEntities.splice(i, 1);
      } else if (ent.type === "sig_rubber_punch") {
        const c = ent.caster;
        if (c.health.isDead()) { this.activeEntities.splice(i, 1); continue; }
        if (!ent.launched && ent.age >= ent.windupDur) {
          ent.launched = true;
          this._emit("sig_cast", { phase: "fire", abilityId: ent.abilityId, uid: ent.uid, caster: c });
        }
        if (ent.launched && !ent.hitDone && ent.age >= ent.windupDur + ent.extendDur * 0.7) {
          ent.hitDone = true;
          const fwdX = Math.sin(c.yaw);
          const fwdZ = Math.cos(c.yaw);
          for (const f of fighters) {
            if (f === c || f.health.isDead()) continue;
            const dx = f.pos.x - c.pos.x;
            const dz = f.pos.z - c.pos.z;
            const dist = Math.hypot(dx, dz);
            const dot = dist > 0.05 ? (fwdX * dx + fwdZ * dz) / dist : 1.0;
            if (dist <= ent.reach + 0.6 && dot >= 0.68) {
              const res = hitDetection.evaluateSphereHit(f.pos, 1.5, f, false);
              if (res.hit) {
                onAbilityHit(c, f, {
                  id: "ABILITY_GUM_PISTOL",
                  label: "GOMU GOMU NO PISTOL!",
                  damage: ent.damage,
                  hitstun: 0.52,
                  blockstun: 0.24,
                  hitstop: 0.07,
                  knockbackFwd: 8.5,
                  knockbackUp: 2.2,
                  isHeavyImpact: true,
                }, { x: f.pos.x, y: f.pos.y + 1.15, z: f.pos.z }, res.outcome);
              }
            }
          }
        }
        if (ent.age >= ent.windupDur + ent.extendDur + ent.holdDur + ent.retractDur) {
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "sig_gatling") {
        const c = ent.caster;
        if (c.health.isDead()) { this.activeEntities.splice(i, 1); continue; }
        const fwdX = Math.sin(c.yaw);
        const fwdZ = Math.cos(c.yaw);
        while (ent.ticksDone < ent.tickTimes.length && ent.age >= ent.tickTimes[ent.ticksDone]) {
          ent.ticksDone += 1;
          const isFinal = ent.ticksDone === ent.tickTimes.length;
          for (const f of fighters) {
            if (f === c || f.health.isDead()) continue;
            const dx = f.pos.x - c.pos.x;
            const dz = f.pos.z - c.pos.z;
            const dist = Math.hypot(dx, dz);
            const dot = dist > 0.05 ? (fwdX * dx + fwdZ * dz) / dist : 1.0;
            if (dist <= ent.maxRange && dot >= 0.52) {
              const res = hitDetection.evaluateSphereHit(f.pos, 1.6, f, isFinal, false);
              if (res.hit) {
                onAbilityHit(c, f, {
                  id: "ABILITY_JET_GATLING",
                  label: isFinal ? "GOMU GATLING FINISH!" : "GATLING HIT!",
                  damage: ent.damage,
                  hitstun: isFinal ? 0.65 : 0.25,
                  blockstun: 0.14,
                  hitstop: isFinal ? 0.08 : 0.02,
                  knockbackFwd: isFinal ? 9.5 : 1.0,
                  knockbackUp: isFinal ? 3.2 : 0.2,
                  causesKnockdown: isFinal,
                  isHeavyImpact: isFinal,
                  unblockable: isFinal,
                }, { x: f.pos.x, y: f.pos.y + 1.15, z: f.pos.z }, res.outcome);
              }
            }
          }
        }
        if (ent.age >= ent.duration) this.activeEntities.splice(i, 1);
      } else if (ent.type === "sig_instant_strike") {
        const c = ent.caster;
        const opp = fighters.find((f) => f !== c && !f.health.isDead());
        if (!ent.teleported && ent.age >= ent.vanishDur) {
          ent.teleported = true;
          if (opp) {
            const bx = -Math.sin(opp.yaw);
            const bz = -Math.cos(opp.yaw);
            c.pos.x = Math.max(-13.0, Math.min(13.0, opp.pos.x + bx * 1.45));
            c.pos.z = Math.max(-12.8, Math.min(12.8, opp.pos.z + bz * 1.45));
            c.facePoint(opp.pos.x, opp.pos.z, true);
          }
          this._emit("sig_cast", { phase: "instant_appear", abilityId: ent.abilityId, caster: c, pos: { ...c.pos } });
        }
        if (ent.teleported && !ent.hitDone && ent.age >= ent.vanishDur + 0.06) {
          ent.hitDone = true;
          const fwdX = Math.sin(c.yaw);
          const fwdZ = Math.cos(c.yaw);
          const probe = { x: c.pos.x + fwdX * 1.4, y: c.pos.y + 1.1, z: c.pos.z + fwdZ * 1.4 };
          for (const f of fighters) {
            if (f === c || f.health.isDead()) continue;
            const res = hitDetection.evaluateSphereHit(probe, 2.8, f, true, false);
            if (res.hit) {
              onAbilityHit(c, f, {
                id: "ABILITY_DRAGON_FIST",
                label: "INSTANT TRANSMISSION STRIKE!",
                damage: ent.damage,
                hitstun: 0.78,
                hitstop: 0.10,
                knockbackFwd: 12.0,
                knockbackUp: 4.5,
                causesKnockdown: true,
                isHeavyImpact: true,
                isCritical: true,
                unblockable: true,
              }, probe, res.outcome);
            }
          }
        }
        if (ent.age >= 0.42) this.activeEntities.splice(i, 1);
      } else if (ent.type === "sig_targeted_dash") {
        const c = ent.caster;
        if (c.health.isDead()) { this.activeEntities.splice(i, 1); continue; }
        const opp = fighters.find((f) => f !== c && !f.health.isDead());
        if (!ent.hitDone && opp) {
          const dx = opp.pos.x - c.pos.x;
          const dz = opp.pos.z - c.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.05) {
            c.facePoint(opp.pos.x, opp.pos.z, true);
            const dashSpd = ent.abilityId === "web_zip" ? 19.0 : 16.0;
            c.pos.x = Math.max(-13.2, Math.min(13.2, c.pos.x + (dx / dist) * dashSpd * dt));
            c.pos.z = Math.max(-13.0, Math.min(13.0, c.pos.z + (dz / dist) * dashSpd * dt));
            if (ent.abilityId === "web_zip" && dist > 1.8) {
              c.pos.y = Math.sin((ent.age / ent.duration) * Math.PI) * 1.35;
            }
          }
          if (dist <= ent.reach) {
            ent.hitDone = true;
            c.pos.y = 0;
            this._emit("sig_cast", { phase: "dash_impact", abilityId: ent.abilityId, caster: c, victim: opp, pos: { x: opp.pos.x, y: opp.pos.y + 1.15, z: opp.pos.z } });
            const res = hitDetection.evaluateSphereHit(opp.pos, 1.8, opp, false);
            if (res.hit) {
              onAbilityHit(c, opp, {
                id: `ABILITY_${ent.abilityId.toUpperCase()}`,
                label: ent.abilityId === "rasengan_dash" ? "RASENGAN!!" : "WEB-ZIP KICK!",
                damage: ent.damage,
                hitstun: 0.70,
                blockstun: 0.28,
                hitstop: 0.09,
                knockbackFwd: 9.0,
                knockbackUp: 3.4,
                causesKnockdown: ent.abilityId === "rasengan_dash",
                isHeavyImpact: true,
                isCritical: true,
              }, { x: opp.pos.x, y: opp.pos.y + 1.15, z: opp.pos.z }, res.outcome);
            }
          }
        }
        if (ent.age >= ent.duration) {
          c.pos.y = 0;
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "sig_heavy_beam") {
        const c = ent.caster;
        if (c.health.isDead()) { this.activeEntities.splice(i, 1); continue; }
        if (!ent.fired && ent.age >= ent.prepTime) {
          ent.fired = true;
          const opp = fighters.find((f) => f !== c && !f.health.isDead());
          if (opp) c.facePoint(opp.pos.x, opp.pos.z, true);
          this._emit("sig_cast", { phase: "beam_fire", abilityId: ent.abilityId, uid: ent.uid, caster: c, duration: ent.fireDur });
        }
        if (ent.fired) {
          const fwdX = Math.sin(c.yaw);
          const fwdZ = Math.cos(c.yaw);
          while (ent.ticksDone < ent.tickTimes.length && ent.age >= ent.tickTimes[ent.ticksDone]) {
            ent.ticksDone += 1;
            const isFinal = ent.ticksDone === ent.tickTimes.length;
            for (const f of fighters) {
              if (f === c || f.health.isDead()) continue;
              const dx = f.pos.x - c.pos.x;
              const dz = f.pos.z - c.pos.z;
              const dist = Math.hypot(dx, dz);
              const dot = dist > 0.05 ? (fwdX * dx + fwdZ * dz) / dist : 1.0;
              if (dist <= ent.maxRange && dot >= 0.65) {
                const res = hitDetection.evaluateSphereHit(f.pos, 1.8, f, true, false);
                if (res.hit) {
                  onAbilityHit(c, f, {
                    id: `ABILITY_${ent.abilityId.toUpperCase()}`,
                    label: ent.abilityId === "unibeam" ? "UNIBEAM!!" : ent.abilityId === "kamehameha" ? "KAMEHAMEHA!!" : "ODAMA RASENGAN!!",
                    damage: ent.damage,
                    hitstun: isFinal ? 0.85 : 0.30,
                    blockstun: 0.25,
                    hitstop: isFinal ? 0.12 : 0.03,
                    knockbackFwd: isFinal ? 13.5 : 1.5,
                    knockbackUp: isFinal ? 5.2 : 0.3,
                    causesKnockdown: isFinal,
                    isHeavyImpact: true,
                    isCritical: isFinal,
                    unblockable: true,
                  }, { x: f.pos.x, y: f.pos.y + 1.15, z: f.pos.z }, res.outcome);
                }
              }
            }
          }
        }
        if (ent.age >= ent.prepTime + ent.fireDur) {
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "multiverse_beam_shot") {
        if (!ent.launched) {
          if (ent.age >= ent.delay) {
            ent.launched = true;
            this._emit("sig_cast", {
              phase: "proj_launch",
              abilityId: ent.abilityId,
              caster: ent.caster,
              uid: ent.uid,
              pos: { ...ent.pos },
              yaw: ent.yaw,
              dir: ent.dir,
              speed: ent.speed,
              handBone: ent.handBone,
            });
          }
        } else {
          const step = ent.speed * dt;
          ent.pos.x += ent.dir.x * step;
          ent.pos.z += ent.dir.z * step;
          ent.traveled += step;
          this._emit("dismantle_move", ent);

          for (const f of fighters) {
            if (f === ent.caster || f.health.isDead() || ent.hitIds.has(f.id)) continue;
            const res = hitDetection.evaluateSphereHit(ent.pos, ent.radius + 0.35, f, false);
            if (res.hit) {
              ent.hitIds.add(f.id);
              if (ent.slowDuration > 0 && res.outcome === "clean") {
                f.slowTimer = Math.max(f.slowTimer || 0, ent.slowDuration);
                this._emit("sig_cast", { phase: "web_snared", abilityId: ent.abilityId, caster: ent.caster, victim: f, duration: ent.slowDuration });
              }
              onAbilityHit(ent.caster, f, {
                id: `ABILITY_${ent.abilityId.toUpperCase()}`,
                label: ABILITY_SPECS[ent.abilityId]?.name?.toUpperCase() || "ENERGY BLAST!",
                damage: ent.damage,
                hitstun: 0.42,
                blockstun: 0.20,
                hitstop: 0.04,
                knockbackFwd: 4.5,
                knockbackUp: 1.0,
                isHeavyImpact: true,
              }, ent.pos, res.outcome);
              this._emit("dismantle_hit", { caster: ent.caster, pos: { ...ent.pos } });
            }
          }
          if (ent.traveled >= ent.maxRange) {
            this._emit("dismantle_end", ent);
            this.activeEntities.splice(i, 1);
          }
        }
      } else if (ent.type === "leviathan_axe_boomerang") {
        const c = ent.caster;
        if (!c || c.health?.isDead?.() || ent.age >= 2.8) {
          c?.setWeaponHidden?.(false);
          this._emit("dismantle_end", ent);
          this.activeEntities.splice(i, 1);
          continue;
        }
        const getHandPos = () => {
          const hand = c.getSocketWorldPos?.("RightHand");
          if (hand) return { x: hand.x, y: hand.y, z: hand.z };
          const fx = Math.sin(c.yaw);
          const fz = Math.cos(c.yaw);
          return { x: c.pos.x + fx * 0.42, y: c.pos.y + 1.28, z: c.pos.z + fz * 0.42 };
        };

        if (ent.phase === "windup") {
          if (ent.age >= ent.windupDelay) {
            ent.phase = "outbound";
            const hp = getHandPos();
            ent.pos.x = hp.x;
            ent.pos.y = hp.y;
            ent.pos.z = hp.z;
            c.setWeaponHidden?.(true);
            this._emit("sig_cast", {
              phase: "axe_launch",
              abilityId: ent.abilityId,
              uid: ent.uid,
              caster: c,
              pos: { ...ent.pos },
              dir: ent.dir,
              yaw: ent.yaw,
            });
          }
        } else if (ent.phase === "outbound") {
          const step = ent.speed * dt;
          ent.pos.x += ent.dir.x * step;
          ent.pos.z += ent.dir.z * step;
          ent.traveled += step;
          this._emit("sig_cast", { phase: "axe_move", abilityId: ent.abilityId, uid: ent.uid, caster: c, pos: { ...ent.pos }, returning: false });

          let hitNow = false;
          for (const f of fighters) {
            if (f === c || f.health.isDead() || ent.hitIdsOut.has(f.id)) continue;
            const res = hitDetection.evaluateSphereHit(ent.pos, ent.radius + 0.35, f, false);
            if (res.hit) {
              hitNow = true;
              ent.hitIdsOut.add(f.id);
              if (ent.slowDuration > 0 && res.outcome === "clean") {
                f.slowTimer = Math.max(f.slowTimer || 0, ent.slowDuration);
              }
              onAbilityHit(c, f, {
                id: "ABILITY_LEVIATHAN_THROW",
                label: "LEVIATHAN AXE THROW!",
                damage: ent.damage,
                hitstun: 0.48,
                blockstun: 0.24,
                hitstop: 0.05,
                knockbackFwd: 4.8,
                knockbackUp: 1.2,
                isHeavyImpact: true,
              }, ent.pos, res.outcome);
              this._emit("dismantle_hit", { caster: c, pos: { ...ent.pos } });
            }
          }
          if (hitNow || ent.traveled >= ent.maxRange) {
            ent.phase = "returning";
            ent.embedTimer = hitNow ? 0.08 : 0;
          }
        } else if (ent.phase === "returning") {
          if (ent.embedTimer > 0) {
            ent.embedTimer = Math.max(0, ent.embedTimer - dt);
          } else {
            const targetHand = getHandPos();
            const dx = targetHand.x - ent.pos.x;
            const dy = targetHand.y - ent.pos.y;
            const dz = targetHand.z - ent.pos.z;
            const dist = Math.hypot(dx, dy, dz);
            const step = ent.returnSpeed * dt;
            if (dist <= Math.max(0.85, step)) {
              c.setWeaponHidden?.(false);
              this._emit("sig_cast", { phase: "axe_caught", abilityId: ent.abilityId, uid: ent.uid, caster: c, pos: targetHand });
              this._emit("dismantle_end", ent);
              this.activeEntities.splice(i, 1);
              continue;
            }
            const nx = dx / dist;
            const ny = dy / dist;
            const nz = dz / dist;
            ent.pos.x += nx * step;
            ent.pos.y += ny * step;
            ent.pos.z += nz * step;
            this._emit("sig_cast", { phase: "axe_move", abilityId: ent.abilityId, uid: ent.uid, caster: c, pos: { ...ent.pos }, returning: true });

            for (const f of fighters) {
              if (f === c || f.health.isDead() || ent.hitIdsBack.has(f.id)) continue;
              const res = hitDetection.evaluateSphereHit(ent.pos, ent.radius + 0.25, f, false);
              if (res.hit) {
                ent.hitIdsBack.add(f.id);
                onAbilityHit(c, f, {
                  id: "ABILITY_LEVIATHAN_RECALL",
                  label: "LEVIATHAN RECALL SLICE!",
                  damage: ent.returnDamage,
                  hitstun: 0.36,
                  blockstun: 0.16,
                  hitstop: 0.03,
                  knockbackFwd: -3.4,
                  knockbackUp: 0.8,
                  isHeavyImpact: false,
                }, ent.pos, res.outcome);
                this._emit("dismantle_hit", { caster: c, pos: { ...ent.pos } });
              }
            }
          }
        }
      } else if (ent.type === "multiverse_burst") {
        if (!ent.triggered && ent.age >= ent.triggerTime) {
          ent.triggered = true;
          this._emit("sig_cast", { phase: "burst_hit", abilityId: ent.abilityId, caster: ent.caster, pos: ent.pos });
          for (const f of fighters) {
            if (f === ent.caster || f.health.isDead()) continue;
            const res = hitDetection.evaluateSphereHit(ent.pos, ent.blastRadius, f, true, false);
            if (res.hit) {
              if (ent.slowDuration > 0 && res.outcome === "clean") {
                f.slowTimer = Math.max(f.slowTimer || 0, ent.slowDuration);
              }
              onAbilityHit(ent.caster, f, {
                id: `ABILITY_${ent.abilityId.toUpperCase()}`,
                label: ABILITY_SPECS[ent.abilityId]?.name?.toUpperCase() || "POWER BURST!",
                damage: ent.damage,
                hitstun: 0.65,
                blockstun: 0.30,
                hitstop: 0.08,
                knockbackFwd: 8.5,
                knockbackUp: 3.2,
                causesKnockdown: ent.abilityId === "red_hawk" || ent.abilityId === "iron_spider_flurry" || ent.abilityId === "frost_cleave" || ent.abilityId === "leviathan_cyclone",
                isHeavyImpact: true,
                unblockable: ent.abilityId === "red_hawk" || ent.abilityId === "clone_barrage" || ent.abilityId === "iron_spider_flurry" || ent.abilityId === "frost_cleave" || ent.abilityId === "leviathan_cyclone",
              }, ent.pos, res.outcome);
            }
          }
          this.activeEntities.splice(i, 1);
        }
      } else if (ent.type === "sig_luffy_storm_ult") {
        const c = ent.caster;
        const spec = ent.spec;
        const target = fighters.find((f) => f !== c && !f.health.isDead());
        if (c.health.isDead()) {
          c.currentCast = "";
          c.castLockTimer = 0;
          this.activeEntities.splice(i, 1);
          continue;
        }
        if (target) c.facePoint(target.pos.x, target.pos.z, true);

        if (ent.phase === "windup") {
          if (ent.age >= spec.windupDuration) {
            ent.phase = "barrage";
            this._emit("sig_cast", { phase: "luffy_storm_start", abilityId: ent.abilityId, uid: ent.uid, caster: c, duration: spec.barrageDuration, spec });
          }
        } else if (ent.phase === "barrage") {
          ent.tickAccum += dt;
          while (ent.tickAccum >= spec.tickInterval && ent.ticksDone < spec.totalTicks) {
            ent.tickAccum -= spec.tickInterval;
            ent.ticksDone += 1;
            if (target) {
              const dist = Math.hypot(target.pos.x - c.pos.x, target.pos.z - c.pos.z);
              if (dist <= spec.blastRadius) {
                const res = hitDetection.evaluateSphereHit(target.pos, 2.2, target, false, false);
                if (res.hit) {
                  this._emit("sig_cast", { phase: "luffy_storm_tick", abilityId: ent.abilityId, caster: c, tickIndex: ent.ticksDone, pos: { x: target.pos.x, y: target.pos.y + 1.15, z: target.pos.z } });
                  onAbilityHit(c, target, {
                    id: "ABILITY_BAJRANG_GUN",
                    label: ent.ticksDone % 3 === 0 ? "JET GATLING!!" : "GOMU RUSH!",
                    damage: spec.tickDamage,
                    hitstun: 0.28,
                    blockstun: 0.14,
                    hitstop: 0.008,
                    knockbackFwd: 0.15,
                    knockbackUp: 0.1,
                    isHeavyImpact: false,
                    bypassZoneCooldown: true,
                  }, { x: target.pos.x, y: target.pos.y + 1.1, z: target.pos.z }, res.outcome);
                }
              }
            }
          }
          if (ent.age >= spec.windupDuration + spec.barrageDuration && ent.ticksDone >= spec.totalTicks) {
            ent.phase = "finisher";
          }
        } else if (ent.phase === "finisher") {
          if (!ent.finisherDone && ent.age >= spec.windupDuration + spec.barrageDuration + 0.08) {
            ent.finisherDone = true;
            const impactPos = target ? { x: target.pos.x, y: 1.0, z: target.pos.z } : { x: c.pos.x + Math.sin(c.yaw) * 3.0, y: 1.0, z: c.pos.z + Math.cos(c.yaw) * 3.0 };
            this._emit("sig_cast", { phase: "ultimate_impact", abilityId: ent.abilityId, caster: c, pos: impactPos, radius: spec.blastRadius, uid: ent.uid });
            if (target) {
              const res = hitDetection.evaluateSphereHit(impactPos, spec.blastRadius, target, true, false);
              if (res.hit) {
                onAbilityHit(c, target, {
                  id: "ABILITY_BAJRANG_GUN",
                  label: "GOMU GOMU NO · JET STORM FINISHER!!",
                  damage: spec.finisherDamage,
                  hitstun: 0.95,
                  blockstun: 0.4,
                  hitstop: 0.15,
                  knockbackFwd: 14.0,
                  knockbackUp: 6.2,
                  causesKnockdown: true,
                  isHeavyImpact: true,
                  isCritical: true,
                  unblockable: true,
                }, impactPos, res.outcome);
              }
            }
          }
          if (ent.age >= spec.windupDuration + spec.barrageDuration + spec.finisherDuration) {
            c.currentCast = "";
            c.castLockTimer = 0;
            this.activeEntities.splice(i, 1);
          }
        }
      } else if (ent.type === "multiverse_ultimate") {
        if (!ent.triggered && ent.age >= ent.windupDuration) {
          ent.triggered = true;
          const target = fighters.find((f) => f !== ent.caster && !f.health.isDead());
          const impactCenter = target ? { x: target.pos.x, y: 1.0, z: target.pos.z } : ent.pos;
          this._emit("sig_cast", { phase: "ultimate_impact", abilityId: ent.abilityId, caster: ent.caster, pos: impactCenter, radius: ent.blastRadius, uid: ent.uid });
          for (const f of fighters) {
            if (f === ent.caster || f.health.isDead()) continue;
            const res = hitDetection.evaluateSphereHit(impactCenter, ent.blastRadius, f, true, false);
            if (res.hit) {
              onAbilityHit(ent.caster, f, {
                id: `ABILITY_${ent.abilityId.toUpperCase()}`,
                label: `${ABILITY_SPECS[ent.abilityId]?.name?.toUpperCase() || "ULTIMATE"}!!`,
                damage: ent.damage,
                hitstun: 1.0,
                blockstun: 0.4,
                hitstop: 0.16,
                knockbackFwd: 14.5,
                knockbackUp: 6.5,
                causesKnockdown: true,
                isHeavyImpact: true,
                isCritical: true,
                unblockable: true,
              }, impactCenter, res.outcome);
            }
          }
          this.activeEntities.splice(i, 1);
        }
      }
    }
  }
}
