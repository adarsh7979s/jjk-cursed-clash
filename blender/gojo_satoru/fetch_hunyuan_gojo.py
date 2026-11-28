"""Download multi-view Gojo Satoru 3D meshes from Hunyuan3D-2mv and Hunyuan3D-2.1."""
import shutil
from pathlib import Path
from gradio_client import Client, handle_file

ROOT = Path(r"d:\Animations\jjk_game\blender\gojo_satoru")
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
    c = Client("tencent/Hunyuan3D-2mv", verbose=False)
    res = c.predict(
        caption="",
        image=None,
        mv_image_front=handle_file(str(REFS / "gojo_front_sq.png")),
        mv_image_back=handle_file(str(REFS / "gojo_back_sq.png")),
        mv_image_left=handle_file(str(REFS / "gojo_side_left_sq.png")),
        mv_image_right=handle_file(str(REFS / "gojo_side_right_sq.png")),
        steps=40,
        guidance_scale=6.0,
        seed=1234,
        octree_resolution=448,
        check_box_rembg=True,
        num_chunks=25000,
        randomize_seed=False,
        api_name="/shape_generation",
    )
    print("2mv res[0]:", repr(res[0])[:300], flush=True)
    print("2mv stats:", res[2], flush=True)
    save_any(res[0], RAW_DIR / "gojo_2mv_shape.glb")

    # Try /on_export_click for reduced/cleaned GLB as well
    try:
        src_path = extract_filepath(res[0])
        if src_path:
            exp = c.predict(
                file_out=handle_file(src_path),
                file_out2=handle_file(src_path),
                file_type="glb",
                reduce_face=False,
                export_texture=False,
                target_face_num=120000,
                api_name="/on_export_click",
            )
            print("2mv export:", repr(exp)[:300], flush=True)
            save_any(exp[1], RAW_DIR / "gojo_2mv_exported.glb")
    except Exception as exc:
        print("2mv export err:", repr(exc), flush=True)


def run_21(img_path: Path, tag: str) -> None:
    print(f"=== Hunyuan3D-2.1 /shape_generation ({tag}) ===", flush=True)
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
    print(f"2.1 {tag} res[0]:", repr(res[0])[:300], flush=True)
    print(f"2.1 {tag} stats:", res[2], flush=True)
    save_any(res[0], RAW_DIR / f"gojo_21_{tag}.glb")


if __name__ == "__main__":
    run_2mv()
    run_21(REFS / "gojo_front_sq.png", "front_body")
    run_21(REFS / "detail_unmasked_face_sq.png", "unmasked_head")
    print("DONE.", flush=True)
