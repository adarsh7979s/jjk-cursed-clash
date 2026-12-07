/**
 * CombatHUD.js
 * Manages the AAA Fighting Game HUD, Startup Menu (Play Levels, Select Characters, Settings),
 * dynamic character themes (Gojo vs Sukuna), Focus Cut-In Banners, and HUD Display Controls.
 */

import { ABILITY_SPECS } from "./AbilitySystem.js";
import { DEFAULT_KEYBINDS, formatKeyCode } from "./CombatInputManager.js";
import { VOICE_SLOTS } from "./AudioManager.js";
import {
  getCharacterProfile,
  getAllFighters,
  getFightersByUniverse,
  getRivalCharacterId,
  isFighterUnlocked,
  getFighterArchetypeLabel,
  getFighterOutfits,
  UNLOCKABLE_FIGHTER_ID,
} from "./CharacterCatalog.js";
import { ARCADE_LADDER, ARENA_THEMES, PLAY_LEVELS, loadLevelProgress, getArcadeHighestUnlockedRung } from "./LevelCatalog.js";

const BIND_LABELS = {
  moveUp: "Move Forward",
  moveDown: "Move Backward",
  moveLeft: "Move Left",
  moveRight: "Move Right",
  punch: "Light Attack / Claw",
  kick: "Heavy Kick / Crescent",
  jump: "Jump / Aerial",
  dash: "Cursed Dash / Sprint",
  block: "Guard / Perfect Block",
  dodge: "Dodge / Step",
  abilityInfinity: "Power-Up / Infinity (Slot 1)",
  abilityBlue: "Special 2: Blue / Dismantle",
  abilityRed: "Special 3: Red / Cleave",
  abilityPurple: "Ultimate: Purple / Fuga",
  domain: "Domain Expansion",
  lockOn: "Target Lock-On",
  cameraReset: "Camera Reset",
  toggleEyes: "Toggle Blindfold (Gojo)",
};

const ICON_SVG_PATHS = {
  shield: `
    <polygon points="24,6 39,14.5 39,33.5 24,42 9,33.5 9,14.5" fill="rgba(48,220,255,0.18)" stroke="#6cf4ff" stroke-width="2.4" stroke-linejoin="round"/>
    <polygon points="24,11.5 34.5,17.5 34.5,30.5 24,36.5 13.5,30.5 13.5,17.5" fill="none" stroke="#c8fbff" stroke-width="1.3" opacity="0.82"/>
    <path d="M16.5 24c0-2.6 2-4.4 4.3-4.4 2.4 0 3.7 2.2 5.4 4.4 1.7 2.2 3 4.4 5.3 4.4 2.3 0 4.3-1.8 4.3-4.4s-2-4.4-4.3-4.4c-2.3 0-3.6 2.2-5.3 4.4-1.7 2.2-3 4.4-5.4 4.4-2.3 0-4.3-1.8-4.3-4.4Z" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/>
  `,
  vortex: `
    <circle cx="24" cy="24" r="16.5" fill="rgba(20,115,245,0.22)"/>
    <path d="M24 8.5c7.5 0 13 5 13 11.2 0 5.4-4 9.5-9.2 9.5-4.3 0-7.4-3-7.4-6.7 0-2.9 2.2-5.1 5-5.1" fill="none" stroke="#7cf2ff" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M24 39.5c-7.5 0-13-5-13-11.2 0-5.4 4-9.5 9.2-9.5 4.3 0 7.4 3 7.4 6.7 0 2.9-2.2 5.1-5 5.1" fill="none" stroke="#30b8ff" stroke-width="2.8" stroke-linecap="round"/>
    <circle cx="24" cy="24" r="4.5" fill="#e2fcff"/>
  `,
  burst: `
    <circle cx="24" cy="24" r="15" fill="rgba(255,44,82,0.18)" stroke="#ff5c7a" stroke-width="1.8" stroke-dasharray="5 3.5"/>
    <path d="M24 6l2.4 11.2L37 11l-6.2 10.6L42 24l-11.2 2.4L37 37l-10.6-6.2L24 42l-2.4-11.2L11 37l6.2-10.6L6 24l11.2-2.4L11 11l10.6 6.2Z" fill="#ff3c62" stroke="#ffd2dc" stroke-width="1.2" stroke-linejoin="round"/>
    <circle cx="24" cy="24" r="5" fill="#fff0f3"/>
  `,
  bolt: `
    <circle cx="24" cy="24" r="15.5" fill="rgba(166,76,255,0.24)" stroke="#d994ff" stroke-width="2.2"/>
    <path d="M12 20c3-6.5 10-9.5 16.5-7" fill="none" stroke="#5ae6ff" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M36 28c-3 6.5-10 9.5-16.5 7" fill="none" stroke="#ff4f7a" stroke-width="2.5" stroke-linecap="round"/>
    <circle cx="24" cy="24" r="7.5" fill="#b84dff"/>
    <path d="M26 11l-6.5 11.5h5L22 37l8.5-12.5h-5.2Z" fill="#ffffff"/>
  `,
  crown: `
    <path d="M24 7c3.2 4 5.2 7.2 4.5 10.2 2.6-2 4.8-4.5 5.7-7.4 3.5 3.8 5 9.2 3.2 14.7-.9 2.7-2.6 4.7-4.8 6H15.4c-2.2-1.3-3.9-3.3-4.8-6-1.8-5.5-.3-10.9 3.2-14.7.9 2.9 3.1 5.4 5.7 7.4C18.8 14.2 20.8 11 24 7Z" fill="#ff7324" opacity="0.92"/>
    <path d="M13 33.5h22l2-13.5-7.4 6.2L24 16l-5.6 10.2L11 20l2 13.5Z" fill="#ffd978" stroke="#68180e" stroke-width="1.6" stroke-linejoin="round"/>
    <rect x="13" y="35" width="22" height="3.8" rx="1.6" fill="#ff9e3d" stroke="#68180e" stroke-width="1.3"/>
    <circle cx="24" cy="27.5" r="2.2" fill="#ff2c44"/>
  `,
  slashes: `
    <path d="M11 32.5 31.5 9.5l3 2.7L14 35.2Z" fill="#ffffff" stroke="#7de8ff" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M13.5 38.5 38 14.5l2.7 2.8-24.5 24Z" fill="#e6f9ff" stroke="#5ad2ff" stroke-width="1.1" stroke-linejoin="round"/>
    <path d="M7.5 26 24.5 7.5l2.5 2.4L10 28.4Z" fill="#d8f5ff" stroke="#5ad2ff" stroke-width="1" stroke-linejoin="round"/>
  `,
  web: `
    <g stroke="#e8a4ae" stroke-linecap="round" fill="none">
      <path d="M24 6v36M6 24h36M11.3 11.3l25.4 25.4M36.7 11.3 11.3 36.7" stroke-width="1.7"/>
      <polygon points="24,16 29.6,18.4 32,24 29.6,29.6 24,32 18.4,29.6 16,24 18.4,18.4" stroke-width="1.6"/>
      <polygon points="24,10.5 33.5,14.5 37.5,24 33.5,33.5 24,37.5 14.5,33.5 10.5,24 14.5,14.5" stroke-width="1.5"/>
      <polygon points="24,6 36.7,11.3 42,24 36.7,36.7 24,42 11.3,36.7 6,24 11.3,11.3" stroke="#ff5c7a" stroke-width="1.7"/>
    </g>
    <circle cx="24" cy="24" r="2.6" fill="#ffd2dc"/>
  `,
  flame: `
    <path d="M24.2 6.5c4.2 6.8 11 11.6 11 20.3A11.2 11.2 0 1 1 12.8 26.8c0-5 2.4-9 6-12.5-.2 3.4 1.6 5.4 3.6 5.8-.7-4.5.3-9 1.8-13.6Z" fill="#ff7d1a"/>
    <path d="M24.3 13.5c2.7 4.4 6.9 7.8 6.9 13.6a6.9 6.9 0 1 1-13.8 0c0-3 1.4-5.7 3.7-7.9 0 2.1 1 3.3 2.2 3.5-.3-2.9.2-6 1-9.2Z" fill="#ffcc33"/>
    <path d="M24.2 21c1.6 2.5 3.6 4.4 3.6 7.5a3.6 3.6 0 1 1-7.2 0c0-1.9.9-3.6 2.2-5 0 1.2.6 1.8 1.2 2-.1-1.5 0-3 .2-4.5Z" fill="#fff6c4"/>
  `,
  hr_crest: `
    <circle cx="24" cy="24" r="15.5" fill="rgba(180,20,45,0.22)" stroke="#ff3858" stroke-width="2.2" stroke-dasharray="8 4"/>
    <path d="M24 8v32M13 18l11-10 11 10M15 30l9 10 9-10" fill="none" stroke="#ffd8df" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="24" cy="24" r="4.5" fill="#ff2a48"/>
  `,
  spear: `
    <path d="M12 36L28 20m-4 4l13-13-4 13-9-4Z" fill="#e8f2ff" stroke="#ff3252" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M18 30l12-12M23 19l8-2-3 8" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
    <path d="M9 39l6-6" stroke="#d8203c" stroke-width="3.2" stroke-linecap="round"/>
  `,
  swarm: `
    <g fill="#2b0c34" stroke="#ff4060" stroke-width="1.4">
      <circle cx="16" cy="17" r="3.4"/>
      <circle cx="31" cy="15" r="3.2"/>
      <circle cx="23" cy="24" r="4.2"/>
      <circle cx="15" cy="31" r="3.0"/>
      <circle cx="32" cy="30" r="3.6"/>
    </g>
    <path d="M11 14c3-2 6 0 6 0M28 11c4-2 6 1 6 1M19 20c4-3 8 0 8 0" stroke="#e4b0ff" stroke-width="1.4" stroke-linecap="round" fill="none"/>
  `,
  chain: `
    <ellipse cx="14" cy="34" rx="5.5" ry="3.2" transform="rotate(-45 14 34)" fill="none" stroke="#cfd8ea" stroke-width="2.4"/>
    <ellipse cx="22" cy="26" rx="5.5" ry="3.2" transform="rotate(-45 22 26)" fill="none" stroke="#ff3858" stroke-width="2.4"/>
    <ellipse cx="30" cy="18" rx="5.5" ry="3.2" transform="rotate(-45 30 18)" fill="none" stroke="#cfd8ea" stroke-width="2.4"/>
    <path d="M32 10l6 6-3 4-7-7Z" fill="#ffffff" stroke="#ff3858" stroke-width="1.3"/>
  `,
  thruster: `
    <circle cx="24" cy="24" r="15" fill="rgba(56,216,255,0.18)" stroke="#5cf4ff" stroke-width="2"/>
    <path d="M24 9l8 12h-5v14h-6V21h-5l8-12Z" fill="#ffd24a"/>
  `,
  repulsor: `
    <circle cx="24" cy="24" r="15" fill="rgba(69,232,255,0.2)" stroke="#45e8ff" stroke-width="2"/>
    <circle cx="24" cy="24" r="8" fill="#ffffff"/>
    <circle cx="24" cy="24" r="4" fill="#45e8ff"/>
  `,
  missile: `
    <path d="M12 32L32 12l4 4L16 36Z" fill="#ff9e3d" stroke="#ffffff" stroke-width="1.4"/>
    <path d="M10 18l10-10 3 3-10 10Z" fill="#ff5470"/>
    <path d="M26 36l10-10 3 3-10 10Z" fill="#ff5470"/>
  `,
  unibeam: `
    <polygon points="24,8 38,16 38,32 24,40 10,32 10,16" fill="rgba(69,232,255,0.24)" stroke="#ffd24a" stroke-width="2"/>
    <circle cx="24" cy="24" r="7" fill="#ffffff" stroke="#45e8ff" stroke-width="2.2"/>
  `,
  frost: `
    <path d="M24 7v34M9 15l30 18M39 15L9 33" stroke="#9cf6ff" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="24" cy="24" r="4.5" fill="#ffffff"/>
  `,
  slam: `
    <path d="M8 32h32M13 24l11 8 11-8M24 8v18" stroke="#ff5252" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  `,
  gear2: `
    <circle cx="24" cy="24" r="14" fill="rgba(255,90,90,0.2)" stroke="#ff7a7a" stroke-width="2"/>
    <path d="M26 9l-8 14h6l-2 16 10-16h-6Z" fill="#ffd24a" stroke="#ffffff" stroke-width="1"/>
    <path d="M10 14c3-2 5 0 5 0M34 34c3-2 5 0 5 0" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
  `,
  rubber_fist: `
    <path d="M8 30c6-4 12-4 20-8" stroke="#f0b286" stroke-width="5" stroke-linecap="round"/>
    <circle cx="32" cy="18" r="8" fill="#f0b286" stroke="#ffffff" stroke-width="2"/>
    <ellipse cx="32" cy="18" rx="12" ry="6" transform="rotate(-35 32 18)" fill="none" stroke="#ffd24a" stroke-width="1.8"/>
  `,
  gatling: `
    <circle cx="14" cy="20" r="5" fill="#f0b286" stroke="#ffffff" stroke-width="1.5"/>
    <circle cx="24" cy="14" r="5.5" fill="#f0b286" stroke="#ffffff" stroke-width="1.5"/>
    <circle cx="34" cy="22" r="6" fill="#ffd24a" stroke="#ffffff" stroke-width="1.8"/>
    <circle cx="22" cy="31" r="5.5" fill="#f0b286" stroke="#ffffff" stroke-width="1.5"/>
    <path d="M8 28l18-10M10 36l22-14M12 18l20-6" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>
  `,
  ki_orb: `
    <circle cx="24" cy="24" r="14" fill="rgba(255,204,50,0.24)" stroke="#ffd24a" stroke-width="2"/>
    <circle cx="24" cy="24" r="7.5" fill="#fff8b0"/>
    <path d="M24 6v6M24 36v6M6 24h6M36 24h6" stroke="#ffdf68" stroke-width="2.2" stroke-linecap="round"/>
  `,
  instant: `
    <circle cx="17" cy="24" r="6" fill="none" stroke="#ffd24a" stroke-width="2" stroke-dasharray="3 2"/>
    <path d="M26 11l-4 12h7l-5 14 11-16h-7Z" fill="#ffffff" stroke="#ffe066" stroke-width="1"/>
  `,
  kameha: `
    <path d="M8 24h16" stroke="#54e8ff" stroke-width="6" stroke-linecap="round"/>
    <circle cx="29" cy="24" r="9.5" fill="#ffffff" stroke="#3ad8ff" stroke-width="3"/>
    <circle cx="29" cy="24" r="14" fill="none" stroke="#5cf4ff" stroke-width="1.5" stroke-dasharray="4 3"/>
  `,
  rasengan: `
    <circle cx="24" cy="24" r="13" fill="rgba(74,230,255,0.24)" stroke="#62f2ff" stroke-width="2.2"/>
    <path d="M24 12a12 12 0 1 1-9 20" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M16 18a8 8 0 1 0 14 8" fill="none" stroke="#9cf6ff" stroke-width="2" stroke-linecap="round"/>
    <circle cx="24" cy="24" r="4" fill="#ffffff"/>
  `,
  clones: `
    <circle cx="15" cy="18" r="4" fill="#ff9e38"/>
    <path d="M9 34c0-4 3-7 6-7s6 3 6 7" fill="#ff9e38"/>
    <circle cx="24" cy="14" r="4.5" fill="#ffd268"/>
    <path d="M18 32c0-4.5 3-7.5 6-7.5s6 3 6 7.5" fill="#ffd268"/>
    <circle cx="33" cy="18" r="4" fill="#ff9e38"/>
    <path d="M27 34c0-4 3-7 6-7s6 3 6 7" fill="#ff9e38"/>
  `,
  webshot: `
    <line x1="10" y1="36" x2="36" y2="12" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="36" cy="12" r="5" fill="#ffffff" stroke="#ff4868" stroke-width="1.8"/>
    <path d="M28 10l10 10M30 20l10-10" stroke="#eaf4ff" stroke-width="1.5" stroke-linecap="round"/>
  `,
  axe: `
    <path d="M12 37L30 19" stroke="#d97706" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M22 14c7-2 13 3 15 10l-9 3c-2-5-5-8-9-9Z" fill="#cbd5e1" stroke="#38bdf8" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M35 12c3 4 4 9 3 14" fill="none" stroke="#e0f2fe" stroke-width="2" stroke-linecap="round"/>
    <circle cx="11" cy="38" r="2.2" fill="#fbbf24"/>
  `,
};

const DOMAIN_ICON_SVGS = {
  shrine: `
    <path d="M8 14.5Q24 18.5 40 14.5l-1.5 3.8Q24 21.5 9.5 18.3Z" fill="#d97b3e" stroke="#42100a" stroke-width="1.2" stroke-linejoin="round"/>
    <path d="M10.5 12.5Q24 16 37.5 12.5l1 2.4Q24 18.2 9.5 14.9Z" fill="#ffaa52"/>
    <rect x="13" y="21.5" width="22" height="2.8" rx="1" fill="#c7542c"/>
    <rect x="22" y="17.8" width="4" height="5" rx="0.6" fill="#ffbe68"/>
    <path d="M16 18.2h3.4V36h-3.4ZM28.6 18.2H32V36h-3.4Z" fill="#d96a38" stroke="#42100a" stroke-width="1.1"/>
    <rect x="14.5" y="35.5" width="6.4" height="3.2" rx="1" fill="#6b3b2c"/>
    <rect x="27.1" y="35.5" width="6.4" height="3.2" rx="1" fill="#6b3b2c"/>
    <path d="M11 38.5h26" stroke="#ff6c3c" stroke-width="1.6" stroke-linecap="round" opacity="0.7"/>
  `,
  void: `
    <circle cx="24" cy="24" r="14.5" fill="rgba(96,52,205,0.28)" stroke="#a87cff" stroke-width="2"/>
    <ellipse cx="24" cy="24" rx="14" ry="6.2" transform="rotate(-28 24 24)" fill="none" stroke="#6ef4ff" stroke-width="2"/>
    <ellipse cx="24" cy="24" rx="14" ry="6.2" transform="rotate(28 24 24)" fill="none" stroke="#e49cff" stroke-width="2"/>
    <circle cx="24" cy="24" r="4.6" fill="#e8fbff"/>
  `,
  fury: `
    <circle cx="24" cy="24" r="14.5" fill="rgba(195,18,46,0.28)" stroke="#ff3858" stroke-width="2"/>
    <path d="M10 34L38 14M12 15l24 18M24 8v32" stroke="#ffd8df" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M14 24h20" stroke="#ff3858" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="24" cy="24" r="4.2" fill="#ffffff"/>
  `,
  barrage: `
    <circle cx="24" cy="24" r="14.5" fill="rgba(42,168,255,0.25)" stroke="#ffd24a" stroke-width="2"/>
    <circle cx="24" cy="24" r="6" fill="#68f4ff"/>
    <path d="M24 7v7M24 34v7M7 24h7M34 24h7" stroke="#ffd24a" stroke-width="2.4" stroke-linecap="round"/>
  `,
  solar: `
    <circle cx="24" cy="24" r="10" fill="#ffe066" stroke="#ff4d4d" stroke-width="2"/>
    <path d="M24 5v5M24 38v5M5 24h5M38 24h5M10 10l4 4M34 34l4 4M38 10l-4 4M14 34l-4 4" stroke="#ffd24a" stroke-width="2.2" stroke-linecap="round"/>
  `,
  elephant: `
    <circle cx="24" cy="22" r="13" fill="#1a1822" stroke="#ff2c4c" stroke-width="2.6"/>
    <path d="M14 26h20M16 18h16M15 34l9-5 9 5" stroke="#ff4868" stroke-width="2.2" stroke-linecap="round"/>
  `,
  web: `
    <circle cx="24" cy="24" r="14" fill="rgba(220,30,60,0.22)" stroke="#ff4868" stroke-width="2"/>
    <path d="M24 8v32M8 24h32M13 13l22 22M35 13L13 35" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>
    <polygon points="24,15 31,19 31,29 24,33 17,29 17,19" fill="none" stroke="#ff8296" stroke-width="1.5"/>
  `,
  gatling: `
    <circle cx="14" cy="20" r="5" fill="#f0b286" stroke="#ffffff" stroke-width="1.5"/>
    <circle cx="24" cy="14" r="5.5" fill="#f0b286" stroke="#ffffff" stroke-width="1.5"/>
    <circle cx="34" cy="22" r="6" fill="#ffd24a" stroke="#ffffff" stroke-width="1.8"/>
    <circle cx="22" cy="31" r="5.5" fill="#f0b286" stroke="#ffffff" stroke-width="1.5"/>
    <path d="M8 28l18-10M10 36l22-14M12 18l20-6" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/>
  `,
};

