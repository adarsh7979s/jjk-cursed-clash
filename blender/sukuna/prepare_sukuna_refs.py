"""Crop and cleanly isolate Ryomen Sukuna turnaround views and close-up panels."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

REF_PATH = Path(
    r"C:\Users\91797\.gemini\antigravity\brain\23365f6b-0eac-4528-b9bb-cf2e882f669f\.user_uploaded\media_1795878706934_503aa264.jpg"
)
OUT_DIR = Path(r"d:\Animations\jjk_game\blender\sukuna\refs")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def isolate_character(crop_rgb: np.ndarray) -> Image.Image:
    """Remove gray gridded background cleanly from outer border inward while preserving bright kimono/socks."""
    h, w = crop_rgb.shape[:2]
    arr = crop_rgb.astype(np.float32)
    lum = arr.mean(axis=2)
    sat = arr.max(axis=2) - arr.min(axis=2)
    warm = arr[..., 0] - arr[..., 2]

    # True foreground features: dark ink/garments (< 98), bright socks/highlights (> 174 inside lower foot zone or > 198), or colored pixels
    strong_fg = (lum < 98.0) | (lum > 196.0) | (sat > 9.5) | (warm > 4.5)
    # Tabi socks at bottom (y > 88% height) have clean neutral bright white tones ~ 170..198
    foot_band = np.zeros_like(strong_fg)
    foot_band[int(h * 0.88):, :] = True
    strong_fg |= foot_band & ((lum > 168.0) | (lum < 118.0))

    # Neutral grid lines are thin (1-2px) dark-gray strokes surrounded by lum ~150..185 gray background.
    # Opening 3x3 breaks 1-2px neutral gridlines cleanly while keeping thicker dark clothing outlines & cream cloth intact!
    fg_core = ndimage.binary_opening(strong_fg, structure=np.ones((3, 3)))
    fg_core = ndimage.binary_closing(fg_core, structure=np.ones((5, 5)))
    fg_core = ndimage.binary_fill_holes(fg_core)

    # Keep only major figure components (>= 1% of largest component so both sandals stay intact)
    labeled, nc = ndimage.label(ndimage.binary_dilation(fg_core, structure=np.ones((5, 5))))
    if nc > 0:
        sizes = ndimage.sum(fg_core, labeled, range(1, nc + 1))
        max_sz = sizes.max()
        keep = np.zeros_like(fg_core)
        for i, sz in enumerate(sizes, start=1):
            if sz >= max_sz * 0.01:
                keep |= (labeled == i)
    else:
        keep = fg_core

    # Grow back 1-3px dark edge outlines, hair tips, and black claws ONLY within 5px of body core
    near = ndimage.binary_dilation(keep, structure=np.ones((9, 9)))
    outlines = (lum < 115.0) | (sat > 12.0) | (warm > 6.0) | (lum > 198.0)
    grown = keep | (outlines & near)

    # Prune tiny 1-2px horizontal/vertical grid stubs sticking out from silhouette
    final_mask = ndimage.binary_closing(grown, structure=np.ones((3, 3)))
    final_mask = ndimage.binary_fill_holes(final_mask)

    alpha = ndimage.gaussian_filter(final_mask.astype(np.float32), sigma=0.4)
    alpha = np.clip((alpha - 0.18) / 0.72, 0.0, 1.0)
    rgba = np.dstack([crop_rgb, (alpha * 255).astype(np.uint8)])
    return Image.fromarray(rgba, mode="RGBA")


def pad_to_square(rgba_img: Image.Image, size: int = 1024, bg=(255, 255, 255)) -> Image.Image:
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

    # Erase ruler axis lines cleanly
    clean_arr = arr.copy()
    clean_arr[28:245, 0:21] = 165
    clean_arr[325:555, 0:21] = 165

    # Front & Side views (y1=551 keeps full waraji sandal soles above labels at y=555!)
    for name, (x0, y0, x1, y1) in {
        "front": (8, 34, 356, 551),
        "side_left": (356, 34, 463, 551),
    }.items():
        crop = clean_arr[y0:y1, x0:x1].copy()
        rgba = isolate_character(crop)
        rgba.save(OUT_DIR / f"sukuna_{name}_rgba.png")
        pad_to_square(rgba, size=1024, bg=(255, 255, 255)).save(OUT_DIR / f"sukuna_{name}_sq.png")

    # Back view: crop 463..730 (cleanly before 3/4 arm overlap), then mirror ONLY the hand/cuff area cleanly
    back_crop = clean_arr[34:551, 463:730].copy()
    back_rgba = isolate_character(back_crop)
    bw, bh = back_rgba.size
    full_back = Image.new("RGBA", (bw + 24, bh), (0, 0, 0, 0))
    full_back.paste(back_rgba, (0, 0))
    l_hand_patch = back_rgba.crop((0, 200, 34, 272)).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    full_back.alpha_composite(l_hand_patch, dest=(bw - 12, 200))
    full_back.save(OUT_DIR / "sukuna_back_rgba.png")
    pad_to_square(full_back, size=1024, bg=(255, 255, 255)).save(OUT_DIR / "sukuna_back_sq.png")

    side_sq = Image.open(OUT_DIR / "sukuna_side_left_sq.png")
    side_sq.transpose(Image.Transpose.FLIP_LEFT_RIGHT).save(OUT_DIR / "sukuna_side_right_sq.png")

    # Clean 4 right-column inset closeups
    detail_boxes = {
        "face": (902, 38, 1002, 152),
        "hand": (902, 180, 1002, 282),
        "torso_tattoos": (902, 308, 1002, 396),
        "obi_knot": (902, 436, 1002, 540),
    }
    for name, (x0, y0, x1, y1) in detail_boxes.items():
        im.crop((x0, y0, x1, y1)).resize(
            ((x1 - x0) * 5, (y1 - y0) * 5), Image.Resampling.LANCZOS
        ).save(OUT_DIR / f"detail_{name}.png")

    Image.fromarray(arr[38:152, 902:1002]).resize((768, 768), Image.Resampling.LANCZOS).save(OUT_DIR / "detail_face_sq.png")
    print("Spotless Sukuna references ready.")


if __name__ == "__main__":
    main()
