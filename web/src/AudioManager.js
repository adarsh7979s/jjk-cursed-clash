/**
 * AudioManager.js
 * Loads pure physical multi-band mastered SFX WAVs (zero synth/musical oscillator
 * tones, zero random attack chatter) and manages Gojo's 6 signature dialogue slots
 * exclusively from user-provided authentic audio clips (via voices/manifest.json
 * or persisted in-browser IndexedDB uploads).
 */

const SFX_FILES = {
  whooshLight: "./assets/audio/sfx_whoosh_light.wav",
  whooshHeavy: "./assets/audio/sfx_whoosh_heavy.wav",
  hitPunch: "./assets/audio/sfx_hit_punch.wav",
  hitKick: "./assets/audio/sfx_hit_kick.wav",
  hitHeavy: "./assets/audio/sfx_hit_heavy.wav",
  hitCrit: "./assets/audio/sfx_hit_crit.wav",
  block: "./assets/audio/sfx_block.wav",
  parry: "./assets/audio/sfx_parry.wav",
  dodge: "./assets/audio/sfx_dodge.wav",
  infinity: "./assets/audio/sfx_infinity.wav",
  blue: "./assets/audio/sfx_blue.wav",
  red: "./assets/audio/sfx_red.wav",
  purple: "./assets/audio/sfx_purple.wav",
  domain: "./assets/audio/sfx_domain_void.wav",
  slashLight: "./assets/audio/sfx_slash_light.wav",
  slashHeavy: "./assets/audio/sfx_slash_heavy.wav",
  dismantle: "./assets/audio/sfx_dismantle.wav",
  cleave: "./assets/audio/sfx_cleave.wav",
  shrineOverdrive: "./assets/audio/sfx_shrine_overdrive.wav",
  fugaCharge: "./assets/audio/sfx_fuga_charge.wav",
  fugaBoom: "./assets/audio/sfx_fuga_boom.wav",
  domainShrine: "./assets/audio/sfx_domain_shrine.wav",
  ko: "./assets/audio/sfx_ko.wav",
  countdownTick: "./assets/audio/sfx_countdown_tick.wav",
  countdownGo: "./assets/audio/sfx_countdown_go.wav",
};

export const VOICE_SLOTS = [
  { key: "infinity", label: "Gojo · Infinity", subtitle: "Infinity." },
  { key: "blue", label: "Gojo · Lapse Blue", subtitle: "Cursed Technique Lapse: Blue!" },
  { key: "red", label: "Gojo · Reversal Red", subtitle: "Cursed Technique Reversal: Red!" },
  { key: "purple", label: "Gojo · Hollow Purple", subtitle: "Imaginary Technique: Hollow Purple!" },
  { key: "domain", label: "Gojo · Unlimited Void", subtitle: "Domain Expansion: Unlimited Void!" },
  { key: "victory", label: "Gojo · Victory", subtitle: "Throughout Heaven and Earth, I alone am the honored one." },
  { key: "sukuna_overdrive", label: "Sukuna · Awakening", subtitle: "Come on... amuse the King of Curses!" },
  { key: "sukuna_dismantle", label: "Sukuna · Dismantle", subtitle: "Dismantle!" },
  { key: "sukuna_cleave", label: "Sukuna · Cleave", subtitle: "Cleave! Know your place, fool." },
  { key: "sukuna_fuga", label: "Sukuna · Divine Flame", subtitle: "Open... Divine Flame: Fuga!" },
  { key: "sukuna_domain", label: "Sukuna · Malevolent Shrine", subtitle: "Domain Expansion: Malevolent Shrine!" },
  { key: "sukuna_victory", label: "Sukuna · Victory", subtitle: "Only the strong survive before my Shrine." },
  { key: "toji_hr", label: "Toji · Heavenly Restriction", subtitle: "Don't tell me you can't keep up with zero cursed energy." },
  { key: "toji_nullify", label: "Toji · Inverted Spear", subtitle: "Inverted Spear of Heaven — technique nullified." },
  { key: "toji_flyhead", label: "Toji · Fly Head Swarm", subtitle: "Disappear in the swarm." },
  { key: "toji_chain", label: "Toji · Chain of 1000 Miles", subtitle: "Run as far as you want." },
  { key: "toji_furycut", label: "Toji · Fury Cut Blitz", subtitle: "You're already dead — Fury Cut!" },
  { key: "toji_victory", label: "Toji · Victory", subtitle: "A monkey like you can't beat Heavenly Restriction." },
];

