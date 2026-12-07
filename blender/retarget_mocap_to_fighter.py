"""Universal 52-Bone Mocap Retargeter CLI (`retarget_mocap_to_fighter.py`).
Supports Bandai Namco Research Motiondataset BVH, Mixamo FBX, and CMU/KinemIQ BVH.

Usage:
  blender --background --python retarget_mocap_to_fighter.py -- \
      --fighter_blend path/to/Fighter_Master.blend \
      --anim_dir path/to/shared_mocap \
      [--out_glb path/to/out.glb] [--qa_dir path/to/qa] [--qa_prefix luffy] [--all]
"""

import argparse
import math
import os
import re
import sys
import bpy
from mathutils import Matrix, Vector

TARGET_ARMATURE_HINT = ("Hips", "Spine", "Chest", "Head", "LeftUpperArm", "RightUpperLeg")

# Canonical bone-name map supporting Mixamo, Bandai Namco BVH, and CMU/KinemIQ BVH -> 52-bone target rig
BONE_SYNONYMS = {
    "Hips": ["Hips", "hips", "Hip", "hip", "mixamorig:Hips", "mixamorig:Hip", "pelvis", "Pelvis", "root_hips", "Bip01 Pelvis", "Root"],
    "Spine": ["Spine", "spine", "LowerBack", "lowerback", "mixamorig:Spine", "Bip01 Spine"],
    "Spine1": ["Spine1", "spine1", "Spine2_mid", "mixamorig:Spine1", "Bip01 Spine1"],
    "Chest": ["Chest", "chest", "UpperBody", "Spine2", "UpperChest", "mixamorig:Spine2", "Bip01 Spine2", "thorax"],
    "Neck": ["Neck", "neck", "Neck1", "mixamorig:Neck", "Bip01 Neck"],
    "Head": ["Head", "head", "mixamorig:Head", "Bip01 Head"],

    "LeftShoulder": ["LeftShoulder", "Shoulder_L", "L_Shoulder", "clavicle_L", "Clavicle_L", "lCollar", "mixamorig:LeftShoulder", "LeftCollar"],
    "LeftUpperArm": ["LeftUpperArm", "UpperArm_L", "L_UpperArm", "LeftArm", "lShldr", "mixamorig:LeftArm", "upper_arm.L"],
    "LeftLowerArm": ["LeftLowerArm", "LowerArm_L", "L_LowerArm", "LeftForeArm", "lForeArm", "mixamorig:LeftForeArm", "forearm.L"],
    "LeftHand": ["LeftHand", "Hand_L", "L_Hand", "lHand", "mixamorig:LeftHand", "hand.L"],

    "RightShoulder": ["RightShoulder", "Shoulder_R", "R_Shoulder", "clavicle_R", "Clavicle_R", "rCollar", "mixamorig:RightShoulder", "RightCollar"],
    "RightUpperArm": ["RightUpperArm", "UpperArm_R", "R_UpperArm", "RightArm", "rShldr", "mixamorig:RightArm", "upper_arm.R"],
    "RightLowerArm": ["RightLowerArm", "LowerArm_R", "R_LowerArm", "RightForeArm", "rForeArm", "mixamorig:RightForeArm", "forearm.R"],
    "RightHand": ["RightHand", "Hand_R", "R_Hand", "rHand", "mixamorig:RightHand", "hand.R"],

    "LeftUpperLeg": ["LeftUpperLeg", "UpperLeg_L", "L_UpperLeg", "LeftUpLeg", "lThigh", "mixamorig:LeftUpLeg", "thigh.L"],
    "LeftLowerLeg": ["LeftLowerLeg", "LowerLeg_L", "L_LowerLeg", "LeftLeg", "lShin", "mixamorig:LeftLeg", "shin.L"],
    "LeftFoot": ["LeftFoot", "Foot_L", "L_Foot", "lFoot", "mixamorig:LeftFoot", "foot.L"],
    "LeftToes": ["LeftToes", "Toes_L", "L_Toes", "LeftToeBase", "lToe", "mixamorig:LeftToeBase", "toe.L"],

    "RightUpperLeg": ["RightUpperLeg", "UpperLeg_R", "R_UpperLeg", "RightUpLeg", "rThigh", "mixamorig:RightUpLeg", "thigh.R"],
    "RightLowerLeg": ["RightLowerLeg", "LowerLeg_R", "R_LowerLeg", "RightLeg", "rShin", "mixamorig:RightLeg", "shin.R"],
    "RightFoot": ["RightFoot", "Foot_R", "R_Foot", "rFoot", "mixamorig:RightFoot", "foot.R"],
    "RightToes": ["RightToes", "Toes_R", "R_Toes", "RightToeBase", "rToe", "mixamorig:RightToeBase", "toe.R"],
}

