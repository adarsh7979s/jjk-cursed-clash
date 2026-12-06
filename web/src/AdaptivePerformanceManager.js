/**
 * AdaptivePerformanceManager.js
 * Hardware GPU/CPU/Memory capability detector, dynamic frame-time hysteresis scaler,
 * and adaptive gameplay tuning (parry/buffer/assist forgiveness + fair pacing) so
 * Cursed Clash Arena stays fluid across high-end desktops, laptops, and mobile devices.
 */

export const TIER_ORDER = ["low", "medium", "high", "ultra"];

export const QUALITY_PROFILES = {
  low: {
    id: "low",
    label: "LOW · MAX FPS",
    summary: "1.0x Res · 512px Basic Shadows · Max FPS",
    dprCap: 1.0,
    renderScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 512,
    shadowType: "basic",
    shadowSkipFrames: 2,
    envMapIntensity: 0.56,
    lanternLights: false,
    fighterLights: false,
    moteRatio: 0.35,
    starRatio: 0.45,
    vfxScale: 0.60,
    maxPopupCount: 6,
    hudSkipFrames: 2,
  },
  medium: {
    id: "medium",
    label: "MEDIUM · BALANCED",
    summary: "1.25x DPR Cap · 1024px PCF Shadows · Balanced 60",
    dprCap: 1.25,
    renderScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowType: "pcf",
    shadowSkipFrames: 2,
    envMapIntensity: 0.64,
    lanternLights: false,
    fighterLights: false,
    moteRatio: 0.68,
    starRatio: 0.72,
    vfxScale: 0.85,
    maxPopupCount: 10,
    hudSkipFrames: 1,
  },
  high: {
    id: "high",
    label: "HIGH · CRISP 60",
    summary: "1.5x DPR Cap · 2048px PCFSoft Shadows · Crisp 60",
    dprCap: 1.5,
    renderScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowType: "pcf_soft",
    shadowSkipFrames: 1,
    envMapIntensity: 0.70,
    lanternLights: false,
    fighterLights: false,
    moteRatio: 0.90,
    starRatio: 0.90,
    vfxScale: 0.95,
    maxPopupCount: 12,
    hudSkipFrames: 1,
  },
  ultra: {
    id: "ultra",
    label: "ULTRA · MAX",
    summary: "1.5x DPR Cap · 2048px PCFSoft Shadows · Full Effects",
    dprCap: 1.5,
    renderScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowType: "pcf_soft",
    shadowSkipFrames: 1,
    envMapIntensity: 0.74,
    lanternLights: false,
    fighterLights: false,
    moteRatio: 1.0,
    starRatio: 1.0,
    vfxScale: 1.0,
    maxPopupCount: 16,
    hudSkipFrames: 1,
  },
};

