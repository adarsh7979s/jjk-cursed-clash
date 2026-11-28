"""Retarget Mixamo locomotion onto Toji Zenin with tight Inverted Spear fist grip, author Zero-CE Blitz & spear slashes, export toji_game.glb, and render Cycles QA."""
import math
import os
import shutil
import sys
import traceback
import bpy
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
MASTER_BLEND = os.path.join(HERE, "Toji_Master.blend")
OUT_BLEND = os.path.join(HERE, "Toji_Master_Anim.blend")
OUT_GLB = os.path.join(HERE, "toji_game.glb")
WEB_GLB = r"d:\Animations\jjk_game\web\assets\toji_game.glb"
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


def curl_finger_chain(arm, side: str, fname: str, d_prox: float, d_int: float, d_dist: float):
    for seg, deg in [("Proximal", d_prox), ("Intermediate", d_int), ("Distal", d_dist)]:
        pb = arm.pose.bones.get(f"{side}{fname}{seg}")
        if pb:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Matrix.Rotation(math.radians(-deg), 3, "X").to_quaternion()


def curl_spear_grip(arm, side: str = "Right"):
    """Firm weapon hilt grip wrapping fingers cleanly around the Inverted Spear handle."""
    curl_finger_chain(arm, side, "Thumb", 52, 40, 28)
    for fn, p in [("Index", (82, 96, 65)), ("Middle", (86, 98, 68)), ("Ring", (86, 96, 68)), ("Little", (84, 92, 65))]:
        curl_finger_chain(arm, side, fn, *p)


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
        # Always lock RightHand weapon grip around Inverted Spear of Heaven hilt!
        curl_spear_grip(arm, "Right")
        for bname in bone_order:
            arm.pose.bones[bname].keyframe_insert(data_path="rotation_quaternion", frame=frame_num)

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


def author_combat_and_blitz_actions(arm):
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

    # 1. A_Pose_Rest (holding Inverted Spear firmly in right grip)
    reset_pose()
    act_rest = bpy.data.actions.new("A_Pose_Rest")
    act_rest.use_fake_user = True
    arm.animation_data.action = act_rest
    curl_spear_grip(arm, "Right")
    key_all(1)
    key_all(20)

    # 2. Zero_CE_Blitz (crouched low predator stance, Inverted Spear angled sharply forward!)
    reset_pose()
    act_blitz = bpy.data.actions.new("Zero_CE_Blitz")
    act_blitz.use_fake_user = True
    arm.animation_data.action = act_blitz
    set_world_rot(arm, "Chest", Vector((-0.08, -0.35, 0.93)), Vector((0.92, -0.38, 0)))
    set_world_rot(arm, "Head", Vector((0.02, -0.10, 0.99)), Vector((1, 0, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.24, -0.68, -0.69)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.10, -0.96, 0.25)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightHand", Vector((-0.05, -0.98, 0.18)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.45, -0.45, -0.77)), Vector((0, -1, 0)))
    set_world_rot(arm, "LeftLowerArm", Vector((0.15, -0.88, 0.45)), Vector((0, 0, 1)))
    curl_spear_grip(arm, "Right")
    curl_spear_grip(arm, "Left")
    key_all(1)
    key_all(30)

    # 3. Punch_Jab (left swift strike while RightHand clutches spear ready at chest)
    reset_pose()
    act_jab = bpy.data.actions.new("Punch_Jab")
    act_jab.use_fake_user = True
    arm.animation_data.action = act_jab
    set_world_rot(arm, "Chest", Vector((-0.08, -0.15, 0.98)), Vector((0.88, 0.48, 0)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.10, -0.96, 0.25)), Vector((0, -1, 0)))
    set_world_rot(arm, "LeftLowerArm", Vector((0.02, -0.99, 0.10)), Vector((0, -1, 0)))
    set_world_rot(arm, "LeftHand", Vector((0.0, -0.99, 0.05)), Vector((0, 0, 1)))
    curl_spear_grip(arm, "Left")
    set_world_rot(arm, "RightUpperArm", Vector((-0.30, -0.55, -0.78)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((0.10, -0.85, 0.52)), Vector((0, -1, 0)))
    curl_spear_grip(arm, "Right")
    key_all(1)
    key_all(20)

    # 4. Punch_Cross (right spear slash) & Kick_Roundhouse
    reset_pose()
    act_cross = bpy.data.actions.new("Punch_Cross")
    act_cross.use_fake_user = True
    arm.animation_data.action = act_cross
    set_world_rot(arm, "Chest", Vector((0.14, -0.22, 0.96)), Vector((0.86, -0.50, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.08, -0.96, 0.26)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.02, -0.99, 0.10)), Vector((0, -1, 0)))
    curl_spear_grip(arm, "Right")
    curl_spear_grip(arm, "Left")
    key_all(1)
    key_all(20)

    reset_pose()
    act_kick = bpy.data.actions.new("Kick_Roundhouse")
    act_kick.use_fake_user = True
    arm.animation_data.action = act_kick
    set_world_rot(arm, "RightUpperLeg", Vector((-0.82, -0.52, 0.22)), Vector((0, 1, 0)))
    set_world_rot(arm, "RightLowerLeg", Vector((-0.78, -0.60, 0.15)), Vector((0, 1, 0)))
    curl_spear_grip(arm, "Right")
    curl_spear_grip(arm, "Left")
    key_all(1)
    key_all(20)

    bpy.ops.object.mode_set(mode="OBJECT")
    return [act_rest, act_blitz, act_jab, act_cross, act_kick]


