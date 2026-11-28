"""Retarget Mixamo locomotion, author Sukuna V2 combat & Enmaten Malevolent Shrine pose cleanly (zero finger explosion), export sukuna_game.glb, and render Cycles QA."""
import math
import os
import shutil
import sys
import traceback
import bpy
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
MASTER_BLEND = os.path.join(HERE, "Sukuna_Master.blend")
OUT_BLEND = os.path.join(HERE, "Sukuna_Master_Anim.blend")
OUT_GLB = os.path.join(HERE, "sukuna_game.glb")
WEB_GLB = r"d:\Animations\jjk_game\web\assets\sukuna_game.glb"
ANIMS_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98\anims"
QA_DIR = os.path.join(HERE, "renders_qa")
os.makedirs(QA_DIR, exist_ok=True)
os.makedirs(os.path.dirname(WEB_GLB), exist_ok=True)

SRC_TO_DST = {
    "mixamorig:Hips": "Hips", "mixamorig:Spine": "Spine", "mixamorig:Spine1": "Spine1",
    "mixamorig:Spine2": "Chest", "mixamorig:Neck": "Neck", "mixamorig:Head": "Head",
    "mixamorig:LeftShoulder": "LeftShoulder", "mixamorig:LeftArm": "LeftUpperArm",
    "mixamorig:LeftForeArm": "LeftLowerArm", "mixamorig:LeftHand": "LeftHand",
    "mixamorig:RightShoulder": "RightShoulder", "mixamorig:RightArm": "RightUpperArm",
    "mixamorig:RightForeArm": "RightLowerArm", "mixamorig:RightHand": "RightHand",
    "mixamorig:LeftUpLeg": "LeftUpperLeg", "mixamorig:LeftLeg": "LeftLowerLeg",
    "mixamorig:LeftFoot": "LeftFoot", "mixamorig:LeftToeBase": "LeftToes",
    "mixamorig:RightUpLeg": "RightUpperLeg", "mixamorig:RightLeg": "RightLowerLeg",
    "mixamorig:RightFoot": "RightFoot", "mixamorig:RightToeBase": "RightToes",
}
for side in ("Left", "Right"):
    for src_f, dst_f in [("Thumb", "Thumb"), ("Index", "Index"), ("Middle", "Middle"), ("Ring", "Ring"), ("Pinky", "Little")]:
        SRC_TO_DST[f"mixamorig:{side}Hand{src_f}1"] = f"{side}{dst_f}Proximal"
        SRC_TO_DST[f"mixamorig:{side}Hand{src_f}2"] = f"{side}{dst_f}Intermediate"
        SRC_TO_DST[f"mixamorig:{side}Hand{src_f}3"] = f"{side}{dst_f}Distal"


def extract_mocap_world_data(fbx_name, exact_or_substr, stride=1, max_frames=90):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(ANIMS_DIR, fbx_name))
    src_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    act = bpy.data.actions.get(exact_or_substr)
    if act is None:
        cands = [a for a in bpy.data.actions if exact_or_substr.lower() in a.name.lower() and (a.frame_range[1] - a.frame_range[0]) >= 8 and ".00" not in a.name]
        pool = cands if cands else [a for a in bpy.data.actions if (a.frame_range[1] - a.frame_range[0]) >= 8]
        act = min(pool, key=lambda a: len(a.name)) if pool else max(bpy.data.actions, key=lambda a: a.frame_range[1] - a.frame_range[0])

    src_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    rest_world_rot = {sn: (src_arm.matrix_world @ src_arm.data.bones[sn].matrix_local).to_3x3().normalized() for sn in SRC_TO_DST if src_arm.data.bones.get(sn)}
    hips_rest_pos = (src_arm.matrix_world @ src_arm.data.bones["mixamorig:Hips"].head_local).copy()

    src_arm.data.pose_position = "POSE"
    src_arm.animation_data_create()
    src_arm.animation_data.action = act
    f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))
    frames = list(range(f0, f1 + 1, stride))[:max_frames]

    samples = []
    for fr in frames:
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        deltas = {}
        for sn, dn in SRC_TO_DST.items():
            pb = src_arm.pose.bones.get(sn)
            if pb and sn in rest_world_rot:
                deltas[dn] = ((src_arm.matrix_world @ pb.matrix).to_3x3().normalized()) @ rest_world_rot[sn].inverted()
        hip_pb = src_arm.pose.bones.get("mixamorig:Hips")
        hip_pos = (src_arm.matrix_world @ hip_pb.matrix.translation) if hip_pb else hips_rest_pos
        samples.append((deltas, Vector((0.0, 0.0, hip_pos.z - hips_rest_pos.z))))
    return samples


