/**
 * game.js
 * Three.js bootstrap for Jujutsu Kaisen: Special Grade 3D Arena Fighter.
 * Supports Singleplayer (Stages & Free Training) AND 1v1 WebSocket Multiplayer (Host & Guest).
 */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

import { ArenaBuilder } from "./src/ArenaBuilder.js";
import { VFXManager } from "./src/VFXManager.js";
import { AudioManager } from "./src/AudioManager.js";
import { CameraController } from "./src/CameraController.js";
import { CombatInputManager } from "./src/CombatInputManager.js";
import { FighterController } from "./src/FighterController.js";
import { CombatHUD } from "./src/CombatHUD.js";
import { CombatController } from "./src/CombatController.js";
import { NetworkClient } from "./src/NetworkClient.js";
import { getCharacterProfile, getRivalCharacterId, isFighterUnlocked } from "./src/CharacterCatalog.js";
import { COMBAT_CLIP_URLS } from "./src/CombatStyleRegistry.js";
import { ARCADE_LADDER, ARENA_THEMES, getLevelById, saveLevelResult } from "./src/LevelCatalog.js";
import { SettingsStore } from "./src/SettingsStore.js";
import { AdaptivePerformanceManager, probeBrowserHardware } from "./src/AdaptivePerformanceManager.js";
import { prepareGltfAssetResources, disposeGltfAsset } from "./src/WebGLMemory.js";

const canvas = document.getElementById("game-canvas");
const loadingScreen = document.getElementById("loading-screen");
const loaderBar = document.getElementById("loader-bar");
const loaderText = document.getElementById("loader-text");
const loaderFsPrompt = document.getElementById("loader-fs-prompt");
const loaderSkipBtn = document.getElementById("loader-skip-btn");
const voiceSubEl = document.getElementById("voice-subtitle");
const ANIM_LAB_MODE = new URLSearchParams(window.location.search).get("animLab") === "1";
let animLabSandbox = null;

const isTouchDevice =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
  window.matchMedia?.("(pointer: coarse)")?.matches ||
  navigator.maxTouchPoints > 0;

// Cap startup & runtime pixel ratio safely (never 3x-4x on HiDPI displays)
const maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);

const glAttrs = {
  antialias: true,
  powerPreference: "high-performance",
  alpha: false,
};
// Explicitly request WebGL2 context so mobile GPUs use hardware skinning boneTexture reliably
const webgl2Ctx = canvas.getContext("webgl2", glAttrs) || undefined;

const renderer = new THREE.WebGLRenderer({
  canvas,
  context: webgl2Ctx,
  precision: "highp",
  ...glAttrs,
});
renderer.setPixelRatio(maxPixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4);

const scene = new THREE.Scene();
const pmremGenerator = new THREE.PMREMGenerator(renderer);
const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;
scene.environmentIntensity = 0.72;
pmremGenerator.dispose();

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.1, 150);

const settingsStore = new SettingsStore();
const hwProfile = probeBrowserHardware(renderer, isTouchDevice);
const adaptivePerf = new AdaptivePerformanceManager(hwProfile);
const arena = new ArenaBuilder(scene, { isMobile: isTouchDevice || hwProfile.tier === "low", maxAnisotropy });
const vfxManager = new VFXManager(scene);
const audioManager = new AudioManager();
const cameraController = new CameraController(camera, canvas);
const inputManager = new CombatInputManager();
const networkClient = new NetworkClient();

const loadedGltfs = new Map();
let combatController = null;
let hud = null;
let voiceSubTimer = 0;
let cachedNetInfo = null;
let userExitedFullscreen = false;

function getFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function isStandaloneDisplay() {
  return Boolean(
    window.matchMedia?.("(display-mode: fullscreen)")?.matches ||
    window.matchMedia?.("(display-mode: standalone)")?.matches
  );
}

function hasActiveUserGesture() {
  return !navigator.userActivation || navigator.userActivation.isActive;
}

async function enterFullscreenAndLandscape(force = false) {
  if (!force && userExitedFullscreen) return false;
  if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) return false;
  if (!hasActiveUserGesture()) return false;
  const el = document.documentElement;
  if (!getFullscreenElement()) {
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) {
      try {
        await req.call(el, { navigationUI: "hide" });
      } catch (err) {
        if (err?.name === "TypeError") {
          try { await req.call(el); } catch (_) { }
        }
      }
    }
  }
  if (isTouchDevice && screen.orientation?.lock) {
    screen.orientation.lock("landscape").catch(() => { });
  }
  hud?.syncFullscreenUI(!!getFullscreenElement());
  return !!getFullscreenElement();
}

async function toggleFullscreenMode() {
  if (getFullscreenElement()) {
    userExitedFullscreen = true;
    const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
    try { await exitFn?.call(document); } catch (_) { }
    try { screen.orientation?.unlock?.(); } catch (_) { }
  } else {
    userExitedFullscreen = false;
    await enterFullscreenAndLandscape(true);
  }
  hud?.syncFullscreenUI(!!getFullscreenElement());
}

function buildShareInviteUrl(code) {
  if (!code) return "";
  const isLocalHost = /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
  if (isLocalHost && cachedNetInfo?.lanAddresses?.length) {
    const port = window.location.port ? `:${window.location.port}` : "";
    return `${window.location.protocol}//${cachedNetInfo.lanAddresses[0]}${port}/?room=${code}`;
  }
  return `${window.location.origin}/?room=${code}`;
}

function applyGraphicsProfile(profile) {
  if (!profile) return;
  const effProfile = ANIM_LAB_MODE
    ? { ...profile, shadowsEnabled: false, shadowMapSize: 0, lanternLights: false, fighterLights: false, moteRatio: 0.45 }
    : profile;
  const effDpr = adaptivePerf.computeEffectivePixelRatio(window.devicePixelRatio || 1);
  if (renderer.getPixelRatio() !== effDpr) {
    renderer.setPixelRatio(effDpr);
    const w = window.visualViewport?.width || window.innerWidth;
    const h = window.visualViewport?.height || window.innerHeight;
    renderer.setSize(w, h, false);
  }

  const nextShadowsOn = !!effProfile.shadowsEnabled;
  const nextType =
    effProfile.shadowType === "basic"
      ? THREE.BasicShadowMap
      : THREE.PCFShadowMap;

  const shadowTypeChanged = renderer.shadowMap.type !== nextType || renderer.shadowMap.enabled !== nextShadowsOn;
  renderer.shadowMap.enabled = nextShadowsOn;
  renderer.shadowMap.type = nextType;
  if (arena?.sunLight?.shadow) {
    arena.sunLight.shadow.radius = effProfile.shadowType === "pcf_soft" ? 2.2 : 1.0;
  }
  const skip = effProfile.shadowSkipFrames || 1;
  renderer.shadowMap.autoUpdate = nextShadowsOn && skip <= 1;
  if (shadowTypeChanged && arena?.sunLight?.shadow?.map) {
    arena.sunLight.shadow.map.dispose();
    arena.sunLight.shadow.map = null;
  }
  if (nextShadowsOn) renderer.shadowMap.needsUpdate = true;

  scene.environmentIntensity = effProfile.envMapIntensity ?? 0.65;
  arena.setQualityProfile?.(effProfile);
  vfxManager.setQualityScale?.(effProfile.vfxScale ?? 1.0);
  combatController?.player?.setQualityProfile?.(effProfile);
  combatController?.enemy?.setQualityProfile?.(effProfile);
  hud?.setMaxPopupCount?.(effProfile.maxPopupCount ?? 12);
  hud?.updatePerfTelemetry?.(
    adaptivePerf.getStatusSummary(),
    adaptivePerf.activeTier,
    `${hwProfile.cores || 4}T · ${hwProfile.gpuTag || adaptivePerf.baselineTier.toUpperCase()}`,
    effProfile.summary || effProfile.label
  );
}

