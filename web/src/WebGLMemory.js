/**
 * WebGLMemory.js
 * Deterministic Three.js resource tracking, strict GPU disposal helpers,
 * skinned-mesh bounding-sphere pre-expansion, and GLB triangle/texture auditing.
 */

import * as THREE from "three";

const TEXTURE_SLOTS = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "aoMap",
  "emissiveMap",
  "bumpMap",
  "alphaMap",
  "envMap",
  "specularMap",
  "displacementMap",
  "lightMap",
  "clearcoatMap",
  "sheenColorMap",
];

let _clampCanvas = null;
let _clampCtx = null;

function clampOversizedTexture(tex, maxDim = 1024) {
  const img = tex?.image;
  const w = img?.videoWidth || img?.naturalWidth || img?.width || 0;
  const h = img?.videoHeight || img?.naturalHeight || img?.height || 0;
  if (w <= maxDim && h <= maxDim) return { w, h, clamped: false };
  if (typeof document === "undefined" || !img) return { w, h, clamped: false };

  try {
    const scale = maxDim / Math.max(w, h);
    const nw = Math.max(4, Math.round(w * scale));
    const nh = Math.max(4, Math.round(h * scale));
    if (!_clampCanvas) {
      _clampCanvas = document.createElement("canvas");
      _clampCtx = _clampCanvas.getContext("2d");
    }
    if (_clampCtx) {
      _clampCanvas.width = nw;
      _clampCanvas.height = nh;
      _clampCtx.clearRect(0, 0, nw, nh);
      _clampCtx.drawImage(img, 0, 0, nw, nh);
      const outCanvas = document.createElement("canvas");
      outCanvas.width = nw;
      outCanvas.height = nh;
      outCanvas.getContext("2d")?.drawImage(_clampCanvas, 0, 0);
      tex.image = outCanvas;
      tex.needsUpdate = true;
      return { w: nw, h: nh, clamped: true };
    }
  } catch (_) {}
  return { w, h, clamped: false };
}

function collectMaterialTextures(mat, outSet) {
  if (!mat) return;
  for (const key of TEXTURE_SLOTS) {
    const tex = mat[key];
    if (tex && typeof tex.dispose === "function") {
      outSet.add(tex);
    }
  }
}

/**
 * Tags all shared geometries, materials, and textures owned by a base GLTF asset
 * so individual FighterController instances can clone safely while LRU eviction
 * cleanly frees every GPU resource when a cached character is evicted.
 */
export function prepareGltfAssetResources(gltf, charId = "unknown", minBoundingRadius = 3.2, renderer = null) {
  if (!gltf?.scene) return gltf;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const bones = new Set();

  let triangles = 0;
  let meshCount = 0;

  gltf.scene.traverse((obj) => {
    if (obj?.isBone) bones.add(obj);
    if (!obj?.isMesh) return;
    meshCount += 1;
    if (obj.isSkinnedMesh && obj.skeleton?.bones) {
      for (const b of obj.skeleton.bones) {
        if (b) bones.add(b);
      }
    }
    const geo = obj.geometry;
    if (geo) {
      geometries.add(geo);
      geo.userData = geo.userData || {};
      geo.userData.sharedAsset = true;
      if (geo.index) {
        triangles += geo.index.count / 3;
      } else if (geo.attributes?.position) {
        triangles += geo.attributes.position.count / 3;
      }
      // Expand bounding sphere once at load so skinned animations never clip prematurely
      // while still allowing Three.js frustum culling when behind the camera.
      if (!geo.boundingSphere) geo.computeBoundingSphere?.();
      if (geo.boundingSphere && geo.boundingSphere.radius < minBoundingRadius) {
        geo.boundingSphere.radius = minBoundingRadius;
      }
    }

    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const mat of mats) {
      if (!mat) continue;
      materials.add(mat);
      mat.userData = mat.userData || {};
      mat.userData.sharedAsset = true;
      collectMaterialTextures(mat, textures);
    }
  });

  const maxCapAniso = Math.min(4, renderer?.capabilities?.getMaxAnisotropy?.() || 4);
  for (const tex of textures) {
    tex.userData = tex.userData || {};
    tex.userData.sharedAsset = true;
    if ("anisotropy" in tex) tex.anisotropy = maxCapAniso;
    if ("generateMipmaps" in tex) tex.generateMipmaps = true;
    if ("minFilter" in tex && THREE.LinearMipmapLinearFilter) {
      tex.minFilter = THREE.LinearMipmapLinearFilter;
    }
  }

  const oversizedTextures = [];
  let maxTextureDim = 0;
  let vramBytes = 0;
  for (const tex of textures) {
    let w = tex.image?.videoWidth || tex.image?.naturalWidth || tex.image?.width || 0;
    let h = tex.image?.videoHeight || tex.image?.naturalHeight || tex.image?.height || 0;
    if (w > 1024 || h > 1024) {
      oversizedTextures.push({
        name: tex.name || "unnamed",
        width: w,
        height: h,
      });
      if (typeof console !== "undefined" && console.warn) {
        console.warn(`[AssetAudit] Clamping oversized texture "${tex.name || "unnamed"}" (${w}x${h}) on ${charId} -> max 1024px`);
      }
      const res = clampOversizedTexture(tex, 1024);
      w = res.w;
      h = res.h;
    }
    maxTextureDim = Math.max(maxTextureDim, w, h);
    if (w > 0 && h > 0) {
      vramBytes += w * h * 4 * 1.33;
    }
  }

  const roundedTris = Math.round(triangles);
  const estimatedVramMB = Number((vramBytes / 1048576).toFixed(2));
  const exceeds40kTriangles = roundedTris > 40000;
  const allPassed =
    !exceeds40kTriangles &&
    maxTextureDim <= 1024 &&
    estimatedVramMB <= 85 &&
    oversizedTextures.length === 0;

  gltf.__ownedResources = { geometries, materials, textures };
  gltf.__assetAudit = {
    charId,
    meshCount,
    triangles: roundedTris,
    exceeds40kTriangles,
    boneCount: bones.size,
    geometryCount: geometries.size,
    materialCount: materials.size,
    textureCount: textures.size,
    maxTextureDim,
    estimatedVramMB,
    oversizedTextures,
    allPassed,
  };
  return gltf;
}