def apply_retargeted_action(arm, act_name, samples, loop_close=True):
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dst_rest_world, dst_rest_rel = {}, {}
    dst_hips_z = (arm.matrix_world @ arm.data.bones["Hips"].head_local).z
    for b in arm.data.bones:
        dst_rest_world[b.name] = (arm.matrix_world @ b.matrix_local).to_3x3().normalized()
        dst_rest_rel[b.name] = (dst_rest_world[b.parent.name].inverted() @ dst_rest_world[b.name]) if b.parent else (arm.matrix_world.to_3x3().normalized().inverted() @ dst_rest_world[b.name])

    arm.data.pose_position = "POSE"
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    act = bpy.data.actions.new(act_name)
    act.use_fake_user = True
    arm.animation_data.action = act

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

    inv_hips = arm.data.bones["Hips"].matrix_local.to_3x3().inverted()
    for idx, (deltas, hip_delta) in enumerate(use_samples):
        frame_num = 1 + idx
        cur_world = {}
        for bname in bone_order:
            pb = arm.pose.bones[bname]
            target_world = deltas.get(bname, Matrix.Identity(3)) @ dst_rest_world[bname]
            r_rest_world = (cur_world[pb.parent.name] @ dst_rest_rel[bname]) if pb.parent else (arm.matrix_world.to_3x3().normalized() @ dst_rest_rel[bname])
            pb.rotation_quaternion = (r_rest_world.inverted() @ target_world).to_quaternion()
            cur_world[bname] = target_world
            if bname == "Hips":
                pb.location = inv_hips @ Vector((0.0, 0.0, hip_delta.z * (dst_hips_z / 1.016)))
                pb.keyframe_insert(data_path="location", frame=frame_num)
            pb.keyframe_insert(data_path="rotation_quaternion", frame=frame_num)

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
    r_tgt = Matrix((x_w, y_w, z_w)).transposed()
    parent_w = (arm.matrix_world @ pb.parent.matrix).to_3x3() if pb.parent else arm.matrix_world.to_3x3()
    rest_rel = (pb.parent.bone.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3()) if pb.parent else pb.bone.matrix_local.to_3x3()
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = ((parent_w @ rest_rel).inverted() @ r_tgt).to_quaternion()
    bpy.context.view_layer.update()


def curl_finger_chain(arm, side: str, fname: str, d_prox: float, d_int: float, d_dist: float):
    """Curl finger joints strictly in palmar flexion plane using bone roll aligned with dorsal Z (positive X_local curl toward palm!)."""
    # Remember in build_sukuna_master.py: eb.align_roll(dorsal_hint) puts local +Z along dorsal outer face!
    # Therefore rotating around local +X by NEGATIVE degrees bends bone +Y (tip) INWARD into palm (dorsal +Z stays outside)!
    for seg, deg in [("Proximal", d_prox), ("Intermediate", d_int), ("Distal", d_dist)]:
        pb = arm.pose.bones.get(f"{side}{fname}{seg}")
        if pb:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Matrix.Rotation(math.radians(-deg), 3, "X").to_quaternion()


def curl_fist(arm, side: str):
    curl_finger_chain(arm, side, "Thumb", 48, 36, 25)
    for fn, p in [("Index", (78, 92, 62)), ("Middle", (82, 95, 65)), ("Ring", (84, 95, 65)), ("Little", (84, 92, 62))]:
        curl_finger_chain(arm, side, fn, *p)


