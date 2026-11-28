"""Rig Gojo Satoru with a game-ready humanoid + 30-finger Armature, pose actions, and GLB export."""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector, Euler

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import gojo_parts as GP  # noqa: E402

SCULPT_BLEND = HERE / "Gojo_Satoru_Sculpted.blend"
MASTER_BLEND = HERE / "Gojo_Satoru_Master.blend"
GAME_GLB = HERE / "gojo_satoru_game.glb"
RENDER_DIR = HERE / "renders"


def point_seg_dist(p: Vector, a: Vector, b: Vector) -> float:
    ab = b - a
    l2 = ab.length_squared
    if l2 < 1e-10:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
    return (p - (a + ab * t)).length


def build_armature(wrist_l: Vector, wrist_r: Vector):
    """Build Godot/Mixamo-compatible humanoid + articulated 30-finger Armature."""
    arm_data = bpy.data.armatures.new("Gojo_Rig_Data")
    arm_obj = bpy.data.objects.new("Gojo_Rig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones

    def add_bone(name: str, head: tuple | Vector, tail: tuple | Vector, parent=None, connect=False, roll=0.0):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        b.roll = roll
        if parent is not None:
            b.parent = parent
            b.use_connect = connect
        return b

    root = add_bone("Root", (0, 0, 0), (0, 0, 0.22))
    hips = add_bone("Hips", (0, 0.015, 0.96), (0, 0.015, 1.09), parent=root)
    spine = add_bone("Spine", (0, 0.015, 1.09), (0, 0.015, 1.24), parent=hips, connect=True)
    chest = add_bone("Chest", (0, 0.015, 1.24), (0, 0.020, 1.40), parent=spine, connect=True)
    u_chest = add_bone("UpperChest", (0, 0.020, 1.40), (0, 0.018, 1.54), parent=chest, connect=True)
    neck = add_bone("Neck", (0, 0.018, 1.54), (0, 0.010, 1.64), parent=u_chest, connect=True)
    head = add_bone("Head", (0, 0.010, 1.64), (0, 0.005, 1.84), parent=neck, connect=True)

    add_bone("Eye.L", (0.029, -0.088, 1.734), (0.029, -0.115, 1.734), parent=head)
    add_bone("Eye.R", (-0.029, -0.088, 1.734), (-0.029, -0.115, 1.734), parent=head)
    add_bone("Blindfold", (0.0, -0.095, 1.736), (0.0, -0.140, 1.736), parent=head)

    finger_chains = {}
    for side, wpos in [("L", wrist_l), ("R", wrist_r)]:
        sx = 1.0 if side == "L" else -1.0
        sh = add_bone(f"Shoulder.{side}", (sx * 0.055, 0.020, 1.45), (sx * 0.185, 0.048, 1.41), parent=u_chest)
        uarm = add_bone(f"UpperArm.{side}", (sx * 0.185, 0.048, 1.41), (sx * 0.322, 0.042, 1.225), parent=sh, connect=True)
        farm = add_bone(f"Forearm.{side}", (sx * 0.322, 0.042, 1.225), wpos, parent=uarm, connect=True)

        u_down, _ufwd, _upalm, _cax = GP.get_hand_frame(side)
        hand = add_bone(f"Hand.{side}", wpos, wpos + u_down * 0.082, parent=farm, connect=True)

        fspecs = GP.get_hand_finger_specs(side, wpos)
        finger_chains[side] = fspecs
        for fname, (pts, _meta) in fspecs.items():
            b1 = add_bone(f"{fname}1.{side}", pts[0], pts[1], parent=hand, connect=False)
            b2 = add_bone(f"{fname}2.{side}", pts[1], pts[2], parent=b1, connect=True)
            add_bone(f"{fname}3.{side}", pts[2], pts[3], parent=b2, connect=True)

        # Legs
        thigh = add_bone(f"Thigh.{side}", (sx * 0.110, 0.012, 0.94), (sx * 0.128, 0.034, 0.50), parent=hips)
        shin = add_bone(f"Shin.{side}", (sx * 0.128, 0.034, 0.50), (sx * 0.148, 0.058, 0.11), parent=thigh, connect=True)
        foot = add_bone(f"Foot.{side}", (sx * 0.148, 0.058, 0.11), (sx * 0.170, -0.095, 0.03), parent=shin, connect=True)
        add_bone(f"Toe.{side}", (sx * 0.170, -0.095, 0.03), (sx * 0.175, -0.175, 0.02), parent=foot, connect=True)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj, finger_chains


def bind_meshes_to_rig(arm_obj, finger_chains) -> None:
    """Bind body/hands with automatic + finger-isolated weights, and rigid head attachments."""
    def bind_rigid(obj, bone_name: str):
        if not obj:
            return
        obj.parent = arm_obj
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm_obj
        vg = obj.vertex_groups.get(bone_name) or obj.vertex_groups.new(name=bone_name)
        vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")

    for rigid_name, bname in [
        ("Gojo_Scalp", "Head"),
        ("Gojo_Hair_Spikes", "Head"),
        ("Gojo_Hair_Unmasked_Bangs", "Head"),
        ("Gojo_Eyelash_L", "Head"),
        ("Gojo_Eyelash_R", "Head"),
        ("Gojo_Eyelid_L", "Head"),
        ("Gojo_Eyelid_R", "Head"),
        ("Gojo_Brow_L", "Head"),
        ("Gojo_Brow_R", "Head"),
        ("Gojo_Eye_L", "Eye.L"),
        ("Gojo_Eye_R", "Eye.R"),
        ("Gojo_Blindfold", "Blindfold"),
        ("Gojo_Collar_Button", "Neck"),
    ]:
        bind_rigid(bpy.data.objects.get(rigid_name), bname)

    # Automatic weights for Body + Hands
    auto_objs = [
        bpy.data.objects.get(n)
        for n in ("Gojo_Body_Outfit", "Gojo_Hand_L", "Gojo_Hand_R")
        if bpy.data.objects.get(n) is not None
    ]
    for obj in auto_objs:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        arm_obj.select_set(True)
        bpy.context.view_layer.objects.active = arm_obj
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    # Clean up finger weights on Gojo_Hand_L & Gojo_Hand_R so adjacent fingers never pull each other
    for side in ("L", "R"):
        hobj = bpy.data.objects.get(f"Gojo_Hand_{side}")
        if not hobj:
            continue
        fspecs = finger_chains[side]
        # Clear all vertex groups and rebuild crisp spatial skinning per hand/finger bone
        hobj.vertex_groups.clear()
        hand_vg = hobj.vertex_groups.new(name=f"Hand.{side}")
        f_vgs = {}
        for fname in fspecs:
            f_vgs[fname] = [
                hobj.vertex_groups.new(name=f"{fname}1.{side}"),
                hobj.vertex_groups.new(name=f"{fname}2.{side}"),
                hobj.vertex_groups.new(name=f"{fname}3.{side}"),
            ]

        for v in hobj.data.vertices:
            p = v.co
            best_f = None
            best_d = 999.0
            best_seg = 0
            for fname, (pts, _meta) in fspecs.items():
                for seg_i in range(3):
                    d = point_seg_dist(p, pts[seg_i], pts[seg_i + 1])
                    if d < best_d:
                        best_d = d
                        best_f = fname
                        best_seg = seg_i

            # Inside finger tube (dist < 0.0155 and past MCP plane)
            if best_f is not None and best_d < 0.0155:
                pts = fspecs[best_f][0]
                # Blend cleanly across joint boundaries
                d_mcp = (p - pts[0]).dot((pts[1] - pts[0]).normalized())
                if d_mcp < 0.008:
                    w_f = max(0.0, min(1.0, (d_mcp + 0.004) / 0.012))
                    hand_vg.add([v.index], 1.0 - w_f, "REPLACE")
                    if w_f > 0.01:
                        f_vgs[best_f][0].add([v.index], w_f, "REPLACE")
                else:
                    # Smooth phalanx blend at PIP & DIP joints
                    seg_a = pts[best_seg]
                    seg_b = pts[best_seg + 1]
                    seg_dir = (seg_b - seg_a).normalized()
                    t_seg = (p - seg_a).dot(seg_dir) / max((seg_b - seg_a).length, 1e-4)
                    if best_seg > 0 and t_seg < 0.22:
                        w_prev = 0.5 * (1.0 - max(0.0, t_seg) / 0.22)
                        f_vgs[best_f][best_seg - 1].add([v.index], w_prev, "REPLACE")
                        f_vgs[best_f][best_seg].add([v.index], 1.0 - w_prev, "REPLACE")
                    elif best_seg < 2 and t_seg > 0.78:
                        w_next = 0.5 * ((min(1.0, t_seg) - 0.78) / 0.22)
                        f_vgs[best_f][best_seg].add([v.index], 1.0 - w_next, "REPLACE")
                        f_vgs[best_f][best_seg + 1].add([v.index], w_next, "REPLACE")
                    else:
                        f_vgs[best_f][best_seg].add([v.index], 1.0, "REPLACE")
            else:
                hand_vg.add([v.index], 1.0, "REPLACE")


def set_pose_rot(arm_obj, bone_name: str, deg_xyz: tuple[float, float, float]) -> None:
    pb = arm_obj.pose.bones.get(bone_name)
    if pb:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = Euler([math.radians(a) for a in deg_xyz], "XYZ")


def reset_pose(arm_obj) -> None:
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)