adaptivePerf.setListener((profile) => {
  applyGraphicsProfile(profile);
});

function applyAllSettings() {
  const s = settingsStore.data;
  audioManager.setMasterVolume(s.masterVolume);
  audioManager.setSfxVolume(s.sfxVolume);
  audioManager.setVoiceVolume(s.voiceVolume);
  if (audioManager.muted !== !!s.muted) audioManager.toggleMute();
  cameraController.setShakeEnabled(s.cameraShake);
  if (typeof cameraController.setCinematicAnimationsEnabled === "function") {
    cameraController.setCinematicAnimationsEnabled(s.cinematicUltCamera !== false);
  } else {
    cameraController.ultimateDirector?.setEnabled?.(s.cinematicUltCamera !== false);
  }
  adaptivePerf.setAdaptiveGameplay(s.adaptiveGameplay !== false);
  const profile = adaptivePerf.setMode(s.graphicsQuality || "auto");
  applyGraphicsProfile(profile);
  hud?.applySettingsUI(s);
}

audioManager.setSubtitleHandler((text) => {
  if (!settingsStore.get("hudShowBanners")) return;
  voiceSubEl.textContent = text;
  voiceSubEl.classList.add("visible");
  voiceSubTimer = 2.8;
});

function createFighterInstance(id, charId, isPlayer, opponentOverrideCharId = null, displayName = null, outfitPreset = null) {
  const prof = getCharacterProfile(charId);
  const assetKey = getAssetCacheKey(charId);
  let gltf = loadedGltfs.get(assetKey) || loadedGltfs.get(charId);
  if (!gltf) {
    gltf = loadedGltfs.get(getAssetCacheKey(prof.moveSetKey)) || loadedGltfs.values().next().value;
  }
  const isMirrorSameChar = !isPlayer && opponentOverrideCharId === charId;
  return new FighterController(id, displayName || prof.name, scene, gltf, {
    characterId: prof.id,
    moveSetKey: prof.moveSetKey,
    isPlayer,
    preserveMaterials: prof.preserveMaterials,
    mirrorTint: !!prof.mirrorTint || isMirrorSameChar,
    defaultMasked: prof.defaultMasked,
    outfitPreset,
    heavenlyRestriction: prof.heavenlyRestriction,
    dashCdMult: prof.dashCdMult,
    staggerResist: prof.staggerResist,
    maxHp: prof.maxHp,
    speedMult: prof.speedMult,
    damageMult: prof.damageMult,
    powerUpMult: prof.powerUpMult,
    auraHex: prof.theme.primaryHex,
    presentation: prof.presentation,
    useContactShadow: ANIM_LAB_MODE,
    maxAnisotropy,
    energyOpts: { ...prof.energyOpts },
  });
}

function resolveMatchCharIds(levelSpec = null, explicitP1 = null, explicitP2 = null) {
  const rawSelChar = explicitP1?.charId || settingsStore.get("selectedCharacter");
  const pCharId = explicitP1?.charId || (isFighterUnlocked(rawSelChar) ? rawSelChar : "gojo");
  const oppSel = settingsStore.get("selectedOpponent");
  const eCharId =
    explicitP2?.charId ||
    (levelSpec?.enemyCharacterId
      ? levelSpec.enemyCharacterId
      : oppSel !== "auto"
        ? oppSel
        : getRivalCharacterId(pCharId));
  return { pCharId, eCharId };
}

function buildMatchFighters(autoStart = false, levelSpec = null, explicitP1 = null, explicitP2 = null) {
  if (!loadedGltfs.size) return;
  const { pCharId, eCharId } = resolveMatchCharIds(levelSpec, explicitP1, explicitP2);

  const pFighter = createFighterInstance("player", pCharId, true, null, explicitP1?.name || null, explicitP1?.outfit || null);
  const mirrorChar = pCharId === eCharId ? eCharId : null;
  const eFighter = createFighterInstance("enemy", eCharId, false, mirrorChar, explicitP2?.name || null, explicitP2?.outfit || null);

  if (levelSpec) {
    combatController.currentLevel = levelSpec;
    combatController.ai.setLevelModifiers(levelSpec);
  } else {
    combatController.currentLevel = null;
  }
  arena.setArenaTheme?.(levelSpec?.arenaId || settingsStore.get("selectedArenaId") || "twilight_courtyard");
  const activeGfx = adaptivePerf.getProfile();
  pFighter.setQualityProfile?.(activeGfx);
  eFighter.setQualityProfile?.(activeGfx);
  combatController.setFighters(pFighter, eFighter, autoStart);
  evictUnusedGltfs([getAssetCacheKey(pCharId), getAssetCacheKey(eCharId)]);
}

let activePrepareToken = 0;
let menuPreviewToken = 0;

function prewarmFighterTextures(fighter) {
  if (!fighter?.model || !renderer?.initTexture) return;
  fighter.model.traverse((o) => {
    if (!o?.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (!m) continue;
      for (const slot of ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap"]) {
        if (m[slot]) renderer.initTexture(m[slot]);
      }
    }
  });
}

