/**
 * ArenaBuilder.js
 * Builds and preserves the Jujutsu High Courtyard arena (ground tiles, center ring,
 * walls, Torii gate, stone Toro lanterns, trees, and 3 interactive training dummies),
 * plus modular Domain Expansion visual takeover ("Unlimited Void" cosmos & barrier).
 */

import * as THREE from "three";
import { getArenaTheme } from "./LevelCatalog.js";

const TWILIGHT_TOP = new THREE.Color(0x284b84);
const TWILIGHT_MID = new THREE.Color(0xdba88b);
const TWILIGHT_BOT = new THREE.Color(0x232732);
const TWILIGHT_FOG = new THREE.Color(0xd8b8a4);

function createCourtyardMaps(anisotropy = 4) {
  const size = 1024;
  const albedoC = document.createElement("canvas");
  const bumpC = document.createElement("canvas");
  albedoC.width = albedoC.height = size;
  bumpC.width = bumpC.height = size;
  const actx = albedoC.getContext("2d");
  const bctx = bumpC.getContext("2d");

  actx.fillStyle = "#2b2f38";
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = "#181818";
  bctx.fillRect(0, 0, size, size);

  const tiles = 8;
  const step = size / tiles;
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const h = ((tx * 37 + ty * 91 + tx * ty * 13) % 23) / 23.0;
      const base = Math.floor(82 + h * 26);
      const x = tx * step + 4;
      const y = ty * step + 4;
      const w = step - 8;

      // Slate stone base
      actx.fillStyle = `rgb(${Math.floor(base * 0.94)}, ${Math.floor(base * 0.97)}, ${Math.floor(base * 1.05)})`;
      actx.fillRect(x, y, w, w);

      // Subtle bevel edge highlight & bottom shadow for crisp relief
      actx.fillStyle = "rgba(255, 255, 255, 0.08)";
      actx.fillRect(x, y, w, 3);
      actx.fillRect(x, y, 3, w);
      actx.fillStyle = "rgba(0, 0, 0, 0.16)";
      actx.fillRect(x, y + w - 3, w, 3);
      actx.fillRect(x + w - 3, y, 3, w);

      // Mineral stone grain speckles
      for (let s = 0; s < 28; s++) {
        const sx = x + ((tx * 53 + ty * 19 + s * 41) % (w - 6)) + 2;
        const sy = y + ((tx * 29 + ty * 71 + s * 37) % (w - 6)) + 2;
        const shade = (s % 2 === 0) ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.09)";
        actx.fillStyle = shade;
        actx.fillRect(sx, sy, 3 + (s % 3), 2 + (s % 2));
      }

      bctx.fillStyle = `rgb(${Math.floor(165 + h * 45)}, ${Math.floor(165 + h * 45)}, ${Math.floor(165 + h * 45)})`;
      bctx.fillRect(x, y, w, w);
    }
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(10, 10);
  map.anisotropy = anisotropy;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(10, 10);
  bumpMap.anisotropy = anisotropy;

  return { map, bumpMap };
}

