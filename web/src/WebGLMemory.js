/**
 * WebGLMemory.js
 * Deterministic Three.js resource tracking, strict GPU disposal helpers,
 * skinned-mesh bounding-sphere pre-expansion, and GLB triangle/texture auditing.
 */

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
export function prepareGltfAssetResources(gltf, charId = "unknown", minBoundingRadius = 3.2) {
  if (!gltf?.scene) return gltf;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  let triangles = 0;
  let meshCount = 0;

  gltf.scene.traverse((obj) => {
    if (!obj?.isMesh) return;
    meshCount += 1;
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

  for (const tex of textures) {
    tex.userData = tex.userData || {};
    tex.userData.sharedAsset = true;
  }

  const oversizedTextures = [];
  for (const tex of textures) {
    const w = tex.image?.videoWidth || tex.image?.naturalWidth || tex.image?.width || 0;
    const h = tex.image?.videoHeight || tex.image?.naturalHeight || tex.image?.height || 0;
    if (w > 1024 || h > 1024) {
      oversizedTextures.push({
        name: tex.name || "unnamed",
        width: w,
        height: h,
      });
    }
  }

  gltf.__ownedResources = { geometries, materials, textures };
  gltf.__assetAudit = {
    charId,
    meshCount,
    triangles: Math.round(triangles),
    exceeds40kTriangles: Math.round(triangles) > 40000,
    geometryCount: geometries.size,
    materialCount: materials.size,
    textureCount: textures.size,
    oversizedTextures,
  };
  return gltf;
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
