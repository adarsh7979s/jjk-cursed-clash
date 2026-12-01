/**
 * CombatInputManager.js
 * Unified input layer handling smooth keyboard controls, simultaneous inputs,
 * action buffering (~150ms fighting-game input buffer), virtual analog joystick,
 * HUD button bindings, and user-customizable keybindings persisted cleanly.
 */

export const DEFAULT_KEYBINDS = {
  moveUp: "KeyW",
  moveDown: "KeyS",
  moveLeft: "KeyA",
  moveRight: "KeyD",
  punch: "KeyJ",
  kick: "KeyK",
  jump: "Space",
  dash: "ShiftLeft",
  block: "KeyL",
  dodge: "KeyQ",
  abilityBlue: "KeyE",
  abilityRed: "KeyR",
  abilityInfinity: "KeyF",
  abilityPurple: "KeyT",
  domain: "KeyV",
  lockOn: "Tab",
  cameraReset: "KeyC",
  toggleEyes: "KeyM",
};

const STORAGE_KEY = "jjk_gojo_keybinds_v1";

export function formatKeyCode(code) {
  if (!code) return "?";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code === "Space") return "SPC";
  if (code === "ShiftLeft" || code === "ShiftRight") return "SHF";
  if (code === "Tab") return "TAB";
  return code.toUpperCase().slice(0, 4);
}

export class CombatInputManager {
  constructor() {
    this.binds = { ...DEFAULT_KEYBINDS };
    this._loadBinds();

    this.keysDown = new Set();
    this.virtualStick = { x: 0, y: 0, active: false };
    this.touchHold = { block: false, sprint: false };
    this.actionQueue = []; // [{ action, expiresAt }]
    this.nowSec = 0;
    this.defaultBufferWindow = 0.16;
    this.listeningForAction = null;
    this.onRebindComplete = null;
    this.onToggleBindUI = null;
  }

  _loadBinds() {
    if (typeof localStorage === "undefined") return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        Object.assign(this.binds, parsed);
      }
    } catch (_) {}
  }

  saveBinds() {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.binds));
    } catch (_) {}
  }

  resetDefaultBinds() {
    this.binds = { ...DEFAULT_KEYBINDS };
    this.saveBinds();
  }

  setKeyBind(action, code) {
    if (!(action in DEFAULT_KEYBINDS)) return;
    this.binds[action] = code;
    this.saveBinds();
  }

  startListeningForBind(action, onDone) {
    this.listeningForAction = action;
    this.onRebindComplete = onDone;
  }

  cancelListening() {
    this.listeningForAction = null;
    this.onRebindComplete = null;
  }

  setBufferWindow(sec = 0.16) {
    this.defaultBufferWindow = Math.max(0.12, Math.min(0.32, Number(sec) || 0.16));
  }

  queueAction(action, bufferWindow = null) {
    const win = bufferWindow ?? this.defaultBufferWindow;
    this.actionQueue.push({
      action,
      expiresAt: this.nowSec + win,
    });
  }

  consumeAction(action) {
    for (let i = 0; i < this.actionQueue.length; i++) {
      if (this.actionQueue[i].action === action && this.actionQueue[i].expiresAt >= this.nowSec) {
        this.actionQueue.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  peekAnyQueued(...names) {
    for (const item of this.actionQueue) {
      if (item.expiresAt >= this.nowSec && names.includes(item.action)) return item.action;
    }
    return null;
  }

  drainCombatActions() {
    const out = [];
    for (let i = 0; i < this.actionQueue.length; i++) {
      const item = this.actionQueue[i];
      if (item.expiresAt >= this.nowSec && item.action !== "lockOn" && item.action !== "cameraReset") {
        out.push(item.action);
      }
    }
    this.actionQueue = this.actionQueue.filter((it) => it.action === "lockOn" || it.action === "cameraReset");
    return out;
  }

  tick(dt) {
    this.nowSec += dt;
    for (let i = this.actionQueue.length - 1; i >= 0; i--) {
      if (this.actionQueue[i].expiresAt < this.nowSec) {
        this.actionQueue.splice(i, 1);
      }
    }
  }

  isBoundDown(action) {
    const code = this.binds[action];
    if (this.keysDown.has(code)) return true;
    if (action === "dash" && this.keysDown.has("ShiftRight")) return true;
    if (action === "moveUp" && this.keysDown.has("ArrowUp")) return true;
    if (action === "moveDown" && this.keysDown.has("ArrowDown")) return true;
    if (action === "moveLeft" && this.keysDown.has("ArrowLeft")) return true;
    if (action === "moveRight" && this.keysDown.has("ArrowRight")) return true;
    return false;
  }

  getMovementVector() {
    let x =
      (this.isBoundDown("moveRight") ? 1 : 0) -
      (this.isBoundDown("moveLeft") ? 1 : 0);
    let y =
      (this.isBoundDown("moveDown") ? 1 : 0) -
      (this.isBoundDown("moveUp") ? 1 : 0);

    if (this.virtualStick.active || Math.hypot(this.virtualStick.x, this.virtualStick.y) > 0.05) {
      x += this.virtualStick.x;
      y += this.virtualStick.y;
    }

    const len = Math.hypot(x, y);
    if (len > 1.0) {
      x /= len;
      y /= len;
    }
    return { x, y, magnitude: Math.min(1, len) };
  }

  isBlockingHeld() {
    return this.touchHold.block || this.isBoundDown("block");
  }

  isSprintHeld() {
    return this.touchHold.sprint || this.isBoundDown("dash");
  }

  handleKeyDown(code, repeat = false, preventDefaultFn = null) {
    if (this.listeningForAction) {
      if (preventDefaultFn) preventDefaultFn();
      const targetAct = this.listeningForAction;
      this.setKeyBind(targetAct, code);
      this.listeningForAction = null;
      const cb = this.onRebindComplete;
      this.onRebindComplete = null;
      if (cb) cb(targetAct, code);
      return;
    }

    if (code === this.binds.lockOn && preventDefaultFn) {
      preventDefaultFn();
    }

    this.keysDown.add(code);
    if (repeat) return;

    const triggerMap = [
      ["punch", "punch"],
      ["kick", "kick"],
      ["jump", "jump"],
      ["dash", "dash"],
      ["dodge", "dodge"],
      ["abilityBlue", "abilityBlue"],
      ["abilityRed", "abilityRed"],
      ["abilityInfinity", "abilityInfinity"],
      ["abilityPurple", "abilityPurple"],
      ["domain", "domain"],
      ["lockOn", "lockOn"],
      ["cameraReset", "cameraReset"],
      ["toggleEyes", "toggleEyes"],
    ];

    // Also allow Digit1..Digit4 aliases for abilities cleanly
    if (code === "Digit1") this.queueAction("abilityInfinity");
    else if (code === "Digit2") this.queueAction("abilityBlue");
    else if (code === "Digit3") this.queueAction("abilityRed");
    else if (code === "Digit4") this.queueAction("abilityPurple");

    for (const [bindKey, actionName] of triggerMap) {
      if (code === this.binds[bindKey] || (bindKey === "dash" && code === "ShiftRight")) {
        this.queueAction(actionName);
      }
    }
  }

  handleKeyUp(code) {
    this.keysDown.delete(code);
  }

  /** Clear all held keys, touch holds, and virtual stick state (e.g. blur or menu open). */
  clearHolds() {
    this.keysDown.clear();
    this.touchHold.block = false;
    this.touchHold.sprint = false;
    this.virtualStick.x = 0;
    this.virtualStick.y = 0;
    this.virtualStick.active = false;
  }
}
