/**
 * ArenaBuilder.js
 * Builds and preserves the Jujutsu High Courtyard arena (ground tiles, center ring,
 * walls, Torii gate, stone Toro lanterns, trees, and 3 interactive training dummies),
 * plus modular Domain Expansion visual takeover ("Unlimited Void" cosmos & barrier).
 */

import * as THREE from "three";

const TWILIGHT_TOP = new THREE.Color(0x284b84);
const TWILIGHT_MID = new THREE.Color(0xdba88b);
const TWILIGHT_BOT = new THREE.Color(0x232732);
const TWILIGHT_FOG = new THREE.Color(0xd8b8a4);

function createCourtyardTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const ctx = c.getContext("2d");
  for (let ty = 0; ty < 8; ty++) {
    for (let tx = 0; tx < 8; tx++) {
      const h = ((tx * 37 + ty * 91) % 17) / 17.0;
      const v = Math.floor(78 + h * 18);
      ctx.fillStyle = `rgb(${Math.floor(v * 0.96)}, ${Math.floor(v * 0.98)}, ${Math.floor(v * 1.04)})`;
      ctx.fillRect(tx * 64 + 2, ty * 64 + 2, 60, 60);
      ctx.fillStyle = "rgb(40,44,52)";
      ctx.fillRect(tx * 64, ty * 64, 64, 2);
      ctx.fillRect(tx * 64, ty * 64, 2, 64);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ArenaBuilder {
  constructor(scene) {
    this.scene = scene;
    this.dummies = [];
    this.domainBlend = 0;
    this.domainTarget = 0;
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
    this.scene.fog = new THREE.FogExp2(TWILIGHT_FOG.getHex(), 0.009);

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
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, this.skyMat));

    this.hemiLight = new THREE.HemisphereLight(0xaad2ff, 0x3b3536, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe7cb, 2.2);
    this.sunLight.position.set(14, 22, 16);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 65;
    this.sunLight.shadow.camera.left = -20;
    this.sunLight.shadow.camera.right = 20;
    this.sunLight.shadow.camera.top = 20;
    this.sunLight.shadow.camera.bottom = -20;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x88bcff, 0.85);
    this.rimLight.position.set(-14, 12, -16);
    this.scene.add(this.rimLight);
  }

  _buildCourtyardGeometry() {
    this.stoneMat = new THREE.MeshStandardMaterial({ color: 0x626368, roughness: 0.88 });
    const ground = new THREE.Mesh(
      new THREE.BoxGeometry(34, 0.4, 34),
      new THREE.MeshStandardMaterial({ map: createCourtyardTexture(), roughness: 0.88 })
    );
    ground.position.y = -0.2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const ringPlatform = new THREE.Mesh(
      new THREE.CylinderGeometry(6.4, 6.7, 0.08, 48),
      new THREE.MeshStandardMaterial({ color: 0x3b404b, roughness: 0.84 })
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

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x47454a, roughness: 0.9 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x282e3b, roughness: 0.75 });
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
      this.scene.add(w);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(sz[0] + 0.25, 0.22, sz[2] + 0.25), roofMat);
      cap.position.set(pos[0], pos[1] + sz[1] * 0.5 + 0.11, pos[2]);
      cap.castShadow = true;
      this.scene.add(cap);
    }

    // North Torii Gate + Rear Steps + Pavilion
    const torii = new THREE.Group();
    torii.position.set(0, 0, -12.8);
    this.scene.add(torii);
    const vermilionMat = new THREE.MeshStandardMaterial({ color: 0xb52a20, roughness: 0.55 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x1b1c24, roughness: 0.55 });
    for (const px of [-2.4, 2.4]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 5.4, 18), vermilionMat);
      pillar.position.set(px, 2.7, 0);
      pillar.castShadow = true;
      torii.add(pillar);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.45, 18), darkWoodMat);
      plinth.position.set(px, 0.22, 0);
      torii.add(plinth);
    }
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.26, 0.26), vermilionMat);
    nuki.position.set(0, 4.35, 0);
    nuki.castShadow = true;
    torii.add(nuki);
    const kasagi = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.38, 0.48), darkWoodMat);
    kasagi.position.set(0, 5.45, 0);
    kasagi.castShadow = true;
    torii.add(kasagi);

    for (let i = 0; i < 5; i++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.28, 1.2), wallMat);
      step.position.set(0, 0.14 + i * 0.24, -1.6 - i * 1.1);
      step.receiveShadow = true;
      torii.add(step);
    }
    const pav = new THREE.Mesh(new THREE.BoxGeometry(11, 4.2, 6), wallMat);
    pav.position.set(0, 3.0, -10.5);
    pav.castShadow = true;
    torii.add(pav);
    const pavRoof = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 7.6, 2.0, 4), roofMat);
    pavRoof.position.set(0, 6.1, -10.5);
    pavRoof.rotation.y = Math.PI / 4;
    pavRoof.castShadow = true;
    torii.add(pavRoof);

    // Toro Stone Lanterns placed around perimeter outside camera orbit corridor
    const amberMat = new THREE.MeshStandardMaterial({
      color: 0xffd175,
      emissive: 0xffb24a,
      emissiveIntensity: 2.6,
    });
    for (const lpos of [[-6.8, 0, -10.8], [6.8, 0, -10.8], [-10.4, 0, 6.4], [10.4, 0, 6.4]]) {
      const g = new THREE.Group();
      g.position.set(...lpos);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.4, 12), this.stoneMat);
      post.position.y = 0.7;
      post.castShadow = true;
      g.add(post);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), amberMat);
      box.position.y = 1.62;
      g.add(box);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.46, 0.32, 4), this.stoneMat);
      roof.position.y = 1.98;
      roof.rotation.y = Math.PI / 4;
      g.add(roof);
      this.scene.add(g);
    }

    // Courtyard trees
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3e2a1e, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2c5232, roughness: 0.85 });
    for (const tpos of [[-11.5, 0, -10.5], [11.5, 0, -10.5], [-11.5, 0, 11.0], [11.5, 0, 11.0]]) {
      const tg = new THREE.Group();
      tg.position.set(...tpos);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.35, 3.2, 12), trunkMat);
      trunk.position.y = 1.6;
      trunk.castShadow = true;
      tg.add(trunk);
      for (const [p, r] of [[[0, 3.6, 0], 1.55], [[0.8, 3.1, 0.4], 1.1], [[-0.7, 3.2, -0.3], 1.15]]) {
        const lf = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), leafMat);
        lf.scale.y = 0.72;
        lf.position.set(...p);
        lf.castShadow = true;
        tg.add(lf);
      }
      this.scene.add(tg);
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
    this.skyMat.uniforms.topCol.value.copy(TWILIGHT_TOP).lerp(this.activeDomainColors.top, b);
    this.skyMat.uniforms.midCol.value.copy(TWILIGHT_MID).lerp(this.activeDomainColors.mid, b);
    this.skyMat.uniforms.botCol.value.copy(TWILIGHT_BOT).lerp(this.activeDomainColors.bot, b);
    this.scene.fog.color.copy(TWILIGHT_FOG).lerp(this.activeDomainColors.fog, b);

    const rimTgt = this.isShrineDomain ? 0xff4258 : 0xc588ff;
    const ringTgt = this.isShrineDomain ? 0xff2848 : 0xb870ff;
    this.sunLight.intensity = 2.2 * (1 - b * 0.55);
    this.rimLight.color.setHex(0x88bcff).lerp(new THREE.Color(rimTgt), b);
    this.rimLight.intensity = 0.85 + b * 1.25;
    this.arenaRingGlowMat.emissive.setHex(0x28b8ff).lerp(new THREE.Color(ringTgt), b);
    this.arenaRingGlowMat.emissiveIntensity = 1.6 + b * 2.0;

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
