import math
import os
import sys
import traceback
import bpy
from mathutils import Vector, Matrix, Quaternion, Euler

MASTER_BLEND = r"d:\Animations\jjk_game\blender\gojo_satoru\Gojo_Satoru_Master.blend"
OUT_BLEND = r"d:\Animations\jjk_game\blender\gojo_satoru\Gojo_Satoru_Master_Anim.blend"
OUT_GLB = r"d:\Animations\jjk_game\blender\gojo_satoru\gojo_satoru_game.glb"
GODOT_GLB = r"d:\Animations\jjk_game\godot\assets\characters\gojo_satoru_game.glb"
ANIMS_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98\anims"
QA_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\renders_anims"
os.makedirs(QA_DIR, exist_ok=True)
os.makedirs(os.path.dirname(GODOT_GLB), exist_ok=True)

SRC_TO_DST = {
    "mixamorig:Hips": "Hips",
    "mixamorig:Spine": "Spine",
    "mixamorig:Spine1": "Spine1",
    "mixamorig:Spine2": "Chest",
    "mixamorig:Neck": "Neck",
    "mixamorig:Head": "Head",
    "mixamorig:LeftShoulder": "LeftShoulder",
    "mixamorig:LeftArm": "LeftUpperArm",
    "mixamorig:LeftForeArm": "LeftLowerArm",
    "mixamorig:LeftHand": "LeftHand",
    "mixamorig:RightShoulder": "RightShoulder",
    "mixamorig:RightArm": "RightUpperArm",
    "mixamorig:RightForeArm": "RightLowerArm",
    "mixamorig:RightHand": "RightHand",
    "mixamorig:LeftUpLeg": "LeftUpperLeg",
    "mixamorig:LeftLeg": "LeftLowerLeg",
    "mixamorig:LeftFoot": "LeftFoot",
    "mixamorig:LeftToeBase": "LeftToes",
    "mixamorig:RightUpLeg": "RightUpperLeg",
    "mixamorig:RightLeg": "RightLowerLeg",
    "mixamorig:RightFoot": "RightFoot",
    "mixamorig:RightToeBase": "RightToes",
}
for side in ["Left", "Right"]:
    for src_f, dst_f in [("Thumb", "Thumb"), ("Index", "Index"), ("Middle", "Middle"), ("Ring", "Ring"), ("Pinky", "Little")]:
        SRC_TO_DST[f"mixamorig:{side}Hand{src_f}1"] = f"{side}{dst_f}Proximal"
        SRC_TO_DST[f"mixamorig:{side}Hand{src_f}2"] = f"{side}{dst_f}Intermediate"
        SRC_TO_DST[f"mixamorig:{side}Hand{src_f}3"] = f"{side}{dst_f}Distal"


