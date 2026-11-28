"""
export_toji_boss_glb.py
Adds ISOH_BladeBase socket + Toji_Heavenly_Dash / Toji_FuryCut_Windup / Toji_FuryCut_Blitz /
Toji_FuryCut_Finisher animation clips onto Toji_Fushiguro_Master.blend and exports
lightweight WEBP GLB to d:\Animations\jjk_game\web\assets\Toji_Fushiguro.glb.
"""

import math
import os
import shutil
import bpy
from mathutils import Matrix, Vector, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
MASTER_BLEND = os.path.join(HERE, "Toji_Fushiguro_Master.blend")
OUT_GLB = os.path.join(HERE, "Toji_Fushiguro.glb")
WEB_GLB = r"d:\Animations\jjk_game\web\assets\Toji_Fushiguro.glb"
WEB_LEGACY_GLB = r"d:\Animations\jjk_game\web\assets\toji_game.glb"


def set_world_rot(arm, pb_name, target_y, target_x_hint):
    pb = arm.pose.bones[pb_name]
    bpy.context.view_layer.update()
    y_w = target_y.normalized()
    z_w = target_x_hint.cross(y_w)
    if z_w.length < 1e-4:
        z_w = Vector((0, 0, 1)).cross(y_w)
    z_w.normalize()
    x_w = y_w.cross(z_w).normalized()
    r_tgt = Matrix((x_w, y_w, z_w)).transposed()
    parent_w = (arm.matrix_world @ pb.parent.matrix).to_3x3() if pb.parent else arm.matrix_world.to_3x3()
    rest_rel = (
        (pb.parent.bone.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3())
        if pb.parent
        else pb.bone.matrix_local.to_3x3()
    )
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = ((parent_w @ rest_rel).inverted() @ r_tgt).to_quaternion()
    bpy.context.view_layer.update()


def curl_finger_chain(arm, side: str, fname: str, d_prox: float, d_int: float, d_dist: float):
    for seg, deg in [("Proximal", d_prox), ("Intermediate", d_int), ("Distal", d_dist)]:
        pb = arm.pose.bones.get(f"{side}{fname}{seg}")
        if pb:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Matrix.Rotation(math.radians(-deg), 3, "X").to_quaternion()


def curl_spear_grip(arm, side="Right"):
    curl_finger_chain(arm, side, "Thumb", 54, 42, 30)
    for fn, p in [("Index", (84, 96, 68)), ("Middle", (86, 98, 70)), ("Ring", (86, 96, 68)), ("Little", (84, 92, 66))]:
        curl_finger_chain(arm, side, fn, *p)


def attach_bone_socket(arm, col, name, world_pos):
    old = bpy.data.objects.get(name)
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    emp = bpy.data.objects.new(name, None)
    emp.empty_display_type = "PLAIN_AXES"
    emp.empty_display_size = 0.045
    col.objects.link(emp)
    emp.parent = arm
    emp.parent_type = "BONE"
    emp.parent_bone = "RightHand"
    emp.matrix_parent_inverse = Matrix.Identity(4)
    emp.location = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    bone_base_world = emp.matrix_world.copy()
    emp.location = bone_base_world.inverted() @ world_pos
    bpy.context.view_layer.update()
    return emp


def ensure_nla_strip(arm, act):
    if not arm.animation_data:
        arm.animation_data_create()
    while True:
        tr = arm.animation_data.nla_tracks.get(act.name)
        if not tr:
            break
        arm.animation_data.nla_tracks.remove(tr)
    track = arm.animation_data.nla_tracks.new()
    track.name = act.name
    f0 = int(round(act.frame_range[0]))
    strip = track.strips.new(act.name, f0, act)
    strip.action_frame_start = act.frame_range[0]
    strip.action_frame_end = act.frame_range[1]
    strip.name = act.name