function createRingArenaMap(anisotropy = 4) {
  const size = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 512);
  grad.addColorStop(0, "#464e60");
  grad.addColorStop(0.68, "#343b4a");
  grad.addColorStop(0.92, "#292f3c");
  grad.addColorStop(1, "#1e232e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Fine radial stone masonry blocks & subtle weathering
  ctx.strokeStyle = "rgba(12, 16, 24, 0.35)";
  ctx.lineWidth = 3;
  for (const r of [140, 240, 340, 440]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(130, 215, 255, 0.24)";
  ctx.lineWidth = 3.5;
  for (const r of [140, 290, 440]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Outer bevel compass tick marks
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const isMajor = i % 4 === 0;
    ctx.strokeStyle = isMajor ? "rgba(170, 232, 255, 0.32)" : "rgba(255, 255, 255, 0.1)";
    ctx.lineWidth = isMajor ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (isMajor ? 452 : 464), cy + Math.sin(a) * (isMajor ? 452 : 464));
    ctx.lineTo(cx + Math.cos(a) * 484, cy + Math.sin(a) * 484);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 140, cy + Math.sin(a) * 140);
    ctx.lineTo(cx + Math.cos(a) * 440, cy + Math.sin(a) * 440);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTempleWallMaps(anisotropy = 4) {
  const w = 1024;
  const h = 512;
  const ac = document.createElement("canvas");
  const bc = document.createElement("canvas");
  ac.width = bc.width = w;
  ac.height = bc.height = h;
  const actx = ac.getContext("2d");
  const bctx = bc.getContext("2d");

  // Upper plastered shikkui bays
  actx.fillStyle = "#525560";
  actx.fillRect(0, 0, w, h);
  bctx.fillStyle = "#909090";
  bctx.fillRect(0, 0, w, h);

  // Subtle plaster grain
  for (let i = 0; i < 420; i++) {
    const gx = (i * 193) % w;
    const gy = (i * 97) % Math.floor(h * 0.66);
    actx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.05)";
    actx.fillRect(gx, gy, 8 + (i % 14), 4 + (i % 6));
  }

  // Timber columns & horizontal nuki beam
  actx.fillStyle = "#22252f";
  bctx.fillStyle = "#c8c8c8";
  for (let px = 0; px < w; px += 256) {
    actx.fillRect(px, 0, 24, h * 0.68);
    bctx.fillRect(px, 0, 24, h * 0.68);
  }
  actx.fillRect(0, h * 0.30, w, 18);
  bctx.fillRect(0, h * 0.30, w, 18);

  // Lower carved ishigaki stone foundation (bottom 34%)
  const stoneTop = Math.floor(h * 0.66);
  actx.fillStyle = "#2b2f38";
  actx.fillRect(0, stoneTop, w, h - stoneTop);
  bctx.fillStyle = "#242424";
  bctx.fillRect(0, stoneTop, w, h - stoneTop);
  const rows = 3;
  const rowH = (h - stoneTop) / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 64;
    for (let bx = -offset; bx < w; bx += 128) {
      const shade = 58 + ((r * 19 + bx * 7) % 20);
      actx.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 9})`;
      actx.fillRect(bx + 3, stoneTop + r * rowH + 3, 122, rowH - 6);
      actx.fillStyle = "rgba(255,255,255,0.08)";
      actx.fillRect(bx + 3, stoneTop + r * rowH + 3, 122, 3);
      bctx.fillStyle = `rgb(${155 + (bx % 35)}, ${155 + (bx % 35)}, ${155 + (bx % 35)})`;
      bctx.fillRect(bx + 3, stoneTop + r * rowH + 3, 122, rowH - 6);
    }
  }

  // Soft grime near eaves & ground
  const g = actx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "rgba(10,12,18,0.34)");
  g.addColorStop(0.25, "rgba(0,0,0,0)");
  g.addColorStop(0.85, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(8,10,14,0.45)");
  actx.fillStyle = g;
  actx.fillRect(0, 0, w, h);

  const map = new THREE.CanvasTexture(ac);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  map.anisotropy = anisotropy;
  map.colorSpace = THREE.SRGBColorSpace;

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 1);
  bumpMap.anisotropy = anisotropy;

  return { map, bumpMap };
}

function createShojiTexture(anisotropy = 4) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const ctx = c.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#ffe4b5");
  grad.addColorStop(0.55, "#ffd08a");
  grad.addColorStop(1, "#eba054");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Dark cedar kumiko lattice grid
  ctx.fillStyle = "#261b18";
  const cols = 8;
  const rows = 6;
  for (let i = 0; i <= cols; i++) {
    ctx.fillRect((i * 512) / cols - (i === 0 ? 0 : 5), 0, i === cols / 2 ? 14 : 9, 512);
  }
  for (let j = 0; j <= rows; j++) {
    ctx.fillRect(0, (j * 512) / rows - (j === 0 ? 0 : 4), 512, 8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBarkMaps(anisotropy = 4) {
  const ac = document.createElement("canvas");
  const bc = document.createElement("canvas");
  ac.width = bc.width = 256;
  ac.height = bc.height = 512;
  const actx = ac.getContext("2d");
  const bctx = bc.getContext("2d");
  actx.fillStyle = "#3a261b";
  actx.fillRect(0, 0, 256, 512);
  bctx.fillStyle = "#707070";
  bctx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 64; i++) {
    const x = (i * 37) % 248;
    const w = 3 + (i % 5);
    actx.fillStyle = i % 2 === 0 ? "#24160f" : "#4b3324";
    actx.fillRect(x, 0, w, 512);
    bctx.fillStyle = i % 2 === 0 ? "#2c2c2c" : "#b8b8b8";
    bctx.fillRect(x, 0, w, 512);
  }
  const map = new THREE.CanvasTexture(ac);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = anisotropy;
  return { map, bumpMap };
}

export class ArenaBuilder {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.isMobile = !!options.isMobile;
    this.maxAnisotropy = options.maxAnisotropy || 4;
    this.dummies = [];
    this.domainBlend = 0;
    this.domainTarget = 0;
    this.baseSkyColors = {
      top: TWILIGHT_TOP.clone(),
      mid: TWILIGHT_MID.clone(),
      bot: TWILIGHT_BOT.clone(),
      fog: TWILIGHT_FOG.clone(),
      ringHex: 0x28b8ff,
      rimHex: 0x88bcff,
      moteHex: 0xffc88a,
      sunIntensity: 2.35,
    };
    this.activeDomainColors = {
      top: new THREE.Color(0x050314),
      mid: new THREE.Color(0x26155e),
      bot: new THREE.Color(0x070a1c),
      fog: new THREE.Color(0x0e0a26),
    };

    this._buildSkyAndLights();
    this._buildCourtyardGeometry();
    this._buildTrainingDummies();
    this._buildDomainEnvironment();
  }

  _buildSkyAndLights() {
    this.scene.fog = new THREE.FogExp2(TWILIGHT_FOG.getHex(), 0.0042);

    const skyGeo = new THREE.SphereGeometry(90, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topCol: { value: TWILIGHT_TOP.clone() },
        midCol: { value: TWILIGHT_MID.clone() },
        botCol: { value: TWILIGHT_BOT.clone() },
      },
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topCol;
        uniform vec3 midCol;
        uniform vec3 botCol;
        varying vec3 vPos;
        void main() {
          float h = vPos.y;
          vec3 col = h > 0.0
            ? mix(midCol, topCol, pow(clamp(h, 0.0, 1.0), 0.55))
            : mix(midCol, botCol, clamp(-h * 4.0, 0.0, 1.0));
          // Subtle drifting twilight cloud streaks & distant Kyoto mountain silhouettes
          float ang = atan(vPos.z, vPos.x);
          float cloudBand = exp(-pow((h - 0.22) * 5.2, 2.0)) * (0.5 + 0.5 * sin(ang * 5.0 + h * 18.0));
          col = mix(col, mix(midCol, topCol, 0.28) * 1.12, cloudBand * 0.22);
          float ridgeFar = 0.095 + 0.032 * sin(ang * 3.0 + 0.8) + 0.018 * cos(ang * 7.0);
          float ridgeNear = 0.062 + 0.022 * cos(ang * 5.0 - 0.5) + 0.011 * sin(ang * 11.0);
          if (h > -0.02 && h < ridgeFar) {
            col = mix(col, botCol * 1.15, 0.55);
          }
          if (h > -0.02 && h < ridgeNear) {
            col = mix(col, botCol * 0.92, 0.78);
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, this.skyMat));

    this.hemiLight = new THREE.HemisphereLight(0xaad2ff, 0x3b3536, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe7cb, 2.35);
    this.sunLight.position.set(14, 22, 16);
    this.sunLight.castShadow = true;
    const shRes = this.isMobile ? 512 : 1024;
    this.sunLight.shadow.mapSize.set(shRes, shRes);
    // Tight orthographic shadow frustum focused strictly on the active combat ring
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 42;
    this.sunLight.shadow.camera.left = -9;
    this.sunLight.shadow.camera.right = 9;
    this.sunLight.shadow.camera.top = 9;
    this.sunLight.shadow.camera.bottom = -9;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x88bcff, 0.95);
    this.rimLight.castShadow = false;
    this.rimLight.position.set(-14, 12, -16);
    this.scene.add(this.rimLight);
  }

  _buildCourtyardGeometry() {
    const courtyardMaps = createCourtyardMaps(this.maxAnisotropy);
    this.stoneMat = new THREE.MeshStandardMaterial({ color: 0x626368, roughness: 0.86, metalness: 0.05 });
    this.groundMat = new THREE.MeshStandardMaterial({
      map: courtyardMaps.map,
      bumpMap: courtyardMaps.bumpMap,
      bumpScale: 0.032,
      roughness: 0.84,
      metalness: 0.06,
    });
    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(34, 0.4, 34),
      this.groundMat
    );
    ground.position.y = -0.2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.ringPlatformMat = new THREE.MeshStandardMaterial({
      map: createRingArenaMap(this.maxAnisotropy),
      roughness: 0.72,
      metalness: 0.14,
    });
    const ringPlatform = new THREE.Mesh(
      new THREE.CylinderGeometry(6.4, 6.7, 0.08, 64),
      this.ringPlatformMat
    );
    ringPlatform.position.y = 0.04;
    ringPlatform.receiveShadow = true;
    this.scene.add(ringPlatform);

    this.arenaRingGlowMat = new THREE.MeshStandardMaterial({
      color: 0x2692c8,
      emissive: 0x28b8ff,
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });
    const arenaRingGlow = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.06, 12, 64), this.arenaRingGlowMat);
    arenaRingGlow.rotation.x = Math.PI / 2;
    arenaRingGlow.position.y = 0.08;
    this.scene.add(arenaRingGlow);

    this.shibuyaPropsGroup = new THREE.Group();
    this.shibuyaPropsGroup.name = "shibuyaPropsGroup";
    this.scene.add(this.shibuyaPropsGroup);

    this.starkPropsGroup = new THREE.Group();
    this.starkPropsGroup.name = "starkPropsGroup";
    this.starkPropsGroup.visible = false;
    this.scene.add(this.starkPropsGroup);

    this.metropolisPropsGroup = new THREE.Group();
    this.metropolisPropsGroup.name = "metropolisPropsGroup";
    this.metropolisPropsGroup.visible = false;
    this.scene.add(this.metropolisPropsGroup);

    this.spartaPropsGroup = new THREE.Group();
    this.spartaPropsGroup.name = "spartaPropsGroup";
    this.spartaPropsGroup.visible = false;
    this.scene.add(this.spartaPropsGroup);

    this.cyberPropsGroup = new THREE.Group();
    this.cyberPropsGroup.name = "cyberPropsGroup";
    this.cyberPropsGroup.visible = false;
    this.scene.add(this.cyberPropsGroup);

    this.glacierPropsGroup = new THREE.Group();
    this.glacierPropsGroup.name = "glacierPropsGroup";
    this.glacierPropsGroup.visible = false;
    this.scene.add(this.glacierPropsGroup);

    this.bambooPropsGroup = new THREE.Group();
    this.bambooPropsGroup.name = "bambooPropsGroup";
    this.bambooPropsGroup.visible = false;
    this.scene.add(this.bambooPropsGroup);

    const wallMaps = createTempleWallMaps(this.maxAnisotropy);
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallMaps.map,
      bumpMap: wallMaps.bumpMap,
      bumpScale: 0.028,
      roughness: 0.88,
      metalness: 0.05,
    });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x222836, roughness: 0.68, metalness: 0.14 });
    const trimStoneMat = new THREE.MeshStandardMaterial({ color: 0x4b4f5a, roughness: 0.85, metalness: 0.06 });
    for (const [pos, sz] of [
      [[0, 1.1, 14.5], [30, 2.2, 0.8]],
      [[-14.8, 1.1, 0], [0.8, 2.2, 29]],
      [[14.8, 1.1, 0], [0.8, 2.2, 29]],
      [[-8.5, 1.1, -14.5], [13, 2.2, 0.8]],
      [[8.5, 1.1, -14.5], [13, 2.2, 0.8]],
    ]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(...sz), wallMat);
      w.position.set(...pos);
      w.castShadow = true;
      w.receiveShadow = true;
      this.shibuyaPropsGroup.add(w);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(sz[0] + 0.36, 0.24, sz[2] + 0.36), roofMat);
      cap.position.set(pos[0], pos[1] + sz[1] * 0.5 + 0.12, pos[2]);
      cap.castShadow = true;
      cap.userData.labDetail = true;
      this.shibuyaPropsGroup.add(cap);
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(sz[0] > sz[2] ? sz[0] + 0.2 : 0.22, 0.14, sz[2] > sz[0] ? sz[2] + 0.2 : 0.22), roofMat);
      ridge.position.set(pos[0], pos[1] + sz[1] * 0.5 + 0.28, pos[2]);
      ridge.userData.labDetail = true;
      this.shibuyaPropsGroup.add(ridge);
    }

    // North Torii Gate + Carved Steps + Detailed Shoji Pavilion
    const torii = new THREE.Group();
    torii.position.set(0, 0, -12.8);
    this.shibuyaPropsGroup.add(torii);
    const vermilionMat = new THREE.MeshStandardMaterial({ color: 0xbe2b1f, roughness: 0.48, metalness: 0.08 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x191b23, roughness: 0.52, metalness: 0.12 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a24a, roughness: 0.35, metalness: 0.65 });
    for (const px of [-2.4, 2.4]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.27, 5.4, 20), vermilionMat);
      pillar.position.set(px, 2.7, 0);
      pillar.castShadow = true;
      torii.add(pillar);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 0.52, 16), darkWoodMat);
      plinth.position.set(px, 0.26, 0);
      plinth.userData.labDetail = true;
      torii.add(plinth);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.035, 8, 20), brassMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(px, 4.35, 0);
      collar.userData.labDetail = true;
      torii.add(collar);
    }
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(6.7, 0.26, 0.26), vermilionMat);
    nuki.position.set(0, 4.35, 0);
    nuki.castShadow = true;
    torii.add(nuki);
    const kasagi = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.36, 0.52), darkWoodMat);
    kasagi.position.set(0, 5.46, 0);
    kasagi.castShadow = true;
    torii.add(kasagi);
    const shimaki = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.2, 0.36), vermilionMat);
    shimaki.position.set(0, 5.2, 0);
    shimaki.userData.labDetail = true;
    torii.add(shimaki);
    // Upturned traditional gable tips on kasagi + central tablet plaque
    for (const dir of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.54), darkWoodMat);
      tip.position.set(dir * 4.25, 5.62, 0);
      tip.rotation.z = dir * 0.24;
      tip.castShadow = true;
      tip.userData.labDetail = true;
      torii.add(tip);
    }
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.92, 0.22), darkWoodMat);
    plaque.position.set(0, 4.78, 0.14);
    plaque.userData.labDetail = true;
    torii.add(plaque);
    const plaqueSeal = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.028, 8, 20), brassMat);
    plaqueSeal.position.set(0, 4.78, 0.26);
    plaqueSeal.userData.labDetail = true;
    torii.add(plaqueSeal);

    for (let i = 0; i < 5; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.28, 1.2), trimStoneMat);
      step.position.set(0, 0.14 + i * 0.24, -1.6 - i * 1.1);
      step.receiveShadow = true;
      step.userData.labDetail = true;
      torii.add(step);
    }
    const pav = new THREE.Mesh(new THREE.BoxGeometry(11.4, 4.4, 6.2), wallMat);
    pav.position.set(0, 3.0, -10.5);
    pav.castShadow = true;
    pav.receiveShadow = true;
    torii.add(pav);
    for (const bx of [-5.6, -2.8, 0, 2.8, 5.6]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.30, 4.5, 0.30), darkWoodMat);
      col.position.set(bx, 3.0, -7.32);
      col.castShadow = true;
      col.userData.labDetail = true;
      torii.add(col);
    }
    const shojiTex = createShojiTexture(this.maxAnisotropy);
    const shojiMat = new THREE.MeshStandardMaterial({
      map: shojiTex,
      emissive: 0xffa64a,
      emissiveMap: shojiTex,
      emissiveIntensity: 0.72,
      roughness: 0.55,
    });
    const pavWin = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.5, 0.14), shojiMat);
    pavWin.position.set(0, 3.05, -7.36);
    pavWin.userData.labDetail = true;
    torii.add(pavWin);
    const pavDeck = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.28, 1.4), darkWoodMat);
    pavDeck.position.set(0, 1.28, -7.25);
    pavDeck.receiveShadow = true;
    pavDeck.userData.labDetail = true;
    torii.add(pavDeck);
    const pavRoofLower = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 8.6, 1.4, 4), roofMat);
    pavRoofLower.position.set(0, 5.6, -10.5);
    pavRoofLower.rotation.y = Math.PI / 4;
    pavRoofLower.castShadow = true;
    torii.add(pavRoofLower);
    const pavRoofUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 5.2, 1.6, 4), roofMat);
    pavRoofUpper.position.set(0, 6.95, -10.5);
    pavRoofUpper.rotation.y = Math.PI / 4;
    pavRoofUpper.castShadow = true;
    torii.add(pavRoofUpper);

    // Detailed Multi-Tiered Stone Toro Lanterns placed cleanly around perimeter
    const amberMat = new THREE.MeshStandardMaterial({
      color: 0xffd175,
      emissive: 0xffb24a,
      emissiveIntensity: 2.9,
    });
    for (const lpos of [[-6.8, 0, -10.8], [6.8, 0, -10.8], [-10.4, 0, 6.4], [10.4, 0, 6.4]]) {
      const g = new THREE.Group();
      g.position.set(...lpos);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.46, 0.24, 6), trimStoneMat);
      plinth.position.y = 0.12;
      plinth.castShadow = true;
      plinth.userData.labDetail = true;
      g.add(plinth);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.21, 1.18, 14), trimStoneMat);
      post.position.y = 0.82;
      post.castShadow = true;
      g.add(post);
      const chudai = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.22, 0.18, 6), trimStoneMat);
      chudai.position.y = 1.48;
      chudai.userData.labDetail = true;
      g.add(chudai);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.38), amberMat);
      box.position.y = 1.76;
      g.add(box);
      // Dark carved wood lattice frame around glowing lantern core
      for (const mx of [-0.19, 0.19]) {
        for (const mz of [-0.19, 0.19]) {
          const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.05), darkWoodMat);
          mullion.position.set(mx, 1.76, mz);
          mullion.userData.labDetail = true;
          g.add(mullion);
        }
      }
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.52, 0.34, 6), roofMat);
      roof.position.y = 2.14;
      roof.castShadow = true;
      roof.userData.labDetail = true;
      g.add(roof);
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), brassMat);
      finial.position.y = 2.36;
      finial.userData.labDetail = true;
      g.add(finial);
      if (!this.lanternLights) this.lanternLights = [];
      // Lantern glow relies on emissive amber glass so only the 2 pooled VFX PointLights compile in PBR shaders
      this.shibuyaPropsGroup.add(g);
    }

    // Courtyard Trees: Fissured Cedar Pines + Twilight Sakura Cherry Blossoms
    const barkMaps = createBarkMaps(this.maxAnisotropy);
    const trunkMat = new THREE.MeshStandardMaterial({
      map: barkMaps.map,
      bumpMap: barkMaps.bumpMap,
      bumpScale: 0.04,
      roughness: 0.94,
    });
    const pineLeafA = new THREE.MeshStandardMaterial({ color: 0x22492a, roughness: 0.90 });
    const pineLeafB = new THREE.MeshStandardMaterial({ color: 0x336339, roughness: 0.88 });
    const sakuraLeafA = new THREE.MeshStandardMaterial({ color: 0x7a3854, roughness: 0.86 });
    const sakuraLeafB = new THREE.MeshStandardMaterial({ color: 0xa65072, roughness: 0.84, emissive: 0x381020, emissiveIntensity: 0.25 });

    for (const [tx, ty, tz, isSakura] of [
      [-11.5, 0, -10.5, false],
      [11.5, 0, -10.5, true],
      [-11.5, 0, 11.0, true],
      [11.5, 0, 11.0, false],
    ]) {
      const tg = new THREE.Group();
      tg.position.set(tx, ty, tz);
      const rootFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.56, 0.65, 10), trunkMat);
      rootFlare.position.y = 0.32;
      rootFlare.castShadow = true;
      rootFlare.userData.labDetail = true;
      tg.add(rootFlare);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.34, 3.25, 14), trunkMat);
      trunk.position.y = 1.7;
      trunk.castShadow = true;
      if (tz > 0) trunk.userData.labDetail = true;
      tg.add(trunk);

      const matA = isSakura ? sakuraLeafA : pineLeafA;
      const matB = isSakura ? sakuraLeafB : pineLeafB;
      for (const [bx, bz, rotZ] of [[0.45, 0.2, -0.55], [-0.45, -0.2, 0.52], [0.1, -0.45, 0.42]]) {
        const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.13, 1.35, 8), trunkMat);
        branch.position.set(bx, 2.85, bz);
        branch.rotation.z = rotZ;
        branch.castShadow = true;
        branch.userData.labDetail = true;
        tg.add(branch);
      }
      const foliageSpecs = [
        [[0, 3.95, 0], 1.38, 0.64, matB],
        [[0.92, 3.32, 0.46], 1.08, 0.60, matA],
        [[-0.86, 3.42, -0.36], 1.12, 0.60, matA],
        [[0.22, 3.22, -0.82], 0.98, 0.58, matB],
        [[-0.32, 4.45, 0.28], 0.88, 0.66, matB],
        [[0.45, 4.15, -0.25], 0.78, 0.62, matA],
      ];
      if (!this.foliageShadowMeshes) this.foliageShadowMeshes = [];
      for (let fi = 0; fi < foliageSpecs.length; fi++) {
        const [p, r, sy, mat] = foliageSpecs[fi];
        const lf = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat);
        lf.scale.y = sy;
        lf.position.set(...p);
        lf.castShadow = true;
        if (fi >= 1 || tz > 0) lf.userData.labDetail = true;
        this.foliageShadowMeshes.push(lf);
        tg.add(lf);
      }
      this.shibuyaPropsGroup.add(tg);
    }

    this._buildStarkPropsGroup();
    this._buildMetropolisPropsGroup();
    this._buildSpartaPropsGroup();
    this._buildCyberPropsGroup();
    this._buildGlacierPropsGroup();
    this._buildBambooPropsGroup();

    // Ambient floating twilight embers & courtyard cursed motes (non-colliding atmosphere)
    const moteCount = 140;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 26;
      motePos[i * 3 + 1] = 0.4 + Math.random() * 6.5;
      motePos[i * 3 + 2] = (Math.random() - 0.5) * 26;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
    const moteCanvas = document.createElement("canvas");
    moteCanvas.width = moteCanvas.height = 32;
    const mctx = moteCanvas.getContext("2d");
    const mgrad = mctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    mgrad.addColorStop(0, "rgba(255, 255, 255, 1)");
    mgrad.addColorStop(0.45, "rgba(255, 232, 195, 0.72)");
    mgrad.addColorStop(1, "rgba(255, 190, 120, 0)");
    mctx.fillStyle = mgrad;
    mctx.fillRect(0, 0, 32, 32);
    const moteTex = new THREE.CanvasTexture(moteCanvas);
    this.ambientMoteMat = new THREE.PointsMaterial({
      color: 0xffc88a,
      size: 0.22,
      map: moteTex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ambientMotes = new THREE.Points(moteGeo, this.ambientMoteMat);
    this.scene.add(this.ambientMotes);
  }

  _buildStarkPropsGroup() {
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x303a4a, roughness: 0.34, metalness: 0.78 });
    const deckTrimMat = new THREE.MeshStandardMaterial({ color: 0x1a202c, roughness: 0.48, metalness: 0.62 });
    const arcGlowMat = new THREE.MeshStandardMaterial({
      color: 0x7ef6ff,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.5,
      roughness: 0.25,
    });

    const curbGeoH = new THREE.BoxGeometry(29.6, 0.55, 0.55);
    const curbGeoV = new THREE.BoxGeometry(0.55, 0.55, 29.0);
    const railGeoH = new THREE.BoxGeometry(29.6, 0.10, 0.14);
    const railGeoV = new THREE.BoxGeometry(0.14, 0.10, 29.0);
    for (const [pos, curbGeo, railGeo] of [
      [[0, 0.28, 14.5], curbGeoH, railGeoH],
      [[0, 0.28, -14.5], curbGeoH, railGeoH],
      [[-14.8, 0.28, 0], curbGeoV, railGeoV],
      [[14.8, 0.28, 0], curbGeoV, railGeoV],
    ]) {
      const curb = new THREE.Mesh(curbGeo, deckTrimMat);
      curb.position.set(...pos);
      curb.receiveShadow = true;
      this.starkPropsGroup.add(curb);
      const rail = new THREE.Mesh(railGeo, steelMat);
      rail.position.set(pos[0], 1.15, pos[2]);
      this.starkPropsGroup.add(rail);
    }
    const postGeo = new THREE.BoxGeometry(0.16, 1.25, 0.16);
    for (let i = -12; i <= 12; i += 6) {
      for (const z of [-14.5, 14.5]) {
        const post = new THREE.Mesh(postGeo, steelMat);
        post.position.set(i, 0.62, z);
        this.starkPropsGroup.add(post);
      }
      for (const x of [-14.8, 14.8]) {
        const post = new THREE.Mesh(postGeo, steelMat);
        post.position.set(x, 0.62, i);
        this.starkPropsGroup.add(post);
      }
    }

    // North Stark Tower Arc Core + Skyline Helipad Deck
    const starkNorth = new THREE.Group();
    starkNorth.position.set(0, 0, -13.2);
    this.starkPropsGroup.add(starkNorth);
    const padDeck = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.7, 5.2), deckTrimMat);
    padDeck.position.set(0, 0.35, -3.2);
    padDeck.receiveShadow = true;
    starkNorth.add(padDeck);
    const pylonGeo = new THREE.CylinderGeometry(0.32, 0.48, 5.6, 8);
    for (const px of [-3.4, 3.4]) {
      const pylon = new THREE.Mesh(pylonGeo, steelMat);
      pylon.position.set(px, 2.8, -1.2);
      pylon.rotation.z = px > 0 ? 0.14 : -0.14;
      pylon.castShadow = true;
      starkNorth.add(pylon);
    }
    const gantry = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.42, 0.8), deckTrimMat);
    gantry.position.set(0, 5.55, -1.2);
    starkNorth.add(gantry);
    const reactorOuter = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.16, 10, 32), steelMat);
    reactorOuter.position.set(0, 3.45, -1.2);
    starkNorth.add(reactorOuter);
    const reactorGlow = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.09, 10, 32), arcGlowMat);
    reactorGlow.position.set(0, 3.45, -1.16);
    starkNorth.add(reactorGlow);

    // 4 Corner Stark Arc Perimeter Beacons
    const bBaseGeo = new THREE.CylinderGeometry(0.36, 0.48, 1.4, 8);
    const bCapGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.35, 8);
    for (const [bx, bz] of [[-10.4, -10.4], [10.4, -10.4], [-10.4, 10.4], [10.4, 10.4]]) {
      const pedestal = new THREE.Mesh(bBaseGeo, steelMat);
      pedestal.position.set(bx, 0.7, bz);
      pedestal.castShadow = true;
      this.starkPropsGroup.add(pedestal);
      const core = new THREE.Mesh(bCapGeo, arcGlowMat);
      core.position.set(bx, 1.56, bz);
      this.starkPropsGroup.add(core);
    }
  }

  _buildMetropolisPropsGroup() {
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0x353b4a, roughness: 0.40, metalness: 0.22 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.28, metalness: 0.78 });
    const sunCoreMat = new THREE.MeshStandardMaterial({
      color: 0xffe49e,
      emissive: 0xffb830,
      emissiveIntensity: 2.4,
      roughness: 0.25,
    });

    const wallGeoH = new THREE.BoxGeometry(29.6, 0.9, 0.6);
    const wallGeoV = new THREE.BoxGeometry(0.6, 0.9, 29.0);
    const trimGeoH = new THREE.BoxGeometry(29.8, 0.18, 0.74);
    const trimGeoV = new THREE.BoxGeometry(0.74, 0.18, 29.2);
    for (const [pos, wGeo, tGeo] of [
      [[0, 0.45, 14.5], wallGeoH, trimGeoH],
      [[0, 0.45, -14.5], wallGeoH, trimGeoH],
      [[-14.8, 0.45, 0], wallGeoV, trimGeoV],
      [[14.8, 0.45, 0], wallGeoV, trimGeoV],
    ]) {
      const wall = new THREE.Mesh(wGeo, marbleMat);
      wall.position.set(...pos);
      wall.receiveShadow = true;
      this.metropolisPropsGroup.add(wall);
      const trim = new THREE.Mesh(tGeo, goldMat);
      trim.position.set(pos[0], 0.96, pos[2]);
      this.metropolisPropsGroup.add(trim);
    }

    // North Golden Tournament Triumph Colonnade
    const metroNorth = new THREE.Group();
    metroNorth.position.set(0, 0, -13.0);
    this.metropolisPropsGroup.add(metroNorth);
    const colGeo = new THREE.CylinderGeometry(0.30, 0.36, 5.2, 16);
    const plinthGeo = new THREE.BoxGeometry(1.0, 0.55, 1.0);
    for (const cx of [-4.6, -2.2, 2.2, 4.6]) {
      const base = new THREE.Mesh(plinthGeo, marbleMat);
      base.position.set(cx, 0.27, -0.8);
      metroNorth.add(base);
      const col = new THREE.Mesh(colGeo, marbleMat);
      col.position.set(cx, 2.85, -0.8);
      col.castShadow = true;
      metroNorth.add(col);
      const cap = new THREE.Mesh(plinthGeo, goldMat);
      cap.position.set(cx, 5.48, -0.8);
      metroNorth.add(cap);
    }
    const frieze = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.65, 1.2), goldMat);
    frieze.position.set(0, 5.95, -0.8);
    frieze.castShadow = true;
    metroNorth.add(frieze);
    const solarCrest = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), sunCoreMat);
    solarCrest.position.set(0, 4.2, -0.6);
    metroNorth.add(solarCrest);

    // 4 Corner Golden Tournament Obelisks
    const obGeo = new THREE.CylinderGeometry(0.16, 0.44, 2.2, 4);
    const gemGeo = new THREE.OctahedronGeometry(0.30, 0);
    for (const [bx, bz] of [[-10.6, -10.6], [10.6, -10.6], [-10.6, 10.6], [10.6, 10.6]]) {
      const ob = new THREE.Mesh(obGeo, marbleMat);
      ob.position.set(bx, 1.1, bz);
      ob.rotation.y = Math.PI / 4;
      ob.castShadow = true;
      this.metropolisPropsGroup.add(ob);
      const gem = new THREE.Mesh(gemGeo, sunCoreMat);
      gem.position.set(bx, 2.48, bz);
      this.metropolisPropsGroup.add(gem);
    }
  }

  _buildSpartaPropsGroup() {
    const basaltMat = new THREE.MeshStandardMaterial({ color: 0x292328, roughness: 0.90, metalness: 0.08 });
    const ruinStoneMat = new THREE.MeshStandardMaterial({ color: 0x5c4f49, roughness: 0.84, metalness: 0.06 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x9b642c, roughness: 0.36, metalness: 0.76 });
    const lavaGlowMat = new THREE.MeshStandardMaterial({
      color: 0xff7028,
      emissive: 0xff3b08,
      emissiveIntensity: 2.6,
      roughness: 0.3,
    });

    const wallHGeo = new THREE.BoxGeometry(29.6, 0.85, 0.7);
    const wallVGeo = new THREE.BoxGeometry(0.7, 0.85, 29.0);
    const seamHGeo = new THREE.BoxGeometry(27.0, 0.12, 0.18);
    const seamVGeo = new THREE.BoxGeometry(0.18, 0.12, 27.0);
    for (const [pos, wGeo, sGeo, offset] of [
      [[0, 0.42, 14.5], wallHGeo, seamHGeo, [0, 0.08, -0.45]],
      [[0, 0.42, -14.5], wallHGeo, seamHGeo, [0, 0.08, 0.45]],
      [[-14.8, 0.42, 0], wallVGeo, seamVGeo, [0.45, 0.08, 0]],
      [[14.8, 0.42, 0], wallVGeo, seamVGeo, [-0.45, 0.08, 0]],
    ]) {
      const w = new THREE.Mesh(wGeo, basaltMat);
      w.position.set(...pos);
      w.receiveShadow = true;
      this.spartaPropsGroup.add(w);
      const lava = new THREE.Mesh(sGeo, lavaGlowMat);
      lava.position.set(pos[0] + offset[0], offset[1], pos[2] + offset[2]);
      this.spartaPropsGroup.add(lava);
    }

    // North Fractured Spartan Temple & Omega Arch
    const spartaNorth = new THREE.Group();
    spartaNorth.position.set(0, 0, -13.0);
    this.spartaPropsGroup.add(spartaNorth);
    const doricGeo = new THREE.CylinderGeometry(0.42, 0.50, 5.1, 10);
    for (const cx of [-4.2, 4.2]) {
      const col = new THREE.Mesh(doricGeo, ruinStoneMat);
      col.position.set(cx, 2.55, -0.6);
      col.castShadow = true;
      spartaNorth.add(col);
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.5, 1.25), basaltMat);
      plinth.position.set(cx, 0.25, -0.6);
      spartaNorth.add(plinth);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.85, 1.35), ruinStoneMat);
    lintel.position.set(0, 5.4, -0.6);
    lintel.rotation.z = -0.025;
    lintel.castShadow = true;
    spartaNorth.add(lintel);
    const omegaSeal = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.16, 10, 28, Math.PI * 1.48), bronzeMat);
    omegaSeal.position.set(0, 3.35, -0.3);
    omegaSeal.rotation.z = -Math.PI * 0.24;
    spartaNorth.add(omegaSeal);
    const omegaCore = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.07, 8, 28, Math.PI * 1.48), lavaGlowMat);
    omegaCore.position.set(0, 3.35, -0.22);
    omegaCore.rotation.z = -Math.PI * 0.24;
    spartaNorth.add(omegaCore);

    // 4 Corner Doric Column Ruins & Blazing Fire Braziers
    const brokenColGeo = new THREE.CylinderGeometry(0.36, 0.44, 2.6, 10);
    const bowlGeo = new THREE.CylinderGeometry(0.55, 0.26, 0.6, 12);
    const flameGeo = new THREE.ConeGeometry(0.36, 0.72, 8);
    for (const [rx, rz, rot] of [
      [-10.8, -10.2, 0.14],
      [10.8, -10.2, -0.12],
      [-11.0, 10.6, 0.18],
      [11.0, 10.6, -0.16],
    ]) {
      const ruin = new THREE.Mesh(brokenColGeo, ruinStoneMat);
      ruin.position.set(rx, 1.3, rz);
      ruin.rotation.z = rot;
      ruin.castShadow = true;
      this.spartaPropsGroup.add(ruin);
    }
    for (const [bx, bz] of [[-8.2, -10.8], [8.2, -10.8], [-9.6, 8.6], [9.6, 8.6]]) {
      const bowl = new THREE.Mesh(bowlGeo, bronzeMat);
      bowl.position.set(bx, 0.55, bz);
      bowl.castShadow = true;
      this.spartaPropsGroup.add(bowl);
      const fire = new THREE.Mesh(flameGeo, lavaGlowMat);
      fire.position.set(bx, 1.15, bz);
      this.spartaPropsGroup.add(fire);
    }
  }

  _buildCyberPropsGroup() {
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x1a2030, roughness: 0.34, metalness: 0.78 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0x4c5870, roughness: 0.26, metalness: 0.85 });
    const cyanNeonMat = new THREE.MeshStandardMaterial({
      color: 0x5cf6ff,
      emissive: 0x10dcff,
      emissiveIntensity: 2.6,
      roughness: 0.2,
    });
    const pinkNeonMat = new THREE.MeshStandardMaterial({
      color: 0xff62dc,
      emissive: 0xff1ea8,
      emissiveIntensity: 2.6,
      roughness: 0.2,
    });

    const railHGeo = new THREE.BoxGeometry(29.6, 0.72, 0.42);
    const railVGeo = new THREE.BoxGeometry(0.42, 0.72, 29.0);
    const stripHGeo = new THREE.BoxGeometry(29.4, 0.10, 0.14);
    const stripVGeo = new THREE.BoxGeometry(0.14, 0.10, 28.8);
    for (const [pos, bGeo, sGeo, mat] of [
      [[0, 0.36, 14.5], railHGeo, stripHGeo, cyanNeonMat],
      [[0, 0.36, -14.5], railHGeo, stripHGeo, pinkNeonMat],
      [[-14.8, 0.36, 0], railVGeo, stripVGeo, cyanNeonMat],
      [[14.8, 0.36, 0], railVGeo, stripVGeo, pinkNeonMat],
    ]) {
      const barrier = new THREE.Mesh(bGeo, darkMetalMat);
      barrier.position.set(...pos);
      this.cyberPropsGroup.add(barrier);
      const strip = new THREE.Mesh(sGeo, mat);
      strip.position.set(pos[0], 0.78, pos[2]);
      this.cyberPropsGroup.add(strip);
    }

    // North Holo Deck Billboard Arch + Rotating Holo Ring
    const cyberNorth = new THREE.Group();
    cyberNorth.position.set(0, 0, -13.1);
    this.cyberPropsGroup.add(cyberNorth);
    const spireGeo = new THREE.CylinderGeometry(0.14, 0.38, 6.2, 8);
    for (const sx of [-4.8, 4.8]) {
      const sp = new THREE.Mesh(spireGeo, chromeMat);
      sp.position.set(sx, 3.1, -0.8);
      sp.castShadow = true;
      cyberNorth.add(sp);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.45, 0.18), sx < 0 ? cyanNeonMat : pinkNeonMat);
      screen.position.set(sx * 0.76, 3.8, -0.5);
      screen.rotation.y = sx < 0 ? 0.25 : -0.25;
      cyberNorth.add(screen);
    }
    this.cyberHoloRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.08, 10, 36), cyanNeonMat);
    this.cyberHoloRing.position.set(0, 3.6, -0.9);
    cyberNorth.add(this.cyberHoloRing);
    const cyberInnerRing = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.06, 8, 32), pinkNeonMat);
    cyberInnerRing.position.set(0, 3.6, -0.85);
    cyberNorth.add(cyberInnerRing);

    // 4 Corner Rooftop Tech Pylons & Neon Beacons
    const pylonGeo = new THREE.BoxGeometry(0.95, 2.2, 0.95);
    const rodGeo = new THREE.CylinderGeometry(0.10, 0.10, 1.35, 10);
    for (const [bx, bz, neonMat] of [
      [-10.6, -10.6, pinkNeonMat],
      [10.6, -10.6, cyanNeonMat],
      [-10.6, 10.6, cyanNeonMat],
      [10.6, 10.6, pinkNeonMat],
    ]) {
      const box = new THREE.Mesh(pylonGeo, darkMetalMat);
      box.position.set(bx, 1.1, bz);
      box.castShadow = true;
      this.cyberPropsGroup.add(box);
      const rod = new THREE.Mesh(rodGeo, neonMat);
      rod.position.set(bx, 2.85, bz);
      this.cyberPropsGroup.add(rod);
    }
  }

  _buildGlacierPropsGroup() {
    const runeStoneMat = new THREE.MeshStandardMaterial({ color: 0x2a3646, roughness: 0.82, metalness: 0.12 });
    const iceCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x90eeff,
      emissive: 0x1e90c4,
      emissiveIntensity: 0.75,
      roughness: 0.16,
      metalness: 0.18,
    });
    const auroraMat = new THREE.MeshStandardMaterial({
      color: 0x6bffd2,
      emissive: 0x1ee69a,
      emissiveIntensity: 2.3,
      roughness: 0.25,
    });

    const ledgeHGeo = new THREE.BoxGeometry(29.6, 0.65, 0.75);
    const ledgeVGeo = new THREE.BoxGeometry(0.75, 0.65, 29.0);
    for (const [pos, lGeo] of [
      [[0, 0.32, 14.5], ledgeHGeo],
      [[0, 0.32, -14.5], ledgeHGeo],
      [[-14.8, 0.32, 0], ledgeVGeo],
      [[14.8, 0.32, 0], ledgeVGeo],
    ]) {
      const ledge = new THREE.Mesh(lGeo, runeStoneMat);
      ledge.position.set(...pos);
      this.glacierPropsGroup.add(ledge);
    }

    // North Nordic Rune Monolith Arch + Floating Aurora Prism
    const glacierNorth = new THREE.Group();
    glacierNorth.position.set(0, 0, -13.0);
    this.glacierPropsGroup.add(glacierNorth);
    const slabGeo = new THREE.BoxGeometry(1.35, 5.4, 0.95);
    for (const gx of [-3.3, 3.3]) {
      const slab = new THREE.Mesh(slabGeo, runeStoneMat);
      slab.position.set(gx, 2.7, -0.7);
      slab.rotation.z = gx > 0 ? 0.10 : -0.10;
      slab.castShadow = true;
      glacierNorth.add(slab);
      const rune = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.8, 1.02), auroraMat);
      rune.position.set(gx, 2.7, -0.7);
      rune.rotation.z = gx > 0 ? 0.10 : -0.10;
      glacierNorth.add(rune);
    }
    const bridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.75, 1.15), runeStoneMat);
    bridgeBeam.position.set(0, 5.55, -0.7);
    glacierNorth.add(bridgeBeam);
    this.glacierPrism = new THREE.Mesh(new THREE.OctahedronGeometry(0.88, 0), auroraMat);
    this.glacierPrism.position.set(0, 3.45, -0.5);
    glacierNorth.add(this.glacierPrism);

    // 4 Corner Glacial Ice Crystal Clusters
    const bigShardGeo = new THREE.ConeGeometry(0.65, 3.4, 6);
    const smallShardGeo = new THREE.ConeGeometry(0.42, 2.1, 6);
    for (const [bx, bz] of [[-10.6, -10.6], [10.6, -10.6], [-10.6, 10.6], [10.6, 10.6]]) {
      const cluster = new THREE.Group();
      cluster.position.set(bx, 0, bz);
      const s1 = new THREE.Mesh(bigShardGeo, iceCrystalMat);
      s1.position.set(0, 1.6, 0);
      s1.rotation.set(bx < 0 ? 0.18 : -0.18, 0.3, bz < 0 ? 0.16 : -0.16);
      s1.castShadow = true;
      cluster.add(s1);
      const s2 = new THREE.Mesh(smallShardGeo, iceCrystalMat);
      s2.position.set(bx < 0 ? 0.65 : -0.65, 0.95, 0.45);
      s2.rotation.z = bx < 0 ? -0.35 : 0.35;
      cluster.add(s2);
      const s3 = new THREE.Mesh(smallShardGeo, auroraMat);
      s3.scale.setScalar(0.55);
      s3.position.set(0, 0.55, bz < 0 ? 0.7 : -0.7);
      cluster.add(s3);
      this.glacierPropsGroup.add(cluster);
    }
  }

  _buildBambooPropsGroup() {
    const cedarMat = new THREE.MeshStandardMaterial({ color: 0x3b261d, roughness: 0.86, metalness: 0.05 });
    const lacquerMat = new THREE.MeshStandardMaterial({ color: 0xb62620, roughness: 0.44, metalness: 0.12 });
    const bambooMat = new THREE.MeshStandardMaterial({ color: 0x3d723c, roughness: 0.62, metalness: 0.05 });
    const chouchinMat = new THREE.MeshStandardMaterial({
      color: 0xffb866,
      emissive: 0xff5a18,
      emissiveIntensity: 2.5,
      roughness: 0.3,
    });
    const moonMat = new THREE.MeshBasicMaterial({ color: 0xff7e42, side: THREE.DoubleSide });

    // Low Cedar Dojo Fence Rails
    const railHGeo = new THREE.BoxGeometry(29.4, 0.16, 0.18);
    const railVGeo = new THREE.BoxGeometry(0.18, 0.16, 28.8);
    for (const [pos, rGeo] of [
      [[0, 0.95, 14.5], railHGeo],
      [[0, 0.95, -14.5], railHGeo],
      [[-14.8, 0.95, 0], railVGeo],
      [[14.8, 0.95, 0], railVGeo],
    ]) {
      const rail = new THREE.Mesh(rGeo, lacquerMat);
      rail.position.set(...pos);
      this.bambooPropsGroup.add(rail);
      const baseBeam = new THREE.Mesh(rGeo, cedarMat);
      baseBeam.scale.y = 2.6;
      baseBeam.position.set(pos[0], 0.22, pos[2]);
      this.bambooPropsGroup.add(baseBeam);
    }

    // North Giant Harvest Moon + Crimson Dojo Bridge Torii
    const moon = new THREE.Mesh(new THREE.CircleGeometry(7.2, 40), moonMat);
    moon.position.set(0, 7.6, -24.5);
    this.bambooPropsGroup.add(moon);

    const bNorth = new THREE.Group();
    bNorth.position.set(0, 0, -13.0);
    this.bambooPropsGroup.add(bNorth);
    for (const px of [-2.8, 2.8]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 4.6, 12), lacquerMat);
      p.position.set(px, 2.3, -0.4);
      p.castShadow = true;
      bNorth.add(p);
    }
    const crossTop = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.36, 0.45), cedarMat);
    crossTop.position.set(0, 4.6, -0.4);
    bNorth.add(crossTop);
    const lanternCGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.56, 12);
    for (const lx of [-1.7, 1.7]) {
      const l = new THREE.Mesh(lanternCGeo, chouchinMat);
      l.position.set(lx, 3.85, -0.4);
      bNorth.add(l);
    }

    // Towering Corner Bamboo Stalk Clusters + Chouchin Corner Posts
    const stalkGeo = new THREE.CylinderGeometry(0.10, 0.14, 5.4, 8);
    const postGeo = new THREE.BoxGeometry(0.32, 1.5, 0.32);
    for (const [cx, cz] of [[-11.2, -10.8], [11.2, -10.8], [-11.4, 10.6], [11.4, 10.6]]) {
      const grove = new THREE.Group();
      grove.position.set(cx, 0, cz);
      for (const [ox, oz, tiltX, tiltZ] of [
        [-0.4, -0.3, 0.04, -0.05],
        [0.4, -0.1, -0.05, 0.04],
        [0.1, 0.45, 0.06, 0.03],
        [-0.35, 0.35, -0.03, -0.06],
      ]) {
        const s = new THREE.Mesh(stalkGeo, bambooMat);
        s.position.set(ox, 2.7, oz);
        s.rotation.set(tiltX, 0, tiltZ);
        s.castShadow = true;
        grove.add(s);
      }
      this.bambooPropsGroup.add(grove);

      const post = new THREE.Mesh(postGeo, cedarMat);
      post.position.set(cx * 0.85, 0.75, cz * 0.85);
      this.bambooPropsGroup.add(post);
      const lamp = new THREE.Mesh(lanternCGeo, chouchinMat);
      lamp.position.set(cx * 0.85, 1.78, cz * 0.85);
      this.bambooPropsGroup.add(lamp);
    }
  }

  _buildTrainingDummies() {
    this.practiceCoords = [[0, -3.6], [-3.6, -1.8], [3.6, -1.8]];
    this.vsCoords = [[-7.6, -6.5], [7.6, -6.5], [0, -9.2]];

    for (const [dx, dz] of this.vsCoords) {
      const root = new THREE.Group();
      root.position.set(dx, 0, dz);
      this.scene.add(root);

      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.18, 18), this.stoneMat);
      base.position.y = 0.09;
      base.receiveShadow = true;
      root.add(base);

      const pivot = new THREE.Group();
      pivot.position.y = 0.18;
      root.add(pivot);

      const woodMat = new THREE.MeshStandardMaterial({ color: 0x523420, roughness: 0.8 });
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.65, 14), woodMat);
      pole.position.y = 0.82;
      pole.castShadow = true;
      pivot.add(pole);

      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.11, 0.11), woodMat);
      cross.position.y = 1.24;
      cross.castShadow = true;
      pivot.add(cross);

      const padMat = new THREE.MeshStandardMaterial({
        color: 0xd9be8a,
        roughness: 0.9,
        emissive: 0x26d8ff,
        emissiveIntensity: 0,
      });
      const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.75, 16), padMat);
      chest.position.y = 1.15;
      chest.castShadow = true;
      pivot.add(chest);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), padMat);
      head.position.y = 1.72;
      head.castShadow = true;
      pivot.add(head);

      this.dummies.push({
        root,
        pivot,
        padMat,
        tiltRot: new THREE.Vector2(0, 0),
        tiltVel: new THREE.Vector2(0, 0),
        flash: 0,
      });
    }
  }

  setPracticeMode(isPractice) {
    const coords = isPractice ? this.practiceCoords : this.vsCoords;
    for (let i = 0; i < this.dummies.length; i++) {
      this.dummies[i].root.position.set(coords[i][0], 0, coords[i][1]);
      this.dummies[i].root.visible = !isPractice;
      this.dummies[i].tiltRot.set(0, 0);
      this.dummies[i].tiltVel.set(0, 0);
    }
  }

  _buildDomainEnvironment() {
    this.domainGroup = new THREE.Group();
    this.domainGroup.visible = false;
    this.scene.add(this.domainGroup);

    // Cosmic starfield & void dust
    const count = 480;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 8 + Math.random() * 24;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.48;
      pos[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
      pos[i * 3 + 1] = 0.8 + Math.sin(phi) * r * 0.75;
      pos[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    // Create circular gradient sprite texture so stars render as round dots, not squares
    const starCanvas = document.createElement("canvas");
    starCanvas.width = starCanvas.height = 32;
    const sctx = starCanvas.getContext("2d");
    const grad = sctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(220, 240, 255, 1)");
    grad.addColorStop(0.4, "rgba(180, 220, 255, 0.8)");
    grad.addColorStop(1, "rgba(100, 160, 255, 0)");
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 32, 32);
    const starTex = new THREE.CanvasTexture(starCanvas);
    this.starMat = new THREE.PointsMaterial({
      color: 0xd0e8ff,
      size: 0.32,
      map: starTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.stars = new THREE.Points(geo, this.starMat);
    this.domainGroup.add(this.stars);

    // Orbiting Information Halo Rings
    this.haloRings = [];
    for (const [radius, col, rotX] of [
      [13.5, 0xa864ff, 0.35],
      [15.0, 0x56d8ff, -0.45],
      [12.8, 0xffffff, 0.08],
    ]) {
      const mat = new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.075, 10, 96), mat);
      ring.position.y = 4.5;
      ring.rotation.x = Math.PI / 2 + rotX;
      this.domainGroup.add(ring);
      this.haloRings.push({ ring, mat, rotX });
    }

    // Spherical Semitransparent Barrier Edge (Unlimited Void only)
    this.barrierMat = new THREE.MeshBasicMaterial({
      color: 0x3b1f7a,
      transparent: true,
      opacity: 0,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.barrierSphere = new THREE.Mesh(new THREE.SphereGeometry(14.5, 32, 24), this.barrierMat);
    this.barrierSphere.position.y = 1.0;
    this.domainGroup.add(this.barrierSphere);

    // Barrierless Malevolent Shrine Motif Group (torii pillars + glowing shrine aura + mandala floor)
    this.shrineConstruct = new THREE.Group();
    this.shrineConstruct.visible = false;
    this.shrineMats = [];
    const redMat = new THREE.MeshBasicMaterial({
      color: 0x9c1020,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const darkShrineMat = new THREE.MeshBasicMaterial({
      color: 0x26060b,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const glyphMat = new THREE.MeshBasicMaterial({
      color: 0xff3b58,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shrineMats.push(redMat, darkShrineMat, glyphMat);

    // Towering demonic Shrine Torii monument rising behind center-north during expansion
    for (const px of [-2.8, 2.8]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 8.6, 12), darkShrineMat);
      col.position.set(px, 4.3, -5.2);
      this.shrineConstruct.add(col);
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.45, 12), redMat);
      trim.position.set(px, 7.2, -5.2);
      this.shrineConstruct.add(trim);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.55, 0.8), darkShrineMat);
    lintel.position.set(0, 8.4, -5.2);
    const roofEave = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.48, 1.4), redMat);
    roofEave.position.set(0, 9.0, -5.2);
    const coreEye = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.09, 10, 48), glyphMat);
    coreEye.position.set(0, 4.8, -5.0);
    const floorSeal = new THREE.Mesh(new THREE.RingGeometry(6.6, 6.9, 48), glyphMat);
    floorSeal.rotation.x = -Math.PI / 2;
    floorSeal.position.y = 0.12;
    this.shrineConstruct.add(lintel, roofEave, coreEye, floorSeal);
    this.domainGroup.add(this.shrineConstruct);
    this.isShrineDomain = false;
  }

  setArenaTheme(arenaIdOrSpec = "twilight_courtyard") {
    const arenaKey = typeof arenaIdOrSpec === "object" && arenaIdOrSpec
      ? (arenaIdOrSpec.id || "twilight_courtyard")
      : arenaIdOrSpec;
    const theme = typeof arenaIdOrSpec === "object" && arenaIdOrSpec
      ? arenaIdOrSpec
      : getArenaTheme(arenaIdOrSpec);
    if (!theme) return;
    this.baseSkyColors.top.setHex(theme.topHex);
    this.baseSkyColors.mid.setHex(theme.midHex);
    this.baseSkyColors.bot.setHex(theme.botHex);
    this.baseSkyColors.fog.setHex(theme.fogHex);
    this.baseSkyColors.ringHex = theme.ringHex;
    this.baseSkyColors.rimHex = theme.rimHex;
    this.baseSkyColors.moteHex = theme.moteHex ?? 0xffc88a;
    this.baseSkyColors.sunIntensity = theme.sunIntensity || 2.35;

    if (this.arenaRingGlowMat) this.arenaRingGlowMat.color.setHex(theme.ringHex);
    if (this.groundMat) {
      this.groundMat.color.setHex(theme.floorHex ?? 0xffffff);
      this.groundMat.roughness = theme.floorRoughness ?? 0.84;
      this.groundMat.metalness = theme.floorMetalness ?? 0.06;
    }
    if (this.ringPlatformMat) {
      this.ringPlatformMat.color.setHex(theme.ringFloorHex ?? 0xffffff);
    }
    if (this.hemiLight) {
      this.hemiLight.color.setHex(theme.hemiSkyHex ?? 0xaad2ff);
      this.hemiLight.groundColor.setHex(theme.hemiGroundHex ?? 0x3b3536);
    }
    if (this.sunLight) {
      this.sunLight.color.setHex(theme.sunColorHex ?? 0xffe7cb);
    }
    if (this.ambientMoteMat) {
      this.ambientMoteMat.color.setHex(this.baseSkyColors.moteHex);
    }

    const customGroups = {
      stark_rooftop: this.starkPropsGroup,
      metropolis: this.metropolisPropsGroup,
      spartan_caldera: this.spartaPropsGroup,
      cyber_neon_roof: this.cyberPropsGroup,
      bifrost_glacier: this.glacierPropsGroup,
      sakura_bamboo_dojo: this.bambooPropsGroup,
    };
    const isCustomKey = Object.prototype.hasOwnProperty.call(customGroups, arenaKey);
    if (this.shibuyaPropsGroup) {
      this.shibuyaPropsGroup.visible = !isCustomKey;
    }
    for (const [k, grp] of Object.entries(customGroups)) {
      if (grp) grp.visible = arenaKey === k;
    }
  }

  setDomainActive(active, domainSpec = null) {
    this.domainTarget = active ? 1 : 0;
    this.isShrineDomain = !!(active && domainSpec?.id === "malevolent_shrine");
    if (domainSpec?.skyColors) {
      this.activeDomainColors.top.setHex(domainSpec.skyColors.top);
      this.activeDomainColors.mid.setHex(domainSpec.skyColors.mid);
      this.activeDomainColors.bot.setHex(domainSpec.skyColors.bot);
      this.activeDomainColors.fog.setHex(this.isShrineDomain ? 0x26060b : 0x0e0a26);
    }
  }

  setAnimLabOptimization(enabled = true) {
    if (this.sunLight && enabled) this.sunLight.castShadow = false;
    if (this.shibuyaPropsGroup) {
      this.shibuyaPropsGroup.traverse((obj) => {
        if (obj.isMesh && obj.userData?.labDetail) {
          obj.visible = !enabled;
        }
      });
    }
  }

  setQualityProfile(profile) {
    if (!profile) return;
    if (this.sunLight) {
      this.sunLight.castShadow = !!profile.shadowsEnabled;
      const sz = profile.shadowMapSize || 0;
      if (profile.shadowsEnabled && sz > 0 && this.sunLight.shadow.mapSize.x !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
    }
    if (this.lanternLights) {
      for (const l of this.lanternLights) l.visible = !!profile.lanternLights;
    }
    if (this.foliageShadowMeshes) {
      const castTrees = !!profile.shadowsEnabled && (profile.shadowMapSize || 0) >= 1024;
      for (const m of this.foliageShadowMeshes) m.castShadow = castTrees;
    }
    if (this.ambientMotes?.geometry) {
      this.ambientMotes.geometry.setDrawRange(0, Math.max(12, Math.round(140 * (profile.moteRatio ?? 1))));
    }
    if (this.stars?.geometry) {
      this.stars.geometry.setDrawRange(0, Math.max(60, Math.round(480 * (profile.starRatio ?? 1))));
    }
  }

  update(dt) {
    // Update Domain visuals blend
    const speed = this.domainTarget > this.domainBlend ? 2.4 : 1.9;
    if (this.domainBlend !== this.domainTarget) {
      if (this.domainBlend < this.domainTarget) {
        this.domainBlend = Math.min(1, this.domainBlend + speed * dt);
      } else {
        this.domainBlend = Math.max(0, this.domainBlend - speed * dt);
      }
    }

    const b = this.domainBlend;
    this.skyMat.uniforms.topCol.value.copy(this.baseSkyColors.top).lerp(this.activeDomainColors.top, b);
    this.skyMat.uniforms.midCol.value.copy(this.baseSkyColors.mid).lerp(this.activeDomainColors.mid, b);
    this.skyMat.uniforms.botCol.value.copy(this.baseSkyColors.bot).lerp(this.activeDomainColors.bot, b);
    this.scene.fog.color.copy(this.baseSkyColors.fog).lerp(this.activeDomainColors.fog, b);

    if (!this._tmpCol) this._tmpCol = new THREE.Color();
    const rimTgt = this.isShrineDomain ? 0xff4258 : 0xc588ff;
    const ringTgt = this.isShrineDomain ? 0xff2848 : 0xb870ff;
    this.sunLight.intensity = this.baseSkyColors.sunIntensity * (1 - b * 0.55);
    this.rimLight.color.setHex(this.baseSkyColors.rimHex).lerp(this._tmpCol.setHex(rimTgt), b);
    this.rimLight.intensity = 0.85 + b * 1.25;
    this.arenaRingGlowMat.emissive.setHex(this.baseSkyColors.ringHex).lerp(this._tmpCol.setHex(ringTgt), b);
    this.arenaRingGlowMat.emissiveIntensity = 1.6 + b * 2.0;

    if (this.ambientMotes) {
      this.ambientMotes.rotation.y += dt * 0.032;
      this.ambientMoteMat.color.setHex(this.baseSkyColors.moteHex || 0xffc88a).lerp(this._tmpCol.setHex(this.isShrineDomain ? 0xff4658 : 0x82e6ff), b);
      this.ambientMoteMat.opacity = 0.52 * (1 - b * 0.35);
    }
    if (this.cyberHoloRing && this.cyberPropsGroup?.visible) {
      this.cyberHoloRing.rotation.z += dt * 0.65;
    }
    if (this.glacierPrism && this.glacierPropsGroup?.visible) {
      this.glacierPrism.rotation.y += dt * 0.85;
    }

    this.domainGroup.visible = b > 0.01;
    if (this.domainGroup.visible) {
      this.starMat.color.setHex(this.isShrineDomain ? 0xff7052 : 0xd0e8ff);
      this.starMat.opacity = b * 0.92;
      this.stars.rotation.y += dt * (this.isShrineDomain ? -0.14 : 0.08);
      this.barrierSphere.visible = !this.isShrineDomain;
      this.barrierMat.opacity = this.isShrineDomain ? 0 : b * 0.24;
      this.shrineConstruct.visible = this.isShrineDomain;
      if (this.isShrineDomain) {
        this.shrineConstruct.position.y = (1 - b) * -2.2;
        for (const m of this.shrineMats) m.opacity = b * 0.78;
      }
      for (let i = 0; i < this.haloRings.length; i++) {
        const hr = this.haloRings[i];
        hr.mat.color.setHex(this.isShrineDomain ? (i % 2 === 0 ? 0xff2848 : 0xff8c38) : (i === 0 ? 0xa864ff : i === 1 ? 0x56d8ff : 0xffffff));
        hr.mat.opacity = b * 0.65;
        hr.ring.rotation.z += dt * (i % 2 === 0 ? 0.35 : -0.28);
        hr.ring.rotation.y += dt * 0.14;
      }
    }

    // Update Training Dummies spring recoil
    for (const d of this.dummies) {
      const ax = -d.tiltRot.x * 115 - d.tiltVel.x * 11.5;
      const az = -d.tiltRot.y * 115 - d.tiltVel.y * 11.5;
      d.tiltVel.x += ax * dt;
      d.tiltVel.y += az * dt;
      d.tiltRot.x += d.tiltVel.x * dt;
      d.tiltRot.y += d.tiltVel.y * dt;
      d.pivot.rotation.set(d.tiltRot.x, 0, d.tiltRot.y);
      if (d.flash > 0) {
        d.flash = Math.max(0, d.flash - dt);
        d.padMat.emissiveIntensity = (d.flash / 0.25) * 2.4;
      }
    }
  }
}