def save_pose_as_action(arm_obj, action_name: str) -> None:
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    act = bpy.data.actions.new(action_name)
    arm_obj.animation_data.action = act
    for pb in arm_obj.pose.bones:
        pb.keyframe_insert(data_path="rotation_euler", frame=1)
        pb.keyframe_insert(data_path="location", frame=1)


def apply_unlimited_void_pose(arm_obj) -> None:
    """Pose Gojo's Domain Expansion: Unlimited Void (crossed fingers + raised right hand + smirk!)."""
    reset_pose(arm_obj)
    set_pose_rot(arm_obj, "Spine", (2.0, 0.0, -4.0))
    set_pose_rot(arm_obj, "UpperChest", (-3.0, 0.0, -6.0))
    set_pose_rot(arm_obj, "Head", (4.0, -3.0, 8.0))

    # Right arm raised in front of chest for Unlimited Void hand sign!
    set_pose_rot(arm_obj, "Shoulder.R", (0.0, 0.0, -10.0))
    set_pose_rot(arm_obj, "UpperArm.R", (-42.0, -28.0, 48.0))
    set_pose_rot(arm_obj, "Forearm.R", (-68.0, 12.0, -18.0))
    set_pose_rot(arm_obj, "Hand.R", (12.0, -18.0, 10.0))

    # Right hand fingers: Index straight, Middle crossed over Index, Ring/Pinky/Thumb curled in!
    set_pose_rot(arm_obj, "Index1.R", (-5.0, 0.0, -4.0))
    set_pose_rot(arm_obj, "Index2.R", (2.0, 0.0, 0.0))
    set_pose_rot(arm_obj, "Index3.R", (2.0, 0.0, 0.0))

    set_pose_rot(arm_obj, "Middle1.R", (6.0, 8.0, 18.0))
    set_pose_rot(arm_obj, "Middle2.R", (10.0, 0.0, 10.0))
    set_pose_rot(arm_obj, "Middle3.R", (8.0, 0.0, 6.0))

    for fn in ("Ring", "Pinky"):
        set_pose_rot(arm_obj, f"{fn}1.R", (72.0, 0.0, 0.0))
        set_pose_rot(arm_obj, f"{fn}2.R", (85.0, 0.0, 0.0))
        set_pose_rot(arm_obj, f"{fn}3.R", (55.0, 0.0, 0.0))
    set_pose_rot(arm_obj, "Thumb1.R", (42.0, 15.0, 22.0))
    set_pose_rot(arm_obj, "Thumb2.R", (38.0, 0.0, 0.0))

    # Left arm relaxed casually at side
    set_pose_rot(arm_obj, "UpperArm.L", (8.0, 0.0, 18.0))
    set_pose_rot(arm_obj, "Forearm.L", (-18.0, 0.0, 0.0))
    set_pose_rot(arm_obj, "Thigh.L", (-4.0, 0.0, -3.0))
    set_pose_rot(arm_obj, "Thigh.R", (5.0, 0.0, 3.0))
    set_pose_rot(arm_obj, "Shin.R", (8.0, 0.0, 0.0))


