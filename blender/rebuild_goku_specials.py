"""Rebuild Goku (`web/assets/goku_game.glb`) cleanly from `imported_raw/goku.glb`:
- Clear broken raw Sketchfab clips (`01-OSSU`, `02-STANCE`, `03-KAMEHAMEHA`)
- Keep upright normalized `Idle` + Gojo-retargeted `Walk`, `Run`, `Jump`, `Punch_Jab`, `Punch_Cross`, `Kick_Roundhouse`
- Implement brand-new world-space FK/IK special power animations from scratch:
  `Guard_Block`, `Kamehameha`, `Spirit_Bomb`, `Kaioken`, `Ki_Barrage`, `Dragon_Fist`, `Hit_Flinch`, `KO_Fall`
"""

import os
import sys
import math
import bpy
from mathutils import Vector, Matrix, Quaternion

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from fine_tune_rigged_fighters import (
    RAW_DIR,
    WEB_ASSETS,
    QA_DIR,
    save_pose,
    restore_pose,
    eval_meshes_bbox,
    normalize_root_container,
    pack_all_images,
    extract_gojo_motion_samples,
    retarget_clips_onto_arm,
    render_pose,
)


def _lerp(a, b, u):
    return a + (b - a) * u


def _smoothstep(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3.0 - 2.0 * u)


def _lerp_vec(v0, v1, u):
    if v0 is None or v1 is None:
        return v1 if v0 is None else v0
    out = Vector((_lerp(v0.x, v1.x, u), _lerp(v0.y, v1.y, u), _lerp(v0.z, v1.z, u)))
    if out.length > 1e-5:
        out.normalize()
    return out


def _eval_track(keyframes, frame):
    """Interpolates sorted [(frame, dict_of_params), ...] smoothly."""
    if frame <= keyframes[0][0]:
        return dict(keyframes[0][1])
    if frame >= keyframes[-1][0]:
        return dict(keyframes[-1][1])
    for i in range(len(keyframes) - 1):
        f0, d0 = keyframes[i]
        f1, d1 = keyframes[i + 1]
        if f0 <= frame <= f1:
            u = _smoothstep((frame - f0) / max(1e-5, (f1 - f0)))
            res = {}
            keys = set(d0.keys()) | set(d1.keys())
            for k in keys:
                a = d0.get(k, 0.0 if not isinstance(d1.get(k), Vector) else None)
                b = d1.get(k, 0.0 if not isinstance(d0.get(k), Vector) else None)
                if isinstance(a, Vector) or isinstance(b, Vector):
                    res[k] = _lerp_vec(a, b, u)
                else:
                    res[k] = _lerp(float(a), float(b), u)
            return res
    return {}


