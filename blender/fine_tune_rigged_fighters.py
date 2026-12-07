"""Fine-tune and normalize downloaded rigged character models (Goku, Naruto, Spider-Man)
in Blender 5.0 so all orientations, scales, ground contact, textures, and combat animations
match the Multiverse 3D Fighting Arena cleanly without generating any mesh geometry."""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

RAW_DIR = r"d:\Animations\jjk_game\blender\imported_raw"
GOJO_GLB = r"d:\Animations\jjk_game\web\assets\gojo_satoru_game.glb"
WEB_ASSETS = r"d:\Animations\jjk_game\web\assets"
QA_DIR = os.path.join(RAW_DIR, "qa_tuned")
os.makedirs(QA_DIR, exist_ok=True)


def setup_qa_studio():
    world = bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.16, 0.22, 1.0)
    center = Vector((0, 0, 0.92))
    lights = []
    for name, loc, e in [("Key", (3.0, -3.5, 4.0), 4.0), ("Fill", (-3.0, -2.5, 2.0), 2.5)]:
        ld = bpy.data.lights.new(name, "SUN")
        ld.energy = e
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (center - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        lights.append(lo)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    bpy.context.collection.objects.link(cam)
    cam.location = Vector((0.65, -2.9, 1.12))
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam
    bpy.context.scene.render.engine = "BLENDER_EEVEE"
    bpy.context.scene.render.resolution_x = 512
    bpy.context.scene.render.resolution_y = 512
    return world, lights, cam


def cleanup_qa_studio(world, lights, cam):
    bpy.data.objects.remove(cam, do_unlink=True)
    for lo in lights:
        bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.worlds.remove(world)


def save_pose(arm):
    return {
        pb.name: (
            pb.rotation_mode,
            pb.rotation_quaternion.copy(),
            pb.rotation_euler.copy(),
            pb.location.copy(),
            pb.scale.copy(),
        )
        for pb in arm.pose.bones
    }


def restore_pose(arm, base_pose):
    for pb in arm.pose.bones:
        st = base_pose.get(pb.name)
        if st:
            pb.rotation_mode, q, e, loc, sc = st
            pb.rotation_quaternion = q.copy()
            pb.rotation_euler = e.copy()
            pb.location = loc.copy()
            pb.scale = sc.copy()
        else:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Matrix.Identity(3).to_quaternion()
            pb.location = Vector((0, 0, 0))
            pb.scale = Vector((1, 1, 1))
    bpy.context.view_layer.update()


def render_pose(arm, act_name, frame, out_png, base_pose=None):
    world, lights, cam = setup_qa_studio()
    if base_pose:
        restore_pose(arm, base_pose)
    act = bpy.data.actions.get(act_name)
    if act:
        arm.animation_data_create()
        arm.animation_data.action = act
        bpy.context.scene.frame_set(frame)
        bpy.context.view_layer.update()
    bpy.context.scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    cleanup_qa_studio(world, lights, cam)


def eval_meshes_bbox(arm, act_name=None, frame=1, base_pose=None, only_names=None):
    if base_pose:
        restore_pose(arm, base_pose)
    if act_name and bpy.data.actions.get(act_name):
        arm.animation_data_create()
        arm.animation_data.action = bpy.data.actions[act_name]
        bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in bpy.data.objects:
        if o.type == "MESH" and (not only_names or o.name in only_names):
            eo = o.evaluated_get(dg)
            me = eo.to_mesh()
            mw = eo.matrix_world
            for v in me.vertices:
                wc = mw @ v.co
                mins.x = min(mins.x, wc.x)
                mins.y = min(mins.y, wc.y)
                mins.z = min(mins.z, wc.z)
                maxs.x = max(maxs.x, wc.x)
                maxs.y = max(maxs.y, wc.y)
                maxs.z = max(maxs.z, wc.z)
            eo.to_mesh_clear()
    return mins, maxs


def normalize_root_container(arm, target_height, idle_act_name, idle_frame=1, left_bone=None, right_bone=None, base_pose=None, only_names=None):
    """Wrap rigged Armature cleanly in an empty root container scaled, facing -Y, & grounded to Z=0."""
    top_roots = [o for o in bpy.data.objects if o.parent is None and o.type in ("ARMATURE", "EMPTY", "MESH")]
    root = bpy.data.objects.new("CharacterRoot", None)
    root.rotation_mode = "QUATERNION"
    bpy.context.collection.objects.link(root)
    for o in top_roots:
        o.parent = root

    if idle_act_name and bpy.data.actions.get(idle_act_name):
        arm.animation_data_create()
        arm.animation_data.action = bpy.data.actions[idle_act_name]
        bpy.context.scene.frame_set(idle_frame)
        bpy.context.view_layer.update()

    lb = arm.pose.bones.get(left_bone) if left_bone else None
    rb = arm.pose.bones.get(right_bone) if right_bone else None
    if not lb and left_bone:
        lb = next((pb for pb in arm.pose.bones if left_bone.lower() in pb.name.lower()), None)
    if not rb and right_bone:
        rb = next((pb for pb in arm.pose.bones if right_bone.lower() in pb.name.lower()), None)
    if lb and rb:
        lp = arm.matrix_world @ lb.head
        rp = arm.matrix_world @ rb.head
        lr = Vector((lp.x - rp.x, lp.y - rp.y, 0.0))
        if lr.length > 0.02:
            fwd = lr.normalized().cross(Vector((0.0, 0.0, 1.0))).normalized()
            yaw_fix = fwd.rotation_difference(Vector((0.0, -1.0, 0.0)))
            root.rotation_quaternion = yaw_fix
            bpy.context.view_layer.update()

    mins, maxs = eval_meshes_bbox(arm, idle_act_name, idle_frame, base_pose=base_pose, only_names=only_names)
    cur_h = max(0.05, maxs.z - mins.z)
    sc = target_height / cur_h
    cx = (mins.x + maxs.x) * 0.5
    cy = (mins.y + maxs.y) * 0.5
    root.scale = (sc, sc, sc)
    root.location = (-cx * sc, -cy * sc, -mins.z * sc)
    bpy.context.view_layer.update()
    nmin, nmax = eval_meshes_bbox(arm, idle_act_name, idle_frame, base_pose=base_pose, only_names=only_names)
    print(f"  normalized bbox: {tuple(round(v, 3) for v in nmin)} -> {tuple(round(v, 3) for v in nmax)}")
    return root


def pack_all_images(max_dim=1024):
    for img in bpy.data.images:
        if img.size[0] > 0:
            if img.size[0] > max_dim or img.size[1] > max_dim:
                img.scale(max_dim, max_dim)
            if not img.packed_file and img.source == "FILE":
                try:
                    img.pack()
                except Exception:
                    pass


def extract_gojo_motion_samples():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GOJO_GLB)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    keep = ["Walk", "Run", "Jump", "Punch_Jab", "Punch_Cross", "Kick_Roundhouse"]
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    rest_world = {b.name: (arm.matrix_world @ b.matrix_local).to_3x3().normalized() for b in arm.data.bones}
    hips_rest_z = (arm.matrix_world @ arm.data.bones["Hips"].head_local).z
    bone_names = [b.name for b in arm.data.bones]
    arm.data.pose_position = "POSE"
    arm.animation_data_create()
    out = {}
    for cname in keep:
        act = bpy.data.actions.get(cname)
        if not act:
            continue
        arm.animation_data.action = act
        f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))
        step = 1 if (f1 - f0) <= 45 else 2
        frames = list(range(f0, f1 + 1, step))
        samples = []
        for fr in frames:
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            pose_mats = {}
            for bn in bone_names:
                pb = arm.pose.bones.get(bn)
                if pb:
                    pose_mats[bn] = (arm.matrix_world @ pb.matrix).to_3x3().normalized()
            hip_pb = arm.pose.bones.get("Hips")
            hz = (arm.matrix_world @ hip_pb.matrix.translation).z if hip_pb else hips_rest_z
            samples.append((fr, pose_mats, hz - hips_rest_z))
        out[cname] = (samples, hips_rest_z, rest_world)
    return out


