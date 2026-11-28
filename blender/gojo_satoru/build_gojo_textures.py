"""Generate high-resolution PBR textures for Gojo Satoru (Six Eyes, twill fabric, blindfold, leather)."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

TEX_DIR = Path(r"d:\Animations\jjk_game\blender\gojo_satoru\textures")
TEX_DIR.mkdir(parents=True, exist_ok=True)


def make_six_eyes_textures(size: int = 1024) -> None:
    """Create detailed crystalline cyan Six Eyes albedo and emissive textures."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    cx = cy = size * 0.5
    dx = (x - cx) / (size * 0.5)
    dy = (y - cy) / (size * 0.5)
    r = np.sqrt(dx * dx + dy * dy)
    theta = np.arctan2(dy, dx)

    # UV spherical mapping: bold expressive Six Eyes iris filling anime eye opening
    iris_r = 0.54
    pupil_r = 0.165

    # Sclera: luminous pale ice-white with delicate sky tint toward edges
    img = np.zeros((size, size, 3), dtype=np.float32)
    em = np.zeros((size, size, 3), dtype=np.float32)

    sclera = np.array([238.0, 246.0, 255.0], dtype=np.float32)
    sclera_edge = np.array([186.0, 214.0, 238.0], dtype=np.float32)
    t_scl = np.clip((r - iris_r) / 0.45, 0.0, 1.0)[..., None]
    img[:] = sclera * (1.0 - t_scl) + sclera_edge * t_scl

    # Radial crystalline iris fibers
    fibers = (
        0.5
        + 0.25 * np.sin(theta * 36.0 + 0.4 * np.sin(r * 28.0))
        + 0.15 * np.sin(theta * 72.0 - r * 20.0)
        + 0.10 * np.cos(theta * 18.0 + r * 45.0)
    )
    fibers = np.clip(fibers, 0.0, 1.0)

    # Iris gradient: bright cyan-white inner halo -> electric sky-cyan -> deep sapphire limbal ring
    in_iris = r <= iris_r
    rn = np.clip(r / iris_r, 0.0, 1.0)

    c_inner = np.array([180.0, 248.0, 255.0], dtype=np.float32)
    c_mid = np.array([38.0, 206.0, 255.0], dtype=np.float32)
    c_outer = np.array([16.0, 96.0, 188.0], dtype=np.float32)
    c_limbal = np.array([14.0, 52.0, 118.0], dtype=np.float32)

    iris_col = np.zeros_like(img)
    # 0.28..0.65: inner -> mid, 0.65..0.90: mid -> outer, 0.90..1.0: outer -> limbal
    w1 = np.clip((rn - 0.25) / 0.40, 0.0, 1.0)[..., None]
    w2 = np.clip((rn - 0.65) / 0.25, 0.0, 1.0)[..., None]
    w3 = np.clip((rn - 0.88) / 0.12, 0.0, 1.0)[..., None]

    col_base = c_inner * (1.0 - w1) + c_mid * w1
    col_base = col_base * (1.0 - w2) + c_outer * w2
    col_base = col_base * (1.0 - w3) + c_limbal * w3

    # Modulate with crystalline radial streaks
    streak_boost = (0.78 + 0.44 * fibers)[..., None]
    iris_col = np.clip(col_base * streak_boost, 0.0, 255.0)

    # Crisp dark-cyan/indigo pupil with luminous aqua core ring around it
    pupil_col = np.array([10.0, 48.0, 102.0], dtype=np.float32)
    p_mask = np.clip((pupil_r - r) / 0.012, 0.0, 1.0)[..., None]
    iris_col = iris_col * (1.0 - p_mask) + pupil_col * p_mask

    # Corona ring right outside pupil
    corona = np.exp(-((r - (pupil_r + 0.025)) / 0.018) ** 2)[..., None]
    iris_col = np.clip(iris_col + corona * np.array([140.0, 240.0, 255.0]), 0.0, 255.0)

    # Soft outer limbal anti-aliasing into sclera
    iris_alpha = np.clip((iris_r - r) / 0.012, 0.0, 1.0)[..., None]
    img = img * (1.0 - iris_alpha) + iris_col * iris_alpha

    # Crisp anime specular highlights (top-left main + bottom-right secondary)
    h1 = np.exp(-(((dx + 0.085) / 0.038) ** 2 + ((dy + 0.085) / 0.038) ** 2))
    h2 = np.exp(-(((dx - 0.075) / 0.022) ** 2 + ((dy - 0.075) / 0.022) ** 2))
    spec = np.clip(h1 * 1.15 + h2 * 0.85, 0.0, 1.0)[..., None]
    img = img * (1.0 - spec) + np.array([255.0, 255.0, 255.0]) * spec

    # Emissive map: glowing iris corona + bright cyan iris rings
    em_iris = iris_col * iris_alpha * np.clip(1.15 - rn[..., None] * 0.65, 0.25, 1.0)
    em = np.clip(em_iris + spec * np.array([220.0, 248.0, 255.0]), 0.0, 255.0)

    Image.fromarray(img.astype(np.uint8), "RGB").save(TEX_DIR / "six_eyes_albedo.png")
    Image.fromarray(em.astype(np.uint8), "RGB").save(TEX_DIR / "six_eyes_emissive.png")


