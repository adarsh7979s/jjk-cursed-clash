/**
 * NetworkClient.js
 * Manages browser WebSocket connection to server.mjs (/ws), Room lifecycle,
 * RTT latency pings, input/snapshot/event relay, and LAN invite info.
 */

export class NetworkClient {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.role = null; // 'host' | 'guest' | null
    this.roomCode = null;
    this.roomState = null;
    this.rttMs = 0;
    this.pingInterval = null;
    this.handlers = new Map();
  }

  on(eventType, fn) {
    this.handlers.set(eventType, fn);
  }

  _emit(type, data) {
    this.handlers.get(type)?.(data);
  }

  async fetchNetInfo() {
    try {
      const params = new URLSearchParams(window.location.search);
      const customRelay = params.get("relay") || window.JJK_RELAY_URL;
      let url = "./api/net-info";
      if (customRelay) {
        const httpProto = window.location.protocol === "https:" ? "https:" : "http:";
        const hostOnly = customRelay.replace(/^wss?:\/\//, "").replace(/\/.*$/, "");
        url = `${httpProto}//${hostOnly}/api/net-info`;
      }
      const resp = await fetch(url, { cache: "no-store" });
      if (!resp.ok) return null;
      return await resp.json();
    } catch (_) {
      return null;
    }
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return Promise.resolve(true);
    }

    return new Promise((resolve) => {
      const params = new URLSearchParams(window.location.search);
      const customRelay = params.get("relay") || window.JJK_RELAY_URL;
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      let wsUrl = `${proto}//${window.location.host}/ws`;
      if (customRelay) {
        if (customRelay.startsWith("ws://") || customRelay.startsWith("wss://")) {
          wsUrl = customRelay.endsWith("/ws") ? customRelay : `${customRelay.replace(/\/$/, "")}/ws`;
        } else {
          wsUrl = `${proto}//${customRelay.replace(/\/$/, "")}/ws`;
        }
      }
      let settled = false;

      try {
        const ws = new WebSocket(wsUrl);
        this.ws = ws;

        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
        }, 3500);

        ws.addEventListener("open", () => {
          clearTimeout(timer);
          this.connected = true;
          if (!settled) {
            settled = true;
            resolve(true);
          }
          this._startPingLoop();
          this._emit("connected", true);
        });

        ws.addEventListener("message", (ev) => {
          let msg;
          try {
            msg = JSON.parse(ev.data);
          } catch (_) {
            return;
          }
          this._handleServerMsg(msg);
        });

        ws.addEventListener("close", () => {
          clearTimeout(timer);
          this.connected = false;
          this.role = null;
          this.roomCode = null;
          this.roomState = null;
          this._stopPingLoop();
          this._emit("disconnected", true);
          if (!settled) {
            settled = true;
            resolve(false);
          }
        });

        ws.addEventListener("error", () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(false);
          }
        });
      } catch (_) {
        resolve(false);
      }
    });
  }

  _startPingLoop() {
    this._stopPingLoop();
    this.pingInterval = setInterval(() => {
      this._send({ type: "ping", ts: Date.now() });
    }, 2000);
  }

  _stopPingLoop() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  _send(obj) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(obj));
    return true;
  }

  _handleServerMsg(msg) {
    if (msg.type === "pong" && typeof msg.ts === "number") {
      this.rttMs = Math.max(1, Date.now() - msg.ts);
      return;
    }
    if (msg.type === "room_created") {
      this.role = "host";
      this.roomCode = msg.code;
      this.roomState = msg.room;
      this._emit("room_update", this.roomState);
      return;
    }
    if (msg.type === "room_joined") {
      this.role = "guest";
      this.roomCode = msg.code;
      this.roomState = msg.room;
      this._emit("room_update", this.roomState);
      return;
    }
    if (msg.type === "room_state") {
      this.roomState = msg.room;
      this._emit("room_update", this.roomState);
      return;
    }
    if (msg.type === "room_error") {
      this._emit("room_error", msg.message);
      return;
    }
    if (msg.type === "peer_left") {
      this._emit("peer_left", msg.reason);
      return;
    }
    if (msg.type === "match_start") {
      this.roomState = msg.room;
      this._emit("match_start", msg.room);
      return;
    }
    if (msg.type === "relay" && msg.payload) {
      this._emit(`relay:${msg.payload.kind}`, msg.payload);
    }
  }

  async createRoom(charId = "gojo", name = "HOST", arenaId = "shibuya_gate") {
    const ok = await this.connect();
    if (!ok) return false;
    return this._send({ type: "create_room", charId, name, arenaId });
  }

  async joinRoom(code, charId = "sukuna", name = "FRIEND") {
    const ok = await this.connect();
    if (!ok) return false;
    return this._send({ type: "join_room", code, charId, name });
  }

  updateConfig({ charId, name, ready, arenaId }) {
    const msg = { type: "set_player_config" };
    if (charId !== undefined) msg.charId = charId;
    if (name !== undefined) msg.name = name;
    if (ready !== undefined) msg.ready = ready;
    if (arenaId !== undefined) msg.arenaId = arenaId;
    return this._send(msg);
  }

  requestStartMatch() {
    return this._send({ type: "start_match" });
  }

  leaveRoom() {
    this._send({ type: "leave_room" });
    this.role = null;
    this.roomCode = null;
    this.roomState = null;
  }

  sendInput(inputPacket) {
    return this._send({ type: "relay", payload: { kind: "input", ...inputPacket } });
  }

  sendStateSnapshot(snap) {
    return this._send({ type: "relay", payload: { kind: "state", ...snap } });
  }

  sendCombatEvent(evtName, evtData = {}) {
    return this._send({ type: "relay", payload: { kind: "event", evtName, evtData } });
  }
}