def retarget_clips_onto_arm(arm, clips_data, bone_map_dst_to_gojo, base_idle_name="Idle", base_pose=None, preserve_roots=()):
    """Retarget Gojo Walk/Run/Jump/Punch/Kick cleanly onto an existing rigged character using Idle's upright root."""
    if base_pose:
        restore_pose(arm, base_pose)
    idle_act = bpy.data.actions.get(base_idle_name)
    if idle_act:
        arm.animation_data_create()
        arm.animation_data.action = idle_act
        bpy.context.scene.frame_set(int(idle_act.frame_range[0]) + 1)
        bpy.context.view_layer.update()

    dst_idle_world = {b.name: (arm.matrix_world @ arm.pose.bones[b.name].matrix).to_3x3().normalized() for b in arm.data.bones}
    dst_idle_local_q = {
        b.name: (
            arm.pose.bones[b.name].rotation_euler.to_quaternion()
            if arm.pose.bones[b.name].rotation_mode != "QUATERNION"
            else arm.pose.bones[b.name].rotation_quaternion.copy()
        )
        for b in arm.data.bones
    }
    dst_idle_local_loc = {b.name: arm.pose.bones[b.name].location.copy() for b in arm.data.bones}

    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dst_rest_world = {b.name: (arm.matrix_world @ b.matrix_local).to_3x3().normalized() for b in arm.data.bones}
    dst_rest_rel = {
        b.name: (
            (dst_rest_world[b.parent.name].inverted() @ dst_rest_world[b.name])
            if b.parent
            else (arm.matrix_world.to_3x3().normalized().inverted() @ dst_rest_world[b.name])
        )
        for b in arm.data.bones
    }
    bone_order = []
    def visit(b):
        bone_order.append(b.name)
        for ch in b.children:
            visit(ch)
    for b in arm.data.bones:
        if b.parent is None:
            visit(b)

    arm.data.pose_position = "POSE"
    arm.animation_data_create()
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    for act_name, (samples, _src_hips_z, src_rest_world) in clips_data.items():
        if bpy.data.actions.get(act_name):
            continue
        if base_pose:
            restore_pose(arm, base_pose)
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"
        act = bpy.data.actions.new(act_name)
        act.use_fake_user = True
        arm.animation_data.action = act
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode="POSE")
        for idx, (_fr, src_pose_mats, _hip_dz) in enumerate(samples):
            f_out = 1 + idx
            cur_world = {}
            for bname in bone_order:
                pb = arm.pose.bones[bname]
                gojo_b = bone_map_dst_to_gojo.get(bname)
                if bname in preserve_roots or any(r in bname for r in ("_rootJoint", "root_01", "hips_02", "Bip001_03", "Pelvis")):
                    # Keep upright world root/pelvis basis from Idle frame 1
                    pb.rotation_quaternion = dst_idle_local_q[bname]
                    pb.location = dst_idle_local_loc[bname]
                    parent_w = cur_world[pb.parent.name] if pb.parent else arm.matrix_world.to_3x3().normalized()
                    cur_world[bname] = parent_w @ dst_rest_rel[bname] @ dst_idle_local_q[bname].to_matrix()
                    pb.keyframe_insert(data_path="location", frame=f_out)
                elif gojo_b and gojo_b in src_pose_mats and gojo_b in src_rest_world:
                    src_y = (src_pose_mats[gojo_b] @ Vector((0, 1, 0))).normalized()
                    dst_y = (dst_idle_world[bname] @ Vector((0, 1, 0))).normalized()
                    q_swing = dst_y.rotation_difference(src_y)
                    target_world = q_swing.to_matrix() @ dst_idle_world[bname]
                    r_rest_world = (
                        (cur_world[pb.parent.name] @ dst_rest_rel[bname])
                        if pb.parent
                        else (arm.matrix_world.to_3x3().normalized() @ dst_rest_rel[bname])
                    )
                    pb.rotation_quaternion = (r_rest_world.inverted() @ target_world).to_quaternion()
                    cur_world[bname] = target_world
                else:
                    parent_w = cur_world[pb.parent.name] if pb.parent else arm.matrix_world.to_3x3().normalized()
                    pb.rotation_quaternion = dst_idle_local_q[bname]
                    cur_world[bname] = parent_w @ dst_rest_rel[bname] @ dst_idle_local_q[bname].to_matrix()
                pb.keyframe_insert(data_path="rotation_quaternion", frame=f_out)
        bpy.ops.object.mode_set(mode="OBJECT")