async function previewCharSelectFighter(spec = null, outfitPreset = null, auraColorHex = null, arenaId = null) {
  const isObj = spec && typeof spec === "object";
  const p1Id = isObj ? (spec.p1Id || "luffy") : (spec || "luffy");
  const p2Id = isObj ? (spec.p2Id || getRivalCharacterId(p1Id)) : (combatController?.enemy?.characterId || getRivalCharacterId(p1Id));
  const p1Outfit = isObj ? spec.p1Outfit : outfitPreset;
  const p2Outfit = isObj ? spec.p2Outfit : null;
  const focusWho = isObj ? (spec.focusWho || "p1") : "p1";
  const resolvedAura = isObj ? (spec.auraColorHex ?? auraColorHex) : auraColorHex;
  const resolvedArena = isObj ? (spec.arenaId ?? arenaId) : arenaId;

  const token = ++menuPreviewToken;
  if (resolvedArena) arena.setArenaTheme?.(resolvedArena);
  const k1 = getAssetCacheKey(p1Id);
  const k2 = getAssetCacheKey(p2Id);
  const cachedBoth = loadedGltfs.has(k1) && loadedGltfs.has(k2);
  if (!cachedBoth) {
    hud?.setCharSelectPreviewLoading?.(true);
    // Short debounce prevents redundant uncached network decodes while rapidly tapping roster tiles
    await new Promise((r) => setTimeout(r, 95));
    if (token !== menuPreviewToken) return;
  }
  await ensureMatchGltfs(p1Id, p2Id);
  if (token !== menuPreviewToken) return;
  hud?.setCharSelectPreviewLoading?.(false);

  const curP1 = combatController?.player;
  const curP2 = combatController?.enemy;
  const reuseP1 = !!(combatController?.inMenu && curP1?.characterId === p1Id);
  const reuseP2 = !!(combatController?.inMenu && curP2?.characterId === p2Id && !!curP2?.mirrorTint === (p1Id === p2Id));
  if (reuseP1 && reuseP2) {
    curP1.applyOutfitPreset?.(p1Outfit);
    curP2.applyOutfitPreset?.(p2Outfit);
    combatController.setMenuPreviewMode?.("select", resolvedArena);
    const fTarget = focusWho === "p2" ? curP2 : curP1;
    const fProf = getCharacterProfile(focusWho === "p2" ? p2Id : p1Id);
    vfxManager.spawnRing?.(fTarget.pos, resolvedAura ?? fProf.theme.primaryHex, 1.65, 0.36);
    return;
  }

  const activeGfx = adaptivePerf.getProfile();
  let pFighter = curP1;
  if (reuseP1) {
    curP1.applyOutfitPreset?.(p1Outfit);
  } else {
    pFighter = createFighterInstance("player", p1Id, true, null, null, p1Outfit);
    pFighter.setQualityProfile?.(activeGfx);
    prewarmFighterTextures(pFighter);
  }
  const mirrorChar = p1Id === p2Id ? p2Id : null;
  let eFighter = curP2;
  if (reuseP2) {
    curP2.applyOutfitPreset?.(p2Outfit);
  } else {
    eFighter = createFighterInstance("enemy", p2Id, false, mirrorChar, null, p2Outfit);
    eFighter.setQualityProfile?.(activeGfx);
    prewarmFighterTextures(eFighter);
  }
  combatController.setFighters(pFighter, eFighter, false);
  combatController.setMenuPreviewMode?.("select", resolvedArena);
  const fTarget = focusWho === "p2" ? eFighter : pFighter;
  const fProf = getCharacterProfile(focusWho === "p2" ? p2Id : p1Id);
  vfxManager.spawnRing?.(fTarget.pos, resolvedAura ?? fProf.theme.primaryHex, 1.65, 0.36);
}

async function prepareMatchAndRun({ levelSpec = null, explicitP1 = null, explicitP2 = null, autoStart = false, onReady = null } = {}) {
  const token = ++activePrepareToken;
  const { pCharId, eCharId } = resolveMatchCharIds(levelSpec, explicitP1, explicitP2);
  await ensureMatchGltfs(pCharId, eCharId);
  if (token !== activePrepareToken) return;
  buildMatchFighters(autoStart, levelSpec, explicitP1, explicitP2);
  await combatController.prewarmShaders(renderer, camera);
  if (token !== activePrepareToken) return;
  onReady?.();
}