def apply_combat_pose(arm_obj) -> None:
    """Free Fire / BGMI action-ready battle stance."""
    reset_pose(arm_obj)
    set_pose_rot(arm_obj, "Hips", (4.0, 0.0, 14.0))
    set_pose_rot(arm_obj, "Spine", (5.0, 0.0, -6.0))
    set_pose_rot(arm_obj, "UpperChest", (4.0, 0.0, -10.0))
    set_pose_rot(arm_obj, "Head", (-6.0, 0.0, 6.0))

    set_pose_rot(arm_obj, "UpperArm.L", (-32.0, 18.0, -34.0))
    set_pose_rot(arm_obj, "Forearm.L", (-68.0, 0.0, 0.0))
    set_pose_rot(arm_obj, "UpperArm.R", (-24.0, -12.0, 38.0))
    set_pose_rot(arm_obj, "Forearm.R", (-46.0, 0.0, 0.0))

    for s in ("L", "R"):
        for fn in ("Index", "Middle", "Ring", "Pinky"):
            set_pose_rot(arm_obj, f"{fn}1.{s}", (45.0, 0.0, 0.0))
            set_pose_rot(arm_obj, f"{fn}2.{s}", (55.0, 0.0, 0.0))
            set_pose_rot(arm_obj, f"{fn}3.{s}", (35.0, 0.0, 0.0))
        set_pose_rot(arm_obj, f"Thumb1.{s}", (32.0, 0.0, 15.0))
        set_pose_rot(arm_obj, f"Thumb2.{s}", (30.0, 0.0, 0.0))

    set_pose_rot(arm_obj, "Thigh.L", (-20.0, 0.0, -6.0))
    set_pose_rot(arm_obj, "Shin.L", (28.0, 0.0, 0.0))
    set_pose_rot(arm_obj, "Foot.L", (-8.0, 0.0, 0.0))
    set_pose_rot(arm_obj, "Thigh.R", (18.0, 0.0, 8.0))
    set_pose_rot(arm_obj, "Shin.R", (14.0, 0.0, 0.0))
    set_pose_rot(arm_obj, "Foot.R", (-18.0, 0.0, 0.0))