function formatGpuTag(rawRenderer, fallback = "Hardware GPU") {
  let clean = String(rawRenderer || "").trim();
  if (!clean) return fallback;
  if (/^ANGLE\s*\(/i.test(clean)) {
    clean = clean.replace(/^ANGLE\s*\([^,]+,\s*/i, "").replace(/\)\s*$/, "").trim();
  }
  clean = clean
    .replace(/\s*\(0x[0-9a-f]+\)/gi, "")
    .replace(/\s*Direct3D\d+.*$/i, "")
    .replace(/\s*OpenGL.*$/i, "")
    .replace(/\s*Vulkan.*$/i, "")
    .replace(/,\s*D3D\d+$/i, "")
    .trim();
  if (!clean) return fallback;
  return clean.length > 26 ? `${clean.slice(0, 25)}…` : clean;
}

export function detectHardwareTier(info = {}) {
  const rawRenderer = String(info.renderer || "");
  const renderer = rawRenderer.toLowerCase();
  const cores = Number(info.cores || 4);
  const ramGb = Number(info.ramGb || 8);
  const isTouch = !!info.isTouch;
  const reducedMotion = !!info.reducedMotion;

  const isSoftwareGpu = /swiftshader|llvmpipe|software|microsoft basic|lavapipe|subzero/.test(renderer);
  const isDiscreteGpu = /rtx|gtx|geforce|radeon rx|radeon pro|arc a\d|quadro/.test(renderer);
  const isIntegratedGpu = /intel\(r\) uhd|intel\(r\) hd|iris|vega|adreno|mali|powervr/.test(renderer);

  if (isSoftwareGpu || reducedMotion || cores <= 2 || ramGb <= 2) {
    return { tier: "low", gpuTag: formatGpuTag(rawRenderer, "Basic GPU") };
  }
  if (isTouch || isIntegratedGpu || ramGb <= 4 || cores <= 4) {
    return { tier: "medium", gpuTag: formatGpuTag(rawRenderer, "Integrated/Mobile GPU") };
  }
  if (isDiscreteGpu && cores >= 8 && ramGb >= 8) {
    return { tier: "ultra", gpuTag: formatGpuTag(rawRenderer, "Discrete GPU") };
  }
  return { tier: "high", gpuTag: formatGpuTag(rawRenderer, "Hardware GPU") };
}

export function probeBrowserHardware(renderer = null, isTouch = false) {
  let gpuName = "";
  try {
    const gl = renderer?.getContext?.();
    if (gl) {
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      if (dbg) {
        gpuName = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "";
      } else {
        gpuName = gl.getParameter(gl.RENDERER) || "";
      }
    }
  } catch (_) {}

  const cores = typeof navigator !== "undefined" ? (navigator.hardwareConcurrency || 4) : 4;
  const ramGb = typeof navigator !== "undefined" ? (navigator.deviceMemory || 8) : 8;
  const reducedMotion = typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);

  return {
    renderer: gpuName,
    cores,
    ramGb,
    isTouch: !!isTouch,
    reducedMotion,
    ...detectHardwareTier({ renderer: gpuName, cores, ramGb, isTouch, reducedMotion }),
  };
}

export class AdaptivePerformanceManager {
  constructor(initialHardware = null) {
    this.hardware = initialHardware || { tier: "high", gpuTag: "Default", cores: 4, ramGb: 8, isTouch: false };
    this.mode = "auto"; // "auto" | "low" | "medium" | "high" | "ultra"
    this.baselineTier = QUALITY_PROFILES[this.hardware.tier] ? this.hardware.tier : "high";
    this.activeTier = this.baselineTier;
    this.adaptiveGameplay = true;

    // Rolling frame-time sampler
    this.samples = [];
    this.maxSamples = 50;
    this.evalAccum = 0;
    this.cooldownSec = 0;
    this.highHeadroomSec = 0;
    this.currentFps = 60;
    this.avgFrameMs = 16.6;
    this.listener = null;
  }

  setListener(fn) {
    this.listener = fn;
  }

  setMode(mode = "auto") {
    this.mode = TIER_ORDER.includes(mode) ? mode : "auto";
    const nextTier = this.mode === "auto" ? this.baselineTier : this.mode;
    const changed = nextTier !== this.activeTier;
    this.activeTier = nextTier;
    this.samples.length = 0;
    this.evalAccum = 0;
    this.highHeadroomSec = 0;
    if (changed) this.listener?.(this.getProfile(), this.getStatusSummary());
    return this.getProfile();
  }

  setAdaptiveGameplay(enabled) {
    this.adaptiveGameplay = !!enabled;
  }

  getProfile() {
    return QUALITY_PROFILES[this.activeTier] || QUALITY_PROFILES.high;
  }

  computeEffectivePixelRatio(nativeDpr = 1) {
    const prof = this.getProfile();
    const capped = Math.min(Math.max(1, nativeDpr || 1), prof.dprCap);
    return Math.max(0.85, Number((capped * prof.renderScale).toFixed(2)));
  }