hud = new CombatHUD(inputManager, {
  getAudioManager: () => audioManager,
  onToggleLock: () => cameraController.toggleLockOn(),
  onToggleFpsMeter: () => {
    const next = !settingsStore.get("showFpsMeter");
    settingsStore.set("showFpsMeter", next);
    applyAllSettings();
    hud.syncArenaLabel?.(settingsStore.get("selectedArenaId") || "twilight_courtyard");
    return next;
  },
  onToggleFullscreen: () => toggleFullscreenMode(),
  onToggleEyes: () => {
    inputManager.queueAction("toggleEyes");
  },
  onToggleMute: () => {
    const muted = audioManager.toggleMute();
    settingsStore.set("muted", muted);
    hud.applySettingsUI(settingsStore.data);
    return muted;
  },
  onSelectCharacter: async (charId) => {
    settingsStore.set("selectedCharacter", charId);
    hud.syncRosterMenuUI(charId, settingsStore.get("selectedOpponent"));
    if (networkClient.roomCode) {
      networkClient.updateConfig({ charId });
    }
    if (combatController?.inMenu) {
      const levelSpec = getLevelById(settingsStore.get("selectedLevelId"));
      await prepareMatchAndRun({ levelSpec, autoStart: false });
    }
  },
  onSelectOpponent: (opp) => {
    settingsStore.set("selectedOpponent", opp);
    hud.syncRosterMenuUI(settingsStore.get("selectedCharacter"), opp);
  },
  onEnterCharSelect: (spec) => {
    previewCharSelectFighter(spec);
  },
  onExitCharSelect: async () => {
    menuPreviewToken += 1;
    hud.setCharSelectPreviewLoading?.(false);
    const levelSpec = getLevelById(settingsStore.get("selectedLevelId"));
    combatController.setMenuPreviewMode?.("menu", levelSpec?.arenaId || "twilight_courtyard");
    await prepareMatchAndRun({ levelSpec, autoStart: false });
  },
  onPreviewCharacter: (spec) => {
    previewCharSelectFighter(spec);
  },
  onApplyPreviewOutfit: (charId, outfitPreset, who = "p1") => {
    const target = who === "p2" ? combatController?.enemy : combatController?.player;
    if (target?.characterId === charId) {
      target.applyOutfitPreset?.(outfitPreset);
      const prof = getCharacterProfile(charId);
      vfxManager.spawnRing?.(target.pos, prof.theme.primaryHex, 1.65, 0.34);
    }
  },
  onConfirmCharSelectStep: (who, _charId, _outfit, colorHex) => {
    combatController?.triggerPreviewLockInPose?.(colorHex, who);
  },
  onPreviewStage: (arenaId) => {
    settingsStore.set("selectedArenaId", arenaId);
    arena.setArenaTheme?.(arenaId);
    hud.syncArenaLabel?.(arenaId);
  },
  getSelectedArenaId: () => settingsStore.get("selectedArenaId") || "twilight_courtyard",
  onCycleArena: () => {
    const keys = Object.keys(ARENA_THEMES);
    const cur = combatController?.lastArenaId || settingsStore.get("selectedArenaId") || keys[0];
    const idx = keys.indexOf(cur);
    const nextId = keys[(idx + 1 + keys.length) % keys.length];
    settingsStore.set("selectedArenaId", nextId);
    if (combatController) combatController.lastArenaId = nextId;
    arena.setArenaTheme?.(nextId);
    hud.syncArenaLabel?.(nextId);
  },
  onLaunchCustomMatch: async ({ pCharId, eCharId, pOutfit, eOutfit, arenaId, arenaName, mode, difficulty }) => {
    if (isTouchDevice) enterFullscreenAndLandscape(false);
    if (networkClient.roomCode) networkClient.leaveRoom();
    settingsStore.set("selectedCharacter", pCharId);
    settingsStore.set("selectedOpponent", eCharId);
    if (arenaId) settingsStore.set("selectedArenaId", arenaId);
    hud.syncRosterMenuUI(pCharId, eCharId);
    const chosenArenaId = arenaId || settingsStore.get("selectedArenaId") || "shibuya_gate";
    if (mode === "practice") {
      await prepareMatchAndRun({
        levelSpec: null,
        explicitP1: { charId: pCharId, outfit: pOutfit },
        explicitP2: { charId: eCharId, outfit: eOutfit },
        autoStart: false,
        onReady: () => combatController.startPractice(chosenArenaId),
      });
      return;
    }
    const customLevel = {
      id: "custom_select",
      index: 1,
      stageTag: mode === "arcade" ? "ARCADE" : "VERSUS",
      arenaId: chosenArenaId,
      arenaName: arenaName || "SHIBUYA GATE",
      enemyCharacterId: eCharId,
      aiDifficulty: difficulty || "normal",
      bestOf: 3,
      roundTime: 99,
      enemyHp: 1000,
    };
    await prepareMatchAndRun({
      levelSpec: customLevel,
      explicitP1: { charId: pCharId, outfit: pOutfit },
      explicitP2: { charId: eCharId, outfit: eOutfit },
      autoStart: false,
      onReady: () => combatController.startMatch(customLevel),
    });
  },
  onPlayLevel: async (levelSpec) => {
    if (isTouchDevice) enterFullscreenAndLandscape(false);
    if (networkClient.roomCode) networkClient.leaveRoom();
    settingsStore.set("selectedLevelId", levelSpec.id);
    hud.hideMenu();
    await prepareMatchAndRun({
      levelSpec,
      autoStart: false,
      onReady: () => combatController.startMatch(levelSpec),
    });
  },
  onStartVersus: async () => {
    if (isTouchDevice) enterFullscreenAndLandscape(false);
    if (networkClient.roomCode) networkClient.leaveRoom();
    hud.hideMenu();
    const selArena = settingsStore.get("selectedArenaId") || "twilight_courtyard";
    await prepareMatchAndRun({
      levelSpec: null,
      autoStart: false,
      onReady: () => combatController.startMatch(settingsStore.get("versusDifficulty") || "normal", selArena),
    });
  },
  onNextLevel: async () => {
    const cur = combatController?.currentLevel;
    const nextLvl = cur ? ARCADE_LADDER.find((l) => l.index === cur.index + 1) : ARCADE_LADDER[0];
    if (nextLvl) {
      settingsStore.set("selectedLevelId", nextLvl.id);
      await prepareMatchAndRun({
        levelSpec: nextLvl,
        autoStart: false,
        onReady: () => combatController.startMatch(nextLvl),
      });
    }
  },
  onContinueYes: () => {
    combatController?.acceptContinue();
  },
  onContinueNo: () => {
    combatController?.declineContinue();
  },
  onEnterPractice: async () => {
    if (isTouchDevice) enterFullscreenAndLandscape(false);
    if (networkClient.roomCode) networkClient.leaveRoom();
    hud.hideMenu();
    const selArena = settingsStore.get("selectedArenaId") || "twilight_courtyard";
    await prepareMatchAndRun({
      levelSpec: null,
      autoStart: false,
      onReady: () => combatController.startPractice(selArena),
    });
  },
  onTogglePracticeMode: () => {
    if (!combatController || combatController.netMode !== "offline") return;
    if (combatController.isPractice) {
      const lvl = combatController.currentLevel || getLevelById(settingsStore.get("selectedLevelId"));
      combatController.startMatch(lvl, settingsStore.get("selectedArenaId") || "twilight_courtyard");
    } else {
      combatController.startPractice(settingsStore.get("selectedArenaId") || "twilight_courtyard");
    }
  },
  onRestartMatch: () => {
    if (!combatController) return;
    if (combatController.netMode === "online_host") {
      networkClient.requestStartMatch();
      return;
    }
    if (combatController.netMode === "online_guest") return;
    const selArena = settingsStore.get("selectedArenaId") || "twilight_courtyard";
    if (combatController.isPractice) combatController.startPractice(selArena);
    else combatController.startMatch(combatController.currentLevel, selArena);
  },
  onReturnToMenu: () => {
    hud.closeIngameSettings();
    if (networkClient.roomCode) {
      networkClient.leaveRoom();
      hud.updateMultiplayerLobby(null);
      hud.setMpStatus("Left multiplayer room.");
    }
    combatController?.enterMenuMode();
    hud.syncRosterMenuUI(settingsStore.get("selectedCharacter"), settingsStore.get("selectedOpponent"));
    hud.showMenu();
  },
  onPauseToggle: (paused) => combatController?.setPaused(paused),
  onSettingChange: (key, val) => {
    settingsStore.set(key, val);
    applyAllSettings();
    hud.syncArenaLabel?.(settingsStore.get("selectedArenaId") || "twilight_courtyard");
  },
  onResetSettings: () => {
    settingsStore.reset();
    applyAllSettings();
    hud.syncArenaLabel?.(settingsStore.get("selectedArenaId") || "twilight_courtyard");
    hud.syncRosterMenuUI(settingsStore.get("selectedCharacter"), settingsStore.get("selectedOpponent"));
  },
  onMpCreateRoom: async (name) => {
    hud.setMpStatus("Connecting to multiplayer server...");
    const arenaId = settingsStore.get("selectedArenaId") || "shibuya_gate";
    const ok = await networkClient.createRoom(settingsStore.get("selectedCharacter"), name, arenaId);
    if (!ok) {
      hud.setMpStatus("WebSocket unavailable — launch via play_browser_game.bat (node server.mjs).", true);
    }
  },
  onMpSelectArena: (arenaId) => {
    settingsStore.set("selectedArenaId", arenaId);
    if (networkClient.roomCode && networkClient.role === "host") {
      networkClient.updateConfig({ arenaId });
    }
  },
  onTrainingAction: (act) => {
    if (!combatController?.isPractice) return;
    const cfg = combatController.trainingConfig;
    if (act === "cycle_dummy") {
      const order = ["PASSIVE", "AUTO_GUARD", "COUNTER_ON_HIT"];
      const next = order[(order.indexOf(cfg.dummyMode) + 1) % order.length];
      combatController.setTrainingOption("dummyMode", next);
    } else if (act === "toggle_meter") {
      combatController.setTrainingOption("meterMode", cfg.meterMode === "AUTO_MAX_CE_ULT" ? "NORMAL" : "AUTO_MAX_CE_ULT");
    } else if (act === "toggle_telemetry") {
      combatController.setTrainingOption("telemetryEnabled", !cfg.telemetryEnabled);
    }
  },
  onResetTraining: (forceCorner = null) => {
    if (combatController?.isPractice) {
      combatController.resetTrainingPositions(forceCorner);
    }
  },
  onMpJoinRoom: async (code, name) => {
    const clean = String(code || "").trim().toUpperCase();
    if (!clean) {
      hud.setMpStatus("Enter a valid 4-letter room code.", true);
      return;
    }
    hud.setMpStatus(`Joining room ${clean}...`);
    const ok = await networkClient.joinRoom(clean, settingsStore.get("selectedCharacter"), name);
    if (!ok) {
      hud.setMpStatus("WebSocket unavailable — launch via play_browser_game.bat (node server.mjs).", true);
    }
  },
  onMpLeaveRoom: () => {
    networkClient.leaveRoom();
    hud.updateMultiplayerLobby(null);
    hud.setMpStatus("Left room.");
  },
  onMpStartMatch: () => {
    networkClient.requestStartMatch();
  },
  onMpUpdateName: (name) => {
    if (networkClient.roomCode) networkClient.updateConfig({ name });
  },
  onMpCopyInvite: async () => {
    const url = buildShareInviteUrl(networkClient.roomCode);
    try {
      await navigator.clipboard.writeText(url);
      hud.setMpStatus(`Copied invite link: ${url}`);
    } catch (_) {
      hud.setMpStatus(`Share link: ${url}`);
    }
  },
});