const CS_STAGES = [
  { id: "shibuya_gate", name: "SHIBUYA GATE", sub: "Shrine Courtyard", thumb: "./assets/ui/stage_1_shibuya.jpg" },
  { id: "twilight_courtyard", name: "TWILIGHT COURTYARD", sub: "Torii Sanctum", thumb: "./assets/ui/stage_2_courtyard.jpg" },
  { id: "stark_rooftop", name: "STARK ROOFTOP", sub: "Helipad Reactor", thumb: "./assets/ui/stage_stark_rooftop.jpg" },
  { id: "metropolis", name: "METROPOLIS SKYLINE", sub: "Solar Colonnade", thumb: "./assets/ui/stage_metropolis_skyline.jpg" },
  { id: "spartan_caldera", name: "TEMPLE OF SPARTA", sub: "Volcanic Ruin", thumb: "./assets/ui/stage_spartan_caldera.jpg" },
  { id: "cyber_neon_roof", name: "CYBER NEON SKYDECK", sub: "Holo Rooftop", thumb: "./assets/ui/stage_cyber_neon_roof.jpg" },
  { id: "bifrost_glacier", name: "FROZEN FJORD SANCTUM", sub: "Aurora Ice", thumb: "./assets/ui/stage_bifrost_glacier.jpg" },
  { id: "sakura_bamboo_dojo", name: "SHINOBI BAMBOO VALLEY", sub: "Harvest Moon", thumb: "./assets/ui/stage_bamboo_valley.jpg" },
];

const CS_LOCKED_CHALLENGERS = [
  { id: "lock_gear5", name: "GEAR 5", seed: "luffy" },
  { id: "lock_yuta", name: "YUTA", seed: "gojo" },
  { id: "lock_vegeta", name: "VEGETA", seed: "goku" },
  { id: "lock_sasuke", name: "SASUKE", seed: "naruto" },
  { id: "lock_thor", name: "THOR", seed: "iron_man" },
  { id: "lock_venom", name: "VENOM", seed: "spiderman" },
  { id: "lock_megumi", name: "MEGUMI", seed: "toji" },
  { id: "lock_mahito", name: "MAHITO", seed: "sukuna" },
  { id: "lock_nanami", name: "NANAMI", seed: "gojo" },
];

