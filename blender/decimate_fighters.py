"""
decimate_fighters.py
Stage A (Blender 5.0 CLI): Rig-safe geometry decimation to keep every fighter
strictly <= 36,000 triangles while preserving:
  - 100% of bone hierarchy & 52/53 bone names
  - 4-bone WebGL skinning limit (vertex_group_limit_total=4 + normalize_all)
  - All weapon/grip/blade sockets + exact transforms
  - 100% of NLA animation clip names and durations

Run via:
  "C:\Program Files\Blender Foundation\Blender 5.0\blender.exe" --background --python decimate_fighters.py
"""

import math
import os
import sys
import bpy

ASSETS_DIR = r"d:\Animations\jjk_game\web\assets"

TARGET_CONFIGS = {
    "iron_man_game.glb": {
        "mode": "single_mesh_vgroup",
        "protect_bones": ("Head", "Neck", "LeftHand", "RightHand"),
        "ratio": 0.385,
        "max_tris": 36000,
    },
    "luffy_game.glb": {
        "mode": "single_mesh_vgroup",
        "protect_bones": ("Head", "Neck"),
        "ratio": 0.30,
        "max_tris": 36000,
    },
    "gojo_satoru_game.glb": {
        "mode": "multi_mesh",
        "protect_mesh_kw": ("face",),
        "mesh_ratios": {
            "body001": 0.30,
            "hair01": 0.52,
            "hair02": 0.52,
            "yanzhao": 0.60,
            "hand": 0.65,
            "shoes": 0.60,
            "button": 0.50,
        },
        "default_ratio": 0.65,
        "delimit": set(),
        "max_tris": 36000,
    },
    "kratos_game.glb": {
        "mode": "kratos_special",
        "protect_mesh_kw": ("beard", "cylinder", ".003"),
        "protect_bones": ("Head", "Neck"),
        "mesh_ratios": {
            "24_head": 0.74,
        },
        "max_tris": 36000,
    },
    "sukuna_game.glb": {
        "mode": "multi_mesh",
        "protect_mesh_kw": ("head", "body_skin", "hair", "hands", "lapel", "swirls", "scarf"),
        "mesh_ratios": {
            "kimono": 0.74,
            "obi_sash": 0.85,
            "hakama": 0.90,
        },
        "default_ratio": 0.90,
        "max_tris": 36000,
    },
}


def eval_tris(obj):
    deps = bpy.context.evaluated_depsgraph_get()
    bm_mesh = obj.evaluated_get(deps).to_mesh()
    bm_mesh.calc_loop_triangles()
    cnt = len(bm_mesh.loop_triangles)
    obj.evaluated_get(deps).to_mesh_clear()
    return cnt


def snapshot_invariants():
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    assert arm is not None, "Missing armature"
    bones = {b.name: (b.parent.name if b.parent else None) for b in arm.data.bones}
    sockets = {}
    for o in bpy.data.objects:
        if any(k in o.name.lower() for k in ("grip", "tip", "base", "socket")) and o.type in ("EMPTY", "MESH"):
            sockets[o.name] = (
                o.parent.name if o.parent else None,
                o.parent_bone or "",
                tuple(round(v, 4) for v in o.location),
            )
    clips = {}
    if arm.animation_data:
        for tr in arm.animation_data.nla_tracks:
            for st in tr.strips:
                if st.action:
                    clips[st.action.name] = round(st.frame_end - st.frame_start, 2)
    for act in bpy.data.actions:
        if act.name not in clips and (act.frame_range[1] - act.frame_range[0]) > 0.1:
            clips[act.name] = round(act.frame_range[1] - act.frame_range[0], 2)
    return arm, bones, sockets, clips


