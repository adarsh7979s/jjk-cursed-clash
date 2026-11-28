"""Crop and cleanly isolate Gojo Satoru turnaround views from the reference sheet."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

REF_PATH = Path(
    r"C:\Users\91797\.gemini\antigravity\brain\23365f6b-0eac-4528-b9bb-cf2e882f669f\.user_uploaded\media_1795864045802_35716ff4.jpg"
)
OUT_DIR = Path(r"d:\Animations\jjk_game\blender\gojo_satoru\refs")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def isolate_character(crop_rgb: np.ndarray, is_head_crop: bool = False) -> Image.Image:
    """Separate character foreground cleanly from gray gridded background."""
    h, w = crop_rgb.shape[:2]
    arr = crop_rgb.astype(np.float32)
    lum = arr.mean(axis=2)
    sat = arr.max(axis=2) - arr.min(axis=2)

    # Character pixels:
    # - dark suit/blindfold/shoes/outlines (lum < 98)
    # - bright white/silver hair (lum > 202)
    # - colored skin / cyan eyes / navy midtones (sat > 13)
    # Note: gray gridlines and shaded gray backdrop have sat <= 12 and 98 <= lum <= 202
    is_fg = (lum < 98.0) | (lum > 202.0) | (sat > 13.0)

    # Also allow mid-gray hair interior shading only in the head zone (top 22% of body or full head crop)
    hair_y_limit = h if is_head_crop else int(h * 0.22)
    head_band = np.zeros_like(is_fg)
    head_band[:hair_y_limit, :] = True
    is_fg |= head_band & (lum > 188.0)

    # Kill 1-3px horizontal/vertical gridlines using 4x4 opening to get clean body core
    core = ndimage.binary_opening(is_fg, structure=np.ones((4, 4)))

    # Keep only largest connected core component (plus both feet if slightly separated)
    labeled_core, nc = ndimage.label(ndimage.binary_dilation(core, structure=np.ones((5, 5))))
    if nc > 0:
        sizes = ndimage.sum(core, labeled_core, range(1, nc + 1))
        max_sz = sizes.max()
        keep_core = np.zeros_like(core)
        for i, sz in enumerate(sizes, start=1):
            if sz >= max_sz * 0.08:
                keep_core |= (labeled_core == i)
    else:
        keep_core = core

    # Re-grow thin tips (hair spikes, fingertips, ear edges) within 6 px of keep_core
    # ONLY through strong character pixels (ignoring 1-2px neutral gray gridlines!)
    strong_tip = (lum < 88.0) | (lum > 203.0) | (sat > 15.0)
    near_core = ndimage.binary_dilation(keep_core, structure=np.ones((13, 13)))
    grown = keep_core | (strong_tip & near_core)

    # Keep components of `grown` that touch `keep_core`
    lab_g, ng = ndimage.label(grown)
    overlap = ndimage.sum(keep_core, lab_g, range(1, ng + 1))
    final_mask = np.zeros_like(grown)
    for i in range(1, ng + 1):
        if overlap[i - 1] > 0:
            final_mask |= (lab_g == i)

    # Fill only tiny enclosed holes (< 80 px)
    inv = ~final_mask
    inv_lab, ninv = ndimage.label(inv)
    inv_sizes = ndimage.sum(inv, inv_lab, range(1, ninv + 1))
    for i in range(1, ninv + 1):
        if inv_sizes[i - 1] < 80:
            final_mask |= (inv_lab == i)

    # Include 1px anti-aliased outline edge
    edge = ndimage.binary_dilation(final_mask, structure=np.ones((3, 3))) & (
        (lum < 120.0) | (lum > 202.0) | (sat > 14.0)
    )
    final_mask |= edge

    alpha = ndimage.gaussian_filter(final_mask.astype(np.float32), sigma=0.45)
    alpha = np.clip((alpha - 0.18) / 0.72, 0.0, 1.0)
    rgba = np.dstack([crop_rgb, (alpha * 255).astype(np.uint8)])
    return Image.fromarray(rgba, mode="RGBA")


def pad_to_square(rgba_img: Image.Image, size: int = 1024, bg=(255, 255, 255)) -> Image.Image:
    """Center RGBA character cleanly inside a square canvas."""
    bbox = rgba_img.getbbox()
    if bbox:
        rgba_img = rgba_img.crop(bbox)
    cw, ch = rgba_img.size
    target = int(size * 0.88)
    scale = min(target / ch, target / cw)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = rgba_img.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (size, size), (*bg, 255))
    ox = (size - nw) // 2
    oy = (size - nh) // 2
    canvas.paste(resized, (ox, oy), resized)
    return canvas.convert("RGB")


def main() -> None:
    im = Image.open(REF_PATH).convert("RGB")
    arr = np.array(im)

    # Note: ruler vertical line is at x~27; mask x<29 in front view only if needed,
    # Wait: left fingertip of FRONT reaches x~25! Zeroing only the thin ruler line at x=26..28 for y<300 works cleanly.
    boxes = {
        "front": (22, 37, 336, 550),
        "side_left": (355, 37, 450, 550),
        "back": (472, 37, 712, 550),
        "three_quarter": (716, 37, 852, 550),
    }

    for name, (x0, y0, x1, y1) in boxes.items():
        crop = arr[y0:y1, x0:x1].copy()
        if name == "front":
            # Paint over the left height-axis line (x=4..6 in crop, above wrist y<250) so it never links to hand
            crop[:250, 3:7] = crop[:250, 8:12]
        rgba = isolate_character(crop, is_head_crop=False)
        rgba.save(OUT_DIR / f"gojo_{name}_rgba.png")
        sq = pad_to_square(rgba, size=1024, bg=(255, 255, 255))
        sq.save(OUT_DIR / f"gojo_{name}_sq.png")

    side_sq = Image.open(OUT_DIR / "gojo_side_left_sq.png")
    side_sq.transpose(Image.Transpose.FLIP_LEFT_RIGHT).save(OUT_DIR / "gojo_side_right_sq.png")

    detail_boxes = {
        "unmasked_face": (863, 39, 1004, 178),
        "hand_sign": (863, 211, 1004, 364),
        "cloth_swatch": (863, 389, 929, 455),
        "spiral_button": (940, 389, 1004, 455),
        "blindfold_side": (863, 469, 929, 535),
        "blindfold_front": (940, 469, 1004, 535),
    }
    for name, (x0, y0, x1, y1) in detail_boxes.items():
        im.crop((x0, y0, x1, y1)).resize(
            ((x1 - x0) * 4, (y1 - y0) * 4), Image.Resampling.LANCZOS
        ).save(OUT_DIR / f"detail_{name}.png")

    face_crop = arr[39:178, 863:1004]
    face_rgba = isolate_character(face_crop, is_head_crop=True)
    face_rgba.save(OUT_DIR / "detail_unmasked_face_rgba.png")
    pad_to_square(face_rgba, size=768, bg=(255, 255, 255)).save(
        OUT_DIR / "detail_unmasked_face_sq.png"
    )
    print("Re-cropped spotless Gojo references.")


if __name__ == "__main__":
    main()
