/**
 * game.js
 * Three.js bootstrap for Jujutsu Kaisen: Special Grade 3D Arena Fighter.
 * Supports Singleplayer (Stages & Free Training) AND 1v1 WebSocket Multiplayer (Host & Guest).
 */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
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

const canvas = document.getElementById("game-canvas");
const loadingScreen = document.getElementById("loading-screen");
const loaderBar = document.getElementById("loader-bar");
const loaderText = document.getElementById("loader-text");
const voiceSubEl = document.getElementById("voice-subtitle");

// Probe adapter first so Integrated GPUs skip expensive 4x MSAA + 144Hz over-rendering
const _probeCanvas = document.createElement("canvas");
const _probeGl = _probeCanvas.getContext("webgl2", { powerPreference: "high-performance" });
const _probeExt = _probeGl?.getExtension("WEBGL_debug_renderer_info");
const gpuStr = _probeExt ? _probeGl.getParameter(_probeExt.UNMASKED_RENDERER_WEBGL) || "" : "";
_probeGl?.getExtension("WEBGL_lose_context")?.loseContext();
const isIntegratedGpu = /intel|uhd|iris|radeon\(tm\) graphics|basic render/i.test(gpuStr);
const maxPixelRatio = isIntegratedGpu ? 1.0 : 1.5;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !isIntegratedGpu,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = !isIntegratedGpu;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
const pmremGenerator = new THREE.PMREMGenerator(renderer);
const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;
scene.environmentIntensity = 0.58;
pmremGenerator.dispose();

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.1, 150);

const settingsStore = new SettingsStore();
const arena = new ArenaBuilder(scene);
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

function buildShareInviteUrl(code) {
  if (!code) return "";
  const isLocalHost = /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
  if (isLocalHost && cachedNetInfo?.lanAddresses?.length) {
    const port = window.location.port ? `:${window.location.port}` : "";
    return `${window.location.protocol}//${cachedNetInfo.lanAddresses[0]}${port}/?room=${code}`;
  }
  return `${window.location.origin}/?room=${code}`;
}

function applyAllSettings() {
  const s = settingsStore.data;
  audioManager.setMasterVolume(s.masterVolume);
  audioManager.setSfxVolume(s.sfxVolume);
  audioManager.setVoiceVolume(s.voiceVolume);
  if (audioManager.muted !== !!s.muted) audioManager.toggleMute();
  cameraController.setShakeEnabled(s.cameraShake);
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
    maxHp: prof.maxHp,
    speedMult: prof.speedMult,
    damageMult: prof.damageMult,
    auraHex: prof.theme.primaryHex,
    useContactShadow: isIntegratedGpu,
    energyOpts: { ...prof.energyOpts },
  });
}

function buildMatchFighters(autoStart = false, levelSpec = null, explicitP1 = null, explicitP2 = null) {
  if (!loadedGltfs.size) return;
  const pCharId = explicitP1?.charId || settingsStore.get("selectedCharacter");
  const oppSel = settingsStore.get("selectedOpponent");
  const eCharId = explicitP2?.charId || (oppSel === "auto" ? getRivalCharacterId(pCharId) : oppSel);

  const pFighter = createFighterInstance("player", pCharId, true, null, explicitP1?.name || null);
  const mirrorChar = pCharId === eCharId ? eCharId : null;
  const eFighter = createFighterInstance("enemy", eCharId, false, mirrorChar, explicitP2?.name || null);

  if (levelSpec) {
    combatController.currentLevel = levelSpec;
    combatController.ai.setLevelModifiers(levelSpec);
  }
  combatController.setFighters(pFighter, eFighter, autoStart);
}

hud = new CombatHUD(inputManager, {
  getAudioManager: () => audioManager,
  onToggleLock: () => cameraController.toggleLockOn(),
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
audioManager.setVoiceChangeHandler(() => {
  if (!hud.voiceModal?.classList.contains("hidden")) hud.renderVoiceList();
});

window.addEventListener("keydown", (e) => {
  if (e.target?.tagName === "INPUT" || e.target?.tagName === "TEXTAREA") return;
  audioManager.unlock();
  if (e.code === "Escape" && !combatController?.inMenu) {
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

const gltfLoader = new GLTFLoader();
const loadGltf = (url) => new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));

loaderBar.style.width = "18%";
loaderText.textContent = "Loading Satoru Gojo 3D Rig & Animations...";

Promise.all([
  loadGltf("./assets/gojo_satoru_game.glb").then((g) => {
    loadedGltfs.set("gojo", g);
    loaderBar.style.width = "58%";
    loaderText.textContent = "Summoning King of Curses · Ryomen Sukuna...";
    return g;
  }),
  loadGltf("./assets/sukuna_game.glb").then((g) => {
    loadedGltfs.set("sukuna", g);
    loaderBar.style.width = "88%";
    loaderText.textContent = "Calibrating Shrine, Limitless & Netplay...";
    return g;
  }),
]).then(() => {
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

  setTimeout(() => loadingScreen.classList.add("hidden"), 240);
}).catch((err) => {
  console.error("GLB load error:", err);
  loaderText.textContent = "Failed to load fighter GLBs. Run play_browser_game.bat.";
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const timer = new THREE.Timer();
timer.connect(document);

const minFrameMs = isIntegratedGpu ? 15.8 : 0;
let lastFrameMs = 0;

function animate(timestamp) {
  requestAnimationFrame(animate);
  if (document.hidden) return;
  if (minFrameMs > 0 && timestamp - lastFrameMs < minFrameMs) return;
  lastFrameMs = timestamp;

  timer.update(timestamp);
  const dt = Math.min(timer.getDelta(), 0.05);
  if (!combatController.inMenu && !combatController.isPaused) {
    inputManager.tick(dt);
  }
  combatController.update(dt);
  if (voiceSubTimer > 0) {
    voiceSubTimer -= dt;
    if (voiceSubTimer <= 0) {
      voiceSubEl.classList.remove("visible");
    }
  }
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
