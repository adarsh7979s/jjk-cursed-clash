"""Generate high-resolution Ryomen Sukuna 3D raw meshes using Hunyuan3D-2mv, Hunyuan3D-2.1, and TRELLIS.2."""
import shutil
import traceback
from pathlib import Path
from gradio_client import Client, handle_file

ROOT = Path(r"d:\Animations\jjk_game\blender\sukuna")
REFS = ROOT / "refs"
RAW_DIR = ROOT / "raw_meshes"
RAW_DIR.mkdir(parents=True, exist_ok=True)


def extract_filepath(obj) -> str | None:
    if isinstance(obj, str):
        return obj
    if isinstance(obj, dict):
        for k in ("path", "value", "url", "name"):
            v = obj.get(k)
            if isinstance(v, str) and Path(v).exists():
                return v
            if isinstance(v, dict):
                sub = extract_filepath(v)
                if sub:
                    return sub
    if isinstance(obj, (list, tuple)):
        for item in obj:
            sub = extract_filepath(item)
            if sub:
                return sub
    return None


def save_any(obj, dst: Path) -> bool:
    p = extract_filepath(obj)
    if p and Path(p).exists():
        shutil.copy2(p, dst)
        print(f"SAVED: {dst} ({dst.stat().st_size:,} bytes)", flush=True)
        return True
    print(f"Could not resolve filepath from: {repr(obj)[:400]}", flush=True)
    return False


def run_2mv() -> None:
    print("=== Hunyuan3D-2mv /shape_generation + /on_export_click ===", flush=True)
    try:
        c = Client("tencent/Hunyuan3D-2mv", verbose=False)
        res = c.predict(
            caption="",
            image=None,
            mv_image_front=handle_file(str(REFS / "sukuna_front_sq.png")),
            mv_image_back=handle_file(str(REFS / "sukuna_back_sq.png")),
            mv_image_left=handle_file(str(REFS / "sukuna_side_left_sq.png")),
            mv_image_right=handle_file(str(REFS / "sukuna_side_right_sq.png")),
            steps=40,
            guidance_scale=6.0,
            seed=1234,
            octree_resolution=448,
            check_box_rembg=True,
            num_chunks=25000,
            randomize_seed=False,
            api_name="/shape_generation",
        )
        print("2mv stats:", res[2], flush=True)
        save_any(res[0], RAW_DIR / "sukuna_2mv_shape.glb")

        src_path = extract_filepath(res[0])
        if src_path:
            exp = c.predict(
                file_out=handle_file(src_path),
                file_out2=handle_file(src_path),
                file_type="glb",
                reduce_face=False,
                export_texture=False,
                target_face_num=140000,
                api_name="/on_export_click",
            )
            save_any(exp[1], RAW_DIR / "sukuna_2mv_exported.glb")
    except Exception as exc:
        print("2mv err:", repr(exc), flush=True)
        traceback.print_exc()


def run_trellis2(img_path: Path, tag: str, resolution="1024") -> None:
    print(f"=== TRELLIS.2 ({tag}, res={resolution}) ===", flush=True)
    try:
        c = Client("microsoft/TRELLIS.2", verbose=False)
        c.predict(api_name="/start_session")
        pre = c.predict(input=handle_file(str(img_path)), api_name="/preprocess_image")
        c.predict(randomize_seed=False, seed=42, api_name="/get_seed")
        pre_path = pre.get("path") if isinstance(pre, dict) else pre
        c.predict(
            image=handle_file(pre_path),
            seed=42,
            resolution=resolution,
            ss_guidance_strength=7.5,
            ss_guidance_rescale=0.7,
            ss_sampling_steps=12,
            ss_rescale_t=5.0,
            shape_slat_guidance_strength=7.5,
            shape_slat_guidance_rescale=0.5,
            shape_slat_sampling_steps=12,
            shape_slat_rescale_t=3.0,
            tex_slat_guidance_strength=1.0,
            tex_slat_guidance_rescale=0.0,
            tex_slat_sampling_steps=12,
            tex_slat_rescale_t=3.0,
            api_name="/image_to_3d",
        )
        extracted, downloaded = c.predict(
            decimation_target=300000,
            texture_size=2048,
            api_name="/extract_glb",
        )
        src = downloaded or extracted
        save_any(src, RAW_DIR / f"{tag}_trellis2.glb")
    except Exception as exc:
        print(f"TRELLIS.2 err ({tag}):", repr(exc), flush=True)
        traceback.print_exc()


def run_21(img_path: Path, tag: str) -> None:
    print(f"=== Hunyuan3D-2.1 ({tag}) ===", flush=True)
    try:
        c = Client("tencent/Hunyuan3D-2.1", verbose=False)
        res = c.predict(
            image=handle_file(str(img_path)),
            mv_image_front=None,
            mv_image_back=None,
            mv_image_left=None,
            mv_image_right=None,
            steps=35,
            guidance_scale=5.5,
            seed=1234,
            octree_resolution=448,
            check_box_rembg=True,
            num_chunks=25000,
            randomize_seed=False,
            api_name="/shape_generation",
        )
        print(f"2.1 {tag} stats:", res[2], flush=True)
        save_any(res[0], RAW_DIR / f"sukuna_21_{tag}.glb")
    except Exception as exc:
        print(f"2.1 {tag} err:", repr(exc), flush=True)
        traceback.print_exc()


if __name__ == "__main__":
    run_2mv()
    run_trellis2(REFS / "sukuna_front_sq.png", "sukuna_front", resolution="1024")
    run_21(REFS / "sukuna_front_sq.png", "front_body")
    print("ALL SUKUNA RAW 3D GENERATIONS COMPLETE.", flush=True)