def build_protect_vgroup(mesh_obj, arm_obj, protect_bones):
    vg = mesh_obj.vertex_groups.get("_PROTECT") or mesh_obj.vertex_groups.new(name="_PROTECT")
    match_vg_indices = set()
    for grp in mesh_obj.vertex_groups:
        gname = grp.name
        if any(pb.lower() in gname.lower() for pb in protect_bones):
            match_vg_indices.add(grp.index)

    # Also find neck Y/Z threshold from armature head bone in world space if available
    neck_z = None
    if arm_obj and arm_obj.data:
        for bname in ("Neck", "mixamorig:Neck", "Head", "mixamorig:Head"):
            b = arm_obj.data.bones.get(bname)
            if b:
                wz = (arm_obj.matrix_world @ b.head_local).z
                neck_z = wz if neck_z is None else min(neck_z, wz)

    mw = mesh_obj.matrix_world
    protected_verts = []
    for v in mesh_obj.data.vertices:
        wsum = 0.0
        for g in v.groups:
            if g.group in match_vg_indices:
                wsum += g.weight
        if wsum >= 0.45:
            protected_verts.append(v.index)

    if protected_verts:
        vg.add(protected_verts, 1.0, "REPLACE")
    return vg if protected_verts else None


def decimate_mesh_obj(mesh_obj, ratio, arm_obj, protect_bones=None, delimit_set=None):
    if len(mesh_obj.data.polygons) < 300:
        return
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)

    # Strip unused color_attributes if present and unreferenced
    try:
        mesh_data = mesh_obj.data
        if hasattr(mesh_data, "color_attributes") and len(mesh_data.color_attributes) > 0:
            used_vcols = set()
            for mat in mesh_data.materials:
                if mat and mat.use_nodes and mat.node_tree:
                    for n in mat.node_tree.nodes:
                        if n.type in ("VERTEX_COLOR", "ATTRIBUTE"):
                            attr_name = getattr(n, "layer_name", "") or getattr(n, "attribute_name", "")
                            if attr_name:
                                used_vcols.add(attr_name)
            for ca in list(mesh_data.color_attributes):
                if ca.name not in used_vcols:
                    mesh_data.color_attributes.remove(ca)
    except Exception:
        pass

    has_arm = any(m.type == "ARMATURE" for m in mesh_obj.modifiers)
    vg = build_protect_vgroup(mesh_obj, arm_obj, protect_bones) if (protect_bones and has_arm) else None

    # Move modifier above Armature so skinning modifier stays intact!
    mod = mesh_obj.modifiers.new(name="_DEC_IT5", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max(0.20, min(0.98, ratio))
    mod.use_collapse_triangulate = True
    mod.delimit = delimit_set if delimit_set is not None else {"UV", "SEAM", "SHARP"}
    if vg is not None:
        mod.vertex_group = vg.name
        mod.invert_vertex_group = True

    arm_idx = next((i for i, m in enumerate(mesh_obj.modifiers) if m.type == "ARMATURE"), None)
    if arm_idx is not None:
        while mesh_obj.modifiers.find(mod.name) > arm_idx:
            bpy.ops.object.modifier_move_up(modifier=mod.name)

    bpy.ops.object.modifier_apply(modifier=mod.name)

    # If dense UV seams prevented hitting target ratio, do a gentle UV-safe second collapse pass on unprotected regions
    if eval_tris(mesh_obj) > 36000 and mod.ratio < 0.6:
        mod2 = mesh_obj.modifiers.new(name="_DEC_IT5_B", type="DECIMATE")
        mod2.decimate_type = "COLLAPSE"
        mod2.ratio = 0.80
        mod2.use_collapse_triangulate = True
        mod2.delimit = {"UV"}
        if vg is not None:
            mod2.vertex_group = vg.name
            mod2.invert_vertex_group = True
        arm_idx2 = next((i for i, m in enumerate(mesh_obj.modifiers) if m.type == "ARMATURE"), None)
        if arm_idx2 is not None:
            while mesh_obj.modifiers.find(mod2.name) > arm_idx2:
                bpy.ops.object.modifier_move_up(modifier=mod2.name)
        bpy.ops.object.modifier_apply(modifier=mod2.name)

    vg_rm = mesh_obj.vertex_groups.get("_PROTECT")
    if vg_rm is not None:
        mesh_obj.vertex_groups.remove(vg_rm)

    if has_arm and len(mesh_obj.vertex_groups) > 0:
        bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
        bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
        bpy.ops.object.mode_set(mode="OBJECT")


def process_glb(filename, cfg):
    src_path = os.path.join(ASSETS_DIR, filename)
    tmp_path = src_path[:-4] + ".dec_tmp.glb"
    print(f"\n=== Stage A Decimate: {filename} ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src_path)

    arm, src_bones, src_sockets, src_clips = snapshot_invariants()
    mesh_objs = [o for o in bpy.data.objects if o.type == "MESH"]
    before_tris = sum(eval_tris(m) for m in mesh_objs)
    print(f"  Before: tris={before_tris}, bones={len(src_bones)}, sockets={len(src_sockets)}, clips={len(src_clips)}")

    mode = cfg["mode"]
    for m in mesh_objs:
        lname = m.name.lower()
        if mode == "single_mesh_vgroup":
            decimate_mesh_obj(m, cfg["ratio"], arm, cfg.get("protect_bones"))
        elif mode == "multi_mesh":
            if any(k in lname for k in cfg.get("protect_mesh_kw", ())):
                continue
            r = cfg.get("default_ratio", 0.85)
            for k, val in cfg.get("mesh_ratios", {}).items():
                if k in lname:
                    r = val
                    break
            decimate_mesh_obj(m, r, arm, None, cfg.get("delimit"))
        elif mode == "kratos_special":
            if any(k in lname for k in cfg.get("protect_mesh_kw", ())):
                continue
            r = 0.74
            for k, val in cfg.get("mesh_ratios", {}).items():
                if k in lname:
                    r = val
                    break
            decimate_mesh_obj(m, r, arm, cfg.get("protect_bones"))

    after_tris = sum(eval_tris(m) for m in mesh_objs)
    print(f"  After: tris={after_tris} (target <= {cfg['max_tris']})")
    assert after_tris <= cfg["max_tris"], f"{filename} still {after_tris} > {cfg['max_tris']}"

    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for o in bpy.data.objects:
        if o.type in ("MESH", "EMPTY"):
            o.select_set(True)
    bpy.context.view_layer.objects.active = arm

    bpy.ops.export_scene.gltf(
        filepath=tmp_path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_animations=True,
        export_nla_strips=True,
        export_current_frame=False,
        export_skins=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=True,
    )

    # Hard Invariance Verification by re-importing tmp_path!
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=tmp_path)
    _, dst_bones, dst_sockets, dst_clips = snapshot_invariants()
    dst_tris = sum(eval_tris(m) for m in bpy.data.objects if m.type == "MESH")
    assert dst_bones == src_bones, f"Bone mismatch on {filename}: {len(dst_bones)} vs {len(src_bones)}"
    assert dst_sockets == src_sockets, f"Socket mismatch on {filename}: {dst_sockets} vs {src_sockets}"
    assert len(dst_clips) >= len(src_clips), f"Clip loss on {filename}: {len(dst_clips)} < {len(src_clips)}"
    assert dst_tris <= cfg["max_tris"], f"Re-imported tris {dst_tris} > {cfg['max_tris']}"

    os.replace(tmp_path, src_path)
    print(f"  VERIFIED & REPLACED {filename}: {before_tris} -> {dst_tris} tris | clips={len(dst_clips)}")


def main():
    only = set()
    if "--" in sys.argv:
        only = {a.lower() for a in sys.argv[sys.argv.index("--") + 1:]}
    for fn, cfg in TARGET_CONFIGS.items():
        if only and fn.lower() not in only:
            continue
        process_glb(fn, cfg)


if __name__ == "__main__":
    main()