def render_qa_suite(arm, act_rest, act_blitz):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type == "OPTIX")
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
        bg.inputs[0].default_value = (0.34, 0.35, 0.40, 1.0)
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
    l2 = add_area("QA_Fill", (-2.2, -2.4, 1.4), (0, 0, 0.95), 160, 3.0, (0.88, 0.93, 1.0))
    l3 = add_area("QA_Rim", (-0.4, 2.5, 2.2), (0, 0, 1.15), 260, 1.6, (0.85, 0.78, 1.0))

    cd = bpy.data.cameras.new("QA_Cam")
    cam = bpy.data.objects.new("QA_Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam

    shots = [
        ("toji_01_front", act_rest, (0.0, -4.3, 0.96), (0.0, 0.0, 0.95), 75),
        ("toji_02_back", act_rest, (0.0, 4.3, 0.96), (0.0, 0.0, 0.95), 75),
        ("toji_03_threeq", act_rest, (-2.6, -3.3, 1.15), (0.0, 0.0, 0.96), 75),
        ("toji_04_face_scar", act_rest, (-0.12, -0.82, 1.72), (0.0, -0.02, 1.69), 88),
        ("toji_05_spear_grip", act_rest, (-0.95, -0.95, 1.02), (-0.45, -0.15, 0.94), 78),
        ("toji_06_blitz_pose", act_blitz, (-1.8, -2.2, 1.25), (0.0, -0.1, 1.15), 68),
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
    arm = bpy.data.objects["Toji_Armature"]
    arm.animation_data_create()

    act_idle = apply_retargeted_action(arm, "Idle", idle_s, loop_close=True)
    act_walk = apply_retargeted_action(arm, "Walk", walk_s, loop_close=True)
    act_run = apply_retargeted_action(arm, "Run", run_s, loop_close=True)
    act_jump = apply_retargeted_action(arm, "Jump", jump_s, loop_close=False)
    spec_acts = author_combat_and_blitz_actions(arm)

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
    print(f"Exported Toji Zenin GLB -> {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    render_qa_suite(arm, spec_acts[0], spec_acts[1])
    print("ALL TOJI ZENIN QA RENDERS COMPLETE.")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