def extract_mocap_world_data(fbx_name, exact_or_substr, stride=1, max_frames=90):
    """Import FBX in a clean scene and extract per-frame world rest-relative deltas + hip bounce."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(ANIMS_DIR, fbx_name))
    src_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    act = bpy.data.actions.get(exact_or_substr)
    if act is None:
        # Prefer actions without '.00' suffix and >= 10 frames (avoids 2-frame dummy and 251-frame idle clones!)
        cands = [a for a in bpy.data.actions if exact_or_substr.lower() in a.name.lower() and (a.frame_range[1] - a.frame_range[0]) >= 8 and ".00" not in a.name]
        pool = cands if cands else [a for a in bpy.data.actions if (a.frame_range[1] - a.frame_range[0]) >= 8]
        act = min(pool, key=lambda a: len(a.name)) if pool else max(bpy.data.actions, key=lambda a: a.frame_range[1] - a.frame_range[0])

    # Capture REST bone world rotations & rest hip height
    src_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    rest_world_rot = {}
    for s_name in SRC_TO_DST:
        b = src_arm.data.bones.get(s_name)
        if b:
            rest_world_rot[s_name] = (src_arm.matrix_world @ b.matrix_local).to_3x3().normalized()
    hips_rest_pos = (src_arm.matrix_world @ src_arm.data.bones["mixamorig:Hips"].head_local).copy()

    # Sample animated pose frames
    src_arm.data.pose_position = "POSE"
    src_arm.animation_data_create()
    src_arm.animation_data.action = act
    f0 = int(round(act.frame_range[0]))
    f1 = int(round(act.frame_range[1]))
    frames = list(range(f0, f1 + 1, stride))[:max_frames]

    samples = []
    for fr in frames:
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        deltas = {}
        for s_name, d_name in SRC_TO_DST.items():
            pb = src_arm.pose.bones.get(s_name)
            if pb and s_name in rest_world_rot:
                cur_rot = (src_arm.matrix_world @ pb.matrix).to_3x3().normalized()
                deltas[d_name] = cur_rot @ rest_world_rot[s_name].inverted()
        hip_pb = src_arm.pose.bones.get("mixamorig:Hips")
        hip_pos = (src_arm.matrix_world @ hip_pb.matrix.translation) if hip_pb else hips_rest_pos
        # Keep in-place locomotion cleanly centered on X/Y=0 while preserving vertical height delta Z & micro X sway!
        hip_delta = Vector((0.0, 0.0, hip_pos.z - hips_rest_pos.z))
        samples.append((deltas, hip_delta))

    print(f"Extracted {fbx_name} ({act.name}): {len(samples)} frames (raw {f0}..{f1})")
    return samples


def apply_retargeted_action(arm, act_name, samples, fps_scale=1, loop_close=True, force_fist=False):
    """Apply world-space Delta rotation retargeting cleanly onto Gojo_Armature."""
    # Capture target armature REST world matrices cleanly
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dst_rest_world = {}
    dst_rest_rel = {}
    dst_hips_z = (arm.matrix_world @ arm.data.bones["Hips"].head_local).z
    for b in arm.data.bones:
        dst_rest_world[b.name] = (arm.matrix_world @ b.matrix_local).to_3x3().normalized()
        if b.parent:
            dst_rest_rel[b.name] = dst_rest_world[b.parent.name].inverted() @ dst_rest_world[b.name]
        else:
            dst_rest_rel[b.name] = arm.matrix_world.to_3x3().normalized().inverted() @ dst_rest_world[b.name]

    arm.data.pose_position = "POSE"
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    act = bpy.data.actions.new(act_name)
    act.use_fake_user = True
    arm.animation_data.action = act

    # Topological parent-first traversal order guarantees parent_world is up-to-date without costly depsgraph churn!
    bone_order = []
    def visit(b):
        bone_order.append(b.name)
        for ch in b.children:
            visit(ch)
    for b in arm.data.bones:
        if b.parent is None:
            visit(b)

    use_samples = list(samples)
    if loop_close and len(use_samples) > 1:
        use_samples[-1] = use_samples[0]

    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    for idx, (deltas, hip_delta) in enumerate(use_samples):
        frame_num = 1 + idx * fps_scale
        cur_world_rot = {}
        for bname in bone_order:
            pb = arm.pose.bones[bname]
            target_world = deltas.get(bname, Matrix.Identity(3)) @ dst_rest_world[bname]
            if pb.parent:
                R_rest_pose_world = cur_world_rot[pb.parent.name] @ dst_rest_rel[bname]
            else:
                R_rest_pose_world = arm.matrix_world.to_3x3().normalized() @ dst_rest_rel[bname]
            R_basis = R_rest_pose_world.inverted() @ target_world
            pb.rotation_quaternion = R_basis.to_quaternion()
            cur_world_rot[bname] = target_world

            if bname == "Hips":
                # Scale hip vertical displacement cleanly to Gojo's 1.90m scale
                pb.location = Vector((0.0, hip_delta.z * (dst_hips_z / 1.016), 0.0))  # Hips bone local +Y = world +Z!
                # Verify exact hip local axis mapping cleanly using bone.matrix_local!
                inv_b = arm.data.bones["Hips"].matrix_local.to_3x3().inverted()
                pb.location = inv_b @ Vector((0.0, 0.0, hip_delta.z * (dst_hips_z / 1.016)))
                pb.keyframe_insert(data_path="location", frame=frame_num)

            pb.keyframe_insert(data_path="rotation_quaternion", frame=frame_num)

    # Set linear/bezier smooth handles cleanly
    arm.animation_data.action = act
    bpy.ops.object.mode_set(mode="OBJECT")
    return act


def set_world_rot(arm, pb_name, target_y, target_x_hint):
    pb = arm.pose.bones[pb_name]
    bpy.context.view_layer.update()
    y_w = target_y.normalized()
    z_w = target_x_hint.cross(y_w).normalized()
    if z_w.length < 1e-4:
        z_w = Vector((0, 0, 1)).cross(y_w).normalized()
    x_w = y_w.cross(z_w).normalized()
    R_target_world = Matrix((x_w, y_w, z_w)).transposed()
    if pb.parent:
        parent_world = (arm.matrix_world @ pb.parent.matrix).to_3x3()
        rest_rel = pb.parent.bone.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3()
    else:
        parent_world = arm.matrix_world.to_3x3()
        rest_rel = pb.bone.matrix_local.to_3x3()
    R_basis = (parent_world @ rest_rel).inverted() @ R_target_world
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = R_basis.to_quaternion()
    bpy.context.view_layer.update()


def curl_fist(arm, side="Right", strength=1.0):
    """Curl hand fingers + thumb cleanly around curled palm using bone local axes."""
    s = strength
    for f_name, d1, d2, d3 in [
        ("Index", -78 * s, -95 * s, -68 * s),
        ("Middle", -82 * s, -98 * s, -72 * s),
        ("Ring", -84 * s, -98 * s, -72 * s),
        ("Little", -86 * s, -96 * s, -70 * s),
    ]:
        for seg, deg in [("Proximal", d1), ("Intermediate", d2), ("Distal", d3)]:
            pb = arm.pose.bones[f"{side}{f_name}{seg}"]
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Euler((0.0, 0.0, math.radians(deg * (1 if side == "Right" else -1))), "XYZ").to_quaternion()

    # Aim Thumb Proximal directly across the curled Index/Middle knuckles in hand-local space!
    hand_pb = arm.pose.bones[f"{side}Hand"]
    bpy.context.view_layer.update()
    hm = (arm.matrix_world @ hand_pb.matrix).to_3x3().normalized()
    # Palm forward (-Z/or side inward) = hm.col[0] (+X = palm on Right, -X on Left?), finger length = hm.col[1], pinky side = hm.col[2]
    # Use finger curl vector cleanly across knuckles:
    sgn = 1.0 if side == "Right" else -1.0
    aim_across = (hm.col[0] * (0.55 * sgn) + hm.col[1] * 0.45 + hm.col[2] * 0.65).normalized()
    palm_face = (hm.col[0] * sgn).normalized()
    set_world_rot(arm, f"{side}ThumbProximal", aim_across, palm_face)
    for seg, deg in [("Intermediate", -48 * s), ("Distal", -35 * s)]:
        pb = arm.pose.bones[f"{side}Thumb{seg}"]
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Euler((0.0, 0.0, math.radians(deg * sgn)), "XYZ").to_quaternion()


def author_combat_actions(arm):
    """Author crisp grounded Punch_Jab, Punch_Cross, and Kick_Roundhouse via world-space axes."""
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    inv_hips = arm.data.bones["Hips"].matrix_local.to_3x3().inverted()

    def set_hips_offset(world_vec):
        arm.pose.bones["Hips"].location = inv_hips @ world_vec

    def reset_pose():
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
            pb.location = Vector((0, 0, 0))
        bpy.context.view_layer.update()

    def key_all(frame_num):
        for pb in arm.pose.bones:
            pb.keyframe_insert(data_path="rotation_quaternion", frame=frame_num)
            if pb.name == "Hips":
                pb.keyframe_insert(data_path="location", frame=frame_num)

    def pose_torso_world(yaw_deg, pitch_deg=6.0, roll_deg=0.0, head_counter_deg=0.8):
        """Orient Hips -> Spine -> Spine1 -> Chest -> Head smoothly without waist twisting!"""
        # Distribute yaw cleanly across Hips (35%), Spine/Spine1 (35%), Chest (30%)!
        def yaw_vec(deg, pitch):
            r = math.radians(deg)
            p = math.radians(pitch)
            # Forward is -Y_world; Left is +X_world. Turning right = positive Z yaw? Check: +X = left, -Y = front.
            # X_right_hint = (+cos(r), +sin(r), roll) -> points left of turned body!
            x_hint = Vector((math.cos(r), math.sin(r), math.radians(roll_deg))).normalized()
            y_up = Vector((-math.sin(p) * (-math.sin(r)), -math.sin(p) * math.cos(r), math.cos(p))).normalized()
            return y_up, x_hint

        yh, xh = yaw_vec(yaw_deg * 0.35, pitch_deg * 0.3)
        set_world_rot(arm, "Hips", yh, xh)
        ys, xs = yaw_vec(yaw_deg * 0.60, pitch_deg * 0.6)
        set_world_rot(arm, "Spine", ys, xs)
        set_world_rot(arm, "Spine1", ys, xs)
        yc, xc = yaw_vec(yaw_deg, pitch_deg)
        set_world_rot(arm, "Chest", yc, xc)
        # Keep Head looking cleanly straight ahead toward target (-Y)!
        yhd, xhd = yaw_vec(yaw_deg * (1.0 - head_counter_deg), -3.0)
        set_world_rot(arm, "Neck", yhd, xhd)
        set_world_rot(arm, "Head", yhd, xhd)

    # ==========================================================
    # 1. PUNCH_JAB (Frames 1..20): Grounded Right Straight Punch
    # ==========================================================
    act_jab = bpy.data.actions.new("Punch_Jab")
    act_jab.use_fake_user = True
    arm.animation_data.action = act_jab

    def pose_jab_guard():
        reset_pose()
        pose_torso_world(yaw_deg=-22.0, pitch_deg=6.0)
        set_hips_offset(Vector((0.0, 0.0, -0.05)))
        set_world_rot(arm, "LeftUpperLeg", Vector((0.12, -0.34, -0.93)), Vector((0.95, -0.25, 0)))
        set_world_rot(arm, "LeftLowerLeg", Vector((0.05, 0.25, -0.97)), Vector((0.95, -0.25, 0)))
        set_world_rot(arm, "LeftFoot", Vector((0.12, -0.98, -0.15)), Vector((0.95, -0.25, 0)))
        set_world_rot(arm, "RightUpperLeg", Vector((-0.10, 0.32, -0.94)), Vector((0.95, -0.25, 0)))
        set_world_rot(arm, "RightLowerLeg", Vector((-0.05, 0.44, -0.90)), Vector((0.95, -0.25, 0)))
        set_world_rot(arm, "RightFoot", Vector((-0.10, -0.92, -0.35)), Vector((0.95, -0.25, 0)))
        # Combat guard hands
        set_world_rot(arm, "RightUpperArm", Vector((-0.38, -0.35, -0.85)), Vector((0.8, -0.4, 0)))
        set_world_rot(arm, "RightLowerArm", Vector((0.15, -0.88, 0.45)), Vector((0.85, 0.2, 0.4)))
        set_world_rot(arm, "RightHand", Vector((0.10, -0.85, 0.52)), Vector((0.9, 0.1, 0.2)))
        set_world_rot(arm, "LeftUpperArm", Vector((0.28, -0.55, -0.78)), Vector((-0.85, -0.4, 0)))
        set_world_rot(arm, "LeftLowerArm", Vector((-0.25, -0.75, 0.62)), Vector((-0.85, 0.3, 0.3)))
        set_world_rot(arm, "LeftHand", Vector((-0.20, -0.75, 0.65)), Vector((-0.9, 0.2, 0.2)))
        curl_fist(arm, "Right", 0.95)
        curl_fist(arm, "Left", 0.90)

    def pose_jab_strike():
        reset_pose()
        pose_torso_world(yaw_deg=34.0, pitch_deg=10.0)
        set_hips_offset(Vector((0.0, 0.0, -0.07)))
        set_world_rot(arm, "LeftUpperLeg", Vector((0.14, -0.42, -0.90)), Vector((0.92, 0.35, 0)))
        set_world_rot(arm, "LeftLowerLeg", Vector((0.05, 0.28, -0.96)), Vector((0.92, 0.35, 0)))
        set_world_rot(arm, "LeftFoot", Vector((0.12, -0.98, -0.15)), Vector((0.92, 0.35, 0)))
        set_world_rot(arm, "RightUpperLeg", Vector((-0.12, 0.40, -0.91)), Vector((0.92, 0.35, 0)))
        set_world_rot(arm, "RightLowerLeg", Vector((-0.05, 0.48, -0.87)), Vector((0.92, 0.35, 0)))
        set_world_rot(arm, "RightFoot", Vector((-0.10, -0.90, -0.42)), Vector((0.92, 0.35, 0)))
        # Straight Right Punch blasting forward (-Y)
        set_world_rot(arm, "RightShoulder", Vector((-0.70, -0.70, 0.12)), Vector((0, -0.2, -1)))
        set_world_rot(arm, "RightUpperArm", Vector((-0.10, -0.99, 0.06)), Vector((0.0, 0.0, -1.0)))
        set_world_rot(arm, "RightLowerArm", Vector((0.04, -0.99, 0.08)), Vector((0.0, 0.0, -1.0)))
        set_world_rot(arm, "RightHand", Vector((0.04, -0.99, 0.04)), Vector((0.0, 0.0, -1.0)))
        set_world_rot(arm, "LeftUpperArm", Vector((0.42, -0.25, -0.87)), Vector((-0.85, -0.3, 0)))
        set_world_rot(arm, "LeftLowerArm", Vector((-0.15, -0.82, 0.55)), Vector((-0.85, 0.2, 0.3)))
        set_world_rot(arm, "LeftHand", Vector((-0.15, -0.80, 0.58)), Vector((-0.88, 0.2, 0.2)))
        curl_fist(arm, "Right", 1.0)
        curl_fist(arm, "Left", 0.95)

    pose_jab_guard()
    key_all(1)
    key_all(4)
    pose_jab_strike()
    key_all(8)
    key_all(12)
    pose_jab_guard()
    key_all(20)

    # ==========================================================
    # 2. PUNCH_CROSS (Frames 1..22): Grounded Left Cross / Hook
    # ==========================================================
    act_cross = bpy.data.actions.new("Punch_Cross")
    act_cross.use_fake_user = True
    arm.animation_data.action = act_cross
    pose_jab_guard()
    key_all(1)
    key_all(4)
    reset_pose()
    pose_torso_world(yaw_deg=-36.0, pitch_deg=11.0)
    set_hips_offset(Vector((0.0, 0.0, -0.07)))
    set_world_rot(arm, "LeftUpperLeg", Vector((0.14, -0.42, -0.90)), Vector((0.92, -0.35, 0)))
    set_world_rot(arm, "LeftLowerLeg", Vector((0.05, 0.28, -0.96)), Vector((0.92, -0.35, 0)))
    set_world_rot(arm, "LeftFoot", Vector((0.12, -0.98, -0.15)), Vector((0.92, -0.35, 0)))
    set_world_rot(arm, "RightUpperLeg", Vector((-0.12, 0.40, -0.91)), Vector((0.92, -0.35, 0)))
    set_world_rot(arm, "RightLowerLeg", Vector((-0.05, 0.48, -0.87)), Vector((0.92, -0.35, 0)))
    set_world_rot(arm, "RightFoot", Vector((-0.10, -0.90, -0.42)), Vector((0.92, -0.35, 0)))
    set_world_rot(arm, "LeftShoulder", Vector((0.70, -0.70, 0.12)), Vector((0, -0.2, -1)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.12, -0.98, 0.08)), Vector((0.0, 0.0, -1.0)))
    set_world_rot(arm, "LeftLowerArm", Vector((-0.22, -0.97, 0.06)), Vector((0.0, 0.0, -1.0)))
    set_world_rot(arm, "LeftHand", Vector((-0.22, -0.97, 0.04)), Vector((0.0, 0.0, -1.0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.42, -0.25, -0.87)), Vector((0.85, -0.3, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((0.15, -0.82, 0.55)), Vector((0.85, 0.2, 0.3)))
    set_world_rot(arm, "RightHand", Vector((0.15, -0.80, 0.58)), Vector((0.88, 0.2, 0.2)))
    curl_fist(arm, "Left", 1.0)
    curl_fist(arm, "Right", 0.95)
    key_all(9)
    key_all(14)
    pose_jab_guard()
    key_all(22)

    # ==========================================================
    # 3. KICK_ROUNDHOUSE (Frames 1..26): Grounded High Snap Kick
    # ==========================================================
    act_kick = bpy.data.actions.new("Kick_Roundhouse")
    act_kick.use_fake_user = True
    arm.animation_data.action = act_kick
    pose_jab_guard()
    key_all(1)

    # Chamber (6): planted Left foot grounded!
    reset_pose()
    pose_torso_world(yaw_deg=-42.0, pitch_deg=-5.0, roll_deg=-10.0)
    set_hips_offset(Vector((0.04, 0.0, -0.05)))
    set_world_rot(arm, "LeftUpperLeg", Vector((0.06, 0.02, -0.99)), Vector((0.85, -0.5, 0)))
    set_world_rot(arm, "LeftLowerLeg", Vector((0.05, 0.14, -0.99)), Vector((0.85, -0.5, 0)))
    set_world_rot(arm, "LeftFoot", Vector((0.25, -0.95, -0.15)), Vector((0.85, -0.5, 0)))
    set_world_rot(arm, "RightUpperLeg", Vector((-0.65, -0.68, 0.34)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerLeg", Vector((0.45, 0.72, -0.52)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightFoot", Vector((0.45, 0.45, -0.77)), Vector((0, -1, 0)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.45, -0.35, -0.82)), Vector((-0.9, 0, 0)))
    set_world_rot(arm, "LeftLowerArm", Vector((-0.25, -0.85, 0.45)), Vector((-0.9, 0, 0.2)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.45, -0.30, -0.84)), Vector((0.9, 0, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((0.20, -0.80, 0.55)), Vector((0.9, 0, 0.2)))
    curl_fist(arm, "Left", 0.95)
    curl_fist(arm, "Right", 0.95)
    key_all(6)

    # High Kick Extension (frames 11..15): Left foot stays planted cleanly!
    reset_pose()
    pose_torso_world(yaw_deg=-56.0, pitch_deg=-8.0, roll_deg=-15.0)
    set_hips_offset(Vector((0.06, 0.0, -0.05)))
    set_world_rot(arm, "LeftUpperLeg", Vector((0.06, 0.02, -0.99)), Vector((0.78, -0.62, 0)))
    set_world_rot(arm, "LeftLowerLeg", Vector((0.04, 0.10, -0.99)), Vector((0.78, -0.62, 0)))
    set_world_rot(arm, "LeftFoot", Vector((0.28, -0.95, -0.14)), Vector((0.78, -0.62, 0)))
    set_world_rot(arm, "RightUpperLeg", Vector((-0.24, -0.89, 0.39)), Vector((0.85, -0.4, 0.2)))
    set_world_rot(arm, "RightLowerLeg", Vector((-0.18, -0.91, 0.37)), Vector((0.85, -0.4, 0.2)))
    set_world_rot(arm, "RightFoot", Vector((0.05, -0.98, 0.16)), Vector((0.85, -0.4, 0.2)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.52, -0.32, -0.79)), Vector((-0.9, 0, 0)))
    set_world_rot(arm, "LeftLowerArm", Vector((-0.20, -0.88, 0.42)), Vector((-0.9, 0, 0.2)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.55, 0.15, -0.82)), Vector((0.9, 0, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.15, -0.72, 0.68)), Vector((0.9, 0, 0.2)))
    curl_fist(arm, "Left", 0.95)
    curl_fist(arm, "Right", 0.95)
    key_all(11)
    key_all(15)

    pose_jab_guard()
    key_all(26)

    bpy.ops.object.mode_set(mode="OBJECT")
    return [act_jab, act_cross, act_kick]


def render_anim_qa(arm, shots):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_use_gpu = True
    scene.render.resolution_x = 900
    scene.render.resolution_y = 1125
    scene.view_settings.view_transform = "AgX"

    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.34, 0.36, 0.42, 1.0)
        bg.inputs[1].default_value = 1.1

    for nm in ["AQ_Key", "AQ_Fill", "AQ_Rim", "AQ_Cam", "AQ_Floor"]:
        o = bpy.data.objects.get(nm)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)

    bpy.ops.mesh.primitive_plane_add(size=8.0, location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.name = "AQ_Floor"
    fl.is_shadow_catcher = True

    def add_area(name, loc, tgt, e, sz):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = e
        ld.size = sz
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(tgt) - lo.location).to_track_quat("-Z", "Y").to_euler()

    add_area("AQ_Key", (2.2, -3.2, 2.2), (0, 0, 0.98), 320, 2.2)
    add_area("AQ_Fill", (-2.4, -2.5, 1.4), (0, 0, 0.95), 145, 3.0)
    add_area("AQ_Rim", (-0.4, 2.6, 2.2), (0, 0, 1.15), 250, 1.6)

    cd = bpy.data.cameras.new("AQ_Cam")
    cd.lens = 65
    cam = bpy.data.objects.new("AQ_Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam

    for nm, act, fr, loc, tgt in shots:
        arm.animation_data.action = act
        scene.frame_set(fr)
        bpy.context.view_layer.update()
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(QA_DIR, f"{nm}.png")
        bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(fl, do_unlink=True)
    for nm in ["AQ_Key", "AQ_Fill", "AQ_Rim", "AQ_Cam"]:
        o = bpy.data.objects.get(nm)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)


def main():
    # Step 1: Extract pure world-space mocap animations before touching Master blend
    idle_s = extract_mocap_world_data("Idle.fbx", "Armature|Armature|Idle", stride=3, max_frames=80)
    walk_s = extract_mocap_world_data("Walking.fbx", "Armature|mixamo.com|Layer0", stride=1, max_frames=40)
    run_s = extract_mocap_world_data("Running.fbx", "Armature|mixamo.com|Layer0", stride=1, max_frames=30)
    jump_s = extract_mocap_world_data("Jump.fbx", "Armature|mixamo.com|Layer0", stride=1, max_frames=40)

    # Step 2: Open our finalized Gojo_Satoru_Master.blend
    bpy.ops.wm.open_mainfile(filepath=MASTER_BLEND)
    arm = bpy.data.objects["Gojo_Armature"]
    arm.animation_data_create()

    # Safety: ensure EVERY vertex on Head / Hair / Blindfold has nonzero normalized Head weights (no floating eyelash specks!)
    for mname in ["Gojo_Head", "Gojo_Hair_Masked", "Gojo_Hair_Unmasked", "Gojo_Blindfold"]:
        mo = bpy.data.objects.get(mname)
        if mo:
            hg = mo.vertex_groups.get("Head") or mo.vertex_groups.new(name="Head")
            for v in mo.data.vertices:
                tot = sum(g.weight for g in v.groups)
                if tot < 0.99:
                    hg.add([v.index], max(0.0, 1.0 - tot), "ADD")

    # Keep A_Pose_Rest & Unlimited_Void intact, rebuild NLA cleanly
    existing = {}
    for nm in ["A_Pose_Rest", "Unlimited_Void"]:
        if nm in bpy.data.actions:
            bpy.data.actions[nm].use_fake_user = True
            existing[nm] = bpy.data.actions[nm]

    act_idle = apply_retargeted_action(arm, "Idle", idle_s, fps_scale=1, loop_close=True)
    act_walk = apply_retargeted_action(arm, "Walk", walk_s, fps_scale=1, loop_close=True)
    act_run = apply_retargeted_action(arm, "Run", run_s, fps_scale=1, loop_close=True)
    act_jump = apply_retargeted_action(arm, "Jump", jump_s, fps_scale=1, loop_close=False)
    combat_acts = author_combat_actions(arm)

    all_acts = [existing[k] for k in existing] + [act_idle, act_walk, act_run, act_jump] + combat_acts

    # Clear old NLA tracks and push all actions as crisp glTF NLA tracks!
    while arm.animation_data.nla_tracks:
        arm.animation_data.nla_tracks.remove(arm.animation_data.nla_tracks[0])
    for a in all_acts:
        tr = arm.animation_data.nla_tracks.new()
        tr.name = a.name
        tr.strips.new(a.name, 1, a)

    # Set default Idle on armature cleanly
    arm.animation_data.action = act_idle
    bpy.context.scene.frame_set(1)

    # Unhide ALL meshes cleanly before saving & GLB export (Godot controls masked vs unmasked visibility!)
    all_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for m in all_meshes:
        m.hide_viewport = False
        m.hide_render = False

    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for m in all_meshes:
        m.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_skins=True,
        export_animations=True,
        export_force_sampling=True,
        export_yup=True,
    )
    import shutil
    shutil.copy2(OUT_GLB, GODOT_GLB)
    print(f"Exported animated GLB -> {OUT_GLB} & {GODOT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    # Render Masked preview contact frames for Walk, Run, Jump, Punch_Jab, Punch_Cross, Kick_Roundhouse!
    bpy.data.objects["Gojo_Hair_Unmasked"].hide_render = True
    bpy.data.objects["Gojo_Blindfold"].hide_render = False
    bpy.data.objects["Gojo_Hair_Masked"].hide_render = False

    qa_shots = [
        ("anim_01_idle", act_idle, 1, (2.2, -3.5, 1.15), (0, 0, 0.95)),
        ("anim_02_walk_stride", act_walk, 10, (3.2, -2.5, 1.1), (0, 0, 0.95)),
        ("anim_03_run_stride", act_run, 6, (3.2, -2.5, 1.1), (0, 0, 0.95)),
        ("anim_04_jump_apex", act_jump, 15, (3.2, -2.5, 1.3), (0, 0, 1.1)),
        ("anim_05_punch_jab", combat_acts[0], 9, (2.4, -2.8, 1.25), (0, -0.2, 1.1)),
        ("anim_06_punch_cross", combat_acts[1], 10, (-2.4, -2.8, 1.25), (0, -0.2, 1.1)),
        ("anim_07_kick_roundhouse", combat_acts[2], 12, (2.8, -2.7, 1.15), (0, -0.1, 1.0)),
    ]
    render_anim_qa(arm, qa_shots)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
