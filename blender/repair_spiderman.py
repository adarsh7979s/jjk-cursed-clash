"""Repair Spider-Man (`web/assets/spiderman_game.glb`) cleanly from `imported_raw/spiderman.glb`:
1. Fix the 100x scale corruption on `ForeTwist9_040`/`ForeTwist9_067` forearm & wrist vertices mathematically
   (`P0 + (v.co - P0) / (1 + 99 * wt9)`) so ZERO vertices are deleted from Spider-Man's forearms or hands.
2. Transfer all `ForeTwist*` vertex weights smoothly onto `Bip001 L/R Forearm` (60%) and `Bip001 L/R Hand` (40%)
   and clamp to 4 weights normalized cleanly.
3. Preserve Spider-Man's strong original animations (`Idle`, `Punch_Jab`, `Punch_Cross`, `Kick_Roundhouse`,
   `Jump`, `Web_Skill`, `Hit`, `KO`) intact while replacing the choppy raw `@walk` / `@dash` with smooth,
   athletic world-space `Walk` and `Run` cycles plus a crisp `Guard_Block`.
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Matrix, Quaternion, Vector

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
    render_pose,
)


def _find_bone(arm, token):
    low = token.lower()
    for b in arm.data.bones:
        if low in b.name.lower():
            return b.name
    return None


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
            for k in (set(d0.keys()) | set(d1.keys())):
                a = d0.get(k, 0.0 if not isinstance(d1.get(k), Vector) else None)
                b = d1.get(k, 0.0 if not isinstance(d0.get(k), Vector) else None)
                if isinstance(a, Vector) or isinstance(b, Vector):
                    res[k] = _lerp_vec(a, b, u)
                else:
                    res[k] = _lerp(float(a), float(b), u)
            return res
    return {}


def _bake_spidey_world_action(arm, act_name, total_frames, keyframes, base_pose, frame_step=1):
    """Builds a smooth world-space action onto Spider-Man anchored to his upright `Idle` frame 2."""
    idle_act = bpy.data.actions["Idle"]
    restore_pose(arm, base_pose)
    arm.animation_data_create()
    arm.animation_data.action = idle_act
    if hasattr(idle_act, "slots") and idle_act.slots:
        arm.animation_data.action_slot = idle_act.slots[0]
    bpy.context.scene.frame_set(2)
    bpy.context.view_layer.update()

    b_pelv = _find_bone(arm, "Pelvis")
    b_sp0 = _find_bone(arm, "Spine_0")
    b_sp1 = _find_bone(arm, "Spine1")
    b_neck = _find_bone(arm, "Neck")
    b_head = _find_bone(arm, "Head_0") or _find_bone(arm, "Bip001 Head")
    b_ua_l = _find_bone(arm, "L UpperArm")
    b_fa_l = _find_bone(arm, "L Forearm")
    b_ha_l = _find_bone(arm, "L Hand")
    b_ua_r = _find_bone(arm, "R UpperArm")
    b_fa_r = _find_bone(arm, "R Forearm")
    b_ha_r = _find_bone(arm, "R Hand")
    b_th_l = _find_bone(arm, "L Thigh")
    b_ca_l = _find_bone(arm, "L Calf")
    b_fo_l = _find_bone(arm, "L Foot")
    b_th_r = _find_bone(arm, "R Thigh")
    b_ca_r = _find_bone(arm, "R Calf")
    b_fo_r = _find_bone(arm, "R Foot")

    arm_w_mat = arm.matrix_world.to_3x3().normalized()
    l_pos = arm.matrix_world @ arm.pose.bones[b_ua_l].head
    r_pos = arm.matrix_world @ arm.pose.bones[b_ua_r].head
    basis_up = Vector((0.0, 0.0, 1.0))
    basis_left = Vector((l_pos.x - r_pos.x, l_pos.y - r_pos.y, 0.0)).normalized()
    basis_right = -basis_left
    basis_fwd = basis_left.cross(basis_up).normalized()
    if basis_fwd.y > 0.0:
        basis_fwd = -basis_fwd

    def to_world_dir(r, f, u):
        v = basis_right * r + basis_fwd * f + basis_up * u
        return v.normalized() if v.length > 1e-5 else basis_fwd.copy()

    # Exact segment longitudinal axis per limb using actual child joints (never blind local Y)
    child_hint = {
        b_ua_l: b_fa_l, b_fa_l: b_ha_l, b_ha_l: _find_bone(arm, "L Finger2_"),
        b_ua_r: b_fa_r, b_fa_r: b_ha_r, b_ha_r: _find_bone(arm, "R Finger2_"),
        b_th_l: b_ca_l, b_ca_l: b_fo_l,
        b_th_r: b_ca_r, b_ca_r: b_fo_r,
    }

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
        ch_name = child_hint.get(b.name)
        if ch_name and ch_name in arm.pose.bones:
            dvec = (arm.matrix_world @ arm.pose.bones[ch_name].head) - (arm.matrix_world @ pb.head)
        else:
            dvec = (arm.matrix_world @ pb.tail) - (arm.matrix_world @ pb.head)
        dst_idle_bone_axis[b.name] = dvec.normalized() if dvec.length > 1e-5 else Vector((0.0, 0.0, -1.0))

    pelv_pb = arm.pose.bones[b_pelv]
    pelv_parent_scale = (
        (arm.matrix_world @ pelv_pb.parent.matrix).to_scale().length / math.sqrt(3.0)
        if pelv_pb.parent
        else arm.matrix_world.to_scale().length / math.sqrt(3.0)
    )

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

    # Pose-space location basis of Pelvis (`matrix_parent_pose @ rest_local_delta`)
    pelv_loc_rot = (
        (dst_idle_world[pelv_pb.parent.name] @ dst_rest_rel[b_pelv])
        if pelv_pb.parent
        else (arm_w_mat @ dst_rest_rel[b_pelv])
    )
    pelv_delta_up = pelv_loc_rot.inverted() @ (basis_up / max(1e-5, pelv_parent_scale))
    pelv_delta_fwd = pelv_loc_rot.inverted() @ (basis_fwd / max(1e-5, pelv_parent_scale))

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
        torso_delta_s = rot_around(basis_left, p.get("spine_pitch", 0.0)) @ rot_around(basis_up, p.get("spine_yaw", 0.0))
        torso_delta_c = rot_around(basis_left, p.get("chest_pitch", 0.0)) @ rot_around(basis_up, p.get("chest_yaw", 0.0)) @ torso_delta_s
        head_delta = rot_around(basis_left, p.get("head_pitch", 0.0)) @ rot_around(basis_up, p.get("head_yaw", 0.0))

        aim_dirs = {}
        for key, bone in [
            ("ul", b_ua_l), ("fl", b_fa_l), ("hl", b_ha_l),
            ("ur", b_ua_r), ("fr", b_fa_r), ("hr", b_ha_r),
            ("thl", b_th_l), ("shl", b_ca_l), ("ftl", b_fo_l),
            ("thr", b_th_r), ("shr", b_ca_r), ("ftr", b_fo_r),
        ]:
            v = p.get(key)
            if v is not None and bone:
                aim_dirs[bone] = to_world_dir(v.x, v.y, v.z)

        cur_world = {}
        for bname in bone_order:
            pb = arm.pose.bones[bname]
            parent_w = cur_world[pb.parent.name] if pb.parent else arm_w_mat
            r_rest_w = parent_w @ dst_rest_rel[bname]

            if bname == b_pelv:
                hips_rot = rot_around(basis_left, p.get("hips_pitch", 0.0)) @ rot_around(basis_up, p.get("hips_yaw", 0.0))
                target_w = hips_rot @ dst_idle_world[bname]
                pb.rotation_quaternion = (r_rest_w.inverted() @ target_w).to_quaternion()
                dz = p.get("hips_z", 0.0)
                df = p.get("hips_fwd", 0.0)
                pb.location = dst_idle_local_loc[bname] + pelv_delta_up * dz + pelv_delta_fwd * df
                cur_world[bname] = target_w
                pb.keyframe_insert(data_path="location", frame=fr)
            elif bname == b_sp0:
                target_w = torso_delta_s @ dst_idle_world[bname]
                pb.rotation_quaternion = (r_rest_w.inverted() @ target_w).to_quaternion()
                cur_world[bname] = target_w
            elif bname == b_sp1:
                target_w = torso_delta_c @ dst_idle_world[bname]
                pb.rotation_quaternion = (r_rest_w.inverted() @ target_w).to_quaternion()
                cur_world[bname] = target_w
            elif bname in (b_neck, b_head):
                target_w = head_delta @ dst_idle_world[bname]
                pb.rotation_quaternion = (r_rest_w.inverted() @ target_w).to_quaternion()
                cur_world[bname] = target_w
            elif bname in aim_dirs:
                q_sw = dst_idle_bone_axis[bname].rotation_difference(aim_dirs[bname])
                target_w = q_sw.to_matrix() @ dst_idle_world[bname]
                pb.rotation_quaternion = (r_rest_w.inverted() @ target_w).to_quaternion()
                cur_world[bname] = target_w
            else:
                pb.rotation_quaternion = dst_idle_local_q[bname]
                cur_world[bname] = r_rest_w @ dst_idle_local_q[bname].to_matrix()
                if dst_idle_local_loc[bname].length > 1e-4:
                    pb.location = dst_idle_local_loc[bname]
                    pb.keyframe_insert(data_path="location", frame=fr)
            pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)

        # Ground-contact auto-seat: measure lowest suit vertex in world meters & seat Pelvis cleanly onto floor_z
        bpy.context.view_layer.update()
        deps = bpy.context.evaluated_depsgraph_get()
        min_z = 1e9
        for ob in bpy.data.objects:
            if ob.type != "MESH" or ob.hide_viewport:
                continue
            me = ob.evaluated_get(deps).to_mesh()
            for v in me.vertices:
                wz = (ob.matrix_world @ v.co).z
                if wz < min_z:
                    min_z = wz
            ob.evaluated_get(deps).to_mesh_clear()
        if min_z < 1e8:
            target_floor_z = p.get("floor_z", 0.0)
            dz_ground = target_floor_z - min_z
            if abs(dz_ground) > 1e-4:
                pelv_pb.location = pelv_pb.location + pelv_delta_up * dz_ground
                pelv_pb.keyframe_insert(data_path="location", frame=fr)

    bpy.ops.object.mode_set(mode="OBJECT")
    return act


def repair_spiderman():
    print("\n=== Repairing Spider-Man Hands, Weights, Walk & Run ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW_DIR, "spiderman.glb"))

    # Remove ONLY stray scene webs, manhole, Iron Spider backpack mesh (`Object_161`), and default camera/cube/icosphere
    for o in list(bpy.data.objects):
        if o.type == "MESH" and any(k in o.name.lower() for k in ("149", "157", "159", "161", "icosphere", "manhole", "spider_wp", "web02", "cube")):
            bpy.data.objects.remove(o, do_unlink=True)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for pb in arm.pose.bones:
        pb.custom_shape = None

    # Step 1: Mathematically restore 100x ForeTwist9-corrupted wrist & forearm vertices BEFORE skin transfer!
    # The raw glTF exporter baked a pure translation offset `wt9 * 0.99 * (FT9_head - p0)` onto ForeTwist9 vertices
    # (without scaling local wrist cross-section radius), so subtracting `wl9*dl + wr9*dr` preserves exact 3D volume.
    ft_origin_z = arm.data.bones["Bip001 L ForeTwist_031"].head_local.z
    p0 = Vector((0.0, 0.0, ft_origin_z))
    dl = (arm.data.bones["Bip001 L ForeTwist9_040"].head_local - p0) * 0.99
    dr = (arm.data.bones["Bip001 R ForeTwist9_067"].head_local - p0) * 0.99

    restored_total = 0
    for oname in ("Object_151", "Object_153", "Object_155"):
        o = bpy.data.objects.get(oname)
        if not o:
            continue
        gn = {g.index: g.name for g in o.vertex_groups}
        for v in o.data.vertices:
            wl9 = sum(gr.weight for gr in v.groups if "L ForeTwist9" in gn[gr.group])
            wr9 = sum(gr.weight for gr in v.groups if "R ForeTwist9" in gn[gr.group])
            if wl9 > 1e-5 or wr9 > 1e-5:
                v.co = v.co - wl9 * dl - wr9 * dr
                restored_total += 1
        o.data.update()
    print(f"  Restored {restored_total} ForeTwist9 wrist/forearm vertices with full volume & ZERO deletions!")

    # Step 2: Rebind ForeTwist* weights cleanly onto Forearm (55%) & Hand (45%) for ForeTwist9, Forearm (100%) for ForeTwist0..8
    for o in [ob for ob in bpy.data.objects if ob.type == "MESH"]:
        for side in ("L", "R"):
            vgs = {g.name: g for g in o.vertex_groups}
            fa_vg = vgs.get(_find_bone(arm, f"{side} Forearm"))
            ha_vg = vgs.get(_find_bone(arm, f"{side} Hand"))
            if not fa_vg or not ha_vg:
                continue
            prefix = f"{side.lower()} foretwist"
            ft9_vgs = [g for n, g in vgs.items() if f"{prefix}9" in n.lower()]
            ft_other = [g for n, g in vgs.items() if prefix in n.lower() and g not in ft9_vgs]
            ft9_ids = {g.index for g in ft9_vgs}
            fto_ids = {g.index for g in ft_other}
            for v in o.data.vertices:
                w9 = sum(gr.weight for gr in v.groups if gr.group in ft9_ids)
                wo = sum(gr.weight for gr in v.groups if gr.group in fto_ids)
                if w9 > 1e-5:
                    fa_vg.add([v.index], w9 * 0.55, "ADD")
                    ha_vg.add([v.index], w9 * 0.45, "ADD")
                if wo > 1e-5:
                    fa_vg.add([v.index], wo, "ADD")
            for g in (ft9_vgs + ft_other):
                o.vertex_groups.remove(g)

        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
        bpy.ops.object.vertex_group_limit_total(limit=4)
        bpy.ops.object.vertex_group_normalize_all(lock_active=False)
        bpy.ops.object.mode_set(mode="OBJECT")
        for mod in o.modifiers:
            if mod.type == "ARMATURE":
                mod.use_deform_preserve_volume = True

    for pb in arm.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()
    base_pose = save_pose(arm)
    idle_act = next((a for a in bpy.data.actions if "@idle" in a.name.lower()), None)
    if idle_act:
        arm.animation_data_create()
        arm.animation_data.action = idle_act
        if hasattr(idle_act, "slots") and idle_act.slots:
            arm.animation_data.action_slot = idle_act.slots[0]
        bpy.context.scene.frame_set(2)
        bpy.context.view_layer.update()

    # Keep ALL good original animations (`Idle`, punches, kicks, jump, web_skill, hit, ko) & drop bad raw walk/dash
    spidey_keep_map = {
        "@idle": "Idle",
        "@atk-01": "Punch_Jab",
        "@atk-02": "Punch_Cross",
        "@skill01": "Kick_Roundhouse",
        "@skill02": "Jump",
        "@skill03": "Web_Skill",
        "@hit": "Hit",
        "@die": "KO",
    }
    for act in list(bpy.data.actions):
        low = act.name.lower()
        renamed = False
        for k, target in spidey_keep_map.items():
            if k in low and not bpy.data.actions.get(target):
                act.name = target
                act.use_fake_user = True
                renamed = True
                break
        if not renamed:
            bpy.data.actions.remove(act)

    # Strip non-root limb locations/scales BEFORE normalization so bounds reflect clean skeletal rotations
    for act in list(bpy.data.actions):
        if hasattr(act, "layers") and act.layers:
            for layer in act.layers:
                for strip in layer.strips:
                    for cb in strip.channelbags:
                        for fc in list(cb.fcurves):
                            dp = fc.data_path
                            is_root_bone = any(k in dp for k in ("_rootJoint", "Bip001_03", "Bip001 Pelvis", "hero_spiderman"))
                            if dp.endswith(".scale") or (dp.endswith(".location") and not is_root_bone):
                                cb.fcurves.remove(fc)
        elif hasattr(act, "fcurves"):
            for fc in list(act.fcurves):
                dp = fc.data_path
                is_root_bone = any(k in dp for k in ("_rootJoint", "Bip001_03", "Bip001 Pelvis", "hero_spiderman"))
                if dp.endswith(".scale") or (dp.endswith(".location") and not is_root_bone):
                    act.fcurves.remove(fc)

    # Normalize Spider-Man cleanly onto ground 0..1.72m in Idle pose
    root = normalize_root_container(
        arm, 1.72, "Idle", 2,
        left_bone="Bip001 L UpperArm", right_bone="Bip001 R UpperArm", base_pose=base_pose
    )

    def V(r, f, u):
        return Vector((r, f, u))

    # Build clean, smooth athletic Walk (30f), agile superhero Run (20f), and Guard_Block (20f)!
    _bake_spidey_world_action(arm, "Walk", 30, [
        (1, {
            "hips_z": -0.02, "spine_pitch": 5, "chest_pitch": 4, "chest_yaw": -7,
            "ul": V(-0.24, 0.24, -0.94), "fl": V(-0.08, 0.68, -0.73), "hl": V(-0.08, 0.72, -0.68),
            "ur": V(0.24, -0.32, -0.91), "fr": V(0.10, 0.26, -0.96), "hr": V(0.08, 0.34, -0.93),
            "thl": V(-0.10, -0.34, -0.93), "shl": V(-0.08, -0.58, -0.81),
            "thr": V(0.10, 0.42, -0.90), "shr": V(0.08, 0.16, -0.98),
        }),
        (8, {
            "hips_z": 0.015, "spine_pitch": 4, "chest_pitch": 3, "chest_yaw": 0,
            "ul": V(-0.22, -0.02, -0.97), "fl": V(-0.08, 0.48, -0.87),
            "ur": V(0.22, -0.02, -0.97), "fr": V(0.08, 0.48, -0.87),
            "thl": V(-0.10, 0.10, -0.99), "shl": V(-0.08, -0.42, -0.90),
            "thr": V(0.10, 0.04, -0.99), "shr": V(0.08, -0.08, -0.99),
        }),
        (16, {
            "hips_z": -0.02, "spine_pitch": 5, "chest_pitch": 4, "chest_yaw": 7,
            "ul": V(-0.24, -0.32, -0.91), "fl": V(-0.10, 0.26, -0.96), "hl": V(-0.08, 0.34, -0.93),
            "ur": V(0.24, 0.24, -0.94), "fr": V(0.08, 0.68, -0.73), "hr": V(0.08, 0.72, -0.68),
            "thl": V(-0.10, 0.42, -0.90), "shl": V(-0.08, 0.16, -0.98),
            "thr": V(0.10, -0.34, -0.93), "shr": V(0.08, -0.58, -0.81),
        }),
        (23, {
            "hips_z": 0.015, "spine_pitch": 4, "chest_pitch": 3, "chest_yaw": 0,
            "ul": V(-0.22, -0.02, -0.97), "fl": V(-0.08, 0.48, -0.87),
            "ur": V(0.22, -0.02, -0.97), "fr": V(0.08, 0.48, -0.87),
            "thl": V(-0.10, 0.04, -0.99), "shl": V(-0.08, -0.08, -0.99),
            "thr": V(0.10, 0.10, -0.99), "shr": V(0.08, -0.42, -0.90),
        }),
        (30, {
            "hips_z": -0.02, "spine_pitch": 5, "chest_pitch": 4, "chest_yaw": -7,
            "ul": V(-0.24, 0.24, -0.94), "fl": V(-0.08, 0.68, -0.73), "hl": V(-0.08, 0.72, -0.68),
            "ur": V(0.24, -0.32, -0.91), "fr": V(0.10, 0.26, -0.96), "hr": V(0.08, 0.34, -0.93),
            "thl": V(-0.10, -0.34, -0.93), "shl": V(-0.08, -0.58, -0.81),
            "thr": V(0.10, 0.42, -0.90), "shr": V(0.08, 0.16, -0.98),
        }),
    ], base_pose=base_pose)

    _bake_spidey_world_action(arm, "Run", 20, [
        (1, {
            "hips_z": -0.10, "hips_fwd": 0.06, "spine_pitch": 15, "chest_pitch": 13, "chest_yaw": -14, "head_pitch": -4,
            "ul": V(-0.26, 0.55, -0.79), "fl": V(0.08, 0.85, 0.52), "hl": V(0.08, 0.85, 0.52),
            "ur": V(0.32, -0.56, -0.76), "fr": V(0.14, 0.58, -0.80), "hr": V(0.14, 0.64, -0.75),
            "thl": V(-0.12, -0.58, -0.80), "shl": V(-0.08, -0.82, -0.56),
            "thr": V(0.12, 0.68, -0.72), "shr": V(0.08, 0.14, -0.98),
        }),
        (6, {
            "hips_z": -0.03, "hips_fwd": 0.06, "spine_pitch": 14, "chest_pitch": 12, "chest_yaw": 0, "head_pitch": -4,
            "ul": V(-0.24, 0.0, -0.97), "fl": V(0.02, 0.78, 0.62),
            "ur": V(0.24, 0.0, -0.97), "fr": V(-0.02, 0.78, 0.62),
            "thl": V(-0.10, 0.12, -0.98), "shl": V(-0.08, -0.74, -0.66),
            "thr": V(0.10, -0.18, -0.97), "shr": V(0.08, -0.45, -0.89),
        }),
        (11, {
            "hips_z": -0.10, "hips_fwd": 0.06, "spine_pitch": 15, "chest_pitch": 13, "chest_yaw": 14, "head_pitch": -4,
            "ul": V(-0.32, -0.56, -0.76), "fl": V(-0.14, 0.58, -0.80), "hl": V(-0.14, 0.64, -0.75),
            "ur": V(0.26, 0.55, -0.79), "fr": V(-0.08, 0.85, 0.52), "hr": V(-0.08, 0.85, 0.52),
            "thl": V(-0.12, 0.68, -0.72), "shl": V(-0.08, 0.14, -0.98),
            "thr": V(0.12, -0.58, -0.80), "shr": V(0.08, -0.82, -0.56),
        }),
        (16, {
            "hips_z": -0.03, "hips_fwd": 0.06, "spine_pitch": 14, "chest_pitch": 12, "chest_yaw": 0, "head_pitch": -4,
            "ul": V(-0.24, 0.0, -0.97), "fl": V(0.02, 0.78, 0.62),
            "ur": V(0.24, 0.0, -0.97), "fr": V(-0.02, 0.78, 0.62),
            "thl": V(-0.10, -0.18, -0.97), "shl": V(-0.08, -0.45, -0.89),
            "thr": V(0.10, 0.12, -0.98), "shr": V(0.08, -0.74, -0.66),
        }),
        (20, {
            "hips_z": -0.10, "hips_fwd": 0.06, "spine_pitch": 15, "chest_pitch": 13, "chest_yaw": -14, "head_pitch": -4,
            "ul": V(-0.26, 0.55, -0.79), "fl": V(0.08, 0.85, 0.52), "hl": V(0.08, 0.85, 0.52),
            "ur": V(0.32, -0.56, -0.76), "fr": V(0.14, 0.58, -0.80), "hr": V(0.14, 0.64, -0.75),
            "thl": V(-0.12, -0.58, -0.80), "shl": V(-0.08, -0.82, -0.56),
            "thr": V(0.12, 0.68, -0.72), "shr": V(0.08, 0.14, -0.98),
        }),
    ], base_pose=base_pose)

    _bake_spidey_world_action(arm, "Guard_Block", 20, [
        (1, {
            "hips_z": -0.08, "spine_pitch": 8, "chest_pitch": 10, "chest_yaw": -10,
            "ul": V(-0.24, 0.62, -0.56), "fl": V(0.32, 0.76, 0.54), "hl": V(0.30, 0.72, 0.60),
            "ur": V(-0.14, 0.68, -0.46), "fr": V(-0.22, 0.80, 0.52), "hr": V(-0.22, 0.74, 0.58),
            "thl": V(-0.22, 0.34, -0.90), "shl": V(-0.14, -0.34, -0.92),
            "thr": V(0.24, -0.16, -0.95), "shr": V(0.16, -0.38, -0.90),
        }),
        (20, {
            "hips_z": -0.09, "spine_pitch": 9, "chest_pitch": 11, "chest_yaw": -10,
            "ul": V(-0.24, 0.62, -0.56), "fl": V(0.32, 0.76, 0.54), "hl": V(0.30, 0.72, 0.60),
            "ur": V(-0.14, 0.68, -0.46), "fr": V(-0.22, 0.80, 0.52), "hr": V(-0.22, 0.74, 0.58),
            "thl": V(-0.22, 0.34, -0.90), "shl": V(-0.14, -0.34, -0.92),
            "thr": V(0.24, -0.16, -0.95), "shr": V(0.16, -0.38, -0.90),
        }),
    ], base_pose=base_pose)

    # Strip non-root limb locations/scales across all actions & push clean NLA strips
    arm.animation_data_create()
    for act in list(bpy.data.actions):
        if hasattr(act, "layers") and act.layers:
            for layer in act.layers:
                for strip in layer.strips:
                    for cb in strip.channelbags:
                        for fc in list(cb.fcurves):
                            dp = fc.data_path
                            is_root_bone = any(k in dp for k in ("_rootJoint", "Bip001_03", "Bip001 Pelvis", "hero_spiderman"))
                            if dp.endswith(".scale") or (dp.endswith(".location") and not is_root_bone):
                                cb.fcurves.remove(fc)
        elif hasattr(act, "fcurves"):
            for fc in list(act.fcurves):
                dp = fc.data_path
                is_root_bone = any(k in dp for k in ("_rootJoint", "Bip001_03", "Bip001 Pelvis", "hero_spiderman"))
                if dp.endswith(".scale") or (dp.endswith(".location") and not is_root_bone):
                    act.fcurves.remove(fc)

    while arm.animation_data.nla_tracks:
        arm.animation_data.nla_tracks.remove(arm.animation_data.nla_tracks[0])
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        tr = arm.animation_data.nla_tracks.new()
        tr.name = act.name
        tr.strips.new(act.name, 1, act)

    # Bounding-box sanity across all key poses
    for aname, fr in [("Idle", 2), ("Walk", 1), ("Run", 1), ("Punch_Jab", 8), ("Web_Skill", 16), ("Guard_Block", 10)]:
        mn, mx = eval_meshes_bbox(arm, aname, fr, base_pose=base_pose)
        print(f"  SANITY {aname:16s} f={fr:2d}: min=({mn.x:.2f},{mn.y:.2f},{mn.z:.2f}) max=({mx.x:.2f},{mx.y:.2f},{mx.z:.2f})")
        assert mn.z >= -0.25 and mx.z <= 2.35 and abs(mn.x) <= 2.0 and abs(mx.x) <= 2.0, f"Outlier bounds in {aname}: {mn}->{mx}"

    render_pose(arm, "Idle", 2, os.path.join(QA_DIR, "spiderman_rest.png"), base_pose=base_pose)
    render_pose(arm, "Walk", 16, os.path.join(QA_DIR, "spidey_walk.png"), base_pose=base_pose)
    render_pose(arm, "Run", 11, os.path.join(QA_DIR, "spidey_run.png"), base_pose=base_pose)
    render_pose(arm, "Guard_Block", 10, os.path.join(QA_DIR, "spidey_guard.png"), base_pose=base_pose)
    render_pose(arm, "Punch_Jab", 8, os.path.join(QA_DIR, "spiderman_punch.png"), base_pose=base_pose)

    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    restore_pose(arm, base_pose)
    arm.animation_data_create()
    arm.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(2)

    out_path = os.path.join(WEB_ASSETS, "spiderman_game.glb")
    export_objs = [o for o in bpy.data.objects if o.type in ("MESH", "ARMATURE", "EMPTY") and "icosphere" not in o.name.lower()]
    bpy.ops.object.select_all(action="DESELECT")
    for o in export_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_animations=True,
        export_nla_strips=True,
        export_draco_mesh_compression_enable=True,
    )
    suit_tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"  EXPORTED REPAIRED SPIDEY: {out_path} ({os.path.getsize(out_path)} bytes, tris={suit_tris}, clips={[a.name for a in bpy.data.actions]})")


if __name__ == "__main__":
    repair_spiderman()