for side in ("Left", "Right"):
    for sf, df in [("Thumb", "Thumb"), ("Index", "Index"), ("Middle", "Middle"), ("Ring", "Ring"), ("Pinky", "Little")]:
        BONE_SYNONYMS[f"{side}{df}Proximal"] = [f"mixamorig:{side}Hand{sf}1", f"{side}Hand{sf}1"]
        BONE_SYNONYMS[f"{side}{df}Intermediate"] = [f"mixamorig:{side}Hand{sf}2", f"{side}Hand{sf}2"]
        BONE_SYNONYMS[f"{side}{df}Distal"] = [f"mixamorig:{side}Hand{sf}3", f"{side}Hand{sf}3"]

IN_PLACE_CLIPS = {"idle", "walk", "run", "jump", "guard", "idle_combat"}

MIXAMO_FALLBACK_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98\anims"


def normalize_bone_key(name: str) -> str:
    n = name.split(":")[-1].split("|")[-1]
    return re.sub(r"[^a-z0-9]", "", n.lower())


def map_source_bones(src_arm, dst_arm):
    """Map source armature bones to target 52-bone armature using exact & normalized multi-convention lookups."""
    src_by_exact = {b.name: b.name for b in src_arm.data.bones}
    src_by_norm = {normalize_bone_key(b.name): b.name for b in src_arm.data.bones}

    mapping = {}
    for dst_name, cands in BONE_SYNONYMS.items():
        if not dst_arm.data.bones.get(dst_name):
            continue
        found = None
        for c in cands:
            if c in src_by_exact:
                found = src_by_exact[c]
                break
        if not found:
            for c in cands:
                nc = normalize_bone_key(c)
                if nc in src_by_norm:
                    found = src_by_norm[nc]
                    break
        if found:
            mapping[dst_name] = found
    return mapping


def collect_anim_files(anim_dir: str, include_all: bool = False):
    """Collect curated Bandai Namco BVH, Mixamo FBX, and custom animation files with clean output clip names."""
    clips = []  # list of (clip_name, filepath, kind, trim_combat)

    def register_custom_file(fp: str):
        stem = os.path.splitext(os.path.basename(fp))[0]
        clean = re.sub(r"[^A-Za-z0-9_]+", "_", stem).strip("_")
        low = clean.lower()
        is_combat = any(k in low for k in ("punch", "kick", "slash", "atk", "strike", "combo"))
        clips.append((clean, fp, os.path.splitext(fp)[1].lower(), is_combat))

    # Walk anim_dir
    bandai_hits = {}
    mixamo_hits = {}
    custom_hits = []

    for root, _dirs, files in os.walk(anim_dir):
        for fn in sorted(files):
            ext = os.path.splitext(fn)[1].lower()
            if ext not in (".bvh", ".fbx"):
                continue
            fp = os.path.join(root, fn)
            low = fn.lower()
            if "dataset-1_" in low or "dataset-2_" in low:
                # Bandai Namco BVH naming: dataset-1_<action>_<style>_<idx>.bvh
                if not include_all:
                    if "_normal_" not in low:
                        continue
                    if "dataset-1_punch_normal_001" in low and "Punch_Jab" not in bandai_hits:
                        bandai_hits["Punch_Jab"] = (fp, True)
                    elif "dataset-1_punch_normal_002" in low and "Punch_Cross" not in bandai_hits:
                        bandai_hits["Punch_Cross"] = (fp, True)
                    elif "dataset-1_kick_normal_001" in low and "Kick_Roundhouse" not in bandai_hits:
                        bandai_hits["Kick_Roundhouse"] = (fp, True)
                    elif "dataset-1_slash_normal_001" in low and "Slash_Combo" not in bandai_hits:
                        bandai_hits["Slash_Combo"] = (fp, True)
                    elif "dataset-1_dash_normal_001" in low and "Dash" not in bandai_hits:
                        bandai_hits["Dash"] = (fp, True)
                    elif "dataset-1_run_normal_001" in low and "Run" not in bandai_hits:
                        bandai_hits["Run"] = (fp, False)
                    elif "dataset-1_walk_normal_001" in low and "Walk" not in bandai_hits:
                        bandai_hits["Walk"] = (fp, False)
                else:
                    register_custom_file(fp)
            elif fn in ("Idle.fbx", "Walking.fbx", "Running.fbx", "Jump.fbx"):
                nm_map = {"Idle.fbx": "Idle", "Walking.fbx": "Walk", "Running.fbx": "Run", "Jump.fbx": "Jump"}
                mixamo_hits[nm_map[fn]] = (fp, False)
            else:
                custom_hits.append(fp)

    # Also auto-include Mixamo Idle/Jump if scanning shared_mocap and no Idle/Jump found yet
    if os.path.isdir(MIXAMO_FALLBACK_DIR):
        for fn, nm in [("Idle.fbx", "Idle"), ("Jump.fbx", "Jump")]:
            fp = os.path.join(MIXAMO_FALLBACK_DIR, fn)
            if os.path.exists(fp) and nm not in mixamo_hits and nm not in bandai_hits:
                mixamo_hits[nm] = (fp, False)

    for nm, (fp, is_c) in sorted(mixamo_hits.items()):
        clips.append((nm, fp, ".fbx", is_c))
    # Bandai Namco combat clips override any same-named Mixamo if needed cleanly; keep Mixamo Walk/Run + Bandai Punch/Kick/Slash/Dash
    for nm, (fp, is_c) in sorted(bandai_hits.items()):
        if any(c[0] == nm for c in clips):
            clips = [c for c in clips if c[0] != nm]
        clips.append((nm, fp, ".bvh", is_c))
    for fp in custom_hits:
        register_custom_file(fp)

    return clips


