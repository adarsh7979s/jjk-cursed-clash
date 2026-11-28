"""Generate 2048px studio PBR textures for Sukuna V2: Yuji base map harmonization, woven kimono, crimson-amber eyes, and 3D-projected vector tattoos."""
import math
import os
import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, gaussian_filter

ROOT = r"d:\Animations\jjk_game\blender\sukuna"
TEX_DIR = os.path.join(ROOT, "textures_2k")
YUJI_BODY_D = os.path.join(ROOT, "candidates", "hoch98_yuji", "body_d.png")
YUJI_BODY_N = os.path.join(ROOT, "candidates", "hoch98_yuji", "body_n.png")
os.makedirs(TEX_DIR, exist_ok=True)
S = 1.90 / 1.861  # canonical 1.90m scale factor matched to Yuji base sculpt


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
    """Cream-ivory linen kimono, charcoal lapel/obi/scarf/pants (preserving Yuji studio cloth folds!), coral-pink hair, crimson-amber Sukuna eyes."""
    H = W = 2048
    yy, xx = np.mgrid[0:H, 0:W]
    rng = np.random.default_rng(101)

    # 1. Cream-Ivory Linen Kimono (2048x2048)
    warp = np.sin(xx * (2.0 * math.pi / 4.0)) * 0.5 + 0.5
    weft = np.sin(yy * (2.0 * math.pi / 4.0)) * 0.5 + 0.5
    weave = (warp * 0.5 + weft * 0.5).astype(np.float32)
    slub = gaussian_filter(rng.normal(0.0, 0.032, (H, W)).astype(np.float32), sigma=(0.8, 4.5))
    crease = gaussian_filter(rng.normal(0.0, 0.035, (H, W)).astype(np.float32), sigma=18.0)

    ivory = np.array([0.755, 0.725, 0.665], dtype=np.float32)[None, None, :]
    kimono_alb = np.clip(ivory * (0.94 + (weave - 0.5) * 0.055 + slub * 0.5 + crease)[..., None], 0.0, 1.0)
    h_k = (weave - 0.5) * 0.24 + slub * 0.42
    gx, gy = np.gradient(h_k, axis=1), np.gradient(h_k, axis=0)
    kimono_nrm = np.stack([np.clip(-gx * 2.2 + 0.5, 0, 1), np.clip(gy * 2.2 + 0.5, 0, 1), np.ones_like(gx)], axis=-1)
    kimono_rgh = np.clip(0.86 - (weave - 0.5) * 0.06 + crease * 0.2, 0.76, 0.94)
    save_rgb(kimono_alb, "sukuna_kimono_albedo.png")
    save_rgb(kimono_nrm, "sukuna_kimono_normal.png")
    save_gray(kimono_rgh, "sukuna_kimono_roughness.png")

    # 2. Dark Charcoal Cloth + Studio Yuji Normal Map Blend for Scarf & Pants (2048x2048)
    n_yuji = np.asarray(Image.open(YUJI_BODY_N).convert("RGB").resize((W, H), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    tw = np.sin((xx + yy) * (2.0 * math.pi / 4.0)) * 0.5 + 0.5
    gr = gaussian_filter(rng.normal(0.0, 0.025, (H, W)).astype(np.float32), sigma=1.1)
    gx1, gy1 = np.gradient((tw - 0.5) * 0.18 + gr * 0.35, axis=1), np.gradient((tw - 0.5) * 0.18 + gr * 0.35, axis=0)
    micro_nrm = np.stack([np.clip(-gx1 * 2.0 + 0.5, 0, 1), np.clip(gy1 * 2.0 + 0.5, 0, 1), np.ones_like(gx1)], axis=-1)

    save_rgb(micro_nrm, "sukuna_cloth_dark_normal.png")
    save_rgb(blend_normals(n_yuji, micro_nrm, 0.35), "sukuna_yuji_blended_normal.png")

    # Subtle fold cavity AO from studio normal map
    div = -(np.gradient(n_yuji[..., 0] * 2 - 1, axis=1) + np.gradient(n_yuji[..., 1] * 2 - 1, axis=0))
    ao = np.clip(1.0 - gaussian_filter(np.clip(div * 1.4, 0.0, 0.65), sigma=2.5) * 0.45, 0.65, 1.0)

    for name, rgb, rgh_base, use_ao in [
        ("sukuna_lapel", [0.042, 0.045, 0.054], 0.80, False),
        ("sukuna_scarf", [0.054, 0.068, 0.076], 0.84, True),
        ("sukuna_obi",   [0.042, 0.045, 0.054], 0.82, False),
        ("sukuna_pants", [0.046, 0.048, 0.058], 0.84, True),
    ]:
        base = np.array(rgb, dtype=np.float32)[None, None, :]
        mod = (0.94 + (tw - 0.5) * 0.06 + gr * 0.55)
        if use_ao:
            mod *= ao
        alb = np.clip(base * mod[..., None], 0.0, 1.0)
        rgh = np.clip(rgh_base + (0.5 - tw) * 0.05 + gr * 0.25, 0.70, 0.94)
        save_rgb(alb, f"{name}_albedo.png")
        save_gray(rgh, f"{name}_roughness.png")

    # 3. Coral-Pink Anime Hair + Deep Root Blend (1024x1024)
    S1 = 1024
    y1, x1 = np.mgrid[0:S1, 0:S1]
    v_f = 1.0 - y1 / float(S1)
    strands = gaussian_filter(rng.normal(0.0, 1.0, (S1, S1)).astype(np.float32), sigma=(18.0, 0.7))
    st_n = np.clip(0.5 + strands * 0.35, 0.0, 1.0)
    c_root = np.array([0.28, 0.12, 0.15], dtype=np.float32)[None, None, :]
    c_mid = np.array([0.66, 0.33, 0.34], dtype=np.float32)[None, None, :]
    c_tip = np.array([0.82, 0.47, 0.46], dtype=np.float32)[None, None, :]
    t_h = np.clip(v_f * 0.72 + st_n * 0.28, 0.0, 1.0)[..., None]
    hair_alb = np.where(t_h < 0.42, c_root * (1.0 - t_h / 0.42) + c_mid * (t_h / 0.42), c_mid * (1.0 - (t_h - 0.42) / 0.58) + c_tip * ((t_h - 0.42) / 0.58))
    gx_h, gy_h = np.gradient(st_n * 0.35, axis=1), np.gradient(st_n * 0.35, axis=0)
    hair_nrm = np.stack([np.clip(-gx_h * 2.8 + 0.5, 0, 1), np.clip(gy_h * 2.8 + 0.5, 0, 1), np.ones_like(gx_h)], axis=-1)
    save_rgb(hair_alb, "sukuna_hair_albedo.png")
    save_rgb(hair_nrm, "sukuna_hair_normal.png")
    save_gray(np.clip(0.54 - st_n * 0.14, 0.34, 0.66), "sukuna_hair_roughness.png")

    # 4. Molten Crimson-Gold Sukuna Eyes matched strictly to true brown pupil centroid inside body_d.png!
    yd_eye = np.asarray(Image.open(YUJI_BODY_D).convert("RGB").resize((S1, S1), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    u2 = x1 / float(S1)
    v2 = 1.0 - y1 / float(S1)
    in_disk = (u2 > 0.54) & (u2 < 0.66) & (v2 > 0.64) & (v2 < 0.76)
    dark_px = in_disk & ((yd_eye[..., 0] + yd_eye[..., 1] + yd_eye[..., 2]) < 1.2)
    cx_uv = float(np.mean(u2[dark_px])) if np.any(dark_px) else 0.5993
    cy_uv = float(np.mean(v2[dark_px])) if np.any(dark_px) else 0.7024

    eye_alb = np.ones((S1, S1, 3), dtype=np.float32) * np.array([0.94, 0.93, 0.92], dtype=np.float32)
    dx = u2 - cx_uv
    dy = v2 - cy_uv
    r = np.hypot(dx, dy)
    theta = np.arctan2(dy, dx)

    r_iris = 0.0205
    r_pupil = 0.0068
    rays = 0.55 + 0.25 * np.sin(theta * 24.0) + 0.20 * np.cos(theta * 48.0)
    t_ir = np.clip((r - r_pupil) / (r_iris - r_pupil), 0.0, 1.0)
    c_in = np.array([0.98, 0.48, 0.08], dtype=np.float32)[None, None, :]
    c_md = np.array([0.66, 0.04, 0.05], dtype=np.float32)[None, None, :]
    c_ou = np.array([0.14, 0.01, 0.02], dtype=np.float32)[None, None, :]
    ir_col = np.where(t_ir[..., None] < 0.45, c_in * (1.0 - t_ir[..., None] / 0.45) + c_md * (t_ir[..., None] / 0.45), c_md * (1.0 - (t_ir[..., None] - 0.45) / 0.55) + c_ou * ((t_ir[..., None] - 0.45) / 0.55))
    ir_col *= (0.80 + 0.30 * rays[..., None])
    aa_ir = np.clip((r_iris - r) / 0.0012, 0.0, 1.0)[..., None]
    aa_pu = np.clip((r_pupil - r) / 0.0008, 0.0, 1.0)[..., None]
    eye_alb = eye_alb * (1.0 - aa_ir) + ir_col * aa_ir
    eye_alb = eye_alb * (1.0 - aa_pu) + np.array([0.015, 0.010, 0.012])[None, None, :] * aa_pu

    lid_sh = np.clip((v2 - (cy_uv + 0.011)) / 0.032, 0.0, 1.0)[..., None]
    eye_alb = eye_alb * (1.0 - lid_sh * 0.22)
    hl = np.clip(np.exp(-(((u2 - (cx_uv - 0.009)) / 0.0032) ** 2 + ((v2 - (cy_uv + 0.009)) / 0.0032) ** 2) * 3.0), 0.0, 1.0)[..., None]
    eye_alb = np.clip(eye_alb * (1.0 - hl * 0.85) + hl * 0.96, 0.0, 1.0)
    eye_emi = np.clip(np.array([0.92, 0.16, 0.05], dtype=np.float32)[None, None, :] * aa_ir * (1.0 - aa_pu) * 0.42, 0.0, 1.0)
    save_rgb(eye_alb, "sukuna_eyes_albedo.png")
    save_rgb(eye_emi, "sukuna_eyes_emission.png")


def _encode_world_xyz(npy_arr: np.ndarray):
    x = npy_arr[..., 0] * 1.50 - 0.75
    y = npy_arr[..., 1] * 0.90 - 0.45
    z = npy_arr[..., 2] * 2.10
    return x, y, z


def paint_head_and_body_tattoos():
    """Project crisp vector Sukuna markings onto Yuji studio Head UVs (keeping studio buzzed undercut & ear shading!) + Torso/Arms/Hands."""
    skin_base = np.array([0.79, 0.64, 0.55], dtype=np.float32)[None, None, :]
    ink_col = np.array([0.065, 0.068, 0.078], dtype=np.float32)[None, None, :]
    undercut_col = np.array([0.11, 0.095, 0.10], dtype=np.float32)[None, None, :]

    # 1. HEAD SKIN + BUZZED UNDERCUT + SUKUNA FACE TATTOOS (2048x2048)
    pos_h = np.load(os.path.join(TEX_DIR, "sukuna_head_pos.npy"))
    x, y, z = _encode_world_xyz(pos_h)
    H, W = x.shape

    # Sample Yuji body_d.png ONLY for his clean dark buzzed undercut hair mask & inner ear depth!
    yuji_d = np.asarray(Image.open(YUJI_BODY_D).convert("RGB").resize((W, H), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    # Dark buzzed undercut in yuji_d lies on back/top-side of head UV (U < 0.52, V > 0.45, and world y > -0.02*S or z > 1.72*S)
    # Undercut strictly on sides (behind zygomatic line) and back skull/nape so NO forehead egg-bowl appears!
    lum = 0.299 * yuji_d[..., 0] + 0.587 * yuji_d[..., 1] + 0.114 * yuji_d[..., 2]
    is_undercut = (lum < 0.34) & (z > 1.58 * S) & ((y > 0.008 * S) | ((np.abs(x) > 0.056 * S) & (y > -0.028 * S)))
    uc_aa = gaussian_filter(is_undercut.astype(np.float32), sigma=1.1)[..., None]

    yy, xx = np.mgrid[0:H, 0:W]
    u_px = xx / float(W)
    v_px = 1.0 - yy / float(H)
    in_ear = (u_px > 0.44) & (u_px < 0.61) & (v_px > 0.79)
    alb = np.broadcast_to(skin_base, (H, W, 3)).copy()
    ear_sh = np.clip((lum - 0.55) / 0.35, -0.22, 0.0)
    alb = np.where(in_ear[..., None], np.clip(alb * (1.0 + ear_sh[..., None]), 0.0, 1.0), alb)
    alb = alb * (1.0 - uc_aa) + undercut_col * uc_aa

    front_f = (y < 0.025 * S) & (~in_ear)
    ax = np.abs(x)
    z_eye = 1.693 * S
    z_nose = 1.678 * S
    z_mouth = 1.638 * S
    z_chin = 1.608 * S
    z_fh = 1.732 * S

    tat = np.zeros_like(x)
    drop = front_f & (((x / (0.0038 * S)) ** 2 + ((z - (z_fh + 0.008 * S)) / (0.0085 * S)) ** 2) < 1.0)
    horn_x = ax - (0.011 + 0.009 * np.sin(np.clip((z - (z_fh - 0.010 * S)) / (0.028 * S), 0.0, 1.0) * math.pi)) * S
    horn = front_f & (z > z_fh - 0.010 * S) & (z < z_fh + 0.020 * S) & (np.abs(horn_x) < 0.0034 * S)
    horn_tip = front_f & (z > z_fh - 0.004 * S) & (z < z_fh + 0.009 * S) & (np.abs(ax - 0.020 * S) < 0.0030 * S)

    # Curved nose bridge stripe kept cleanly on bridge (no stray nostril dot!)
    bridge_z = z_nose - 0.0025 * S * ((ax / (0.020 * S)) ** 2)
    nose_band = front_f & (z > 1.671 * S) & (y > -0.098 * S) & (ax < 0.020 * S) & (np.abs(z - bridge_z) < 0.0026 * S * (1.0 - 0.55 * (ax / (0.020 * S))))

    # Sleek tapered cheek wings & temple bars
    cheek = front_f & (ax > 0.024 * S) & (ax < 0.060 * S)
    w1_z = (z_eye - 0.011 * S) + 0.007 * S * ((ax - 0.024 * S) / (0.036 * S))
    w2_z = (z_eye - 0.019 * S) + 0.003 * S * ((ax - 0.024 * S) / (0.036 * S))
    wing1 = cheek & (np.abs(z - w1_z) < 0.0023 * S)
    wing2 = cheek & (ax > 0.031 * S) & (np.abs(z - w2_z) < 0.0025 * S)
    side_bar = (y < 0.026 * S) & (~in_ear) & (ax > 0.046 * S) & (ax < 0.055 * S) & (z > z_mouth + 0.008 * S) & (z < z_eye - 0.005 * S)

    # Clean jawline arc & twin chin bars kept strictly BELOW lower lip (z < 1.622*S!)
    jaw_z = z_chin + 0.005 * S + 0.038 * S * (np.clip((ax - 0.012 * S) / (0.044 * S), 0.0, 1.0) ** 1.45)
    jaw = (y < 0.028 * S) & (~in_ear) & (ax > 0.012 * S) & (ax < 0.058 * S) & (np.abs(z - jaw_z) < 0.0026 * S)
    chin1 = front_f & (ax > 0.004 * S) & (ax < 0.0085 * S) & (z > z_chin - 0.004 * S) & (z < 1.620 * S)
    chin2 = front_f & (ax > 0.0125 * S) & (ax < 0.0170 * S) & (z > z_chin + 0.001 * S) & (z < 1.620 * S)
    neck_m = (z < 1.590 * S) & (z > 1.510 * S) & (ax > 0.024 * S) & (ax < 0.040 * S)

    tat = np.maximum(tat, (drop | horn | horn_tip | nose_band | wing1 | wing2 | side_bar | jaw | chin1 | chin2 | neck_m).astype(np.float32))
    # Crisp cocky anime smirk ink line curving upward across true mouth slit (z_slit=1.6326*S)
    smirk_z = (1.6326 * S) + 0.0028 * S * ((ax / (0.021 * S)) ** 2)
    smirk_line = front_f & (ax < 0.022 * S) & (np.abs(z - smirk_z) < 0.0010 * S * (1.0 - 0.35 * (ax / (0.022 * S))))
    tat = np.maximum(tat, smirk_line.astype(np.float32) * 0.88)

    # Fierce arched scowling Sukuna anime eyebrows angled downward toward glabella!
    t_b = np.clip((ax - 0.010 * S) / (0.036 * S), 0.0, 1.0)
    brow_z = (z_eye + 0.011 * S) + 0.0105 * S * (t_b ** 0.72) - 0.0025 * S * (t_b ** 2.2)
    brow_w = (0.0026 - 0.0018 * (t_b ** 1.3)) * S
    brows = front_f & (ax > 0.010 * S) & (ax < 0.046 * S) & (np.abs(z - brow_z) < brow_w)

    brow_aa = gaussian_filter(brows.astype(np.float32), sigma=0.75)[..., None]
    alb = alb * (1.0 - brow_aa) + np.array([0.08, 0.06, 0.07], dtype=np.float32)[None, None, :] * brow_aa

    tat_aa = np.clip(gaussian_filter(tat, sigma=0.7) * 1.15, 0.0, 1.0)[..., None]
    alb = alb * (1.0 - tat_aa) + ink_col * tat_aa
    save_rgb(alb, "sukuna_head_skin_albedo.png")

    # 2. TORSO & ARMS SKIN TATTOOS (2048x2048, anchored to Yuji torso/arm coordinates)
    pos_b = np.load(os.path.join(TEX_DIR, "sukuna_body_pos.npy"))
    xb, yb, zb = _encode_world_xyz(pos_b)
    alb_b = np.broadcast_to(skin_base, xb.shape + (3,)).copy()
    axb = np.abs(xb)
    tat_b = np.zeros_like(xb)

    in_torso = axb < 0.20 * S
    front_t = in_torso & (yb < 0.02 * S)
    back_t = in_torso & (yb >= 0.01 * S)

    # Front Collarbone & Wavy Pecs + Abs (exposed V-window + right pec)
    wave_x = 0.088 * S + 0.026 * S * np.sin((zb - 1.24 * S) / (0.20 * S) * math.pi * 2.0)
    pec_st = front_t & (zb > 1.24 * S) & (zb < 1.46 * S) & (axb > 0.045 * S) & (axb < 0.155 * S) & (np.abs(axb - wave_x) < 0.015 * S)
    ab_cx = 0.042 * S + 0.016 * S * np.clip((zb - 1.06 * S) / (0.14 * S), 0.0, 1.0)
    ab_st = front_t & (zb > 0.96 * S) & (zb < 1.22 * S) & (np.abs(axb - ab_cx) < 0.011 * S)

    # Exposed Back Right Shoulder Blade Jagged Blade Tattoo (`BACK` turnaround!)
    back_cx = -0.072 * S - 0.024 * S * np.sin((zb - 1.20 * S) / (0.27 * S) * math.pi * 1.4)
    back_bl = back_t & (xb < -0.012 * S) & (zb > 1.20 * S) & (zb < 1.47 * S) & (np.abs(xb - back_cx) < 0.015 * S)
    tat_b = np.maximum(tat_b, (pec_st | ab_st | back_bl).astype(np.float32))

    # Deltoid Concentric Rings + Bicep Ring + Twin Forearm Wrist Bands along BOTH Arms!
    for sx in (1.0, -1.0):
        p_sh = np.array([sx * 0.165 * S, 0.032 * S, 1.430 * S], dtype=np.float32)
        p_wr = np.array([sx * 0.422 * S, -0.012 * S, 1.095 * S], dtype=np.float32)
        avec = p_wr - p_sh
        alen = float(np.linalg.norm(avec))
        adir = avec / alen
        t_arm = ((xb - p_sh[0]) * adir[0] + (yb - p_sh[1]) * adir[1] + (zb - p_sh[2]) * adir[2]) / alen
        on_arm = (sx * xb > 0.115 * S) & (t_arm > -0.10) & (t_arm < 1.05)

        d_delt = np.hypot((yb - 0.032 * S), (zb - 1.412 * S))
        delt = on_arm & (t_arm < 0.25) & (((d_delt > 0.014 * S) & (d_delt < 0.027 * S)) | ((d_delt > 0.041 * S) & (d_delt < 0.054 * S)))
        bicep = on_arm & (np.abs(t_arm - 0.30) < 0.022)
        wr1 = on_arm & (np.abs(t_arm - 0.80) < 0.020)
        wr2 = on_arm & (np.abs(t_arm - 0.89) < 0.018)
        tat_b = np.maximum(tat_b, (delt | bicep | wr1 | wr2).astype(np.float32))

    tat_b_aa = np.clip(gaussian_filter(tat_b, sigma=0.7) * 1.15, 0.0, 1.0)[..., None]
    alb_b = alb_b * (1.0 - tat_b_aa) + ink_col * tat_b_aa
    save_rgb(alb_b, "sukuna_body_skin_albedo.png")

    # 3. HANDS SKIN + DORSAL HAND EMBLEMS & WRIST BANDS (1024x1024 on Yuji sculpted hands)
    pos_ha = np.load(os.path.join(TEX_DIR, "sukuna_hands_pos.npy"))
    xh, yh, zh = _encode_world_xyz(pos_ha)
    alb_ha = np.broadcast_to(skin_base, xh.shape + (3,)).copy()
    tat_ha = np.zeros_like(xh)

    for sx in (1.0, -1.0):
        # Yuji wrist at (±0.426*S, -0.020*S, 1.078*S), knuckles around (±0.475*S, -0.050*S, 0.990*S)
        pwr = np.array([sx * 0.426 * S, -0.020 * S, 1.078 * S], dtype=np.float32)
        pkn = np.array([sx * 0.472 * S, -0.050 * S, 0.990 * S], dtype=np.float32)
        hdir = pkn - pwr
        hlen = float(np.linalg.norm(hdir))
        hu = hdir / hlen
        on_side = (sx * xh) > 0.35 * S
        t_h = ((xh - pwr[0]) * hu[0] + (yh - pwr[1]) * hu[1] + (zh - pwr[2]) * hu[2]) / hlen
        # Dorsal surface is outer side (|x| > line between wrist & knuckle)
        dorsal = on_side & ((sx * xh) > (abs(pwr[0]) + t_h * (abs(pkn[0]) - abs(pwr[0])) - 0.002 * S))

        # Crisp wrist cuff ring + spiky jagged dorsal hand seal mark (`detail_hand.png`!)
        wr_band = on_side & (np.abs(t_h - 0.05) < 0.08)
        dy_hand = (yh - (-0.042 * S))
        dt_seal = t_h - 0.56
        # Star/diamond flared dorsal crest + angled tail toward ulnar pinky side
        core = dorsal & ((np.abs(dt_seal) / 0.14 + np.abs(dy_hand) / (0.011 * S)) < 1.0)
        spike_t = dorsal & (np.abs(dt_seal - dy_hand / (0.095 * S)) < 0.055) & (np.abs(dt_seal) < 0.25)
        tat_ha = np.maximum(tat_ha, (wr_band | core | spike_t).astype(np.float32))

    tat_ha_aa = np.clip(gaussian_filter(tat_ha, sigma=0.7) * 1.15, 0.0, 1.0)[..., None]
    alb_ha = alb_ha * (1.0 - tat_ha_aa) + ink_col * tat_ha_aa
    save_rgb(alb_ha, "sukuna_hands_skin_albedo.png")


if __name__ == "__main__":
    import sys
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode in ("all", "fabrics"):
        build_fabric_and_base_textures()
    if mode in ("all", "tattoos"):
        paint_head_and_body_tattoos()
    print("ALL SUKUNA V2 2K PBR MAPS READY!")