const CHARACTER_AVATAR_SVGS = {
  luffy: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <radialGradient id="av-luffy-bg" cx="50%" cy="38%" r="65%">
          <stop offset="0%" stop-color="#334155"/><stop offset="100%" stop-color="#0f172a"/>
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="32" fill="url(#av-luffy-bg)"/>
      <path d="M12 60c2-11 10-16 20-16s18 5 20 16Z" fill="#dc2626"/>
      <path d="M25 45h14l-2 15H27Z" fill="#fcd34d" opacity="0.9"/>
      <ellipse cx="32" cy="36" rx="11.5" ry="12.5" fill="#f7c8a4"/>
      <path d="M20 30c-1-7 4-13 12-13s13 6 12 13l-2-4-4 3-3-4-3 4-3-4-4 3Z" fill="#111827"/>
      <ellipse cx="32" cy="18.5" rx="22" ry="5.5" fill="#f59e0b" stroke="#78350f" stroke-width="1.2"/>
      <path d="M18 18.5c0-7.5 6.2-12 14-12s14 4.5 14 12Z" fill="#fbbf24" stroke="#78350f" stroke-width="1.1"/>
      <rect x="18" y="15.2" width="28" height="3.2" rx="1.4" fill="#dc2626"/>
      <circle cx="27" cy="34.5" r="1.8" fill="#0f172a"/><circle cx="37" cy="34.5" r="1.8" fill="#0f172a"/>
      <path d="M24 38.2l3.8 1.4M26 42.2c3.5 3 8.5 3 12 0" fill="none" stroke="#1f2937" stroke-width="1.6" stroke-linecap="round"/>
    </svg>`,
  goku: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#0f1e3a"/>
      <path d="M12 60c2-11 10-16 20-16s18 5 20 16Z" fill="#ea580c"/>
      <path d="M24 46l8 10 8-10" fill="none" stroke="#1d4ed8" stroke-width="4"/>
      <path d="M16 34l-7-9 10 1-5-11 11 4 4-12 6 9 8-10-1 11 11-3-6 10 9 2-7 8Z" fill="#0f172a"/>
      <ellipse cx="32" cy="35" rx="11.5" ry="12.5" fill="#f5c39c"/>
      <path d="M21 26l6 4 5-5 5 5 6-4-3-6H24Z" fill="#0f172a"/>
      <circle cx="27.5" cy="34.5" r="1.8" fill="#0f172a"/><circle cx="36.5" cy="34.5" r="1.8" fill="#0f172a"/>
      <path d="M28 42h8" stroke="#7c2d12" stroke-width="1.6" stroke-linecap="round"/>
    </svg>`,
  naruto: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#1e293b"/>
      <path d="M12 60c2-11 10-16 20-16s18 5 20 16Z" fill="#f97316"/>
      <path d="M18 24l-5-7 8 1 2-8 7 5 4-7 4 7 7-5 2 8 8-1-5 7Z" fill="#facc15"/>
      <ellipse cx="32" cy="35.5" rx="11.5" ry="12" fill="#fad2af"/>
      <rect x="20.5" y="21.5" width="23" height="6" rx="2" fill="#1e3a8a"/>
      <rect x="25.5" y="22.5" width="13" height="4" rx="1.2" fill="#cbd5e1"/>
      <circle cx="27" cy="34.5" r="1.9" fill="#0284c7"/><circle cx="37" cy="34.5" r="1.9" fill="#0284c7"/>
      <path d="M22 36l4 .5M22 39l4 .5M38 36l4 .5M38 39l4 .5" stroke="#92400e" stroke-width="1.2" stroke-linecap="round"/>
      <path d="M27.5 42c2.5 2 6.5 2 9 0" fill="none" stroke="#1f2937" stroke-width="1.5" stroke-linecap="round"/>
    </svg>`,
  iron_man: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#1a1224"/>
      <path d="M13 60c2-10 9-14 19-14s17 4 19 14Z" fill="#b91c1c"/>
      <circle cx="32" cy="53" r="4.5" fill="#38bdf8" stroke="#e0f2fe" stroke-width="1.2"/>
      <path d="M20 20c0-6 5-10 12-10s12 4 12 10l1 15c0 8-5 14-13 14s-13-6-13-14Z" fill="#dc2626" stroke="#f59e0b" stroke-width="1.2"/>
      <path d="M23 19h18l-1 10-2 11h-12l-2-11Z" fill="#fbbf24"/>
      <rect x="24.5" y="26" width="5.5" height="2.6" rx="1" fill="#67e8f9"/>
      <rect x="34" y="26" width="5.5" height="2.6" rx="1" fill="#67e8f9"/>
      <path d="M27 36h10" stroke="#7f1d1d" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`,
  spiderman: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#111827"/>
      <path d="M12 60c2-11 10-16 20-16s18 5 20 16Z" fill="#dc2626"/>
      <ellipse cx="32" cy="31" rx="13" ry="15" fill="#ef4444" stroke="#7f1d1d" stroke-width="1.4"/>
      <path d="M32 16v30M19 31h26M22 20l20 22M42 20L22 42" stroke="#1e293b" stroke-width="1.1" opacity="0.65"/>
      <path d="M22 28c3-3 7.5-1 8 4-3.5 1-6.5 0-8-4Z" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M42 28c-3-3-7.5-1-8 4 3.5 1 6.5 0 8-4Z" fill="#f8fafc" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round"/>
    </svg>`,
  kratos: `
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#18181b"/>
      <path d="M12 60c2-11 10-15 20-15s18 4 20 15Z" fill="#7c2d12"/>
      <path d="M18 47l14 13M46 47L32 60" stroke="#92400e" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="32" cy="32" rx="12" ry="13.5" fill="#d6d3d1"/>
      <path d="M22 19c2 10 3 20 1 25" fill="none" stroke="#dc2626" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M25 27c2 0 4 1 5 2M39 27c-2 0-4 1-5 2" stroke="#1c1917" stroke-width="2" stroke-linecap="round"/>
      <circle cx="27.5" cy="30" r="1.6" fill="#1c1917"/><circle cx="36.5" cy="30" r="1.6" fill="#1c1917"/>
      <path d="M20 35c1 10 6 18 12 19 6-1 11-9 12-19l-5 3-7-2-7 2Z" fill="#292524" stroke="#1c1917" stroke-width="1.2"/>
      <path d="M28 38c3-1 5-1 8 0" fill="none" stroke="#a8a29e" stroke-width="1.4" stroke-linecap="round"/>
    </svg>`,
};

export class CombatHUD {
  constructor(inputManager, callbacks) {
    this.input = inputManager;
    this.cb = callbacks;
    this.popups = [];
    this.maxPopupCount = 12;
    this.flashTimer = 0;
    this.speedLinesTimer = 0;
    this.focusBannerTimer = 0;
    this.popupsEnabled = true;

    this._inputMode = null;
    this._charSelect = {
      active: false,
      mode: "arcade",
      stage: "p1",
      p1Confirmed: false,
      p2Confirmed: false,
      p1CharId: "luffy",
      p2CharId: "gojo",
      hoveredCharId: "luffy",
      p1OutfitIdx: 0,
      p2OutfitIdx: 0,
      arenaIndex: 0,
      difficulty: "normal",
      launchTimer: null,
    };
    this._cacheElements();
    this._bindAdaptiveInputMode();
    this._bindJoystick();
    this._bindCombatButtons();
    this._bindTopAndModalControls();
    this._bindMenuControls();
    this._bindCharacterSelectControls();
    this.refreshKeyLabels();
  }

  _setInputMode(mode) {
    if (this._inputMode === mode) return;
    this._inputMode = mode;
    if (this.hudRoot) this.hudRoot.dataset.inputMode = mode;
    this._syncCharSelectDevicePrompts(mode);
  }

  _syncCharSelectDevicePrompts(mode = this._inputMode) {
    if (!this.charSelectScreen) return;
    const hasGamepad = typeof navigator !== "undefined" && Array.from(navigator.getGamepads?.() || []).some((g) => g && g.connected);
    const dev = hasGamepad ? "gamepad" : mode === "touch" ? "touch" : "keyboard";
    this.charSelectScreen.dataset.inputDevice = dev;
    this.charSelectScreen.querySelectorAll(".cs-prompt-badge").forEach((el) => {
      el.textContent = dev === "gamepad" ? (el.dataset.g || "A") : (el.dataset.k || "ENT");
    });
  }

  _bindAdaptiveInputMode() {
    const coarse =
      typeof window !== "undefined" &&
      (window.matchMedia?.("(pointer: coarse)")?.matches || (navigator.maxTouchPoints > 0 && window.innerWidth <= 960));
    this._setInputMode(coarse ? "touch" : "keyboard");
    if (typeof window === "undefined") return;
    window.addEventListener("keydown", () => this._setInputMode("keyboard"), { passive: true });
    window.addEventListener("touchstart", () => this._setInputMode("touch"), { passive: true });
    window.addEventListener("gamepadconnected", () => this._syncCharSelectDevicePrompts());
    window.addEventListener("gamepaddisconnected", () => this._syncCharSelectDevicePrompts());
    window.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") this._setInputMode("touch");
      else if (e.pointerType === "mouse") this._setInputMode("keyboard");
    }, { passive: true });
  }

  _cacheElements() {
    this.hudRoot = document.getElementById("hud");
    this.mainMenu = document.getElementById("main-menu");
    this.menuShell = document.getElementById("menu-shell");
    this.charSelectScreen = document.getElementById("char-select-screen");
    this.csRosterGrid = document.getElementById("cs-roster-grid");
    this.csVsTransition = document.getElementById("cs-vs-transition");
    this.csPreviewBadge = document.getElementById("cs-preview-badge");
    this.activeUniverseFilter = "ALL";
    this.lastRenderedChar = "gojo";
    this.lastRenderedOpp = "auto";
    this.damageLayer = document.getElementById("damage-layer");
    this.screenFlash = document.getElementById("screen-flash");
    this.voidVignette = document.getElementById("void-vignette");
    this.flyheadVignette = document.getElementById("flyhead-vignette");
    this.ultSpeedLines = document.getElementById("ult-speed-lines");
    this.ultLetterboxTop = document.getElementById("ult-letterbox-top");
    this.ultLetterboxBottom = document.getElementById("ult-letterbox-bottom");

    this.pCard = document.getElementById("player-status-card");
    this.pPortrait = document.getElementById("p-portrait");
    this.pName = document.getElementById("p-name");
    this.pHpFill = document.getElementById("p-hp-fill");
    this.pHpTrail = document.getElementById("p-hp-trail");
    this.pHpText = document.getElementById("p-hp-text");
    this.pRoundPips = document.getElementById("p-round-pips");
    this.pResTitle = document.getElementById("p-res-title");
    this.pCeFill = document.getElementById("p-ce-fill");
    this.pGuardRow = document.getElementById("p-guard-row");
    this.pGuardFill = document.getElementById("p-guard-fill");
    this.pGuardTrail = document.getElementById("p-guard-trail");
    this.pGuardVal = document.getElementById("p-guard-val");
    this.pBuffStrip = document.getElementById("p-buff-strip");

    this.eCard = document.getElementById("enemy-status-card");
    this.ePortrait = document.getElementById("e-portrait");
    this.eHpFill = document.getElementById("e-hp-fill");
    this.eHpTrail = document.getElementById("e-hp-trail");
    this.eHpText = document.getElementById("e-hp-text");
    this.eRoundPips = document.getElementById("e-round-pips");
    this.eResTitle = document.getElementById("e-res-title");
    this.eCeFill = document.getElementById("e-ce-fill");
    this.eGuardRow = document.getElementById("e-guard-row");
    this.eGuardFill = document.getElementById("e-guard-fill");
    this.eGuardTrail = document.getElementById("e-guard-trail");
    this.eGuardVal = document.getElementById("e-guard-val");
    this.eName = document.getElementById("e-name");

    this.timerEl = document.getElementById("round-timer");
    this.modeBadge = document.getElementById("match-mode-badge");
    this.domainBanner = document.getElementById("domain-active-banner");
    this.domainBannerTitle = document.getElementById("domain-banner-title");
    this.domainTimerBar = document.getElementById("domain-timer-bar");

    this.focusBanner = document.getElementById("special-focus-banner");
    this.focusCaster = document.getElementById("sfb-caster");
    this.focusTitle = document.getElementById("sfb-title");

    this.comboBox = document.getElementById("combo-box");
    this.comboNum = document.getElementById("combo-num");
    this.comboDmg = document.getElementById("combo-dmg");
    this.comboRoute = document.getElementById("combo-route");

    this.countdownOverlay = document.getElementById("countdown-overlay");
    this.countdownText = document.getElementById("countdown-text");

    this.continueOverlay = document.getElementById("continue-overlay");
    this.continueCountEl = document.getElementById("continue-count");
    this.continueStageLabel = document.getElementById("continue-stage-label");

    this.resultOverlay = document.getElementById("result-overlay");
    this.resultTitle = document.getElementById("result-title");
    this.resultSub = document.getElementById("result-sub");
    this.resultUnlockBanner = document.getElementById("result-unlock-banner");
    this.resultStats = document.getElementById("result-stats");
    this.btnPauseFps = document.getElementById("btn-pause-fps");
    this.btnPauseToggleSettings = document.getElementById("btn-pause-toggle-settings");
    this.btnPauseArena = document.getElementById("btn-pause-arena");
    this.pauseSubtitle = document.getElementById("pause-subtitle");
    this.trainingQuickBar = document.getElementById("training-quick-bar");
    this.btnTrDummy = document.getElementById("btn-tr-dummy");
    this.btnTrMeter = document.getElementById("btn-tr-meter");
    this.btnTrReset = document.getElementById("btn-tr-reset");
    this.trainingTelCard = document.getElementById("training-telemetry-card");
    this.trTelEvent = document.getElementById("tr-tel-event");
    this.trTelAdv = document.getElementById("tr-tel-adv");
    this.trTelDmg = document.getElementById("tr-tel-dmg");
    this.trTelGuard = document.getElementById("tr-tel-guard");
    this.pauseTrainingSection = document.getElementById("pause-training-section");
    this.btnPtrDummy = document.getElementById("btn-ptr-dummy");
    this.btnPtrMeter = document.getElementById("btn-ptr-meter");
    this.btnPtrTelemetry = document.getElementById("btn-ptr-telemetry");
    this.btnPtrReset = document.getElementById("btn-ptr-reset");
    this._mpStageDebounce = null;

    this.joyBase = document.getElementById("joy-base");
    this.joyKnob = document.getElementById("joy-knob");
    this.btnSprint = document.getElementById("btn-sprint");

    this.btnPunch = document.getElementById("btn-punch");
    this.btnKick = document.getElementById("btn-kick");
    this.btnBlock = document.getElementById("btn-block");
    this.btnDodge = document.getElementById("btn-dodge");
    this.btnJump = document.getElementById("btn-jump");
    this.btnDash = document.getElementById("btn-dash");

    this.abInfinity = document.getElementById("ab-infinity");
    this.abBlue = document.getElementById("ab-blue");
    this.abRed = document.getElementById("ab-red");
    this.abPurple = document.getElementById("ab-purple");
    this.abDomain = document.getElementById("ab-domain");
    this.domMainTitle = document.getElementById("dom-main-title");
    this.domArcFill = document.getElementById("dom-arc-fill");
    this.domEmblemSvg = document.getElementById("dom-emblem-svg");
    this._domStatusEl = this.abDomain?.querySelector(".ab-status") || null;
    this._abStatusEls = new Map();
    for (const btn of [this.abInfinity, this.abBlue, this.abRed, this.abPurple]) {
      if (btn) this._abStatusEls.set(btn, btn.querySelector(".ab-status"));
    }
    this._hudCache = {};
    this._popupWork = null;

    this.btnMenu = document.getElementById("btn-menu");
    this.btnFullscreen = document.getElementById("btn-fullscreen");
    this.btnMenuFullscreen = document.getElementById("btn-menu-fullscreen");
    this.btnMobileMore = document.getElementById("btn-mobile-more");
    this.utilStrip = document.getElementById("util-strip");
    this.btnSettingsIngame = document.getElementById("btn-settings-ingame");
    this.btnLock = document.getElementById("btn-lock");
    this.btnEyes = document.getElementById("btn-eyes");
    this.btnAudio = document.getElementById("btn-audio");
    this.btnVoices = document.getElementById("btn-voices");
    this.btnKeys = document.getElementById("btn-keys");
    this.modeBtn = document.getElementById("btn-practice-mode");

    this.keyModal = document.getElementById("keybind-modal");
    this.keyList = document.getElementById("keybind-list");
    this.voiceModal = document.getElementById("voice-modal");
    this.voiceList = document.getElementById("voice-slot-list");
    this.settingsModal = document.getElementById("settings-modal");
    this.ingameSettingsBody = document.getElementById("ingame-settings-body");
    this.perfPill = document.getElementById("perf-pill");
    this.hwTierLabel = document.getElementById("lbl-hw-tier");
    this.gfxDescLine = document.getElementById("lbl-gfx-desc");
  }

  setMaxPopupCount(maxCount = 12) {
    this.maxPopupCount = Math.max(3, Math.min(20, Number(maxCount) || 12));
  }

  updatePerfTelemetry(summaryText, tierId = "high", hwLabel = "", descText = "") {
    if (this.perfPill) {
      this.perfPill.textContent = summaryText;
      this.perfPill.dataset.tier = tierId;
    }
    if (this.hwTierLabel && hwLabel) {
      this.hwTierLabel.textContent = hwLabel;
    }
    if (this.gfxDescLine && descText) {
      this.gfxDescLine.textContent = descText;
    }
  }

  _bindJoystick() {
    let ptrId = null;
    let touchId = null;
    const updateStick = (clientX, clientY) => {
      const rect = this.joyBase.getBoundingClientRect();
      const maxR = Math.max(24, rect.width * 0.34);
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      this.joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.input.virtualStick.x = dx / maxR;
      this.input.virtualStick.y = dy / maxR;
      this.input.virtualStick.active = true;
    };

    const clearStick = () => {
      ptrId = null;
      touchId = null;
      this.joyBase.classList.remove("active");
      this.joyKnob.style.transform = "translate(0px, 0px)";
      this.input.virtualStick.x = 0;
      this.input.virtualStick.y = 0;
      this.input.virtualStick.active = false;
    };

    // Prevent Android browser scroll/gesture interception cleanly during thumb drags
    this.joyBase.addEventListener("touchstart", (e) => {
      e.preventDefault();
      if (e.changedTouches.length && touchId === null) {
        const t = e.changedTouches[0];
        touchId = t.identifier;
        this.joyBase.classList.add("active");
        updateStick(t.clientX, t.clientY);
      }
    }, { passive: false });

    this.joyBase.addEventListener("touchmove", (e) => {
      e.preventDefault();
      if (touchId === null) return;
      for (const t of e.changedTouches) {
        if (t.identifier === touchId) {
          updateStick(t.clientX, t.clientY);
          break;
        }
      }
    }, { passive: false });

    const endTouch = (e) => {
      if (touchId === null) return;
      for (const t of e.changedTouches) {
        if (t.identifier === touchId) {
          clearStick();
          break;
        }
      }
    };
    this.joyBase.addEventListener("touchend", endTouch, { passive: true });
    this.joyBase.addEventListener("touchcancel", endTouch, { passive: true });

    this.joyBase.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") return; // handled deterministically by touch handlers above
      e.preventDefault();
      e.stopPropagation();
      ptrId = e.pointerId;
      try { this.joyBase.setPointerCapture?.(e.pointerId); } catch (_) {}
      this.joyBase.classList.add("active");
      updateStick(e.clientX, e.clientY);
    });
    window.addEventListener("pointermove", (e) => {
      if (e.pointerId === ptrId) updateStick(e.clientX, e.clientY);
    });
    const resetStick = (e) => {
      if (e.pointerId === ptrId) clearStick();
    };
    window.addEventListener("pointerup", resetStick);
    window.addEventListener("pointercancel", resetStick);
  }

  _bindPressAction(el, action) {
    if (!el) return;
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.add("pressed");
      this.input.queueAction(action);
    });
    const up = () => el.classList.remove("pressed");
    el.addEventListener("pointerup", up);
    el.addEventListener("pointerleave", up);
    el.addEventListener("pointercancel", up);
  }

  _bindCombatButtons() {
    this._bindPressAction(this.btnPunch, "punch");
    this._bindPressAction(this.btnKick, "kick");
    this._bindPressAction(this.btnDodge, "dodge");
    this._bindPressAction(this.btnJump, "jump");
    this._bindPressAction(this.btnDash, "dash");

    this._bindPressAction(this.abInfinity, "abilityInfinity");
    this._bindPressAction(this.abBlue, "abilityBlue");
    this._bindPressAction(this.abRed, "abilityRed");
    this._bindPressAction(this.abPurple, "abilityPurple");
    this._bindPressAction(this.abDomain, "domain");

    let blockPtrId = null;
    this.btnBlock.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      blockPtrId = e.pointerId;
      try { this.btnBlock.setPointerCapture?.(e.pointerId); } catch (_) {}
      this.input.touchHold.block = true;
      this.btnBlock.classList.add("pressed");
    });
    const relBlock = (e) => {
      if (e && blockPtrId !== null && e.pointerId !== undefined && e.pointerId !== blockPtrId) return;
      blockPtrId = null;
      this.input.touchHold.block = false;
      this.btnBlock.classList.remove("pressed");
    };
    this.btnBlock.addEventListener("pointerup", relBlock);
    this.btnBlock.addEventListener("pointercancel", relBlock);
    this.btnBlock.addEventListener("lostpointercapture", relBlock);
    window.addEventListener("pointerup", relBlock);
    window.addEventListener("pointercancel", relBlock);
    window.addEventListener("blur", () => relBlock());

    this.btnSprint.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.touchHold.sprint = !this.input.touchHold.sprint;
      this.btnSprint.classList.toggle("active", this.input.touchHold.sprint);
      const txtEl = this.btnSprint.querySelector(".sprint-txt");
      if (txtEl) txtEl.textContent = this.input.touchHold.sprint ? "RUN ON" : "RUN";
      else this.btnSprint.textContent = this.input.touchHold.sprint ? "RUN ON" : "RUN";
    });

    // Lock touchmove inside right-side fight buttons so rapid multi-touch combos never cancel
    for (const zone of [document.querySelector(".combat-zone"), document.querySelector(".ability-cluster")]) {
      zone?.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
    }
  }

  _syncPauseLockBtn(lockOn) {
    if (!this.btnLock) return;
    this.btnLock.classList.toggle("active", !!lockOn);
    this.btnLock.textContent = lockOn ? "CAMERA LOCK: ON" : "CAMERA LOCK: OFF";
  }

  _bindTopAndModalControls() {
    this.btnFullscreen?.addEventListener("click", () => this.cb.onToggleFullscreen?.());
    this.btnMenuFullscreen?.addEventListener("click", () => this.cb.onToggleFullscreen?.());
    this.btnSettingsIngame?.addEventListener("click", () => {
      this.openIngameSettings();
    });
    this.perfPill?.addEventListener("click", () => {
      this.openIngameSettings(true);
    });
    document.getElementById("btn-close-settings")?.addEventListener("click", () => this.closeIngameSettings());

    this.btnPauseToggleSettings?.addEventListener("click", () => {
      if (!this.ingameSettingsBody) return;
      const collapsed = this.ingameSettingsBody.classList.toggle("hidden");
      const expanded = !collapsed;
      this.btnPauseToggleSettings.setAttribute("aria-expanded", String(expanded));
      this.btnPauseToggleSettings.textContent = expanded ? "SETTINGS ▴" : "SETTINGS ▾";
    });

    this.btnPauseFps?.addEventListener("click", () => {
      this.cb.onToggleFpsMeter?.();
    });

    this.btnLock?.addEventListener("click", () => {
      const next = this.cb.onToggleLock?.();
      this._syncPauseLockBtn(next);
    });
    this.btnEyes?.addEventListener("click", () => this.cb.onToggleEyes?.());
    this.btnAudio?.addEventListener("click", () => {
      const muted = this.cb.onToggleMute?.();
      this._syncMuteBtn(muted);
    });
    this.modeBtn?.addEventListener("click", () => this.cb.onTogglePracticeMode?.());
    this.btnPauseArena?.addEventListener("click", () => this.cb.onCycleArena?.());
    this.btnTrDummy?.addEventListener("click", () => this.cb.onTrainingAction?.("cycle_dummy"));
    this.btnPtrDummy?.addEventListener("click", () => this.cb.onTrainingAction?.("cycle_dummy"));
    this.btnTrMeter?.addEventListener("click", () => this.cb.onTrainingAction?.("toggle_meter"));
    this.btnPtrMeter?.addEventListener("click", () => this.cb.onTrainingAction?.("toggle_meter"));
    this.btnPtrTelemetry?.addEventListener("click", () => this.cb.onTrainingAction?.("toggle_telemetry"));
    this.btnTrReset?.addEventListener("click", () => this.cb.onResetTraining?.());
    this.btnPtrReset?.addEventListener("click", () => {
      this.closeIngameSettings();
      this.cb.onResetTraining?.();
    });

    document.getElementById("btn-pause-restart")?.addEventListener("click", () => {
      this.closeIngameSettings();
      this.cb.onRestartMatch?.();
    });
    document.getElementById("btn-pause-menu")?.addEventListener("click", () => this.cb.onReturnToMenu?.());
    document.getElementById("btn-continue-yes")?.addEventListener("click", () => this.cb.onContinueYes?.());
    document.getElementById("btn-continue-no")?.addEventListener("click", () => this.cb.onContinueNo?.());
    document.getElementById("res-btn-rematch")?.addEventListener("click", () => this.cb.onRestartMatch?.());
    document.getElementById("res-btn-next-level")?.addEventListener("click", () => this.cb.onNextLevel?.());
    document.getElementById("res-btn-menu")?.addEventListener("click", () => this.cb.onReturnToMenu?.());

    this.btnKeys?.addEventListener("click", () => this.openKeyModal());
    document.getElementById("menu-btn-keys")?.addEventListener("click", () => this.openKeyModal());
    document.getElementById("btn-close-keys")?.addEventListener("click", () => this.closeKeyModal());
    document.getElementById("btn-reset-keys")?.addEventListener("click", () => {
      this.input.resetDefaultBinds();
      this.renderKeyList();
      this.refreshKeyLabels();
    });

    this.btnVoices?.addEventListener("click", () => this.openVoiceModal());
    document.getElementById("menu-btn-voices")?.addEventListener("click", () => this.openVoiceModal());
    document.getElementById("btn-close-voices")?.addEventListener("click", () => this.closeVoiceModal());
  }

  _bindMenuControls() {
    const tabs = document.querySelectorAll(".menu-tab[data-tab]");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const target = tab.dataset.tab;
        if (target) this.switchMenuTab(target);
      });
    });

    // Tekken-Style Main Menu Mode Navigation Buttons
    document.getElementById("btn-home-arcade")?.addEventListener("click", () => this.switchMenuTab("levels"));
    document.getElementById("btn-home-versus")?.addEventListener("click", () => this.cb.onStartVersus?.());
    document.getElementById("btn-home-online")?.addEventListener("click", () => this.switchMenuTab("multi"));
    document.getElementById("btn-home-training")?.addEventListener("click", () => this.cb.onEnterPractice?.());
    document.getElementById("btn-home-chars")?.addEventListener("click", () => this.switchMenuTab("characters"));
    document.getElementById("btn-home-settings")?.addEventListener("click", () => this.switchMenuTab("settings"));

    document.getElementById("btn-arcade-next-rung")?.addEventListener("click", () => {
      const nextRung = getArcadeHighestUnlockedRung();
      const stage = ARCADE_LADDER.find((l) => l.index === nextRung) || ARCADE_LADDER[0];
      this.cb.onPlayLevel?.(stage);
    });

    document.querySelectorAll("[data-universe-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.activeUniverseFilter = btn.dataset.universeFilter || "ALL";
        document.querySelectorAll("[data-universe-filter]").forEach((b) =>
          b.classList.toggle("active", b.dataset.universeFilter === this.activeUniverseFilter)
        );
        this.renderCharacterGrid(this.lastRenderedChar, this.lastRenderedOpp);
      });
    });

    document.getElementById("btn-go-levels-from-chars")?.addEventListener("click", () => this.switchMenuTab("levels"));
    document.getElementById("btn-start-versus")?.addEventListener("click", () => this.cb.onStartVersus?.());
    document.getElementById("btn-launch-training")?.addEventListener("click", () => this.cb.onEnterPractice?.());

    // Bind Settings Controls cleanly
    const bindSlider = (id, lblId, key) => {
      const inp = document.getElementById(id);
      const lbl = document.getElementById(lblId);
      inp?.addEventListener("input", () => {
        const pct = Number(inp.value);
        if (lbl) lbl.textContent = `${pct}%`;
        this.cb.onSettingChange?.(key, pct / 100);
      });
    };
    bindSlider("set-vol-master", "lbl-vol-master", "masterVolume");
    bindSlider("set-vol-sfx", "lbl-vol-sfx", "sfxVolume");
    bindSlider("set-vol-voice", "lbl-vol-voice", "voiceVolume");
    bindSlider("set-hud-scale", "lbl-hud-scale", "hudScale");
    bindSlider("set-hud-opacity", "lbl-hud-opacity", "hudOpacity");

    const bindCheck = (id, key) => {
      document.getElementById(id)?.addEventListener("change", (e) => {
        this.cb.onSettingChange?.(key, !!e.target.checked);
      });
    };
    bindCheck("set-mute", "muted");
    bindCheck("set-hud-joystick", "hudShowJoystick");
    bindCheck("set-hud-controls", "hudShowControls");
    bindCheck("set-hud-popups", "hudShowDamagePopups");
    bindCheck("set-hud-combo", "hudShowCombo");
    bindCheck("set-hud-banners", "hudShowBanners");
    bindCheck("set-hud-compact", "hudCompactTop");
    bindCheck("set-cam-shake", "cameraShake");
    document.getElementById("btn-toggle-cam-anim")?.addEventListener("click", (e) => {
      const btn = e.currentTarget;
      const curEnabled = btn.dataset.enabled !== "false";
      this.cb.onSettingChange?.("cinematicUltCamera", !curEnabled);
    });
    bindCheck("set-adaptive-gameplay", "adaptiveGameplay");
    bindCheck("set-show-fps", "showFpsMeter");

    document.getElementById("set-gfx-quality")?.addEventListener("change", (e) => {
      this.cb.onSettingChange?.("graphicsQuality", e.target.value);
    });
    document.getElementById("set-versus-diff")?.addEventListener("change", (e) => {
      this.cb.onSettingChange?.("versusDifficulty", e.target.value);
    });
    document.querySelectorAll("[data-gfx-btn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.cb.onSettingChange?.("graphicsQuality", btn.dataset.gfxBtn);
      });
    });
    document.querySelectorAll("[data-fps-btn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.cb.onSettingChange?.("targetFps", Number(btn.dataset.fpsBtn));
      });
    });

    document.getElementById("btn-reset-settings")?.addEventListener("click", () => this.cb.onResetSettings?.());

    // Multiplayer Lobby Controls
    document.getElementById("btn-mp-create")?.addEventListener("click", () => {
      const name = document.getElementById("mp-name")?.value || "HOST";
      this.cb.onMpCreateRoom?.(name);
    });
    document.getElementById("btn-mp-join")?.addEventListener("click", () => {
      const code = document.getElementById("mp-code-input")?.value || "";
      const name = document.getElementById("mp-name")?.value || "FRIEND";
      this.cb.onMpJoinRoom?.(code, name);
    });
    document.getElementById("btn-mp-leave")?.addEventListener("click", () => this.cb.onMpLeaveRoom?.());
    document.getElementById("btn-mp-start")?.addEventListener("click", () => this.cb.onMpStartMatch?.());
    document.getElementById("btn-mp-copy")?.addEventListener("click", () => this.cb.onMpCopyInvite?.());
    document.getElementById("mp-name")?.addEventListener("change", (e) => {
      this.cb.onMpUpdateName?.(e.target.value);
    });
    document.querySelectorAll("[data-mp-char]").forEach((btn) => {
      btn.addEventListener("click", () => this.cb.onSelectCharacter?.(btn.dataset.mpChar));
    });
  }

  switchMenuTab(tabName) {
    if (tabName === "characters") {
      this.openCharacterSelect("arcade");
      return;
    }
    document.querySelectorAll(".menu-tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tabName));
    document.getElementById("panel-home")?.classList.toggle("active", tabName === "home");
    document.getElementById("panel-levels")?.classList.toggle("active", tabName === "levels");
    document.getElementById("panel-characters")?.classList.toggle("active", tabName === "characters");
    document.getElementById("panel-multi")?.classList.toggle("active", tabName === "multi");
    document.getElementById("panel-settings")?.classList.toggle("active", tabName === "settings");
    if (this.menuShell) {
      this.menuShell.classList.toggle("mode-home-compact", tabName === "home");
      this.menuShell.classList.toggle("mode-ladder-wide", tabName === "levels" || tabName === "characters");
    }
  }

  _getCharSelectRosterList() {
    const coreOrder = ["luffy", "goku", "naruto", "gojo", "sukuna", "toji", "iron_man", "spiderman", "kratos", UNLOCKABLE_FIGHTER_ID];
    const items = [];
    for (const id of coreOrder) {
      const prof = getCharacterProfile(id);
      if (prof && prof.id === id) {
        items.push({
          tileId: prof.id,
          charId: prof.id,
          prof,
          locked: !isFighterUnlocked(prof.id),
        });
      }
    }
    return items;
  }

  _getDualPreviewSpec(focusWho = "p1", auraColorHex = null, arenaId = null) {
    const cs = this._charSelect;
    return {
      p1Id: cs.p1CharId,
      p1Outfit: this._getActiveOutfit("p1"),
      p2Id: cs.p2CharId,
      p2Outfit: this._getActiveOutfit("p2"),
      focusWho,
      auraColorHex: auraColorHex ?? (focusWho === "p2" ? 0xef4444 : 0x06b6d4),
      arenaId,
    };
  }

  _focusCharSelectSlot(who = "p1") {
    const cs = this._charSelect;
    if (!cs.active) return;
    clearTimeout(cs.launchTimer);
    this.csVsTransition?.classList.add("hidden");
    if (who === "p1") {
      cs.stage = "p1";
      cs.p1Confirmed = false;
      cs.p2Confirmed = false;
      cs.hoveredCharId = cs.p1CharId;
      this._renderCharSelectAll(false);
      this.cb.onPreviewCharacter?.(this._getDualPreviewSpec("p1", 0x06b6d4));
    } else {
      cs.stage = "p2";
      cs.p1Confirmed = true;
      cs.p2Confirmed = false;
      cs.hoveredCharId = cs.p2CharId;
      this._renderCharSelectAll(false);
      this.cb.onPreviewCharacter?.(this._getDualPreviewSpec("p2", 0xef4444));
    }
  }

  _bindCharacterSelectControls() {
    if (!this.charSelectScreen) return;
    document.getElementById("cs-top-back")?.addEventListener("click", () => this.closeCharacterSelect(true));
    document.getElementById("cs-crest-btn")?.addEventListener("click", () => {
      this._charSelect.mode = this._charSelect.mode === "arcade" ? "versus" : "arcade";
      this._renderCharSelectHeaderAndCards();
    });
    document.getElementById("cs-versus-diff")?.addEventListener("change", (e) => {
      this._charSelect.difficulty = e.target.value || "normal";
      this.cb.onSettingChange?.("versusDifficulty", this._charSelect.difficulty);
      this._renderCharSelectHeaderAndCards();
    });
    document.getElementById("cs-ind-p1")?.addEventListener("click", () => this._focusCharSelectSlot("p1"));
    document.getElementById("cs-p1-portrait-box")?.addEventListener("click", () => this._focusCharSelectSlot("p1"));
    document.getElementById("cs-ind-p2")?.addEventListener("click", () => this._focusCharSelectSlot("p2"));
    document.getElementById("cs-p2-portrait-box")?.addEventListener("click", () => this._focusCharSelectSlot("p2"));

    document.getElementById("cs-p1-confirm-btn")?.addEventListener("click", () => {
      if (this._charSelect.stage === "p1") this.confirmCurrentCharSelect();
      else this._focusCharSelectSlot("p1");
    });
    document.getElementById("cs-p2-confirm-btn")?.addEventListener("click", () => {
      if (this._charSelect.stage === "p2") this.confirmCurrentCharSelect();
      else this._focusCharSelectSlot("p2");
    });

    document.getElementById("cs-btn-start-fight")?.addEventListener("click", () => {
      if (this._charSelect.stage === "ready") this._triggerCharSelectMatchLaunch();
      else this.confirmCurrentCharSelect();
    });
    document.getElementById("cs-btn-edit-p1")?.addEventListener("click", () => this._focusCharSelectSlot("p1"));
    document.getElementById("cs-btn-edit-p2")?.addEventListener("click", () => this._focusCharSelectSlot("p2"));

    const cycleStage = (dir) => {
      this._charSelect.arenaIndex = (this._charSelect.arenaIndex + dir + CS_STAGES.length) % CS_STAGES.length;
      const st = CS_STAGES[this._charSelect.arenaIndex];
      this._renderCharSelectStage();
      this._renderCharSelectHeaderAndCards();
      this.cb.onPreviewStage?.(st.id);
    };
    document.getElementById("cs-stage-prev")?.addEventListener("click", () => cycleStage(-1));
    document.getElementById("cs-stage-next")?.addEventListener("click", () => cycleStage(1));
    document.getElementById("cs-stage-card")?.addEventListener("click", () => cycleStage(1));

    document.getElementById("cs-btn-confirm")?.addEventListener("click", () => this.confirmCurrentCharSelect());
    document.getElementById("cs-btn-back")?.addEventListener("click", () => this.backCharSelect());
    document.getElementById("cs-btn-outfits")?.addEventListener("click", () => this.toggleCharSelectOutfit());
    document.getElementById("cs-outfit-prev")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.toggleCharSelectOutfit(-1);
    });
    document.getElementById("cs-outfit-next")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.toggleCharSelectOutfit(1);
    });
    document.getElementById("cs-p1-outfit")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const cs = this._charSelect;
      if (!cs.active || cs.stage === "ready") return;
      const outfits = getFighterOutfits(cs.p1CharId);
      cs.p1OutfitIdx = (cs.p1OutfitIdx + 1) % outfits.length;
      this._renderCharSelectHeaderAndCards();
      this.cb.onApplyPreviewOutfit?.(cs.p1CharId, this._getActiveOutfit("p1"), "p1");
    });
    document.getElementById("cs-p2-outfit")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const cs = this._charSelect;
      if (!cs.active || cs.stage === "ready") return;
      const outfits = getFighterOutfits(cs.p2CharId);
      cs.p2OutfitIdx = (cs.p2OutfitIdx + 1) % outfits.length;
      this._renderCharSelectHeaderAndCards();
      this.cb.onApplyPreviewOutfit?.(cs.p2CharId, this._getActiveOutfit("p2"), "p2");
    });
    document.getElementById("cs-top-random")?.addEventListener("click", () => this.pickRandomCharSelect());
  }

  isCharSelectOpen() {
    return !!(this.charSelectScreen && !this.charSelectScreen.classList.contains("hidden"));
  }

  openCharacterSelect(mode = "arcade") {
    const cs = this._charSelect;
    clearTimeout(cs.launchTimer);
    cs.active = true;
    cs.mode = mode || "arcade";
    cs.stage = "p1";
    cs.p1Confirmed = false;
    cs.p2Confirmed = false;
    const storedP1 = this.lastRenderedChar && isFighterUnlocked(this.lastRenderedChar) ? this.lastRenderedChar : "luffy";
    cs.p1CharId = storedP1;
    const storedOpp = this.lastRenderedOpp && this.lastRenderedOpp !== "auto" && isFighterUnlocked(this.lastRenderedOpp)
      ? this.lastRenderedOpp
      : getRivalCharacterId(storedP1);
    cs.p2CharId = storedOpp;
    cs.hoveredCharId = storedP1;
    cs.p1OutfitIdx = 0;
    cs.p2OutfitIdx = 0;
    const diffSel = document.getElementById("cs-versus-diff");
    if (diffSel) cs.difficulty = diffSel.value || "normal";
    const savedArena = this.cb.getSelectedArenaId?.();
    if (savedArena) {
      const idx = CS_STAGES.findIndex((s) => s.id === savedArena);
      if (idx >= 0) cs.arenaIndex = idx;
    }

    this.mainMenu?.classList.add("hidden");
    this.hudRoot?.classList.add("hidden");
    this.csVsTransition?.classList.add("hidden");
    this.charSelectScreen?.classList.remove("hidden");
    this._syncCharSelectDevicePrompts();
    this._renderCharSelectAll(true);
    const st = CS_STAGES[cs.arenaIndex];
    this.cb.onEnterCharSelect?.(this._getDualPreviewSpec("p1", 0x06b6d4, st.id));
  }

  closeCharacterSelect(returnToMainMenu = true) {
    const cs = this._charSelect;
    clearTimeout(cs.launchTimer);
    cs.active = false;
    this.csVsTransition?.classList.add("hidden");
    this.charSelectScreen?.classList.add("hidden");
    if (returnToMainMenu) {
      this.switchMenuTab("home");
      this.showMenu();
      this.cb.onExitCharSelect?.();
    }
  }

  _getActiveOutfit(who = "p1") {
    const cs = this._charSelect;
    const charId = who === "p1" ? cs.p1CharId : cs.p2CharId;
    const outfits = getFighterOutfits(charId);
    const idx = who === "p1" ? cs.p1OutfitIdx : cs.p2OutfitIdx;
    return outfits[idx % outfits.length] || outfits[0];
  }

  toggleCharSelectOutfit(dir = 1) {
    const cs = this._charSelect;
    if (!cs.active || cs.stage === "ready") return;
    const who = cs.stage === "p1" ? "p1" : "p2";
    const charId = who === "p1" ? cs.p1CharId : cs.p2CharId;
    const outfits = getFighterOutfits(charId);
    const step = dir < 0 ? outfits.length - 1 : 1;
    if (who === "p1") cs.p1OutfitIdx = (cs.p1OutfitIdx + step) % outfits.length;
    else cs.p2OutfitIdx = (cs.p2OutfitIdx + step) % outfits.length;
    const preset = this._getActiveOutfit(who);
    this._renderCharSelectHeaderAndCards();
    this.cb.onApplyPreviewOutfit?.(charId, preset, who);
  }

  pickRandomCharSelect() {
    const cs = this._charSelect;
    if (!cs.active || cs.stage === "ready") return;
    const unlocked = this._getCharSelectRosterList().filter((it) => !it.locked);
    if (!unlocked.length) return;
    const exclude = cs.stage === "p2" ? cs.p1CharId : null;
    const pool = unlocked.filter((it) => it.charId !== exclude);
    const pick = (pool.length ? pool : unlocked)[Math.floor(Math.random() * (pool.length ? pool.length : unlocked.length))];
    if (cs.stage === "p1") {
      cs.p1CharId = pick.charId;
      cs.p1OutfitIdx = 0;
    } else {
      cs.p2CharId = pick.charId;
      cs.p2OutfitIdx = 0;
    }
    cs.hoveredCharId = pick.charId;
    this._renderCharSelectAll(true);
    const who = cs.stage === "p1" ? "p1" : "p2";
    const colorHex = who === "p1" ? 0x06b6d4 : 0xef4444;
    this.cb.onPreviewCharacter?.(this._getDualPreviewSpec(who, colorHex));
  }

  confirmCurrentCharSelect() {
    const cs = this._charSelect;
    if (!cs.active) return;
    if (cs.stage === "p1") {
      if (!isFighterUnlocked(cs.p1CharId)) return;
      cs.p1Confirmed = true;
      cs.stage = "p2";
      cs.hoveredCharId = cs.p2CharId;
      this.cb.onConfirmCharSelectStep?.("p1", cs.p1CharId, this._getActiveOutfit("p1"), 0x06b6d4);
      this._renderCharSelectAll(false);
      this.cb.onPreviewCharacter?.(this._getDualPreviewSpec("p2", 0xef4444));
    } else if (cs.stage === "p2") {
      if (!isFighterUnlocked(cs.p2CharId)) return;
      cs.p2Confirmed = true;
      cs.stage = "ready";
      this.cb.onConfirmCharSelectStep?.("p2", cs.p2CharId, this._getActiveOutfit("p2"), 0xef4444);
      this._renderCharSelectHeaderAndCards();
    } else if (cs.stage === "ready") {
      this._triggerCharSelectMatchLaunch();
    }
  }

  backCharSelect() {
    const cs = this._charSelect;
    if (!cs.active) return;
    clearTimeout(cs.launchTimer);
    this.csVsTransition?.classList.add("hidden");
    if (cs.stage === "ready") {
      cs.stage = "p2";
      cs.p2Confirmed = false;
      cs.hoveredCharId = cs.p2CharId;
      this._renderCharSelectAll(false);
      this.cb.onPreviewCharacter?.(this._getDualPreviewSpec("p2", 0xef4444));
    } else if (cs.stage === "p2") {
      cs.stage = "p1";
      cs.p1Confirmed = false;
      cs.p2Confirmed = false;
      cs.hoveredCharId = cs.p1CharId;
      this._renderCharSelectAll(false);
      this.cb.onPreviewCharacter?.(this._getDualPreviewSpec("p1", 0x06b6d4));
    } else {
      this.closeCharacterSelect(true);
    }
  }

  _triggerCharSelectMatchLaunch() {
    const cs = this._charSelect;
    const p1Prof = getCharacterProfile(cs.p1CharId);
    const p2Prof = getCharacterProfile(cs.p2CharId);
    const st = CS_STAGES[cs.arenaIndex];
    const p1El = document.getElementById("cs-vs-p1");
    const p2El = document.getElementById("cs-vs-p2");
    const stEl = document.getElementById("cs-vs-stage");
    if (p1El) p1El.textContent = p1Prof.name;
    if (p2El) p2El.textContent = p2Prof.name;
    if (stEl) stEl.textContent = `${st.name} · ${st.sub.toUpperCase()}`;
    this.csVsTransition?.classList.remove("hidden");

    clearTimeout(cs.launchTimer);
    cs.launchTimer = setTimeout(() => {
      if (!cs.active) return;
      const payload = {
        pCharId: cs.p1CharId,
        eCharId: cs.p2CharId,
        pOutfit: this._getActiveOutfit("p1"),
        eOutfit: this._getActiveOutfit("p2"),
        arenaId: st.id,
        arenaName: st.name,
        mode: cs.mode,
        difficulty: cs.difficulty,
      };
      this.closeCharacterSelect(false);
      this.hideMenu();
      this.cb.onLaunchCustomMatch?.(payload);
    }, 820);
  }

  handleCharSelectKeyDown(e) {
    if (!this.isCharSelectOpen()) return false;
    const cs = this._charSelect;
    const list = this._getCharSelectRosterList();
    const curId = cs.stage === "p1" ? cs.p1CharId : cs.p2CharId;
    const curIdx = Math.max(0, list.findIndex((it) => it.charId === curId));

    if (e.code === "Escape" || e.code === "Backspace") {
      e.preventDefault();
      this.backCharSelect();
      return true;
    }
    if (e.code === "Enter" || e.code === "Space") {
      e.preventDefault();
      this.confirmCurrentCharSelect();
      return true;
    }
    if (e.code === "Tab") {
      e.preventDefault();
      this.toggleCharSelectOutfit();
      return true;
    }
    if (e.code === "KeyR") {
      e.preventDefault();
      this.pickRandomCharSelect();
      return true;
    }
    const deltaMap = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1, ArrowUp: -5, KeyW: -5, ArrowDown: 5, KeyS: 5 };
    if (e.code in deltaMap && cs.stage !== "ready") {
      e.preventDefault();
      let idx = curIdx;
      for (let step = 0; step < list.length; step++) {
        idx = (idx + deltaMap[e.code] + list.length) % list.length;
        if (!list[idx].locked) {
          const picked = list[idx];
          if (cs.stage === "p1") {
            cs.p1CharId = picked.charId;
            cs.p1OutfitIdx = 0;
          } else {
            cs.p2CharId = picked.charId;
            cs.p2OutfitIdx = 0;
          }
          cs.hoveredCharId = picked.charId;
          this._renderCharSelectAll(false);
          const who = cs.stage === "p1" ? "p1" : "p2";
          this.cb.onPreviewCharacter?.(this._getDualPreviewSpec(who, who === "p1" ? 0x06b6d4 : 0xef4444));
          break;
        }
      }
      return true;
    }
    return false;
  }

  setCharSelectPreviewLoading(loading) {
    this.csPreviewBadge?.classList.toggle("hidden", !loading);
  }

  _renderCharSelectSkills(listEl, prof) {
    if (!listEl || !prof?.slots) return;
    const slots = [
      { key: "1", sl: prof.slots.slot1 },
      { key: "2", sl: prof.slots.slot2 },
      { key: "3", sl: prof.slots.slot3 },
      { key: "4", sl: prof.slots.slot4 },
    ].filter((r) => r.sl?.title);
    listEl.innerHTML = slots
      .map(({ key, sl }) => {
        const svgInner = ICON_SVG_PATHS[sl.iconType] || ICON_SVG_PATHS.bolt;
        return `<li class="cs-move-card"><div class="cs-move-box"><span class="cs-move-key">${key}</span><svg viewBox="0 0 48 48" class="cs-move-svg" aria-hidden="true">${svgInner}</svg></div><span class="cs-move-title">${sl.title}</span></li>`;
      })
      .join("");
  }

  _renderCharSelectHeaderAndCards() {
    const cs = this._charSelect;
    if (!this.charSelectScreen) return;
    this.charSelectScreen.dataset.selectStage = cs.stage;

    const p1Prof = getCharacterProfile(cs.p1CharId);
    const p2Prof = getCharacterProfile(cs.p2CharId);
    const p1Outfit = this._getActiveOutfit("p1");
    const p2Outfit = this._getActiveOutfit("p2");

    document.getElementById("cs-ind-p1")?.classList.toggle("active", cs.stage === "p1");
    document.getElementById("cs-ind-p2")?.classList.toggle("active", cs.stage === "p2");
    const crestLbl = document.getElementById("cs-crest-label");
    const modeSub = document.getElementById("cs-mode-sub");
    if (crestLbl) crestLbl.textContent = cs.mode === "arcade" ? "ARCADE" : "VERSUS";
    const stepNum = cs.stage === "p1" ? "STEP 1 OF 3" : cs.stage === "p2" ? "STEP 2 OF 3" : "STEP 3 OF 3";
    const p1Short = p1Prof.shortName || p1Prof.name;
    const p2Short = p2Prof.shortName || p2Prof.name;
    if (modeSub) {
      modeSub.textContent = `${cs.mode === "arcade" ? "ARCADE" : "VERSUS"} · ${stepNum} · ${cs.stage === "p1" ? "PREVIEW & CONFIRM P1" : cs.stage === "p2" ? "PREVIEW & CONFIRM RIVAL" : "FINAL MATCH CONFIRMATION"}`;
    }

    const stepKicker = document.getElementById("cs-step-kicker");
    const selHint = document.getElementById("cs-selection-hint");
    if (stepKicker) {
      stepKicker.textContent =
        cs.stage === "p1"
          ? "STEP 1 OF 3 · PLAYER 1"
          : cs.stage === "p2"
          ? "STEP 2 OF 3 · RIVAL PICK"
          : "STEP 3 OF 3 · READY TO FIGHT";
    }
    if (selHint) {
      selHint.textContent =
        cs.stage === "p1"
          ? `Previewing ${p1Prof.name} — Tap "CONFIRM P1" to lock in`
          : cs.stage === "p2"
          ? `Previewing Rival: ${p2Prof.name} — Tap "CONFIRM RIVAL" to review match`
          : `Confirm Match: ${p1Prof.name} vs ${p2Prof.name}`;
    }

    // Symmetrical P1 Card Update
    const p1Card = document.getElementById("cs-p1-card");
    if (p1Card) {
      p1Card.classList.toggle("is-active", cs.stage === "p1");
      p1Card.classList.toggle("is-confirmed", cs.stage !== "p1");
    }
    // Keep hero portrait areas clear so live 3D P1 & P2 GLB models stand visibly in place
    const p1Portrait = document.getElementById("cs-p1-portrait");
    if (p1Portrait) p1Portrait.innerHTML = "";
    const p1Name = document.getElementById("cs-p1-name");
    if (p1Name) p1Name.textContent = p1Prof.name;
    const p1OutEl = document.getElementById("cs-p1-outfit");
    if (p1OutEl) p1OutEl.textContent = p1Outfit?.name || "DEFAULT";
    const p1Pill = document.getElementById("cs-p1-pill");
    if (p1Pill) p1Pill.textContent = cs.stage === "p1" ? "PREVIEW" : "LOCKED ✓";
    const p1ReadyBar = document.getElementById("cs-p1-ready-bar");
    if (p1ReadyBar) p1ReadyBar.textContent = cs.stage === "p1" ? "SELECTING" : "CONFIRMED";
    const p1Btn = document.getElementById("cs-p1-confirm-btn");
    if (p1Btn) {
      p1Btn.textContent = cs.stage === "p1" ? `CONFIRM P1: ${p1Short}` : `CHANGE P1 (${p1Short})`;
      p1Btn.classList.toggle("is-primary", cs.stage === "p1");
    }
    const p1HpVal = document.getElementById("cs-p1-hp-val");
    const p1HpFill = document.getElementById("cs-p1-hp-fill");
    const p1HpMax = p1Prof.maxHp || 1000;
    if (p1HpVal) p1HpVal.textContent = `${p1HpMax} / ${p1HpMax}`;
    if (p1HpFill) p1HpFill.style.width = `${Math.min(100, Math.round((p1HpMax / 1000) * 100))}%`;
    const p1ResLbl = document.getElementById("cs-p1-res-lbl");
    const p1ResVal = document.getElementById("cs-p1-res-val");
    const p1ResFill = document.getElementById("cs-p1-res-fill");
    const p1MaxRes = p1Prof.energyOpts?.maxCe || 100;
    const p1StartRes = p1Prof.energyOpts?.startCe || p1MaxRes;
    if (p1ResLbl) p1ResLbl.textContent = p1Prof.resourceConfig?.shortTag || "ENERGY";
    if (p1ResVal) p1ResVal.textContent = `${p1StartRes} / ${p1MaxRes}`;
    if (p1ResFill) p1ResFill.style.width = `${Math.round((p1StartRes / p1MaxRes) * 100)}%`;
    const p1Arch = document.getElementById("cs-p1-archetype");
    if (p1Arch) p1Arch.textContent = getFighterArchetypeLabel(p1Prof);
    this._renderCharSelectSkills(document.getElementById("cs-p1-skills"), p1Prof);

    // Symmetrical P2 Card Update
    const p2Card = document.getElementById("cs-p2-card");
    const p2Callout = document.getElementById("cs-p2-callout");
    if (p2Card) {
      p2Card.classList.toggle("is-active", cs.stage === "p2");
      p2Card.classList.toggle("is-ready", cs.stage === "ready");
      p2Card.classList.toggle("is-confirmed", cs.stage === "ready");
    }
    if (p2Callout) p2Callout.classList.add("hidden");
    const p2Portrait = document.getElementById("cs-p2-portrait");
    if (p2Portrait) p2Portrait.innerHTML = "";
    const p2Status = document.getElementById("cs-p2-status");
    if (p2Status) p2Status.textContent = cs.stage === "ready" ? "LOCKED ✓" : cs.stage === "p2" ? "PREVIEW" : "STANDBY";
    const p2ReadyBar = document.getElementById("cs-p2-ready-bar");
    if (p2ReadyBar) p2ReadyBar.textContent = cs.stage === "ready" ? "CONFIRMED" : cs.stage === "p2" ? "SELECTING" : "RIVAL";
    const p2Btn = document.getElementById("cs-p2-confirm-btn");
    if (p2Btn) {
      p2Btn.textContent =
        cs.stage === "p2"
          ? `CONFIRM RIVAL: ${p2Short}`
          : cs.stage === "p1"
          ? `PICK RIVAL (${p2Short})`
          : `CHANGE RIVAL (${p2Short})`;
      p2Btn.classList.toggle("is-primary", cs.stage === "p2");
    }
    const p2Name = document.getElementById("cs-p2-name");
    if (p2Name) p2Name.textContent = p2Prof.name;
    const p2OutEl = document.getElementById("cs-p2-outfit");
    if (p2OutEl) p2OutEl.textContent = p2Outfit?.name || "DEFAULT";
    const p2HpVal = document.getElementById("cs-p2-hp-val");
    const p2HpFill = document.getElementById("cs-p2-hp-fill");
    const p2HpMax = p2Prof.maxHp || 1000;
    if (p2HpVal) p2HpVal.textContent = `${p2HpMax} / ${p2HpMax}`;
    if (p2HpFill) p2HpFill.style.width = `${Math.min(100, Math.round((p2HpMax / 1000) * 100))}%`;
    const p2ResLbl = document.getElementById("cs-p2-res-lbl");
    const p2ResVal = document.getElementById("cs-p2-res-val");
    const p2ResFill = document.getElementById("cs-p2-res-fill");
    const p2MaxRes = p2Prof.energyOpts?.maxCe || 100;
    const p2StartRes = p2Prof.energyOpts?.startCe || p2MaxRes;
    if (p2ResLbl) p2ResLbl.textContent = p2Prof.resourceConfig?.shortTag || "ENERGY";
    if (p2ResVal) p2ResVal.textContent = `${p2StartRes} / ${p2MaxRes}`;
    if (p2ResFill) p2ResFill.style.width = `${Math.round((p2StartRes / p2MaxRes) * 100)}%`;
    const p2Arch = document.getElementById("cs-p2-archetype");
    if (p2Arch) p2Arch.textContent = getFighterArchetypeLabel(p2Prof);
    this._renderCharSelectSkills(document.getElementById("cs-p2-skills"), p2Prof);

    // Explicit Match Confirmation Overlay when stage === "ready"
    const confirmPanel = document.getElementById("cs-confirm-panel");
    if (confirmPanel) {
      confirmPanel.classList.toggle("hidden", cs.stage !== "ready");
      const cp1 = document.getElementById("cs-confirm-p1-name");
      const cp2 = document.getElementById("cs-confirm-p2-name");
      const cm = document.getElementById("cs-confirm-stage-name");
      const st = CS_STAGES[cs.arenaIndex] || CS_STAGES[0];
      if (cp1) cp1.textContent = p1Prof.name;
      if (cp2) cp2.textContent = p2Prof.name;
      if (cm) cm.textContent = `ARENA: ${st.name} · ${cs.mode.toUpperCase()} (${String(cs.difficulty || "normal").toUpperCase()})`;
    }

    // Update Outfits + Bottom Sticky Action Bar Labels
    const focusWho = cs.stage === "p1" ? "p1" : "p2";
    const focusId = focusWho === "p1" ? cs.p1CharId : cs.p2CharId;
    const outfits = getFighterOutfits(focusId);
    const outIdx = (focusWho === "p1" ? cs.p1OutfitIdx : cs.p2OutfitIdx) % outfits.length;
    const outLbl = document.getElementById("cs-outfits-label");
    if (outLbl) outLbl.textContent = `OUTFIT (${outIdx + 1}/${outfits.length})`;

    const confirmLbl = document.getElementById("cs-confirm-label");
    if (confirmLbl) {
      confirmLbl.textContent =
        cs.stage === "p1"
          ? `CONFIRM P1: ${p1Short}`
          : cs.stage === "p2"
          ? `CONFIRM RIVAL: ${p2Short}`
          : "YES, START FIGHT!";
    }
    const backLbl = document.getElementById("cs-back-label");
    if (backLbl) {
      backLbl.textContent = cs.stage === "p1" ? "MENU" : cs.stage === "p2" ? "EDIT P1" : "EDIT RIVAL";
    }

    // Sync active tile cursors
    if (this.csRosterGrid) {
      this.csRosterGrid.querySelectorAll(".cs-tile").forEach((tile) => {
        const cid = tile.dataset.charId;
        const isP1 = !tile.classList.contains("is-locked") && cid === cs.p1CharId;
        const isP2 = !tile.classList.contains("is-locked") && cid === cs.p2CharId && (cs.stage === "p2" || cs.stage === "ready");
        const isEditingThis =
          !tile.classList.contains("is-locked") &&
          ((cs.stage === "p1" && cid === cs.p1CharId) || (cs.stage === "p2" && cid === cs.p2CharId));
        tile.classList.toggle("is-p1", isP1);
        tile.classList.toggle("is-p2", isP2);
        tile.classList.toggle("is-focused", isEditingThis);
        tile.setAttribute("aria-selected", isEditingThis ? "true" : "false");
        const c1 = tile.querySelector(".cs-tile-cursor.p1");
        const c2 = tile.querySelector(".cs-tile-cursor.p2");
        if (c1) c1.style.display = isP1 ? "" : "none";
        if (c2) c2.style.display = isP2 ? "" : "none";
      });
    }
  }

  _renderCharSelectStage() {
    const cs = this._charSelect;
    const st = CS_STAGES[cs.arenaIndex] || CS_STAGES[0];
    const img = document.getElementById("cs-stage-img");
    const nameEl = document.getElementById("cs-stage-name");
    const subEl = document.getElementById("cs-stage-sub");
    const dotsEl = document.getElementById("cs-stage-dots");
    if (img) img.src = st.thumb;
    if (nameEl) nameEl.textContent = st.name;
    if (subEl) subEl.textContent = `${st.sub} · MAP ${cs.arenaIndex + 1}/${CS_STAGES.length}`;
    if (dotsEl) {
      dotsEl.innerHTML = CS_STAGES.map((s, idx) =>
        `<button type="button" class="cs-stage-dot${idx === cs.arenaIndex ? " active" : ""}" data-stage-idx="${idx}" aria-label="${s.name}"></button>`
      ).join("");
      dotsEl.querySelectorAll("[data-stage-idx]").forEach((dot) => {
        dot.addEventListener("click", () => {
          cs.arenaIndex = Number(dot.dataset.stageIdx) || 0;
          this._renderCharSelectStage();
          this.cb.onPreviewStage?.(CS_STAGES[cs.arenaIndex].id);
        });
      });
    }
  }

  _renderCharSelectGrid() {
    if (!this.csRosterGrid) return;
    const cs = this._charSelect;
    const list = this._getCharSelectRosterList();
    this.csRosterGrid.innerHTML = "";

    list.forEach((item, idx) => {
      const numBadge = String(idx + 1).padStart(2, "0");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `cs-tile${item.locked ? " is-locked" : ""}`;
      btn.dataset.tileId = item.tileId;
      btn.dataset.charId = item.charId;
      btn.title = item.locked ? `${item.prof.name} (Locked)` : item.prof.name;

      const avProf = item.avatarProf || item.prof;
      const artHtml = avProf.portrait
        ? `<img src="${avProf.portrait}" alt="${item.prof.name}" loading="eager" />`
        : `<div class="cs-tile-avatar-wrap">${this._buildAvatarHtml(avProf)}</div>`;
      // Normalize SVG class inside tile
      const normArt = artHtml.replace("<svg ", '<svg class="cs-tile-avatar" ');
      const lockSvg = item.locked
        ? `<span class="cs-lock-overlay" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h1Zm2 0h6V7a3 3 0 0 0-6 0v3Z" fill="currentColor"/></svg></span>`
        : "";
      const displayName = item.locked
        ? "???"
        : item.prof.shortName === "HEIAN SUKUNA"
        ? "HEIAN"
        : item.prof.shortName || item.prof.name;
      btn.innerHTML = `
        <span class="cs-tile-num">${numBadge}</span>
        ${normArt}
        <span class="cs-tile-cursor p1" style="display:none;">P1</span>
        <span class="cs-tile-cursor p2" style="display:none;">P2</span>
        <span class="cs-tile-name">${displayName}</span>
        ${lockSvg}
      `;

      if (item.locked) {
        btn.addEventListener("click", () => {
          btn.classList.remove("shake");
          void btn.offsetWidth;
          btn.classList.add("shake");
        });
      } else {
        const accentCss = item.prof.theme?.primaryCss || "#38bdf8";
        btn.style.setProperty("--tile-accent", accentCss);
        btn.addEventListener("mouseenter", () => {
          if (!cs.active || cs.stage === "ready" || this._inputMode === "touch") return;
          if (cs.stage === "p1") {
            if (cs.p1CharId !== item.charId) cs.p1OutfitIdx = 0;
            cs.p1CharId = item.charId;
          } else {
            if (cs.p2CharId !== item.charId) cs.p2OutfitIdx = 0;
            cs.p2CharId = item.charId;
          }
          cs.hoveredCharId = item.charId;
          this._renderCharSelectHeaderAndCards();
          const who = cs.stage === "p1" ? "p1" : "p2";
          this.cb.onPreviewCharacter?.(this._getDualPreviewSpec(who, who === "p1" ? 0x06b6d4 : 0xef4444));
        });
        btn.addEventListener("click", () => {
          if (!cs.active) return;
          if (cs.stage === "ready") {
            cs.stage = "p2";
            cs.p2Confirmed = false;
          }
          const targetSlot = cs.stage === "p1" ? "p1" : "p2";
          if (targetSlot === "p1") {
            if (cs.p1CharId !== item.charId) cs.p1OutfitIdx = 0;
            cs.p1CharId = item.charId;
          } else {
            if (cs.p2CharId !== item.charId) cs.p2OutfitIdx = 0;
            cs.p2CharId = item.charId;
          }
          cs.hoveredCharId = item.charId;
          this._renderCharSelectHeaderAndCards();
          this.cb.onPreviewCharacter?.(this._getDualPreviewSpec(targetSlot, targetSlot === "p1" ? 0x06b6d4 : 0xef4444));
        });
      }
      this.csRosterGrid.appendChild(btn);
    });
  }

  _renderCharSelectAll(rebuildGrid = false) {
    if (rebuildGrid || !this.csRosterGrid?.children.length) {
      this._renderCharSelectGrid();
    }
    this._renderCharSelectHeaderAndCards();
    this._renderCharSelectStage();
  }

  setMpStatus(text, isError = false) {
    const el = document.getElementById("mp-status-line");
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("error", !!isError);
  }

  updateMultiplayerLobby(room, role, shareUrl = "") {
    const entryGrid = document.getElementById("mp-entry-grid");
    const lobbyBox = document.getElementById("mp-lobby-box");
    const codeEl = document.getElementById("mp-room-code");
    const urlEl = document.getElementById("mp-share-url");
    const p1Name = document.getElementById("mp-p1-name");
    const p1Char = document.getElementById("mp-p1-char");
    const p2Name = document.getElementById("mp-p2-name");
    const p2Char = document.getElementById("mp-p2-char");
    const startBtn = document.getElementById("btn-mp-start");

    if (!room) {
      entryGrid?.classList.remove("hidden");
      lobbyBox?.classList.add("hidden");
      return;
    }

    entryGrid?.classList.add("hidden");
    lobbyBox?.classList.remove("hidden");
    if (codeEl) codeEl.textContent = room.code;
    if (urlEl) urlEl.textContent = shareUrl || `${window.location.origin}/?room=${room.code}`;

    if (p1Name) p1Name.textContent = room.host?.name || "HOST";
    if (p1Char) p1Char.textContent = getCharacterProfile(room.host?.charId || "gojo").name;

    if (room.guest) {
      if (p2Name) p2Name.textContent = room.guest.name || "FRIEND";
      if (p2Char) p2Char.textContent = getCharacterProfile(room.guest.charId || "sukuna").name;
    } else {
      if (p2Name) p2Name.textContent = "Waiting for friend...";
      if (p2Char) p2Char.textContent = "NOT CONNECTED";
    }

    const picker = document.getElementById("multi-stage-picker");
    const roleBadge = document.getElementById("mp-stage-role-badge");
    const isHost = role === "host";
    const activeArena = room.arenaId || "shibuya_gate";
    if (roleBadge) {
      roleBadge.textContent = isHost ? "HOST SELECT" : "HOST STAGE";
    }
    if (picker) {
      picker.setAttribute("data-readonly", isHost ? "false" : "true");
      if (!picker.dataset.built) {
        picker.dataset.built = "1";
        picker.innerHTML = CS_STAGES.map(
          (a) =>
            `<button type="button" class="mp-stage-card${a.id === activeArena ? " active" : ""}" data-mp-arena="${a.id}" title="${a.name}">` +
            `<img src="${a.thumb}" alt="${a.name}" loading="lazy" /><span>${a.name}</span></button>`
        ).join("");
        picker.querySelectorAll("[data-mp-arena]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (picker.getAttribute("data-readonly") === "true") return;
            const chosenId = btn.dataset.mpArena;
            picker.querySelectorAll("[data-mp-arena]").forEach((b) =>
              b.classList.toggle("active", b.dataset.mpArena === chosenId)
            );
            clearTimeout(this._mpStageDebounce);
            this._mpStageDebounce = setTimeout(() => {
              this.cb.onMpSelectArena?.(chosenId);
            }, 120);
          });
        });
      } else {
        picker.querySelectorAll("[data-mp-arena]").forEach((btn) =>
          btn.classList.toggle("active", btn.dataset.mpArena === activeArena)
        );
      }
    }

    if (startBtn) {
      if (role === "host") {
        startBtn.style.display = "";
        const ready = !!room.guest;
        startBtn.disabled = !ready;
        startBtn.textContent = ready ? "START 1V1 DUEL!" : "WAITING FOR FRIEND...";
      } else {
        startBtn.style.display = "none";
      }
    }
  }

  clearPopups() {
    for (const p of this.popups) p.el?.remove();
    this.popups.length = 0;
    if (this.damageLayer) this.damageLayer.innerHTML = "";
    this.focusBannerTimer = 0;
    this.focusBanner?.classList.add("hidden");
    this.voidVignette?.classList.remove("active", "shrine");
    this.domainBanner?.classList.add("hidden");
    this.setCinematicUltState({ active: false, letterbox: false, hideHud: false });
    this.speedLinesTimer = 0;
    this.ultSpeedLines?.classList.remove("active");
  }

  showMenu() {
    this.input?.clearHolds?.();
    this.clearPopups();
    this.hideContinue?.();
    this.hideResult?.();
    this.charSelectScreen?.classList.add("hidden");
    this.renderLevelsGrid();
    this.switchMenuTab?.("home");
    this.mainMenu?.classList.remove("hidden");
    this.hudRoot?.classList.add("hidden");
  }

  hideMenu() {
    this.mainMenu?.classList.add("hidden");
    this.hudRoot?.classList.remove("hidden");
  }

  _renderKitOrbsInto(containerEl, charProf) {
    if (!containerEl || !charProf?.slots) return;
    const resTag = charProf.resourceConfig?.shortTag || (charProf.id === "toji" ? "FC" : "CE");
    const shortNames = {
      infinity: "INFINITY",
      blue: "BLUE",
      red: "RED",
      purple: "PURPLE",
      shrine_overdrive: "AWAKEN",
      dismantle: "DISMANTLE",
      cleave: "CLEAVE",
      fuga: "FUGA",
      heavenly_restriction: "RESTRICTION",
      isoh_nullify: "NULLIFY",
      fly_head_swarm: "SWARM",
      chain_miles: "CHAIN",
      thruster_dash: "THRUSTER",
      repulsor_blast: "REPULSOR",
      micro_missiles: "MISSILES",
      unibeam: "UNIBEAM",
      gear_second: "GEAR 2ND",
      gum_pistol: "PISTOL",
      red_hawk: "RED HAWK",
      jet_gatling: "GATLING",
      kaioken: "KAIOKEN",
      ki_barrage: "KI BLAST",
      dragon_fist: "DRAGON",
      kamehameha: "KAMEHA",
      kurama_cloak: "KURAMA",
      rasenshuriken: "SHURIKEN",
      clone_barrage: "CLONES",
      odama_rasengan: "RASENGAN",
    };
    const slots = [charProf.slots.slot1, charProf.slots.slot2, charProf.slots.slot3, charProf.slots.slot4];
    const ultIconKey = charProf.slots.domain?.ultIconType || "void";
    const ultIcon = DOMAIN_ICON_SVGS[ultIconKey] || DOMAIN_ICON_SVGS.void;
    const ultLbl = charProf.slots.domain?.ultShort || "ULTIMATE";
    containerEl.innerHTML = slots.map((sl) => `
      <div class="showcase-mini-orb ${sl.variantClass}" title="${sl.title} · ${sl.shortDesc} (${sl.ceCost} ${resTag})">
        <span class="mini-orb-circle"><svg viewBox="0 0 48 48">${ICON_SVG_PATHS[sl.iconType] || ICON_SVG_PATHS.bolt}</svg></span>
        <span class="mini-orb-lbl">${shortNames[sl.abilityId] || sl.title.split(" ")[0]}</span>
      </div>
    `).join("") + `
      <div class="showcase-mini-orb domain-preview" title="${charProf.slots.domain.title}">
        <span class="mini-orb-circle"><svg viewBox="0 0 48 48">${ultIcon}</svg></span>
        <span class="mini-orb-lbl">${ultLbl}</span>
      </div>
    `;
  }

  renderLevelsGrid() {
    const grid = document.getElementById("levels-grid");
    if (!grid) return;
    const prog = loadLevelProgress();
    const totalStars = ARCADE_LADDER.reduce((sum, l) => sum + (prog[l.id]?.cleared ? (prog[l.id].stars || 1) : 0), 0);
    const totalPill = document.getElementById("menu-stars-total");
    if (totalPill) totalPill.textContent = `★ ${totalStars} / ${ARCADE_LADDER.length * 3}`;

    const highestRung = getArcadeHighestUnlockedRung();
    const rungEl = document.getElementById("arcade-rung-text");
    if (rungEl) rungEl.textContent = `STAGE ${String(highestRung).padStart(2, "0")} / ${String(ARCADE_LADDER.length).padStart(2, "0")}`;
    const homeRung = document.getElementById("home-arcade-badge");
    if (homeRung) homeRung.textContent = `ARCADE RUNG ${highestRung} / ${ARCADE_LADDER.length}`;
    const unlockPill = document.getElementById("arcade-unlock-pill");
    if (unlockPill) {
      const bossUnlocked = isFighterUnlocked(UNLOCKABLE_FIGHTER_ID);
      unlockPill.textContent = bossUnlocked ? "SECRET BOSS: UNLOCKED ★" : "BEAT STAGE 8 TO UNLOCK SECRET BOSS";
      unlockPill.classList.toggle("unlocked", bossUnlocked);
    }

    grid.innerHTML = "";
    for (const lvl of ARCADE_LADDER) {
      const p = prog[lvl.id];
      const starsStr = p?.cleared ? "★".repeat(p.stars || 1) + "☆".repeat(3 - (p.stars || 1)) : "☆☆☆";
      const isNext = lvl.index === highestRung;
      const card = document.createElement("div");
      card.className = `level-card arcade-rung level-tier-${lvl.index} role-${lvl.stageRole || "standard"}${p?.cleared ? " cleared" : ""}${isNext ? " next-rung" : ""}`;
      card.innerHTML = `
        <div class="level-thumb-wrap">
          ${lvl.thumbnail ? `<img src="${lvl.thumbnail}" alt="${lvl.name}" loading="eager" />` : ""}
          <span class="level-thumb-num">${lvl.index}</span>
        </div>
        <div class="level-card-info">
          <div class="level-meta-row">
            <span class="level-stage-tag">${lvl.stageTag}</span>
            <span class="level-rank-tag">${lvl.rankLabel}</span>
            <span class="level-arena-tag">${lvl.arenaName}</span>
            ${p?.cleared ? `<span class="level-cleared-tag">CLEARED</span>` : isNext ? `<span class="level-next-tag">NEXT</span>` : ""}
            <span class="level-stars">${starsStr}</span>
          </div>
          <div class="level-title">${lvl.name}</div>
          <div class="level-telemetry-row">
            <span>BO${lvl.bestOf || 3} · HP <b>${lvl.enemyHp}</b></span>
            <span>AI <b>${lvl.aiDifficulty.replace("_", " ").toUpperCase()}</b></span>
            <span>${lvl.modifierBadge}</span>
          </div>
        </div>
        <button class="res-btn primary small">${isNext ? "FIGHT!" : "PLAY"}</button>
      `;
      card.querySelector("button").addEventListener("click", () => {
        this.cb.onPlayLevel?.(lvl);
      });
      grid.appendChild(card);
    }
  }

  _buildAvatarHtml(prof) {
    if (prof.portrait) {
      return `<img src="${prof.portrait}" alt="${prof.name}" loading="lazy" />`;
    }
    if (CHARACTER_AVATAR_SVGS[prof.id]) {
      return CHARACTER_AVATAR_SVGS[prof.id];
    }
    const initials = prof.shortName.slice(0, 2);
    return `<div class="proto-avatar" style="--pcol:${prof.theme.primaryCss};--scol:${prof.theme.secondaryCss}">${initials}</div>`;
  }

  renderCharacterGrid(selectedCharId, selectedOpponent) {
    const grid = document.getElementById("char-roster-grid");
    if (!grid) return;
    const list = getFightersByUniverse(this.activeUniverseFilter);
    grid.innerHTML = "";

    for (const prof of list) {
      const unlocked = isFighterUnlocked(prof.id);
      const isProto = prof.status === "prototype";
      const isSelected = selectedCharId === prof.id;
      const card = document.createElement("div");
      card.id = `pick-${prof.id}`;
      card.dataset.char = prof.id;
      card.className = `char-card universe-${prof.universe.toLowerCase()}${isSelected ? " selected" : ""}${!unlocked ? " locked" : ""}`;
      card.style.setProperty("--char-col", prof.theme.primaryCss);

      const statusBadge = !unlocked
        ? `<span class="status-pill locked">LOCKED · BEAT STAGE 8</span>`
        : isProto
        ? `<span class="status-pill proto">COMING SOON · PROXY</span>`
        : `<span class="status-pill ready">1000 HP</span>`;

      card.innerHTML = `
        <div class="char-card-top-badges">
          <span class="univ-pill univ-${prof.universe.toLowerCase()}">${prof.universe}</span>
          <span class="res-type-pill">${prof.resourceConfig?.shortTag || "CE"} · ${prof.resourceConfig?.label || "ENERGY"}</span>
          ${statusBadge}
        </div>
        <div class="char-card-hero">
          <div class="char-portrait-frame" style="border-color:${prof.theme.primaryCss}">${this._buildAvatarHtml(prof)}</div>
          <div class="char-card-head">
            <span class="char-badge" style="color:${prof.theme.primaryCss}">${prof.rank}</span>
            <h2>${prof.name}</h2>
            <p class="char-epithet">${prof.title}</p>
          </div>
        </div>
        <p class="char-style-desc">${!unlocked ? prof.unlockHint : prof.styleDesc}</p>
        <div class="char-stats">
          <div><span>POWER</span><div class="stat-track"><i style="width:${prof.stats.power}%;background:${prof.theme.primaryCss}"></i></div><b>${prof.stats.power}</b></div>
          <div><span>SPEED</span><div class="stat-track"><i style="width:${prof.stats.speed}%;background:${prof.theme.primaryCss}"></i></div><b>${prof.stats.speed}</b></div>
          <div><span>DEFENSE</span><div class="stat-track"><i style="width:${prof.stats.defense}%;background:${prof.theme.primaryCss}"></i></div><b>${prof.stats.defense}</b></div>
          <div><span>TECHNIQUE</span><div class="stat-track"><i style="width:${prof.stats.technique}%;background:${prof.theme.primaryCss}"></i></div><b>${prof.stats.technique}</b></div>
        </div>
        <div id="${prof.id}-kit-orbs" class="char-orb-row"></div>
      `;
      this._renderKitOrbsInto(card.querySelector(`#${prof.id}-kit-orbs`), prof);
      if (unlocked) {
        card.addEventListener("click", () => this.cb.onSelectCharacter?.(prof.id));
      }
      grid.appendChild(card);
    }

    // Populate Opponent Selector & Online Roster Pills cleanly from unlocked fighters
    const unlockedFighters = getAllFighters().filter((f) => isFighterUnlocked(f.id));
    const oppBar = document.getElementById("opp-btn-group");
    if (oppBar) {
      oppBar.innerHTML = `<button id="opp-auto" class="util-btn${selectedOpponent === "auto" ? " active" : ""}" data-opp="auto">AUTO</button>` +
        unlockedFighters.map((f) =>
          `<button id="opp-${f.id}" class="util-btn${selectedOpponent === f.id ? " active" : ""}" data-opp="${f.id}">${f.shortName}</button>`
        ).join("");
      oppBar.querySelectorAll("[data-opp]").forEach((btn) => {
        btn.addEventListener("click", () => this.cb.onSelectOpponent?.(btn.dataset.opp));
      });
    }

    const mpPills = document.getElementById("mp-char-pills");
    if (mpPills) {
      mpPills.innerHTML = `<span>Fighter:</span>` +
        unlockedFighters.map((f) =>
          `<button id="mp-char-${f.id}" class="util-btn${selectedCharId === f.id ? " active" : ""}" data-mp-char="${f.id}">${f.shortName}</button>`
        ).join("");
      mpPills.querySelectorAll("[data-mp-char]").forEach((btn) => {
        btn.addEventListener("click", () => this.cb.onSelectCharacter?.(btn.dataset.mpChar));
      });
    }
  }

  syncRosterMenuUI(selectedCharId, selectedOpponent) {
    this.lastRenderedChar = selectedCharId;
    this.lastRenderedOpp = selectedOpponent;
    const charProf = getCharacterProfile(selectedCharId);
    const activeCharEl = document.getElementById("menu-active-char");
    const activeOppEl = document.getElementById("menu-active-opp");
    if (activeCharEl) activeCharEl.textContent = charProf.name;
    if (activeOppEl) {
      const defRivalProf = getCharacterProfile(getRivalCharacterId(selectedCharId));
      activeOppEl.textContent = selectedOpponent === "auto"
        ? `AUTO (${defRivalProf.shortName})`
        : getCharacterProfile(selectedOpponent).name;
    }

    this.renderCharacterGrid(selectedCharId, selectedOpponent);
    this.renderLevelsGrid();

    const scCard = document.getElementById("menu-showcase-card");
    if (scCard) {
      const isSukuna = charProf.id === "sukuna" || charProf.id === UNLOCKABLE_FIGHTER_ID;
      const isToji = charProf.id === "toji";
      scCard.classList.toggle("theme-sukuna", isSukuna);
      scCard.classList.toggle("theme-toji", isToji);
      scCard.style.borderColor = `${charProf.theme.primaryCss}88`;
      const gEl = document.getElementById("showcase-grade");
      const nEl = document.getElementById("showcase-name");
      const sEl = document.getElementById("showcase-style");
      const dEl = document.getElementById("showcase-domain-badge");
      const kEl = document.getElementById("showcase-kit-orbs");
      if (gEl) {
        gEl.textContent = `${charProf.universe} · ${charProf.rank}`;
        gEl.style.color = charProf.theme.primaryCss;
      }
      if (nEl) nEl.textContent = charProf.name;
      if (sEl) sEl.textContent = `${charProf.title} · ${charProf.resourceConfig?.label || "CE"}`;
      if (dEl) dEl.textContent = charProf.slots.domain.title.replace("DOMAIN EXPANSION: ", "").replace("ULTIMATE: ", "");
      this._renderKitOrbsInto(kEl, charProf);
    }
  }

  applySettingsUI(s) {
    const setSlider = (id, lblId, val) => {
      const el = document.getElementById(id);
      const lbl = document.getElementById(lblId);
      const pct = Math.round((val ?? 1) * 100);
      if (el) el.value = String(pct);
      if (lbl) lbl.textContent = `${pct}%`;
    };
    setSlider("set-vol-master", "lbl-vol-master", s.masterVolume);
    setSlider("set-vol-sfx", "lbl-vol-sfx", s.sfxVolume);
    setSlider("set-vol-voice", "lbl-vol-voice", s.voiceVolume);
    setSlider("set-hud-scale", "lbl-hud-scale", s.hudScale ?? 1.0);
    setSlider("set-hud-opacity", "lbl-hud-opacity", s.hudOpacity ?? 0.9);

    const setCheck = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.checked = !!v;
    };
    setCheck("set-mute", s.muted);
    setCheck("set-hud-joystick", s.hudShowJoystick !== false);
    setCheck("set-hud-controls", s.hudShowControls);
    setCheck("set-hud-popups", s.hudShowDamagePopups);
    setCheck("set-hud-combo", s.hudShowCombo);
    setCheck("set-hud-banners", s.hudShowBanners);
    setCheck("set-hud-compact", s.hudCompactTop);
    setCheck("set-cam-shake", s.cameraShake);
    const camAnimOn = s.cinematicUltCamera !== false;
    const camAnimBtn = document.getElementById("btn-toggle-cam-anim");
    if (camAnimBtn) {
      camAnimBtn.dataset.enabled = camAnimOn ? "true" : "false";
      camAnimBtn.classList.toggle("active", camAnimOn);
      camAnimBtn.setAttribute("aria-pressed", camAnimOn ? "true" : "false");
      camAnimBtn.textContent = camAnimOn ? "ON · ENABLED" : "OFF · DISABLED";
    }
    const camAnimBadge = document.getElementById("lbl-cam-anim-badge");
    if (camAnimBadge) {
      camAnimBadge.textContent = camAnimOn ? "FPV & FOCUS ON" : "STANDARD 3RD PERSON";
    }
    setCheck("set-adaptive-gameplay", s.adaptiveGameplay !== false);
    const fpsOn = s.showFpsMeter === true;
    setCheck("set-show-fps", fpsOn);
    if (this.btnPauseFps) {
      this.btnPauseFps.textContent = fpsOn ? "SHOW FPS COUNTER: ON" : "SHOW FPS COUNTER: OFF";
      this.btnPauseFps.classList.toggle("active", fpsOn);
    }

    const gfxSel = document.getElementById("set-gfx-quality");
    const activeQ = s.graphicsQuality || "auto";
    if (gfxSel) gfxSel.value = activeQ;
    const vsDiffSel = document.getElementById("set-versus-diff");
    if (vsDiffSel) vsDiffSel.value = s.versusDifficulty || "normal";
    document.querySelectorAll("[data-gfx-btn]").forEach((b) => {
      b.classList.toggle("active", b.dataset.gfxBtn === activeQ);
    });
    const fpsTarget = Number(s.targetFps ?? 60);
    document.querySelectorAll("[data-fps-btn]").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.fpsBtn) === fpsTarget);
    });
    if (this.perfPill) {
      this.perfPill.style.display = fpsOn ? "" : "none";
    }

    this.popupsEnabled = s.hudShowDamagePopups !== false;
    this.hudRoot?.style.setProperty("--user-hud-scale", String(Math.max(0.8, Math.min(1.2, Number(s.hudScale ?? 1.0)))));
    this.hudRoot?.style.setProperty("--hud-btn-opacity", String(Math.max(0.5, Math.min(1.0, Number(s.hudOpacity ?? 0.9)))));
    this.hudRoot?.classList.toggle("hud-hide-joystick", s.hudShowJoystick === false);
    this.hudRoot?.classList.toggle("hud-hide-controls", !s.hudShowControls);
    this.hudRoot?.classList.toggle("hud-hide-combo", !s.hudShowCombo);
    this.hudRoot?.classList.toggle("hud-hide-banners", !s.hudShowBanners);
    this.hudRoot?.classList.toggle("hud-compact", !!s.hudCompactTop);
    this._syncMuteBtn(!!s.muted);
  }

  syncFullscreenUI(isFs) {
    if (this.btnFullscreen) {
      this.btnFullscreen.textContent = isFs ? "⛶ EXIT" : "⛶ FULL";
      this.btnFullscreen.classList.toggle("active", !!isFs);
    }
    if (this.btnMenuFullscreen) {
      this.btnMenuFullscreen.textContent = isFs ? "⛶ EXIT" : "⛶ FULL";
      this.btnMenuFullscreen.classList.toggle("active", !!isFs);
    }
  }

  _syncMuteBtn(muted) {
    if (!this.btnAudio) return;
    this.btnAudio.textContent = muted ? "AUDIO OFF" : "AUDIO ON";
    this.btnAudio.classList.toggle("muted", muted);
  }

  openIngameSettings(expandSettings = false) {
    this.cb.onPauseToggle?.(true);
    const settingsPanel = document.getElementById("panel-settings");
    if (settingsPanel && this.ingameSettingsBody) {
      // Clone live controls cleanly by moving panel inside modal while open
      this._origSettingsParent = settingsPanel.parentElement;
      this.ingameSettingsBody.appendChild(settingsPanel);
      settingsPanel.classList.add("active");
      this.ingameSettingsBody.classList.toggle("hidden", !expandSettings);
      if (this.btnPauseToggleSettings) {
        this.btnPauseToggleSettings.setAttribute("aria-expanded", String(!!expandSettings));
        this.btnPauseToggleSettings.textContent = expandSettings ? "SETTINGS ▴" : "SETTINGS ▾";
      }
    }
    if (this.pauseSubtitle) {
      this.pauseSubtitle.textContent = this._currentMatchLabel || "ARENA MATCH";
    }
    this.settingsModal?.classList.remove("hidden");
  }

  closeIngameSettings() {
    this.ingameSettingsBody?.classList.add("hidden");
    const settingsPanel = document.getElementById("panel-settings");
    if (settingsPanel && this._origSettingsParent) {
      this._origSettingsParent.appendChild(settingsPanel);
      const settingsTabActive = document.getElementById("tab-settings")?.classList.contains("active");
      settingsPanel.classList.toggle("active", !!settingsTabActive);
    }
    this.settingsModal?.classList.add("hidden");
    this.cb.onPauseToggle?.(false);
  }

  syncCharacterTheme(player, enemy) {
    this._hudCache = {};
    if (this.abInfinity) this.abInfinity.__lastSyncKey = null;
    if (this.abBlue) this.abBlue.__lastSyncKey = null;
    if (this.abRed) this.abRed.__lastSyncKey = null;
    if (this.abPurple) this.abPurple.__lastSyncKey = null;
    const pProf = getCharacterProfile(player?.characterId || "gojo");
    const eProf = getCharacterProfile(enemy?.characterId || "sukuna");

    if (this.pName) this.pName.textContent = pProf.name;
    if (this.pRank) this.pRank.textContent = `${pProf.universe} · ${pProf.rank}`;
    if (this.eName) this.eName.textContent = eProf.name;
    if (this.eRank) this.eRank.textContent = `${eProf.universe} · ${eProf.rank}`;

    const isSukuna = pProf.id === "sukuna" || pProf.id === UNLOCKABLE_FIGHTER_ID;
    const isToji = pProf.id === "toji";
    this.pCard?.classList.toggle("theme-sukuna", isSukuna);
    this.pCard?.classList.toggle("theme-toji", isToji);
    this.pCard?.style.setProperty("--panel-accent", pProf.theme.primaryCss);
    this.pPortrait?.classList.toggle("theme-sukuna", isSukuna);
    this.pPortrait?.classList.toggle("theme-toji", isToji);
    this.eCard?.classList.toggle("theme-gojo", eProf.id === "gojo");
    this.eCard?.classList.toggle("theme-toji", eProf.id === "toji");
    this.eCard?.style.setProperty("--panel-accent", eProf.theme.primaryCss);
    this.ePortrait?.classList.toggle("theme-gojo", eProf.id === "gojo");
    this.ePortrait?.classList.toggle("theme-toji", eProf.id === "toji");

    if (this.pPortrait) {
      this.pPortrait.style.borderColor = "#f59e0b";
      this.pPortrait.innerHTML = pProf.portrait
        ? `<img id="p-portrait-img" src="${pProf.portrait}" alt="${pProf.name}" />`
        : (CHARACTER_AVATAR_SVGS[pProf.id] || `<div class="proto-avatar" style="--pcol:${pProf.theme.primaryCss};--scol:${pProf.theme.secondaryCss}">${pProf.shortName.slice(0, 2)}</div>`);
    }
    if (this.ePortrait) {
      this.ePortrait.style.borderColor = "#ef4444";
      this.ePortrait.innerHTML = eProf.portrait
        ? `<img id="e-portrait-img" src="${eProf.portrait}" alt="${eProf.name}" />`
        : (CHARACTER_AVATAR_SVGS[eProf.id] || `<div class="proto-avatar" style="--pcol:${eProf.theme.primaryCss};--scol:${eProf.theme.secondaryCss}">${eProf.shortName.slice(0, 2)}</div>`);
    }

    if (this.pResTitle) {
      this.pResTitle.textContent = pProf.resourceConfig?.hudLabel || pProf.resourceConfig?.label || "CURSED ENERGY";
      this.pResTitle.style.color = pProf.resourceConfig?.colorCss || "#f59e0b";
    }
    if (this.eResTitle) {
      this.eResTitle.textContent = eProf.resourceConfig?.hudLabel || eProf.resourceConfig?.label || "CURSED ENERGY";
      this.eResTitle.style.color = eProf.resourceConfig?.colorCss || "#06b6d4";
    }
    if (this.pCeFill && pProf.resourceConfig?.barGradient) {
      this.pCeFill.style.background = pProf.resourceConfig.barGradient;
    }
    if (this.eCeFill && eProf.resourceConfig?.barGradient) {
      this.eCeFill.style.background = eProf.resourceConfig.barGradient;
    }

    // Toggle blindfold button visibility (Gojo-only cosmetic/lore toggle inside Pause Modal)
    if (this.btnEyes) {
      this.btnEyes.style.display = pProf.id === "gojo" ? "" : "none";
    }

    // Update bottom combat button labels to match character style cleanly
    const isKratos = pProf.id === "kratos";
    const kEl = document.getElementById("lbl-kick-btn");
    const pEl = document.getElementById("lbl-punch-btn");
    if (pEl) pEl.textContent = isToji ? "SLASH" : isSukuna ? "CLAW" : isKratos ? "CLEAVE" : "PUNCH";
    if (kEl) kEl.textContent = isToji ? "IMPALE" : isSukuna ? "CLEAVE" : "KICK";

    // Update the 4 Circular Skill Orbs & Ultimate Emblem dynamically to reflect Player Character's exact kit!
    const allCardVariants = [
      "card-inf", "card-blue", "card-red", "card-purple",
      "card-overdrive", "card-dismantle", "card-cleave", "card-fuga",
      "card-hr-buff", "card-isoh", "card-flyhead", "card-chain",
    ];
    const slotsMap = [
      [this.abInfinity, pProf.slots.slot1],
      [this.abBlue, pProf.slots.slot2],
      [this.abRed, pProf.slots.slot3],
      [this.abPurple, pProf.slots.slot4],
    ];
    const resTag = pProf.resourceConfig?.shortTag || "CE";
    for (const [btn, slot] of slotsMap) {
      if (!btn || !slot) continue;
      btn.classList.remove(...allCardVariants);
      btn.classList.add(slot.variantClass);
      const tEl = btn.querySelector(".ab-title");
      const dEl = btn.querySelector(".ab-desc-text");
      const iconEl = btn.querySelector(".ab-icon");
      if (tEl) tEl.textContent = slot.title;
      if (dEl) dEl.textContent = slot.shortDesc;
      if (iconEl) iconEl.innerHTML = ICON_SVG_PATHS[slot.iconType] || ICON_SVG_PATHS.bolt;
      btn.title = `${slot.title} · ${slot.shortDesc} (${slot.ceCost} ${resTag})`;
      btn.dataset.abilityId = slot.abilityId;
    }

    if (this.domMainTitle) this.domMainTitle.textContent = pProf.slots.domain.title;
    if (this.abDomain) this.abDomain.title = pProf.slots.domain.title;
    if (this.domEmblemSvg) {
      const uKey = pProf.slots.domain.ultIconType || (isToji ? "fury" : isSukuna ? "shrine" : "void");
      this.domEmblemSvg.innerHTML = DOMAIN_ICON_SVGS[uKey] || DOMAIN_ICON_SVGS.void;
    }
    this.abDomain?.classList.toggle("domain-shrine", isSukuna);
    this.abDomain?.classList.toggle("domain-fury", isToji);
  }

  openVoiceModal() {
    this.renderVoiceList();
    this.voiceModal?.classList.remove("hidden");
  }

  closeVoiceModal() {
    this.voiceModal?.classList.add("hidden");
  }

  renderVoiceList() {
    if (!this.voiceList || !this.cb.getAudioManager) return;
    const audio = this.cb.getAudioManager();
    this.voiceList.innerHTML = "";

    for (const slot of VOICE_SLOTS) {
      const status = audio.getVoiceStatus(slot.key);
      const row = document.createElement("div");
      row.className = "voice-row";

      const info = document.createElement("div");
      info.className = "voice-info";
      const title = document.createElement("div");
      title.className = "voice-title";
      title.textContent = `${slot.label} — "${slot.subtitle}"`;
      const fileEl = document.createElement("div");
      fileEl.className = status ? "voice-file loaded" : "voice-file";
      fileEl.textContent = status ? `Loaded: ${status.sourceName}` : "Not loaded (silent until authentic clip provided)";
      info.append(title, fileEl);

      const actions = document.createElement("div");
      actions.className = "voice-actions";
      const fileInput = document.createElement("input");
      fileInput.type = "file";
      fileInput.accept = "audio/*";
      fileInput.style.display = "none";
      fileInput.addEventListener("change", async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        await audio.setCustomVoiceFile(slot.key, f);
        this.renderVoiceList();
      });

      const pickBtn = document.createElement("button");
      pickBtn.className = "voice-btn";
      pickBtn.textContent = status ? "REPLACE" : "LOAD CLIP";
      pickBtn.addEventListener("click", () => fileInput.click());
      actions.append(fileInput, pickBtn);

      if (status) {
        const testBtn = document.createElement("button");
        testBtn.className = "voice-btn";
        testBtn.textContent = "TEST";
        testBtn.addEventListener("click", () => audio.previewVoice(slot.key));
        const delBtn = document.createElement("button");
        delBtn.className = "voice-btn clear";
        delBtn.textContent = "CLEAR";
        delBtn.addEventListener("click", async () => {
          await audio.removeCustomVoice(slot.key);
          this.renderVoiceList();
        });
        actions.append(testBtn, delBtn);
      }
      row.append(info, actions);
      this.voiceList.appendChild(row);
    }
  }

  openKeyModal() {
    this.renderKeyList();
    this.keyModal.classList.remove("hidden");
  }

  closeKeyModal() {
    this.input.cancelListening();
    this.keyModal.classList.add("hidden");
  }

  renderKeyList() {
    this.keyList.innerHTML = "";
    for (const action of Object.keys(DEFAULT_KEYBINDS)) {
      const row = document.createElement("div");
      row.className = "keybind-row";
      const lbl = document.createElement("span");
      lbl.textContent = BIND_LABELS[action] || action;
      const btn = document.createElement("button");
      btn.className = "keybind-chip";
      btn.textContent = formatKeyCode(this.input.binds[action]);
      btn.addEventListener("click", () => {
        btn.textContent = "PRESS KEY...";
        btn.classList.add("listening");
        this.input.startListeningForBind(action, () => {
          this.renderKeyList();
          this.refreshKeyLabels();
        });
      });
      row.append(lbl, btn);
      this.keyList.appendChild(row);
    }
  }

  refreshKeyLabels() {
    const map = [
      [".k-punch", "punch"],
      [".k-kick", "kick"],
      [".k-block", "block"],
      [".k-dodge", "dodge"],
      [".k-jump", "jump"],
      [".k-dash", "dash"],
      [".k-domain", "domain"],
    ];
    for (const [sel, act] of map) {
      const el = document.querySelector(sel);
      if (el) el.textContent = formatKeyCode(this.input.binds[act]);
    }
    const skillSlotKeys = [
      [".k-inf", "abilityInfinity", "KeyF", "1"],
      [".k-blue", "abilityBlue", "KeyE", "2"],
      [".k-red", "abilityRed", "KeyR", "3"],
      [".k-purple", "abilityPurple", "KeyT", "4"],
    ];
    for (const [sel, act, defCode, digitLbl] of skillSlotKeys) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const bound = this.input.binds[act];
      el.textContent = bound === defCode ? digitLbl : formatKeyCode(bound);
    }
  }

  setPracticeModeUI(isPractice, levelSpec = null, customLabel = null) {
    if (customLabel) {
      if (this.modeBtn) {
        this.modeBtn.textContent = "MODE: ONLINE 1V1";
        this.modeBtn.disabled = true;
      }
      if (this.eCard) this.eCard.style.opacity = "1";
      this.trainingQuickBar?.classList.add("hidden");
      this.trainingTelCard?.classList.add("hidden");
      this.pauseTrainingSection?.classList.add("hidden");
      this._currentMatchLabel = customLabel;
      if (this.modeBadge) this.modeBadge.textContent = customLabel;
      return;
    }
    if (this.modeBtn) {
      this.modeBtn.disabled = false;
      this.modeBtn.textContent = isPractice ? "MODE: TRAINING" : "MODE: ARCADE";
    }
    if (this.eCard) this.eCard.style.opacity = "1";
    this.trainingQuickBar?.classList.toggle("hidden", !isPractice);
    this.pauseTrainingSection?.classList.toggle("hidden", !isPractice);
    if (!isPractice) {
      this.trainingTelCard?.classList.add("hidden");
    }
    this._currentMatchLabel = isPractice
      ? "FREE TRAINING"
      : levelSpec
      ? `${levelSpec.arenaName || levelSpec.stageTag}`
      : "TWILIGHT COURTYARD";
    if (this.modeBadge) this.modeBadge.textContent = this._currentMatchLabel;
  }

  syncTrainingLabUI(cfg = null) {
    if (!cfg) return;
    const dummyLbl = cfg.dummyMode === "AUTO_GUARD" ? "AUTO GUARD" : cfg.dummyMode === "COUNTER_ON_HIT" ? "COUNTER" : "PASSIVE";
    const meterLbl = cfg.meterMode === "AUTO_MAX_CE_ULT" ? "AUTO MAX" : "NORMAL";
    if (this.btnTrDummy) this.btnTrDummy.textContent = `DUMMY: ${dummyLbl}`;
    if (this.btnPtrDummy) this.btnPtrDummy.textContent = `DUMMY: ${dummyLbl}`;
    if (this.btnTrMeter) this.btnTrMeter.textContent = `METER: ${meterLbl}`;
    if (this.btnPtrMeter) this.btnPtrMeter.textContent = `METER: ${meterLbl}`;
    if (this.btnPtrTelemetry) {
      this.btnPtrTelemetry.textContent = `TELEMETRY: ${cfg.telemetryEnabled ? "ON" : "OFF"}`;
      this.btnPtrTelemetry.classList.toggle("active", !!cfg.telemetryEnabled);
    }
    const isPractice = this.modeBtn?.textContent === "MODE: TRAINING";
    this.trainingTelCard?.classList.toggle("hidden", !(isPractice && cfg.telemetryEnabled));
  }

  recordTrainingTelemetry(data = {}) {
    if (!this.trTelEvent || !this.trTelDmg || !this.trTelGuard || !this.trTelAdv) return;
    const kind = data.kind || "HIT";
    const cancelSuffix = data.cancelTag ? ` · ${data.cancelTag}` : "";
    const lethalTag = data.isLethal ? " · LETHAL" : "";
    this.trTelEvent.setAttribute("data-tel-kind", kind);
    this.trTelEvent.textContent = `${data.moveLabel || "MOVE"} · ${kind}${cancelSuffix}`;
    this.trTelAdv.textContent = `ADV ${data.frameAdv >= 0 ? `+${data.frameAdv}` : data.frameAdv}f`;
    this.trTelDmg.textContent = `DMG ${data.damage || 0} | COMBO ${data.comboDamage || 0} (${data.comboHits || 0}x · ${data.comboScalePct ?? 100}%)${lethalTag}`;
    if (data.guardBefore !== null && data.guardAfter !== null) {
      const delta = data.guardAfter - data.guardBefore;
      this.trTelGuard.textContent = `GUARD ${delta >= 0 ? delta : delta} -> ${data.guardAfter}% (${data.guardState || "CYAN"})`;
    } else {
      this.trTelGuard.textContent = kind === "DASH_CANCEL" ? "RECOVERY CANCELLED (-10 CE)" : `EVENT: ${kind}`;
    }
  }

  showSpecialFocusBanner(title, casterName, colorCss = "#4be5ff", duration = 1.0) {
    if (!this.focusBanner) return;
    this.focusCaster.textContent = casterName;
    this.focusTitle.textContent = title;
    this.focusTitle.style.color = colorCss;
    this.focusBanner.style.borderColor = colorCss;
    this.focusBanner.style.boxShadow = `0 0 28px ${colorCss}88`;
    this.focusBanner.classList.remove("hidden");
    this.focusBannerTimer = duration;
  }

  spawnWorldPopup(camera, worldPos, text, variant = "light") {
    if (!this.popupsEnabled) return;
    while (this.popups.length >= this.maxPopupCount) {
      const oldest = this.popups.shift();
      oldest?.el?.remove();
    }
    const el = document.createElement("div");
    el.className = `dmg-popup variant-${variant}`;
    el.textContent = text;
    this.damageLayer.appendChild(el);
    this.popups.push({
      el,
      pos: worldPos.clone(),
      age: 0,
      duration: variant === "callout" ? 0.95 : 0.72,
      camera,
    });
  }

  triggerScreenFlash(color = "rgba(180, 90, 255, 0.45)", duration = 0.22) {
    this.screenFlash.style.background = color;
    this.screenFlash.style.opacity = "1";
    this.flashTimer = duration;
  }

  setCinematicUltState({ active = false, letterbox = false, hideHud = false } = {}) {
    this.hudRoot?.classList.toggle("hud-cinematic-hide", !!(active && hideHud));
    this.ultLetterboxTop?.classList.toggle("active", !!(active && letterbox));
    this.ultLetterboxBottom?.classList.toggle("active", !!(active && letterbox));
  }

  triggerCinematicImpactOverlay(flashColor = "rgba(255, 64, 98, 0.48)", duration = 0.30) {
    this.triggerScreenFlash(flashColor, duration);
    if (this.ultSpeedLines) {
      this.ultSpeedLines.classList.add("active");
      this.speedLinesTimer = duration;
    }
  }

  showCountdown(text, visible = true) {
    if (!visible) {
      this.countdownOverlay.classList.add("hidden");
      return;
    }
    this.countdownText.textContent = text;
    this.countdownOverlay.classList.remove("hidden");
  }

  showContinue(secondsRemaining = 10, currentLevel = null) {
    if (!this.continueOverlay) return;
    if (this.continueStageLabel) {
      this.continueStageLabel.textContent = currentLevel ? `${currentLevel.stageTag} · ${currentLevel.name}` : "ARCADE LADDER";
    }
    this.updateContinueTimer(secondsRemaining);
    this.continueOverlay.classList.remove("hidden");
  }

  updateContinueTimer(secondsRemaining) {
    if (this.continueCountEl) {
      this.continueCountEl.textContent = String(Math.max(0, Math.ceil(secondsRemaining)));
    }
  }

  hideContinue() {
    this.continueOverlay?.classList.add("hidden");
  }

  showResult(won, stats, charId = "gojo", currentLevel = null, isOnline = false, isHost = true) {
    const prof = getCharacterProfile(charId);
    const isFinalClear = !!(won && currentLevel?.rewardUnlockFighter);
    this.resultTitle.textContent = isFinalClear ? "ARCADE CHAMPION!" : won ? "VICTORY" : "DEFEAT";
    this.resultTitle.className = `result-title ${won ? "win" : "loss"}`;
    this.resultSub.textContent = won
      ? prof.theme.victoryQuote
      : "Your guard broke. Adapt, time parries, and unleash your Ultimate!";
    if (this.resultUnlockBanner) {
      this.resultUnlockBanner.classList.toggle("hidden", !isFinalClear);
      if (isFinalClear) {
        const unlockedProf = getCharacterProfile(currentLevel.rewardUnlockFighter);
        this.resultUnlockBanner.textContent = `SECRET FIGHTER UNLOCKED: ${unlockedProf.name}!`;
      }
    }
    this.resultStats.innerHTML = `
      <div><span>Mode</span><b>${isOnline ? "ONLINE 1V1 VS FRIEND" : currentLevel ? currentLevel.name : "Versus CPU (Best of 3)"}</b></div>
      <div><span>Damage Dealt</span><b>${stats.damageDealt}</b></div>
      <div><span>Max Combo</span><b>${stats.maxCombo} HITS</b></div>
      <div><span>Perfect Parries / Dodges</span><b>${stats.perfectCount}</b></div>
      <div><span>Abilities &amp; Ultimates</span><b>${stats.abilitiesUsed}</b></div>
    `;
    const rematchBtn = document.getElementById("res-btn-rematch");
    if (rematchBtn) {
      rematchBtn.style.display = isOnline && !isHost ? "none" : "";
      rematchBtn.textContent = isOnline ? "REMATCH FRIEND" : "REMATCH";
    }
    const nextBtn = document.getElementById("res-btn-next-level");
    if (nextBtn) {
      const hasNext = !isOnline && won && currentLevel && currentLevel.index < ARCADE_LADDER.length;
      nextBtn.style.display = hasNext ? "" : "none";
      if (hasNext) nextBtn.textContent = `NEXT STAGE (${currentLevel.index + 1}/${ARCADE_LADDER.length}) ▶`;
    }
    this.resultOverlay.classList.remove("hidden");
  }

  hideResult() {
    this.resultOverlay.classList.add("hidden");
  }

  _syncRoundPips(container, wins = 0, needed = 2, show = true) {
    if (!container) return;
    const pips = container.querySelectorAll(".round-pip");
    pips.forEach((pip, i) => {
      pip.style.display = show && i < needed ? "" : "none";
      pip.classList.toggle("won", i < wins);
    });
  }

  _classifyGuardBand(guardVal, maxGuard, crushCooldown) {
    const maxG = Math.max(1, maxGuard || 100);
    const pct = Math.max(0, Math.min(100, (guardVal / maxG) * 100));
    if (crushCooldown > 0 || pct <= 0) return { state: "crush", pulseLow: false, pct: 0 };
    if (pct <= 24) return { state: "danger", pulseLow: false, pct };
    if (pct <= 50) return { state: "low", pulseLow: pct <= 35, pct };
    return { state: "ok", pulseLow: false, pct };
  }

  _syncFighterGuardMeter(fighter, prefix, els) {
    const hc = this._hudCache || (this._hudCache = {});
    const maxG = Math.max(1, fighter?.maxGuard || 100);
    const rawG = typeof fighter?.guardIntegrity === "number" ? fighter.guardIntegrity : maxG;
    const rawTrail = typeof fighter?.guardTrail === "number" ? fighter.guardTrail : rawG;
    const crushCd = fighter?.guardCrushCooldown || 0;
    const { state, pulseLow } = this._classifyGuardBand(rawG, maxG, crushCd);

    const guardQ = Math.round(Math.max(0, Math.min(1, rawG / maxG)) * 200) / 200;
    const trailQ = Math.round(Math.max(0, Math.min(1, rawTrail / maxG)) * 200) / 200;
    const displayNum = state === "crush" ? "BREAK" : String(Math.round(Math.max(0, Math.min(maxG, rawG))));

    const kQ = `${prefix}GuardQ`;
    const kTQ = `${prefix}GuardTrailQ`;
    const kState = `${prefix}GuardState`;
    const kPulse = `${prefix}GuardPulse`;
    const kNum = `${prefix}GuardNum`;

    if (hc[kQ] !== guardQ && els.fill) {
      hc[kQ] = guardQ;
      els.fill.style.transform = `scaleX(${crushCd > 0 ? 1 : guardQ})`;
    }
    if (hc[kTQ] !== trailQ && els.trail) {
      hc[kTQ] = trailQ;
      els.trail.style.transform = `scaleX(${Math.max(guardQ, trailQ)})`;
    }
    if (hc[kNum] !== displayNum && els.val) {
      hc[kNum] = displayNum;
      els.val.textContent = displayNum;
    }
    if (hc[kPulse] !== pulseLow && els.row) {
      hc[kPulse] = pulseLow;
      els.row.classList.toggle("pulse-low", pulseLow);
    }
    if (hc[kState] !== state) {
      hc[kState] = state;
      if (els.row) els.row.setAttribute("data-guard-state", state);
      if (els.card) els.card.classList.toggle("guard-crush-flash", state === "crush");
      if (els.blockBtn) {
        els.blockBtn.style.borderColor =
          state === "crush" ? "#ff4d2e" : state === "danger" ? "#ef4444" : state === "low" ? "#f59e0b" : "";
        els.blockBtn.style.boxShadow =
          state === "crush"
            ? "0 0 14px rgba(255, 77, 46, 0.75)"
            : state === "danger"
            ? "0 0 12px rgba(239, 68, 68, 0.68)"
            : state === "low"
            ? "0 0 10px rgba(245, 158, 11, 0.55)"
            : "";
      }
    }
    return state;
  }

  update(dt, state) {
    const {
      player,
      enemy,
      aiController,
      comboInfo,
      domainSystem,
      netDomainState = null,
      enemyStateOverride = null,
      roundTimer,
      bestOf = 1,
      roundNumber = 1,
      p1Rounds = 0,
      p2Rounds = 0,
      lockOn,
      isPractice,
    } = state;

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      if (this.flashTimer === 0) this.screenFlash.style.opacity = "0";
    }

    if (this.speedLinesTimer > 0) {
      this.speedLinesTimer = Math.max(0, this.speedLinesTimer - dt);
      if (this.speedLinesTimer === 0) this.ultSpeedLines?.classList.remove("active");
    }

    if (this.focusBannerTimer > 0) {
      this.focusBannerTimer = Math.max(0, this.focusBannerTimer - dt);
      if (this.focusBannerTimer === 0) this.focusBanner?.classList.add("hidden");
    }

    const hc = this._hudCache;
    const domStateStr = netDomainState ? netDomainState.state : domainSystem.state;
    const domIdStr = netDomainState ? netDomainState.id : domainSystem.activeDomain?.id;
    const domRemRatio = netDomainState ? (netDomainState.remRatio || 0) : domainSystem.getRemainingRatio();

    const domActive = domStateStr === "intro" || domStateStr === "active" || domStateStr === "outro";
    const isShrine = domIdStr === "malevolent_shrine";
    if (hc.isShrine !== isShrine) {
      hc.isShrine = isShrine;
      this.voidVignette.classList.toggle("shrine", isShrine);
    }
    if (hc.domActive !== domActive) {
      hc.domActive = domActive;
      this.voidVignette.classList.toggle("active", domActive);
    }
    const blindActive = !!(player.flyHeadBlindTimer > 0);
    if (hc.blindActive !== blindActive) {
      hc.blindActive = blindActive;
      this.flyheadVignette?.classList.toggle("active", blindActive);
    }

    const domActiveBanner = domStateStr === "active";
    if (hc.domActiveBanner !== domActiveBanner || (domActiveBanner && hc.domBannerShrine !== isShrine)) {
      hc.domActiveBanner = domActiveBanner;
      hc.domBannerShrine = isShrine;
      this.domainBanner.classList.toggle("hidden", !domActiveBanner);
      if (domActiveBanner) {
        this.domainBanner.classList.toggle("shrine", isShrine);
      }
    }
    if (domActiveBanner) {
      const domSub = (netDomainState ? netDomainState.subtitle : domainSystem.activeDomain?.subtitle) || "DOMAIN EXPANSION";
      if (this.domainBannerTitle && hc.domSub !== domSub) {
        hc.domSub = domSub;
        this.domainBannerTitle.textContent = domSub;
      }
      const dBarQ = Math.round(domRemRatio * 500) / 500;
      if (hc.dBarQ !== dBarQ) {
        hc.dBarQ = dBarQ;
        this.domainTimerBar.style.transform = `scaleX(${dBarQ})`;
      }
    }

    const pProf = getCharacterProfile(player.characterId || "gojo");
    const eProf = getCharacterProfile(enemy.characterId || "sukuna");

    const pRatioQ = Math.round(Math.max(0, Math.min(1, player.health.getRatio())) * 500) / 500;
    const pTrailQ = Math.round(Math.max(0, Math.min(1, player.health.getTrailRatio())) * 500) / 500;
    const php = Math.round(player.health.hp);
    if (hc.pRatioQ !== pRatioQ) {
      hc.pRatioQ = pRatioQ;
      this.pHpFill.style.transform = `scaleX(${pRatioQ})`;
    }
    if (hc.pTrailQ !== pTrailQ) {
      hc.pTrailQ = pTrailQ;
      this.pHpTrail.style.transform = `scaleX(${pTrailQ})`;
    }
    if (hc.php !== php || hc.pMaxHp !== player.health.maxHp) {
      hc.php = php;
      hc.pMaxHp = player.health.maxHp;
      this.pHpText.textContent = `${php} / ${player.health.maxHp}`;
    }

    const showPips = !isPractice && bestOf > 1;
    const needed = Math.ceil(bestOf / 2);
    const pipsKey = `${p1Rounds}:${p2Rounds}:${needed}:${showPips}:${this._currentMatchLabel}:${roundNumber}`;
    if (hc.pipsKey !== pipsKey) {
      hc.pipsKey = pipsKey;
      this._syncRoundPips(this.pRoundPips, p1Rounds, needed, showPips);
      this._syncRoundPips(this.eRoundPips, p2Rounds, needed, showPips);
      if (this.modeBadge && this._currentMatchLabel) {
        this.modeBadge.textContent = showPips ? `ROUND ${roundNumber} · ${this._currentMatchLabel}` : this._currentMatchLabel;
      }
    }

    const pCeQ = Math.round(Math.max(0, Math.min(100, player.energy.ce)) * 2) / 200;
    if (hc.pCeQ !== pCeQ && this.pCeFill) {
      hc.pCeQ = pCeQ;
      this.pCeFill.style.transform = `scaleX(${pCeQ})`;
    }

    const pGuardState = this._syncFighterGuardMeter(player, "p", {
      row: this.pGuardRow,
      fill: this.pGuardFill,
      trail: this.pGuardTrail,
      val: this.pGuardVal,
      card: this.pCard,
      blockBtn: this.btnBlock,
    });
    hc.pGuardState = pGuardState;

    const domPct = Math.floor(player.energy.domainCharge);

    if (this.pBuffStrip) {
      const bfT = player.blackFlashReadyTimer > 0 ? Math.ceil(player.blackFlashReadyTimer * 10) : 0;
      const znT = player.zoneTimer > 0 ? Math.ceil(player.zoneTimer * 10) : 0;
      const g2T = player.gearSecondTimer > 0 ? Math.ceil(player.gearSecondTimer * 10) : 0;
      const hrT = g2T === 0 && player.heavenlyBuffTimer > 0 ? Math.ceil(player.heavenlyBuffTimer * 10) : 0;
      const frT = player.frenzyTimer > 0 ? Math.ceil(player.frenzyTimer * 10) : 0;
      const slT = player.slowTimer > 0 ? Math.ceil(player.slowTimer * 10) : 0;
      const evB = player.autoProjectileEvadeReady ? 1 : 0;
      const flT = player.flyHeadBlindTimer > 0 ? Math.ceil(player.flyHeadBlindTimer * 10) : 0;
      const buffSig = `${bfT}|${znT}|${g2T}|${hrT}|${frT}|${slT}|${evB}|${flT}`;
      if (hc.buffSig !== buffSig) {
        hc.buffSig = buffSig;
        if (buffSig === "0|0|0|0|0|0|0|0") {
          this.pBuffStrip.innerHTML = "";
        } else {
          const pills = [];
          if (bfT > 0) pills.push(`<span class="buff-pill bf">BLACK FLASH READY ${(bfT / 10).toFixed(1)}s</span>`);
          if (znT > 0) pills.push(`<span class="buff-pill zone">120% ZONE ${(znT / 10).toFixed(1)}s</span>`);
          if (g2T > 0) pills.push(`<span class="buff-pill hr">GEAR 2 +35% ${(g2T / 10).toFixed(1)}s</span>`);
          else if (hrT > 0) pills.push(`<span class="buff-pill hr">OVERDRIVE +15% ${(hrT / 10).toFixed(1)}s</span>`);
          if (frT > 0) pills.push(`<span class="buff-pill frenzy">FRENZY +${Math.round(22 * (player.powerUpMult || 1.0))}% ${(frT / 10).toFixed(1)}s</span>`);
          if (slT > 0) pills.push(`<span class="buff-pill evade">CHILLED ${(slT / 10).toFixed(1)}s</span>`);
          if (evB) pills.push(`<span class="buff-pill evade">PROJ EVADE</span>`);
          if (flT > 0) pills.push(`<span class="buff-pill blind">SWARM BLIND ${(flT / 10).toFixed(1)}s</span>`);
          this.pBuffStrip.innerHTML = pills.join("");
        }
      }
    }

    const eRatioQ = Math.round(Math.max(0, Math.min(1, enemy.health.getRatio())) * 500) / 500;
    const eTrailQ = Math.round(Math.max(0, Math.min(1, enemy.health.getTrailRatio())) * 500) / 500;
    const ehp = Math.round(enemy.health.hp);
    const eCeQ = Math.round(Math.max(0, Math.min(100, enemy.energy.ce)) * 2) / 200;
    if (hc.eRatioQ !== eRatioQ) {
      hc.eRatioQ = eRatioQ;
      this.eHpFill.style.transform = `scaleX(${eRatioQ})`;
    }
    if (hc.eTrailQ !== eTrailQ) {
      hc.eTrailQ = eTrailQ;
      this.eHpTrail.style.transform = `scaleX(${eTrailQ})`;
    }
    if (hc.ehp !== ehp || hc.eMaxHp !== enemy.health.maxHp) {
      hc.ehp = ehp;
      hc.eMaxHp = enemy.health.maxHp;
      this.eHpText.textContent = `${ehp} / ${enemy.health.maxHp}`;
    }
    if (hc.eCeQ !== eCeQ && this.eCeFill) {
      hc.eCeQ = eCeQ;
      this.eCeFill.style.transform = `scaleX(${eCeQ})`;
    }
    this._syncFighterGuardMeter(enemy, "e", {
      row: this.eGuardRow,
      fill: this.eGuardFill,
      trail: this.eGuardTrail,
      val: this.eGuardVal,
      card: this.eCard,
      blockBtn: null,
    });

    const timerSec = Math.max(0, Math.ceil(roundTimer));
    if (hc.timerSec !== timerSec) {
      hc.timerSec = timerSec;
      this.timerEl.textContent = String(timerSec).padStart(2, "0");
    }

    if (hc.lockOn !== lockOn) {
      hc.lockOn = lockOn;
      this._syncPauseLockBtn(lockOn);
    }
    if (player.characterId === "gojo" && hc.gojoMasked !== player.masked && this.btnEyes) {
      hc.gojoMasked = player.masked;
      this.btnEyes.textContent = player.masked ? "MASK [M]" : "6-EYES [M]";
      this.btnEyes.classList.toggle("active", !player.masked);
    }

    const canChainPunch = !!(player.hasHitThisSwing && player.currentMove?.chainNext?.punch);
    const canChainKick = !!(player.hasHitThisSwing && player.currentMove?.chainNext?.kick);
    if (hc.canChainPunch !== canChainPunch) {
      hc.canChainPunch = canChainPunch;
      this.btnPunch?.classList.toggle("combo-chain-ready", canChainPunch);
    }
    if (hc.canChainKick !== canChainKick) {
      hc.canChainKick = canChainKick;
      this.btnKick?.classList.toggle("combo-chain-ready", canChainKick);
    }

    if (!this.input.virtualStick.active) {
      const mv = this.input.getMovementVector();
      const jx = Math.round(mv.x * 36 * 2) / 2;
      const jy = Math.round(mv.y * 36 * 2) / 2;
      if (hc.jx !== jx || hc.jy !== jy) {
        hc.jx = jx;
        hc.jy = jy;
        this.joyKnob.style.transform = `translate(${jx}px, ${jy}px)`;
      }
    }
    if (hc.isBlocking !== player.isBlocking) {
      hc.isBlocking = player.isBlocking;
      this.btnBlock.classList.toggle("active", player.isBlocking);
    }

    const comboVis = !!(comboInfo && comboInfo.active && comboInfo.hits >= 1);
    if (hc.comboVis !== comboVis) {
      hc.comboVis = comboVis;
      this.comboBox.classList.toggle("visible", comboVis);
    }
    if (comboVis) {
      if (hc.comboHits !== comboInfo.hits) {
        hc.comboHits = comboInfo.hits;
        this.comboNum.textContent = `${comboInfo.hits} HIT${comboInfo.hits > 1 ? "S" : ""}`;
      }
      if (hc.comboDmg !== comboInfo.totalDamage) {
        hc.comboDmg = comboInfo.totalDamage;
        this.comboDmg.textContent = `${comboInfo.totalDamage} DMG`;
      }
      if (hc.comboRoute !== comboInfo.routeTitle) {
        hc.comboRoute = comboInfo.routeTitle;
        this.comboRoute.textContent = comboInfo.routeTitle;
      }
    }

    this._syncAbilityButton(this.abInfinity, pProf.slots.slot1.abilityId, player, !!(player.infinityActive || player.overdriveActive || player.heavenlyBuffTimer > 0 || player.gearSecondTimer > 0));
    this._syncAbilityButton(this.abBlue, pProf.slots.slot2.abilityId, player, false);
    this._syncAbilityButton(this.abRed, pProf.slots.slot3.abilityId, player, false);
    this._syncAbilityButton(this.abPurple, pProf.slots.slot4.abilityId, player, false);

    const ultCdKey = pProf.domainId && !["unlimited_void", "malevolent_shrine"].includes(pProf.domainId) ? pProf.domainId : "domain";
    const dCd = player.energy.getCooldown(ultCdKey);
    const ultCasting = !!(
      player.currentCast &&
      (player.currentCast.startsWith("fury") ||
        ["house_party", "bajrang_gun", "spirit_bomb", "baryon_rush", "maximum_spider", "wrath_of_sparta"].includes(player.currentCast))
    );
    const domRunning = domainSystem.isActive() || ultCasting;
    const dReady = player.energy.domainCharge >= 100 && dCd <= 0 && !domRunning;
    const dStateKey = `${dReady}:${domRunning}`;
    if (hc.dStateKey !== dStateKey) {
      hc.dStateKey = dStateKey;
      this.abDomain.classList.toggle("ready", dReady);
      this.abDomain.classList.toggle("active-domain", domRunning);
      this.abDomain.classList.toggle("unavailable", !dReady && !domRunning);
    }
    const arcPct = domRunning ? 100 : Math.max(0, Math.min(100, domPct));
    if (this.abDomain && hc.arcPct !== arcPct) {
      hc.arcPct = arcPct;
      this.abDomain.style.setProperty("--progress", (arcPct / 100).toFixed(2));
    }
    if (this._domStatusEl) {
      const dCdTenths = dCd > 0 ? Math.ceil(dCd * 10) : 0;
      const domTxtKey = ultCasting ? "A" : domainSystem.isActive() ? "E" : dCdTenths > 0 ? `C${dCdTenths}` : dReady ? "R" : `P${domPct}`;
      if (hc.domTxtKey !== domTxtKey) {
        hc.domTxtKey = domTxtKey;
        if (ultCasting) this._domStatusEl.textContent = "ACTIVE!";
        else if (domainSystem.isActive()) this._domStatusEl.textContent = "EXPANDED!";
        else if (dCdTenths > 0) this._domStatusEl.textContent = `CD ${(dCdTenths / 10).toFixed(1)}s`;
        else if (dReady) this._domStatusEl.textContent = "100% READY!";
        else this._domStatusEl.textContent = `ULTIMATE ${domPct}%`;
      }
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.age += dt;
      const t = Math.min(1, p.age / p.duration);
      if (!this._popupWork) this._popupWork = p.pos.clone();
      else this._popupWork.copy(p.pos);
      this._popupWork.y += t * 0.72;
      this._popupWork.project(p.camera);
      if (this._popupWork.z > 1) {
        p.el.style.opacity = "0";
      } else {
        p.el.style.transform = `translate3d(${(this._popupWork.x * 0.5 + 0.5) * window.innerWidth}px, ${(-this._popupWork.y * 0.5 + 0.5) * window.innerHeight}px, 0) translate(-50%, -50%)`;
        p.el.style.opacity = t > 0.45 ? String(1 - (t - 0.45) / 0.55) : "1";
      }
      if (p.age >= p.duration) {
        p.el.remove();
        this.popups.splice(i, 1);
      }
    }
  }

  _syncAbilityButton(btn, id, fighter, isActive) {
    const spec = ABILITY_SPECS[id];
    if (!spec || !btn) return;
    const prof = getCharacterProfile(fighter.characterId || "gojo");
    const cd = fighter.energy.getCooldown(id);
    const hasCe = fighter.energy.ce >= spec.ceCost;
    const ready = cd <= 0 && hasCe;
    const onCd = cd > 0;
    const rem = isActive
      ? (fighter.heavenlyBuffTimer > 0
          ? fighter.heavenlyBuffTimer
          : fighter.overdriveActive
          ? fighter.overdriveTimer
          : fighter.infinityTimer)
      : 0;
    const cdTenths = onCd ? Math.ceil(cd * 10) : 0;
    const remTenths = isActive ? Math.ceil(rem * 10) : 0;
    const totalCd = Math.max(0.5, Number(spec.cooldown) || 6);
    const ringPct = onCd
      ? Math.max(0.03, Math.min(1, 1 - cd / totalCd))
      : hasCe
      ? 1
      : Math.max(0.06, Math.min(0.95, (fighter.energy.ce || 0) / Math.max(1, spec.ceCost || 1)));
    const ringQ = Math.round(ringPct * 50) / 50;
    const resTag = prof.resourceConfig?.shortTag || "CE";
    const key = `${id}:${ready}:${isActive}:${onCd}:${cdTenths}:${remTenths}:${resTag}:${ringQ}`;
    if (btn.__lastSyncKey === key) return;
    btn.__lastSyncKey = key;

    btn.classList.toggle("ready", ready);
    btn.classList.toggle("active-buff", isActive);
    btn.classList.toggle("cooldown", onCd);
    btn.classList.toggle("unavailable", !onCd && !hasCe);
    btn.style.setProperty("--progress", ringQ.toFixed(2));

    const status = this._abStatusEls.get(btn) || btn.querySelector(".ab-status");
    if (!status) return;
    if (isActive) {
      status.textContent = `ON ${(remTenths / 10).toFixed(1)}s`;
    } else if (cdTenths > 0) {
      status.textContent = `${(cdTenths / 10).toFixed(1)}s`;
    } else {
      status.textContent = `${spec.ceCost} ${resTag}`;
    }
  }

  syncArenaLabel(arenaId) {
    const st = CS_STAGES.find((s) => s.id === arenaId) || CS_STAGES[0];
    if (this.btnPauseArena && st) {
      this.btnPauseArena.textContent = `MAP: ${st.name}`;
    }
  }

  _describePlayerState(player, domainSystem, netDomActive = false, netDomName = "") {
    const prof = getCharacterProfile(player.characterId || "gojo");
    if (netDomActive) return netDomName || "DOMAIN EXPANSION";
    if (domainSystem.isActive()) return domainSystem.activeDomain?.name || "DOMAIN EXPANSION";
    if (player.currentCast?.startsWith("fury")) return "FURY CUT BLITZ!";
    if (player.currentCast === "house_party") return "HOUSE PARTY!";
    if (player.currentCast === "unibeam") return "UNIBEAM!";
    if (player.currentCast === "bajrang_gun") return "JET GATLING STORM!";
    if (player.currentCast === "jet_gatling") return "GOMU GATLING!";
    if (player.currentCast === "kamehameha") return "KAMEHAMEHA!";
    if (player.currentCast === "spirit_bomb") return "SPIRIT BOMB!";
    if (player.currentCast === "baryon_rush") return "BEAST BOMB!";
    if (player.currentCast === "rasengan_dash") return "RASENGAN!";
    if (player.currentCast === "maximum_spider") return "MAX SPIDER!";
    if (player.gearSecondTimer > 0) return "GEAR SECOND +35%";
    if (player.flyHeadBlindTimer > 0) return "SWARM BLINDED";
    if (player.slowTimer > 0) return "SNARED / SLOWED";
    if (player.heavenlyBuffTimer > 0) return prof.id === "toji" ? "HEAVENLY RESTRICTION" : "OVERDRIVE";
    if (player.enrageActive) return "APEX PREDATOR";
    if (player.overdriveActive) return "KING'S AWAKENING";
    if (player.infinityActive) return "INFINITY ACTIVE";
    if (player.knockdownTimer > 0) return "KNOCKED DOWN";
    if (player.guardCrushCooldown > 0) return "GUARD CRUSHED!";
    if (player.stunTimer > 0) return "STAGGERED";
    if (player.isBlocking) return "GUARDING";
    if (player.isDodging) return "DODGE i-FRAMES";
    if (player.currentMove) return player.currentMove.label;
    if (player.remoteMoveLabel) return player.remoteMoveLabel;
    if (player.characterId === "gojo") return player.masked ? "BLINDFOLD" : "SIX EYES";
    return prof.resourceConfig?.label || "READY";
  }
}
