"""Generate 2048px studio PBR textures for Toji Zenin:
- Yuji studio head UVs with Toji's right mouth-corner scar, Zenin eyebrows, zero tattoos/undercut
- Piercing dark slate-teal Toji predator eyes
- Jet-black tousled anisotropic hair maps
- Matte black athletic compression shirt knit + fold normal/roughness
- Crisp stone-white baggy martial arts trousers (reusing Yuji studio cloth normal folds)
- Inventory Curse worm mottled lavender-plum spirit skin + dark grin eye accents
- Inverted Spear of Heaven metallic cursed steel + crimson silk hilt wrap
"""
import math
import os
import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, gaussian_filter

ROOT = r"d:\Animations\jjk_game\blender\toji"
TEX_DIR = os.path.join(ROOT, "textures_2k")
SUKUNA_YUJI_CAND = r"d:\Animations\jjk_game\blender\sukuna\candidates\hoch98_yuji"
YUJI_BODY_D = os.path.join(SUKUNA_YUJI_CAND, "body_d.png")
YUJI_BODY_N = os.path.join(SUKUNA_YUJI_CAND, "body_n.png")
os.makedirs(TEX_DIR, exist_ok=True)
S = 1.90 / 1.861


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


def blend_normals(n_base, n_detail, str_d=0.32):
    a = n_base * 2.0 - 1.0
    b = n_detail * 2.0 - 1.0
    res = np.zeros_like(a)
    res[..., 0] = a[..., 0] + b[..., 0] * str_d
    res[..., 1] = a[..., 1] + b[..., 1] * str_d
    res[..., 2] = np.maximum(0.12, a[..., 2])
    nrm = np.linalg.norm(res, axis=-1, keepdims=True) + 1e-6
    return np.clip((res / nrm) * 0.5 + 0.5, 0.0, 1.0)


