"""
optimize_glb_textures.py
Stage B (Python 3.14 + Pillow): GLB channel-aware texture compression & SHA-256 deduplication.
Preserves all mesh/animation/Draco bufferViews verbatim while rebuilding image bufferViews:
  - Normal maps -> lossless WebP (max 512px, or 1024px for iron_man glossy plates)
  - Metallic-Roughness / AO -> WebP q=88, max 512px
  - Hero Albedo / Emissive -> WebP q=84, max 1024px (strips opaque alpha -> RGB)
  - Secondary Albedo / Props / Straps / Sandals / Hair strands -> WebP q=84, max 512px
  - Registers EXT_texture_webp cleanly in glTF 2.0 extensionsUsed and textures[].extensions
  - Deduplicates identical image payloads by SHA-256 hash & pads all chunks to 4-byte boundaries
"""

import hashlib
import io
import json
import os
import struct
import sys
from PIL import Image

ASSETS_DIR = r"d:\Animations\jjk_game\web\assets"
TARGET_FILES = [
    "iron_man_game.glb",
    "luffy_game.glb",
    "gojo_satoru_game.glb",
    "kratos_game.glb",
    "sukuna_game.glb",
    "Toji_Fushiguro.glb",
]

SECONDARY_KW = (
    "strap", "sandal", "sole", "shoe", "button", "belt", "buckle",
    "sword", "spear", "hilt", "guard", "worm", "obi", "swirl", "tabi",
    "socks", "scarf", "bracer", "secondary", "hair_rough", "hair_norm",
)


def classify_images(gltf_json, filename):
    """Map each images[idx] to ('normal' | 'orm' | 'hero_albedo' | 'sec_albedo')."""
    textures = gltf_json.get("textures", []) or []
    images = gltf_json.get("images", []) or []
    roles = {i: set() for i in range(len(images))}
    img_names = {i: (images[i].get("name") or "").lower() for i in range(len(images))}
    mat_refs = {i: [] for i in range(len(images))}

    def tex_to_img(tex_idx):
        if tex_idx is None or tex_idx < 0 or tex_idx >= len(textures):
            return None
        t = textures[tex_idx]
        if "source" in t:
            return t["source"]
        ext = (t.get("extensions") or {}).get("EXT_texture_webp")
        if ext and "source" in ext:
            return ext["source"]
        return None

    for mat in (gltf_json.get("materials", []) or []):
        mname = (mat.get("name") or "").lower()
        pbr = mat.get("pbrMetallicRoughness") or {}

        for key, role in (
            ("normalTexture", "normal"),
            ("occlusionTexture", "orm"),
        ):
            idx = tex_to_img((mat.get(key) or {}).get("index"))
            if idx is not None and idx in roles:
                roles[idx].add(role)
                mat_refs[idx].append(mname)

        mr_idx = tex_to_img((pbr.get("metallicRoughnessTexture") or {}).get("index"))
        if mr_idx is not None and mr_idx in roles:
            roles[mr_idx].add("orm")
            mat_refs[mr_idx].append(mname)

        for t_info in (pbr.get("baseColorTexture"), mat.get("emissiveTexture")):
            idx = tex_to_img((t_info or {}).get("index"))
            if idx is not None and idx in roles:
                roles[idx].add("albedo")
                mat_refs[idx].append(mname)

    out = {}
    is_iron_man = "iron_man" in filename.lower()
    for i in range(len(images)):
        nm = img_names[i]
        mn = " ".join(mat_refs[i])
        rset = roles[i]
        if "normal" in rset or "normal" in nm or nm.endswith("_n"):
            cap = 1024 if is_iron_man else 512
            out[i] = ("normal", cap)
        elif "orm" in rset or any(k in nm for k in ("rough", "metal", "ao", "orm", "spec")):
            out[i] = ("orm", 512)
        else:
            is_sec = any(k in nm or k in mn for k in SECONDARY_KW) or (
                not is_iron_man and "hair" in nm and "gojo" not in filename.lower()
            )
            out[i] = ("albedo", 512 if is_sec else 1024)
    return out


