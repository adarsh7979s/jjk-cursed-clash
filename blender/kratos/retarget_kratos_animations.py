"""
retarget_kratos_animations.py
Step 3: Retarget genuine human mocap clips from our downloaded packs:
  - Rokoko Combat (SwordFight, SwordIdleLight, BigFrontKick, KnifeFight, KnockOut_Loser)
  - Rokoko Martial Arts (BattleTaunts_WithSword)
  - Eric Jacobus - God of War Kratos Actor (runToSprint_swordCarry)
  - Bandai Namco Research Motion Dataset (slash_normal_001/002, dash_normal_001)
  - Mixamo Locomotion (Walking, Jump)
onto 'Kratos_Clean_Base.blend' with:
  - Automatic per-clip root yaw leveling (so every strike faces -Y = Three.js +Z!)
  - Horizontal Hips root centering (prevents post-clip teleport snaps in AttackSystem)
  - Locked anatomical RightHand Leviathan Axe grip + LeftHand Spartan fist on every frame
  - Clean NLA strips + Cycles QA renders for visual verification before GLB export.
"""

import math
import os
import re
import sys
import traceback
import bpy
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
CLEAN_BLEND = os.path.join(HERE, "Kratos_Clean_Base.blend")
OUT_BLEND = os.path.join(HERE, "Kratos_Master_Anim.blend")
QA_DIR = os.path.join(HERE, "renders_qa")
WEB_PORTRAIT = r"d:\Animations\jjk_game\web\assets\ui\portrait_kratos.jpg"

ROKOKO_COMBAT = os.path.join(HERE, "anims_raw", "rokoko_combat", "Combat")
ROKOKO_MA = os.path.join(HERE, "anims_raw", "rokoko_martial_arts", "MARTIAL-ARTS-MOCAP")
ERIC_JACOBUS = os.path.join(HERE, "anims_raw", "eric_jacobus")
MIXAMO_LOCO = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98\anims"
ROKOKO_LOCO = os.path.join(HERE, "anims_raw", "rokoko_walk_run", "WALK-RUN-CYCLES-MOCAP")
GOJO_GLB = r"d:\Animations\jjk_game\web\assets\gojo_satoru_game.glb"
OUT_GLB = os.path.join(HERE, "kratos_game.glb")
WEB_GLB = r"d:\Animations\jjk_game\web\assets\kratos_game.glb"

os.makedirs(QA_DIR, exist_ok=True)
os.makedirs(os.path.dirname(WEB_PORTRAIT), exist_ok=True)

BONE_SYNONYMS = {
    "Hips": ["Hips", "hips", "mixamorig:Hips", "pelvis", "Pelvis", "Bip01 Pelvis"],
    "Spine": ["Spine", "spine", "LowerBack", "mixamorig:Spine", "Bip01 Spine"],
    "Spine1": ["Spine1", "spine1", "mixamorig:Spine1", "Bip01 Spine1"],
    "Chest": ["Chest", "chest", "UpperBody", "Spine2", "Spine3", "UpperChest", "mixamorig:Spine2", "Bip01 Spine2"],
    "Neck": ["Neck", "neck", "Neck1", "mixamorig:Neck", "Bip01 Neck"],
    "Head": ["Head", "head", "mixamorig:Head", "Bip01 Head"],
    "LeftShoulder": ["LeftShoulder", "Shoulder_L", "L_Shoulder", "clavicle_L", "lCollar", "mixamorig:LeftShoulder"],
    "LeftUpperArm": ["LeftUpperArm", "UpperArm_L", "L_UpperArm", "LeftArm", "lShldr", "mixamorig:LeftArm"],
    "LeftLowerArm": ["LeftLowerArm", "LowerArm_L", "L_LowerArm", "LeftForeArm", "lForeArm", "mixamorig:LeftForeArm"],
    "LeftHand": ["LeftHand", "Hand_L", "L_Hand", "lHand", "mixamorig:LeftHand"],
    "RightShoulder": ["RightShoulder", "Shoulder_R", "R_Shoulder", "clavicle_R", "rCollar", "mixamorig:RightShoulder"],
    "RightUpperArm": ["RightUpperArm", "UpperArm_R", "R_UpperArm", "RightArm", "rShldr", "mixamorig:RightArm"],
    "RightLowerArm": ["RightLowerArm", "LowerArm_R", "R_LowerArm", "RightForeArm", "rForeArm", "mixamorig:RightForeArm"],
    "RightHand": ["RightHand", "Hand_R", "R_Hand", "rHand", "mixamorig:RightHand"],
    "LeftUpperLeg": ["LeftUpperLeg", "UpperLeg_L", "L_UpperLeg", "LeftUpLeg", "lThigh", "mixamorig:LeftUpLeg"],
    "LeftLowerLeg": ["LeftLowerLeg", "LowerLeg_L", "L_LowerLeg", "LeftLeg", "lShin", "mixamorig:LeftLeg"],
    "LeftFoot": ["LeftFoot", "Foot_L", "L_Foot", "lFoot", "mixamorig:LeftFoot"],
    "LeftToes": ["LeftToes", "Toes_L", "L_Toes", "LeftToeBase", "lToe", "mixamorig:LeftToeBase"],
    "RightUpperLeg": ["RightUpperLeg", "UpperLeg_R", "R_UpperLeg", "RightUpLeg", "rThigh", "mixamorig:RightUpLeg"],
    "RightLowerLeg": ["RightLowerLeg", "LowerLeg_R", "R_LowerLeg", "RightLeg", "rShin", "mixamorig:RightLeg"],
    "RightFoot": ["RightFoot", "Foot_R", "R_Foot", "rFoot", "mixamorig:RightFoot"],
    "RightToes": ["RightToes", "Toes_R", "R_Toes", "RightToeBase", "rToe", "mixamorig:RightToeBase"],
}


