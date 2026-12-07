"""
Batch Folder FBX/GLB/BVH Retargeter (`batch_retarget_fbx_folder.py`)
Safely retargets Mixamo / Sketchfab / Bandai Namco clips from any folder onto any
52-bone fighter GLB or Master .blend while preserving all existing actions, meshes, and textures.

Usage:
  blender --background --python batch_retarget_fbx_folder.py -- \
      --target_glb d:/Animations/jjk_game/web/assets/luffy_game.glb \
      --anim_dir d:/Animations/jjk_game/blender/shared_mocap/custom \
      [--out_glb d:/Animations/jjk_game/web/assets/luffy_game.glb] \
      [--clip Shadow_Boxing=ShadowBoxing_mixamo.fbx] [--overwrite]
"""

import argparse
import os
import re
import sys
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import retarget_mocap_to_fighter as rmf


def sanitize_clip_name(filename: str) -> str:
    stem = os.path.splitext(os.path.basename(filename))[0]
    stem = re.sub(r"_(mixamo|MIXAMO_\d+|DEFAULT_QUP|face_P_[A-Za-z0-9]+)$", "", stem)
    clean = re.sub(r"[^A-Za-z0-9_]+", "_", stem).strip("_")
    return clean or "Custom_Clip"


def collect_folder_clips(anim_dir: str, explicit_clips: list[str]):
    """Resolve either explicit OutputClip=FileMatch specs or all valid .fbx/.bvh files in anim_dir."""
    if explicit_clips:
        by_name = {}
        for root, _dirs, files in os.walk(anim_dir):
            for fn in files:
                if fn.startswith("._"):
                    continue
                ext = os.path.splitext(fn)[1].lower()
                if ext in (".fbx", ".bvh"):
                    by_name[fn.lower()] = os.path.join(root, fn)
        resolved = []
        for spec in explicit_clips:
            if "=" not in spec:
                raise ValueError(f"Expected ClipName=Filename for --clip, got: {spec}")
            out_name, match_tok = spec.split("=", 1)
            tok_low = match_tok.strip().lower()
            fp = match_tok if os.path.isfile(match_tok) else by_name.get(tok_low)
            if not fp:
                for fn_low, full in by_name.items():
                    if tok_low in fn_low:
                        fp = full
                        break
            if not fp:
                raise FileNotFoundError(f"Could not find animation matching '{match_tok}' in {anim_dir}")
            ext = os.path.splitext(fp)[1].lower()
            is_combat = any(k in out_name.lower() for k in ("punch", "kick", "slash", "box", "kata", "taunt", "roar", "strike"))
            resolved.append((out_name.strip(), fp, ext, is_combat))
        return resolved

    out = []
    for root, _dirs, files in os.walk(anim_dir):
        for fn in sorted(files):
            if fn.startswith("._"):
                continue
            ext = os.path.splitext(fn)[1].lower()
            if ext not in (".fbx", ".bvh"):
                continue
            fp = os.path.join(root, fn)
            cname = sanitize_clip_name(fn)
            is_combat = any(k in cname.lower() for k in ("punch", "kick", "slash", "box", "kata", "taunt", "roar", "strike"))
            out.append((cname, fp, ext, is_combat))
    return out


def open_target_asset(target_path: str):
    ext = os.path.splitext(target_path)[1].lower()
    if ext == ".blend":
        bpy.ops.wm.open_mainfile(filepath=target_path)
    elif ext in (".glb", ".gltf"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=target_path)
    else:
        raise ValueError(f"Unsupported target format: {target_path}")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(description="Batch Folder FBX/BVH Retargeter onto 52-Bone Fighter GLB/Blend")
    ap.add_argument("--target_asset", required=True, help="Target rigged fighter .glb or .blend path")
    ap.add_argument("--anim_dir", required=True, help="Folder of .fbx / .bvh clips")
    ap.add_argument("--out_glb", default=None, help="Output Draco GLB path (defaults to overwriting --target_asset if .glb)")
    ap.add_argument("--clip", action="append", default=[], help="Optional OutputClipName=FileName filter")
    ap.add_argument("--max_frames", type=int, default=64)
    ap.add_argument("--overwrite", action="store_true", help="Overwrite existing same-named actions on target")
    args = ap.parse_args(argv)

    open_target_asset(args.target_asset)
    dst_arm = rmf.find_target_armature()
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for m in meshes:
        for mod in m.modifiers:
            if mod.type == "ARMATURE":
                mod.use_deform_preserve_volume = True

    preserved_actions = {a.name: a for a in bpy.data.actions}
    keep_action_names = set(preserved_actions.keys())
    for act in preserved_actions.values():
        act.use_fake_user = True

    to_retarget = collect_folder_clips(args.anim_dir, args.clip)
    if not to_retarget:
        raise RuntimeError(f"No valid .fbx/.bvh clips found in {args.anim_dir}")

    print(f"\n=== Batch Retargeting onto {dst_arm.name} ({len(to_retarget)} candidates, {len(preserved_actions)} existing) ===")
    added = []
    for clip_name, fp, ext, is_combat in to_retarget:
        if clip_name in preserved_actions and not args.overwrite:
            print(f"  [SKIP existing] {clip_name}")
            continue
        before_objs = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        try:
            act, peak_fr, length = rmf.retarget_single_clip(dst_arm, clip_name, fp, ext, is_combat, args.max_frames)
            keep_action_names.add(act.name)
            added.append((clip_name, length, peak_fr))
            print(f"  + {clip_name:18s} ({length:3d}f @ 30fps, peak={peak_fr:2d}) <- {os.path.basename(fp)}")
        except Exception as exc:
            for o in list(bpy.data.objects):
                if o not in before_objs:
                    bpy.data.objects.remove(o, do_unlink=True)
            for a in list(bpy.data.actions):
                if a not in before_acts and a.name not in keep_action_names:
                    bpy.data.actions.remove(a, do_unlink=True)
            print(f"  [WARN skip] {clip_name} <- {os.path.basename(fp)}: {exc}")

    # Purge any stray imported source actions before rebuilding NLA strips
    for a in list(bpy.data.actions):
        if a.name not in keep_action_names:
            bpy.data.actions.remove(a, do_unlink=True)

    dst_arm.data.pose_position = "POSE"
    dst_arm.animation_data_create()
    while dst_arm.animation_data.nla_tracks:
        dst_arm.animation_data.nla_tracks.remove(dst_arm.animation_data.nla_tracks[0])

    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        if act.name not in keep_action_names:
            continue
        has_curves = any(len(fcs) > 0 for _coll, fcs in rmf.iter_fcurves(act))
        if not has_curves:
            continue
        act.use_fake_user = True
        tr = dst_arm.animation_data.nla_tracks.new()
        tr.name = act.name
        tr.strips.new(act.name, 1, act)

    if bpy.data.actions.get("Idle"):
        dst_arm.animation_data.action = bpy.data.actions["Idle"]
        bpy.context.scene.frame_set(1)
        bpy.context.view_layer.update()

    out_glb = args.out_glb or (args.target_asset if args.target_asset.lower().endswith(".glb") else None)
    if not out_glb:
        raise ValueError("--out_glb required when --target_asset is a .blend")

    bpy.ops.object.select_all(action="DESELECT")
    dst_arm.select_set(True)
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = dst_arm
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_animations=True,
        export_nla_strips=True,
        export_current_frame=False,
        export_draco_mesh_compression_enable=True,
    )
    print(f"EXPORTED: {out_glb} ({os.path.getsize(out_glb)} bytes) | total clips={len(dst_arm.animation_data.nla_tracks)}")


if __name__ == "__main__":
    main()