def encode_image(raw_bytes, role, max_dim):
    im = Image.open(io.BytesIO(raw_bytes))
    orig_w, orig_h = im.size

    # Fallback blue tangent-space normal check if misnamed
    if role == "albedo" and im.mode in ("RGB", "RGBA"):
        thumb = im.resize((32, 32), Image.Resampling.BILINEAR).convert("RGB")
        px = list(thumb.getdata())
        avg_r = sum(p[0] for p in px) / len(px)
        avg_g = sum(p[1] for p in px) / len(px)
        avg_b = sum(p[2] for p in px) / len(px)
        if avg_b > 205 and 95 < avg_r < 165 and 95 < avg_g < 165:
            role = "normal"
            max_dim = min(max_dim, 512)

    if max(orig_w, orig_h) > max_dim:
        scale = max_dim / float(max(orig_w, orig_h))
        nw = max(4, int(round(orig_w * scale)))
        nh = max(4, int(round(orig_h * scale)))
        im = im.resize((nw, nh), Image.Resampling.LANCZOS)

    # Strip unnecessary alpha channel if completely opaque
    if im.mode in ("RGBA", "LA"):
        alpha = im.getchannel("A")
        amin, _ = alpha.getextrema()
        if amin == 255:
            im = im.convert("RGB")
        else:
            im = im.convert("RGBA")
    elif im.mode not in ("RGB", "RGBA"):
        im = im.convert("RGB")

    buf = io.BytesIO()
    if role == "normal":
        im.save(buf, format="WEBP", lossless=True, method=6)
    elif role == "orm":
        im.save(buf, format="WEBP", quality=88, method=6)
    else:
        im.save(buf, format="WEBP", quality=84, method=6)
    return buf.getvalue(), im.size