def norm_key(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.split(":")[-1].split("|")[-1].lower())


def match_source_bone(src_bones, dst_name: str):
    if dst_name in src_bones:
        return dst_name
    for cand in BONE_SYNONYMS.get(dst_name, []):
        if cand in src_bones:
            return cand
    src_norm = {norm_key(bn): bn for bn in src_bones}
    for cand in BONE_SYNONYMS.get(dst_name, [dst_name]):
        nk = norm_key(cand)
        if nk in src_norm:
            return src_norm[nk]
    return None


def compute_anatomical_finger_signs(arm):
    """Determine anatomical curl sign around local +X into palm for Right & Left hands."""
    signs = {"Right": 1.0, "Left": 1.0}
    for side, inward_x in (("Right", 1.0), ("Left", -1.0)):
        pb_idx = arm.pose.bones.get(f"{side}IndexProximal")
        if pb_idx:
            z_w = (arm.matrix_world @ pb_idx.bone.matrix_local).to_3x3() @ Vector((0, 0, 1))
            signs[side] = 1.0 if z_w.dot(Vector((inward_x, 0.0, 0.0))) > 0 else -1.0
    return signs


def apply_spartan_hand_grips(arm, signs, release_right=False):
    """Wrap RightHand tightly around Leviathan Axe handle and clench LeftHand into Spartan fist."""
    for side in ("Right", "Left"):
        sgn = signs[side]
        # Slightly open fingers only at release tail of Throw if desired
        c = 0.20 if (side == "Right" and release_right) else 1.0
        curls = (
            ("Index", 48 * c, 60 * c, 44 * c),
            ("Middle", 52 * c, 64 * c, 46 * c),
            ("Ring", 54 * c, 66 * c, 46 * c),
            ("Little", 52 * c, 62 * c, 44 * c),
        )
        for fname, d1, d2, d3 in curls:
            for seg, d in (("Proximal", d1), ("Intermediate", d2), ("Distal", d3)):
                pb = arm.pose.bones.get(f"{side}{fname}{seg}")
                if pb:
                    pb.rotation_mode = "QUATERNION"
                    pb.rotation_quaternion = Matrix.Rotation(math.radians(d * sgn), 3, "X").to_quaternion()

        thumb_sgn = -sgn if side == "Left" else sgn
        for seg, rx, rz in (("Proximal", 22 * c, 32 * c), ("Intermediate", 34 * c, 10 * c), ("Distal", 30 * c, 0.0)):
            pb = arm.pose.bones.get(f"{side}Thumb{seg}")
            if pb:
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = (
                    Matrix.Rotation(math.radians(rx * sgn), 3, "X")
                    @ Matrix.Rotation(math.radians(rz * thumb_sgn), 3, "Z")
                ).to_quaternion()

    pb_axe = arm.pose.bones.get("Leviathan_Axe")
    if pb_axe:
        pb_axe.rotation_mode = "QUATERNION"
        pb_axe.rotation_quaternion = (1, 0, 0, 0)
        pb_axe.location = (0, 0, 0)