def render_pose_shot(cam, cam_data, fname: str, loc, tgt, lens=55, res=(900, 1125)) -> None:
    bpy.context.scene.render.resolution_x = res[0]
    bpy.context.scene.render.resolution_y = res[1]
    cam_data.lens = lens
    cam.location = loc
    cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.render.filepath = str(RENDER_DIR / fname)
    bpy.ops.render.render(write_still=True)


def main() -> None:
    bpy.ops.wm.open_mainfile(filepath=str(SCULPT_BLEND))

    sh_l = Vector((0.20, 0.06, 1.40))
    wr_l = Vector((0.46, 0.01, 1.03))
    u_l = (wr_l - sh_l).normalized()
    wrist_l = sh_l + u_l * 0.448

    sh_r = Vector((-0.20, 0.06, 1.40))
    wr_r = Vector((-0.46, 0.01, 1.03))
    u_r = (wr_r - sh_r).normalized()
    wrist_r = sh_r + u_r * 0.448

    arm_obj, finger_chains = build_armature(wrist_l, wrist_r)
    bind_meshes_to_rig(arm_obj, finger_chains)

    # Save pose actions & render verification poses
    cam = bpy.data.objects.get("Cam")
    cam_data = cam.data
    blindfold = bpy.data.objects.get("Gojo_Blindfold")
    bangs = bpy.data.objects.get("Gojo_Hair_Unmasked_Bangs")

    # 1. Unlimited Void Pose (Unmasked Six Eyes!)
    apply_unlimited_void_pose(arm_obj)
    save_pose_as_action(arm_obj, "Pose_UnlimitedVoid")
    if blindfold:
        blindfold.hide_render = True
    if bangs:
        bangs.hide_render = False
    render_pose_shot(cam, cam_data, "gojo_08_unlimited_void.png", (0.75, -2.05, 1.38), (0.0, 0.0, 1.24), lens=56)

    # 2. Combat Stance (Masked)
    apply_combat_pose(arm_obj)
    save_pose_as_action(arm_obj, "Pose_CombatReady")
    if blindfold:
        blindfold.hide_render = False
    if bangs:
        bangs.hide_render = True
    render_pose_shot(cam, cam_data, "gojo_09_combat_pose.png", (1.35, -2.45, 1.22), (0.0, 0.0, 0.96), lens=52)

    # 3. Reset to clean A-Pose for master blend & Godot GLB export
    reset_pose(arm_obj)
    save_pose_as_action(arm_obj, "Rest_APose")
    if blindfold:
        blindfold.hide_render = False
        blindfold.hide_viewport = False
    if bangs:
        bangs.hide_render = True
        bangs.hide_viewport = True

    # Pack all textures cleanly inside Master .blend
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(MASTER_BLEND))
    print("Saved Master Rigged Blend:", MASTER_BLEND, flush=True)

    # Export Game-Ready GLB (excluding Studio_Floor and Cam/Lights)
    bpy.ops.object.select_all(action="DESELECT")
    export_objs = [
        o for o in bpy.data.objects
        if o.type in ("ARMATURE", "MESH") and o.name != "Studio_Floor"
    ]
    for o in export_objs:
        o.hide_viewport = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.export_scene.gltf(
        filepath=str(GAME_GLB),
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_animations=True,
        export_image_format="AUTO",
        export_materials="EXPORT",
    )
    print(f"Exported Game-Ready GLB: {GAME_GLB} ({GAME_GLB.stat().st_size:,} bytes)", flush=True)


if __name__ == "__main__":
    main()
