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
import { getCharacterProfile, getRivalCharacterId } from "./src/CharacterCatalog.js";
import { PLAY_LEVELS, getLevelById, saveLevelResult } from "./src/LevelCatalog.js";
import { SettingsStore } from "./src/SettingsStore.js";
import { AdaptivePerformanceManager, probeBrowserHardware } from "./src/AdaptivePerformanceManager.js";

const canvas = document.getElementById("game-canvas");
const loadingScreen = document.getElementById("loading-screen");
const loaderBar = document.getElementById("loader-bar");
const loaderText = document.getElementById("loader-text");
const loaderFsPrompt = document.getElementById("loader-fs-prompt");
const loaderSkipBtn = document.getElementById("loader-skip-btn");
const voiceSubEl = document.getElementById("voice-subtitle");

const isTouchDevice =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
  window.matchMedia?.("(pointer: coarse)")?.matches ||
  navigator.maxTouchPoints > 0;

// Keep crisp WebGL2 MSAA & high-DPI scaling across desktop and Android devices (cap at 2x for 60fps clarity)
const maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2.0);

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
          try { await req.call(el); } catch (_) {}
        }
      }
    }
  }
  if (isTouchDevice && screen.orientation?.lock) {
    screen.orientation.lock("landscape").catch(() => {});
  }
  hud?.syncFullscreenUI(!!getFullscreenElement());
  return !!getFullscreenElement();
}