def author_combat_and_domain_actions(arm):
    """Create A_Pose_Rest, Malevolent_Shrine (Enmaten clasped hands), Punch_Jab, Punch_Cross, and Kick_Roundhouse."""
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    def reset_pose():
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Matrix.Identity(3).to_quaternion()
            pb.location = Vector((0, 0, 0))
        bpy.context.view_layer.update()

    def key_all(fr):
        for pb in arm.pose.bones:
            pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)
            if pb.name == "Hips":
                pb.keyframe_insert(data_path="location", frame=fr)

    # 1. A_Pose_Rest
    reset_pose()
    act_rest = bpy.data.actions.new("A_Pose_Rest")
    act_rest.use_fake_user = True
    arm.animation_data.action = act_rest
    key_all(1)
    key_all(20)

    # 2. Malevolent_Shrine: Enmaten Domain Expansion Seal (both hands upright/clasped at sternum, Ring & Little cleanly folded!)
    reset_pose()
    act_ms = bpy.data.actions.new("Malevolent_Shrine")
    act_ms.use_fake_user = True
    arm.animation_data.action = act_ms
    set_world_rot(arm, "Chest", Vector((0, -0.05, 0.99)), Vector((1, 0, 0)))
    set_world_rot(arm, "Head", Vector((0, 0.04, 0.99)), Vector((1, 0, 0)))
    for side, sx in [("Left", 1.0), ("Right", -1.0)]:
        set_world_rot(arm, f"{side}UpperArm", Vector((sx * 0.25, -0.72, -0.65)), Vector((-sx, -0.2, 0)))
        set_world_rot(arm, f"{side}LowerArm", Vector((-sx * 0.45, -0.58, 0.68)), Vector((0, -0.8, -0.5)))
        # Upright palms touching inward gently near center sternum
        set_world_rot(arm, f"{side}Hand", Vector((0.0, -0.22, 0.97)), Vector((-sx, 0, 0)))
        curl_finger_chain(arm, side, "Ring", 76, 92, 68)
        curl_finger_chain(arm, side, "Little", 78, 92, 68)
    key_all(1)
    key_all(30)

    # 3. Punch_Jab (with full closed fists so CombatAnimationFactory extracts true fist curls natively!)
    reset_pose()
    act_jab = bpy.data.actions.new("Punch_Jab")
    act_jab.use_fake_user = True
    arm.animation_data.action = act_jab
    set_world_rot(arm, "Chest", Vector((-0.08, -0.15, 0.98)), Vector((0.88, 0.48, 0)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.10, -0.96, 0.25)), Vector((0, -1, 0)))
    set_world_rot(arm, "LeftLowerArm", Vector((0.02, -0.99, 0.10)), Vector((0, -1, 0)))
    set_world_rot(arm, "LeftHand", Vector((0.0, -0.99, 0.05)), Vector((0, 0, 1)))
    curl_fist(arm, "Left")
    set_world_rot(arm, "RightUpperArm", Vector((-0.30, -0.55, -0.78)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((0.10, -0.85, 0.52)), Vector((0, -1, 0)))
    curl_fist(arm, "Right")
    key_all(1)
    key_all(20)

    # 4. Punch_Cross & Kick_Roundhouse (complete clean action set)
    reset_pose()
    act_cross = bpy.data.actions.new("Punch_Cross")
    act_cross.use_fake_user = True
    arm.animation_data.action = act_cross
    set_world_rot(arm, "Chest", Vector((0.12, -0.18, 0.97)), Vector((0.88, -0.48, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.10, -0.96, 0.25)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.02, -0.99, 0.10)), Vector((0, -1, 0)))
    curl_fist(arm, "Right")
    curl_fist(arm, "Left")
    key_all(1)
    key_all(20)

    reset_pose()
    act_kick = bpy.data.actions.new("Kick_Roundhouse")
    act_kick.use_fake_user = True
    arm.animation_data.action = act_kick
    set_world_rot(arm, "RightUpperLeg", Vector((-0.82, -0.52, 0.22)), Vector((0, 1, 0)))
    set_world_rot(arm, "RightLowerLeg", Vector((-0.78, -0.60, 0.15)), Vector((0, 1, 0)))
    curl_fist(arm, "Left")
    curl_fist(arm, "Right")
    key_all(1)
    key_all(20)

    bpy.ops.object.mode_set(mode="OBJECT")
    return [act_rest, act_ms, act_jab, act_cross, act_kick]