def find_target_armature():
    for o in bpy.data.objects:
        if o.type == "ARMATURE" and all(o.data.bones.get(h) for h in TARGET_ARMATURE_HINT):
            return o
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if not arms:
        raise RuntimeError("No target armature found in fighter blend!")
    return max(arms, key=lambda a: len(a.data.bones))


def iter_fcurves(act):
    if hasattr(act, "layers") and act.layers:
        for layer in act.layers:
            for strip in layer.strips:
                for cb in strip.channelbags:
                    yield cb.fcurves, list(cb.fcurves)
    elif hasattr(act, "fcurves"):
        yield act.fcurves, list(act.fcurves)


def strip_illegal_fcurves(act, keep_root_bone="Hips"):
    """Delete ALL location & scale F-Curves on non-root bones."""
    root_tok = f'pose.bones["{keep_root_bone}"]'
    for coll, fcs in iter_fcurves(act):
        for fc in fcs:
            dp = fc.data_path
            if dp.endswith(".scale"):
                coll.remove(fc)
            elif dp.endswith(".location") and root_tok not in dp:
                coll.remove(fc)


def lock_hips_horizontal_drift(arm, act, clip_name: str, f0: int, f1: int):
    """For in-place locomotion clips (Idle, Walk, Run), lock Hips horizontal X/Y drift cleanly while preserving vertical bounce."""
    if clip_name.lower() not in IN_PLACE_CLIPS:
        return
    hips_pb = arm.pose.bones.get("Hips")
    if not hips_pb:
        return
    arm.animation_data_create()
    arm.animation_data.action = act

    # Sample vertical offsets cleanly while resetting horizontal drift in world X/Y to rest center
    rest_head = (arm.matrix_world @ hips_pb.bone.head_local).copy()
    inv_hips = hips_pb.bone.matrix_local.to_3x3().inverted()
    arm_world_inv = arm.matrix_world.inverted()

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for fr in range(f0, f1 + 1):
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        cur_w = arm.matrix_world @ hips_pb.matrix.translation
        dz = cur_w.z - rest_head.z
        hips_pb.location = inv_hips @ (arm_world_inv.to_3x3() @ Vector((0.0, 0.0, dz)))
        hips_pb.keyframe_insert(data_path="location", frame=fr)
    bpy.ops.object.mode_set(mode="OBJECT")


def detect_combat_window(src_arm, src_map, f0: int, f1: int, clip_name: str):
    """Detect peak strike frame (and trim long capture leads cleanly for snappy fighting-game timing)."""
    key_bones = [src_map[k] for k in ("LeftHand", "RightHand", "LeftFoot", "RightFoot", "Chest") if k in src_map]
    if f1 - f0 <= 45 or not key_bones:
        return f0, f1, int((f0 + f1) * 0.5)

    low = clip_name.lower()
    is_kick = "kick" in low
    is_slash = "slash" in low

    prev = {}
    scores = []
    for fr in range(f0, f1 + 1):
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        pts = {bn: (src_arm.matrix_world @ src_arm.pose.bones[bn].head).copy() for bn in key_bones}
        if prev:
            hand_sp = max(
                ((pts[src_map[k]] - prev[src_map[k]]).length for k in ("LeftHand", "RightHand") if k in src_map),
                default=0.0,
            )
            foot_sp = max(
                ((pts[src_map[k]] - prev[src_map[k]]).length for k in ("LeftFoot", "RightFoot") if k in src_map),
                default=0.0,
            )
            foot_z = max(
                (pts[src_map[k]].z for k in ("LeftFoot", "RightFoot") if k in src_map),
                default=0.0,
            )
            chest = pts.get(src_map.get("Chest", ""), Vector((0, 0, 1)))
            hand_reach = max(
                (-(pts[src_map[k]].y - chest.y) for k in ("LeftHand", "RightHand") if k in src_map),
                default=0.0,
            )
            if is_kick:
                score = foot_z * 2.0 + foot_sp * 4.0
            elif is_slash:
                score = hand_sp * 6.0 + hand_reach * 1.5
            else:
                score = hand_sp * 4.5 + hand_reach * 2.5
            scores.append((fr, score))
        prev = pts

    if not scores:
        return f0, f1, int((f0 + f1) * 0.5)

    peak_fr = max(scores, key=lambda x: x[1])[0]
    win_start = max(f0, peak_fr - 15)
    win_end = min(f1, peak_fr + 15)
    return win_start, win_end, peak_fr