export function computeAssetAuditSummary(auditMap = {}) {
  const entries = Object.values(auditMap).filter((v) => v && typeof v === "object" && typeof v.triangles === "number");
  if (!entries.length) {
    return {
      allPassed: true,
      fighterCount: 0,
      maxTriangles: 0,
      maxTextureDim: 0,
      maxVramMB: 0,
      oversizedTextureCount: 0,
    };
  }
  let maxTriangles = 0;
  let maxTextureDim = 0;
  let maxVramMB = 0;
  let oversizedTextureCount = 0;
  let allPassed = true;
  for (const e of entries) {
    maxTriangles = Math.max(maxTriangles, e.triangles || 0);
    maxTextureDim = Math.max(maxTextureDim, e.maxTextureDim || 0);
    maxVramMB = Math.max(maxVramMB, e.estimatedVramMB || 0);
    oversizedTextureCount += (e.oversizedTextures || []).length;
    if (e.allPassed === false) allPassed = false;
  }
  return {
    allPassed,
    fighterCount: entries.length,
    maxTriangles,
    maxTextureDim,
    maxVramMB,
    oversizedTextureCount,
  };
}

/**
 * Recursively detaches an Object3D and disposes geometries, materials, and attached textures.
 * When `keepSharedAssets` is true, shared pooled/cached assets owned by an LRU GLTF are skipped
 * (and later freed by `disposeGltfAsset` on eviction).
 */
export function disposeObject3D(root, { mixer = null, keepSharedAssets = true } = {}) {
  if (mixer) {
    try {
      mixer.stopAllAction?.();
      if (root) mixer.uncacheRoot?.(root);
    } catch (_) {}
  }
  if (!root) return;
  if (root.parent) {
    root.parent.remove(root);
  }
  if (typeof root.traverse !== "function") return;

  const disposedGeos = new Set();
  const disposedMats = new Set();
  const disposedTexs = new Set();

  root.traverse((obj) => {
    if (obj.isSkinnedMesh && obj.skeleton && typeof obj.skeleton.dispose === "function") {
      obj.skeleton.dispose();
    }
    const geo = obj.geometry;
    if (geo && !disposedGeos.has(geo)) {
      const isShared = keepSharedAssets && (obj.userData?.sharedGeo || geo.userData?.sharedAsset);
      if (!isShared && typeof geo.dispose === "function") {
        geo.dispose();
        disposedGeos.add(geo);
      }
    }

    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const mat of mats) {
      if (!mat || disposedMats.has(mat)) continue;
      const isSharedMat = keepSharedAssets && mat.userData?.sharedAsset;
      if (isSharedMat) continue;

      for (const key of TEXTURE_SLOTS) {
        const tex = mat[key];
        if (tex && !disposedTexs.has(tex)) {
          const isSharedTex = keepSharedAssets && tex.userData?.sharedAsset;
          if (!isSharedTex && typeof tex.dispose === "function") {
            tex.dispose();
            disposedTexs.add(tex);
          }
        }
      }
      if (typeof mat.dispose === "function") {
        mat.dispose();
        disposedMats.add(mat);
      }
    }
  });
}

/**
 * Releases every GPU geometry, material, and texture belonging to an evicted GLTF cache entry.
 */
export function disposeGltfAsset(gltf) {
  if (!gltf) return;
  const owned = gltf.__ownedResources;
  if (gltf.scene) {
    disposeObject3D(gltf.scene, { keepSharedAssets: false });
    gltf.scene.traverse?.((obj) => {
      if (obj.geometry) owned?.geometries?.delete(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
      for (const m of mats) {
        owned?.materials?.delete(m);
        for (const key of TEXTURE_SLOTS) {
          if (m?.[key]) owned?.textures?.delete(m[key]);
        }
      }
    });
  }
  if (owned) {
    for (const tex of owned.textures || []) {
      try {
        tex.dispose?.();
      } catch (_) {}
    }
    for (const mat of owned.materials || []) {
      try {
        mat.dispose?.();
      } catch (_) {}
    }
    for (const geo of owned.geometries || []) {
      try {
        geo.dispose?.();
      } catch (_) {}
    }
    owned.textures?.clear?.();
    owned.materials?.clear?.();
    owned.geometries?.clear?.();
  }
}
