import os
import shutil
import sys
import traceback
from gradio_client import Client, handle_file

OUT_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\ai_v2"
os.makedirs(OUT_DIR, exist_ok=True)
REFS_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\refs"


def try_trellis2(space_name, img_path, tag, resolution="1024"):
    print(f"\n=== TRELLIS.2 ({space_name}, {tag}, res={resolution}) ===", flush=True)
    try:
        client = Client(space_name)
        client.predict(api_name="/start_session")
        pre = client.predict(input=handle_file(img_path), api_name="/preprocess_image")
        print(f"Preprocess OK: {pre}", flush=True)
        seed = client.predict(randomize_seed=False, seed=42, api_name="/get_seed")
        print(f"Seed: {seed}", flush=True)
        pre_path = pre.get("path") if isinstance(pre, dict) else pre
        prev = client.predict(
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
        print("image_to_3d OK (preview length =", len(str(prev)), ")", flush=True)
        extracted, downloaded = client.predict(
            decimation_target=300000,
            texture_size=2048,
            api_name="/extract_glb",
        )
        print("extract_glb OK:", extracted, downloaded, flush=True)
        src = downloaded or extracted
        if isinstance(src, dict):
            src = src.get("path") or src.get("url")
        if src and os.path.isfile(src):
            dst = os.path.join(OUT_DIR, f"{tag}_trellis2.glb")
            shutil.copy2(src, dst)
            print(f"SAVED {dst} ({os.path.getsize(dst)} bytes)", flush=True)
            return True
    except Exception as e:
        print(f"TRELLIS.2 ERROR ({space_name}, {tag}): {e}", flush=True)
        traceback.print_exc()
    return False


def try_hunyuan3d2():
    print("\n=== tencent/Hunyuan3D-2 /generation_all ===", flush=True)
    try:
        client = Client("tencent/Hunyuan3D-2")
        res = client.predict(
            caption=None,
            image=handle_file(os.path.join(REFS_DIR, "gojo_front_sq.png")),
            mv_image_front=handle_file(os.path.join(REFS_DIR, "gojo_front_sq.png")),
            mv_image_back=handle_file(os.path.join(REFS_DIR, "gojo_back_sq.png")),
            mv_image_left=handle_file(os.path.join(REFS_DIR, "gojo_side_left_sq.png")),
            mv_image_right=handle_file(os.path.join(REFS_DIR, "gojo_side_right_sq.png")),
            steps=40,
            guidance_scale=6.0,
            seed=42,
            octree_resolution=320,
            check_box_rembg=True,
            num_chunks=8000,
            randomize_seed=False,
            api_name="/generation_all",
        )
        print("Hunyuan3D-2 result:", res[2] if len(res) > 2 else res, res[3] if len(res) > 3 else "", flush=True)
        for idx, item in enumerate(res[:2]):
            if item and isinstance(item, str) and os.path.isfile(item):
                dst = os.path.join(OUT_DIR, f"gojo_hunyuan3d2_{idx}.glb")
                shutil.copy2(item, dst)
                print(f"SAVED {dst} ({os.path.getsize(dst)} bytes)", flush=True)
    except Exception as e:
        print(f"Hunyuan3D-2 ERROR: {e}", flush=True)
        traceback.print_exc()


if __name__ == "__main__":
    ok = try_trellis2("microsoft/TRELLIS.2", os.path.join(REFS_DIR, "gojo_front_sq.png"), "gojo_front", resolution="1024")
    if not ok:
        ok = try_trellis2("cpuai/TRELLIS-2", os.path.join(REFS_DIR, "gojo_front_sq.png"), "gojo_front_cpuai", resolution="1024")
    try_trellis2("microsoft/TRELLIS.2", os.path.join(REFS_DIR, "detail_unmasked_face_sq.png"), "gojo_face_unmasked", resolution="1024")
    try_hunyuan3d2()