def find_anatomical_ray(arm, pb, is_rest: bool, src_map_inv: dict):
    """Determine anatomical bone ray direction (+X/+Y/-Z etc.) robustly for arbitrary BVH/FBX conventions."""
    bname = pb.name
    dst_name = src_map_inv.get(bname, "")

    def pos_of(pbone):
        if is_rest:
            return (arm.matrix_world @ pbone.bone.head_local).copy()
        return (arm.matrix_world @ pbone.head).copy()

    def tail_of(pbone):
        if is_rest:
            return (arm.matrix_world @ pbone.bone.tail_local).copy()
        return (arm.matrix_world @ pbone.tail).copy()

    h = pos_of(pb)
    # Prefer vector to first logical child bone (accurate even when BVH rest lengths differ from pose offsets)
    preferred_child_dst = {
        "Hips": "Spine", "Spine": "Spine1" if "Spine1" in src_map_inv.values() else "Chest",
        "Spine1": "Chest", "Chest": "Neck", "Neck": "Head",
        "LeftShoulder": "LeftUpperArm", "LeftUpperArm": "LeftLowerArm", "LeftLowerArm": "LeftHand",
        "RightShoulder": "RightUpperArm", "RightUpperArm": "RightLowerArm", "RightLowerArm": "RightHand",
        "LeftUpperLeg": "LeftLowerLeg", "LeftLowerLeg": "LeftFoot", "LeftFoot": "LeftToes",
        "RightUpperLeg": "RightLowerLeg", "RightLowerLeg": "RightFoot", "RightFoot": "RightToes",
    }
    tgt_child_dst = preferred_child_dst.get(dst_name)
    if tgt_child_dst:
        for ch in pb.children:
            if src_map_inv.get(ch.name) == tgt_child_dst:
                v = pos_of(ch) - h
                if v.length > 1e-4:
                    return v.normalized()
    if pb.children:
        v = pos_of(pb.children[0]) - h
        if v.length > 1e-4:
            return v.normalized()

    vt = tail_of(pb) - h
    if vt.length > 1e-4 and dst_name not in ("Toes_L", "Toes_R", "LeftToes", "RightToes"):
        return vt.normalized()
    return None