combatController = new CombatController({
  scene,
  arena,
  cameraController,
  vfxManager,
  audioManager,
  inputManager,
  hud,
  networkClient,
  onLevelComplete: (levelId, won, hpRatio) => {
    saveLevelResult(levelId, won, hpRatio);
    hud.renderLevelsGrid();
    hud.syncRosterMenuUI(settingsStore.get("selectedCharacter"), settingsStore.get("selectedOpponent"));
  },
});

// Wire Multiplayer Lobby lifecycle events cleanly
networkClient.on("room_update", (room) => {
  hud.updateMultiplayerLobby(room, networkClient.role, buildShareInviteUrl(room?.code));
  if (room?.guest) {
    hud.setMpStatus(
      networkClient.role === "host"
        ? `${room.guest.name} joined! Click START 1V1 DUEL when ready.`
        : `Connected to ${room.host?.name || "Host"}'s room! Waiting for Host to start...`
    );
  } else if (room) {
    hud.setMpStatus(`Room ${room.code} active — waiting for friend to join...`);
  }
});

networkClient.on("room_error", (msg) => {
  hud.setMpStatus(msg || "Could not join room.", true);
});

networkClient.on("peer_left", (reason) => {
  hud.updateMultiplayerLobby(networkClient.roomState, networkClient.role, buildShareInviteUrl(networkClient.roomCode));
  if (!combatController.inMenu) {
    combatController.enterMenuMode();
    hud.showMenu();
    hud.switchMenuTab("multi");
  }
  hud.setMpStatus(reason || "Opponent disconnected.", true);
});

networkClient.on("match_start", async (room) => {
  if (!room?.host || !room?.guest) return;
  hud.hideMenu();
  const selArena = room.arenaId || settingsStore.get("selectedArenaId") || "twilight_courtyard";
  await prepareMatchAndRun({
    levelSpec: null,
    explicitP1: room.host,
    explicitP2: room.guest,
    autoStart: false,
    onReady: () => combatController.startMultiplayerMatch(networkClient.role, selArena),
  });
});

applyAllSettings();
hud.syncArenaLabel?.(settingsStore.get("selectedArenaId") || "twilight_courtyard");
const __perfFrameSamples = [];
const __perfStats = {
  enabled: true,
  overlayVisible: false,
  peakCalls: 0,
  peakTriangles: 0,
  maxFrameMs: 0,
  lastCalls: 0,
  lastTriangles: 0,
  reset() {
    __perfFrameSamples.length = 0;
    this.peakCalls = 0;
    this.peakTriangles = 0;
    this.maxFrameMs = 0;
  },
  snapshot() {
    const n = __perfFrameSamples.length;
    const sum = n > 0 ? __perfFrameSamples.reduce((a, b) => a + b, 0) : 0;
    const avgMs = n > 0 ? sum / n : 16.67;
    const sorted = n > 0 ? [...__perfFrameSamples].sort((a, b) => b - a) : [0];
    const tailCount = Math.max(1, Math.ceil(n * 0.01));
    let tailSum = 0;
    for (let i = 0; i < tailCount; i++) tailSum += sorted[i];
    const worst1PctMs = n > 0 ? tailSum / tailCount : 0;
    return {
      sampleCount: n,
      avgFps: Number((1000 / Math.max(1, avgMs)).toFixed(2)),
      avgFrameMs: Number(avgMs.toFixed(2)),
      worst1PctMs: Number(worst1PctMs.toFixed(2)),
      maxFrameMs: Number(this.maxFrameMs.toFixed(2)),
      calls: this.lastCalls,
      peakCalls: this.peakCalls,
      triangles: this.lastTriangles,
      peakTriangles: this.peakTriangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      programs: renderer.info.programs?.length ?? 0,
    };
  },
  toggleOverlay(force) {
    this.overlayVisible = typeof force === "boolean" ? force : !this.overlayVisible;
    let el = document.getElementById("perf-stats-overlay");
    if (this.overlayVisible && !el) {
      el = document.createElement("div");
      el.id = "perf-stats-overlay";
      el.style.cssText =
        "position:fixed;top:52px;left:10px;z-index:9999;background:rgba(8,12,24,0.82);color:#9bf2ff;font:600 11px/1.35 monospace;padding:6px 9px;border:1px solid rgba(90,210,255,0.4);border-radius:6px;pointer-events:none;white-space:pre;";
      document.body.appendChild(el);
    }
    if (el) el.style.display = this.overlayVisible ? "block" : "none";
    return this.overlayVisible;
  },
};
window.__PERF_STATS__ = __perfStats;
window.__jjkArena = {
  combatController,
  cameraController,
  camera,
  hud,
  inputManager,
  renderer,
  scene,
  arena,
  vfxManager,
  settingsStore,
  adaptivePerf,
  loadedGltfs,
};
networkClient.fetchNetInfo().then((info) => {
  cachedNetInfo = info;
  if (networkClient.roomState) {
    hud.updateMultiplayerLobby(networkClient.roomState, networkClient.role, buildShareInviteUrl(networkClient.roomCode));
  }
});

window.addEventListener("pointerdown", () => audioManager.unlock(), { passive: true });
if (isTouchDevice) {
  const autoFsOnGesture = (e) => {
    if (e.target?.closest?.("input, textarea, #btn-fullscreen, #btn-menu-fullscreen, #loading-screen")) return;
    if (!getFullscreenElement()) enterFullscreenAndLandscape(false);
  };
  window.addEventListener("click", autoFsOnGesture, { passive: true });
}
audioManager.setVoiceChangeHandler(() => {
  if (!hud.voiceModal?.classList.contains("hidden")) hud.renderVoiceList();
});

let assetsReady = false;
let loaderDismissScheduled = false;
let loaderGestureSatisfied = isStandaloneDisplay();
let loaderFsPromise = null;

