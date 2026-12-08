/**
 * server.mjs
 * Unified zero-dependency Node.js HTTP static server + RFC 6455 WebSocket Multiplayer Relay
 * on a single port (default 8765), supporting localhost tabs, LAN Wi-Fi play,
 * and internet tunneling (cloudflared / ngrok / VS Code Port Forwarding).
 */

import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import zlib from "node:zlib";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const gzipAsync = promisify(zlib.gzip);
const brotliAsync = promisify(zlib.brotliCompress);
const COMPRESSIBLE_EXTS = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".glb", ".gltf", ".wasm", ".txt"]);
const IMMUTABLE_EXTS = new Set([".glb", ".gltf", ".wasm", ".wav", ".mp3", ".ogg", ".png", ".jpg", ".webp"]);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WEB_ROOT = __dirname;
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

function getLanAddresses() {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const item of list || []) {
      if (item.family === "IPv4" && !item.internal) {
        out.push(item.address);
      }
    }
  }
  return out;
}

function encodeWsFrame(text, opcode = 0x1) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function parseWsFrames(buffer) {
  const messages = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const fin = (b0 & 0x80) !== 0;
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let hdrLen = 2;

    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      hdrLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      const bigLen = buffer.readBigUInt64BE(offset + 2);
      payloadLen = Number(bigLen);
      hdrLen = 10;
    }

    const maskLen = masked ? 4 : 0;
    const totalLen = hdrLen + maskLen + payloadLen;
    if (offset + totalLen > buffer.length) break;

    let payload = Buffer.alloc(payloadLen);
    if (masked) {
      const maskOffset = offset + hdrLen;
      const dataOffset = maskOffset + 4;
      for (let i = 0; i < payloadLen; i++) {
        payload[i] = buffer[dataOffset + i] ^ buffer[maskOffset + (i % 4)];
      }
    } else {
      buffer.copy(payload, 0, offset + hdrLen, offset + totalLen);
    }

    messages.push({ fin, opcode, payload });
    offset += totalLen;
  }

  return { messages, remaining: buffer.subarray(offset) };
}