def main():
    bpy.ops.wm.open_mainfile(filepath=MASTER_BLEND)
    arm = bpy.data.objects["Toji_Armature"]
    col = bpy.data.collections["Toji_Fushiguro"]
    spear = bpy.data.objects["Toji_Inverted_Spear"]
    guard = bpy.data.objects["Toji_Spear_Guard"]

    # 1. Reset to REST pose to measure & attach exact ISOH_BladeBase & ISOH_BladeTip
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    rh_pos_rest = arm.matrix_world @ arm.data.bones["RightHand"].head_local
    guard_center = sum((guard.matrix_world @ v.co for v in guard.data.vertices), Vector()) / len(guard.data.vertices)
    tip_world = max((spear.matrix_world @ v.co for v in spear.data.vertices), key=lambda p: (p - rh_pos_rest).length)
    base_world = min((spear.matrix_world @ v.co for v in spear.data.vertices), key=lambda p: (p - guard_center).length)

    tip_emp = attach_bone_socket(arm, col, "ISOH_BladeTip", tip_world)
    base_emp = attach_bone_socket(arm, col, "ISOH_BladeBase", base_world)
    print(f"Attached sockets | Tip={tip_emp.matrix_world.translation[:]} | Base={base_emp.matrix_world.translation[:]}")

    # 2. Switch to POSE mode & author the 4 custom Toji animations cleanly
    arm.data.pose_position = "POSE"
    arm.animation_data.use_nla = False
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    def reset_pose():
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Matrix.Identity(3).to_quaternion()
            pb.rotation_euler = Euler((0, 0, 0), "XYZ")
            pb.location = Vector((0, 0, 0))
        bpy.context.view_layer.update()

    def key_all(fr):
        for pb in arm.pose.bones:
            pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)
            if pb.name == "Hips":
                pb.keyframe_insert(data_path="location", frame=fr)

    def make_action(name):
        old = bpy.data.actions.get(name)
        if old:
            bpy.data.actions.remove(old, do_unlink=True)
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data.action = act
        if getattr(act, "slots", None):
            try:
                arm.animation_data.action_slot = act.slots[0]
            except Exception:
                pass
        return act

    # A. Toji_Heavenly_Dash (blinding low predator dash lunge, spear trailing aggressively back-right)
    act_hd = make_action("Toji_Heavenly_Dash")
    reset_pose()
    arm.pose.bones["Hips"].location = Vector((0.0, -0.14, 0.0))
    set_world_rot(arm, "Hips", Vector((0.0, -0.35, 0.94)), Vector((1, 0, 0)))
    set_world_rot(arm, "Chest", Vector((0.12, -0.58, 0.80)), Vector((0.92, -0.36, 0)))
    set_world_rot(arm, "Head", Vector((0.0, 0.14, 0.99)), Vector((1, 0, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.34, 0.72, -0.60)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.18, 0.86, -0.47)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightHand", Vector((-0.12, 0.94, -0.32)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.36, -0.78, 0.51)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftLowerArm", Vector((-0.24, -0.92, 0.30)), Vector((0, 0, 1)))
    curl_spear_grip(arm, "Right")
    curl_spear_grip(arm, "Left")
    key_all(1)
    arm.pose.bones["Hips"].location = Vector((0.0, -0.16, 0.04))
    key_all(12)
    arm.pose.bones["Hips"].location = Vector((0.0, -0.14, 0.0))
    key_all(22)

    # B. Toji_FuryCut_Windup (0.40s coiled assassin draw pulling ISOH low & back across hip)
    act_wu = make_action("Toji_FuryCut_Windup")
    reset_pose()
    arm.pose.bones["Hips"].location = Vector((0.0, -0.18, 0.0))
    set_world_rot(arm, "Chest", Vector((-0.38, -0.36, 0.85)), Vector((0.72, -0.68, 0)))
    set_world_rot(arm, "Head", Vector((0.05, -0.18, 0.98)), Vector((1, 0, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.68, 0.52, -0.52)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.38, 0.82, -0.42)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightHand", Vector((-0.25, 0.90, -0.35)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.28, -0.82, 0.48)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftLowerArm", Vector((-0.32, -0.72, 0.61)), Vector((0, 0, 1)))
    curl_spear_grip(arm, "Right")
    curl_spear_grip(arm, "Left")
    key_all(1)
    key_all(10)

    # C. Toji_FuryCut_Blitz (rapid wide cross-slash swipe driving ISOH across chest/front)
    act_bl = make_action("Toji_FuryCut_Blitz")
    reset_pose()
    arm.pose.bones["Hips"].location = Vector((0.0, -0.10, 0.03))
    set_world_rot(arm, "Chest", Vector((-0.32, -0.30, 0.89)), Vector((0.80, -0.58, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.62, 0.35, -0.70)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.30, 0.78, 0.55)), Vector((0, 0, 1)))
    curl_spear_grip(arm, "Right")
    curl_spear_grip(arm, "Left")
    key_all(1)

    reset_pose()
    arm.pose.bones["Hips"].location = Vector((0.0, -0.12, -0.05))
    set_world_rot(arm, "Chest", Vector((0.46, -0.24, 0.85)), Vector((0.76, 0.64, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((0.48, -0.86, 0.16)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightLowerArm", Vector((0.42, -0.90, 0.12)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightHand", Vector((0.36, -0.92, 0.14)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.55, 0.35, -0.75)), Vector((0, 0, 1)))
    curl_spear_grip(arm, "Right")
    curl_spear_grip(arm, "Left")
    key_all(5)
    key_all(10)

    # D. Toji_FuryCut_Finisher (0.60s chest-pierce lunge driving RightHand & ISOH forward!)
    act_fn = make_action("Toji_FuryCut_Finisher")
    reset_pose()
    arm.pose.bones["Hips"].location = Vector((0.0, -0.16, 0.02))
    set_world_rot(arm, "Chest", Vector((-0.38, -0.25, 0.89)), Vector((0.72, -0.68, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.60, 0.50, -0.62)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.18, -0.82, 0.54)), Vector((0, 0, 1)))
    curl_spear_grip(arm, "Right")
    curl_spear_grip(arm, "Left")
    key_all(1)

    reset_pose()
    arm.pose.bones["Hips"].location = Vector((0.0, -0.11, -0.09))
    set_world_rot(arm, "Chest", Vector((0.34, -0.34, 0.87)), Vector((0.74, 0.66, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.04, -0.99, 0.14)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightLowerArm", Vector((0.02, -0.99, 0.10)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightHand", Vector((0.0, -0.99, 0.12)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.52, 0.42, -0.74)), Vector((0, 0, 1)))
    curl_spear_grip(arm, "Right")
    curl_spear_grip(arm, "Left")
    key_all(6)
    key_all(14)

    bpy.ops.object.mode_set(mode="OBJECT")

    # Push new clips cleanly to NLA tracks so glTF exports all animations consistently
    for a in (act_hd, act_wu, act_bl, act_fn):
        ensure_nla_strip(arm, a)

    # Restore rest action cleanly for export
    rest_act = bpy.data.actions.get("A_Pose_Rest") or bpy.data.actions["Idle"]
    reset_pb = True
    for pb in arm.pose.bones:
        pb.rotation_quaternion = Matrix.Identity(3).to_quaternion()
        pb.rotation_euler = Euler((0, 0, 0), "XYZ")
        pb.location = Vector((0, 0, 0))
    arm.animation_data.use_nla = True
    arm.animation_data.action = rest_act
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    # Export Draco + WebP optimized Toji_Fushiguro.glb!
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for o in col.objects:
        if o.type in ("MESH", "EMPTY"):
            o.select_set(True)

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
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    os.makedirs(os.path.dirname(WEB_GLB), exist_ok=True)
    shutil.copy2(OUT_GLB, WEB_GLB)
    shutil.copy2(OUT_GLB, WEB_LEGACY_GLB)
    sz = os.path.getsize(WEB_GLB)
    print(f"Exported Toji_Fushiguro.glb ({sz/1048576:.2f} MB) -> {WEB_GLB}")


if __name__ == "__main__":
    main()