def _bake_world_action(arm, act_name, total_frames, keyframes, frame_step=1, loop=False, base_pose=None):
    """Builds a clean Blender Action onto `arm` keeping `root_01`/`hips_02` upright from Idle frame 1."""
    if base_pose:
        restore_pose(arm, base_pose)
    idle_act = bpy.data.actions.get("Idle")
    arm.animation_data_create()
    arm.animation_data.action = idle_act
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    # Determine canonical character-space world basis (Right, Forward, Up) directly from Idle pose!
    arm_w_mat = arm.matrix_world.to_3x3().normalized()
    l_pos = arm.matrix_world @ arm.pose.bones["upper_arm.L_020"].head
    r_pos = arm.matrix_world @ arm.pose.bones["upper_arm.R_039"].head
    basis_up = Vector((0.0, 0.0, 1.0))
    basis_left = Vector((l_pos.x - r_pos.x, l_pos.y - r_pos.y, 0.0)).normalized()
    basis_right = -basis_left
    basis_fwd = basis_left.cross(basis_up).normalized()
    # Flip check: after normalize_root_container, hero faces -Y -> fwd.y < 0
    if basis_fwd.y > 0.0:
        basis_fwd = -basis_fwd

    def to_world_dir(r, f, u):
        v = basis_right * r + basis_fwd * f + basis_up * u
        return v.normalized() if v.length > 1e-5 else basis_fwd.copy()

    # Snapshot Idle world orientations, local transforms, and bone longitudinal axes
    dst_idle_world = {}
    dst_idle_local_q = {}
    dst_idle_local_loc = {}
    dst_idle_bone_axis = {}
    for b in arm.data.bones:
        pb = arm.pose.bones[b.name]
        wmat = (arm.matrix_world @ pb.matrix).to_3x3().normalized()
        dst_idle_world[b.name] = wmat
        dst_idle_local_q[b.name] = (
            pb.rotation_euler.to_quaternion() if pb.rotation_mode != "QUATERNION" else pb.rotation_quaternion.copy()
        )
        dst_idle_local_loc[b.name] = pb.location.copy()
        dir_vec = (arm.matrix_world @ pb.tail) - (arm.matrix_world @ pb.head)
        dst_idle_bone_axis[b.name] = dir_vec.normalized() if dir_vec.length > 1e-5 else Vector((0.0, 0.0, 1.0))

    # Compute rest relative transforms
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dst_rest_world = {b.name: (arm.matrix_world @ b.matrix_local).to_3x3().normalized() for b in arm.data.bones}
    dst_rest_rel = {
        b.name: (
            (dst_rest_world[b.parent.name].inverted() @ dst_rest_world[b.name])
            if b.parent
            else (arm_w_mat.inverted() @ dst_rest_world[b.name])
        )
        for b in arm.data.bones
    }
    bone_order = []
    def visit(bn):
        bone_order.append(bn.name)
        for ch in bn.children:
            visit(ch)
    for b in arm.data.bones:
        if b.parent is None:
            visit(b)

    # Calculate world-scale of hips_02 parent (`root_01`) so `hips_drop` meters convert cleanly
    hips_pb = arm.pose.bones["hips_02"]
    hips_parent_scale = (arm.matrix_world @ hips_pb.parent.matrix).to_scale().length / math.sqrt(3.0) if hips_pb.parent else arm.matrix_world.to_scale().length / math.sqrt(3.0)
    hips_parent_rot = (arm.matrix_world @ hips_pb.parent.matrix).to_3x3().normalized() if hips_pb.parent else arm_w_mat
    hips_loc_delta_up = hips_parent_rot.inverted() @ (basis_up / max(1e-5, hips_parent_scale))
    hips_loc_delta_fwd = hips_parent_rot.inverted() @ (basis_fwd / max(1e-5, hips_parent_scale))

    arm.data.pose_position = "POSE"
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    if bpy.data.actions.get(act_name):
        bpy.data.actions.remove(bpy.data.actions[act_name])
    act = bpy.data.actions.new(act_name)
    act.use_fake_user = True
    arm.animation_data.action = act

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    def rot_around(axis_w, deg):
        return Quaternion(axis_w, math.radians(deg)).to_matrix()

    for fr in range(1, total_frames + 1, frame_step):
        p = _eval_track(keyframes, fr)
        torso_delta_s = rot_around(basis_left, p.get("spine_pitch", 0.0)) @ rot_around(basis_up, p.get("spine_yaw", 0.0)) @ rot_around(basis_fwd, p.get("spine_roll", 0.0))
        torso_delta_c = rot_around(basis_left, p.get("chest_pitch", 0.0)) @ rot_around(basis_up, p.get("chest_yaw", 0.0)) @ torso_delta_s
        head_delta = rot_around(basis_left, p.get("head_pitch", 0.0)) @ rot_around(basis_up, p.get("head_yaw", 0.0)) @ torso_delta_c

        aim_dirs = {}
        for key, bone in [
            ("ul", "upper_arm.L_020"),
            ("fl", "lower_arm.L_021"),
            ("hl", "hand.L_022"),
            ("ur", "upper_arm.R_039"),
            ("fr", "lower_arm.R_040"),
            ("hr", "hand.R_041"),
            ("thl", "upper_leg.L_062"),
            ("shl", "lower_leg.L_063"),
            ("thr", "upper_leg.R_066"),
            ("shr", "lower_leg.R_067"),
        ]:
            v = p.get(key)
            if v is not None:
                aim_dirs[bone] = to_world_dir(v.x, v.y, v.z)

        cur_world = {}
        for bname in bone_order:
            pb = arm.pose.bones[bname]
            parent_w = cur_world[pb.parent.name] if pb.parent else arm_w_mat
            r_rest_w = parent_w @ dst_rest_rel[bname]

            if bname in ("_rootJoint", "root_01"):
                pb.rotation_quaternion = dst_idle_local_q[bname]
                pb.location = dst_idle_local_loc[bname]
                cur_world[bname] = r_rest_w @ dst_idle_local_q[bname].to_matrix()
                pb.keyframe_insert(data_path="location", frame=fr)
            elif bname == "hips_02":
                hips_rot = rot_around(basis_left, p.get("hips_pitch", 0.0)) @ rot_around(basis_up, p.get("hips_yaw", 0.0))
                target_w = hips_rot @ dst_idle_world[bname]
                pb.rotation_quaternion = (r_rest_w.inverted() @ target_w).to_quaternion()
                dz = p.get("hips_z", 0.0)
                df = p.get("hips_fwd", 0.0)
                pb.location = dst_idle_local_loc[bname] + hips_loc_delta_up * dz + hips_loc_delta_fwd * df
                cur_world[bname] = target_w
                pb.keyframe_insert(data_path="location", frame=fr)
            elif bname in ("spine_03",):
                target_w = torso_delta_s @ dst_idle_world[bname]
                pb.rotation_quaternion = (r_rest_w.inverted() @ target_w).to_quaternion()
                cur_world[bname] = target_w
            elif bname in ("chest_04",):
                target_w = torso_delta_c @ dst_idle_world[bname]
                pb.rotation_quaternion = (r_rest_w.inverted() @ target_w).to_quaternion()
                cur_world[bname] = target_w
            elif bname in ("neck_05", "head_06"):
                target_w = head_delta @ dst_idle_world[bname]
                pb.rotation_quaternion = (r_rest_w.inverted() @ target_w).to_quaternion()
                cur_world[bname] = target_w
            elif bname in aim_dirs:
                q_sw = dst_idle_bone_axis[bname].rotation_difference(aim_dirs[bname])
                # Preserve natural elbow/knee bend twist relative to torso yaw if forearm/arm
                twist = torso_delta_c if "arm" in bname or "hand" in bname else Matrix.Identity(3)
                target_w = q_sw.to_matrix() @ dst_idle_world[bname]
                # Lightly bias palm/hand roll if specified
                pb.rotation_quaternion = (r_rest_w.inverted() @ target_w).to_quaternion()
                cur_world[bname] = target_w
            else:
                pb.rotation_quaternion = dst_idle_local_q[bname]
                cur_world[bname] = r_rest_w @ dst_idle_local_q[bname].to_matrix()
            pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)

    bpy.ops.object.mode_set(mode="OBJECT")
    return act


