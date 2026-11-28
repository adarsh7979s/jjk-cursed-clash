import json
import math
import os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_erosion, gaussian_filter

BASE_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98"
UV_JSON = os.path.join(BASE_DIR, "uv_dump.json")
TEX_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\textures_2k"
os.makedirs(TEX_DIR, exist_ok=True)


def load_rgb(path, size=2048):
    return np.asarray(Image.open(path).convert("RGB").resize((size, size), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0


def save_rgb(arr, name):
    out = os.path.join(TEX_DIR, name)
    img = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="RGB")
    img.save(out)
    print(f"Saved {out} ({img.size})")
    return out


def save_gray(arr, name):
    out = os.path.join(TEX_DIR, name)
    img = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="L")
    img.save(out)
    print(f"Saved {out} ({img.size})")
    return out


def blend_normals(n_base, n_detail, detail_strength=0.30):
    a = n_base * 2.0 - 1.0
    b = n_detail * 2.0 - 1.0
    b[..., 0] *= detail_strength
    b[..., 1] *= detail_strength
    res = np.zeros_like(a)
    res[..., 0] = a[..., 0] + b[..., 0]
    res[..., 1] = a[..., 1] + b[..., 1]
    res[..., 2] = np.maximum(0.1, a[..., 2])
    norm = np.linalg.norm(res, axis=-1, keepdims=True) + 1e-6
    res = res / norm
    return np.clip(res * 0.5 + 0.5, 0.0, 1.0)


def normal_cavity_ao(n_rgb):
    nx = n_rgb[..., 0] * 2.0 - 1.0
    ny = n_rgb[..., 1] * 2.0 - 1.0
    nz = np.clip(n_rgb[..., 2] * 2.0 - 1.0, 0.0, 1.0)
    gx = np.gradient(nx, axis=1)
    gy = np.gradient(ny, axis=0)
    div = np.clip(-(gx + gy) * 1.4, -0.35, 0.65)
    slope = 1.0 - nz
    cav = gaussian_filter(np.clip(div + slope * 0.45, 0.0, 1.0), sigma=2.2)
    return np.clip(1.0 - cav * 0.58, 0.38, 1.0)


def build_uniform_textures(n_full):
    """2048x2048 deep Jujutsu High midnight-navy wool gabardine uniform."""
    H = W = 2048
    ao = normal_cavity_ao(n_full)

    yy, xx = np.mgrid[0:H, 0:W]
    phase = (xx + yy) % 4
    twill = np.where((phase == 0) | (phase == 1), 1.0, 0.0).astype(np.float32)
    weave = gaussian_filter(twill, sigma=0.45)
    rng = np.random.default_rng(42)
    yarn_noise = gaussian_filter(rng.normal(0.0, 0.022, (H, W)).astype(np.float32), sigma=0.6)

    # Rich deep midnight-navy charcoal matching turnaround sheet (#15192A)
    base_col = np.array([0.042, 0.050, 0.088], dtype=np.float32)[None, None, :]
    fold_tint = (0.72 + 0.34 * ao + (weave - 0.5) * 0.035 + yarn_noise)[..., None]
    albedo = np.clip(base_col * fold_tint, 0.0, 1.0)

    # Subtle refined outer topstitching ONLY on outer visible seams (no collar-inside dashes!)
    img_alb = Image.fromarray((albedo * 255).astype(np.uint8))
    img_stitch_bump = Image.new("L", (W, H), 128)
    dr_a = ImageDraw.Draw(img_alb)
    dr_b = ImageDraw.Draw(img_stitch_bump)

    def uv_to_px(u, v):
        return (int(u * W), int((1.0 - v) * H))

    def draw_dashed_seam(p0, p1, color=(26, 31, 52), width=1, dash=5, gap=4):
        x0, y0 = uv_to_px(*p0)
        x1, y1 = uv_to_px(*p1)
        dx, dy = x1 - x0, y1 - y0
        dist = math.hypot(dx, dy)
        if dist < 1:
            return
        steps = int(dist / (dash + gap))
        for i in range(steps + 1):
            t0 = (i * (dash + gap)) / dist
            t1 = min(1.0, (i * (dash + gap) + dash) / dist)
            dr_a.line([(x0 + dx * t0, y0 + dy * t0), (x0 + dx * t1, y0 + dy * t1)], fill=color, width=width)
            dr_b.line([(x0 + dx * t0, y0 + dy * t0), (x0 + dx * t1, y0 + dy * t1)], fill=178, width=width)

    draw_dashed_seam((0.237, 0.008), (0.237, 0.360))
    draw_dashed_seam((0.247, 0.008), (0.247, 0.360))
    draw_dashed_seam((0.38, 0.013), (0.99, 0.013))
    draw_dashed_seam((0.525, 0.145), (0.562, 0.068))
    draw_dashed_seam((0.838, 0.068), (0.875, 0.145))

    albedo = np.asarray(img_alb, dtype=np.float32) / 255.0
    stitch_h = np.asarray(img_stitch_bump, dtype=np.float32) / 255.0 - 0.5

    height = (weave - 0.5) * 0.11 + yarn_noise * 0.25 + stitch_h * 0.70
    gx = np.gradient(height, axis=1)
    gy = np.gradient(height, axis=0)
    n_det = np.stack([np.clip(-gx * 2.6 + 0.5, 0, 1), np.clip(gy * 2.6 + 0.5, 0, 1), np.ones_like(gx)], axis=-1)
    normal = blend_normals(n_full, n_det, detail_strength=0.35)

    roughness = np.clip(0.84 - (ao - 0.72) * 0.14 + (0.5 - weave) * 0.04 + yarn_noise * 0.2, 0.74, 0.94)

    save_rgb(albedo, "uniform_albedo.png")
    save_rgb(normal, "uniform_normal.png")
    save_gray(roughness, "uniform_roughness.png")