def retarget_single_clip(dst_arm, clip_name: str, anim_path: str, ext: str, trim_combat: bool, max_frames: int):
    bpy.context.scene.render.fps = 30

    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)

    if ext == ".bvh":
        bpy.ops.import_anim.bvh(
            filepath=anim_path,
            global_scale=0.01,
            use_fps_scale=True,
            update_scene_fps=False,
        )
    else:
        bpy.ops.import_scene.fbx(filepath=anim_path)

    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    new_acts = [a for a in bpy.data.actions if a not in before_acts]
    src_arm = next((o for o in new_objs if o.type == "ARMATURE"), None)
    if not src_arm:
        for o in new_objs:
            bpy.data.objects.remove(o, do_unlink=True)
        raise RuntimeError(f"No armature found in mocap file: {anim_path}")

    # Select main action on src_arm (prefer longest non-empty clip in new_acts so Mixamo Take001 2f stub is skipped!)
    if new_acts:
        src_act = max(new_acts, key=lambda a: a.frame_range[1] - a.frame_range[0])
    else:
        src_act = src_arm.animation_data.action if src_arm.animation_data else None
    if not src_act:
        raise RuntimeError(f"No action found in mocap file: {anim_path}")
    src_arm.animation_data_create()
    src_arm.animation_data.action = src_act

    src_map = map_source_bones(src_arm, dst_arm)  # dst_name -> src_name
    if "Hips" not in src_map or "LeftUpperArm" not in src_map:
        raise RuntimeError(f"Insufficient mapped bones for {anim_path}: mapped={list(src_map.keys())}")
    src_map_inv = {v: k for k, v in src_map.items()}

    f_raw0, f_raw1 = int(round(src_act.frame_range[0])), int(round(src_act.frame_range[1]))

    # Clear target pose cleanly to REST before computing alignment
    dst_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dst_rest_world = {b.name: (dst_arm.matrix_world @ b.matrix_local).to_3x3().normalized() for b in dst_arm.data.bones}
    dst_rest_dir = {
        b.name: ((dst_arm.matrix_world @ b.tail_local) - (dst_arm.matrix_world @ b.head_local)).normalized()
        for b in dst_arm.data.bones
    }
    dst_hips_z = (dst_arm.matrix_world @ dst_arm.data.bones["Hips"].head_local).z
    dst_hips_pos = (dst_arm.matrix_world @ dst_arm.data.bones["Hips"].head_local).copy()

    # Check if src_arm REST pose is already upright (e.g. Mixamo T-pose FBX) vs sideways BVH (Bandai Namco BVH)
    src_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    s_head_r = (src_arm.matrix_world @ src_arm.data.bones[src_map["Head"]].head_local).z
    s_hips_r = (src_arm.matrix_world @ src_arm.data.bones[src_map["Hips"]].head_local).z
    s_foot_r = (src_arm.matrix_world @ src_arm.data.bones[src_map["LeftFoot"]].head_local).z
    use_rest_as_ref = (s_head_r > s_hips_r + 0.30) and (s_foot_r < s_hips_r - 0.50)

    # Determine bake frame range (automatically trimming Bandai Namco strikes cleanly around peak impact)
    if trim_combat:
        src_arm.data.pose_position = "POSE"
        f_start, f_end, peak_abs = detect_combat_window(src_arm, src_map, f_raw0, f_raw1, clip_name)
    else:
        stride = 3 if (f_raw1 - f_raw0) > 120 else 1
        f_start = f_raw0
        f_end = min(f_raw1, f_raw0 + (max_frames * stride) - 1)
        peak_abs = int((f_start + f_end) * 0.5)

    # Choose reference pose frame f_ref for measuring upright facing, hip scale, & anatomical Helper alignment
    f_ref = f_start
    src_arm.data.pose_position = "REST" if use_rest_as_ref else "POSE"
    if not use_rest_as_ref:
        bpy.context.scene.frame_set(f_ref)
    bpy.context.view_layer.update()

    def get_bone_head_w(sbone_name: str):
        if use_rest_as_ref:
            return (src_arm.matrix_world @ src_arm.data.bones[sbone_name].head_local).copy()
        return (src_arm.matrix_world @ src_arm.pose.bones[sbone_name].head).copy()

    def get_bone_mat_w(sbone_name: str):
        if use_rest_as_ref:
            return (src_arm.matrix_world @ src_arm.data.bones[sbone_name].matrix_local).to_3x3().normalized()
        return (src_arm.matrix_world @ src_arm.pose.bones[sbone_name].matrix).to_3x3().normalized()

    # Align source facing forward (-Y in Blender = +Z in Three.js) & scale by target-to-source hip height ratio
    lua_p = get_bone_head_w(src_map.get("LeftUpperLeg", src_map["LeftUpperArm"]))
    rua_p = get_bone_head_w(src_map.get("RightUpperLeg", src_map["RightUpperArm"]))
    lr_vec = Vector((lua_p.x - rua_p.x, lua_p.y - rua_p.y, 0.0))
    if lr_vec.length > 0.03:
        fwd_src = lr_vec.normalized().cross(Vector((0.0, 0.0, 1.0))).normalized()
        yaw_fix = fwd_src.rotation_difference(Vector((0.0, -1.0, 0.0)))
        src_arm.rotation_mode = "QUATERNION"
        src_arm.rotation_quaternion = yaw_fix @ src_arm.rotation_quaternion
        bpy.context.view_layer.update()

    src_hips_pos_w = get_bone_head_w(src_map["Hips"])
    src_foot_z_w = min(get_bone_head_w(src_map["LeftFoot"]).z, get_bone_head_w(src_map["RightFoot"]).z)
    src_hips_height = max(0.25, src_hips_pos_w.z - max(0.0, src_foot_z_w - 0.07))
    hip_scale = dst_hips_z / src_hips_height
    src_arm.scale = (src_arm.scale.x * hip_scale, src_arm.scale.y * hip_scale, src_arm.scale.z * hip_scale)
    bpy.context.view_layer.update()

    # Center source Hips X/Y/Z cleanly to match target rest Hips at f_ref
    src_hips_after = get_bone_head_w(src_map["Hips"])
    src_arm.location += Vector((dst_hips_pos.x - src_hips_after.x, dst_hips_pos.y - src_hips_after.y, dst_hips_z - src_hips_after.z))
    bpy.context.view_layer.update()

    # Compute target-aligned world rotation at f_ref and create rigidly attached Helper_{D} bones inside src_arm
    lsh_p = get_bone_head_w(src_map.get("LeftUpperArm", src_map["LeftUpperLeg"]))
    rsh_p = get_bone_head_w(src_map.get("RightUpperArm", src_map["RightUpperLeg"]))
    torso_lr = (lsh_p - rsh_p).normalized() if (lsh_p - rsh_p).length > 0.05 else Vector((1.0, 0.0, 0.0))
    pelvis_lr = (get_bone_head_w(src_map["LeftUpperLeg"]) - get_bone_head_w(src_map["RightUpperLeg"])).normalized()

    M_helper_rest_world = {}
    M_D_target_at_ref_map = {}
    src_arm_rot_inv = src_arm.matrix_world.to_3x3().normalized().inverted()

    # Pre-read src_arm REST matrices BEFORE entering Edit mode
    src_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    src_rest_world = {b.name: (src_arm.matrix_world @ b.matrix_local).to_3x3().normalized() for b in src_arm.data.bones}

    # Re-enter ref state to compute exact pose world transforms M_S_world(f_ref) & M_D_target_at_ref
    src_arm.data.pose_position = "REST" if use_rest_as_ref else "POSE"
    if not use_rest_as_ref:
        bpy.context.scene.frame_set(f_ref)
    bpy.context.view_layer.update()

    for dst_name, src_name in src_map.items():
        pb_s = src_arm.pose.bones[src_name]
        m_s_ref = get_bone_mat_w(src_name)
        ray_s = find_anatomical_ray(src_arm, pb_s, use_rest_as_ref, src_map_inv)

        if ray_s and ray_s.length > 1e-4:
            q_swing = dst_rest_dir[dst_name].rotation_difference(ray_s)
            m_d_ref = q_swing.to_matrix() @ dst_rest_world[dst_name]
        else:
            m_d_ref = dst_rest_world[dst_name].copy()

        # Lock torso/pelvis/neck roll strictly to character lateral +X axis at f_ref so chest never starts twisted
        if dst_name in ("Hips", "Spine", "Spine1", "Chest", "Neck", "Head"):
            lr_goal = pelvis_lr if dst_name == "Hips" else torso_lr
            y_ax = (m_d_ref @ Vector((0, 1, 0))).normalized()
            x_cur = (m_d_ref @ Vector((1, 0, 0))).normalized()
            x_perp = x_cur - y_ax * x_cur.dot(y_ax)
            g_perp = lr_goal - y_ax * lr_goal.dot(y_ax)
            if x_perp.length > 0.1 and g_perp.length > 0.1:
                q_tw = x_perp.normalized().rotation_difference(g_perp.normalized())
                m_d_ref = q_tw.to_matrix() @ m_d_ref

        # For Hands/Toes without distinct ray, match parent forearm/foot orientation delta cleanly
        if ray_s is None and dst_name in ("LeftToes", "RightToes"):
            m_d_ref = dst_rest_world[dst_name].copy()

        M_D_target_at_ref_map[dst_name] = m_d_ref
        # Fixed local offset inside S so Helper_{D}(t) = M_S(t) @ M_S(f_ref)^-1 @ m_d_ref
        q_off = m_s_ref.inverted() @ m_d_ref
        M_helper_rest_world[dst_name] = (src_name, src_rest_world[src_name] @ q_off)

    # Create Helper_{D} bones in src_arm Edit Mode
    bpy.ops.object.select_all(action="DESELECT")
    src_arm.select_set(True)
    bpy.context.view_layer.objects.active = src_arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb_s = src_arm.data.edit_bones
    for dst_name, (src_name, m_hw) in M_helper_rest_world.items():
        par_eb = eb_s[src_name]
        hb = eb_s.new(f"Helper_{dst_name}")
        hb.use_deform = False
        hb.parent = par_eb
        m_local = src_arm_rot_inv @ m_hw
        y_loc = (m_local @ Vector((0, 1, 0))).normalized()
        z_loc = (m_local @ Vector((0, 0, 1))).normalized()
        hb.head = par_eb.head.copy()
        hb.tail = hb.head + y_loc * max(0.05, par_eb.length * 0.5)
        hb.align_roll(z_loc)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Self-verify Helper alignment at f_ref (< 1.5 deg error)
    src_arm.data.pose_position = "REST" if use_rest_as_ref else "POSE"
    if not use_rest_as_ref:
        bpy.context.scene.frame_set(f_ref)
    bpy.context.view_layer.update()
    for dst_name in ("Hips", "Chest", "LeftUpperArm", "RightUpperArm"):
        if dst_name in M_helper_rest_world:
            h_pb = src_arm.pose.bones[f"Helper_{dst_name}"]
            m_eval = (src_arm.matrix_world @ h_pb.matrix).to_3x3().normalized()
            ang = (m_eval.inverted() @ M_D_target_at_ref_map[dst_name]).to_quaternion().angle
            assert ang < 0.03, f"Helper_{dst_name} alignment error={ang:.4f} rad on {clip_name}"

    # Switch src_arm to POSE mode for baking & attach world-space COPY_ROTATION + scaled COPY_LOCATION constraints onto dst_arm
    src_arm.data.pose_position = "POSE"
    dst_arm.data.pose_position = "POSE"
    dst_arm.animation_data_create()

    for pb in dst_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Matrix.Identity(3).to_quaternion()
        pb.location = Vector((0, 0, 0))
        pb.scale = Vector((1, 1, 1))
        for c in list(pb.constraints):
            pb.constraints.remove(c)

    for dst_name, src_name in src_map.items():
        pb_d = dst_arm.pose.bones[dst_name]
        c_rot = pb_d.constraints.new("COPY_ROTATION")
        c_rot.target = src_arm
        c_rot.subtarget = f"Helper_{dst_name}"
        c_rot.target_space = "WORLD"
        c_rot.owner_space = "WORLD"
        c_rot.mix_mode = "REPLACE"
        if dst_name == "Hips":
            c_loc = pb_d.constraints.new("COPY_LOCATION")
            c_loc.target = src_arm
            c_loc.subtarget = src_name
            c_loc.target_space = "WORLD"
            c_loc.owner_space = "WORLD"

    # Smoothly split Spine1 if source rig omitted Spine1 (e.g. Bandai Namco Hips->Spine->Chest)
    if "Spine1" not in src_map and dst_arm.pose.bones.get("Spine1") and "Chest" in src_map:
        pb_s1 = dst_arm.pose.bones["Spine1"]
        c_s1 = pb_s1.constraints.new("COPY_ROTATION")
        c_s1.target = src_arm
        c_s1.subtarget = "Helper_Chest"
        c_s1.target_space = "WORLD"
        c_s1.owner_space = "WORLD"
        c_s1.influence = 0.45

    # Bake visually onto dst_arm using bpy.ops.nla.bake
    if bpy.data.actions.get(clip_name):
        bpy.data.actions.remove(bpy.data.actions[clip_name])
    act = bpy.data.actions.new(clip_name)
    act.use_fake_user = True
    dst_arm.animation_data.action = act

    bpy.ops.object.select_all(action="DESELECT")
    dst_arm.select_set(True)
    bpy.context.view_layer.objects.active = dst_arm
    bpy.ops.nla.bake(
        frame_start=f_start,
        frame_end=f_end,
        step=1,
        only_selected=False,
        visual_keying=True,
        clear_constraints=True,
        use_current_action=True,
        bake_types={"POSE"},
    )

    # Shift baked action cleanly to start at frame 1 so Three.js clips begin immediately
    shift = 1 - f_start
    if shift != 0:
        for _coll, fcs in iter_fcurves(act):
            for fc in fcs:
                for kp in fc.keyframe_points:
                    kp.co.x += shift
                    kp.handle_left.x += shift
                    kp.handle_right.x += shift
    f_baked_len = (f_end - f_start) + 1
    peak_local = max(1, min(f_baked_len, (peak_abs - f_start) + 1))

    # Strict F-Curve Hygiene: remove non-root location & all scale curves, and lock horizontal X/Y drift on in-place locomotion
    strip_illegal_fcurves(act, keep_root_bone="Hips")
    lock_hips_horizontal_drift(dst_arm, act, clip_name, 1, f_baked_len)

    # Remove temporary imported objects and actions cleanly
    for o in new_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    for a in new_acts:
        if a.name in bpy.data.actions and a != act:
            bpy.data.actions.remove(a, do_unlink=True)

    return act, peak_local, f_baked_len


