"""Safely optimize heavy GLB assets by converting embedded PNG textures to high-quality
WebP (EXT_texture_webp, capped at 1024px) while leaving 100% of mesh geometry, vertex
weights, skeleton nodes, shader parameters, and animation tracks byte-for-byte untouched.
"""

import io
import json
import os
import struct
from PIL import Image

ASSETS_DIR = r"d:\Animations\jjk_game\web\assets"
TARGETS = [
    "gojo_satoru_game.glb",
    "sukuna_game.glb",
    "luffy_game.glb",
    "iron_man_game.glb",
    "spiderman_game.glb",
    "goku_game.glb",
]


def _pad4(data: bytes, fill: bytes = b"\x00") -> bytes:
    rem = len(data) % 4
    return data if rem == 0 else data + (fill * (4 - rem))


def _count_tris(gltf: dict) -> int:
    tris = 0
    accessors = gltf.get("accessors", [])
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            if "indices" in p and p["indices"] < len(accessors):
                tris += accessors[p["indices"]]["count"] // 3
            elif "POSITION" in p.get("attributes", {}):
                tris += accessors[p["attributes"]["POSITION"]]["count"] // 3
    return tris


def optimize_glb_textures_safe(filepath: str, max_dim: int = 1024, webp_quality: int = 90) -> tuple[int, int]:
    raw = open(filepath, "rb").read()
    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    assert magic == 0x46546C67 and version == 2, f"Not glTF 2.0 binary: {filepath}"

    json_len, json_type = struct.unpack_from("<II", raw, 12)
    assert json_type == 0x4E4F534A
    gltf = json.loads(raw[20:20 + json_len].decode("utf-8"))

    bin_off = 20 + json_len
    bin_len, bin_type = struct.unpack_from("<II", raw, bin_off)
    assert bin_type == 0x004E4942
    old_bin = raw[bin_off + 8:bin_off + 8 + bin_len]

    before_tris = _count_tris(gltf)
    before_anims = [a.get("name") for a in gltf.get("animations", [])]

    accessor_bvs = {a["bufferView"] for a in gltf.get("accessors", []) if "bufferView" in a}
    image_bvs = {}
    for idx, im in enumerate(gltf.get("images", [])):
        bv_idx = im.get("bufferView")
        if bv_idx is not None and bv_idx not in accessor_bvs:
            image_bvs[bv_idx] = idx

    # Re-encode qualifying image buffers
    encoded_img_bytes = {}
    webp_image_indices = set()
    for im_idx, im in enumerate(gltf.get("images", [])):
        bv_idx = im.get("bufferView")
        if bv_idx is None or bv_idx not in image_bvs:
            if im.get("mimeType") == "image/webp":
                webp_image_indices.add(im_idx)
            continue

        bv = gltf["bufferViews"][bv_idx]
        off = bv.get("byteOffset", 0)
        blen = bv["byteLength"]
        orig_bytes = old_bin[off:off + blen]
        mime = im.get("mimeType", "")

        if mime == "image/webp":
            webp_image_indices.add(im_idx)
            encoded_img_bytes[bv_idx] = orig_bytes
            continue

        if mime == "image/png":
            with Image.open(io.BytesIO(orig_bytes)) as img:
                has_alpha = img.mode in ("RGBA", "LA") or ("transparency" in img.info)
                conv = img.convert("RGBA" if has_alpha else "RGB")
                if max(conv.width, conv.height) > max_dim:
                    scale = max_dim / max(conv.width, conv.height)
                    new_w = max(4, int(round(conv.width * scale)))
                    new_h = max(4, int(round(conv.height * scale)))
                    conv = conv.resize((new_w, new_h), Image.Resampling.LANCZOS)
                out_buf = io.BytesIO()
                conv.save(out_buf, format="WEBP", quality=webp_quality, method=6)
                webp_bytes = out_buf.getvalue()

            if len(webp_bytes) < len(orig_bytes) * 0.85:
                im["mimeType"] = "image/webp"
                encoded_img_bytes[bv_idx] = webp_bytes
                webp_image_indices.add(im_idx)
            else:
                encoded_img_bytes[bv_idx] = orig_bytes
        else:
            encoded_img_bytes[bv_idx] = orig_bytes

    # Update EXT_texture_webp descriptors on textures referencing WebP images
    if webp_image_indices:
        ext_used = gltf.setdefault("extensionsUsed", [])
        if "EXT_texture_webp" not in ext_used:
            ext_used.append("EXT_texture_webp")
        for tex in gltf.get("textures", []):
            src = tex.get("source")
            if src is None:
                src = tex.get("extensions", {}).get("EXT_texture_webp", {}).get("source")
            if src in webp_image_indices:
                tex.pop("source", None)
                exts = tex.setdefault("extensions", {})
                exts["EXT_texture_webp"] = {"source": src}

    # Rebuild contiguous 4-byte-aligned BIN chunk keeping all non-image bufferViews untouched
    new_bin_parts = []
    cursor = 0
    for bv_idx, bv in enumerate(gltf.get("bufferViews", [])):
        if bv_idx in encoded_img_bytes:
            chunk = encoded_img_bytes[bv_idx]
        else:
            off = bv.get("byteOffset", 0)
            blen = bv["byteLength"]
            chunk = old_bin[off:off + blen]
        bv["byteOffset"] = cursor
        bv["byteLength"] = len(chunk)
        padded = _pad4(chunk, b"\x00")
        new_bin_parts.append(padded)
        cursor += len(padded)

    new_bin = b"".join(new_bin_parts)
    if gltf.get("buffers"):
        gltf["buffers"][0]["byteLength"] = len(new_bin)

    assert _count_tris(gltf) == before_tris, "Mesh triangle count changed unexpectedly!"
    assert [a.get("name") for a in gltf.get("animations", [])] == before_anims, "Animation clips mutated!"

    new_json_bytes = _pad4(json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8"), b" ")
    new_total = 12 + 8 + len(new_json_bytes) + 8 + len(new_bin)
    out_data = (
        struct.pack("<III", 0x46546C67, 2, new_total)
        + struct.pack("<II", len(new_json_bytes), 0x4E4F534A)
        + new_json_bytes
        + struct.pack("<II", len(new_bin), 0x004E4942)
        + new_bin
    )

    if len(out_data) < len(raw):
        with open(filepath, "wb") as f:
            f.write(out_data)
        return len(raw), len(out_data)
    return len(raw), len(raw)


def main():
    total_before = 0
    total_after = 0
    for fn in TARGETS:
        path = os.path.join(ASSETS_DIR, fn)
        before, after = optimize_glb_textures_safe(path, max_dim=1024, webp_quality=90)
        total_before += before
        total_after += after
        pct = 100.0 * (1.0 - after / max(1, before))
        print(f"{fn:22s}: {before/1048576:6.2f} MB -> {after/1048576:6.2f} MB  (-{pct:4.1f}%)")
    print(f"TOTAL TARGETED        : {total_before/1048576:6.2f} MB -> {total_after/1048576:6.2f} MB  (-{100.0*(1-total_after/total_before):.1f}%)")


if __name__ == "__main__":
    main()