def build_goku_with_fresh_specials():
    print("\n=== Clearing old Goku clips & implementing fresh Special Power Animations ===")
    gojo_clips = extract_gojo_motion_samples()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW_DIR, "goku.glb"))
    for o in list(bpy.data.objects):
        if o.type == "MESH" and "icosphere" in o.name.lower():
            bpy.data.objects.remove(o, do_unlink=True)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    base_pose = save_pose(arm)

    # Clear broken raw animations (`01-OSSU`, `02-STANCE`, `03-KAMEHAMEHA`), keep ONLY `00-IDLE` -> `Idle`
    for act in list(bpy.data.actions):
        if act.name == "00-IDLE":
            act.name = "Idle"
            act.use_fake_user = True
        else:
            bpy.data.actions.remove(act)

    normalize_root_container(
        arm, 1.78, "Idle", 1,
        left_bone="upper_arm.L_020", right_bone="upper_arm.R_039", base_pose=base_pose
    )

    goku_to_gojo = {
        "spine_03": "Spine", "chest_04": "Chest",
        "neck_05": "Neck", "head_06": "Head",
        "shoulder.L_019": "LeftShoulder", "upper_arm.L_020": "LeftUpperArm",
        "lower_arm.L_021": "LeftLowerArm", "hand.L_022": "LeftHand",
        "shoulder.R_038": "RightShoulder", "upper_arm.R_039": "RightUpperArm",
        "lower_arm.R_040": "RightLowerArm", "hand.R_041": "RightHand",
        "upper_leg.L_062": "LeftUpperLeg", "lower_leg.L_063": "LeftLowerLeg",
        "foot.L_064": "LeftFoot",
        "upper_leg.R_066": "RightUpperLeg", "lower_leg.R_067": "RightLowerLeg",
        "foot.R_068": "RightFoot",
    }
    retarget_clips_onto_arm(arm, gojo_clips, goku_to_gojo, base_idle_name="Idle", base_pose=base_pose)

    # Vector helper: V(right, forward, up) in Goku's normalized character space!
    def V(r, f, u):
        return Vector((r, f, u))

    # Snapshot base upright `00-IDLE` (`Idle`) FIRST with clean `restore_pose` before any action mutates bones
    _bake_world_action(arm, "Idle_Clean", 24, [
        (1, {"hips_z": 0.0}),
        (12, {"hips_z": -0.012, "spine_pitch": 1.2, "chest_pitch": 1.2}),
        (24, {"hips_z": 0.0}),
    ], loop=True, base_pose=base_pose)

    # 1. Guard_Block: Tucked athletic forearm block
    _bake_world_action(arm, "Guard_Block", 24, [
        (1, {
            "hips_z": -0.08, "spine_pitch": 8, "chest_pitch": 12, "chest_yaw": -14,
            "ul": V(-0.22, 0.72, -0.42), "fl": V(0.32, 0.45, 0.84), "hl": V(0.35, 0.35, 0.85),
            "ur": V(-0.18, 0.78, -0.32), "fr": V(-0.22, 0.55, 0.80), "hr": V(-0.25, 0.40, 0.85),
            "thl": V(-0.22, 0.34, -0.90), "shl": V(-0.14, -0.34, -0.92),
            "thr": V(0.24, -0.18, -0.95), "shr": V(0.16, -0.40, -0.90),
        }),
        (24, {
            "hips_z": -0.09, "spine_pitch": 10, "chest_pitch": 13, "chest_yaw": -14,
            "ul": V(-0.22, 0.72, -0.42), "fl": V(0.32, 0.45, 0.84), "hl": V(0.35, 0.35, 0.85),
            "ur": V(-0.18, 0.78, -0.32), "fr": V(-0.22, 0.55, 0.80), "hr": V(-0.25, 0.40, 0.85),
            "thl": V(-0.22, 0.34, -0.90), "shl": V(-0.14, -0.34, -0.92),
            "thr": V(0.24, -0.18, -0.95), "shr": V(0.16, -0.40, -0.90),
        }),
    ])

    # 2. Kamehameha: Iconic right-hip cupped charge -> explosive double-palm forward beam fire
    _bake_world_action(arm, "Kamehameha", 42, [
        (1, {"hips_z": 0.0}),
        (8, {
            "hips_z": -0.16, "hips_fwd": -0.05, "hips_yaw": -16, "spine_pitch": 12, "chest_pitch": 14, "chest_yaw": -40, "head_yaw": 34, "head_pitch": -4,
            "ul": V(0.46, 0.56, -0.68), "fl": V(0.76, -0.40, -0.18), "hl": V(0.72, -0.30, -0.10),
            "ur": V(0.56, -0.44, -0.70), "fr": V(-0.22, 0.72, 0.65), "hr": V(-0.24, 0.68, 0.68),
            "thl": V(-0.34, 0.42, -0.84), "shl": V(-0.24, -0.36, -0.90),
            "thr": V(0.34, -0.14, -0.92), "shr": V(0.22, -0.48, -0.85),
        }),
        (16, {
            "hips_z": -0.18, "hips_fwd": -0.06, "hips_yaw": -18, "spine_pitch": 14, "chest_pitch": 16, "chest_yaw": -44, "head_yaw": 38, "head_pitch": -6,
            "ul": V(0.48, 0.58, -0.66), "fl": V(0.78, -0.42, -0.16), "hl": V(0.74, -0.32, -0.08),
            "ur": V(0.58, -0.46, -0.67), "fr": V(-0.24, 0.74, 0.62), "hr": V(-0.26, 0.70, 0.64),
            "thl": V(-0.36, 0.44, -0.82), "shl": V(-0.26, -0.38, -0.88),
            "thr": V(0.36, -0.16, -0.90), "shr": V(0.24, -0.50, -0.82),
        }),
        (21, {
            "hips_z": -0.10, "hips_fwd": 0.16, "hips_yaw": 0, "spine_pitch": 14, "chest_pitch": 18, "chest_yaw": 0, "head_yaw": 0, "head_pitch": -10,
            "ul": V(-0.06, 0.98, 0.14), "fl": V(0.10, 0.99, 0.10), "hl": V(0.10, 0.98, 0.12),
            "ur": V(0.06, 0.98, 0.14), "fr": V(-0.10, 0.99, 0.10), "hr": V(-0.10, 0.98, 0.12),
            "thl": V(-0.24, 0.46, -0.85), "shl": V(-0.18, -0.26, -0.95),
            "thr": V(0.24, -0.42, -0.87), "shr": V(0.18, -0.58, -0.79),
        }),
        (34, {
            "hips_z": -0.10, "hips_fwd": 0.16, "hips_yaw": 0, "spine_pitch": 13, "chest_pitch": 16, "chest_yaw": 0, "head_yaw": 0, "head_pitch": -8,
            "ul": V(-0.06, 0.98, 0.12), "fl": V(0.09, 0.99, 0.10), "hl": V(0.09, 0.98, 0.10),
            "ur": V(0.06, 0.98, 0.12), "fr": V(-0.09, 0.99, 0.10), "hr": V(-0.09, 0.98, 0.10),
            "thl": V(-0.24, 0.46, -0.85), "shl": V(-0.18, -0.26, -0.95),
            "thr": V(0.24, -0.42, -0.87), "shr": V(0.18, -0.58, -0.79),
        }),
        (42, {"hips_z": 0.0}),
    ])

    # 3. Spirit_Bomb: Arms swept wide & high skyward, head tilted up -> powerful two-hand forward throw
    _bake_world_action(arm, "Spirit_Bomb", 48, [
        (1, {"hips_z": 0.0}),
        (12, {
            "hips_z": -0.07, "spine_pitch": -6, "chest_pitch": -8, "head_pitch": -26,
            "ul": V(-0.62, 0.12, 0.77), "fl": V(-0.18, 0.10, 0.98), "hl": V(-0.12, 0.10, 0.98),
            "ur": V(0.62, 0.12, 0.77), "fr": V(0.18, 0.10, 0.98), "hr": V(0.12, 0.10, 0.98),
            "thl": V(-0.26, 0.14, -0.95), "shl": V(-0.20, -0.18, -0.96),
            "thr": V(0.26, 0.14, -0.95), "shr": V(0.20, -0.18, -0.96),
        }),
        (28, {
            "hips_z": -0.05, "spine_pitch": -8, "chest_pitch": -10, "head_pitch": -30,
            "ul": V(-0.56, 0.14, 0.81), "fl": V(-0.14, 0.10, 0.98), "hl": V(-0.10, 0.10, 0.98),
            "ur": V(0.56, 0.14, 0.81), "fr": V(0.14, 0.10, 0.98), "hr": V(0.10, 0.10, 0.98),
            "thl": V(-0.26, 0.14, -0.95), "shl": V(-0.20, -0.18, -0.96),
            "thr": V(0.26, 0.14, -0.95), "shr": V(0.20, -0.18, -0.96),
        }),
        (36, {
            "hips_z": -0.12, "hips_fwd": 0.14, "spine_pitch": 16, "chest_pitch": 20, "head_pitch": -6,
            "ul": V(-0.12, 0.92, -0.36), "fl": V(0.08, 0.92, -0.38), "hl": V(0.08, 0.90, -0.40),
            "ur": V(0.12, 0.92, -0.36), "fr": V(-0.08, 0.92, -0.38), "hr": V(-0.08, 0.90, -0.40),
            "thl": V(-0.24, 0.44, -0.86), "shl": V(-0.18, -0.26, -0.95),
            "thr": V(0.24, -0.38, -0.89), "shr": V(0.18, -0.54, -0.82),
        }),
        (48, {"hips_z": 0.0}),
    ])

    # 4. Kaioken: Tight inward power coil -> explosive chest-upward aura roar
    _bake_world_action(arm, "Kaioken", 36, [
        (1, {"hips_z": 0.0}),
        (9, {
            "hips_z": -0.18, "spine_pitch": 16, "chest_pitch": 20, "head_pitch": 14,
            "ul": V(-0.46, 0.48, -0.74), "fl": V(0.36, 0.72, 0.58), "hl": V(0.36, 0.68, 0.62),
            "ur": V(0.46, 0.48, -0.74), "fr": V(-0.36, 0.72, 0.58), "hr": V(-0.36, 0.68, 0.62),
            "thl": V(-0.34, 0.38, -0.86), "shl": V(-0.24, -0.42, -0.87),
            "thr": V(0.34, 0.38, -0.86), "shr": V(0.24, -0.42, -0.87),
        }),
        (16, {
            "hips_z": -0.10, "spine_pitch": -10, "chest_pitch": -14, "head_pitch": -22,
            "ul": V(-0.78, -0.34, -0.52), "fl": V(-0.38, 0.58, -0.72), "hl": V(-0.32, 0.54, -0.76),
            "ur": V(0.78, -0.34, -0.52), "fr": V(0.38, 0.58, -0.72), "hr": V(0.32, 0.54, -0.76),
            "thl": V(-0.32, 0.24, -0.92), "shl": V(-0.24, -0.30, -0.92),
            "thr": V(0.32, 0.24, -0.92), "shr": V(0.24, -0.30, -0.92),
        }),
        (27, {
            "hips_z": -0.09, "spine_pitch": -9, "chest_pitch": -12, "head_pitch": -18,
            "ul": V(-0.76, -0.30, -0.56), "fl": V(-0.36, 0.60, -0.70), "hl": V(-0.30, 0.56, -0.75),
            "ur": V(0.76, -0.30, -0.56), "fr": V(0.36, 0.60, -0.70), "hr": V(0.30, 0.56, -0.75),
            "thl": V(-0.32, 0.24, -0.92), "shl": V(-0.24, -0.30, -0.92),
            "thr": V(0.32, 0.24, -0.92), "shr": V(0.24, -0.30, -0.92),
        }),
        (36, {"hips_z": 0.0}),
    ])

    # 5. Ki_Barrage: Alternating snappy left-right rapid forward palm fire
    _bake_world_action(arm, "Ki_Barrage", 28, [
        (1, {"hips_z": -0.08}),
        (5, {
            "hips_z": -0.10, "chest_pitch": 10, "chest_yaw": 18,
            "ul": V(-0.12, 0.96, 0.18), "fl": V(0.02, 0.98, 0.18), "hl": V(0.0, 0.98, 0.18),
            "ur": V(0.45, -0.22, -0.86), "fr": V(-0.18, 0.92, 0.34),
        }),
        (11, {
            "hips_z": -0.10, "chest_pitch": 10, "chest_yaw": -18,
            "ul": V(-0.45, -0.22, -0.86), "fl": V(0.18, 0.92, 0.34),
            "ur": V(0.12, 0.96, 0.18), "fr": V(-0.02, 0.98, 0.18), "hr": V(0.0, 0.98, 0.18),
        }),
        (17, {
            "hips_z": -0.10, "chest_pitch": 11, "chest_yaw": 20,
            "ul": V(-0.12, 0.96, 0.22), "fl": V(0.02, 0.98, 0.20),
            "ur": V(0.45, -0.22, -0.86), "fr": V(-0.18, 0.92, 0.34),
        }),
        (22, {
            "hips_z": -0.10, "chest_pitch": 11, "chest_yaw": -20,
            "ul": V(-0.45, -0.22, -0.86), "fl": V(0.18, 0.92, 0.34),
            "ur": V(0.12, 0.96, 0.22), "fr": V(-0.02, 0.98, 0.20),
        }),
        (28, {"hips_z": 0.0}),
    ])

    # 6. Dragon_Fist: Deep windup -> explosive soaring right golden dragon punch
    _bake_world_action(arm, "Dragon_Fist", 34, [
        (1, {"hips_z": 0.0}),
        (9, {
            "hips_z": -0.16, "hips_fwd": -0.06, "spine_pitch": 12, "chest_pitch": 12, "chest_yaw": -36, "head_yaw": 30,
            "ul": V(-0.22, 0.92, 0.30), "fl": V(-0.12, 0.94, 0.32),
            "ur": V(0.58, -0.62, -0.52), "fr": V(0.28, 0.88, 0.36),
            "thl": V(-0.30, 0.38, -0.88), "shl": V(-0.20, -0.34, -0.92),
            "thr": V(0.32, -0.26, -0.91), "shr": V(0.22, -0.52, -0.82),
        }),
        (17, {
            "hips_z": 0.08, "hips_fwd": 0.16, "spine_pitch": 12, "chest_pitch": 18, "chest_yaw": 24, "head_yaw": -18,
            "ul": V(-0.56, -0.68, -0.46), "fl": V(-0.28, -0.40, -0.86),
            "ur": V(0.06, 0.95, 0.30), "fr": V(0.04, 0.95, 0.30), "hr": V(0.04, 0.95, 0.30),
            "thl": V(-0.18, 0.56, -0.80), "shl": V(-0.14, -0.34, -0.93),
            "thr": V(0.22, -0.52, -0.82), "shr": V(0.18, -0.66, -0.72),
        }),
        (26, {
            "hips_z": 0.04, "hips_fwd": 0.12, "spine_pitch": 10, "chest_pitch": 14, "chest_yaw": 18,
            "ul": V(-0.52, -0.60, -0.58), "fl": V(-0.25, -0.35, -0.88),
            "ur": V(0.08, 0.96, 0.24), "fr": V(0.06, 0.96, 0.24),
            "thl": V(-0.22, 0.42, -0.88), "thr": V(0.22, -0.44, -0.87),
        }),
        (34, {"hips_z": 0.0}),
    ])

    # 7. Hit_Flinch & KO_Fall: Ground-safe stagger & knockdown
    _bake_world_action(arm, "Hit_Flinch", 14, [
        (1, {"hips_z": 0.0}),
        (5, {
            "hips_z": -0.06, "hips_fwd": -0.08, "spine_pitch": -14, "chest_pitch": -18, "head_pitch": -24,
            "ul": V(-0.55, 0.15, -0.82), "fl": V(-0.35, 0.60, -0.70),
            "ur": V(0.55, 0.15, -0.82), "fr": V(0.35, 0.60, -0.70),
        }),
        (14, {"hips_z": 0.0}),
    ])
    _bake_world_action(arm, "KO_Fall", 22, [
        (1, {"hips_z": 0.0}),
        (10, {"hips_z": -0.26, "hips_fwd": -0.10, "hips_pitch": -22, "spine_pitch": -18, "chest_pitch": -20, "head_pitch": -22}),
        (22, {
            "hips_z": -0.42, "hips_fwd": -0.14, "hips_pitch": -48, "spine_pitch": -24, "chest_pitch": -18,
            "ul": V(-0.62, -0.20, -0.75), "ur": V(0.62, -0.20, -0.75),
            "thl": V(-0.22, 0.72, -0.66), "thr": V(0.22, 0.72, -0.66),
        }),
    ])

    raw_idle = bpy.data.actions.get("Idle")
    if raw_idle:
        bpy.data.actions.remove(raw_idle)
    clean_idle = bpy.data.actions["Idle_Clean"]
    clean_idle.name = "Idle"
    clean_idle.use_fake_user = True

    def _stabilize_combat_head(arm_obj, clip_names, max_deg=4.5, chest_follow=0.14):
        """Locks neck_05/head_06 steadily toward upright Idle gaze while keeping punch/kick/run torso motion."""
        idle_a = bpy.data.actions["Idle"]
        restore_pose(arm_obj, base_pose)
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = idle_a
        bpy.context.scene.frame_set(1)
        bpy.context.view_layer.update()

        arm_w3 = arm_obj.matrix_world.to_3x3().normalized()
        idle_chest_w = (arm_obj.matrix_world @ arm_obj.pose.bones["chest_04"].matrix).to_3x3().normalized()
        idle_neck_w = (arm_obj.matrix_world @ arm_obj.pose.bones["neck_05"].matrix).to_3x3().normalized()
        idle_head_w = (arm_obj.matrix_world @ arm_obj.pose.bones["head_06"].matrix).to_3x3().normalized()

        arm_obj.data.pose_position = "REST"
        bpy.context.view_layer.update()
        rest_w = {b.name: (arm_obj.matrix_world @ b.matrix_local).to_3x3().normalized() for b in arm_obj.data.bones}
        neck_rel = rest_w["chest_04"].inverted() @ rest_w["neck_05"]
        head_rel = rest_w["neck_05"].inverted() @ rest_w["head_06"]
        arm_obj.data.pose_position = "POSE"
        bpy.context.view_layer.update()

        id_q = Quaternion((1.0, 0.0, 0.0, 0.0))
        max_rad = math.radians(max_deg)

        for cname in clip_names:
            act = bpy.data.actions.get(cname)
            if not act:
                continue
            restore_pose(arm_obj, base_pose)
            arm_obj.animation_data.action = act
            f0 = int(round(act.frame_range[0]))
            f1 = int(round(act.frame_range[1]))
            bpy.context.view_layer.objects.active = arm_obj
            bpy.ops.object.mode_set(mode="POSE")
            for pb in (arm_obj.pose.bones["neck_05"], arm_obj.pose.bones["head_06"]):
                pb.rotation_mode = "QUATERNION"

            prev_qn = None
            prev_qh = None
            for fr in range(f0, f1 + 1):
                bpy.context.scene.frame_set(fr)
                bpy.context.view_layer.update()
                chest_w = (arm_obj.matrix_world @ arm_obj.pose.bones["chest_04"].matrix).to_3x3().normalized()
                delta_q = (chest_w @ idle_chest_w.inverted()).to_quaternion()
                damped_q = id_q.slerp(delta_q, chest_follow)
                ang = damped_q.angle
                if ang > max_rad and ang > 1e-5:
                    damped_q = Quaternion(damped_q.axis, max_rad)
                d_mat = damped_q.to_matrix()

                tgt_neck_w = d_mat @ idle_neck_w
                tgt_head_w = d_mat @ idle_head_w

                pb_n = arm_obj.pose.bones["neck_05"]
                pb_h = arm_obj.pose.bones["head_06"]
                qn = ((chest_w @ neck_rel).inverted() @ tgt_neck_w).to_quaternion()
                if prev_qn is not None and qn.dot(prev_qn) < 0.0:
                    qn = -qn
                prev_qn = qn.copy()
                pb_n.rotation_quaternion = qn
                pb_n.keyframe_insert(data_path="rotation_quaternion", frame=fr)

                qh = ((tgt_neck_w @ head_rel).inverted() @ tgt_head_w).to_quaternion()
                if prev_qh is not None and qh.dot(prev_qh) < 0.0:
                    qh = -qh
                prev_qh = qh.copy()
                pb_h.rotation_quaternion = qh
                pb_h.keyframe_insert(data_path="rotation_quaternion", frame=fr)

            bpy.ops.object.mode_set(mode="OBJECT")

    _stabilize_combat_head(arm, ["Walk", "Run", "Punch_Jab", "Punch_Cross", "Kick_Roundhouse", "Guard_Block"], max_deg=4.5, chest_follow=0.14)
    _stabilize_combat_head(arm, ["Jump"], max_deg=7.5, chest_follow=0.20)

    pack_all_images(1024)

    # Strict bounding-box sanity check across every clip's peak frames
    for aname, fr in [
        ("Idle", 1),
        ("Guard_Block", 10),
        ("Kamehameha", 12),
        ("Kamehameha", 21),
        ("Spirit_Bomb", 20),
        ("Spirit_Bomb", 36),
        ("Kaioken", 16),
        ("Ki_Barrage", 5),
        ("Dragon_Fist", 17),
    ]:
        mn, mx = eval_meshes_bbox(arm, aname, fr, base_pose=base_pose)
        print(f"  SANITY {aname:12s} f={fr:2d}: min=({mn.x:.2f},{mn.y:.2f},{mn.z:.2f}) max=({mx.x:.2f},{mx.y:.2f},{mx.z:.2f})")
        assert mn.z >= -0.18 and mx.z <= 2.65, f"Height bounds failed for {aname} f={fr}: {mn} -> {mx}"
        assert abs(mn.x) <= 2.5 and abs(mx.x) <= 2.5 and abs(mn.y) <= 2.5 and abs(mx.y) <= 2.5, f"Lateral drift failed for {aname} f={fr}: {mn} -> {mx}"

    render_pose(arm, "Kamehameha", 14, os.path.join(QA_DIR, "goku_kame_charge.png"), base_pose=base_pose)
    render_pose(arm, "Kamehameha", 21, os.path.join(QA_DIR, "goku_kame_fire.png"), base_pose=base_pose)
    render_pose(arm, "Spirit_Bomb", 20, os.path.join(QA_DIR, "goku_spirit_bomb.png"), base_pose=base_pose)
    render_pose(arm, "Kaioken", 16, os.path.join(QA_DIR, "goku_kaioken.png"), base_pose=base_pose)
    render_pose(arm, "Dragon_Fist", 17, os.path.join(QA_DIR, "goku_dragon_fist.png"), base_pose=base_pose)

    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    restore_pose(arm, base_pose)
    arm.animation_data_create()
    arm.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    out_path = os.path.join(WEB_ASSETS, "goku_game.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_animations=True,
        export_nla_strips=False,
    )
    print(f"EXPORTED CLEAN GOKU GLB: {out_path} ({os.path.getsize(out_path)} bytes)")
    print("GOKU CLIPS:", [a.name for a in bpy.data.actions])


if __name__ == "__main__":
    build_goku_with_fresh_specials()