def render_qa_shots(arm, shots, qa_dir: str, prefix: str):
    if not shots:
        return
    os.makedirs(qa_dir, exist_ok=True)
    world = bpy.data.worlds.new("MocapQA_W")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.16, 0.22, 1.0)
    center = Vector((0, 0, 0.92))
    lights = []
    for name, loc, e in [("MQ_Key", (3.0, -3.5, 4.0), 4.0), ("MQ_Fill", (-3.0, -2.5, 2.0), 2.5)]:
        ld = bpy.data.lights.new(name, "SUN")
        ld.energy = e
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (center - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        lights.append(lo)

    cam = bpy.data.objects.new("MQ_Cam", bpy.data.cameras.new("MQ_Cam"))
    bpy.context.collection.objects.link(cam)
    cam.location = Vector((0.85, -3.0, 1.15))
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 512
    sc.render.resolution_y = 512

    for label, act, fr in shots:
        arm.animation_data.action = act
        sc.frame_set(fr)
        bpy.context.view_layer.update()
        # Keep camera aimed horizontally at pelvis/torso so lunges never leave frame
        hips_pb = arm.pose.bones.get("Hips")
        tgt = (arm.matrix_world @ hips_pb.head) if hips_pb else center
        cam.location = Vector((tgt.x + 0.85, tgt.y - 3.0, 1.15))
        cam.rotation_euler = (Vector((tgt.x, tgt.y, 0.95)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(qa_dir, f"{prefix}_mocap_{label}.png")
        bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam, do_unlink=True)
    for lo in lights:
        bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.worlds.remove(world)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser(description="Universal 52-Bone Mocap Retargeter")
    ap.add_argument("--fighter_blend", required=True, help="Target rigged fighter .blend path")
    ap.add_argument("--anim_dir", required=True, help="Directory of .bvh / .fbx mocap clips")
    ap.add_argument("--out_glb", default=None, help="Output Draco GLB path")
    ap.add_argument("--qa_dir", default=r"d:\Animations\jjk_game\blender\imported_raw\qa_tuned", help="Output QA render dir")
    ap.add_argument("--qa_prefix", default=None, help="Prefix for QA PNGs")
    ap.add_argument("--max_frames", type=int, default=60, help="Max locomotion frames per clip")
    ap.add_argument("--all", action="store_true", help="Import all BVHs instead of curated normal actions")
    args = ap.parse_args(argv)

    bpy.ops.wm.open_mainfile(filepath=args.fighter_blend)
    dst_arm = find_target_armature()
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for m in meshes:
        for mod in m.modifiers:
            if mod.type == "ARMATURE":
                mod.use_deform_preserve_volume = True

    clips_list = collect_anim_files(args.anim_dir, include_all=args.all)
    if not clips_list:
        raise RuntimeError(f"No .bvh / .fbx animations found under {args.anim_dir}")

    print(f"\n=== Retargeting {len(clips_list)} mocap clips onto {dst_arm.name} ({args.fighter_blend}) ===")
    baked = []
    qa_shots = []
    for clip_name, fp, ext, is_combat in clips_list:
        act, peak_fr, length = retarget_single_clip(dst_arm, clip_name, fp, ext, is_combat, args.max_frames)
        baked.append((clip_name, length, peak_fr, os.path.basename(fp)))
        print(f"  + {clip_name:18s} ({length:3d}f @ 30fps, peak={peak_fr:2d}) <- {os.path.basename(fp)}")
        low = clip_name.lower()
        if any(k in low for k in ("punch_jab", "punch_cross", "kick", "slash")):
            qa_shots.append((low, act, peak_fr))

    # Push all Actions cleanly onto dedicated NLA tracks
    dst_arm.animation_data_create()
    while dst_arm.animation_data.nla_tracks:
        dst_arm.animation_data.nla_tracks.remove(dst_arm.animation_data.nla_tracks[0])
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        act.use_fake_user = True
        tr = dst_arm.animation_data.nla_tracks.new()
        tr.name = act.name
        tr.strips.new(act.name, 1, act)

    if bpy.data.actions.get("Idle"):
        dst_arm.animation_data.action = bpy.data.actions["Idle"]
        bpy.context.scene.frame_set(1)
        bpy.context.view_layer.update()

    prefix = args.qa_prefix or os.path.splitext(os.path.basename(args.fighter_blend))[0].replace("_Master", "").lower()
    if args.qa_dir:
        render_qa_shots(dst_arm, qa_shots, args.qa_dir, prefix)

    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    out_glb = args.out_glb
    if not out_glb:
        stem = os.path.splitext(os.path.basename(args.fighter_blend))[0].replace("_Master", "")
        fname = "iron_man_game.glb" if "iron" in stem.lower() else f"{stem.lower()}_game.glb"
        out_glb = os.path.join(r"d:\Animations\jjk_game\web\assets", fname)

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
    print(f"  EXPORTED UNIVERSAL MOCAP GLB: {out_glb} ({os.path.getsize(out_glb)} bytes)")


if __name__ == "__main__":
    main()