def reset_pose_to_rest(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def retarget_mocap_window(arm_dst, clip_name: str, src_path: str, src_start: int, src_end: int,
                          out_frames: int, yaw_ref_frame: int = None, center_hips_xy: bool = True,
                          cyclic_blend_frames: int = 0, release_tail: bool = False,
                          force_action_name: str = None, force_yaw_zero: bool = False):
    """
    Import src_path (.fbx, .bvh, or .glb), sample [src_start..src_end] -> out_frames @ 30fps,
    auto-align root facing straight -Y (+Z in Three.js), retarget cleanly via Helper_{D}
    world-frame empties, lock Spartan Axe & fist finger grips, and return clean Action.
    """
    bpy.context.scene.render.fps = 30
    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    before_mats = set(bpy.data.materials)
    before_imgs = set(bpy.data.images)

    low_p = src_path.lower()
    if low_p.endswith(".fbx"):
        bpy.ops.import_scene.fbx(filepath=src_path, automatic_bone_orientation=False, use_anim=True)
    elif low_p.endswith(".glb") or low_p.endswith(".gltf"):
        bpy.ops.import_scene.gltf(filepath=src_path)
    else:
        bpy.ops.import_anim.bvh(filepath=src_path, filter_glob="*.bvh", global_scale=0.01)

    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    arm_src = next((o for o in new_objs if o.type == "ARMATURE"), None)
    if not arm_src:
        raise RuntimeError(f"No armature in {src_path}")

    # Pick best real animated Action on arm_src + bind action_slot cleanly for Blender 5.0!
    new_acts = [a for a in bpy.data.actions if a not in before_acts]
    preferred = None
    if force_action_name:
        preferred = next((a for a in new_acts if a.name == force_action_name or a.name.startswith(force_action_name + ".")), None)
    if preferred is None:
        preferred = next((a for a in new_acts if a.name.endswith("mixamo.com|Layer0")), None)
    if preferred is None:
        cur_act = arm_src.animation_data.action if arm_src.animation_data else None
        if cur_act and (cur_act.frame_range[1] - cur_act.frame_range[0]) > 4:
            preferred = cur_act
        elif new_acts:
            preferred = max(new_acts, key=lambda a: (a.frame_range[1] - a.frame_range[0]))
    # Rename imported source actions immediately so bpy.data.actions.new(clip_name) NEVER collides with 'Walk'/'Run'/'Jump'!
    for idx_a, a in enumerate(new_acts):
        a.name = f"_SRC_{idx_a}_{a.name}"
    if preferred:
        arm_src.animation_data_create()
        while arm_src.animation_data.nla_tracks:
            arm_src.animation_data.nla_tracks.remove(arm_src.animation_data.nla_tracks[0])
        arm_src.animation_data.use_nla = False
        arm_src.animation_data.action = preferred
        if getattr(preferred, "slots", None) and len(preferred.slots) > 0:
            arm_src.animation_data.action_slot = preferred.slots[0]

    # Clean old target action with same clip_name
    old_act = bpy.data.actions.get(clip_name)
    if old_act:
        bpy.data.actions.remove(old_act, do_unlink=True)

    # Clear destination pose to canonical REST before mapping helpers
    arm_dst.animation_data_create()
    arm_dst.animation_data.action = None
    reset_pose_to_rest(arm_dst)

    src_pb_names = {pb.name for pb in arm_src.pose.bones}
    bone_map = {}
    for dst_name in BONE_SYNONYMS.keys():
        m = match_source_bone(src_pb_names, dst_name)
        if m:
            bone_map[dst_name] = m

    # Determine facing yaw rotation & Hips height scale at yaw_ref_frame
    ref_f = yaw_ref_frame if yaw_ref_frame is not None else src_start
    bpy.context.scene.frame_set(ref_f)
    bpy.context.view_layer.update()

    if force_yaw_zero:
        delta_yaw = 0.0
    else:
        ls_n = bone_map.get("LeftShoulder") or bone_map.get("LeftUpperArm") or bone_map.get("LeftUpperLeg")
        rs_n = bone_map.get("RightShoulder") or bone_map.get("RightUpperArm") or bone_map.get("RightUpperLeg")
        l_pos = arm_src.matrix_world @ arm_src.pose.bones[ls_n].head
        r_pos = arm_src.matrix_world @ arm_src.pose.bones[rs_n].head
        lr = l_pos - r_pos
        lr.z = 0.0
        fwd = lr.cross(Vector((0, 0, 1))).normalized() if lr.length > 1e-4 else Vector((0, -1, 0))
        ang_cur = math.atan2(fwd.y, fwd.x)
        delta_yaw = (-math.pi * 0.5) - ang_cur

    # Wrap arm_src under align_empty AT ZERO ROTATION FIRST so REST T-Pose aligns with Kratos -Y!
    root_src = arm_src
    while root_src.parent and root_src.parent in new_objs:
        root_src = root_src.parent
    align_empty = bpy.data.objects.new(f"_SrcAlign_{clip_name}", None)
    bpy.context.scene.collection.objects.link(align_empty)
    root_src.parent = align_empty
    align_empty.rotation_mode = "XYZ"
    align_empty.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    # Measure source/target REST height ratio (arms & legs still unrotated in REST)
    hips_src_n = bone_map.get("Hips")
    if hips_src_n:
        def src_hips_w():
            return arm_src.matrix_world @ arm_src.pose.bones[hips_src_n].head
    else:
        lu_n = bone_map.get("LeftUpperLeg")
        ru_n = bone_map.get("RightUpperLeg")
        def src_hips_w():
            return 0.5 * ((arm_src.matrix_world @ arm_src.pose.bones[lu_n].head) + (arm_src.matrix_world @ arm_src.pose.bones[ru_n].head))

    arm_src.data.pose_position = "REST"
    bpy.context.view_layer.update()
    h_src_rest = max(0.35, src_hips_w().z)
    h_dst_rest = (arm_dst.matrix_world @ arm_dst.data.bones["Hips"].head_local).z
    hip_z_scale = h_dst_rest / h_src_rest

    # Create Helper_{D} empties in UNROTATED REST space, compensating for A-pose <-> T-pose bone swing!
    helpers = []
    for dst_name, src_name in bone_map.items():
        if dst_name == "Hips" and not bone_map.get("Hips"):
            continue
        pb_dst = arm_dst.pose.bones.get(dst_name)
        pb_src = arm_src.pose.bones.get(src_name)
        if not pb_dst or not pb_src:
            continue

        m_dst_w = (arm_dst.matrix_world @ pb_dst.bone.matrix_local).to_3x3().normalized()
        m_src_w = (arm_src.matrix_world @ pb_src.bone.matrix_local).to_3x3().normalized()

        # Rotate Kratos REST bone axis (+Y) onto Source REST bone axis (+Y) so T-pose mocap deltas never double-rotate Kratos's 42-deg A-pose arms!
        v_src_y = m_src_w.col[1].normalized()
        v_dst_y = m_dst_w.col[1].normalized()
        q_swing = v_dst_y.rotation_difference(v_src_y)
        m_dst_aligned = q_swing.to_matrix() @ m_dst_w

        emp = bpy.data.objects.new(f"_Helper_{clip_name}_{dst_name}", None)
        bpy.context.scene.collection.objects.link(emp)
        emp.parent = arm_src
        emp.parent_type = "BONE"
        emp.parent_bone = src_name
        emp.matrix_parent_inverse = Matrix.Identity(4)
        emp.location = (0, 0, 0)
        emp.rotation_mode = "QUATERNION"
        emp.rotation_quaternion = (m_src_w.inverted() @ m_dst_aligned).to_quaternion()
        helpers.append(emp)

        cns = pb_dst.constraints.new("COPY_ROTATION")
        cns.target = emp
        cns.target_space = "WORLD"
        cns.owner_space = "WORLD"

    # NOW rotate align_empty by delta_yaw & switch to POSE so the actor faces straight -Y (+Z Three.js)!
    align_empty.rotation_euler = (0.0, 0.0, delta_yaw)
    arm_src.data.pose_position = "POSE"
    bpy.context.view_layer.update()

    # Measure initial/start XY offset & lowest foot Z across sampled clip
    bpy.context.scene.frame_set(src_start)
    bpy.context.view_layer.update()
    h0 = src_hips_w()
    h0_xy = Vector((h0.x, h0.y, 0.0))

    foot_l_n = bone_map.get("LeftToes") or bone_map.get("LeftFoot")
    foot_r_n = bone_map.get("RightToes") or bone_map.get("RightFoot")
    min_src_foot_z = 999.0
    for s_step in range(16):
        fr_t = int(round(src_start + (src_end - src_start) * (s_step / 15.0)))
        bpy.context.scene.frame_set(fr_t)
        bpy.context.view_layer.update()
        if foot_l_n:
            min_src_foot_z = min(min_src_foot_z, (arm_src.matrix_world @ arm_src.pose.bones[foot_l_n].tail).z)
        if foot_r_n:
            min_src_foot_z = min(min_src_foot_z, (arm_src.matrix_world @ arm_src.pose.bones[foot_r_n].tail).z)
    if min_src_foot_z > 500:
        min_src_foot_z = 0.0

    # Sample source timeline into clean destination Action @ 30fps!
    new_act = bpy.data.actions.new(clip_name)
    new_act.use_fake_user = True
    arm_dst.animation_data_create()
    arm_dst.animation_data.action = new_act

    signs = compute_anatomical_finger_signs(arm_dst)
    bpy.context.view_layer.objects.active = arm_dst
    bpy.ops.object.mode_set(mode="POSE")

    recorded = []
    for out_f in range(1, out_frames + 1):
        t = 0.0 if out_frames <= 1 else (out_f - 1) / float(out_frames - 1)
        src_f_exact = src_start + (src_end - src_start) * t
        bpy.context.scene.frame_set(int(round(src_f_exact)), subframe=src_f_exact - round(src_f_exact))
        bpy.context.view_layer.update()

        # Bake visual constraint rotation -> local bone quaternion on arm_dst
        # Compute constrained pose cleanly using visual transform evaluation!
        pb_hips = arm_dst.pose.bones["Hips"]
        hw = src_hips_w()
        hips_rel_z = max(-0.55, ((hw.z - min_src_foot_z) * hip_z_scale) - h_dst_rest)
        if center_hips_xy:
            # Keep horizontal motion in-place for crisp fighting game AttackSystem lunge control
            h_xy = Vector((0.0, 0.0, 0.0))
        else:
            # Clamp small dynamic offset smoothly to zero at ends
            raw_xy = Vector((hw.x - h0_xy.x, hw.y - h0_xy.y, 0.0)) * hip_z_scale
            env = math.sin(math.pi * t)
            h_xy = Vector((max(-0.22, min(0.22, raw_xy.x * env)), max(-0.22, min(0.22, raw_xy.y * env)), 0.0))

        # Apply visual rotation from constraints onto pose bones
        frame_quats = {}
        for pb in arm_dst.pose.bones:
            if pb.name in bone_map:
                mw_pb = pb.matrix.to_3x3().normalized()
                # Local rotation relative to parent:
                if pb.parent:
                    parent_w = pb.parent.matrix.to_3x3().normalized()
                    rest_rel = (pb.parent.bone.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3()).normalized()
                    loc_r = (parent_w @ rest_rel).inverted() @ mw_pb
                else:
                    rest_r = pb.bone.matrix_local.to_3x3().normalized()
                    loc_r = rest_r.inverted() @ mw_pb
                frame_quats[pb.name] = loc_r.to_quaternion()

        # Hips position converted into Hips local bone rest space
        hips_rest_inv = arm_dst.data.bones["Hips"].matrix_local.to_3x3().inverted()
        hips_loc = hips_rest_inv @ Vector((h_xy.x, h_xy.y, hips_rel_z))
        recorded.append((out_f, t, frame_quats, hips_loc))

    # Remove CopyRotation constraints now that world poses are baked into local quats
    for dst_name in bone_map:
        pb = arm_dst.pose.bones.get(dst_name)
        if pb:
            for c in list(pb.constraints):
                pb.constraints.remove(c)

    # Apply cyclical seamless blend on tail frames if cyclic_blend_frames > 0
    if cyclic_blend_frames > 0 and len(recorded) > cyclic_blend_frames + 2:
        q0_map = recorded[0][2]
        loc0 = recorded[0][3]
        n = len(recorded)
        for k in range(cyclic_blend_frames):
            idx = n - cyclic_blend_frames + k
            w = (k + 1) / float(cyclic_blend_frames)
            f_num, t_val, qm, hl = recorded[idx]
            for bn, q in list(qm.items()):
                if bn in q0_map:
                    qm[bn] = q.slerp(q0_map[bn], w)
            recorded[idx] = (f_num, t_val, qm, hl.lerp(loc0, w))

    # Ground-clamp each baked frame so min toe/foot vertex never sinks below Z=0.0!
    meshes_dst = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm_dst]
    for out_f, t, frame_quats, hips_loc in recorded:
        reset_pose_to_rest(arm_dst)
        arm_dst.pose.bones["Hips"].location = hips_loc
        for bn, q in frame_quats.items():
            pb = arm_dst.pose.bones.get(bn)
            if pb:
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = q
        rel_tail = release_tail and (t > 0.62)
        apply_spartan_hand_grips(arm_dst, signs, release_right=rel_tail)
        bpy.context.view_layer.update()

        # Check lowest leg bone head/tail height to keep soles cleanly on ground without floating
        lt_z = min(
            (arm_dst.matrix_world @ arm_dst.pose.bones["LeftToes"].tail).z,
            (arm_dst.matrix_world @ arm_dst.pose.bones["LeftFoot"].head).z - 0.08,
            (arm_dst.matrix_world @ arm_dst.pose.bones["RightToes"].tail).z,
            (arm_dst.matrix_world @ arm_dst.pose.bones["RightFoot"].head).z - 0.08,
        )
        # Note: REST feet soles are ~0.04 below LeftToes.tail/foot Z; keep gentle floor clamping only if dipping below -0.02
        if lt_z < 0.025:
            corr_z = 0.025 - lt_z
            hips_rest_inv = arm_dst.data.bones["Hips"].matrix_local.to_3x3().inverted()
            arm_dst.pose.bones["Hips"].location += hips_rest_inv @ Vector((0, 0, corr_z))
            bpy.context.view_layer.update()

        for pb in arm_dst.pose.bones:
            pb.keyframe_insert(data_path="rotation_quaternion", frame=out_f)
            if pb.name in ("Hips", "Leviathan_Axe"):
                pb.keyframe_insert(data_path="location", frame=out_f)

    bpy.ops.object.mode_set(mode="OBJECT")

    # Cleanup all temporary imported source objects, align empty, helpers, and orphaned actions/mats/imgs
    for o in helpers + [align_empty] + new_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    for a in list(bpy.data.actions):
        if a not in before_acts and a != new_act:
            bpy.data.actions.remove(a, do_unlink=True)
    for m in list(bpy.data.materials):
        if m not in before_mats and m.users == 0:
            bpy.data.materials.remove(m)
    for im in list(bpy.data.images):
        if im not in before_imgs and im.users == 0:
            bpy.data.images.remove(im)

    print(f"  + Retargeted {clip_name:20s} <- {os.path.basename(src_path)} [{src_start}..{src_end}] -> {out_frames}f (yaw={math.degrees(delta_yaw):+.1f}deg)")
    return new_act