def build_face_skin_and_eyes(d02_full, n02_full, n_full):
    """2048x2048 warm sculpted anime hero skin + radiant Six Eyes."""
    H = W = 2048
    yy, xx = np.mgrid[0:H, 0:W]
    u = xx / float(W)
    v = 1.0 - yy / float(H)

    ideal_skin = np.array([0.890, 0.725, 0.635], dtype=np.float32)[None, None, :]
    base = d02_full.copy()
    warm = np.zeros_like(base)
    warm[..., 0] = np.clip(base[..., 0] * 1.01 + 0.015, 0.0, 1.0)
    warm[..., 1] = np.clip(base[..., 1] * 0.92 + 0.010, 0.0, 1.0)
    warm[..., 2] = np.clip(base[..., 2] * 0.86 + 0.010, 0.0, 1.0)

    luma = 0.299 * base[..., 0] + 0.587 * base[..., 1] + 0.114 * base[..., 2]
    skin_hue = (base[..., 0] > base[..., 2] + 0.03) & (luma > 0.56)
    skin_hue = binary_erosion(skin_hue, iterations=5)

    smooth_skin = np.stack([gaussian_filter(warm[..., c], sigma=3.5) for c in range(3)], axis=-1)
    skin_clean = np.clip(warm * 0.62 + smooth_skin * 0.38, 0.0, 1.0)

    dark_mud = np.clip((0.74 - luma) / 0.28, 0.0, 1.0) * skin_hue.astype(np.float32)
    dark_mud = gaussian_filter(dark_mud, sigma=10.0) * 0.30
    skin_clean = np.clip(skin_clean * (1.0 - dark_mud[..., None]) + ideal_skin * dark_mud[..., None], 0.0, 1.0)

    skin_mask = gaussian_filter(skin_hue.astype(np.float32), sigma=3.5)
    lip_zone = np.exp(-(((u - 0.015) / 0.042) ** 2 + ((v - 0.734) / 0.024) ** 2))
    eyelid_mask = np.exp(-(((u - 0.11) / 0.075) ** 2 + ((v - 0.805) / 0.048) ** 2))
    soft_lid = np.array([0.84, 0.66, 0.58], dtype=np.float32)[None, None, :]

    keep_detail = np.clip(np.maximum(skin_mask, lip_zone), 0.0, 1.0)[..., None]
    skin_albedo = np.clip(ideal_skin * (1.0 - keep_detail) + skin_clean * keep_detail, 0.0, 1.0)
    w_lid = (eyelid_mask * 0.45)[..., None]
    skin_albedo = np.clip(skin_albedo * (1.0 - w_lid) + soft_lid * w_lid, 0.0, 1.0)

    cheek = np.exp(-(((u - 0.065) / 0.048) ** 2 + ((v - 0.775) / 0.034) ** 2))
    blush = np.array([0.90, 0.65, 0.57], dtype=np.float32)[None, None, :]
    skin_albedo = np.clip(skin_albedo * (1.0 - cheek[..., None] * 0.16) + blush * (cheek[..., None] * 0.16), 0.0, 1.0)

    save_rgb(skin_albedo, "face_skin_albedo.png")

    in_face_soft = gaussian_filter(((u < 0.25) & (v > 0.55)).astype(np.float32), sigma=10.0)[..., None]
    rng = np.random.default_rng(7)
    pores = gaussian_filter(rng.normal(0.0, 0.015, (H, W)).astype(np.float32), sigma=0.7)
    gx, gy = np.gradient(pores, axis=1), np.gradient(pores, axis=0)
    n_pores = np.stack([np.clip(-gx * 2.0 + 0.5, 0, 1), np.clip(gy * 2.0 + 0.5, 0, 1), np.ones_like(gx)], axis=-1)
    base_norm = n02_full * in_face_soft + n_full * (1.0 - in_face_soft)
    skin_norm = blend_normals(base_norm, n_pores, detail_strength=0.18)
    save_rgb(skin_norm, "face_skin_normal.png")

    rough = np.full((H, W), 0.58, dtype=np.float32) + pores * 0.65
    lip_mask = np.exp(-(((u - 0.015) / 0.028) ** 2 + ((v - 0.732) / 0.014) ** 2))
    rough = rough - lip_mask * 0.16
    save_gray(np.clip(rough, 0.36, 0.68), "face_skin_roughness.png")

    # === 2048x2048 CRYSTALLINE SIX EYES ===
    eye_alb = np.ones((H, W, 3), dtype=np.float32) * np.array([0.955, 0.975, 0.998], dtype=np.float32)
    cx_uv, cy_uv = 0.1284, 0.9318
    dx = u - cx_uv
    dy = v - cy_uv
    r = np.hypot(dx, dy)
    theta = np.arctan2(dy, dx)

    r_iris = 0.0275
    r_pupil = 0.0092

    sclera_top_shadow = np.clip((v - 0.946) / 0.044, 0.0, 1.0)
    eye_alb = eye_alb * (1.0 - sclera_top_shadow[..., None] * 0.22)

    rays = 0.5 + 0.25 * np.sin(theta * 24.0 + 0.4) + 0.15 * np.sin(theta * 48.0 - 1.2) + 0.10 * np.cos(theta * 72.0)
    facets = np.clip(0.7 + 0.3 * np.sin(theta * 14.0 + r * 240.0), 0.4, 1.0)
    t_iris = np.clip((r - r_pupil) / (r_iris - r_pupil), 0.0, 1.0)

    c_inner = np.array([0.66, 0.97, 1.00], dtype=np.float32)[None, None, :]
    c_mid = np.array([0.14, 0.80, 0.99], dtype=np.float32)[None, None, :]
    c_outer = np.array([0.01, 0.34, 0.76], dtype=np.float32)[None, None, :]

    iris_col = np.where(
        t_iris[..., None] < 0.55,
        c_inner * (1.0 - (t_iris / 0.55)[..., None]) + c_mid * (t_iris / 0.55)[..., None],
        c_mid * (1.0 - ((t_iris - 0.55) / 0.45)[..., None]) + c_outer * ((t_iris - 0.55) / 0.45)[..., None],
    )
    ring_glow = np.exp(-((t_iris - 0.20) / 0.15) ** 2)
    iris_col = iris_col * (0.78 + 0.28 * rays[..., None] * facets[..., None]) + np.array([0.20, 0.35, 0.38])[None, None, :] * ring_glow[..., None]
    limbal = np.clip((t_iris - 0.84) / 0.16, 0.0, 1.0)
    iris_col = iris_col * (1.0 - limbal[..., None] * 0.62)

    pupil_col = np.array([0.015, 0.07, 0.16], dtype=np.float32)[None, None, :]
    aa_iris = np.clip((r_iris - r) / 0.0012, 0.0, 1.0)[..., None]
    aa_pupil = np.clip((r_pupil - r) / 0.0008, 0.0, 1.0)[..., None]

    eye_alb = eye_alb * (1.0 - aa_iris) + iris_col * aa_iris
    eye_alb = eye_alb * (1.0 - aa_pupil) + pupil_col * aa_pupil

    hl1 = np.exp(-(((u - (cx_uv - 0.009)) / 0.0042) ** 2 + ((v - (cy_uv + 0.009)) / 0.0042) ** 2) * 3.0)
    hl2 = np.exp(-(((u - (cx_uv + 0.008)) / 0.0025) ** 2 + ((v - (cy_uv - 0.008)) / 0.0025) ** 2) * 3.6)
    hl_crescent = np.clip(np.exp(-((t_iris - 0.44) / 0.16) ** 2) * np.clip((-dy / (r + 1e-6)), 0.0, 1.0), 0.0, 1.0)
    catch = np.clip(hl1 + hl2 * 0.9, 0.0, 1.0)[..., None]
    eye_alb = np.clip(eye_alb * (1.0 - catch) + np.ones_like(eye_alb) * catch + np.array([0.28, 0.60, 0.72]) * hl_crescent[..., None] * 0.55, 0.0, 1.0)

    iris_emi_col = np.array([0.16, 0.82, 1.0], dtype=np.float32)[None, None, :]
    eye_emi = (
        iris_emi_col * aa_iris * (1.0 - aa_pupil) * (0.32 + 0.48 * ring_glow[..., None] + 0.35 * hl_crescent[..., None])
        + catch * 0.95
    )

    save_rgb(eye_alb, "six_eyes_albedo.png")
    save_rgb(np.clip(eye_emi, 0.0, 1.0), "six_eyes_emission.png")


