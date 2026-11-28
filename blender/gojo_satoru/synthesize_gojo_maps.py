"""Synthesize 2048px Gojo Satoru PBR Albedo, Roughness, and composited Normal maps."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

HERE = Path(__file__).resolve().parent
TEX_DIR = HERE / "textures"


def synthesize_pbr_maps() -> None:
    """Combine baked Pos/AO/Normal with reference detail to create 2048px Albedo/Roughness/Normal."""
    pos_rgba = np.load(str(TEX_DIR / "gojo_body_pos.npy"))
    pos_rgb = pos_rgba[..., :3]
    valid = pos_rgba[..., 3] > 0.1

    wx = pos_rgb[..., 0] * 1.40 - 0.70
    wy = pos_rgb[..., 1] * 0.70 - 0.35
    wz = pos_rgb[..., 2] * 1.95

    ao = np.array(Image.open(TEX_DIR / "gojo_body_ao.png").convert("L"), dtype=np.float32) / 255.0
    norm_raw = np.array(Image.open(TEX_DIR / "gojo_body_normal_raw.png").convert("RGB"), dtype=np.float32)

    # 1. Shoes mask: below trouser hem
    shoe_z = 0.092 + 0.014 * np.clip((-wy - 0.035) / 0.04, 0.0, 1.0)
    is_shoe = np.clip((shoe_z - wz) / 0.004, 0.0, 1.0)

    # 2. Skin mask: exact chin overhang vs collar wall + clean back neck inside collar
    r_neck = np.sqrt(wx * wx + (wy - 0.012) ** 2)
    collar_front_curve = 1.613 + 0.018 * np.clip(wx / 0.075, -1.2, 1.2) ** 2
    in_chin_front = (wz > collar_front_curve) & (wy < -0.040) & (np.abs(wx) < 0.082)
    in_inner_neck = (wz > 1.592) & (r_neck < 0.066)
    in_upper_head = (wz > 1.656) & ((r_neck < 0.114) | (wy < 0.032))
    is_skin_raw = np.where(in_chin_front | in_inner_neck | in_upper_head, 1.0, 0.0)
    is_skin = np.where(np.abs(wx) > 0.18, 0.0, is_skin_raw)

    is_uniform = np.clip(1.0 - is_shoe - is_skin, 0.0, 1.0)

    # Skin base + warm shadow + anime smirk + nose tip shadow
    skin_base = np.array([236.0, 198.0, 179.0], dtype=np.float32)
    skin_shadow = np.array([198.0, 146.0, 126.0], dtype=np.float32)
    ao_skin = np.clip(ao ** 1.18, 0.0, 1.0)[..., None]
    col_skin = skin_shadow * (1.0 - ao_skin) + skin_base * ao_skin

    # Crisp Gojo smirk line (z ~ 1.668) + subtle lower lip shadow below (z ~ 1.660)
    smirk_z = 1.668 + 0.0042 * np.clip(wx / 0.020, -1.5, 1.5) ** 2
    smirk_line = (
        np.exp(-((wz - smirk_z) / 0.0011) ** 2)
        * np.exp(-((wx / 0.017) ** 2))
        * np.clip((-wy - 0.095) / 0.01, 0.0, 1.0)
    )[..., None]
    lip_shadow = (
        np.exp(-((wz - 1.660) / 0.0022) ** 2)
        * np.exp(-((wx / 0.011) ** 2))
        * np.clip((-wy - 0.095) / 0.01, 0.0, 1.0)
    )[..., None]
    col_skin = col_skin * (1.0 - 0.72 * smirk_line) + np.array([132.0, 74.0, 68.0]) * (0.72 * smirk_line)
    col_skin = col_skin * (1.0 - 0.28 * lip_shadow) + np.array([196.0, 140.0, 122.0]) * (0.28 * lip_shadow)

    # Subtle nose under-shadow at z ~ 1.686
    nose_sh = (
        np.exp(-((wz - 1.686) / 0.0028) ** 2)
        * np.exp(-((wx / 0.008) ** 2))
        * np.clip((-wy - 0.102) / 0.01, 0.0, 1.0)
    )[..., None]
    col_skin = col_skin * (1.0 - 0.25 * nose_sh) + np.array([186.0, 130.0, 114.0]) * (0.25 * nose_sh)

    # Subtle eye socket depth shadow around (±0.029, 1.734)
    eyelid_shade = (
        (np.exp(-(((np.abs(wx) - 0.029) / 0.017) ** 2)) * np.exp(-((wz - 1.734) / 0.011) ** 2))
        * np.clip((-wy - 0.070) / 0.015, 0.0, 1.0)
    )[..., None]
    col_skin = col_skin * (1.0 - 0.32 * eyelid_shade) + np.array([180.0, 126.0, 110.0]) * (0.32 * eyelid_shade)

    # Uniform: Midnight-indigo charcoal navy
    uni_base = np.array([29.0, 33.0, 50.0], dtype=np.float32)
    uni_dark = np.array([15.0, 18.0, 29.0], dtype=np.float32)
    ao_uni = np.clip(ao ** 1.35, 0.18, 1.0)[..., None]
    col_uni = uni_dark * (1.0 - ao_uni) + uni_base * ao_uni

    is_front_jacket = (wy < -0.02) & (wz > 0.79) & (wz < 1.64) & (np.abs(wx) < 0.18)
    placket_seam = (
        is_front_jacket
        & ((np.abs(np.abs(wx) - 0.021) < 0.0014) | (np.abs(wz - 0.805) < 0.0020))
    )[..., None]
    col_uni = col_uni * (1.0 - 0.35 * placket_seam) + np.array([11.0, 13.0, 22.0]) * (0.35 * placket_seam)

    # Shoes: Black calfskin leather + rubber sole
    shoe_base = np.array([22.0, 23.0, 28.0], dtype=np.float32)
    sole_base = np.array([11.0, 12.0, 15.0], dtype=np.float32)
    is_sole = np.clip((0.020 - wz) / 0.004, 0.0, 1.0)[..., None]
    col_shoe = (shoe_base * (1.0 - is_sole) + sole_base * is_sole) * np.clip(0.55 + 0.45 * ao[..., None], 0.4, 1.0)

    albedo = (
        col_skin * is_skin[..., None]
        + col_uni * is_uniform[..., None]
        + col_shoe * is_shoe[..., None]
    )
    albedo = np.clip(albedo, 0.0, 255.0).astype(np.uint8)

    _, idx = ndimage.distance_transform_edt(~valid, return_indices=True)
    for c in range(3):
        albedo[..., c] = albedo[..., c][tuple(idx)]
    Image.fromarray(albedo, "RGB").save(TEX_DIR / "gojo_body_albedo.png")

    # Roughness Map (16x16 fine cloth twill tiling = subtle crisp weave!)
    twill_r = np.array(
        Image.open(TEX_DIR / "uniform_twill_roughness.png").resize((128, 128)), dtype=np.float32
    ) / 255.0
    twill_tiled = np.tile(twill_r, (16, 16))
    leath_r = np.array(
        Image.open(TEX_DIR / "leather_shoe_roughness.png").resize((256, 256)), dtype=np.float32
    ) / 255.0
    leath_tiled = np.tile(leath_r, (8, 8))

    rough_skin = 0.56 + 0.08 * (1.0 - ao)
    rough_uni = twill_tiled
    rough_shoe = leath_tiled * (1.0 - is_sole[..., 0]) + 0.68 * is_sole[..., 0]
    rough = rough_skin * is_skin + rough_uni * is_uniform + rough_shoe * is_shoe
    rough_u8 = np.clip(rough * 255.0, 0, 255).astype(np.uint8)[tuple(idx)]
    Image.fromarray(rough_u8, "L").save(TEX_DIR / "gojo_body_roughness.png")

    # Normal Map (Baked Sculpt + 16x16 Fine Micro-Twill + 8x8 Shoe Leather)
    twill_n = np.array(Image.open(TEX_DIR / "uniform_twill_normal.png").resize((128, 128)), dtype=np.float32)
    twill_n_tiled = np.tile(twill_n, (16, 16, 1))
    leath_n = np.array(Image.open(TEX_DIR / "leather_shoe_normal.png").resize((256, 256)), dtype=np.float32)
    leath_n_tiled = np.tile(leath_n, (8, 8, 1))

    n_base = (norm_raw / 255.0) * 2.0 - 1.0
    n_twill = (twill_n_tiled / 255.0) * 2.0 - 1.0
    n_leath = (leath_n_tiled / 255.0) * 2.0 - 1.0

    n_comb = n_base.copy()
    n_comb[..., :2] += n_twill[..., :2] * (0.14 * is_uniform[..., None])
    n_comb[..., :2] += n_leath[..., :2] * (0.22 * is_shoe[..., None])
    n_len = np.linalg.norm(n_comb, axis=2, keepdims=True) + 1e-8
    n_final = np.clip(((n_comb / n_len) * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    for c in range(3):
        n_final[..., c] = n_final[..., c][tuple(idx)]
    Image.fromarray(n_final, "RGB").save(TEX_DIR / "gojo_body_normal.png")
    print("Synthesized refined 2048px Gojo body PBR maps.", flush=True)


if __name__ == "__main__":
    synthesize_pbr_maps()