def optimize_glb(filename):
    full_path = os.path.join(ASSETS_DIR, filename)
    raw = open(full_path, "rb").read()
    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    assert magic == 0x46546C67 and version == 2, f"Invalid GLB header in {filename}"

    offset = 12
    json_len, json_type = struct.unpack_from("<II", raw, offset)
    assert json_type == 0x4E4F534A
    offset += 8
    gltf = json.loads(raw[offset:offset + json_len].decode("utf-8"))
    offset += json_len

    bin_data = b""
    if offset + 8 <= len(raw):
        bin_len, bin_type = struct.unpack_from("<II", raw, offset)
        assert bin_type == 0x004E4942
        bin_data = raw[offset + 8:offset + 8 + bin_len]

    images = gltf.get("images", []) or []
    textures = gltf.get("textures", []) or []
    buffer_views = gltf.get("bufferViews", []) or []
    if not images:
        print(f"SKIP {filename}: no embedded images")
        return

    img_roles = classify_images(gltf, filename)
    img_bvs = {im["bufferView"] for im in images if "bufferView" in im}

    # Build new BIN buffer: copy non-image bufferViews cleanly first, then append deduplicated WebP images
    new_bin = bytearray()
    new_bvs = []
    old_to_new_bv = {}

    for bv_idx, bv in enumerate(buffer_views):
        if bv_idx in img_bvs:
            continue
        b_off = bv.get("byteOffset", 0)
        b_len = bv.get("byteLength", 0)
        chunk = bin_data[b_off:b_off + b_len]
        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        nbv = dict(bv)
        nbv["byteOffset"] = len(new_bin)
        new_bin.extend(chunk)
        old_to_new_bv[bv_idx] = len(new_bvs)
        new_bvs.append(nbv)

    # Remap all non-image bufferView references
    for acc in (gltf.get("accessors", []) or []):
        if "bufferView" in acc:
            acc["bufferView"] = old_to_new_bv[acc["bufferView"]]
        if isinstance(acc.get("sparse"), dict):
            sp = acc["sparse"]
            if "indices" in sp and "bufferView" in sp["indices"]:
                sp["indices"]["bufferView"] = old_to_new_bv[sp["indices"]["bufferView"]]
            if "values" in sp and "bufferView" in sp["values"]:
                sp["values"]["bufferView"] = old_to_new_bv[sp["values"]["bufferView"]]
    for mesh in (gltf.get("meshes", []) or []):
        for prim in (mesh.get("primitives", []) or []):
            draco = (prim.get("extensions") or {}).get("KHR_draco_mesh_compression")
            if draco and "bufferView" in draco:
                draco["bufferView"] = old_to_new_bv[draco["bufferView"]]

    # Process & deduplicate images via SHA-256
    hash_to_bv = {}
    dedup_count = 0
    max_edge_after = 0
    for img_idx, im_def in enumerate(images):
        if "bufferView" not in im_def:
            continue
        orig_bv = buffer_views[im_def["bufferView"]]
        o_off = orig_bv.get("byteOffset", 0)
        o_len = orig_bv.get("byteLength", 0)
        raw_img = bin_data[o_off:o_off + o_len]
        role, cap = img_roles.get(img_idx, ("albedo", 1024))
        webp_bytes, (rw, rh) = encode_image(raw_img, role, cap)
        max_edge_after = max(max_edge_after, rw, rh)
        digest = hashlib.sha256(webp_bytes).hexdigest()
        if digest in hash_to_bv:
            im_def["bufferView"] = hash_to_bv[digest]
            dedup_count += 1
        else:
            while len(new_bin) % 4 != 0:
                new_bin.append(0)
            new_bv_idx = len(new_bvs)
            new_bvs.append({
                "buffer": 0,
                "byteOffset": len(new_bin),
                "byteLength": len(webp_bytes),
            })
            new_bin.extend(webp_bytes)
            hash_to_bv[digest] = new_bv_idx
            im_def["bufferView"] = new_bv_idx
        im_def["mimeType"] = "image/webp"

    while len(new_bin) % 4 != 0:
        new_bin.append(0)

    # Register EXT_texture_webp extension strictly per glTF 2.0 spec
    ext_used = gltf.setdefault("extensionsUsed", [])
    if "EXT_texture_webp" not in ext_used:
        ext_used.append("EXT_texture_webp")
    for tex in textures:
        src_img = tex.get("source")
        if src_img is None:
            ext = (tex.get("extensions") or {}).get("EXT_texture_webp")
            src_img = ext.get("source") if ext else None
        if src_img is not None:
            tex.pop("source", None)
            tex.setdefault("extensions", {})["EXT_texture_webp"] = {"source": src_img}

    gltf["bufferViews"] = new_bvs
    if gltf.get("buffers"):
        gltf["buffers"][0]["byteLength"] = len(new_bin)

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_out = 12 + 8 + len(json_bytes) + 8 + len(new_bin)
    out = bytearray()
    out.extend(struct.pack("<III", 0x46546C67, 2, total_out))
    out.extend(struct.pack("<II", len(json_bytes), 0x4E4F534A))
    out.extend(json_bytes)
    out.extend(struct.pack("<II", len(new_bin), 0x004E4942))
    out.extend(new_bin)

    tmp_path = full_path + ".opt.tmp"
    with open(tmp_path, "wb") as f:
        f.write(out)
    os.replace(tmp_path, full_path)

    print(
        f"OPTIMIZED {filename}: {len(raw)/1048576:.2f}MB -> {len(out)/1048576:.2f}MB | "
        f"imgs={len(images)} unique={len(hash_to_bv)} dedup={dedup_count} maxEdge={max_edge_after}px"
    )


def main():
    only = set(a.lower() for a in sys.argv[1:])
    for fn in TARGET_FILES:
        if only and fn.lower() not in only:
            continue
        optimize_glb(fn)


if __name__ == "__main__":
    main()