def build_hair_textures(n_full):
    """2048x2048 silky silver-white hair with steel-slate root/groove contrast."""
    H = W = 2048
    nx = n_full[..., 0] * 2.0 - 1.0
    nz = np.clip(n_full[..., 2] * 2.0 - 1.0, 0.0, 1.0)
    gx_n = np.gradient(nx, axis=1)
    grooves = gaussian_filter(np.clip(0.5 + gx_n * 1.55 - (1.0 - nz) * 0.50, 0.0, 1.0), sigma=0.7)

    rng = np.random.default_rng(123)
    strands_fine = np.clip(0.5 + gaussian_filter(rng.normal(0.0, 1.0, (H, W)).astype(np.float32), sigma=(28.0, 0.65)) * 0.36, 0.0, 1.0)
    strands_med = np.clip(0.5 + gaussian_filter(rng.normal(0.0, 1.0, (H, W)).astype(np.float32), sigma=(55.0, 1.8)) * 0.30, 0.0, 1.0)

    c_shadow = np.array([0.52, 0.57, 0.70], dtype=np.float32)[None, None, :]
    c_mid = np.array([0.85, 0.88, 0.94], dtype=np.float32)[None, None, :]
    c_bright = np.array([0.99, 0.995, 1.00], dtype=np.float32)[None, None, :]

    tone = np.clip(grooves * 0.55 + strands_fine * 0.27 + strands_med * 0.18, 0.0, 1.0)
    hair_alb = np.where(
        tone[..., None] < 0.48,
        c_shadow * (1.0 - (tone / 0.48)[..., None]) + c_mid * (tone / 0.48)[..., None],
        c_mid * (1.0 - ((tone - 0.48) / 0.52)[..., None]) + c_bright * ((tone - 0.48) / 0.52)[..., None],
    )

    h_str = (strands_fine - 0.5) * 0.42 + (strands_med - 0.5) * 0.22
    gx, gy = np.gradient(h_str, axis=1), np.gradient(h_str, axis=0)
    n_hair_det = np.stack([np.clip(-gx * 3.4 + 0.5, 0, 1), np.clip(gy * 3.4 + 0.5, 0, 1), np.ones_like(gx)], axis=-1)
    hair_norm = blend_normals(n_full, n_hair_det, detail_strength=0.40)
    hair_rough = np.clip(0.54 - tone * 0.14 + (0.5 - strands_fine) * 0.06, 0.35, 0.64)

    save_rgb(hair_alb, "hair_albedo.png")
    save_rgb(hair_norm, "hair_normal.png")
    save_gray(hair_rough, "hair_roughness.png")