function updateLoaderPromptUI() {
  if (!loaderFsPrompt) return;
  const fsActive = !!getFullscreenElement() || isStandaloneDisplay();
  loaderFsPrompt.classList.toggle("active", fsActive || (loaderGestureSatisfied && !userExitedFullscreen));
  loaderFsPrompt.classList.toggle("ready", assetsReady && !fsActive && !loaderGestureSatisfied);

  if (fsActive) {
    loaderFsPrompt.textContent = assetsReady
      ? "FULLSCREEN ACTIVE · ENTERING ARENA..."
      : "FULLSCREEN ACTIVE · LOADING ASSETS...";
  } else if (userExitedFullscreen) {
    loaderFsPrompt.textContent = assetsReady
      ? "READY · TAP TO ENTER ARENA"
      : "WINDOWED MODE · LOADING ASSETS...";
  } else if (assetsReady) {
    loaderFsPrompt.textContent = (document.fullscreenEnabled || document.webkitFullscreenEnabled)
      ? "READY! TAP OR CLICK ANYWHERE FOR FULLSCREEN"
      : "READY! TAP OR CLICK ANYWHERE TO ENTER";
  } else {
    loaderFsPrompt.textContent = "TAP OR CLICK ANYWHERE FOR FULLSCREEN";
  }
}

function dismissLoadingScreenNow() {
  if (loaderDismissScheduled || loadingScreen.classList.contains("hidden")) return;
  loaderDismissScheduled = true;
  loadingScreen.classList.add("hidden");
  updateViewportSize();
}

async function handleLoaderScreenTouchOrClick(e, source = "click") {
  if (loadingScreen.classList.contains("hidden")) return;
  if (e.target?.closest?.("#loader-skip-btn")) return;

  audioManager.unlock();
  userExitedFullscreen = false;
  loaderGestureSatisfied = true;

  let fsActive = !!getFullscreenElement() || isStandaloneDisplay();
  if (loaderFsPromise) {
    fsActive = (await loaderFsPromise) || !!getFullscreenElement();
  } else if (!fsActive && hasActiveUserGesture()) {
    loaderFsPromise = enterFullscreenAndLandscape(true).finally(() => {
      loaderFsPromise = null;
    });
    fsActive = (await loaderFsPromise) || !!getFullscreenElement();
  } else if (isTouchDevice && screen.orientation?.lock) {
    screen.orientation.lock("landscape").catch(() => { });
  }

  updateLoaderPromptUI();
  const fsSupported = Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  // Defer dismissing on touchend if fullscreen waited for trailing click activation
  if (source === "touchend" && fsSupported && !fsActive) return;

  if (assetsReady) {
    dismissLoadingScreenNow();
  }
}

loadingScreen?.addEventListener("touchend", (e) => {
  if (e.target?.closest?.("#loader-skip-btn")) return;
  if (!hasActiveUserGesture()) return;
  handleLoaderScreenTouchOrClick(e, "touchend");
}, { passive: true });
loadingScreen?.addEventListener("click", (e) => handleLoaderScreenTouchOrClick(e, "click"));

loaderSkipBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  audioManager.unlock();
  userExitedFullscreen = true;
  loaderGestureSatisfied = true;
  updateLoaderPromptUI();
  if (assetsReady) {
    dismissLoadingScreenNow();
  }
});

window.addEventListener("keydown", (e) => {
  if (!loadingScreen.classList.contains("hidden")) {
    if (e.code === "Enter" || e.code === "Space") {
      e.preventDefault();
      handleLoaderScreenTouchOrClick(e);
    }
    return;
  }
  if (e.target?.tagName === "INPUT" || e.target?.tagName === "TEXTAREA") return;
  audioManager.unlock();
  if (combatController?.matchPhase === "continue" && !combatController?.inMenu) {
    if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      combatController.acceptContinue();
      return;
    }
    if (e.code === "Escape") {
      e.preventDefault();
      combatController.declineContinue();
      return;
    }
  }
  if (e.code === "F9") {
    e.preventDefault();
    __perfStats.toggleOverlay();
    return;
  }
  if (animLabSandbox && !combatController?.inMenu && !combatController?.isPaused) {
    if (animLabSandbox.handleKeyDown(e)) return;
  }
  if (hud?.isCharSelectOpen?.()) {
    if (hud.handleCharSelectKeyDown(e)) return;
  }
  if (e.code === "Escape" && !combatController?.inMenu) {
    inputManager.clearHolds();
    if (!hud.settingsModal.classList.contains("hidden")) {
      hud.closeIngameSettings();
    } else {
      hud.openIngameSettings();
    }
    return;
  }
  if ((e.code === "F2" || e.code === "Backspace") && combatController?.isPractice && !combatController?.inMenu && !combatController?.isPaused) {
    e.preventDefault();
    combatController.resetTrainingPositions();
    return;
  }
  inputManager.handleKeyDown(e.code, e.repeat, () => e.preventDefault());
});
window.addEventListener("keyup", (e) => {
  if (e.target?.tagName === "INPUT" || e.target?.tagName === "TEXTAREA") return;
  inputManager.handleKeyUp(e.code);
});
window.addEventListener("blur", () => inputManager.clearHolds());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) inputManager.clearHolds();
});

const gltfLoader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath("./node_modules/three/examples/jsm/libs/draco/gltf/");
dracoLoader.setWorkerLimit?.(2);
dracoLoader.preload?.();
gltfLoader.setDRACOLoader(dracoLoader);
const loadGltf = (url) => new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));

// Part 6: Lazy asset table & device-aware LRU cache (instant CharSelect switching + bounded RAM)
const CHAR_GLB_URLS = {
  gojo: "./assets/gojo_satoru_game.glb?v=opt1",
  sukuna: "./assets/sukuna_game.glb?v=opt1",
  awakened_sukuna: "./assets/sukuna_game.glb?v=opt1",
  toji: "./assets/Toji_Fushiguro.glb?v=orig2",
  iron_man: "./assets/iron_man_game.glb?v=opt1",
  luffy: "./assets/luffy_game.glb?v=opt1",
  goku: "./assets/goku_game.glb?v=opt1",
  naruto: "./assets/naruto_game.glb?v=orig2",
  spiderman: "./assets/spiderman_game.glb?v=spidey2",
  kratos: "./assets/kratos_game.glb?v=orig2",
};
const DEVICE_RAM_GB = Number(navigator.deviceMemory) || (isTouchDevice ? 4 : 8);
const MAX_GLTF_LRU = DEVICE_RAM_GB <= 3 ? 4 : DEVICE_RAM_GB <= 6 ? 7 : 10;
const pendingGltfLoads = new Map();
const combatClipsCache = new Map();
const assetAuditReport = {};
window.__ASSET_AUDIT__ = assetAuditReport;

function loadCombatClipsCached(clipUrl) {
  if (!clipUrl) return Promise.resolve(null);
  if (combatClipsCache.has(clipUrl)) return combatClipsCache.get(clipUrl);
  const p = loadGltf(clipUrl).catch((err) => {
    combatClipsCache.delete(clipUrl);
    console.warn(`Optional combat clip pack failed (${clipUrl}):`, err);
    return null;
  });
  combatClipsCache.set(clipUrl, p);
  return p;
}