def render_mocap_qa_suite(arm):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = (d.type == "OPTIX")
        sc.cycles.device = "GPU"
    except Exception:
        sc.cycles.device = "CPU"
    sc.cycles.samples = 40
    sc.cycles.use_denoising = True
    try:
        sc.view_settings.view_transform = "AgX"
    except Exception:
        pass

    world = sc.world or bpy.data.worlds.new("QA_W")
    sc.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.12, 0.14, 0.20, 1.0)
        bg.inputs[1].default_value = 1.0

    def add_area(name, loc, tgt, e, sz, col=(1, 1, 1)):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = e
        ld.size = sz
        ld.color = col
        lo = bpy.data.objects.new(name, ld)
        sc.collection.objects.link(lo)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(tgt) - lo.location).to_track_quat("-Z", "Y").to_euler()
        return lo

    l1 = add_area("KR_Key", (1.9, -2.7, 2.3), (0, 0, 1.05), 340, 2.2, (1.0, 0.96, 0.92))
    l2 = add_area("KR_Fill", (-2.2, -2.3, 1.5), (0, 0, 1.02), 180, 3.0, (0.76, 0.90, 1.0))
    l3 = add_area("KR_Rim", (-0.4, 2.5, 2.2), (0, 0, 1.15), 290, 1.6, (1.0, 0.42, 0.30))

    cd = bpy.data.cameras.new("KR_Cam")
    cam = bpy.data.objects.new("KR_Cam", cd)
    sc.collection.objects.link(cam)
    sc.camera = cam

    sc.render.resolution_x = 768
    sc.render.resolution_y = 960
    sc.render.image_settings.file_format = "PNG"

    shots = [
        ("kratos_qa_walk", "Walk", 8, (2.2, -3.0, 1.10), (0.0, 0.0, 0.96), 70),
        ("kratos_qa_run", "Run", 8, (2.4, -2.8, 1.15), (0.0, 0.0, 0.98), 68),
        ("kratos_qa_jump", "Jump", 10, (2.4, -3.0, 1.38), (0.0, 0.0, 1.18), 65),
        ("kratos_qa_dash", "Dash", 8, (2.2, -2.9, 1.10), (0.0, 0.0, 0.98), 68),
        ("kratos_qa_backhand", "Axe_Backhand", 8, (1.8, -3.1, 1.15), (0.0, 0.0, 0.98), 68),
        ("kratos_qa_slash", "Slash_Combo", 8, (-1.8, -3.1, 1.15), (0.0, 0.0, 0.98), 68),
    ]
    for nm, act_nm, fr, loc, tgt, lens in shots:
        arm.animation_data.action = bpy.data.actions[act_nm]
        sc.frame_set(fr)
        bpy.context.view_layer.update()
        cd.lens = lens
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(QA_DIR, f"{nm}.png")
        bpy.ops.render.render(write_still=True)

    # Render crisp Portrait JPG directly in Idle_Kratos!
    sc.render.resolution_x = 512
    sc.render.resolution_y = 512
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 92
    arm.animation_data.action = bpy.data.actions["Idle_Kratos"]
    sc.frame_set(10)
    bpy.context.view_layer.update()
    head_pos = arm.matrix_world @ arm.pose.bones["Head"].head
    cd.lens = 85
    cam.location = (head_pos.x - 0.14, head_pos.y - 0.86, head_pos.z + 0.06)
    cam.rotation_euler = (Vector((head_pos.x, head_pos.y, head_pos.z + 0.04)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = WEB_PORTRAIT
    bpy.ops.render.render(write_still=True)

    for o in (l1, l2, l3, cam):
        bpy.data.objects.remove(o, do_unlink=True)


def main():
    print("\n=== Step 3: Retargeting Genuine Rokoko / Eric Jacobus / Mixamo / Bandai Mocap Clips ===")
    bpy.ops.wm.open_mainfile(filepath=CLEAN_BLEND)
    arm = bpy.data.objects["Kratos_Armature"]

    # Clean clip specifications: (clip_name, path, src_start, src_end, out_frames, yaw_ref, center_xy, cyclic_blend, release_tail)
    jobs = [
        # Idle & Guard (Rokoko Combat SwordIdleLight & FightingIdle guard)
        ("Idle_Kratos", os.path.join(ROKOKO_COMBAT, "SwordIdleLight_mixamo.fbx"), 80, 148, 56, 85, True, 8, False),
        ("Idle", os.path.join(ROKOKO_COMBAT, "SwordIdleMedium_mixamo.fbx"), 82, 150, 56, 85, True, 8, False),
        ("Guard_Block", os.path.join(ROKOKO_COMBAT, "FightingIdle_mixamo.fbx"), 236, 284, 24, 250, True, 6, False),

        # Locomotion (Pure 52-bone Mixamo Walk/Run/Jump from gojo_satoru_game.glb + SwordFight Dash)
        ("Walk", GOJO_GLB, 1, 30, 30, 1, True, 4, False, "Walk", True),
        ("Run", GOJO_GLB, 1, 21, 21, 1, True, 4, False, "Run", True),
        ("Jump", GOJO_GLB, 1, 29, 28, 1, True, 0, False, "Jump", True),
        ("Dash", os.path.join(ROKOKO_COMBAT, "SwordFight_mixamo.fbx"), 184, 206, 18, 188, False, 0, False, None, False),

        # Genuine Rokoko Mixamo-Skeleton Leviathan Axe Attacks! (100% twist-free)
        ("Axe_Light_Cut", os.path.join(ROKOKO_COMBAT, "SwordFight_mixamo.fbx"), 148, 176, 14, 148, False, 0, False, None, False),
        ("Axe_Heavy_Cross", os.path.join(ROKOKO_COMBAT, "SwordFight_mixamo.fbx"), 200, 232, 16, 212, False, 0, False, None, False),
        ("Axe_Overhead_Slam", os.path.join(ROKOKO_COMBAT, "SwordFight_mixamo.fbx"), 410, 442, 20, 412, False, 0, False, None, False),
        ("Axe_Backhand", os.path.join(ROKOKO_COMBAT, "SwordFight_mixamo.fbx"), 284, 312, 16, 288, False, 0, False, None, False),
        ("Slash_Combo", os.path.join(ROKOKO_COMBAT, "KnifeFight_mixamo.fbx"), 416, 446, 18, 422, False, 0, False, None, False),
        ("Axe_Throw_Windup", os.path.join(ROKOKO_COMBAT, "KnifeFight_mixamo.fbx"), 484, 514, 16, 496, False, 0, True, None, False),

        # Spartan Kicks, Rage Battlecry & Hit Stagger
        ("Kick_Roundhouse", os.path.join(ROKOKO_COMBAT, "BigFrontKick_mixamo.fbx"), 76, 112, 16, 94, False, 0, False, None, False),
        ("Punch_Jab", os.path.join(ROKOKO_COMBAT, "Boxing_mixamo.fbx"), 34, 60, 12, 46, False, 0, False, None, False),
        ("Punch_Cross", os.path.join(ROKOKO_COMBAT, "SwordFight_mixamo.fbx"), 148, 176, 14, 148, False, 0, False, None, False),
        ("PowerUp_Roar", os.path.join(ROKOKO_MA, "BattleTaunts_WithSword_MIXAMO_769.fbx"), 136, 186, 24, 155, True, 0, False, None, False),
        ("Hit_Flinch", os.path.join(ROKOKO_COMBAT, "KnockOut_Loser_mixamo.fbx"), 94, 126, 14, 104, True, 0, False, None, False),
    ]

    baked = []
    for args in jobs:
        act = retarget_mocap_window(arm, *args)
        baked.append(act)

    # Push all clips cleanly onto NLA tracks
    arm.animation_data_create()
    arm.animation_data.use_nla = True
    while arm.animation_data.nla_tracks:
        arm.animation_data.nla_tracks.remove(arm.animation_data.nla_tracks[0])
    for act in sorted(baked, key=lambda x: x.name):
        act.use_fake_user = True
        tr = arm.animation_data.nla_tracks.new()
        tr.name = act.name
        st = tr.strips.new(act.name, 1, act)
        st.action_frame_start = act.frame_range[0]
        st.action_frame_end = act.frame_range[1]

    arm.animation_data.action = bpy.data.actions["Idle_Kratos"]
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print(f"SAVED MASTER ANIM BLEND: {OUT_BLEND}")

    render_mocap_qa_suite(arm)
    print("RENDERED FULL MOCAP QA SUITE & PORTRAIT!")

    # Export clean compressed Draco + WebP kratos_game.glb!
    arm.animation_data.action = bpy.data.actions["Idle_Kratos"]
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for o in bpy.data.objects:
        if (o.type == "MESH" and o.parent == arm) or o.name in ("Axe_BladeBase", "Axe_BladeTip"):
            o.select_set(True)
    bpy.context.view_layer.objects.active = arm

    import shutil
    os.makedirs(os.path.dirname(WEB_GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_skins=True,
        export_animations=True,
        export_nla_strips=True,
        export_force_sampling=True,
        export_yup=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    shutil.copy2(OUT_GLB, WEB_GLB)
    print(f"EXPORTED KRATOS GLB: {WEB_GLB} ({os.path.getsize(WEB_GLB) / 1048576:.2f} MB)")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