def process_goku(gojo_clips):
    print("\n=== Processing Goku ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW_DIR, "goku.glb"))
    for o in list(bpy.data.objects):
        if o.type == "MESH" and "icosphere" in o.name.lower():
            bpy.data.objects.remove(o, do_unlink=True)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    base_pose = save_pose(arm)
    for act in list(bpy.data.actions):
        if act.name == "00-IDLE":
            act.name = "Idle"
        elif act.name == "02-STANCE":
            act.name = "Idle_Stance"
        elif act.name == "03-KAMEHAMEHA":
            act.name = "Kamehameha"
        elif act.name == "01-OSSU":
            act.name = "Taunt"
        act.use_fake_user = True

    root = normalize_root_container(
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
    pack_all_images(1024)

    render_pose(arm, "Idle", 1, os.path.join(QA_DIR, "goku_rest.png"), base_pose=base_pose)
    render_pose(arm, "Punch_Cross", 10, os.path.join(QA_DIR, "goku_punch.png"), base_pose=base_pose)

    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    arm.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(1)
    out_path = os.path.join(WEB_ASSETS, "goku_game.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_animations=True, export_nla_strips=False)
    print(f"  EXPORTED: {out_path} ({os.path.getsize(out_path)} bytes)")


def process_naruto():
    print("\n=== Processing Naruto ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(RAW_DIR, "naruto.fbx"))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    # Keep ONLY clean Bip01| actions and drop duplicate mesh/mat action copies
    action_map = {
        "Bip01|_Idle|": "Idle",
        "Bip01|Walk|": "Walk",
        "Bip01|Run|": "Run",
        "Bip01|jump|": "Jump",
        "Bip01|Punch 01|": "Punch_Jab",
        "Bip01|Punch 03|": "Punch_Cross",
        "Bip01|Kick 01|": "Kick_Roundhouse",
        "Bip01|Block|": "Guard_Block",
        "Bip01|Dash|": "Dash",
        "Bip01|Hit 01|": "Hit",
        "Bip01|Die fall|": "KO",
        "Bip01|Rasengan Attack|": "Rasengan",
        "Bip01|Rasengan charge|": "Rasengan_Charge",
    }
    for act in list(bpy.data.actions):
        if act.name in action_map:
            act.name = action_map[act.name]
            act.use_fake_user = True
        else:
            bpy.data.actions.remove(act)

    # 1. Remove any stray Icosphere & keep Z-up orthogonal (NEVER tilt root off Idle lean!)
    for o in list(bpy.data.objects):
        if o.type == "MESH" and "icosphere" in o.name.lower():
            bpy.data.objects.remove(o, do_unlink=True)

    root_rot = bpy.data.objects.new("RotPivot", None)
    root_rot.rotation_mode = "QUATERNION"
    bpy.context.collection.objects.link(root_rot)
    for o in list(bpy.data.objects):
        if o != root_rot and o.parent is None:
            o.parent = root_rot

    # Align purely around World Z using Walk facing so feet stay flat and all clips stay upright
    walk_act = bpy.data.actions.get("Walk") or bpy.data.actions.get("Idle")
    arm.animation_data_create()
    arm.animation_data.action = walk_act
    bpy.context.scene.frame_set(int(walk_act.frame_range[0]) + 1)
    bpy.context.view_layer.update()

    l_foot = root_rot.matrix_world @ (arm.matrix_world @ arm.pose.bones["Bip01 L Foot"].head)
    l_toe = root_rot.matrix_world @ (arm.matrix_world @ arm.pose.bones["Bip01 L Toe1"].head)
    fwd_cur = Vector((l_toe.x - l_foot.x, l_toe.y - l_foot.y, 0.0))
    if fwd_cur.length > 0.01:
        fwd_cur.normalize()
        yaw_angle = math.atan2(Vector((0, -1, 0)).y, Vector((0, -1, 0)).x) - math.atan2(fwd_cur.y, fwd_cur.x)
        root_rot.rotation_quaternion = Euler((0.0, 0.0, yaw_angle), "XYZ").to_quaternion()
        bpy.context.view_layer.update()

    # 2. Straighten Naruto's hunched/tilted Idle spine & shoulders across all Idle frames so he stands straight!
    idle_act = bpy.data.actions["Idle"]
    arm.animation_data.action = idle_act
    f_start = int(round(idle_act.frame_range[0]))
    f_end = int(round(idle_act.frame_range[1]))
    pb_spine1 = arm.pose.bones.get("Bip01 Spine1") or arm.pose.bones.get("Bip01 Spine")
    pb_spine2 = arm.pose.bones.get("Bip01 Spine2") or pb_spine1

    # Measure mid-frame lean delta once and center Head directly above Pelvis (zero left/right bend!)
    f_mid = (f_start + f_end) // 2
    bpy.context.scene.frame_set(f_mid)
    bpy.context.view_layer.update()
    pv0 = arm.matrix_world @ arm.pose.bones["Bip01 Pelvis"].head
    sp0 = arm.matrix_world @ pb_spine1.head
    hd0 = arm.matrix_world @ arm.pose.bones["Bip01 Head"].head
    cur_vec = (hd0 - sp0)
    tgt_head = Vector((pv0.x, pv0.y, sp0.z + cur_vec.length))
    tgt_vec = (tgt_head - sp0)
    q_spine_fix = cur_vec.normalized().rotation_difference(tgt_vec.normalized())

    def _apply_world_rot_and_key(pb, q_world_delta, fr):
        if not pb:
            return
        p_mat = (arm.matrix_world @ pb.parent.matrix).to_3x3().normalized() if pb.parent else arm.matrix_world.to_3x3().normalized()
        cur_w = (arm.matrix_world @ pb.matrix).to_3x3().normalized()
        tgt_w = q_world_delta.to_matrix() @ cur_w
        rest_rel = (pb.parent.bone.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3()) if pb.parent else pb.bone.matrix_local.to_3x3()
        local_q = (p_mat @ rest_rel).inverted().to_quaternion() @ tgt_w.to_quaternion()
        if pb.rotation_mode == "QUATERNION":
            pb.rotation_quaternion = local_q
            pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)
        else:
            pb.rotation_euler = local_q.to_euler(pb.rotation_mode)
            pb.keyframe_insert(data_path="rotation_euler", frame=fr)

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for fr in range(f_start, f_end + 1):
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        if pb_spine1:
            _apply_world_rot_and_key(pb_spine1, q_spine_fix, fr)
            bpy.context.view_layer.update()
        if pb_spine2:
            ls = arm.matrix_world @ arm.pose.bones["Bip01 L Arm"].head
            rs = arm.matrix_world @ arm.pose.bones["Bip01 R Arm"].head
            v_lr = ls - rs
            v_lr_flat = Vector((v_lr.x, v_lr.y, 0.0))
            if v_lr.length > 0.02 and v_lr_flat.length > 0.02:
                q_level = Matrix.Identity(3).to_quaternion().slerp(v_lr.normalized().rotation_difference(v_lr_flat.normalized()), 0.9)
                _apply_world_rot_and_key(pb_spine2, q_level, fr)
    bpy.ops.object.mode_set(mode="OBJECT")

    f_idle = f_start + 1
    mins, maxs = eval_meshes_bbox(arm, "Idle", f_idle)
    sc = 1.72 / max(0.05, maxs.z - mins.z)
    root_rot.scale = (sc, sc, sc)
    bpy.context.view_layer.update()
    mins2, maxs2 = eval_meshes_bbox(arm, "Idle", f_idle)
    root_rot.location = (-(mins2.x + maxs2.x) * 0.5, -(mins2.y + maxs2.y) * 0.5, -mins2.z)
    bpy.context.view_layer.update()

    # Verify straight posture telemetry
    pv_v = arm.matrix_world @ arm.pose.bones["Bip01 Pelvis"].head
    hd_v = arm.matrix_world @ arm.pose.bones["Bip01 Head"].head
    lf_v = arm.matrix_world @ arm.pose.bones["Bip01 L Foot"].head
    rf_v = arm.matrix_world @ arm.pose.bones["Bip01 R Foot"].head
    ls_v = arm.matrix_world @ arm.pose.bones["Bip01 L Arm"].head
    rs_v = arm.matrix_world @ arm.pose.bones["Bip01 R Arm"].head
    print(f"  STRAIGHT QA: pelv->head=({hd_v.x-pv_v.x:.3f},{hd_v.y-pv_v.y:.3f},{hd_v.z-pv_v.z:.3f}) sh_z=({ls_v.z:.3f},{rs_v.z:.3f}) foot_z=({lf_v.z:.3f},{rf_v.z:.3f})")

    pack_all_images(1024)
    f_punch = int(bpy.data.actions["Punch_Cross"].frame_range[0]) + 4
    render_pose(arm, "Idle", f_idle, os.path.join(QA_DIR, "naruto_rest.png"))
    render_pose(arm, "Punch_Cross", f_punch, os.path.join(QA_DIR, "naruto_punch.png"))

    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    arm.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(f_idle)
    out_path = os.path.join(WEB_ASSETS, "naruto_game.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_animations=True, export_nla_strips=False)
    print(f"  EXPORTED: {out_path} ({os.path.getsize(out_path)} bytes)")


def process_spiderman():
    print("\n=== Processing Spider-Man ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW_DIR, "spiderman.glb"))
    for o in list(bpy.data.objects):
        if o.type == "MESH" and any(k in o.name.lower() for k in ("149", "157", "159", "icosphere", "manhole", "spider_wp", "web02")):
            bpy.data.objects.remove(o, do_unlink=True)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for pb in arm.pose.bones:
        pb.custom_shape = None
    base_pose = save_pose(arm)
    idle_act = next((a for a in bpy.data.actions if "@idle" in a.name.lower()), None)
    if idle_act:
        arm.animation_data_create()
        arm.animation_data.action = idle_act
        bpy.context.scene.frame_set(int(idle_act.frame_range[0]) + 2)
        bpy.context.view_layer.update()

    # Transfer broken ForeTwist* weights onto clean Bip001 L/R Forearm so Spider-Man's forearms NEVER tear or vanish!
    for o in [ob for ob in bpy.data.objects if ob.type == "MESH"]:
        vgs = {g.name: g for g in o.vertex_groups}
        for side_tok, target_name in [("L ForeTwist", "Bip001 L Forearm_019"), ("R ForeTwist", "Bip001 R Forearm_046")]:
            target_vg = vgs.get(target_name) or next((g for n, g in vgs.items() if target_name.split("_")[0].lower() in n.lower()), None)
            if not target_vg:
                continue
            twist_vgs = [g for n, g in vgs.items() if side_tok.lower() in n.lower()]
            if not twist_vgs:
                continue
            twist_ids = {g.index for g in twist_vgs}
            moved = 0
            for v in o.data.vertices:
                w_sum = sum(gr.weight for gr in v.groups if gr.group in twist_ids)
                if w_sum > 1e-4:
                    target_vg.add([v.index], w_sum, "ADD")
                    moved += 1
            for tg in twist_vgs:
                o.vertex_groups.remove(tg)
            if moved:
                print(f"  merged {side_tok}* -> {target_vg.name} on {o.name} ({moved} verts)")

    # Remove ONLY external Iron Spider leg pack (Object_161 / spider leg / spider body), NEVER suit forearms!
    for o in [ob for ob in bpy.data.objects if ob.type == "MESH"]:
        bad_gids = {g.index for g in o.vertex_groups if any(k in g.name for k in ("Bone_Chain", "BoneWL", "BoneWR", "spider leg", "spider body"))}
        if not bad_gids:
            continue
        to_del = set()
        for v in o.data.vertices:
            for grp in v.groups:
                if grp.group in bad_gids and grp.weight > 0.05:
                    to_del.add(v.index)
                    break
        if to_del and len(to_del) >= len(o.data.vertices) * 0.8:
            oname = o.name
            bpy.data.objects.remove(o, do_unlink=True)
            print(f"  removed accessory mesh {oname}")
        elif to_del:
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bm.verts.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.verts[i] for i in to_del if i < len(bm.verts)], context="VERTS")
            bm.to_mesh(o.data)
            bm.free()
            print(f"  cleaned {o.name}: deleted {len(to_del)} accessory verts")

    spidey_map = {
        "@idle": "Idle",
        "@walk": "Walk",
        "@dash": "Run",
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
        for k, target in spidey_map.items():
            if k in low and not bpy.data.actions.get(target):
                act.name = target
                act.use_fake_user = True
                renamed = True
                break
        if not renamed:
            bpy.data.actions.remove(act)

    # First normalize Spider-Man using clean torso mesh (Object_155) without hiding anything in depsgraph
    core_obj = bpy.data.objects.get("Object_155")
    root = normalize_root_container(
        arm, 1.70 if core_obj else 1.76, "Idle", 2,
        left_bone="Bip001 L UpperArm", right_bone="Bip001 R UpperArm", base_pose=base_pose,
        only_names={"Object_155"} if core_obj else None
    )

    # Now evaluate Object_151 and Object_153 in normalized Idle (0..1.76m) and prune ONLY corrupted wing vertices
    restore_pose(arm, base_pose)
    arm.animation_data_create()
    arm.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(2)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()

    def pt_seg_dist(p, a, b):
        ab = b - a
        l2 = ab.length_squared
        if l2 < 1e-10:
            return (p - a).length
        t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
        return (p - (a + ab * t)).length

    arm_mw = arm.matrix_world
    arm_segs = {}
    for pb in arm.pose.bones:
        if "forearm" in pb.name.lower() or "hand" in pb.name.lower():
            arm_segs[pb.name] = (arm_mw @ pb.head, arm_mw @ pb.tail)

    deleted_report = {}
    for oname in ("Object_151", "Object_153", "Object_155"):
        o = bpy.data.objects.get(oname)
        if not o:
            continue
        eo = o.evaluated_get(dg)
        me = eo.to_mesh()
        gnames = {g.index: g.name for g in o.vertex_groups}
        to_del = set()
        for i, v in enumerate(me.vertices):
            wp = eo.matrix_world @ v.co
            bad = abs(wp.x) > 0.75 or abs(wp.y) > 0.55 or wp.z > 1.95 or wp.z < -0.05
            if not bad:
                for grp in o.data.vertices[i].groups:
                    gn = gnames.get(grp.group, "")
                    if grp.weight > 0.25 and gn in arm_segs:
                        ha, hb = arm_segs[gn]
                        if pt_seg_dist(wp, ha, hb) > 0.25:
                            bad = True
                            break
            if bad:
                to_del.add(i)
        eo.to_mesh_clear()
        deleted_report[oname] = len(to_del)
        if to_del:
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bm.verts.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.verts[i] for i in to_del if i < len(bm.verts)], context="VERTS")
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(o.data)
            bm.free()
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
    print("  Spider-Man deleted outlier verts:", deleted_report)

    # Re-ground Spider-Man cleanly after removing any z-outliers
    nmin, nmax = eval_meshes_bbox(arm, "Idle", 2, base_pose=base_pose)
    if nmin.z != 0.0:
        root.location.z -= nmin.z
        bpy.context.view_layer.update()

    # Push all actions onto NLA tracks + clean F-curves (keep pelvis/root loc, strip limb loc/scale)
    arm.animation_data_create()
    for act in list(bpy.data.actions):
        fcurves_owner = None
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

    pack_all_images(1024)

    render_pose(arm, "Idle", 2, os.path.join(QA_DIR, "spiderman_rest.png"), base_pose=base_pose)
    render_pose(arm, "Punch_Jab", 8, os.path.join(QA_DIR, "spiderman_punch.png"), base_pose=base_pose)
    render_pose(arm, "Kick_Roundhouse", 10, os.path.join(QA_DIR, "spiderman_kick.png"), base_pose=base_pose)

    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    arm.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(2)
    out_path = os.path.join(WEB_ASSETS, "spiderman_game.glb")
    export_objs = [o for o in bpy.data.objects if o.type in ("MESH", "ARMATURE", "EMPTY") and "icosphere" not in o.name.lower()]
    bpy.ops.object.select_all(action="DESELECT")
    for o in export_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=out_path, export_format="GLB", use_selection=True,
        export_animations=True, export_nla_strips=True,
        export_draco_mesh_compression_enable=True,
    )
    print(f"  EXPORTED: {out_path} ({os.path.getsize(out_path)} bytes)")
    suit_tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"  SPIDEY REPORT: tris={suit_tris}, clips={[a.name for a in bpy.data.actions]}")


if __name__ == "__main__":
    only_targets = set()
    if "--" in sys.argv:
        only_targets = {a.lower() for a in sys.argv[sys.argv.index("--") + 1:]}

    if not only_targets or "goku" in only_targets:
        gojo_clips = extract_gojo_motion_samples()
        process_goku(gojo_clips)
    if not only_targets or "naruto" in only_targets:
        process_naruto()
    if not only_targets or "spiderman" in only_targets or "spidey" in only_targets:
        process_spiderman()