def height_to_normal(height: np.ndarray, strength: float = 2.0) -> Image.Image:
    """Convert a float32 heightfield [0..1] to an OpenGL tangent-space normal map."""
    gx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    gy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    nx = -gx * strength
    ny = gy * strength
    nz = np.ones_like(height)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    rgb = np.stack([
        (nx / norm * 0.5 + 0.5) * 255.0,
        (ny / norm * 0.5 + 0.5) * 255.0,
        (nz / norm * 0.5 + 0.5) * 255.0,
    ], axis=-1)
    return Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")


def make_fabric_maps(size: int = 512) -> None:
    """Tileable diagonal gabardine twill normal + roughness maps for Jujutsu Tech uniform."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    # 2/2 diagonal twill weave pattern (subtle micro-scale for realistic cloth sheen)
    freq = 2.0 * np.pi * 64.0 / size
    warp = np.sin(x * freq + y * freq * 0.5)
    weft = np.sin(y * freq - x * freq * 0.5)
    twill = 0.5 + 0.28 * warp + 0.22 * weft
    rng = np.random.default_rng(7)
    twill += rng.normal(0.0, 0.04, size=(size, size)).astype(np.float32)

    height_to_normal(twill, strength=1.4).save(TEX_DIR / "uniform_twill_normal.png")
    rough = np.clip(0.74 + 0.08 * (1.0 - twill), 0.62, 0.88)
    Image.fromarray((rough * 255).astype(np.uint8), "L").save(TEX_DIR / "uniform_twill_roughness.png")


def make_blindfold_maps(size: int = 512) -> None:
    """Tileable fine cotton bandage weave normal map for Gojo's blindfold."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    fx = 2.0 * np.pi * 72.0 / size
    fy = 2.0 * np.pi * 56.0 / size
    weave = 0.5 + 0.25 * np.sin(x * fx) * np.cos(y * fy) + 0.12 * np.sin(y * 2.0 * np.pi * 6.0 / size)
    rng = np.random.default_rng(19)
    weave += rng.normal(0.0, 0.035, size=(size, size)).astype(np.float32)
    height_to_normal(weave, strength=1.6).save(TEX_DIR / "blindfold_weave_normal.png")


def make_leather_maps(size: int = 512) -> None:
    """Fine calfskin leather normal + roughness maps for Oxford shoes."""
    rng = np.random.default_rng(31)
    base = rng.normal(0.5, 0.18, size=(size, size)).astype(np.float32)
    # Smooth cellular micro-grain via PIL blur
    im = Image.fromarray(np.clip(base * 255, 0, 255).astype(np.uint8), "L")
    grain = np.array(im.filter(ImageFilter.GaussianBlur(radius=1.2)), dtype=np.float32) / 255.0
    height_to_normal(grain, strength=1.5).save(TEX_DIR / "leather_shoe_normal.png")
    rough = np.clip(0.24 + 0.14 * (1.0 - grain), 0.18, 0.40)
    Image.fromarray((rough * 255).astype(np.uint8), "L").save(TEX_DIR / "leather_shoe_roughness.png")


def main() -> None:
    make_six_eyes_textures(1024)
    make_fabric_maps(512)
    make_blindfold_maps(512)
    make_leather_maps(512)
    print("Generated all PBR detail textures in", TEX_DIR)


if __name__ == "__main__":
    main()