function getAssetCacheKey(charId) {
  if (!charId) return "gojo";
  if (charId === "awakened_sukuna") return "sukuna";
  if (CHAR_GLB_URLS[charId]) return charId;
  const prof = getCharacterProfile(charId);
  const mk = prof?.moveSetKey;
  if (mk && CHAR_GLB_URLS[mk]) return mk === "awakened_sukuna" ? "sukuna" : mk;
  return "gojo";
}

function touchGltfLru(key) {
  const existing = loadedGltfs.get(key);
  if (!existing) return null;
  loadedGltfs.delete(key);
  loadedGltfs.set(key, existing);
  return existing;
}

function evictUnusedGltfs(protectedKeys = []) {
  const keepSet = new Set(protectedKeys.filter(Boolean));
  if (combatController?.player?.characterId) keepSet.add(getAssetCacheKey(combatController.player.characterId));
  if (combatController?.enemy?.characterId) keepSet.add(getAssetCacheKey(combatController.enemy.characterId));

  while (loadedGltfs.size > MAX_GLTF_LRU) {
    let victimKey = null;
    for (const k of loadedGltfs.keys()) {
      if (!keepSet.has(k)) {
        victimKey = k;
        break;
      }
    }
    if (!victimKey) break;
    const evicted = loadedGltfs.get(victimKey);
    loadedGltfs.delete(victimKey);
    disposeGltfAsset(evicted);
  }
}

async function ensureFighterGltf(charId) {
  const key = getAssetCacheKey(charId);
  const cached = touchGltfLru(key);
  if (cached) return cached;
  if (pendingGltfLoads.has(key)) return pendingGltfLoads.get(key);

  const url = CHAR_GLB_URLS[key] || CHAR_GLB_URLS.gojo;
  const clipUrl = !ANIM_LAB_MODE ? COMBAT_CLIP_URLS[key] : null;
  const prom = Promise.all([loadGltf(url), clipUrl ? loadCombatClipsCached(clipUrl) : Promise.resolve(null)])
    .then(([g, clipGltf]) => {
      if (clipGltf?.animations?.length) {
        g.animations = g.animations || [];
        const existingNames = new Set(g.animations.map((a) => a?.name));
        for (const clip of clipGltf.animations) {
          if (clip && !existingNames.has(clip.name)) {
            g.animations.push(clip);
            existingNames.add(clip.name);
          }
        }
      }
      prepareGltfAssetResources(g, key);
      assetAuditReport[key] = g.__assetAudit;
      loadedGltfs.set(key, g);
      pendingGltfLoads.delete(key);
      return g;
    })
    .catch((err) => {
      pendingGltfLoads.delete(key);
      console.error(`Failed loading fighter GLB (${key}):`, err);
      return null;
    });
  pendingGltfLoads.set(key, prom);
  return prom;
}
window.__jjkArena.ensureFighterGltf = ensureFighterGltf;
window.__jjkArena.CHAR_GLB_URLS = CHAR_GLB_URLS;

async function ensureMatchGltfs(pCharId, eCharId) {
  const k1 = getAssetCacheKey(pCharId);
  const k2 = getAssetCacheKey(eCharId);
  if (k1 === k2) {
    await ensureFighterGltf(k1);
  } else {
    await Promise.all([ensureFighterGltf(k1), ensureFighterGltf(k2)]);
  }
}

let prefetchScheduled = false;
function scheduleBackgroundRosterPrefetch() {
  if (prefetchScheduled || !navigator.onLine) return;
  prefetchScheduled = true;
  const order = ["luffy", "goku", "gojo", "naruto", "sukuna", "toji", "iron_man", "spiderman", "kratos"];
  let idx = 0;

  const stepNext = () => {
    if (idx >= order.length || loadedGltfs.size >= MAX_GLTF_LRU) return;
    if (!combatController?.inMenu || pendingGltfLoads.size > 0) {
      setTimeout(stepNext, 900);
      return;
    }
    const nextId = order[idx++];
    const key = getAssetCacheKey(nextId);
    if (loadedGltfs.has(key)) {
      stepNext();
      return;
    }
    ensureFighterGltf(nextId)
      .catch(() => null)
      .finally(() => {
        if ("requestIdleCallback" in window) {
          window.requestIdleCallback(() => setTimeout(stepNext, 180), { timeout: 1500 });
        } else {
          setTimeout(stepNext, 260);
        }
      });
  };

  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(() => setTimeout(stepNext, 750), { timeout: 2000 });
  } else {
    setTimeout(stepNext, 950);
  }
}

const initLevel = ANIM_LAB_MODE ? null : getLevelById(settingsStore.get("selectedLevelId"));
const initChars = ANIM_LAB_MODE ? { pCharId: "gojo", eCharId: "gojo" } : resolveMatchCharIds(initLevel);
loaderBar.style.width = "28%";
loaderText.textContent = ANIM_LAB_MODE
  ? "Loading Isolated Animation Lab (test_fighter)..."
  : `Loading ${getCharacterProfile(initChars.pCharId).name} 3D Rig...`;

ensureMatchGltfs(initChars.pCharId, initChars.eCharId).then(async () => {
  if (ANIM_LAB_MODE) {
    loaderBar.style.width = "64%";
    loaderText.textContent = "Loading Staged Mocap Clips (web/assets/anims_staging/)...";
    const { AnimLabSandbox } = await import("./src/AnimLabSandbox.js");
    animLabSandbox = new AnimLabSandbox({
      scene,
      renderer,
      cameraController,
      combatController,
      vfxManager,
      audioManager,
      hud,
    });
    await animLabSandbox.loadStagingBundle(gltfLoader);
    loaderBar.style.width = "84%";
    loaderText.textContent = "Initializing Sandbox Rig & Shaders...";
    buildMatchFighters(
      false,
      null,
      { charId: "gojo", name: "TEST FIGHTER" },
      { charId: "gojo", name: "SANDBOX DUMMY" }
    );
    await combatController.prewarmShaders(renderer, camera);
    combatController.startPractice("twilight_courtyard");
    arena.setAnimLabOptimization?.(true);
    applyGraphicsProfile(adaptivePerf.getProfile());
    combatController.setTrainingOption("dummyMode", "PASSIVE");
    combatController.setTrainingOption("meterMode", "AUTO_MAX_CE_ULT");
    combatController.player.reset(-1.3, 0, Math.PI / 2, 1000);
    combatController.enemy.reset(1.5, 0, -Math.PI / 2, 1000);
    cameraController.resetBehindPlayer(combatController.player, combatController.enemy);
    animLabSandbox.bindToFighter(combatController.player);
    animLabSandbox.mountHudBar();
    window.__jjkArena.animLab = animLabSandbox;
    hud.hideMenu();
    __perfStats.peakCalls = 0;
    __perfStats.peakTriangles = 0;
    assetsReady = true;
    loaderBar.style.width = "100%";
    loaderText.textContent = "Animation Lab Ready!";
    dismissLoadingScreenNow();
    return;
  }

  loaderBar.style.width = "76%";
  loaderText.textContent = "Pre-warming WebGL Shaders & Arena...";
  buildMatchFighters(false, initLevel);
  await combatController.prewarmShaders(renderer, camera);
  assetsReady = true;
  loaderBar.style.width = "100%";
  loaderText.textContent = "Special Grade Sanctum Ready!";
  hud.syncRosterMenuUI(settingsStore.get("selectedCharacter"), settingsStore.get("selectedOpponent"));
  hud.showMenu();

  // Check ?room=XXXX invite link parameter cleanly!
  const urlRoom = new URLSearchParams(window.location.search).get("room");
  if (urlRoom) {
    const codeInp = document.getElementById("mp-code-input");
    if (codeInp) codeInp.value = urlRoom.toUpperCase();
    hud.switchMenuTab("multi");
    hud.setMpStatus(`Invite code "${urlRoom.toUpperCase()}" pre-filled! Pick your fighter & click JOIN ROOM.`);
  }

  updateLoaderPromptUI();
  if (getFullscreenElement() || isStandaloneDisplay() || loaderGestureSatisfied) {
    setTimeout(dismissLoadingScreenNow, 240);
  }
  scheduleBackgroundRosterPrefetch();
}).catch((err) => {
  console.error("GLB load error:", err);
  loaderText.textContent = "Failed to load fighter GLBs. Run play_browser_game.bat.";
});