async function toggleFullscreenMode() {
  if (getFullscreenElement()) {
    userExitedFullscreen = true;
    const exitFn = document.exitFullscreen || document.webkitExitFullscreen;
    try { await exitFn?.call(document); } catch (_) {}
    try { screen.orientation?.unlock?.(); } catch (_) {}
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
  const effDpr = adaptivePerf.computeEffectivePixelRatio(window.devicePixelRatio || 1);
  renderer.setPixelRatio(effDpr);
  const w = window.visualViewport?.width || window.innerWidth;
  const h = window.visualViewport?.height || window.innerHeight;
  renderer.setSize(w, h, false);

  renderer.shadowMap.enabled = !!profile.shadowsEnabled;
  const skip = profile.shadowSkipFrames || 1;
  renderer.shadowMap.autoUpdate = !!profile.shadowsEnabled && skip <= 1;
  if (profile.shadowsEnabled) renderer.shadowMap.needsUpdate = true;

  scene.environmentIntensity = profile.envMapIntensity ?? 0.65;
  arena.setQualityProfile?.(profile);
  vfxManager.setQualityScale?.(profile.vfxScale ?? 1.0);
  combatController?.player?.setQualityProfile?.(profile);
  combatController?.enemy?.setQualityProfile?.(profile);
  hud?.setMaxPopupCount?.(profile.maxPopupCount ?? 12);
  hud?.updatePerfTelemetry?.(
    adaptivePerf.getStatusSummary(),
    adaptivePerf.activeTier,
    `${hwProfile.cores || 4}T · ${hwProfile.gpuTag || adaptivePerf.baselineTier.toUpperCase()}`,
    profile.summary || profile.label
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

function createFighterInstance(id, charId, isPlayer, opponentOverrideCharId = null, displayName = null) {
  const prof = getCharacterProfile(charId);
  const gltf = loadedGltfs.get(charId) || loadedGltfs.get("gojo");
  const isMirrorSameChar = !isPlayer && opponentOverrideCharId === charId;
  return new FighterController(id, displayName || prof.name, scene, gltf, {
    characterId: prof.id,
    moveSetKey: prof.moveSetKey,
    isPlayer,
    preserveMaterials: prof.preserveMaterials,
    mirrorTint: isMirrorSameChar,
    defaultMasked: prof.defaultMasked,
    heavenlyRestriction: prof.heavenlyRestriction,
    dashCdMult: prof.dashCdMult,
    staggerResist: prof.staggerResist,
    maxHp: prof.maxHp,
    speedMult: prof.speedMult,
    damageMult: prof.damageMult,
    powerUpMult: prof.powerUpMult,
    auraHex: prof.theme.primaryHex,
    useContactShadow: false,
    maxAnisotropy,
    energyOpts: { ...prof.energyOpts },
  });
}

function buildMatchFighters(autoStart = false, levelSpec = null, explicitP1 = null, explicitP2 = null) {
  if (!loadedGltfs.size) return;
  const pCharId = explicitP1?.charId || settingsStore.get("selectedCharacter");
  const oppSel = settingsStore.get("selectedOpponent");
  const eCharId =
    explicitP2?.charId ||
    (oppSel !== "auto"
      ? oppSel
      : levelSpec?.enemyCharacterId
      ? levelSpec.enemyCharacterId
      : getRivalCharacterId(pCharId));

  const pFighter = createFighterInstance("player", pCharId, true, null, explicitP1?.name || null);
  const mirrorChar = pCharId === eCharId ? eCharId : null;
  const eFighter = createFighterInstance("enemy", eCharId, false, mirrorChar, explicitP2?.name || null);

  if (levelSpec) {
    combatController.currentLevel = levelSpec;
    combatController.ai.setLevelModifiers(levelSpec);
  }
  const activeGfx = adaptivePerf.getProfile();
  pFighter.setQualityProfile?.(activeGfx);
  eFighter.setQualityProfile?.(activeGfx);
  combatController.setFighters(pFighter, eFighter, autoStart);
}

hud = new CombatHUD(inputManager, {
  getAudioManager: () => audioManager,
  onToggleLock: () => cameraController.toggleLockOn(),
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
  onSelectCharacter: (charId) => {
    settingsStore.set("selectedCharacter", charId);
    hud.syncRosterMenuUI(charId, settingsStore.get("selectedOpponent"));
    if (networkClient.roomCode) {
      networkClient.updateConfig({ charId });
    }
    if (combatController?.inMenu) buildMatchFighters(false);
  },
  onSelectOpponent: (opp) => {
    settingsStore.set("selectedOpponent", opp);
    hud.syncRosterMenuUI(settingsStore.get("selectedCharacter"), opp);
  },
  onPlayLevel: (levelSpec) => {
    if (isTouchDevice) enterFullscreenAndLandscape(false);
    if (networkClient.roomCode) networkClient.leaveRoom();
    settingsStore.set("selectedLevelId", levelSpec.id);
    hud.hideMenu();
    buildMatchFighters(false, levelSpec);
    combatController.startMatch(levelSpec);
  },
  onNextLevel: () => {
    const cur = combatController?.currentLevel;
    const nextLvl = cur ? PLAY_LEVELS.find((l) => l.index === cur.index + 1) : PLAY_LEVELS[0];
    if (nextLvl) {
      settingsStore.set("selectedLevelId", nextLvl.id);
      buildMatchFighters(false, nextLvl);
      combatController.startMatch(nextLvl);
    }
  },
  onEnterPractice: () => {
    if (isTouchDevice) enterFullscreenAndLandscape(false);
    if (networkClient.roomCode) networkClient.leaveRoom();
    hud.hideMenu();
    buildMatchFighters(false, null);
    combatController.startPractice();
  },
  onTogglePracticeMode: () => {
    if (!combatController || combatController.netMode !== "offline") return;
    if (combatController.isPractice) {
      const lvl = combatController.currentLevel || getLevelById(settingsStore.get("selectedLevelId"));
      combatController.startMatch(lvl);
    } else {
      combatController.startPractice();
    }
  },
  onRestartMatch: () => {
    if (!combatController) return;
    if (combatController.netMode === "online_host") {
      networkClient.requestStartMatch();
      return;
    }
    if (combatController.netMode === "online_guest") return;
    if (combatController.isPractice) combatController.startPractice();
    else combatController.startMatch(combatController.currentLevel);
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
  },
  onResetSettings: () => {
    settingsStore.reset();
    applyAllSettings();
    hud.syncRosterMenuUI(settingsStore.get("selectedCharacter"), settingsStore.get("selectedOpponent"));
  },
  onMpCreateRoom: async (name) => {
    hud.setMpStatus("Connecting to multiplayer server...");
    const ok = await networkClient.createRoom(settingsStore.get("selectedCharacter"), name);
    if (!ok) {
      hud.setMpStatus("WebSocket unavailable — launch via play_browser_game.bat (node server.mjs).", true);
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

networkClient.on("match_start", (room) => {
  if (!room?.host || !room?.guest || !loadedGltfs.size) return;
  hud.hideMenu();
  buildMatchFighters(false, null, room.host, room.guest);
  combatController.startMultiplayerMatch(networkClient.role);
});

applyAllSettings();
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
    screen.orientation.lock("landscape").catch(() => {});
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
  if (e.code === "Escape" && !combatController?.inMenu) {
    inputManager.clearHolds();
    if (!hud.settingsModal.classList.contains("hidden")) {
      hud.closeIngameSettings();
    } else {
      hud.openIngameSettings();
    }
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
gltfLoader.setDRACOLoader(dracoLoader);
const loadGltf = (url) => new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));

loaderBar.style.width = "16%";
loaderText.textContent = "Loading Satoru Gojo 3D Rig & Animations...";

Promise.all([
  loadGltf("./assets/gojo_satoru_game.glb").then((g) => {
    loadedGltfs.set("gojo", g);
    loaderBar.style.width = "42%";
    loaderText.textContent = "Summoning King of Curses · Ryomen Sukuna...";
    return g;
  }),
  loadGltf("./assets/sukuna_game.glb").then((g) => {
    loadedGltfs.set("sukuna", g);
    loaderBar.style.width = "70%";
    loaderText.textContent = "Summoning Sorcerer Killer · Toji Fushiguro...";
    return g;
  }),
  loadGltf("./assets/Toji_Fushiguro.glb").then((g) => {
    loadedGltfs.set("toji", g);
    loaderBar.style.width = "92%";
    loaderText.textContent = "Calibrating Shrine, Limitless & Heavenly Restriction...";
    return g;
  }),
]).then(() => {
  assetsReady = true;
  loaderBar.style.width = "100%";
  loaderText.textContent = "Special Grade Sanctum Ready!";
  buildMatchFighters(false, getLevelById(settingsStore.get("selectedLevelId")));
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
  screen.orientation?.lock?.("landscape").catch(() => {});
}

let lastFrameMs = 0;
let prevPerfMs = performance.now();
let perfHudAccum = 0;
let renderFrameIndex = 0;

function animate() {
  requestAnimationFrame(animate);
  const nowMs = performance.now();
  if (document.hidden) {
    prevPerfMs = nowMs;
    return;
  }

  // Respect user FPS Limit & keep menu previews gently capped (~40 FPS) so integrated GPUs stay cool!
  const userCap = Number(settingsStore.get("targetFps") ?? 60);
  const inMenuState = !!combatController?.inMenu;
  const effectiveCap = inMenuState ? (userCap > 0 ? Math.min(userCap, 40) : 45) : userCap;
  const minFrameMs = effectiveCap > 0 ? 1000 / effectiveCap : 0;
  if (minFrameMs > 0 && nowMs - lastFrameMs < minFrameMs - 1.5) return;
  lastFrameMs = nowMs;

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
}

requestAnimationFrame(animate);