def render_qa_suite(arm, act_rest, act_ms):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type == "OPTIX")
    scene.cycles.device = "GPU"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_use_gpu = True
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 1250
    scene.view_settings.view_transform = "AgX"

    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.35, 0.36, 0.40, 1.0)
        bg.inputs[1].default_value = 1.05

    bpy.ops.mesh.primitive_plane_add(size=8.0, location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.name = "QA_Floor"
    fl.is_shadow_catcher = True

    def add_area(name, loc, tgt, e, sz, col=(1, 1, 1)):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = e
        ld.size = sz
        ld.color = col
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(tgt) - lo.location).to_track_quat("-Z", "Y").to_euler()
        return lo

    l1 = add_area("QA_Key", (1.9, -2.8, 2.2), (0, 0, 0.98), 320, 2.2, (1.0, 0.97, 0.94))
    l2 = add_area("QA_Fill", (-2.2, -2.4, 1.4), (0, 0, 0.95), 150, 3.0, (0.88, 0.93, 1.0))
    l3 = add_area("QA_Rim", (-0.4, 2.5, 2.2), (0, 0, 1.15), 250, 1.6, (1.0, 0.88, 0.88))

    cd = bpy.data.cameras.new("QA_Cam")
    cam = bpy.data.objects.new("QA_Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam

    shots = [
        ("sukuna_01_front", act_rest, (0.0, -4.3, 0.96), (0.0, 0.0, 0.95), 75),
        ("sukuna_02_side", act_rest, (-4.3, 0.0, 0.96), (0.0, 0.02, 0.95), 75),
        ("sukuna_03_back", act_rest, (0.0, 4.3, 0.96), (0.0, 0.0, 0.95), 75),
        ("sukuna_04_threeq", act_rest, (2.7, -3.3, 1.12), (0.0, 0.0, 0.96), 75),
        ("sukuna_05_face_detail", act_rest, (0.08, -0.82, 1.72), (0.0, -0.02, 1.69), 88),
        ("sukuna_06_back_shoulder_obi", act_rest, (-0.32, 1.48, 1.25), (-0.04, 0.02, 1.22), 75),
        ("sukuna_07_clawed_hand", act_rest, (0.82, -0.45, 1.06), (0.45, -0.05, 1.00), 95),
        ("sukuna_08_malevolent_shrine", act_ms, (0.45, -1.95, 1.38), (0.0, 0.0, 1.32), 68),
    ]
    for nm, act, loc, tgt, lens in shots:
        arm.animation_data.action = act
        scene.frame_set(1)
        bpy.context.view_layer.update()
        cd.lens = lens
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(QA_DIR, f"{nm}.png")
        bpy.ops.render.render(write_still=True)

    for obj in (fl, l1, l2, l3, cam):
        bpy.data.objects.remove(obj, do_unlink=True)


def main():
    idle_s = extract_mocap_world_data("Idle.fbx", "Armature|Armature|Idle", stride=3, max_frames=80)
    walk_s = extract_mocap_world_data("Walking.fbx", "Armature|mixamo.com|Layer0", stride=1, max_frames=40)
    run_s = extract_mocap_world_data("Running.fbx", "Armature|mixamo.com|Layer0", stride=1, max_frames=30)
    jump_s = extract_mocap_world_data("Jump.fbx", "Armature|mixamo.com|Layer0", stride=1, max_frames=40)

    bpy.ops.wm.open_mainfile(filepath=MASTER_BLEND)
    arm = bpy.data.objects["Sukuna_Armature"]
    arm.animation_data_create()

    act_idle = apply_retargeted_action(arm, "Idle", idle_s, loop_close=True)
    act_walk = apply_retargeted_action(arm, "Walk", walk_s, loop_close=True)
    act_run = apply_retargeted_action(arm, "Run", run_s, loop_close=True)
    act_jump = apply_retargeted_action(arm, "Jump", jump_s, loop_close=False)
    spec_acts = author_combat_and_domain_actions(arm)  # Rest, MS, Jab, Cross, Kick

    all_acts = spec_acts + [act_idle, act_walk, act_run, act_jump]
    while arm.animation_data.nla_tracks:
        arm.animation_data.nla_tracks.remove(arm.animation_data.nla_tracks[0])
    for a in all_acts:
        tr = arm.animation_data.nla_tracks.new()
        tr.name = a.name
        tr.strips.new(a.name, 1, a)

    arm.animation_data.action = spec_acts[0]
    bpy.context.scene.frame_set(1)

    all_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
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
    shutil.copy2(OUT_GLB, WEB_GLB)
    print(f"Exported Sukuna V2 GLB -> {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    render_qa_suite(arm, spec_acts[0], spec_acts[1])
    print("ALL SUKUNA V2 QA RENDERS COMPLETE.")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