def build_blindfold_and_shoes():
    """Clean 1024x1024 fine matte crepe blindfold (NO coarse stripes!) & spotless black Oxford leather."""
    S = 1024
    yy, xx = np.mgrid[0:S, 0:S]
    rng = np.random.default_rng(99)

    weave = (np.sin(xx * (2.0 * math.pi / 3.0)) * np.sin(yy * (2.0 * math.pi / 3.0))) * 0.5 + 0.5
    drape = (
        np.sin(yy * 0.032 + np.sin(xx * 0.010) * 1.8) * 0.28
        + gaussian_filter(rng.normal(0.0, 0.10, (S, S)).astype(np.float32), sigma=5.0)
    )
    bf_base = np.array([0.022, 0.024, 0.030], dtype=np.float32)[None, None, :]
    bf_alb = np.clip(bf_base * (0.88 + weave * 0.06 + drape * 0.12)[..., None], 0.0, 1.0)
    bf_h = weave * 0.06 + drape * 0.35
    gx, gy = np.gradient(bf_h, axis=1), np.gradient(bf_h, axis=0)
    bf_norm = np.stack([np.clip(-gx * 1.8 + 0.5, 0, 1), np.clip(gy * 1.8 + 0.5, 0, 1), np.ones_like(gx)], axis=-1)
    bf_rough = np.clip(0.88 - drape * 0.03 + (0.5 - weave) * 0.03, 0.80, 0.95)
    save_rgb(bf_alb, "blindfold_albedo.png")
    save_rgb(bf_norm, "blindfold_normal.png")
    save_gray(bf_rough, "blindfold_roughness.png")

    pebble_fine = gaussian_filter(rng.normal(0.0, 0.25, (S, S)).astype(np.float32), sigma=1.1)
    creases = gaussian_filter(rng.normal(0.0, 0.18, (S, S)).astype(np.float32), sigma=12.0)
    shoe_h = pebble_fine * 0.55 + creases * 0.45
    gx_p, gy_p = np.gradient(shoe_h, axis=1), np.gradient(shoe_h, axis=0)
    sh_norm = np.stack([np.clip(-gx_p * 1.8 + 0.5, 0, 1), np.clip(gy_p * 1.8 + 0.5, 0, 1), np.ones_like(gx_p)], axis=-1)
    sh_alb = np.clip(np.array([0.028, 0.030, 0.038], dtype=np.float32)[None, None, :] * (0.94 + pebble_fine * 0.04 + creases * 0.08)[..., None], 0.0, 1.0)
    u = xx / float(S)
    v = 1.0 - yy / float(S)
    in_sole = (u > 0.32) & (u < 0.372) & (v < 0.24)
    sh_rough = np.where(in_sole, 0.78, 0.34 + pebble_fine * 0.04)
    save_rgb(sh_alb, "shoes_albedo.png")
    save_rgb(sh_norm, "shoes_normal.png")
    save_gray(np.clip(sh_rough, 0.26, 0.85), "shoes_roughness.png")


if __name__ == "__main__":
    d02_2k = load_rgb(os.path.join(BASE_DIR, "115_zeweier_Skin02_High_d02.png"), size=2048)
    n_2k = load_rgb(os.path.join(BASE_DIR, "115_zeweier_Skin02_High_n.png"), size=2048)
    n02_2k = load_rgb(os.path.join(BASE_DIR, "115_zeweier_Skin02_High_n02.png"), size=2048)

    build_uniform_textures(n_2k)
    build_face_skin_and_eyes(d02_2k, n02_2k, n_2k)
    build_hair_textures(n_2k)
    build_blindfold_and_shoes()
    print("ALL REFINED 2K PBR TEXTURES GENERATED CLEANLY!")