  /**
   * Records a rendered frame delta (in seconds). Evaluates rolling performance with
   * strict hysteresis so frame rate drops step down smoothly without ping-ponging.
   */
  recordFrame(rawDtSec, canAdjust = true) {
    if (!Number.isFinite(rawDtSec) || rawDtSec <= 0 || rawDtSec > 0.25) return false;
    const ms = rawDtSec * 1000;
    this.samples.push(ms);
    if (this.samples.length > this.maxSamples) this.samples.shift();

    const avgMs = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    this.avgFrameMs = avgMs;
    this.currentFps = Math.min(144, Math.max(1, Math.round(1000 / Math.max(4, avgMs))));

    if (this.mode !== "auto" || !canAdjust) return false;

    if (this.cooldownSec > 0) {
      this.cooldownSec = Math.max(0, this.cooldownSec - rawDtSec);
      return false;
    }

    this.evalAccum += rawDtSec;
    if (this.evalAccum < 2.0 || this.samples.length < 24) return false;
    this.evalAccum = 0;

    const slowFrames = this.samples.filter((v) => v > 29.0).length;
    const slowRatio = slowFrames / this.samples.length;
    const curIdx = TIER_ORDER.indexOf(this.activeTier);

    // Step down only on sustained lag (< 36 FPS OR >= 35% heavy slow spikes) so visuals stay sharp
    if ((this.currentFps < 36 || slowRatio >= 0.35) && curIdx > 0) {
      this.activeTier = TIER_ORDER[curIdx - 1];
      this.cooldownSec = 5.0;
      this.highHeadroomSec = 0;
      this.samples.length = 0;
      this.listener?.(this.getProfile(), this.getStatusSummary());
      return true;
    }

    // Step up cautiously only after sustained smooth headroom (57+ FPS & rare spikes)
    const maxAllowedIdx = Math.min(TIER_ORDER.length - 1, TIER_ORDER.indexOf(this.baselineTier) + 1);
    if (this.currentFps >= 57 && slowRatio < 0.04 && curIdx < maxAllowedIdx) {
      this.highHeadroomSec += 2.0;
      if (this.highHeadroomSec >= 8.0) {
        this.activeTier = TIER_ORDER[curIdx + 1];
        this.cooldownSec = 8.0;
        this.highHeadroomSec = 0;
        this.samples.length = 0;
        this.listener?.(this.getProfile(), this.getStatusSummary());
        return true;
      }
    } else {
      this.highHeadroomSec = 0;
    }

    return false;
  }

  /**
   * Computes adaptive gameplay timings so laggy or touch devices retain crisp parry,
   * combo buffering, lock-on tracking, and fair recovery pacing without unfair missed inputs.
   */
  getGameplayTuning(player = null, enemy = null) {
    const tier = this.activeTier;
    const isTouch = !!this.hardware?.isTouch;
    const lowFrameSupport = tier === "low" || this.currentFps < 38;
    const medFrameSupport = tier === "medium" || isTouch || this.currentFps < 50;

    const base = {
      parryWindowSec: 0.24,
      inputBufferSec: 0.16,
      autoFaceDist: 4.2,
      maxSubSteps: 3,
      subStepMaxDt: 1 / 60,
      aiPressureMult: 1.0,
      powerUpCadenceMult: 1.0,
    };

    if (!this.adaptiveGameplay) return base;

    if (lowFrameSupport) {
      base.parryWindowSec = 0.34;
      base.inputBufferSec = 0.25;
      base.autoFaceDist = 5.5;
    } else if (medFrameSupport) {
      base.parryWindowSec = 0.29;
      base.inputBufferSec = 0.21;
      base.autoFaceDist = 4.9;
    }

    if (player?.health && enemy?.health) {
      const pRatio = player.health.getRatio();
      const eRatio = enemy.health.getRatio();
      if (pRatio < 0.28 && eRatio > 0.55) {
        // Gentle comeback balancing on intense boss fights
        base.aiPressureMult = 0.88;
        base.powerUpCadenceMult = 1.35;
      } else if (pRatio > 0.82 && eRatio < 0.45) {
        base.aiPressureMult = 1.08;
      }
    }

    return base;
  }

  getStatusSummary() {
    const prof = this.getProfile();
    const prefix = this.mode === "auto" ? "AUTO" : "LOCKED";
    return `${this.currentFps} FPS · ${prefix} (${this.activeTier.toUpperCase()})`;
  }
}