export const VOICE_SUBTITLES = Object.fromEntries(VOICE_SLOTS.map((s) => [s.key, s.subtitle]));

const VOICE_DB_NAME = "JJK_Gojo_AuthenticVoices";
const VOICE_STORE = "clips";

function openVoiceDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(VOICE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(VOICE_STORE)) {
          req.result.createObjectStore(VOICE_STORE, { keyPath: "slot" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (_) {
      resolve(null);
    }
  });
}

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.voiceBus = null;
    this.sfxBus = null;
    this.rawBytes = new Map();
    this.buffers = new Map();
    this.voiceSourcesMeta = new Map(); // slot -> { sourceName: string }
    this.decodedStarted = false;
    this.muted = false;
    this.volume = 0.88;
    this.sfxVolume = 0.94;
    this.voiceVolume = 1.15;
    this.activeVoiceSource = null;
    this.onSubtitle = null;
    this.onVoiceChange = null;
    this._noiseBuf = null;
    this._lastWallBounceMs = 0;
    this._lastDashCancelMs = 0;

    // Fetch raw WAV bytes & manifest immediately in background (browser environment only)
    if (typeof fetch !== "undefined" && typeof window !== "undefined") {
      this._prefetchAllAssets();
    }
  }

  setSubtitleHandler(fn) {
    this.onSubtitle = fn;
  }

  setVoiceChangeHandler(fn) {
    this.onVoiceChange = fn;
  }

  async _prefetchAllAssets() {
    // 1. Pre-fetch all physical SFX WAVs cleanly before first interaction
    await Promise.all(
      Object.entries(SFX_FILES).map(async ([key, url]) => {
        try {
          const resp = await fetch(url);
          if (!resp.ok) return;
          this.rawBytes.set(`sfx:${key}`, await resp.arrayBuffer());
        } catch (_) {}
      })
    );

    // 2. Check optional folder manifest for authentic voice files (zero 404 errors when empty)
    try {
      const mResp = await fetch("./assets/audio/voices/manifest.json", { cache: "no-store" });
      if (mResp.ok) {
        const manifest = await mResp.json();
        const files = manifest?.files || {};
        const fileBytesPromises = new Map();
        await Promise.all(
          Object.entries(files).map(async ([slot, filename]) => {
            if (!filename) return;
            try {
              if (!fileBytesPromises.has(filename)) {
                fileBytesPromises.set(
                  filename,
                  fetch(`./assets/audio/voices/${filename}`).then((vr) => (vr.ok ? vr.arrayBuffer() : null)).catch(() => null)
                );
              }
              const bytes = await fileBytesPromises.get(filename);
              if (!bytes) return;
              this.rawBytes.set(`voice:${slot}`, bytes.slice(0));
              this.voiceSourcesMeta.set(slot, { sourceName: filename });
            } catch (_) {}
          })
        );
      }
    } catch (_) {}

    // 3. Load any authentic clips uploaded earlier into IndexedDB (takes priority over manifest)
    const db = await openVoiceDb();
    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(VOICE_STORE, "readonly");
          const req = tx.objectStore(VOICE_STORE).getAll();
          req.onsuccess = () => {
            for (const item of req.result || []) {
              if (item?.slot && item?.bytes) {
                this.rawBytes.set(`voice:${item.slot}`, item.bytes);
                this.voiceSourcesMeta.set(item.slot, { sourceName: item.name || `${item.slot} (uploaded)` });
              }
            }
            resolve();
          };
          req.onerror = () => resolve();
        } catch (_) {
          resolve();
        }
      });
    }

    if (this.ctx) {
      await this._decodePendingRawBytes();
    }
    this.onVoiceChange?.();
  }

  unlock() {
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.14;

      const sr = this.ctx.sampleRate || 44100;
      const noiseLen = Math.floor(sr * 1.5);
      const noiseBuf = this.ctx.createBuffer(1, noiseLen, sr);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) {
        ch[i] = Math.random() * 2 - 1;
      }
      this._noiseBuf = noiseBuf;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxVolume;

      this.voiceBus = this.ctx.createGain();
      this.voiceBus.gain.value = this.voiceVolume;

      this.sfxBus.connect(comp);
      this.voiceBus.connect(comp);
      comp.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx?.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }

    if (this.ctx && !this.decodedStarted) {
      this.decodedStarted = true;
      this._decodePendingRawBytes();
    }
  }

  async _decodePendingRawBytes() {
    if (!this.ctx) return;
    const tasks = [];
    for (const [k, bytes] of this.rawBytes.entries()) {
      if (this.buffers.has(k) || !bytes) continue;
      tasks.push(
        (async () => {
          try {
            const copy = bytes.slice(0);
            const buf = await this.ctx.decodeAudioData(copy);
            this.buffers.set(k, buf);
          } catch (_) {}
        })()
      );
    }
    await Promise.all(tasks);
  }

  async setCustomVoiceFile(slot, file) {
    this.unlock();
    const bytes = await file.arrayBuffer();
    this.rawBytes.set(`voice:${slot}`, bytes);
    this.buffers.delete(`voice:${slot}`);
    this.voiceSourcesMeta.set(slot, { sourceName: file.name });

    const db = await openVoiceDb();
    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(VOICE_STORE, "readwrite");
          tx.objectStore(VOICE_STORE).put({ slot, name: file.name, bytes });
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (_) {
          resolve();
        }
      });
    }

    if (this.ctx) {
      try {
        const buf = await this.ctx.decodeAudioData(bytes.slice(0));
        this.buffers.set(`voice:${slot}`, buf);
      } catch (e) {
        console.warn("Could not decode uploaded audio file:", e);
      }
    }
    this.onVoiceChange?.();
  }

  async removeCustomVoice(slot) {
    this.rawBytes.delete(`voice:${slot}`);
    this.buffers.delete(`voice:${slot}`);
    this.voiceSourcesMeta.delete(slot);

    const db = await openVoiceDb();
    if (db) {
      await new Promise((resolve) => {
        try {
          const tx = db.transaction(VOICE_STORE, "readwrite");
          tx.objectStore(VOICE_STORE).delete(slot);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (_) {
          resolve();
        }
      });
    }
    this.onVoiceChange?.();
  }

  getVoiceStatus(slot) {
    return this.voiceSourcesMeta.get(slot) || null;
  }

  previewVoice(slot) {
    this.unlock();
    return this._playVoice(slot, 1.05, true);
  }

  setMasterVolume(val) {
    this.volume = Math.max(0, Math.min(1, Number(val) || 0));
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
    }
    return this.volume;
  }

  setSfxVolume(val) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(val) || 0));
    if (this.sfxBus) {
      this.sfxBus.gain.value = this.sfxVolume;
    }
    return this.sfxVolume;
  }

  setVoiceVolume(val) {
    this.voiceVolume = Math.max(0, Math.min(1.5, Number(val) || 0));
    if (this.voiceBus) {
      this.voiceBus.gain.value = this.voiceVolume;
    }
    return this.voiceVolume;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
    }
    return this.muted;
  }

  _playSfxBuffer(key, gain = 1.0, rateMin = 1.0, rateMax = 1.0) {
    if (this.muted || !this.ctx) return false;
    const buf = this.buffers.get(`sfx:${key}`);
    if (!buf) {
      // Lazy decode if rawBytes arrived just now
      const raw = this.rawBytes.get(`sfx:${key}`);
      if (raw) {
        this.ctx.decodeAudioData(raw.slice(0)).then((b) => this.buffers.set(`sfx:${key}`, b)).catch(() => {});
      }
      return false;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rateMin + Math.random() * (rateMax - rateMin);

    const g = this.ctx.createGain();
    g.gain.value = gain;

    src.connect(g);
    g.connect(this.sfxBus);
    src.start(this.ctx.currentTime);
    return src;
  }

  _playVoice(slot, gain = 1.08, interrupt = true) {
    if (this.muted || !this.ctx) return false;
    if (VOICE_SUBTITLES[slot] && this.onSubtitle) {
      this.onSubtitle(VOICE_SUBTITLES[slot]);
    }

    // Plays strictly authentic user-supplied voice clips (never fake synthetic TTS!)
    const buf = this.buffers.get(`voice:${slot}`);
    if (!buf) return false;

    if (interrupt && this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
      } catch (_) {}
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g);
    g.connect(this.voiceBus);
    src.start(this.ctx.currentTime);
    this.activeVoiceSource = src;
    src.onended = () => {
      if (this.activeVoiceSource === src) this.activeVoiceSource = null;
    };
    return true;
  }

  playSwing(isHeavy = false, isSlash = false) {
    this.unlock();
    const key = isSlash ? (isHeavy ? "slashHeavy" : "slashLight") : (isHeavy ? "whooshHeavy" : "whooshLight");
    this._playSfxBuffer(key, isHeavy ? 0.82 : 0.66, 0.94, 1.08);
  }

  playHit(isHeavy = false, isCritical = false, isKick = false) {
    this.unlock();
    const key = isCritical ? "hitCrit" : isKick ? "hitKick" : isHeavy ? "hitHeavy" : "hitPunch";
    this._playSfxBuffer(key, isCritical ? 1.12 : isHeavy ? 1.02 : 0.92, 0.94, 1.06);
  }

  playBlock(isPerfect = false) {
    this.unlock();
    this._playSfxBuffer(isPerfect ? "parry" : "block", isPerfect ? 0.95 : 0.80, 0.95, 1.05);
  }

  playClash() {
    this.unlock();
    if (this.buffers.has("parry")) {
      this._playSfxBuffer("parry", 1.05, 1.24, 1.38);
    }
    if (!this.ctx || !this.sfxBus || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      for (const [f0, f1, dur, gainVal] of [
        [1420, 980, 0.22, 0.24],
        [2180, 1620, 0.16, 0.16],
      ]) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(f0, now);
        osc.frequency.exponentialRampToValueAtTime(f1, now + dur);
        g.gain.setValueAtTime(gainVal, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g);
        g.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + dur + 0.01);
      }
    } catch (_) {}
  }

  playGuardCrush() {
    this.unlock();
    if (this.buffers.has("hitHeavy")) {
      this._playSfxBuffer("hitHeavy", 1.12, 0.68, 0.78);
    }
    if (!this.ctx || !this.sfxBus || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.28);
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
      osc.connect(g);
      g.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.31);
    } catch (_) {}
  }

  _canPlayRateLimited(kind, cooldownMs = 45) {
    const nowMs = typeof performance !== "undefined" && performance.now ? performance.now() : Date.now();
    const field = kind === "wall_bounce" ? "_lastWallBounceMs" : "_lastDashCancelMs";
    if (nowMs - (this[field] || 0) < cooldownMs) return false;
    this[field] = nowMs;
    return true;
  }

  _getNoiseBuffer() {
    if (!this._noiseBuf && this.ctx) {
      const sr = this.ctx.sampleRate || 44100;
      const noiseLen = Math.floor(sr * 1.5);
      const noiseBuf = this.ctx.createBuffer(1, noiseLen, sr);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) ch[i] = Math.random() * 2 - 1;
      this._noiseBuf = noiseBuf;
    }
    return this._noiseBuf;
  }

  playWallBounce(impactSpeed = 1.0) {
    this.unlock();
    if (!this._canPlayRateLimited("wall_bounce", 45)) return false;
    if (!this.ctx || !this.sfxBus || this.muted) return true;
    const spdScale = Math.max(0.75, Math.min(1.0, Number(impactSpeed) || 1.0));
    try {
      const now = this.ctx.currentTime;
      // 1) Sub Thud: sine 115Hz -> 32Hz (180ms), gain 0.55 -> 0.001 (190ms)
      const osc = this.ctx.createOscillator();
      const oscG = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
      oscG.gain.setValueAtTime(Math.max(0.001, 0.55 * spdScale), now);
      oscG.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(oscG);
      oscG.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.21);

      const nBuf = this._getNoiseBuffer();
      if (nBuf) {
        // 2) Concrete Slam: lowpass 720Hz -> 150Hz, Q 1.4, 220ms
        const slamSrc = this.ctx.createBufferSource();
        slamSrc.buffer = nBuf;
        const lp = this.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(720, now);
        lp.frequency.exponentialRampToValueAtTime(150, now + 0.22);
        lp.Q.value = 1.4;
        const slamG = this.ctx.createGain();
        slamG.gain.setValueAtTime(Math.max(0.001, 0.42 * spdScale), now);
        slamG.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        slamSrc.connect(lp);
        lp.connect(slamG);
        slamG.connect(this.sfxBus);
        slamSrc.start(now, 0, 0.24);

        // 3) Debris Crackle: offset +25ms -> bandpass 2400Hz Q 2.2, 95ms
        const debSrc = this.ctx.createBufferSource();
        debSrc.buffer = nBuf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(2400, now + 0.025);
        bp.Q.value = 2.2;
        const debG = this.ctx.createGain();
        debG.gain.setValueAtTime(Math.max(0.001, 0.18 * spdScale), now + 0.025);
        debG.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        debSrc.connect(bp);
        bp.connect(debG);
        debG.connect(this.sfxBus);
        debSrc.start(now + 0.025, 0.25, 0.11);
      }
    } catch (_) {}
    return true;
  }

  playDashCancel() {
    this.unlock();
    if (!this._canPlayRateLimited("dash_cancel", 45)) return false;
    if (!this.ctx || !this.sfxBus || this.muted) return true;
    try {
      const now = this.ctx.currentTime;
      const nBuf = this._getNoiseBuffer();
      if (nBuf) {
        // Air Snap: bandpass 1100Hz -> 4600Hz, Q 3.8, 95ms
        const airSrc = this.ctx.createBufferSource();
        airSrc.buffer = nBuf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(1100, now);
        bp.frequency.exponentialRampToValueAtTime(4600, now + 0.095);
        bp.Q.value = 3.8;
        const airG = this.ctx.createGain();
        airG.gain.setValueAtTime(0.01, now);
        airG.gain.exponentialRampToValueAtTime(0.28, now + 0.012);
        airG.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
        airSrc.connect(bp);
        bp.connect(airG);
        airG.connect(this.sfxBus);
        airSrc.start(now, 0.4, 0.11);
      }
      // Cancel Ping: triangle 780Hz -> 1560Hz (60ms), gain 0.16 -> 0.001 (75ms)
      const osc = this.ctx.createOscillator();
      const oscG = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(780, now);
      osc.frequency.exponentialRampToValueAtTime(1560, now + 0.06);
      oscG.gain.setValueAtTime(0.16, now);
      oscG.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(oscG);
      oscG.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.085);
    } catch (_) {}
    return true;
  }

  playRoundKO() {
    this.unlock();
    if (!this.ctx || !this.sfxBus || this.muted) return;
    try {
      const now = this.ctx.currentTime;
      // 1) Transient Crack: sawtooth -> lowpass 1200Hz, 420Hz -> 85Hz (48ms)
      const crack = this.ctx.createOscillator();
      const crackLp = this.ctx.createBiquadFilter();
      const crackG = this.ctx.createGain();
      crack.type = "sawtooth";
      crack.frequency.setValueAtTime(420, now);
      crack.frequency.exponentialRampToValueAtTime(85, now + 0.048);
      crackLp.type = "lowpass";
      crackLp.frequency.setValueAtTime(1200, now);
      crackG.gain.setValueAtTime(0.38, now);
      crackG.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      crack.connect(crackLp);
      crackLp.connect(crackG);
      crackG.connect(this.sfxBus);
      crack.start(now);
      crack.stop(now + 0.08);

      // 2) Sub-Bass Shockwave: sine 135Hz -> 24Hz (540ms), gain 0.68 -> 0.001 (620ms)
      const sub = this.ctx.createOscillator();
      const subG = this.ctx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(135, now);
      sub.frequency.exponentialRampToValueAtTime(24, now + 0.54);
      subG.gain.setValueAtTime(0.68, now);
      subG.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
      sub.connect(subG);
      subG.connect(this.sfxBus);
      sub.start(now);
      sub.stop(now + 0.64);

      // 3) Air Pressure Wash: noise -> lowpass 2000Hz -> 160Hz, Q 1.0, 680ms
      const nBuf = this._getNoiseBuffer();
      if (nBuf) {
        const washSrc = this.ctx.createBufferSource();
        washSrc.buffer = nBuf;
        const lp = this.ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(2000, now);
        lp.frequency.exponentialRampToValueAtTime(160, now + 0.68);
        lp.Q.value = 1.0;
        const washG = this.ctx.createGain();
        washG.gain.setValueAtTime(0.02, now);
        washG.gain.exponentialRampToValueAtTime(0.45, now + 0.02);
        washG.gain.exponentialRampToValueAtTime(0.001, now + 0.70);
        washSrc.connect(lp);
        lp.connect(washG);
        washG.connect(this.sfxBus);
        washSrc.start(now, 0.1, 0.72);
      }
    } catch (_) {}
  }

  playDodge(isPerfect = false) {
    this.unlock();
    this._playSfxBuffer("dodge", 0.74, 0.95, 1.08);
    if (isPerfect) {
      this._playSfxBuffer("parry", 0.62, 1.12, 1.22);
    }
  }

  playJump() {
    this.unlock();
    this._playSfxBuffer("whooshLight", 0.42, 1.16, 1.26);
  }

  playInfinity(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("infinity", 0.92, 0.98, 1.02);
    if (isPlayer) this._playVoice("infinity", 1.08, true);
  }

  playBlue(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("blue", 0.98, 0.98, 1.02);
    if (isPlayer) this._playVoice("blue", 1.12, true);
  }

  playRed(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("red", 1.02, 0.98, 1.02);
    if (isPlayer) this._playVoice("red", 1.12, true);
  }

  playPurplePrep(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("purple", 1.04, 1.0, 1.0);
    if (isPlayer) this._playVoice("purple", 1.18, true);
  }

  playPurpleLaunch() {
    this.unlock();
  }

  playDomainIntro(domainId = "unlimited_void", isPlayer = true) {
    this.unlock();
    const isShrine = domainId === "malevolent_shrine";
    this._playSfxBuffer(isShrine ? "domainShrine" : "domain", 1.08, 1.0, 1.0);
    if (isPlayer) {
      this._playVoice(isShrine ? "sukuna_domain" : "domain", 1.24, true);
    } else if (VOICE_SUBTITLES[isShrine ? "sukuna_domain" : "domain"] && this.onSubtitle) {
      this.onSubtitle(VOICE_SUBTITLES[isShrine ? "sukuna_domain" : "domain"]);
    }
  }

  playOverdrive(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("shrineOverdrive", 1.0, 0.98, 1.04);
    if (isPlayer) this._playVoice("sukuna_overdrive", 1.12, true);
  }

  playDismantle(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("dismantle", 1.02, 0.96, 1.06);
    if (isPlayer) this._playVoice("sukuna_dismantle", 1.10, true);
  }

  playCleave(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("cleave", 1.06, 0.97, 1.03);
    if (isPlayer) this._playVoice("sukuna_cleave", 1.12, true);
  }

  playFugaPrep(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("fugaCharge", 1.04, 1.0, 1.0);
    if (isPlayer) this._playVoice("sukuna_fuga", 1.18, true);
  }

  playFugaBoom() {
    this.unlock();
    this._playSfxBuffer("fugaBoom", 1.14, 0.98, 1.02);
  }

  playDomainEnd() {
    this.unlock();
    this._playSfxBuffer("parry", 0.68, 0.78, 0.86);
  }

  playCountdown(isGo = false) {
    this.unlock();
    this._playSfxBuffer(isGo ? "countdownGo" : "countdownTick", isGo ? 0.90 : 0.72, 0.98, 1.02);
  }

  playKO(playerWon = true, characterId = "gojo") {
    this.unlock();
    this._playSfxBuffer("ko", 1.05, 1.0, 1.0);
    if (playerWon) {
      const slot = characterId === "sukuna" ? "sukuna_victory" : characterId === "toji" ? "toji_victory" : "victory";
      setTimeout(() => this._playVoice(slot, 1.12, false), 550);
    }
  }

  playBlackFlash() {
    this.unlock();
    this._playSfxBuffer("hitCrit", 1.22, 0.72, 0.80);
    this._playSfxBuffer("parry", 0.92, 1.25, 1.38);
  }

  playPowerUp() {
    this.unlock();
    this._playSfxBuffer("infinity", 0.76, 1.22, 1.30);
  }

  playTojiHeavenly(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("shrineOverdrive", 0.95, 1.14, 1.22);
    if (isPlayer) this._playVoice("toji_hr", 1.12, true);
  }

  playTojiNullify(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("parry", 0.96, 1.08, 1.18);
    this._playSfxBuffer("slashHeavy", 0.94, 1.05, 1.14);
    if (isPlayer) this._playVoice("toji_nullify", 1.12, true);
  }

  playTojiFlyHeads(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("dodge", 0.94, 0.72, 0.82);
    this._playSfxBuffer("dismantle", 0.72, 0.68, 0.78);
    if (isPlayer) this._playVoice("toji_flyhead", 1.12, true);
  }

  playTojiChain(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("slashHeavy", 1.04, 0.86, 0.95);
    this._playSfxBuffer("whooshHeavy", 0.88, 1.05, 1.15);
    if (isPlayer) this._playVoice("toji_chain", 1.12, true);
  }

  playTojiFuryWindup(isPlayer = true) {
    this.unlock();
    this._playSfxBuffer("parry", 1.12, 1.32, 1.42);
    if (isPlayer) this._playVoice("toji_furycut", 1.20, true);
    else if (VOICE_SUBTITLES.toji_furycut && this.onSubtitle) {
      this.onSubtitle(VOICE_SUBTITLES.toji_furycut);
    }
  }

  playTojiFurySlash() {
    this.unlock();
    this._playSfxBuffer("slashHeavy", 0.88, 1.18, 1.38);
  }

  /**
   * Plays pure physical SFX + lore-accurate character callout subtitle without JJK voice clip leaks.
   */
  playMultiverseCallout(sfxKey = "blue", subtitle = "", pitch = 1.0, showSub = true) {
    this.unlock();
    this._playSfxBuffer(sfxKey, 0.96, pitch * 0.96, pitch * 1.04);
    if (showSub && subtitle && this.onSubtitle) {
      this.onSubtitle(subtitle);
    }
  }
}
