/**
 * PowerUpSystem.js
 * Manages interactive Courtyard Arena Power-Up Relics (Black Flash Ignition,
 * Reverse Cursed Talisman Heal, Momentum/CE Surge, Heavenly Frenzy) + AI seeking support.
 */

export const POWERUP_SPECS = {
  black_flash: {
    id: "black_flash",
    label: "BLACK FLASH IGNITION",
    shortLabel: "BLACK FLASH",
    colorHex: 0xff1e3c,
    colorCss: "#ff2a48",
    duration: 9.0,
    popup: "BLACK FLASH IGNITED!",
  },
  ce_surge: {
    id: "ce_surge",
    label: "CURSED / FOCUS SURGE",
    shortLabel: "SURGE +45",
    colorHex: 0x38e2ff,
    colorCss: "#4be8ff",
    duration: 0,
    ceGain: 45,
    domainGain: 18,
    cooldownCut: 0.35,
    popup: "+45 ENERGY & COOLDOWN CUT!",
  },
  rct_heal: {
    id: "rct_heal",
    label: "REVERSE CURSED TALISMAN",
    shortLabel: "RCT +185 HP",
    colorHex: 0x38f29e,
    colorCss: "#48f8ab",
    duration: 0,
    healAmount: 185,
    popup: "+185 RCT HEAL!",
  },
  speed_frenzy: {
    id: "speed_frenzy",
    label: "HEAVENLY FRENZY RELIC",
    shortLabel: "FRENZY +28%",
    colorHex: 0xc268ff,
    colorCss: "#d284ff",
    duration: 10.0,
    popup: "FRENZY +28% SPEED & ATK!",
  },
};

const SPAWN_PADS = [
  { x: -4.4, z: -4.2 },
  { x: 4.4, z: -4.2 },
  { x: -4.6, z: 4.2 },
  { x: 4.6, z: 4.2 },
  { x: 0.0, z: -5.4 },
  { x: 0.0, z: 5.4 },
];

const PICKUP_ORDER = ["black_flash", "ce_surge", "rct_heal", "speed_frenzy"];

export class PowerUpSystem {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.pickups = []; // [{ uid, type, x, z, age, radius }]
    this.spawnTimer = 6.5;
    this.cadenceMult = 1.0;
    this.nextUid = 1;
    this.maxActive = 2;
    this.listener = null;
  }

  setListener(fn) {
    this.listener = fn;
  }

  reset(initialDelay = 6.0) {
    this.pickups.length = 0;
    this.spawnTimer = initialDelay;
  }

  forceSpawn(type = null, pos = null) {
    const chosenType =
      type && POWERUP_SPECS[type]
        ? type
        : PICKUP_ORDER[Math.floor(this.rng() * PICKUP_ORDER.length)];
    const pad = pos || SPAWN_PADS[Math.floor(this.rng() * SPAWN_PADS.length)];
    const item = {
      uid: `pu_${this.nextUid++}`,
      type: chosenType,
      x: pad.x,
      z: pad.z,
      age: 0,
      radius: 1.25,
    };
    this.pickups.push(item);
    this.listener?.("spawn", item);
    return item;
  }

  _pickPadAwayFrom(fighters) {
    let best = SPAWN_PADS[0];
    let bestScore = -Infinity;
    for (const pad of SPAWN_PADS) {
      if (this.pickups.some((p) => Math.hypot(p.x - pad.x, p.z - pad.z) < 1.5)) continue;
      let minD = 99;
      for (const f of fighters) {
        if (!f) continue;
        minD = Math.min(minD, Math.hypot(f.pos.x - pad.x, f.pos.z - pad.z));
      }
      // Prefer moderate distance so both fighters have fair contest window
      const jitter = this.rng() * 1.6;
      const score = Math.min(minD, 7.5) + jitter;
      if (score > bestScore) {
        bestScore = score;
        best = pad;
      }
    }
    return best;
  }

  applyPickupToFighter(pickup, fighter) {
    const spec = POWERUP_SPECS[pickup.type];
    if (!spec || !fighter || fighter.health.isDead()) return null;

    const puMult = Math.max(0.75, Math.min(1.6, Number(fighter.powerUpMult || 1.0)));
    if (pickup.type === "black_flash") {
      fighter.blackFlashReadyTimer = Math.max(fighter.blackFlashReadyTimer || 0, spec.duration * puMult);
    } else if (pickup.type === "ce_surge") {
      fighter.energy.gainCombatResource(Math.round(spec.ceGain * puMult), Math.round(spec.domainGain * puMult));
      fighter.energy.reduceCooldowns?.(Math.min(0.6, spec.cooldownCut * puMult));
    } else if (pickup.type === "rct_heal") {
      fighter.health.heal(Math.round(spec.healAmount * puMult));
      fighter.stunTimer = Math.min(fighter.stunTimer || 0, 0.05);
    } else if (pickup.type === "speed_frenzy") {
      fighter.frenzyTimer = Math.max(fighter.frenzyTimer || 0, spec.duration * puMult);
    }
    return spec;
  }

  tick(dt, fighters, onPickup = null) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.age += dt;
      if (p.age > 24.0) {
        this.pickups.splice(i, 1);
        continue;
      }

      for (const f of fighters) {
        if (!f || f.health.isDead()) continue;
        const d = Math.hypot(f.pos.x - p.x, f.pos.z - p.z);
        if (d <= p.radius && f.pos.y < 2.2) {
          const spec = this.applyPickupToFighter(p, f);
          this.pickups.splice(i, 1);
          if (spec) {
            onPickup?.(f, p, spec);
            this.listener?.("pickup", { fighter: f, pickup: p, spec });
          }
          break;
        }
      }
    }

    if (this.pickups.length < this.maxActive) {
      this.spawnTimer -= dt * (this.cadenceMult || 1.0);
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 11.5;
        const pad = this._pickPadAwayFrom(fighters);
        this.forceSpawn(null, pad);
      }
    }
  }

  findBestTargetForAI(aiFighter) {
    if (!aiFighter || !this.pickups.length) return null;
    const lowHp = aiFighter.health.getRatio() < 0.52;
    let best = null;
    let bestWeight = Infinity;
    for (const p of this.pickups) {
      const d = Math.hypot(p.x - aiFighter.pos.x, p.z - aiFighter.pos.z);
      let weight = d;
      if (p.type === "rct_heal" && lowHp) weight *= 0.42;
      if (p.type === "black_flash") weight *= 0.72;
      if (weight < bestWeight && d < 9.5) {
        bestWeight = weight;
        best = p;
      }
    }
    return best;
  }

  serializeList() {
    return this.pickups.map((p) => ({
      uid: p.uid,
      type: p.type,
      x: Number(p.x.toFixed(2)),
      z: Number(p.z.toFixed(2)),
      age: Number(p.age.toFixed(2)),
    }));
  }
}
