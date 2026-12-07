/**
 * SettingsStore.js
 * Persistent Volume (Master, SFX, Voice), HUD Display Controls,
 * camera shake preference, and selected character / opponent roster choices.
 */

export const DEFAULT_SETTINGS = {
  masterVolume: 0.88,
  sfxVolume: 0.95,
  voiceVolume: 1.0,
  muted: false,
  hudShowAbilities: true,
  hudShowControls: true,
  hudShowDamagePopups: true,
  hudShowCombo: true,
  hudShowBanners: true,
  hudCompactTop: false,
  hudShowJoystick: true,
  hudScale: 1.0,
  hudOpacity: 0.9,
  cameraShake: true,
  cinematicUltCamera: true,
  graphicsQuality: "auto",
  targetFps: 60,
  adaptiveGameplay: true,
  showFpsMeter: false,
  selectedCharacter: "gojo",
  selectedOpponent: "auto",
  selectedLevelId: "level_1",
  selectedArenaId: "twilight_courtyard",
  versusDifficulty: "normal",
};

const SETTINGS_KEY = "JJK_Arena_Settings_v1";

export class SettingsStore {
  constructor() {
    this.data = { ...DEFAULT_SETTINGS };
    this.load();
  }

  load() {
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem(SETTINGS_KEY) : null;
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const k of Object.keys(DEFAULT_SETTINGS)) {
          if (k in parsed && typeof parsed[k] === typeof DEFAULT_SETTINGS[k]) {
            this.data[k] = parsed[k];
          }
        }
      }
    } catch (_) {}
  }

  save() {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.data));
      }
    } catch (_) {}
  }

  get(key) {
    return this.data[key];
  }

  set(key, val) {
    if (!(key in DEFAULT_SETTINGS)) return;
    this.data[key] = val;
    this.save();
  }

  reset() {
    this.data = { ...DEFAULT_SETTINGS };
    this.save();
    return this.data;
  }
}
