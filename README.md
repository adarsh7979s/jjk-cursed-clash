# ⚡ Jujutsu Kaisen — Cursed Clash 3D Arena Fighter

A 3D martial-arts arena fighting game built with **Three.js** and **Node.js**, featuring **Satoru Gojo** vs **Ryomen Sukuna** with distinct movesets, special techniques, Domain Expansions, and real-time **1v1 Multiplayer** over WebSocket.

---

## 🎮 Features

- **Satoru Gojo**:
  - Combat Style: *Limitless Wing-Chun & Six Eyes*
  - Abilities: *Limitless (Infinity Barrier)*, *Cursed Technique Lapse: Blue*, *Cursed Technique Reversal: Red*, *Imaginary Technique: Hollow Purple*
  - Domain Expansion: *Unlimited Void* (Unmasks Six Eyes, freezes opponent in sensory overload)

- **Ryomen Sukuna**:
  - Combat Style: *Shrine Slashes · Claw Brawler & Fuga*
  - Abilities: *King's Awakening (RCT Heal + Overdrive)*, *Dismantle (Tri-Blade Flying Slashes)*, *Cleave Spiderweb (Guard-Shattering Ground Rend)*, *Divine Flame: Fuga (Hellfire Arrow Nova)*
  - Domain Expansion: *Malevolent Shrine* (Barrierless domain with continuous Slashing Relentless)

- **Combat System**:
  - Frame-accurate startup, active, and recovery phases
  - Light attack chains, heavy attacks, dodge sidesteps, air jumps, dash sprints
  - Block & Perfect Parry system
  - Cursed Energy & Domain Expansion charge meters
  - 5 Playable Levels & Free Training Practice Mode
  - Custom anime voice clips loader & HUD/volume settings

- **Multiplayer 1v1**:
  - Host-authoritative WebSocket architecture on a single port (`8765`)
  - Private 4-letter room codes and 1-click invite link sharing
  - Real-time snapshot interpolation and event-driven combat sync
  - Works on Localhost, Wi-Fi LAN, and over the Internet via Cloudflare Tunnel / Render / Railway

---

## 🕹️ Controls (Default Keyboard)

| Action | Key |
|---|---|
| **Move** | `W` `A` `S` `D` |
| **Light Attack / Combo** | `J` |
| **Heavy Attack** | `K` |
| **Block / Parry** | `L` |
| **Dodge / Sidestep** | `Q` |
| **Jump** | `Space` |
| **Dash / Sprint** | `Shift` |
| **Lock-On Target** | `Tab` |
| **Ability 1 (Buff / Barrier)** | `F` |
| **Ability 2 (Ranged Attack)** | `E` |
| **Ability 3 (Breaker / Repulsion)** | `R` |
| **Ability 4 (Ultimate / Nova)** | `T` |
| **Domain Expansion** | `V` |
| **Toggle Gojo Blindfold** | `B` |
| **Settings / Pause** | `Esc` |

---

## 🚀 Quick Start (Local & LAN)

1. **Install dependencies**:
   ```bash
   cd web
   npm install
   ```

2. **Start the game server**:
   ```bash
   node server.mjs
   ```
   Or double-click `play_browser_game.bat`.

3. **Play**:
   - Open [http://127.0.0.1:8765](http://127.0.0.1:8765) in Chrome or Edge.
   - For LAN multiplayer, friends on the same Wi-Fi connect to `http://<YOUR_IP>:8765`.

---

## 🌐 Online Multiplayer Deployment

See [Multiplayer Deployment Guide](web/server.mjs) for deploying to **Render.com**, **Railway**, or tunneling with **Cloudflare Tunnel**.