def build_fabric_and_base_textures():
    H = W = 2048
    yy, xx = np.mgrid[0:H, 0:W]
    rng = np.random.default_rng(202)

    n_yuji = np.asarray(
        Image.open(YUJI_BODY_N).convert("RGB").resize((W, H), Image.Resampling.BICUBIC),
        dtype=np.float32,
    ) / 255.0

    # 1. Athletic compression knit (shirt) + twill cloth (baggy white pants)
    knit = (np.sin(xx * (2.0 * math.pi / 3.0)) * 0.5 + 0.5) * 0.55 + (np.sin(yy * (2.0 * math.pi / 3.0)) * 0.5 + 0.5) * 0.45
    gr = gaussian_filter(rng.normal(0.0, 0.022, (H, W)).astype(np.float32), sigma=1.1)
    h_sh = (knit - 0.5) * 0.22 + gr * 0.35
    gx_s, gy_s = np.gradient(h_sh, axis=1), np.gradient(h_sh, axis=0)
    shirt_nrm = np.stack([np.clip(-gx_s * 2.1 + 0.5, 0, 1), np.clip(gy_s * 2.1 + 0.5, 0, 1), np.ones_like(gx_s)], axis=-1)

    shirt_base = np.array([0.052, 0.054, 0.064], dtype=np.float32)[None, None, :]
    shirt_alb = np.clip(shirt_base * (0.93 + (knit - 0.5) * 0.08 + gr * 0.45)[..., None], 0.0, 1.0)
    shirt_rgh = np.clip(0.68 + (0.5 - knit) * 0.08 + gr * 0.18, 0.52, 0.84)
    save_rgb(shirt_alb, "toji_shirt_albedo.png")
    save_rgb(shirt_nrm, "toji_shirt_normal.png")
    save_gray(shirt_rgh, "toji_shirt_roughness.png")

    # 2. Loose Off-White Zenin Martial-Arts Trousers (with crisp Yuji fold AO)
    tw = np.sin((xx + yy) * (2.0 * math.pi / 4.0)) * 0.5 + 0.5
    gx1, gy1 = np.gradient((tw - 0.5) * 0.18 + gr * 0.35, axis=1), np.gradient((tw - 0.5) * 0.18 + gr * 0.35, axis=0)
    micro_nrm = np.stack([np.clip(-gx1 * 2.0 + 0.5, 0, 1), np.clip(gy1 * 2.0 + 0.5, 0, 1), np.ones_like(gx1)], axis=-1)
    save_rgb(blend_normals(n_yuji, micro_nrm, 0.34), "toji_yuji_blended_normal.png")

    div = -(np.gradient(n_yuji[..., 0] * 2 - 1, axis=1) + np.gradient(n_yuji[..., 1] * 2 - 1, axis=0))
    ao = np.clip(1.0 - gaussian_filter(np.clip(div * 1.35, 0.0, 0.65), sigma=2.5) * 0.42, 0.68, 1.0)
    pants_base = np.array([0.84, 0.845, 0.86], dtype=np.float32)[None, None, :]
    pants_mod = (0.95 + (tw - 0.5) * 0.05 + gr * 0.35) * ao
    pants_alb = np.clip(pants_base * pants_mod[..., None], 0.0, 1.0)
    pants_rgh = np.clip(0.84 + (0.5 - tw) * 0.06 + gr * 0.2, 0.72, 0.94)
    save_rgb(pants_alb, "toji_pants_albedo.png")
    save_gray(pants_rgh, "toji_pants_roughness.png")

    # 3. Jet-Black Tousled Anime Hair (1024x1024)
    S1 = 1024
    y1, x1 = np.mgrid[0:S1, 0:S1]
    v_f = 1.0 - y1 / float(S1)
    strands = gaussian_filter(rng.normal(0.0, 1.0, (S1, S1)).astype(np.float32), sigma=(20.0, 0.75))
    st_n = np.clip(0.5 + strands * 0.36, 0.0, 1.0)
    c_root = np.array([0.018, 0.020, 0.028], dtype=np.float32)[None, None, :]
    c_mid = np.array([0.042, 0.046, 0.060], dtype=np.float32)[None, None, :]
    c_tip = np.array([0.088, 0.095, 0.120], dtype=np.float32)[None, None, :]
    t_h = np.clip(v_f * 0.70 + st_n * 0.30, 0.0, 1.0)[..., None]
    hair_alb = np.where(
        t_h < 0.45,
        c_root * (1.0 - t_h / 0.45) + c_mid * (t_h / 0.45),
        c_mid * (1.0 - (t_h - 0.45) / 0.55) + c_tip * ((t_h - 0.45) / 0.55),
    )
    gx_h, gy_h = np.gradient(st_n * 0.36, axis=1), np.gradient(st_n * 0.36, axis=0)
    hair_nrm = np.stack([np.clip(-gx_h * 2.9 + 0.5, 0, 1), np.clip(gy_h * 2.9 + 0.5, 0, 1), np.ones_like(gx_h)], axis=-1)
    save_rgb(hair_alb, "toji_hair_albedo.png")
    save_rgb(hair_nrm, "toji_hair_normal.png")
    save_gray(np.clip(0.46 - st_n * 0.14, 0.28, 0.58), "toji_hair_roughness.png")

    # 4. Piercing Cold Dark Slate-Teal Zenin Eyes (matched strictly to Yuji eye UV centroid!)
    yd_eye = np.asarray(Image.open(YUJI_BODY_D).convert("RGB").resize((S1, S1), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    u2 = x1 / float(S1)
    v2 = 1.0 - y1 / float(S1)
    in_disk = (u2 > 0.54) & (u2 < 0.66) & (v2 > 0.64) & (v2 < 0.76)
    dark_px = in_disk & ((yd_eye[..., 0] + yd_eye[..., 1] + yd_eye[..., 2]) < 1.2)
    cx_uv = float(np.mean(u2[dark_px])) if np.any(dark_px) else 0.5993
    cy_uv = float(np.mean(v2[dark_px])) if np.any(dark_px) else 0.7024

    eye_alb = np.ones((S1, S1, 3), dtype=np.float32) * np.array([0.93, 0.94, 0.94], dtype=np.float32)
    dx = u2 - cx_uv
    dy = v2 - cy_uv
    r = np.hypot(dx, dy)
    theta = np.arctan2(dy, dx)

    r_iris = 0.0195
    r_pupil = 0.0062
    rays = 0.58 + 0.24 * np.sin(theta * 26.0) + 0.18 * np.cos(theta * 52.0)
    t_ir = np.clip((r - r_pupil) / (r_iris - r_pupil), 0.0, 1.0)
    c_in = np.array([0.34, 0.54, 0.58], dtype=np.float32)[None, None, :]
    c_md = np.array([0.14, 0.24, 0.28], dtype=np.float32)[None, None, :]
    c_ou = np.array([0.04, 0.07, 0.09], dtype=np.float32)[None, None, :]
    ir_col = np.where(
        t_ir[..., None] < 0.45,
        c_in * (1.0 - t_ir[..., None] / 0.45) + c_md * (t_ir[..., None] / 0.45),
        c_md * (1.0 - (t_ir[..., None] - 0.45) / 0.55) + c_ou * ((t_ir[..., None] - 0.45) / 0.55),
    )
    ir_col *= (0.82 + 0.28 * rays[..., None])
    aa_ir = np.clip((r_iris - r) / 0.0012, 0.0, 1.0)[..., None]
    aa_pu = np.clip((r_pupil - r) / 0.0008, 0.0, 1.0)[..., None]
    eye_alb = eye_alb * (1.0 - aa_ir) + ir_col * aa_ir
    eye_alb = eye_alb * (1.0 - aa_pu) + np.array([0.012, 0.015, 0.018])[None, None, :] * aa_pu
    lid_sh = np.clip((v2 - (cy_uv + 0.010)) / 0.030, 0.0, 1.0)[..., None]
    eye_alb = eye_alb * (1.0 - lid_sh * 0.25)
    hl = np.clip(np.exp(-(((u2 - (cx_uv - 0.008)) / 0.0030) ** 2 + ((v2 - (cy_uv + 0.008)) / 0.0030) ** 2) * 3.0), 0.0, 1.0)[..., None]
    eye_alb = np.clip(eye_alb * (1.0 - hl * 0.85) + hl * 0.96, 0.0, 1.0)
    save_rgb(eye_alb, "toji_eyes_albedo.png")

    # 5. Inventory Worm Organic Lavender-Plum Bumpy Skin (1024x1024)
    worms_n = gaussian_filter(rng.normal(0.0, 0.4, (S1, S1)).astype(np.float32), sigma=4.5)
    fine_n = gaussian_filter(rng.normal(0.0, 0.18, (S1, S1)).astype(np.float32), sigma=1.2)
    h_w = worms_n * 0.65 + fine_n * 0.35
    gx_w, gy_w = np.gradient(h_w, axis=1), np.gradient(h_w, axis=0)
    worm_nrm = np.stack([np.clip(-gx_w * 3.0 + 0.5, 0, 1), np.clip(gy_w * 3.0 + 0.5, 0, 1), np.ones_like(gx_w)], axis=-1)
    worm_base = np.array([0.56, 0.45, 0.64], dtype=np.float32)[None, None, :]
    worm_alb = np.clip(worm_base * (0.88 + h_w * 0.35)[..., None], 0.0, 1.0)
    worm_rgh = np.clip(0.56 + worms_n * 0.18, 0.38, 0.74)
    save_rgb(worm_alb, "toji_worm_albedo.png")
    save_rgb(worm_nrm, "toji_worm_normal.png")
    save_gray(worm_rgh, "toji_worm_roughness.png")

    # 6. Inverted Spear of Heaven Azure-Silver Steel Albedo + Brush Marks (1024x1024)
    streak = gaussian_filter(rng.normal(0.0, 0.25, (S1, S1)).astype(np.float32), sigma=(0.8, 22.0))
    steel_base = np.array([0.74, 0.84, 0.92], dtype=np.float32)[None, None, :]
    steel_alb = np.clip(steel_base * (0.94 + streak * 0.18)[..., None], 0.0, 1.0)
    steel_rgh = np.clip(0.20 + streak * 0.08, 0.12, 0.32)
    save_rgb(steel_alb, "toji_spear_steel_albedo.png")
    save_gray(steel_rgh, "toji_spear_steel_roughness.png")

    # 7. Crimson Hilt Cord Wrap Albedo (512x512)
    S5 = 512
    y5, x5 = np.mgrid[0:S5, 0:S5]
    diag = np.sin((x5 + y5) * (2.0 * math.pi / 22.0)) * 0.5 + 0.5
    diag2 = np.sin((x5 - y5) * (2.0 * math.pi / 22.0)) * 0.5 + 0.5
    weave_h = np.maximum(diag, diag2)
    hilt_base = np.array([0.54, 0.09, 0.11], dtype=np.float32)[None, None, :]
    hilt_alb = np.clip(hilt_base * (0.72 + weave_h * 0.38)[..., None], 0.0, 1.0)
    save_rgb(hilt_alb, "toji_hilt_albedo.png")


def _encode_world_xyz(npy_arr: np.ndarray):
    x = npy_arr[..., 0] * 1.50 - 0.75
    y = npy_arr[..., 1] * 0.90 - 0.45
    z = npy_arr[..., 2] * 2.10
    return x, y, z


def paint_toji_skin_and_scar():
    """Paint fair-athletic Toji skin onto Head UVs (ear shading, heavy brow, lip-corner scar) + Arms/Hands cleanly."""
    skin_base = np.array([0.81, 0.67, 0.58], dtype=np.float32)[None, None, :]
    scar_col = np.array([0.54, 0.31, 0.28], dtype=np.float32)[None, None, :]
    scar_edge = np.array([0.36, 0.18, 0.16], dtype=np.float32)[None, None, :]
    ink_col = np.array([0.045, 0.045, 0.055], dtype=np.float32)[None, None, :]

    # 1. HEAD SKIN + SCULPTED RIGHT LIP-CORNER SCAR + ZENIN BROWS (2048x2048)
    pos_h = np.load(os.path.join(TEX_DIR, "toji_head_pos.npy"))
    x, y, z = _encode_world_xyz(pos_h)
    H, W = x.shape

    yuji_d = np.asarray(Image.open(YUJI_BODY_D).convert("RGB").resize((W, H), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    lum = 0.299 * yuji_d[..., 0] + 0.587 * yuji_d[..., 1] + 0.114 * yuji_d[..., 2]

    yy, xx = np.mgrid[0:H, 0:W]
    u_px = xx / float(W)
    v_px = 1.0 - yy / float(H)
    in_ear = (u_px > 0.44) & (u_px < 0.61) & (v_px > 0.79)
    alb = np.broadcast_to(skin_base, (H, W, 3)).copy()
    ear_sh = np.clip((lum - 0.55) / 0.35, -0.22, 0.0)
    alb = np.where(in_ear[..., None], np.clip(alb * (1.0 + ear_sh[..., None]), 0.0, 1.0), alb)

    front_f = (y < 0.025 * S) & (~in_ear)
    ax = np.abs(x)
    z_eye = 1.693 * S
    z_slit = 1.6326 * S

    # Stoic confident half-smirk line along mouth seam
    smirk_z = z_slit + 0.0022 * S * ((ax / (0.021 * S)) ** 2)
    smirk_line = front_f & (ax < 0.021 * S) & (np.abs(z - smirk_z) < 0.00095 * S * (1.0 - 0.3 * (ax / (0.021 * S))))
    sm_aa = np.clip(gaussian_filter(smirk_line.astype(np.float32), sigma=0.65) * 0.9, 0.0, 1.0)[..., None]
    alb = alb * (1.0 - sm_aa) + ink_col * sm_aa

    # Signature diagonal lip-corner scar on RIGHT side of mouth (character right = negative X in studio coords)
    sx_c = -0.0205 * S
    sz_c = z_slit - 0.0015 * S
    d_scar_para = ((x - sx_c) * 0.25 + (z - sz_c) * 0.97)
    d_scar_perp = ((x - sx_c) * 0.97 - (z - sz_c) * 0.25)
    scar_outer = front_f & (np.abs(d_scar_para) < 0.0115 * S) & (np.abs(d_scar_perp) < 0.0022 * S)
    scar_core = front_f & (np.abs(d_scar_para) < 0.0102 * S) & (np.abs(d_scar_perp) < 0.00095 * S)
    so_aa = np.clip(gaussian_filter(scar_outer.astype(np.float32), sigma=0.65), 0.0, 1.0)[..., None]
    sc_aa = np.clip(gaussian_filter(scar_core.astype(np.float32), sigma=0.55), 0.0, 1.0)[..., None]
    alb = alb * (1.0 - so_aa) + scar_col * so_aa
    alb = alb * (1.0 - sc_aa) + scar_edge * sc_aa

    # Sharp straight-angled predator Zenin eyebrows
    t_b = np.clip((ax - 0.011 * S) / (0.036 * S), 0.0, 1.0)
    brow_z = (z_eye + 0.0125 * S) + 0.0080 * S * (t_b ** 0.78) - 0.0022 * S * (t_b ** 2.2)
    brow_w = (0.0028 - 0.0018 * (t_b ** 1.3)) * S
    brows = front_f & (ax > 0.011 * S) & (ax < 0.047 * S) & (np.abs(z - brow_z) < brow_w)
    brow_aa = gaussian_filter(brows.astype(np.float32), sigma=0.7)[..., None]
    alb = alb * (1.0 - brow_aa) + np.array([0.035, 0.038, 0.048], dtype=np.float32)[None, None, :] * brow_aa

    save_rgb(alb, "toji_head_skin_albedo.png")

    # 2. MUSCULAR ARMS & NECK SKIN (2048x2048) with subtle muscle tone shading
    pos_b = np.load(os.path.join(TEX_DIR, "toji_body_pos.npy"))
    xb, yb, zb = _encode_world_xyz(pos_b)
    alb_b = np.broadcast_to(skin_base, xb.shape + (3,)).copy()
    # Slight vein/collarbone warmth tint
    collar_sh = np.clip(1.0 - 0.06 * np.exp(-(((zb - 1.49 * S) / (0.04 * S)) ** 2)), 0.88, 1.0)[..., None]
    alb_b = np.clip(alb_b * collar_sh, 0.0, 1.0)
    save_rgb(alb_b, "toji_body_skin_albedo.png")

    # 3. HANDS SKIN (1024x1024) cleanly uniform natural skin tone
    alb_ha = np.broadcast_to(skin_base, (1024, 1024, 3)).copy()
    save_rgb(alb_ha, "toji_hands_skin_albedo.png")


if __name__ == "__main__":
    import sys
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode in ("all", "fabrics"):
        build_fabric_and_base_textures()
    if mode in ("all", "skin"):
        paint_toji_skin_and_scar()
    print("ALL TOJI 2K PBR MAPS READY!")
