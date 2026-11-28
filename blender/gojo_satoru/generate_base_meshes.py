"""Generate multi-view 3D base meshes of Gojo Satoru using Hunyuan3D and TRELLIS Spaces."""
import shutil
from pathlib import Path
from gradio_client import Client, handle_file

ROOT = Path(r"d:\Animations\jjk_game\blender\gojo_satoru")
REFS = ROOT / "refs"
RAW_DIR = ROOT / "raw_meshes"
RAW_DIR.mkdir(parents=True, exist_ok=True)


def save_path(src: str | dict | None, dst: Path) -> bool:
    if not src:
        return False
    p = src.get("path") if isinstance(src, dict) else str(src)
    if p and Path(p).exists():
        shutil.copy2(p, dst)
        print(f"SAVED: {dst} ({dst.stat().st_size:,} bytes)", flush=True)
        return True
    print(f"MISSING FILE FOR {dst}: {src}", flush=True)
    return False


def run_hunyuan_2mv() -> None:
    print("\n--- [1/4] Calling tencent/Hunyuan3D-2mv (Front/Back/Left/Right) ---", flush=True)
    try:
        c = Client("tencent/Hunyuan3D-2mv", verbose=False)
        res = c.predict(
            caption="",
            image=None,
            mv_image_front=handle_file(str(REFS / "gojo_front_sq.png")),
            mv_image_back=handle_file(str(REFS / "gojo_back_sq.png")),
            mv_image_left=handle_file(str(REFS / "gojo_side_left_sq.png")),
            mv_image_right=handle_file(str(REFS / "gojo_side_right_sq.png")),
            steps=30,
            guidance_scale=5.5,
            seed=1234,
            octree_resolution=384,
            check_box_rembg=True,
            num_chunks=20000,
            randomize_seed=False,
            api_name="/generation_all",
        )
        print("2mv stats:", res[3], flush=True)
        save_path(res[0], RAW_DIR / "gojo_hunyuan2mv_untextured.glb")
        save_path(res[1], RAW_DIR / "gojo_hunyuan2mv_textured.glb")
    except Exception as exc:
        print("Hunyuan3D-2mv failed:", repr(exc), flush=True)


def run_hunyuan_21_body() -> None:
    print("\n--- [2/4] Calling tencent/Hunyuan3D-2.1 (Full Body) ---", flush=True)
    try:
        c = Client("tencent/Hunyuan3D-2.1", verbose=False)
        res = c.predict(
            image=handle_file(str(REFS / "gojo_front_sq.png")),
            mv_image_front=None,
            mv_image_back=None,
            mv_image_left=None,
            mv_image_right=None,
            steps=30,
            guidance_scale=5.0,
            seed=1234,
            octree_resolution=384,
            check_box_rembg=True,
            num_chunks=20000,
            randomize_seed=False,
            api_name="/generation_all",
        )
        print("2.1 body stats:", res[3], flush=True)
        save_path(res[0], RAW_DIR / "gojo_hunyuan21_untextured.glb")
        save_path(res[1], RAW_DIR / "gojo_hunyuan21_textured.glb")
    except Exception as exc:
        print("Hunyuan3D-2.1 body failed:", repr(exc), flush=True)


def run_hunyuan_21_unmasked_head() -> None:
    print("\n--- [3/4] Calling tencent/Hunyuan3D-2.1 (Unmasked Six Eyes Head) ---", flush=True)
    try:
        c = Client("tencent/Hunyuan3D-2.1", verbose=False)
        res = c.predict(
            image=handle_file(str(REFS / "detail_unmasked_face_sq.png")),
            mv_image_front=None,
            mv_image_back=None,
            mv_image_left=None,
            mv_image_right=None,
            steps=30,
            guidance_scale=5.0,
            seed=1234,
            octree_resolution=384,
            check_box_rembg=True,
            num_chunks=20000,
            randomize_seed=False,
            api_name="/generation_all",
        )
        print("2.1 head stats:", res[3], flush=True)
        save_path(res[0], RAW_DIR / "gojo_head_unmasked_untextured.glb")
        save_path(res[1], RAW_DIR / "gojo_head_unmasked_textured.glb")
    except Exception as exc:
        print("Hunyuan3D-2.1 head failed:", repr(exc), flush=True)


def run_trellis_multiview() -> None:
    print("\n--- [4/4] Calling trellis-community/TRELLIS (Multi-view) ---", flush=True)
    try:
        c = Client("trellis-community/TRELLIS", verbose=False)
        multi = [
            {"image": handle_file(str(REFS / "gojo_front_sq.png")), "caption": None},
            {"image": handle_file(str(REFS / "gojo_side_left_sq.png")), "caption": None},
            {"image": handle_file(str(REFS / "gojo_back_sq.png")), "caption": None},
            {"image": handle_file(str(REFS / "gojo_three_quarter_sq.png")), "caption": None},
        ]
        res = c.predict(
            image=handle_file(str(REFS / "gojo_front_sq.png")),
            multiimages=multi,
            seed=42,
            ss_guidance_strength=7.5,
            ss_sampling_steps=16,
            slat_guidance_strength=3.5,
            slat_sampling_steps=16,
            multiimage_algo="multidiffusion",
            mesh_simplify=0.92,
            texture_size=1024,
            api_name="/generate_and_extract_glb",
        )
        save_path(res[1], RAW_DIR / "gojo_trellis_mv_raw.glb")
        save_path(res[2], RAW_DIR / "gojo_trellis_mv_dl.glb")
    except Exception as exc:
        print("TRELLIS multi-view failed:", repr(exc), flush=True)


if __name__ == "__main__":
    run_hunyuan_2mv()
    run_trellis_multiview()
    run_hunyuan_21_body()
    run_hunyuan_21_unmasked_head()
    print("\nALL GENERATION ATTEMPTS FINISHED.", flush=True)
