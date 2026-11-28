"""Generate 2K studio PBR textures for Toji Fushiguro matching Gojo/Sukuna Principled BSDF shader quality."""
import math
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = r"d:\Animations\jjk_game\blender\toji"
TEX_DIR = os.path.join(ROOT, "textures_2k")
GOJO_TEX = r"d:\Animations\jjk_game\blender\gojo_satoru\textures_2k"
os.makedirs(TEX_DIR, exist_ok=True)


def save_rgb(arr: np.ndarray, name: str):
    out = os.path.join(TEX_DIR, name)
    img = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="RGB")
    img.save(out)
    print(f"Saved {out} ({img.size})")


def save_gray(arr: np.ndarray, name: str):
    out = os.path.join(TEX_DIR, name)
    img = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="L")
    img.save(out)
    print(f"Saved {out} ({img.size})")


def build_base_textures():
    rng = np.random.default_rng(303)

    # 1. Jet-black / dark charcoal Toji hair preserving Gojo studio strand luminance variations!
    gh_alb = np.asarray(Image.open(os.path.join(GOJO_TEX, "hair_albedo.png")).convert("RGB"), dtype=np.float32) / 255.0
    gh_lum = 0.299 * gh_alb[..., 0] + 0.587 * gh_alb[..., 1] + 0.114 * gh_alb[..., 2]
    lum_norm = np.clip((gh_lum - 0.55) / 0.45, 0.0, 1.0)
    dark_root = np.array([0.016, 0.018, 0.025], dtype=np.float32)[None, None, :]
    dark_hi = np.array([0.068, 0.074, 0.092], dtype=np.float32)[None, None, :]
    toji_hair = dark_root * (1.0 - lum_norm[..., None]) + dark_hi * lum_norm[..., None]
    save_rgb(toji_hair, "toji_hair_albedo.png")

    # 2. Sharp cold dark obsidian/charcoal eyes preserving Gojo crisp eye cornea/sclera highlights!
    ge_alb = np.asarray(Image.open(os.path.join(GOJO_TEX, "six_eyes_albedo.png")).convert("RGB"), dtype=np.float32) / 255.0
    # Identify colored/dark iris vs bright white sclera & specular highlight dots:
    sat = ge_alb.max(axis=2) - ge_alb.min(axis=2)
    bright = ge_alb.min(axis=2)
    is_iris = (sat > 0.08) | (bright < 0.45)
    # Keep sclera & crisp white specular highlight untouched; remap cyan iris -> deep charcoal/obsidian-slate!
    eye_lum = 0.25 * ge_alb[..., 0] + 0.55 * ge_alb[..., 1] + 0.20 * ge_alb[..., 2]
    iris_val = np.clip(eye_lum * 0.11, 0.008, 0.075)[..., None]
    toji_iris = iris_val * np.array([0.68, 0.78, 0.88], dtype=np.float32)[None, None, :]
    toji_eye = np.where(is_iris[..., None], toji_iris, ge_alb)
    save_rgb(toji_eye, "toji_eyes_albedo.png")

    # 3. Sample exact Gojo skin color so Toji_Body_Skin (arms/neck) matches Toji_Head seamlessly!
    g_skin = np.asarray(Image.open(os.path.join(GOJO_TEX, "face_skin_albedo.png")).convert("RGB"), dtype=np.float32) / 255.0
    g_snrm = np.asarray(Image.open(os.path.join(GOJO_TEX, "face_skin_normal.png")).convert("RGB"), dtype=np.float32) / 255.0
    # Median cheek tone from clean Gojo face region
    sample_patch = g_skin[250:550, 120:420]
    skin_mean = np.median(sample_patch.reshape(-1, 3), axis=0).astype(np.float32)
    print("Matched Gojo skin base RGB:", [round(float(c), 4) for c in skin_mean])

    H = W = 2048
    yy, xx = np.mgrid[0:H, 0:W]
    pore_n = gaussian_filter(rng.normal(0.0, 0.014, (H, W)).astype(np.float32), sigma=1.4)
    gx_p, gy_p = np.gradient(pore_n, axis=1), np.gradient(pore_n, axis=0)
    body_nrm = np.stack([np.clip(-gx_p * 1.8 + 0.5, 0, 1), np.clip(gy_p * 1.8 + 0.5, 0, 1), np.ones_like(gx_p)], axis=-1)
    body_alb = np.clip(skin_mean[None, None, :] * (1.0 + pore_n * 0.45)[..., None], 0.0, 1.0)
    save_rgb(body_alb, "toji_body_skin_albedo.png")
    save_rgb(body_nrm, "toji_body_skin_normal.png")

    # Duplicate mirrored Gojo head UVs u=[0..0.48] cleanly into empty right half u=[0.50..0.98] for 1-sided scar pass!
    head_alb_dual = g_skin.copy()
    head_nrm_dual = g_snrm.copy()
    half_w = int(W * 0.48)
    dst_x0 = int(W * 0.50)
    head_alb_dual[:, dst_x0:dst_x0 + half_w] = g_skin[:, 0:half_w]
    head_nrm_dual[:, dst_x0:dst_x0 + half_w] = g_snrm[:, 0:half_w]
    save_rgb(head_alb_dual, "toji_head_skin_albedo.png")
    save_rgb(head_nrm_dual, "toji_head_skin_normal.png")

    # 4. Tight matte charcoal-black Compression Shirt knit (2048x2048)
    knit = (np.sin(xx * (2.0 * math.pi / 3.2)) * 0.5 + 0.5) * 0.65 + (np.sin(yy * (2.0 * math.pi / 4.2)) * 0.5 + 0.5) * 0.35
    gr = gaussian_filter(rng.normal(0.0, 0.020, (H, W)).astype(np.float32), sigma=1.1)
    h_sh = (knit - 0.5) * 0.20 + gr * 0.35
    gx_s, gy_s = np.gradient(h_sh, axis=1), np.gradient(h_sh, axis=0)
    shirt_nrm = np.stack([np.clip(-gx_s * 2.2 + 0.5, 0, 1), np.clip(gy_s * 2.2 + 0.5, 0, 1), np.ones_like(gx_s)], axis=-1)
    shirt_base = np.array([0.044, 0.046, 0.056], dtype=np.float32)[None, None, :]
    shirt_alb = np.clip(shirt_base * (0.92 + (knit - 0.5) * 0.08 + gr * 0.45)[..., None], 0.0, 1.0)
    shirt_rgh = np.clip(0.65 + (0.5 - knit) * 0.08 + gr * 0.16, 0.52, 0.78)
    save_rgb(shirt_alb, "toji_shirt_albedo.png")
    save_rgb(shirt_nrm, "toji_shirt_normal.png")
    save_gray(shirt_rgh, "toji_shirt_roughness.png")

    # 5. Off-White Matte Cotton Martial Arts Trousers + Fold AO from Gojo's studio uniform_normal.png!
    gunrm = np.asarray(Image.open(os.path.join(GOJO_TEX, "uniform_normal.png")).convert("RGB").resize((W, H), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    div = -(np.gradient(gunrm[..., 0] * 2 - 1, axis=1) + np.gradient(gunrm[..., 1] * 2 - 1, axis=0))
    ao = np.clip(1.0 - gaussian_filter(np.clip(div * 1.45, 0.0, 0.75), sigma=3.0) * 0.48, 0.62, 1.0)
    tw = np.sin((xx + yy) * (2.0 * math.pi / 4.0)) * 0.5 + 0.5
    cotton_base = np.array([0.84, 0.835, 0.825], dtype=np.float32)[None, None, :]
    pants_alb = np.clip(cotton_base * ((0.96 + (tw - 0.5) * 0.04 + gr * 0.30) * ao)[..., None], 0.0, 1.0)
    pants_rgh = np.clip(0.86 + (0.5 - tw) * 0.06 + (1.0 - ao) * 0.10, 0.74, 0.96)
    save_rgb(pants_alb, "toji_pants_albedo.png")
    save_gray(pants_rgh, "toji_pants_roughness.png")

    # 6. Tattered Dark Frayed Cloth Sash (1024x1024)
    S1 = 1024
    y1, x1 = np.mgrid[0:S1, 0:S1]
    sash_w = (np.sin(x1 * (2.0 * math.pi / 5.0)) * 0.5 + 0.5) * 0.5 + (np.sin(y1 * (2.0 * math.pi / 3.5)) * 0.5 + 0.5) * 0.5
    sgr = gaussian_filter(rng.normal(0.0, 0.032, (S1, S1)).astype(np.float32), sigma=1.6)
    h_sa = (sash_w - 0.5) * 0.25 + sgr * 0.55
    gx_sa, gy_sa = np.gradient(h_sa, axis=1), np.gradient(h_sa, axis=0)
    sash_nrm = np.stack([np.clip(-gx_sa * 2.5 + 0.5, 0, 1), np.clip(gy_sa * 2.5 + 0.5, 0, 1), np.ones_like(gx_sa)], axis=-1)
    sash_alb = np.clip(np.array([0.075, 0.068, 0.066], dtype=np.float32)[None, None, :] * (0.90 + (sash_w - 0.5) * 0.14 + sgr)[..., None], 0.0, 1.0)
    save_rgb(sash_alb, "toji_sash_albedo.png")
    save_rgb(sash_nrm, "toji_sash_normal.png")

    # 7. Inventory Curse: Desaturated Purple Organic Bumpy Skin (1024x1024)
    worm_coarse = gaussian_filter(rng.normal(0.0, 0.45, (S1, S1)).astype(np.float32), sigma=6.5)
    worm_fine = gaussian_filter(rng.normal(0.0, 0.22, (S1, S1)).astype(np.float32), sigma=1.5)
    hw = worm_coarse * 0.68 + worm_fine * 0.32
    gx_w, gy_w = np.gradient(hw, axis=1), np.gradient(hw, axis=0)
    worm_nrm = np.stack([np.clip(-gx_w * 3.2 + 0.5, 0, 1), np.clip(gy_w * 3.2 + 0.5, 0, 1), np.ones_like(gx_w)], axis=-1)
    worm_base = np.array([0.46, 0.36, 0.53], dtype=np.float32)[None, None, :]
    worm_alb = np.clip(worm_base * (0.86 + hw * 0.38)[..., None], 0.0, 1.0)
    worm_rgh = np.clip(0.46 + worm_coarse * 0.18, 0.28, 0.68)
    save_rgb(worm_alb, "toji_worm_albedo.png")
    save_rgb(worm_nrm, "toji_worm_normal.png")
    save_gray(worm_rgh, "toji_worm_roughness.png")

    # 8. Inverted Spear of Heaven: Brushed Silver Steel + Crimson Grip Wrap
    streak = gaussian_filter(rng.normal(0.0, 0.22, (S1, S1)).astype(np.float32), sigma=(0.7, 24.0))
    steel_alb = np.clip(np.array([0.82, 0.86, 0.91], dtype=np.float32)[None, None, :] * (0.94 + streak * 0.14)[..., None], 0.0, 1.0)
    save_rgb(steel_alb, "toji_spear_steel_albedo.png")

    S5 = 512
    y5, x5 = np.mgrid[0:S5, 0:S5]
    diag1 = np.sin((x5 + y5) * (2.0 * math.pi / 20.0)) * 0.5 + 0.5
    diag2 = np.sin((x5 - y5) * (2.0 * math.pi / 20.0)) * 0.5 + 0.5
    wh = np.maximum(diag1, diag2)
    hilt_alb = np.clip(np.array([0.48, 0.075, 0.095], dtype=np.float32)[None, None, :] * (0.72 + wh * 0.42)[..., None], 0.0, 1.0)
    gx_hl, gy_hl = np.gradient(wh * 0.28, axis=1), np.gradient(wh * 0.28, axis=0)
    hilt_nrm = np.stack([np.clip(-gx_hl * 2.5 + 0.5, 0, 1), np.clip(gy_hl * 2.5 + 0.5, 0, 1), np.ones_like(gx_hl)], axis=-1)
    save_rgb(hilt_alb, "toji_spear_hilt_albedo.png")
    save_rgb(hilt_nrm, "toji_spear_hilt_normal.png")


def paint_single_right_lip_scar():
    """Paint a crisp, 1-sided subtle scar onto Toji's right lip corner (ONLY in un-mirrored u > 0.50 atlas half!)."""
    pos_npy = os.path.join(TEX_DIR, "toji_head_pos.npy")
    pos_h = np.load(pos_npy)
    # World bounds decoded from [-0.5..0.5, -0.5..0.5, 1.4..2.0]
    x = pos_h[..., 0] * 1.0 - 0.5
    y = pos_h[..., 1] * 1.0 - 0.5
    z = pos_h[..., 2] * 0.6 + 1.4
    H, W = x.shape

    yy, xx = np.mgrid[0:H, 0:W]
    u_px = xx / float(W)
    # Strictly inside the shifted right-cheek island (u > 0.50) AND right side of mouth (x in [-0.032, -0.010], y < -0.015)
    sx_c = -0.0205
    sz_c = 1.6662
    d_para = ((x - sx_c) * 0.22 + (z - sz_c) * 0.975)
    d_perp = ((x - sx_c) * 0.975 - (z - sz_c) * 0.22)
    on_right_cheek = (u_px >= 0.50) & (y < -0.010) & (x < -0.008) & (x > -0.042)
    taper = np.maximum(0.18, 1.0 - (np.abs(d_para) / 0.0064) ** 1.6)
    curve_perp = d_perp + 0.0005 * (d_para / 0.0064) ** 2
    scar_outer = on_right_cheek & (np.abs(d_para) < 0.0064) & (np.abs(curve_perp) < 0.0014 * taper)
    scar_inner = on_right_cheek & (np.abs(d_para) < 0.0056) & (np.abs(curve_perp) < 0.00062 * taper)

    so = np.clip(gaussian_filter(scar_outer.astype(np.float32), sigma=0.75), 0.0, 1.0)
    si = np.clip(gaussian_filter(scar_inner.astype(np.float32), sigma=0.55), 0.0, 1.0)

    alb = np.asarray(Image.open(os.path.join(TEX_DIR, "toji_head_skin_albedo.png")).convert("RGB"), dtype=np.float32) / 255.0
    nrm = np.asarray(Image.open(os.path.join(TEX_DIR, "toji_head_skin_normal.png")).convert("RGB"), dtype=np.float32) / 255.0

    alb = alb * (1.0 - so[..., None] * 0.28) + np.array([0.58, 0.39, 0.35], dtype=np.float32)[None, None, :] * (so[..., None] * 0.28)
    alb = alb * (1.0 - si[..., None] * 0.38) + np.array([0.42, 0.24, 0.21], dtype=np.float32)[None, None, :] * (si[..., None] * 0.38)

    # Carve subtle groove into head normal map along the scar crease
    gx_sc, gy_sc = np.gradient(-si * 0.45, axis=1), np.gradient(-si * 0.45, axis=0)
    n_vec = nrm * 2.0 - 1.0
    n_vec[..., 0] += gx_sc * 1.8
    n_vec[..., 1] += gy_sc * 1.8
    n_len = np.linalg.norm(n_vec, axis=-1, keepdims=True) + 1e-6
    nrm = np.clip((n_vec / n_len) * 0.5 + 0.5, 0.0, 1.0)

    save_rgb(alb, "toji_head_skin_albedo.png")
    save_rgb(nrm, "toji_head_skin_normal.png")


if __name__ == "__main__":
    import sys
    mode = sys.argv[1] if len(sys.argv) > 1 else "base"
    if mode in ("all", "base"):
        build_base_textures()
    if mode in ("all", "scar"):
        paint_single_right_lip_scar()
    print("TOJI KITBASH PBR TEXTURES COMPLETE!")