function updateViewportSize() {
  const w = window.visualViewport?.width || window.innerWidth;
  const h = window.visualViewport?.height || window.innerHeight;
  const aspect = w / Math.max(1, h);
  camera.aspect = aspect;
  camera.fov = aspect < 1.0 ? 64 : 54;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(adaptivePerf.computeEffectivePixelRatio(window.devicePixelRatio || 1));
  renderer.setSize(w, h, false);
}

updateViewportSize();
window.addEventListener("resize", updateViewportSize);
window.addEventListener("orientationchange", () => {
  updateViewportSize();
  setTimeout(updateViewportSize, 160);
  setTimeout(updateViewportSize, 420);
});
window.visualViewport?.addEventListener("resize", updateViewportSize);

const handleFullscreenChange = () => {
  hud?.syncFullscreenUI(!!getFullscreenElement());
  updateViewportSize();
  setTimeout(updateViewportSize, 150);
  setTimeout(updateViewportSize, 380);
};
document.addEventListener("fullscreenchange", handleFullscreenChange);
document.addEventListener("webkitfullscreenchange", handleFullscreenChange);

// Attempt unprompted fullscreen only when permitted (e.g. Android installed PWA / WebView)
if (isTouchDevice && window.matchMedia?.("(display-mode: fullscreen)")?.matches) {
  screen.orientation?.lock?.("landscape").catch(() => { });
}

let lastRafMs = performance.now();
let framePacingAccumMs = 1000 / 60;
let prevPerfMs = performance.now();
let perfHudAccum = 0;
let renderFrameIndex = 0;

function animate() {
  requestAnimationFrame(animate);
  const nowMs = performance.now();
  const rafDeltaMs = Math.max(0.1, nowMs - lastRafMs);
  lastRafMs = nowMs;
  if (document.hidden) {
    prevPerfMs = nowMs;
    return;
  }

  // Drift-compensated frame pacer: locks smooth 60 FPS across 60Hz, 120Hz & 144Hz displays without dropping 60Hz VSync
  const userCap = Number(settingsStore.get("targetFps") ?? 60);
  const inMenuState = !!combatController?.inMenu;
  const effectiveCap = inMenuState ? (userCap > 0 ? Math.min(userCap, 40) : 45) : userCap;
  const minFrameMs = effectiveCap > 0 ? 1000 / effectiveCap : 0;
  if (minFrameMs > 0) {
    framePacingAccumMs = Math.min(minFrameMs * 2.0, framePacingAccumMs + rafDeltaMs);
    if (framePacingAccumMs + 0.65 < minFrameMs) return;
    framePacingAccumMs = Math.max(0, framePacingAccumMs - minFrameMs);
  }

  const rawDt = Math.max(0.001, (nowMs - prevPerfMs) / 1000);
  prevPerfMs = nowMs;

  const activeGfx = adaptivePerf.getProfile();
  const isFightActive = !combatController.inMenu && !combatController.isPaused;
  adaptivePerf.recordFrame(rawDt, isFightActive);
  const tuning = adaptivePerf.getGameplayTuning(combatController.localFighter, combatController.remoteFighter);
  combatController.applyAdaptiveTuning(tuning, activeGfx);

  // Deterministic clamped sub-stepping ensures crisp hitboxes, lunge dashes & parries even during FPS drops!
  const simDt = Math.min(rawDt, 0.05);
  const subSteps = simDt > 0.022 ? Math.min(tuning.maxSubSteps || 3, Math.ceil(simDt / 0.018)) : 1;
  const stepDt = simDt / subSteps;

  for (let i = 0; i < subSteps; i++) {
    if (isFightActive) {
      inputManager.tick(stepDt);
    }
    combatController.update(stepDt, { skipVisualHudUpdate: i < subSteps - 1 });
  }

  perfHudAccum += rawDt;
  if (perfHudAccum >= 0.4) {
    perfHudAccum = 0;
    hud?.updatePerfTelemetry?.(adaptivePerf.getStatusSummary(), adaptivePerf.activeTier, "", activeGfx.summary);
  }

  if (voiceSubTimer > 0) {
    voiceSubTimer -= simDt;
    if (voiceSubTimer <= 0) {
      voiceSubEl.classList.remove("visible");
    }
  }

  renderFrameIndex += 1;
  const shadowSkip = activeGfx.shadowSkipFrames || 1;
  if (activeGfx.shadowsEnabled && shadowSkip > 1) {
    renderer.shadowMap.needsUpdate = (renderFrameIndex % shadowSkip === 0);
  }
  renderer.render(scene, camera);

  if (__perfStats.enabled) {
    const frameMs = rawDt * 1000;
    if (frameMs > 0 && frameMs < 500) {
      __perfFrameSamples.push(frameMs);
      if (__perfFrameSamples.length > 600) __perfFrameSamples.shift();
      if (frameMs > __perfStats.maxFrameMs) __perfStats.maxFrameMs = frameMs;
    }
    const rc = renderer.info.render.calls;
    const rt = renderer.info.render.triangles;
    __perfStats.lastCalls = rc;
    __perfStats.lastTriangles = rt;
    if (rc > __perfStats.peakCalls) __perfStats.peakCalls = rc;
    if (rt > __perfStats.peakTriangles) __perfStats.peakTriangles = rt;
    if (__perfStats.overlayVisible) {
      const el = document.getElementById("perf-stats-overlay");
      if (el) {
        const s = __perfStats.snapshot();
        el.textContent =
          `FPS ${s.avgFps} (${s.avgFrameMs}ms) | 1%Low ${s.worst1PctMs}ms | Max ${s.maxFrameMs}ms\n` +
          `Calls ${s.calls} (pk ${s.peakCalls}) | Tris ${s.triangles} (pk ${s.peakTriangles})\n` +
          `Geos ${s.geometries} | Tex ${s.textures} | Shaders ${s.programs}`;
      }
    }
  }
}

requestAnimationFrame(animate);