function generateRoomCode(rooms) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = "";
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function createArenaServer({ port = 8765, host = "0.0.0.0" } = {}) {
  const rooms = new Map(); // code -> { code, host: client, guest: client | null, status }
  const clients = new Set();

  function sendJson(client, obj) {
    if (!client?.socket || client.socket.destroyed) return;
    try {
      client.socket.write(encodeWsFrame(JSON.stringify(obj), 0x1));
    } catch (_) {}
  }

const VALID_ARENA_IDS = new Set([
  "shibuya_gate",
  "twilight_courtyard",
  "stark_rooftop",
  "metropolis",
  "spartan_caldera",
  "cyber_neon_roof",
  "bifrost_glacier",
  "sakura_bamboo_dojo",
]);
const VALID_CHAR_IDS = new Set([
  "gojo",
  "sukuna",
  "toji",
  "iron_man",
  "luffy",
  "goku",
  "naruto",
  "spiderman",
  "kratos",
  "awakened_sukuna",
]);

  function roomSnapshot(room) {
    return {
      code: room.code,
      status: room.status,
      arenaId: room.arenaId || "shibuya_gate",
      host: room.host
        ? { id: room.host.id, name: room.host.name, charId: room.host.charId, ready: room.host.ready }
        : null,
      guest: room.guest
        ? { id: room.guest.id, name: room.guest.name, charId: room.guest.charId, ready: room.guest.ready }
        : null,
    };
  }

  function broadcastRoomState(room) {
    const snap = roomSnapshot(room);
    if (room.host) sendJson(room.host, { type: "room_state", room: snap });
    if (room.guest) sendJson(room.guest, { type: "room_state", room: snap });
  }

  function leaveCurrentRoom(client) {
    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;

    if (room.host === client) {
      if (room.guest) {
        sendJson(room.guest, { type: "peer_left", reason: "Host closed the room" });
        room.guest.roomCode = null;
      }
      rooms.delete(room.code);
    } else if (room.guest === client) {
      room.guest = null;
      room.status = "waiting";
      if (room.host) {
        sendJson(room.host, { type: "peer_left", reason: "Friend left the match" });
        broadcastRoomState(room);
      }
    }
  }

  function handleWsMessage(client, rawText) {
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch (_) {
      return;
    }
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "ping") {
      sendJson(client, { type: "pong", ts: msg.ts });
      return;
    }

    if (msg.type === "create_room") {
      leaveCurrentRoom(client);
      const code = generateRoomCode(rooms);
      client.name = String(msg.name || "HOST").slice(0, 18);
      client.charId = VALID_CHAR_IDS.has(msg.charId) ? msg.charId : "gojo";
      client.ready = true;
      client.roomCode = code;
      const arenaId = VALID_ARENA_IDS.has(msg.arenaId) ? msg.arenaId : "shibuya_gate";
      const room = { code, host: client, guest: null, status: "waiting", arenaId };
      rooms.set(code, room);
      sendJson(client, { type: "room_created", code, role: "host", room: roomSnapshot(room) });
      return;
    }

    if (msg.type === "join_room") {
      const code = String(msg.code || "").trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        sendJson(client, { type: "room_error", message: `Room "${code}" not found` });
        return;
      }
      if (room.guest && room.guest !== client) {
        sendJson(client, { type: "room_error", message: `Room "${code}" already has 2 fighters` });
        return;
      }
      leaveCurrentRoom(client);
      client.name = String(msg.name || "FRIEND").slice(0, 18);
      client.charId = VALID_CHAR_IDS.has(msg.charId) ? msg.charId : "gojo";
      client.ready = true;
      client.roomCode = code;
      room.guest = client;
      room.status = "ready";
      sendJson(client, { type: "room_joined", code, role: "guest", room: roomSnapshot(room) });
      broadcastRoomState(room);
      return;
    }

    if (msg.type === "leave_room") {
      leaveCurrentRoom(client);
      return;
    }

    const room = client.roomCode ? rooms.get(client.roomCode) : null;
    if (!room) return;

    if (msg.type === "set_player_config" || msg.type === "update_config") {
      if (typeof msg.charId === "string") {
        client.charId = VALID_CHAR_IDS.has(msg.charId) ? msg.charId : "gojo";
      }
      if (typeof msg.name === "string") client.name = msg.name.slice(0, 18);
      if (typeof msg.ready === "boolean") client.ready = msg.ready;
      if (typeof msg.arenaId === "string") {
        if (client !== room.host) {
          sendJson(client, { type: "room_error", message: "Only Host can change the arena stage." });
          return;
        }
        if (room.status === "playing") {
          sendJson(client, { type: "room_error", message: "Stage is locked while match is active." });
          return;
        }
        if (!VALID_ARENA_IDS.has(msg.arenaId)) {
          sendJson(client, { type: "room_error", message: `Invalid arenaId "${msg.arenaId}"` });
          return;
        }
        room.arenaId = msg.arenaId;
      }
      broadcastRoomState(room);
      return;
    }

    if (msg.type === "start_match") {
      if (client !== room.host || !room.guest) return;
      room.status = "playing";
      const payload = {
        type: "match_start",
        arenaId: room.arenaId || "shibuya_gate",
        room: roomSnapshot(room),
      };
      sendJson(room.host, payload);
      sendJson(room.guest, payload);
      return;
    }

    if (msg.type === "relay") {
      const peer = client === room.host ? room.guest : room.host;
      if (peer) {
        sendJson(peer, { type: "relay", payload: msg.payload });
      }
    }
  }

  const staticCache = new Map();

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      const pathname = decodeURIComponent(reqUrl.pathname);

      if (pathname === "/api/net-info") {
        const body = JSON.stringify({
          port,
          lanAddresses: getLanAddresses(),
          roomCount: rooms.size,
        });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(body);
        return;
      }

      const relPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const safePath = path.normalize(path.join(WEB_ROOT, relPath));
      if (!safePath.startsWith(WEB_ROOT)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      const stat = await fs.stat(safePath);
      if (!stat.isFile()) {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }

      const ext = path.extname(safePath).toLowerCase();
      const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
      const hasVersion = reqUrl.searchParams.has("v");
      const cacheControl =
        hasVersion || IMMUTABLE_EXTS.has(ext)
          ? "public, max-age=31536000, immutable"
          : ext === ".html"
            ? "no-cache"
            : "public, max-age=0, must-revalidate";

      if (req.headers["if-none-match"] === etag) {
        res.writeHead(304, { ETag: etag, "Cache-Control": cacheControl, Vary: "Accept-Encoding" });
        res.end();
        return;
      }

      let entry = staticCache.get(safePath);
      if (!entry || entry.etag !== etag) {
        const raw = await fs.readFile(safePath);
        entry = { etag, raw, br: null, gz: null };
        if (staticCache.size > 48) {
          staticCache.delete(staticCache.keys().next().value);
        }
        staticCache.set(safePath, entry);
      }

      const acceptEnc = String(req.headers["accept-encoding"] || "");
      const headers = {
        "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
        "Cache-Control": cacheControl,
        ETag: etag,
        Vary: "Accept-Encoding",
      };

      if (COMPRESSIBLE_EXTS.has(ext) && entry.raw.length > 1024) {
        if (/\bbr\b/i.test(acceptEnc)) {
          if (!entry.br) {
            entry.br = await brotliAsync(entry.raw, {
              params: { [zlib.constants.BROTLI_PARAM_QUALITY]: ext === ".glb" ? 4 : 5 },
            });
          }
          headers["Content-Encoding"] = "br";
          headers["Content-Length"] = String(entry.br.length);
          res.writeHead(200, headers);
          res.end(entry.br);
          return;
        }
        if (/\bgzip\b/i.test(acceptEnc)) {
          if (!entry.gz) {
            entry.gz = await gzipAsync(entry.raw, { level: 6 });
          }
          headers["Content-Encoding"] = "gzip";
          headers["Content-Length"] = String(entry.gz.length);
          res.writeHead(200, headers);
          res.end(entry.gz);
          return;
        }
      }

      headers["Content-Length"] = String(entry.raw.length);
      res.writeHead(200, headers);
      res.end(entry.raw);
    } catch (err) {
      if (err?.code === "ENOENT" || err?.code === "EISDIR") {
        res.writeHead(404);
        res.end("Not Found");
      } else {
        res.writeHead(500);
        res.end("Internal Server Error");
      }
    }
  });

  server.on("upgrade", (req, socket) => {
    const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (reqUrl.pathname !== "/ws") {
      socket.destroy();
      return;
    }
    const key = req.headers["sec-websocket-key"];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
    socket.write(
      [
        "HTTP/1.1 101 Switching Protocols",
        "Upgrade: websocket",
        "Connection: Upgrade",
        `Sec-WebSocket-Accept: ${accept}`,
        "\r\n",
      ].join("\r\n")
    );

    const client = {
      id: crypto.randomUUID().slice(0, 8),
      socket,
      roomCode: null,
      name: "FIGHTER",
      charId: "gojo",
      ready: true,
      buf: Buffer.alloc(0),
      fragChunks: [],
    };
    clients.add(client);

    socket.on("data", (chunk) => {
      client.buf = Buffer.concat([client.buf, chunk]);
      const { messages, remaining } = parseWsFrames(client.buf);
      client.buf = remaining;

      for (const frame of messages) {
        if (frame.opcode === 0x8) {
          socket.end(Buffer.from([0x88, 0x00]));
          leaveCurrentRoom(client);
          clients.delete(client);
          return;
        }
        if (frame.opcode === 0x9) {
          // Respond Pong cleanly
          const pong = Buffer.concat([Buffer.from([0x8a, frame.payload.length]), frame.payload]);
          socket.write(pong);
          continue;
        }
        if (frame.opcode === 0x1 || frame.opcode === 0x0) {
          client.fragChunks.push(frame.payload);
          if (frame.fin) {
            const fullText = Buffer.concat(client.fragChunks).toString("utf8");
            client.fragChunks.length = 0;
            handleWsMessage(client, fullText);
          }
        }
      }
    });

    const cleanup = () => {
      leaveCurrentRoom(client);
      clients.delete(client);
    };
    socket.on("close", cleanup);
    socket.on("error", cleanup);
  });

  return {
    server,
    rooms,
    listen: () =>
      new Promise((resolve) => {
        server.listen(port, host, () => {
          const addr = server.address();
          resolve(addr?.port || port);
        });
      }),
    close: () =>
      new Promise((resolve) => {
        for (const c of clients) {
          try { c.socket.destroy(); } catch (_) {}
        }
        server.close(() => resolve());
      }),
  };
}

// Start server when executed directly (`node server.mjs`)
const isDirect = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirect) {
  const port = Number(process.env.PORT || 8765);
  const arenaSrv = createArenaServer({ port, host: "0.0.0.0" });
  arenaSrv.listen().then((actualPort) => {
    const lans = getLanAddresses();
    console.log(`JJK Cursed Clash Server running on:`);
    console.log(`  Local:   http://127.0.0.1:${actualPort}`);
    for (const ip of lans) {
      console.log(`  Wi-Fi:   http://${ip}:${actualPort}`);
    }
  });
}
