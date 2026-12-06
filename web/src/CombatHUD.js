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
  UNLOCKABLE_FIGHTER_ID,
} from "./CharacterCatalog.js";
import { ARCADE_LADDER, PLAY_LEVELS, loadLevelProgress, getArcadeHighestUnlockedRung } from "./LevelCatalog.js";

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

    this._cacheElements();
    this._bindJoystick();
    this._bindCombatButtons();
    this._bindTopAndModalControls();
    this._bindMenuControls();
    this.refreshKeyLabels();
  }

  _cacheElements() {
    this.hudRoot = document.getElementById("hud");
    this.mainMenu = document.getElementById("main-menu");
    this.menuShell = document.getElementById("menu-shell");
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
    this.pRank = document.getElementById("p-rank");
    this.pHpFill = document.getElementById("p-hp-fill");
    this.pHpTrail = document.getElementById("p-hp-trail");
    this.pHpText = document.getElementById("p-hp-text");
    this.pRoundPips = document.getElementById("p-round-pips");
    this.pResTitle = document.getElementById("p-res-title");
    this.pCeFill = document.getElementById("p-ce-fill");
    this.pCeText = document.getElementById("p-ce-text");
    this.pDomFill = document.getElementById("p-dom-fill");
    this.pDomText = document.getElementById("p-dom-text");
    this.pBuffStrip = document.getElementById("p-buff-strip");
    this.pStateBadge = document.getElementById("p-state-badge");

    this.eCard = document.getElementById("enemy-status-card");
    this.ePortrait = document.getElementById("e-portrait");
    this.eHpFill = document.getElementById("e-hp-fill");
    this.eHpTrail = document.getElementById("e-hp-trail");
    this.eHpText = document.getElementById("e-hp-text");
    this.eRoundPips = document.getElementById("e-round-pips");
    this.eResTitle = document.getElementById("e-res-title");
    this.eCeFill = document.getElementById("e-ce-fill");
    this.eCeText = document.getElementById("e-ce-text");
    this.eStateBadge = document.getElementById("e-state-badge");
    this.eName = document.getElementById("e-name");
    this.eRank = document.getElementById("e-rank");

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
    this.pauseMatchActions = document.getElementById("pause-match-actions");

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
      this.btnSprint.textContent = this.input.touchHold.sprint ? "RUN ON" : "RUN";
    });

    // Lock touchmove inside right-side fight buttons so rapid multi-touch combos never cancel
    for (const zone of [document.querySelector(".combat-zone"), document.querySelector(".ability-cluster")]) {
      zone?.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
    }
  }

  _bindTopAndModalControls() {
    this.btnMenu?.addEventListener("click", () => {
      this.utilStrip?.classList.remove("mobile-more-open");
      this.cb.onReturnToMenu?.();
    });
    this.btnFullscreen?.addEventListener("click", () => this.cb.onToggleFullscreen?.());
    this.btnMenuFullscreen?.addEventListener("click", () => this.cb.onToggleFullscreen?.());
    this.btnMobileMore?.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = this.utilStrip?.classList.toggle("mobile-more-open");
      this.btnMobileMore.classList.toggle("active", !!open);
    });
    this.btnSettingsIngame?.addEventListener("click", () => {
      this.utilStrip?.classList.remove("mobile-more-open");
      this.openIngameSettings();
    });
    this.perfPill?.addEventListener("click", () => {
      this.utilStrip?.classList.remove("mobile-more-open");
      this.openIngameSettings();
    });
    document.getElementById("btn-close-settings")?.addEventListener("click", () => this.closeIngameSettings());

    this.btnLock.addEventListener("click", () => this.cb.onToggleLock());
    this.btnEyes.addEventListener("click", () => this.cb.onToggleEyes());
    this.btnAudio.addEventListener("click", () => {
      const muted = this.cb.onToggleMute();
      this._syncMuteBtn(muted);
    });
    this.modeBtn.addEventListener("click", () => this.cb.onTogglePracticeMode());

    document.getElementById("btn-restart-quick")?.addEventListener("click", () => this.cb.onRestartMatch?.());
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

    this.btnKeys.addEventListener("click", () => this.openKeyModal());
    document.getElementById("menu-btn-keys")?.addEventListener("click", () => this.openKeyModal());
    document.getElementById("btn-close-keys").addEventListener("click", () => this.closeKeyModal());
    document.getElementById("btn-reset-keys").addEventListener("click", () => {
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

    const bindCheck = (id, key) => {
      document.getElementById(id)?.addEventListener("change", (e) => {
        this.cb.onSettingChange?.(key, !!e.target.checked);
      });
    };
    bindCheck("set-mute", "muted");
    bindCheck("set-hud-abilities", "hudShowAbilities");
    bindCheck("set-hud-controls", "hudShowControls");
    bindCheck("set-hud-popups", "hudShowDamagePopups");
    bindCheck("set-hud-combo", "hudShowCombo");
    bindCheck("set-hud-banners", "hudShowBanners");
    bindCheck("set-hud-compact", "hudCompactTop");
    bindCheck("set-cam-shake", "cameraShake");
    bindCheck("set-cinematic-ult", "cinematicUltCamera");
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
    this.renderLevelsGrid();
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

    const setCheck = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.checked = !!v;
    };
    setCheck("set-mute", s.muted);
    setCheck("set-hud-abilities", s.hudShowAbilities);
    setCheck("set-hud-controls", s.hudShowControls);
    setCheck("set-hud-popups", s.hudShowDamagePopups);
    setCheck("set-hud-combo", s.hudShowCombo);
    setCheck("set-hud-banners", s.hudShowBanners);
    setCheck("set-hud-compact", s.hudCompactTop);
    setCheck("set-cam-shake", s.cameraShake);
    setCheck("set-cinematic-ult", s.cinematicUltCamera !== false);
    setCheck("set-adaptive-gameplay", s.adaptiveGameplay !== false);
    setCheck("set-show-fps", s.showFpsMeter !== false);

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
      this.perfPill.style.display = s.showFpsMeter === false ? "none" : "";
    }

    this.popupsEnabled = s.hudShowDamagePopups !== false;
    this.hudRoot?.classList.toggle("hud-hide-abilities", !s.hudShowAbilities);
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

  openIngameSettings() {
    this.cb.onPauseToggle?.(true);
    const settingsPanel = document.getElementById("panel-settings");
    if (settingsPanel && this.ingameSettingsBody) {
      // Clone live controls cleanly by moving panel inside modal while open
      this._origSettingsParent = settingsPanel.parentElement;
      this.ingameSettingsBody.appendChild(settingsPanel);
      settingsPanel.classList.add("active");
    }
    this.pauseMatchActions?.classList.remove("hidden");
    this.settingsModal?.classList.remove("hidden");
  }

  closeIngameSettings() {
    this.pauseMatchActions?.classList.add("hidden");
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
      this.pPortrait.style.borderColor = pProf.theme.primaryCss;
      this.pPortrait.innerHTML = pProf.portrait
        ? `<img id="p-portrait-img" src="${pProf.portrait}" alt="${pProf.name}" />`
        : `<div class="proto-avatar" style="--pcol:${pProf.theme.primaryCss};--scol:${pProf.theme.secondaryCss}">${pProf.shortName.slice(0, 2)}</div>`;
    }
    if (this.ePortrait) {
      this.ePortrait.style.borderColor = eProf.theme.primaryCss;
      this.ePortrait.innerHTML = eProf.portrait
        ? `<img id="e-portrait-img" src="${eProf.portrait}" alt="${eProf.name}" />`
        : `<div class="proto-avatar" style="--pcol:${eProf.theme.primaryCss};--scol:${eProf.theme.secondaryCss}">${eProf.shortName.slice(0, 2)}</div>`;
    }

    if (this.pResTitle) {
      this.pResTitle.textContent = pProf.resourceConfig?.label || "CURSED ENERGY";
      this.pResTitle.style.color = pProf.resourceConfig?.colorCss || "#5ef2ff";
    }
    if (this.eResTitle) {
      this.eResTitle.textContent = eProf.resourceConfig?.label || "CURSED ENERGY";
      this.eResTitle.style.color = eProf.resourceConfig?.colorCss || "#ff6c85";
    }
    if (this.pCeFill && pProf.resourceConfig?.barGradient) {
      this.pCeFill.style.background = pProf.resourceConfig.barGradient;
    }
    if (this.eCeFill && eProf.resourceConfig?.barGradient) {
      this.eCeFill.style.background = eProf.resourceConfig.barGradient;
    }

    // Toggle blindfold button visibility (Gojo-only cosmetic/lore toggle)
    if (this.btnEyes) {
      this.btnEyes.style.display = pProf.id === "gojo" ? "" : "none";
    }

    // Update bottom combat button labels to match character style
    const kEl = document.getElementById("lbl-kick-btn");
    const pEl = document.getElementById("lbl-punch-btn");
    if (pEl) pEl.firstChild.textContent = isToji ? "SLASH " : isSukuna ? "CLAW " : "PUNCH ";
    if (kEl) kEl.firstChild.textContent = isToji ? "IMPALE " : isSukuna ? "CLEAVE " : "KICK ";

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
      [".k-inf", "abilityInfinity"],
      [".k-blue", "abilityBlue"],
      [".k-red", "abilityRed"],
      [".k-purple", "abilityPurple"],
      [".k-domain", "domain"],
    ];
    for (const [sel, act] of map) {
      const el = document.querySelector(sel);
      if (el) el.textContent = formatKeyCode(this.input.binds[act]);
    }
  }

  setPracticeModeUI(isPractice, levelSpec = null, customLabel = null) {
    if (customLabel) {
      this.modeBtn.textContent = "MODE: ONLINE 1V1";
      this.modeBtn.disabled = true;
      this.eCard.style.opacity = "1";
      this.modeBadge.textContent = customLabel;
      return;
    }
    this.modeBtn.disabled = false;
    this.modeBtn.textContent = isPractice ? "MODE: TRAINING" : "MODE: ARCADE";
    this.eCard.style.opacity = isPractice ? "0.45" : "1";
    this._currentMatchLabel = isPractice
      ? "FREE COURTYARD TRAINING"
      : levelSpec
      ? `${levelSpec.stageTag} · ${levelSpec.arenaName || levelSpec.rankLabel}`
      : "VERSUS CPU · BO3";
    this.modeBadge.textContent = this._currentMatchLabel;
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
        this.modeBadge.textContent = showPips ? `R${roundNumber} · ${this._currentMatchLabel}` : this._currentMatchLabel;
      }
    }

    const pCeQ = Math.round(Math.max(0, Math.min(100, player.energy.ce)) * 2) / 200;
    const pCeInt = Math.floor(player.energy.ce);
    const pResTag = pProf.resourceConfig?.shortTag || "CE";
    if (hc.pCeQ !== pCeQ) {
      hc.pCeQ = pCeQ;
      this.pCeFill.style.transform = `scaleX(${pCeQ})`;
    }
    if (hc.pCeInt !== pCeInt || hc.pResTag !== pResTag) {
      hc.pCeInt = pCeInt;
      hc.pResTag = pResTag;
      this.pCeText.textContent = `${pResTag} ${pCeInt}`;
    }

    const domPct = Math.floor(player.energy.domainCharge);
    const domScale = Math.max(0, Math.min(1, domPct / 100));
    const ultShort = pProf.slots.domain?.ultShort || "DOMAIN";
    if (hc.domScale !== domScale) {
      hc.domScale = domScale;
      this.pDomFill.style.transform = `scaleX(${domScale})`;
    }
    if (hc.domPct !== domPct || hc.ultShort !== ultShort) {
      hc.domPct = domPct;
      hc.ultShort = ultShort;
      this.pDomText.textContent = domPct >= 100 ? `${ultShort} READY [V]` : `${ultShort} ${domPct}%`;
    }

    const pStateStr = this._describePlayerState(player, domainSystem, domActive, netDomainState ? netDomainState.name : domainSystem.activeDomain?.name);
    if (hc.pStateStr !== pStateStr) {
      hc.pStateStr = pStateStr;
      this.pStateBadge.textContent = pStateStr;
    }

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
    const eCeInt = Math.floor(enemy.energy.ce);
    const eResTag = eProf.resourceConfig?.shortTag || "CE";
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
    if (hc.eCeQ !== eCeQ) {
      hc.eCeQ = eCeQ;
      this.eCeFill.style.transform = `scaleX(${eCeQ})`;
    }
    if (this.eCeText && (hc.eCeInt !== eCeInt || hc.eResTag !== eResTag)) {
      hc.eCeInt = eCeInt;
      hc.eResTag = eResTag;
      this.eCeText.textContent = `${eResTag} ${eCeInt}`;
    }

    const rawEnemyState = isPractice ? "TRAINING" : (enemyStateOverride || aiController.state || "IDLE");
    if (hc.rawEnemyState !== rawEnemyState) {
      hc.rawEnemyState = rawEnemyState;
      this.eStateBadge.textContent = String(rawEnemyState).replace(/_/g, " ");
    }

    const timerSec = Math.max(0, Math.ceil(roundTimer));
    if (hc.timerSec !== timerSec) {
      hc.timerSec = timerSec;
      this.timerEl.textContent = String(timerSec).padStart(2, "0");
    }

    if (hc.lockOn !== lockOn) {
      hc.lockOn = lockOn;
      this.btnLock.classList.toggle("active", lockOn);
      this.btnLock.textContent = lockOn ? "LOCK" : "FREE";
    }
    if (player.characterId === "gojo" && hc.gojoMasked !== player.masked) {
      hc.gojoMasked = player.masked;
      this.btnEyes.textContent = player.masked ? "MASK [M]" : "6-EYES [M]";
      this.btnEyes.classList.toggle("active", !player.masked);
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
        ["house_party", "bajrang_gun", "spirit_bomb", "baryon_rush", "maximum_spider"].includes(player.currentCast))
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
    if (this.domArcFill && hc.arcPct !== arcPct) {
      hc.arcPct = arcPct;
      this.domArcFill.style.strokeDashoffset = String(188.5 * (1 - arcPct / 100));
    }
    if (this._domStatusEl) {
      const dCdTenths = dCd > 0 ? Math.ceil(dCd * 10) : 0;
      const domTxtKey = ultCasting ? "A" : domainSystem.isActive() ? "E" : dCdTenths > 0 ? `C${dCdTenths}` : dReady ? "R" : `P${domPct}`;
      if (hc.domTxtKey !== domTxtKey) {
        hc.domTxtKey = domTxtKey;
        if (ultCasting) this._domStatusEl.textContent = "ACTIVE!";
        else if (domainSystem.isActive()) this._domStatusEl.textContent = "EXPANDED!";
        else if (dCdTenths > 0) this._domStatusEl.textContent = `CD ${(dCdTenths / 10).toFixed(1)}s`;
        else if (dReady) this._domStatusEl.textContent = "READY!";
        else this._domStatusEl.textContent = `CHARGE ${domPct}%`;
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
    const resTag = prof.resourceConfig?.shortTag || "CE";
    const key = `${id}:${ready}:${isActive}:${onCd}:${cdTenths}:${remTenths}:${resTag}`;
    if (btn.__lastSyncKey === key) return;
    btn.__lastSyncKey = key;

    btn.classList.toggle("ready", ready);
    btn.classList.toggle("active-buff", isActive);
    btn.classList.toggle("cooldown", onCd);
    btn.classList.toggle("unavailable", !onCd && !hasCe);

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
    if (player.stunTimer > 0) return "STAGGERED";
    if (player.isBlocking) return "GUARDING";
    if (player.isDodging) return "DODGE i-FRAMES";
    if (player.currentMove) return player.currentMove.label;
    if (player.remoteMoveLabel) return player.remoteMoveLabel;
    if (player.characterId === "gojo") return player.masked ? "BLINDFOLD" : "SIX EYES";
    return prof.resourceConfig?.label || "READY";
  }
}
