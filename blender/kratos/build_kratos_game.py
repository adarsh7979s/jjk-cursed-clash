"""
build_kratos_game.py
Converts MB_3D's 'Kratos rig V1.0.blend' into a normalized, 53-bone fighting-game
character rig (Standard 52 Humanoid + Leviathan_Axe in RightHand + BladeBase/BladeTip sockets),
consolidates 100% of vertex weights cleanly with zero unweighted vertices, retargets
locomotion/combat mocap + bakes bespoke God of War Leviathan Axe animations, renders
QA stills & 3D character portrait, and exports compressed Draco+WebP kratos_game.glb.
"""

import math
import os
import re
import shutil
import sys
import traceback
import bpy
from mathutils import Vector, Matrix, Euler

RAW_BLEND = r"d:\Animations\jjk_game\blender\imported_raw\kratos\Kratos rig V1.0.blend"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_BLEND = os.path.join(HERE, "Kratos_Master_Anim.blend")
OUT_GLB = os.path.join(HERE, "kratos_game.glb")
WEB_GLB = r"d:\Animations\jjk_game\web\assets\kratos_game.glb"
WEB_PORTRAIT = r"d:\Animations\jjk_game\web\assets\ui\portrait_kratos.jpg"
QA_DIR = os.path.join(HERE, "renders_qa")
MIXAMO_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98\anims"
BANDAI_SLASH_1 = r"d:\Animations\jjk_game\blender\shared_mocap\bandai_namco\dataset\Bandai-Namco-Research-Motiondataset-1\data\dataset-1_slash_normal_001.bvh"
BANDAI_SLASH_2 = r"d:\Animations\jjk_game\blender\shared_mocap\bandai_namco\dataset\Bandai-Namco-Research-Motiondataset-1\data\dataset-1_slash_normal_002.bvh"
BANDAI_KICK_1 = r"d:\Animations\jjk_game\blender\shared_mocap\bandai_namco\dataset\Bandai-Namco-Research-Motiondataset-1\data\dataset-1_kick_normal_001.bvh"
BANDAI_DASH_1 = r"d:\Animations\jjk_game\blender\shared_mocap\bandai_namco\dataset\Bandai-Namco-Research-Motiondataset-1\data\dataset-1_dash_normal_001.bvh"

TARGET_HEIGHT = 1.84
os.makedirs(HERE, exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)
os.makedirs(os.path.dirname(WEB_GLB), exist_ok=True)
os.makedirs(os.path.dirname(WEB_PORTRAIT), exist_ok=True)

# Parent map for clean 52-bone canonical hierarchy + Leviathan_Axe
STD_HIERARCHY = {
    "Hips": None,
    "Spine": "Hips",
    "Spine1": "Spine",
    "Chest": "Spine1",
    "Neck": "Chest",
    "Head": "Neck",

    "LeftShoulder": "Chest",
    "LeftUpperArm": "LeftShoulder",
    "LeftLowerArm": "LeftUpperArm",
    "LeftHand": "LeftLowerArm",

    "RightShoulder": "Chest",
    "RightUpperArm": "RightShoulder",
    "RightLowerArm": "RightUpperArm",
    "RightHand": "RightLowerArm",
    "Leviathan_Axe": "RightHand",

    "LeftUpperLeg": "Hips",
    "LeftLowerLeg": "LeftUpperLeg",
    "LeftFoot": "LeftLowerLeg",
    "LeftToes": "LeftFoot",

    "RightUpperLeg": "Hips",
    "RightLowerLeg": "RightUpperLeg",
    "RightFoot": "RightLowerLeg",
    "RightToes": "RightFoot",
}

for side in ("Left", "Right"):
    hand = f"{side}Hand"
    for fn in ("Thumb", "Index", "Middle", "Ring", "Little"):
        STD_HIERARCHY[f"{side}{fn}Proximal"] = hand
        STD_HIERARCHY[f"{side}{fn}Intermediate"] = f"{side}{fn}Proximal"
        STD_HIERARCHY[f"{side}{fn}Distal"] = f"{side}{fn}Intermediate"

# Map Rigify DEF bones -> canonical 52-bone head/tail segment definitions
PRIMARY_DEF_SEGMENTS = {
    "Hips": ("DEF-spine", "head", "DEF-spine", "tail"),
    "Spine": ("DEF-spine.001", "head", "DEF-spine.001", "tail"),
    "Spine1": ("DEF-spine.002", "head", "DEF-spine.002", "tail"),
    "Chest": ("DEF-spine.003", "head", "DEF-spine.003", "tail"),
    "Neck": ("DEF-spine.004", "head", "DEF-spine.005", "tail"),
    "Head": ("DEF-spine.006", "head", "DEF-spine.006", "tail"),

    "LeftShoulder": ("DEF-shoulder.L", "head", "DEF-shoulder.L", "tail"),
    "LeftUpperArm": ("DEF-upper_arm.L", "head", "DEF-upper_arm.L.001", "tail"),
    "LeftLowerArm": ("DEF-forearm.L", "head", "DEF-forearm.L.001", "tail"),
    "LeftHand": ("DEF-hand.L", "head", "DEF-hand.L", "tail"),

    "RightShoulder": ("DEF-shoulder.R", "head", "DEF-shoulder.R", "tail"),
    "RightUpperArm": ("DEF-upper_arm.R", "head", "DEF-upper_arm.R.001", "tail"),
    "RightLowerArm": ("DEF-forearm.R", "head", "DEF-forearm.R.001", "tail"),
    "RightHand": ("DEF-hand.R", "head", "DEF-hand.R", "tail"),

    "LeftUpperLeg": ("DEF-thigh.L", "head", "DEF-thigh.L.001", "tail"),
    "LeftLowerLeg": ("DEF-shin.L", "head", "DEF-shin.L.001", "tail"),
    "LeftFoot": ("DEF-foot.L", "head", "DEF-foot.L", "tail"),
    "LeftToes": ("DEF-toe.L", "head", "DEF-toe.L", "tail"),

    "RightUpperLeg": ("DEF-thigh.R", "head", "DEF-thigh.R.001", "tail"),
    "RightLowerLeg": ("DEF-shin.R", "head", "DEF-shin.R.001", "tail"),
    "RightFoot": ("DEF-foot.R", "head", "DEF-foot.R", "tail"),
    "RightToes": ("DEF-toe.R", "head", "DEF-toe.R", "tail"),
}

for side, sfx in (("Left", "L"), ("Right", "R")):
    for src_f, dst_f in [("thumb", "Thumb"), ("f_index", "Index"), ("f_middle", "Middle"), ("f_ring", "Ring"), ("f_pinky", "Little")]:
        PRIMARY_DEF_SEGMENTS[f"{side}{dst_f}Proximal"] = (f"DEF-{src_f}.01.{sfx}", "head", f"DEF-{src_f}.01.{sfx}", "tail")
        PRIMARY_DEF_SEGMENTS[f"{side}{dst_f}Intermediate"] = (f"DEF-{src_f}.02.{sfx}", "head", f"DEF-{src_f}.02.{sfx}", "tail")
        PRIMARY_DEF_SEGMENTS[f"{side}{dst_f}Distal"] = (f"DEF-{src_f}.03.{sfx}", "head", f"DEF-{src_f}.03.{sfx}", "tail")


def map_old_group_to_targets(gname: str):
    """Return list of (target_bone, factor) pairs distributing secondary/twist/cloth weights safely."""
    if gname == "DEF-AXE-MASTER":
        return [("Leviathan_Axe", 1.0)]
    if gname == "DEF-spine":
        return [("Hips", 1.0)]
    if gname == "DEF-spine.001":
        return [("Spine", 1.0)]
    if gname == "DEF-spine.002":
        return [("Spine1", 1.0)]
    if gname in ("DEF-spine.003", "DEF-breast.L", "DEF-breast.R", "DEF-METAL_BACK") or gname.startswith("DEF-UPPER_CLOTH_BACK"):
        return [("Chest", 1.0)]
    if gname in ("DEF-spine.004", "DEF-spine.005"):
        return [("Neck", 1.0)]
    if gname == "DEF-spine.006" or any(
        k in gname for k in ("brow", "cheek", "chin", "ear.", "eye.", "forehead", "jaw", "lid.", "lip.", "nose", "teeth", "tongue")
    ):
        return [("Head", 1.0)]

    if gname in ("DEF-POUCH", "DEF-POUCH.001", "DEF-POUCH.002", "DEF-POUCH_SIDE", "DEF-BAG_BACK", "BAG_BACK"):
        return [("Hips", 1.0)]

    # Right shoulder armor strap / pauldron
    if gname == "DEF-ARM_ARMOR_1":
        return [("RightShoulder", 1.0)]
    if gname == "DEF-ARM_ARMOR_2":
        return [("RightUpperArm", 1.0)]

    # Kratos waist loincloth flaps: blend thigh motion smoothly on lower .L / .R skirt flaps so kicks don't clip
    if "CLOTH_FRONT" in gname or "CLOTH_BACK" in gname:
        if gname.endswith(".L"):
            return [("Hips", 0.52), ("LeftUpperLeg", 0.48)]
        if gname.endswith(".R"):
            return [("Hips", 0.52), ("RightUpperLeg", 0.48)]
        return [("Hips", 1.0)]

    for side, sfx in (("Left", "L"), ("Right", "R")):
        if gname == f"DEF-shoulder.{sfx}":
            return [(f"{side}Shoulder", 1.0)]
        if gname in (f"DEF-upper_arm.{sfx}", f"DEF-upper_arm.{sfx}.001"):
            return [(f"{side}UpperArm", 1.0)]
        if gname in (f"DEF-forearm.{sfx}", f"DEF-forearm.{sfx}.001"):
            return [(f"{side}LowerArm", 1.0)]
        if gname == f"DEF-hand.{sfx}" or gname.startswith("DEF-palm.") and gname.endswith(f".{sfx}"):
            return [(f"{side}Hand", 1.0)]
        if gname in (f"DEF-thigh.{sfx}", f"DEF-thigh.{sfx}.001"):
            return [(f"{side}UpperLeg", 1.0)]
        if gname in (f"DEF-shin.{sfx}", f"DEF-shin.{sfx}.001"):
            return [(f"{side}LowerLeg", 1.0)]
        if gname == f"DEF-foot.{sfx}":
            return [(f"{side}Foot", 1.0)]
        if gname == f"DEF-toe.{sfx}":
            return [(f"{side}Toes", 1.0)]
        for src_f, dst_f in [("thumb", "Thumb"), ("f_index", "Index"), ("f_middle", "Middle"), ("f_ring", "Ring"), ("f_pinky", "Little")]:
            if gname == f"DEF-{src_f}.01.{sfx}":
                return [(f"{side}{dst_f}Proximal", 1.0)]
            if gname == f"DEF-{src_f}.02.{sfx}":
                return [(f"{side}{dst_f}Intermediate", 1.0)]
            if gname == f"DEF-{src_f}.03.{sfx}":
                return [(f"{side}{dst_f}Distal", 1.0)]

    return [("Hips", 1.0)]


def remap_mesh_vertex_groups(obj):
    """Merge all source vertex weights onto canonical 53 bone names cleanly."""
    old_names = {i: g.name for i, g in enumerate(obj.vertex_groups)}
    per_vert = []
    for v in obj.data.vertices:
        acc = {}
        for g in v.groups:
            if g.weight <= 1e-6:
                continue
            gn = old_names.get(g.group, "")
            for tgt, fac in map_old_group_to_targets(gn):
                acc[tgt] = acc.get(tgt, 0.0) + g.weight * fac
        tot = sum(acc.values())
        if tot > 1e-6:
            for k in list(acc.keys()):
                acc[k] /= tot
        else:
            acc = {"Hips": 1.0}
        per_vert.append(acc)

    obj.vertex_groups.clear()
    vg_cache = {}
    for vi, acc in enumerate(per_vert):
        for tgt, w in acc.items():
            if w <= 1e-5:
                continue
            vg = vg_cache.get(tgt)
            if vg is None:
                vg = obj.vertex_groups.new(name=tgt)
                vg_cache[tgt] = vg
            vg.add([vi], w, "REPLACE")


def align_leviathan_axe_to_right_hand(axe_obj, old_arm):
    """
    Transform the Leviathan Axe geometry out of Kratos's back mount into his RightHand palm grip,
    returning world-space grip_center, head_center, blade_edge, blade_base sockets.
    """
    pts = [axe_obj.matrix_world @ v.co for v in axe_obj.data.vertices]
    top = max(pts, key=lambda p: p.z)
    bot = min(pts, key=lambda p: p.z)
    z_min, z_max = bot.z, top.z

    pommel_pts = [p for p in pts if p.z <= z_min + (z_max - z_min) * 0.12]
    grip_pts = [p for p in pts if z_min + (z_max - z_min) * 0.27 <= p.z <= z_min + (z_max - z_min) * 0.45]
    head_pts = [p for p in pts if p.z >= z_min + (z_max - z_min) * 0.74]

    pommel_c = sum(pommel_pts, Vector()) / len(pommel_pts)
    grip_c = sum(grip_pts, Vector()) / len(grip_pts)
    head_c = sum(head_pts, Vector()) / len(head_pts)
    blade_edge = min(head_pts, key=lambda p: p.x)
    blade_back = max(head_pts, key=lambda p: p.x)

    # Orthonormal source frame on Axe mesh
    src_y = (head_c - pommel_c).normalized()  # Along shaft toward axe head
    raw_blade = (blade_edge - head_c).normalized()
    src_x = (raw_blade - src_y * raw_blade.dot(src_y)).normalized()  # Cutting edge outward normal
    src_z = src_x.cross(src_y).normalized()
    R_src = Matrix((src_x, src_y, src_z)).transposed()

    # Target frame inside RightHand palm (fingers curled around handle, blade facing outward/forward!)
    b_hand = old_arm.data.bones["DEF-hand.R"]
    hand_head = old_arm.matrix_world @ b_hand.head_local
    hand_tail = old_arm.matrix_world @ b_hand.tail_local
    mid_1 = old_arm.matrix_world @ old_arm.data.bones["DEF-f_middle.01.R"].head_local
    thumb_1 = old_arm.matrix_world @ old_arm.data.bones["DEF-thumb.01.R"].head_local
    palm_inner = (hand_head + hand_tail + mid_1) / 3.0 + Vector((0.012, -0.028, -0.012))

    # Shaft extends forward (-Y) and slightly up toward thumb so swinging strikes sweep clean arcs!
    hand_z = (old_arm.matrix_world @ b_hand.matrix_local).col[2][:3]
    tgt_y = Vector((hand_z[0] * 0.85, hand_z[1] - 0.15, hand_z[2] * 0.70)).normalized()
    # Cutting edge points away from inner wrist/palm toward outer knuckles (-X / downward along fingers)
    knuckle_dir = (hand_tail - hand_head).normalized()
    tgt_x = (knuckle_dir - tgt_y * knuckle_dir.dot(tgt_y)).normalized()
    tgt_z = tgt_x.cross(tgt_y).normalized()
    R_tgt = Matrix((tgt_x, tgt_y, tgt_z)).transposed()

    R_delta = R_tgt @ R_src.inverted()
    M_transform = Matrix.Translation(palm_inner) @ R_delta.to_4x4() @ Matrix.Translation(-grip_c)

    for v in axe_obj.data.vertices:
        v.co = M_transform @ (axe_obj.matrix_world @ v.co)
    axe_obj.matrix_world = Matrix.Identity(4)
    axe_obj.data.update()

    w_grip = M_transform @ grip_c
    w_head = M_transform @ head_c
    w_tip = M_transform @ blade_edge
    w_back = M_transform @ blade_back
    w_blade_base = w_head.lerp(w_tip, 0.35)
    return w_grip, w_head, w_blade_base, w_tip


def dedupe_and_resize_images(max_dim=1024):
    """Merge duplicate '.001' images and clamp oversized textures cleanly to <= 1024px."""
    canonical = {}
    for img in bpy.data.images:
        if img.size[0] == 0:
            continue
        base_nm = re.sub(r"\.\d{3}$", "", img.name)
        if base_nm == img.name:
            canonical[base_nm] = img

    for mat in bpy.data.materials:
        if not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                base_nm = re.sub(r"\.\d{3}$", "", node.image.name)
                if base_nm in canonical:
                    node.image = canonical[base_nm]
        # Clean glTF-friendly opaque/cutout setup (only Beard needs CLIP/HASHED alpha if present; Body/Axe opaque!)
        if "Beard" not in mat.name:
            mat.blend_method = "OPAQUE"

    # Drop unused .001 duplicates & scale kept images cleanly
    for img in list(bpy.data.images):
        base_nm = re.sub(r"\.\d{3}$", "", img.name)
        if img.name != base_nm and base_nm in canonical and img.users == 0:
            bpy.data.images.remove(img)
            continue
        if img.size[0] > max_dim or img.size[1] > max_dim:
            sx = min(max_dim, img.size[0])
            sy = min(max_dim, img.size[1])
            if img.size[0] >= img.size[1] and img.size[0] > max_dim:
                sy = max(1, int(round(img.size[1] * (max_dim / img.size[0]))))
                sx = max_dim
            elif img.size[1] > max_dim:
                sx = max(1, int(round(img.size[0] * (max_dim / img.size[1]))))
                sy = max_dim
            img.scale(sx, sy)
        if img.size[0] > 0 and not img.packed_file and img.source == "FILE":
            try:
                img.pack()
            except Exception:
                pass


def build_clean_kratos_master():
    print("\n=== Step 1: Converting MB_Kratos Rigify -> Clean 53-Bone Fighting Rig ===")
    bpy.ops.wm.open_mainfile(filepath=RAW_BLEND)
    old_arm = bpy.data.objects["MB_Kratos"]
    old_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    # Remove hidden Rigify bone shape widgets cleanly
    for obj in list(bpy.data.objects):
        if obj.name.startswith("WGT-"):
            bpy.data.objects.remove(obj, do_unlink=True)

    dedupe_and_resize_images(1024)

    body_objs = [bpy.data.objects["KRATOS BODY"], bpy.data.objects["KRATOS BEARD"], bpy.data.objects["KRATOS CLOTH"]]
    axe_obj = bpy.data.objects["Axe"]
    meshes = body_objs + [axe_obj]

    # Clear old parent & modifiers first (preserve meshes in world coords)
    for m in meshes:
        m.parent = None
        m.matrix_world = Matrix.Identity(4)
        for mod in list(m.modifiers):
            m.modifiers.remove(mod)

    # Align Leviathan Axe into Kratos's RightHand grip BEFORE body normalization scale!
    w_grip, w_head, w_blade_base, w_tip = align_leviathan_axe_to_right_hand(axe_obj, old_arm)

    # Measure full Kratos height & feet floor from body meshes (NOT Axe!)
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for m in body_objs:
        for v in m.data.vertices:
            p = v.co
            mins.x = min(mins.x, p.x); mins.y = min(mins.y, p.y); mins.z = min(mins.z, p.z)
            maxs.x = max(maxs.x, p.x); maxs.y = max(maxs.y, p.y); maxs.z = max(maxs.z, p.z)

    cur_h = max(0.25, maxs.z - mins.z)
    sc = TARGET_HEIGHT / cur_h
    cx = (mins.x + maxs.x) * 0.5
    cy = (mins.y + maxs.y) * 0.5
    norm_offset = Vector((-cx, -cy, -mins.z))

    def norm_pt(p: Vector) -> Vector:
        return (p + norm_offset) * sc

    for m in meshes:
        for v in m.data.vertices:
            v.co = norm_pt(v.co)
        m.data.update()
        remap_mesh_vertex_groups(m)

    # Build clean normalized 53-bone Kratos_Armature directly in normalized world coordinates!
    arm_data = bpy.data.armatures.new("Kratos_Armature")
    new_arm = bpy.data.objects.new("Kratos_Armature", arm_data)
    kratos_col = bpy.data.collections.get("Kratos Mesh") or bpy.context.scene.collection
    kratos_col.objects.link(new_arm)
    bpy.context.view_layer.objects.active = new_arm
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones
    created_eb = {}
    for bname, spec in PRIMARY_DEF_SEGMENTS.items():
        b_h_name, h_end, b_t_name, t_end = spec
        b_h = old_arm.data.bones.get(b_h_name)
        b_t = old_arm.data.bones.get(b_t_name)
        if not b_h or not b_t:
            continue
        raw_h = old_arm.matrix_world @ (b_h.head_local if h_end == "head" else b_h.tail_local)
        raw_t = old_arm.matrix_world @ (b_t.head_local if t_end == "head" else b_t.tail_local)
        nb = eb.new(bname)
        nb.head = norm_pt(raw_h)
        nb.tail = norm_pt(raw_t)
        if (nb.tail - nb.head).length < 0.01:
            nb.tail = nb.head + Vector((0, 0, 0.04))
        # Preserve clean anatomical roll (+Z forward/up reference aligned cleanly)
        m_loc = (old_arm.matrix_world @ b_h.matrix_local).to_3x3().normalized()
        z_ref = (m_loc @ Vector((0, 0, 1))).normalized()
        nb.align_roll(z_ref)
        created_eb[bname] = nb

    # Add Leviathan_Axe bone cleanly under RightHand!
    axe_eb = eb.new("Leviathan_Axe")
    axe_eb.head = norm_pt(w_grip)
    axe_eb.tail = norm_pt(w_head)
    axe_eb.align_roll((norm_pt(w_tip) - norm_pt(w_head)).normalized())
    created_eb["Leviathan_Axe"] = axe_eb

    for bname, parent_name in STD_HIERARCHY.items():
        if bname in created_eb and parent_name in created_eb:
            created_eb[bname].parent = created_eb[parent_name]

    bpy.ops.object.mode_set(mode="OBJECT")

    # Parent all meshes cleanly to Kratos_Armature + preserve volume skinning
    for m in meshes:
        m.parent = new_arm
        mod = m.modifiers.new("Armature", "ARMATURE")
        mod.object = new_arm
        mod.use_deform_preserve_volume = True

    # Attach Blade Sockets directly to Leviathan_Axe bone for liveFrost Ribbon Trails!
    for sock_name, w_pt in (("Axe_BladeBase", norm_pt(w_blade_base)), ("Axe_BladeTip", norm_pt(w_tip))):
        emp = bpy.data.objects.new(sock_name, None)
        emp.empty_display_type = "PLAIN_AXES"
        emp.empty_display_size = 0.045
        kratos_col.objects.link(emp)
        emp.parent = new_arm
        emp.parent_type = "BONE"
        emp.parent_bone = "Leviathan_Axe"
        emp.matrix_parent_inverse = Matrix.Identity(4)
        emp.location = (0, 0, 0)
        bpy.context.view_layer.update()
        bw_inv = emp.matrix_world.inverted()
        emp.location = bw_inv @ w_pt
        bpy.context.view_layer.update()

    # Remove old Rigify armature + extra collections/texts
    bpy.data.objects.remove(old_arm, do_unlink=True)
    for t in list(bpy.data.texts):
        bpy.data.texts.remove(t)
    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    return new_arm, meshes


# -------------------- LOCOMOTION MOCAP + AXE GRIP + CUSTOM AXE CLIPS --------------------

BONE_SYNONYMS = {
    "Hips": ["Hips", "hips", "mixamorig:Hips", "pelvis", "Pelvis", "Bip01 Pelvis"],
    "Spine": ["Spine", "spine", "LowerBack", "mixamorig:Spine", "Bip01 Spine"],
    "Spine1": ["Spine1", "spine1", "mixamorig:Spine1", "Bip01 Spine1"],
    "Chest": ["Chest", "chest", "UpperBody", "Spine2", "UpperChest", "mixamorig:Spine2", "Bip01 Spine2"],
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


def curl_finger_chain(arm, side: str, fname: str, d_prox: float, d_int: float, d_dist: float):
    """Curl Rigify-oriented finger bones around grip/fist cleanly."""
    for seg, deg in [("Proximal", d_prox), ("Intermediate", d_int), ("Distal", d_dist)]:
        pb = arm.pose.bones.get(f"{side}{fname}{seg}")
        if pb:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Matrix.Rotation(math.radians(deg), 3, "X").to_quaternion()


def apply_spartan_hand_grips(arm):
    """Tightly curl RightHand fingers around Leviathan Axe haft & clench LeftHand into combat fist."""
    # Check anatomical finger curl direction dynamically using palm vs finger bone axis!
    # For Rigify fingers, local +X bends fingers inward into palm when tested along rest axis;
    # we'll measure RightIndexProximal.y cross direction toward Palm center to pick exact sign!
    if arm.pose.bones.get("RightIndexProximal") and arm.pose.bones.get("RightHand"):
        pb_idx = arm.pose.bones["RightIndexProximal"]
        pb_hand = arm.pose.bones["RightHand"]
        # Palm center in RightSide (-X side in Blender): +X from RightIndex points inward toward palm!
        inward_w = Vector((1.0, 0.0, 0.0))
        x_w = (arm.matrix_world @ pb_idx.bone.matrix_local).to_3x3() @ Vector((1, 0, 0))
        z_w = (arm.matrix_world @ pb_idx.bone.matrix_local).to_3x3() @ Vector((0, 0, 1))
        # Rotating +deg around local X swings bone +Y toward +Z * sin(+deg) (or -Z * sin). Check sign:
        # In right-hand rule around +X, +Y rotates toward +Z for positive angle!
        sign_r = 1.0 if z_w.dot(inward_w) > 0 else -1.0
    else:
        sign_r = 1.0

    for side, sgn in (("Right", sign_r), ("Left", sign_r)):
        thumb_sgn = -sgn if side == "Left" else sgn
        curl_finger_chain(arm, side, "Thumb", sgn * 44, sgn * 36, sgn * 24)
        for fn, p in [("Index", (78, 92, 64)), ("Middle", (82, 94, 68)), ("Ring", (82, 92, 66)), ("Little", (78, 88, 62))]:
            curl_finger_chain(arm, side, fn, sgn * p[0], sgn * p[1], sgn * p[2])


def iter_fcurves(act):
    if hasattr(act, "layers") and act.layers:
        for layer in act.layers:
            for strip in layer.strips:
                for cb in strip.channelbags:
                    yield cb.fcurves, list(cb.fcurves)
    elif hasattr(act, "fcurves"):
        yield act.fcurves, list(act.fcurves)


def retarget_mocap_onto_kratos(dst_arm, clip_name: str, anim_path: str, ext: str, max_frames: int = 45, trim_combat: bool = False):
    bpy.context.scene.render.fps = 30
    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    before_mats = set(bpy.data.materials)
    before_imgs = set(bpy.data.images)

    if ext == ".bvh":
        bpy.ops.import_anim.bvh(filepath=anim_path, global_scale=0.01, use_fps_scale=True, update_scene_fps=False)
    else:
        bpy.ops.import_scene.fbx(filepath=anim_path)

    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    new_acts = [a for a in bpy.data.actions if a not in before_acts]
    new_mats = [m for m in bpy.data.materials if m not in before_mats]
    new_imgs = [im for im in bpy.data.images if im not in before_imgs]
    src_arm = next((o for o in new_objs if o.type == "ARMATURE"), None)
    src_act = max(new_acts, key=lambda a: a.frame_range[1] - a.frame_range[0]) if new_acts else (src_arm.animation_data.action if src_arm.animation_data else None)
    src_arm.animation_data_create()
    src_arm.animation_data.action = src_act

    src_by_norm = {norm_key(b.name): b.name for b in src_arm.data.bones}
    src_map = {}
    for dn, cands in BONE_SYNONYMS.items():
        if not dst_arm.data.bones.get(dn):
            continue
        for c in cands:
            nk = norm_key(c)
            if nk in src_by_norm:
                src_map[dn] = src_by_norm[nk]
                break

    f0, f1 = int(round(src_act.frame_range[0])), int(round(src_act.frame_range[1]))
    stride = 3 if (f1 - f0) > 100 and not trim_combat else 1
    if trim_combat and (f1 - f0) > 36:
        mid = int((f0 + f1) * 0.5)
        f0 = max(f0, mid - 14)
        f1 = min(f1, mid + 14)
    else:
        f1 = min(f1, f0 + (max_frames * stride) - 1)

    dst_arm.data.pose_position = "REST"
    src_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    dst_rest_world = {b.name: (dst_arm.matrix_world @ b.matrix_local).to_3x3().normalized() for b in dst_arm.data.bones}
    dst_hips_z = (dst_arm.matrix_world @ dst_arm.data.bones["Hips"].head_local).z
    dst_hips_pos = (dst_arm.matrix_world @ dst_arm.data.bones["Hips"].head_local).copy()

    # Check if Mixamo upright rest or BVH pose frame 0
    s_head = (src_arm.matrix_world @ src_arm.data.bones[src_map["Head"]].head_local).z
    s_hips = (src_arm.matrix_world @ src_arm.data.bones[src_map["Hips"]].head_local).z
    s_foot = (src_arm.matrix_world @ src_arm.data.bones[src_map["LeftFoot"]].head_local).z
    use_rest_ref = (s_head > s_hips + 0.30) and (s_foot < s_hips - 0.50)

    def src_pos(bn):
        if use_rest_ref:
            return (src_arm.matrix_world @ src_arm.data.bones[bn].head_local).copy()
        return (src_arm.matrix_world @ src_arm.pose.bones[bn].head).copy()

    def src_mat(bn):
        if use_rest_ref:
            return (src_arm.matrix_world @ src_arm.data.bones[bn].matrix_local).to_3x3().normalized()
        return (src_arm.matrix_world @ src_arm.pose.bones[bn].matrix).to_3x3().normalized()

    src_arm.data.pose_position = "REST" if use_rest_ref else "POSE"
    if not use_rest_ref:
        bpy.context.scene.frame_set(f0)
    bpy.context.view_layer.update()

    lp = src_pos(src_map["LeftUpperLeg"])
    rp = src_pos(src_map["RightUpperLeg"])
    lr = Vector((lp.x - rp.x, lp.y - rp.y, 0.0))
    if lr.length > 0.02:
        fwd_src = lr.normalized().cross(Vector((0, 0, 1))).normalized()
        src_arm.rotation_mode = "QUATERNION"
        src_arm.rotation_quaternion = fwd_src.rotation_difference(Vector((0, -1, 0))) @ src_arm.rotation_quaternion
        bpy.context.view_layer.update()

    s_hips_w = src_pos(src_map["Hips"])
    s_foot_z = min(src_pos(src_map["LeftFoot"]).z, src_pos(src_map["RightFoot"]).z)
    hscale = dst_hips_z / max(0.25, s_hips_w.z - max(0.0, s_foot_z - 0.05))
    src_arm.scale = (src_arm.scale.x * hscale, src_arm.scale.y * hscale, src_arm.scale.z * hscale)
    bpy.context.view_layer.update()
    s_hips_2 = src_pos(src_map["Hips"])
    src_arm.location += Vector((dst_hips_pos.x - s_hips_2.x, dst_hips_pos.y - s_hips_2.y, dst_hips_z - s_hips_2.z))
    bpy.context.view_layer.update()

    src_arm.data.pose_position = "POSE"
    frames = list(range(f0, f1 + 1, stride))[:max_frames]

    # Sample target world rotations cleanly per frame
    src_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    src_rest_w = {bn: (src_arm.matrix_world @ src_arm.data.bones[bn].matrix_local).to_3x3().normalized() for bn in src_map.values()}
    hips_rest_z = (src_arm.matrix_world @ src_arm.data.bones[src_map["Hips"]].head_local).z
    src_arm.data.pose_position = "POSE"

    src_ref_deltas = {}
    if not use_rest_ref:
        bpy.context.scene.frame_set(f0)
        bpy.context.view_layer.update()

    # For upright Mixamo FBX, simple delta R_src(t) @ R_src_rest^-1 works accurately!
    # For BVH sideways rest, measure frame-to-frame world alignment at frame f0 vs dst rest!
    samples = []
    for fr in frames:
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        rots = {}
        for dn, sn in src_map.items():
            m_cur = (src_arm.matrix_world @ src_arm.pose.bones[sn].matrix).to_3x3().normalized()
            rots[dn] = m_cur @ src_rest_w[sn].inverted()
        hip_pb = src_arm.pose.bones[src_map["Hips"]]
        hip_dz = (src_arm.matrix_world @ hip_pb.matrix.translation).z - hips_rest_z
        samples.append((rots, hip_dz))

    # Align non-upright BVH clips cleanly by computing yaw offset from f0 spine
    if not use_rest_ref and samples:
        r0 = samples[0][0]
        m_ch0 = r0.get("Chest", Matrix.Identity(3)) @ dst_rest_world["Chest"]
        # Re-normalize chest delta to stand upright
        up0 = (m_ch0 @ Vector((0, 1, 0))).normalized()
        q_fix = up0.rotation_difference(Vector((0, 0, 1))).to_matrix()
        samples = [({k: q_fix @ m for k, m in rots.items()}, dz) for rots, dz in samples]

    dst_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dst_rest_rel = {
        b.name: (
            (dst_rest_world[b.parent.name].inverted() @ dst_rest_world[b.name])
            if b.parent else (dst_arm.matrix_world.to_3x3().normalized().inverted() @ dst_rest_world[b.name])
        )
        for b in dst_arm.data.bones
    }
    bone_order = []
    def visit(b):
        bone_order.append(b.name)
        for ch in b.children:
            visit(ch)
    for b in dst_arm.data.bones:
        if b.parent is None:
            visit(b)

    dst_arm.data.pose_position = "POSE"
    dst_arm.animation_data_create()
    for pb in dst_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Matrix.Identity(3).to_quaternion()
        pb.location = Vector((0, 0, 0))

    if bpy.data.actions.get(clip_name):
        bpy.data.actions.remove(bpy.data.actions[clip_name])
    act = bpy.data.actions.new(clip_name)
    act.use_fake_user = True
    dst_arm.animation_data.action = act

    inv_hips = dst_arm.data.bones["Hips"].matrix_local.to_3x3().inverted()
    bpy.context.view_layer.objects.active = dst_arm
    bpy.ops.object.mode_set(mode="POSE")
    if clip_name in ("Idle", "Walk", "Run") and len(samples) > 1:
        samples[-1] = samples[0]

    for idx, (deltas, dz) in enumerate(samples):
        fr_out = 1 + idx
        cur_w = {}
        for bname in bone_order:
            pb = dst_arm.pose.bones[bname]
            target_w = deltas.get(bname, Matrix.Identity(3)) @ dst_rest_world[bname]
            r_rest_w = (cur_w[pb.parent.name] @ dst_rest_rel[bname]) if pb.parent else (dst_arm.matrix_world.to_3x3().normalized() @ dst_rest_rel[bname])
            pb.rotation_quaternion = (r_rest_w.inverted() @ target_w).to_quaternion()
            cur_w[bname] = target_w
            if bname == "Hips":
                pb.location = inv_hips @ Vector((0, 0, max(-0.22, min(0.45, dz))))
                pb.keyframe_insert(data_path="location", frame=fr_out)
        apply_spartan_hand_grips(dst_arm)
        for bname in bone_order:
            dst_arm.pose.bones[bname].keyframe_insert(data_path="rotation_quaternion", frame=fr_out)

    bpy.ops.object.mode_set(mode="OBJECT")
    for o in new_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    for a in new_acts:
        if a.name in bpy.data.actions:
            bpy.data.actions.remove(a, do_unlink=True)
    for m in new_mats:
        if m.name in bpy.data.materials and m.users == 0:
            bpy.data.materials.remove(m)
    for im in new_imgs:
        if im.name in bpy.data.images:
            bpy.data.images.remove(im)
    return act


def set_world_rot(arm, pb_name, target_y, target_x_hint):
    pb = arm.pose.bones.get(pb_name)
    if not pb:
        return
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
        if pb.parent else pb.bone.matrix_local.to_3x3()
    )
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = ((parent_w @ rest_rel).inverted() @ r_tgt).to_quaternion()
    bpy.context.view_layer.update()


def author_kratos_axe_actions(arm):
    """
    Bake authentic God of War combat & Leviathan Axe animations onto Kratos_Armature.
    Blender coord frame: Forward=-Y, Right=-X, Left=+X, Up=+Z.
    Note that canonical bone +Y points DOWN along arms/legs in A-pose and UP along torso/head.
    """
    bpy.context.scene.render.fps = 30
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
            if pb.name in ("Hips", "Leviathan_Axe"):
                pb.keyframe_insert(data_path="location", frame=fr)

    def make_action(name):
        old = bpy.data.actions.get(name)
        if old:
            bpy.data.actions.remove(old, do_unlink=True)
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data_create()
        arm.animation_data.action = act
        return act

    def apply_spartan_legs_stance(hip_dz=-0.06, hip_fwd=0.0):
        arm.pose.bones["Hips"].location = Vector((0.0, hip_dz, hip_fwd))
        set_world_rot(arm, "Hips", Vector((0.0, -0.10, 0.99)), Vector((0.92, 0.39, 0)))
        set_world_rot(arm, "Spine", Vector((0.02, -0.14, 0.99)), Vector((0.90, 0.43, 0)))
        set_world_rot(arm, "Chest", Vector((0.04, -0.18, 0.98)), Vector((0.88, 0.46, 0)))
        set_world_rot(arm, "Neck", Vector((0.0, -0.05, 1.0)), Vector((1.0, 0.0, 0)))
        set_world_rot(arm, "Head", Vector((0.0, 0.02, 1.0)), Vector((1.0, 0.0, 0)))
        set_world_rot(arm, "LeftUpperLeg", Vector((0.20, -0.35, -0.91)), Vector((0.92, 0.35, 0)))
        set_world_rot(arm, "LeftLowerLeg", Vector((0.10, 0.25, -0.96)), Vector((0.92, 0.35, 0)))
        set_world_rot(arm, "RightUpperLeg", Vector((-0.22, 0.28, -0.93)), Vector((0.92, 0.35, 0)))
        set_world_rot(arm, "RightLowerLeg", Vector((-0.12, 0.42, -0.90)), Vector((0.92, 0.35, 0)))

    def apply_axe_idle_pose(bob=0.0):
        reset_pose()
        apply_spartan_legs_stance(hip_dz=-0.07 - bob * 0.03)
        # Rear Right Arm holding Leviathan Axe low-ready diagonally forward
        set_world_rot(arm, "RightUpperArm", Vector((-0.38, -0.32, -0.87)), Vector((-0.3, -0.9, 0.2)))
        set_world_rot(arm, "RightLowerArm", Vector((0.18, -0.82, 0.54)), Vector((0.0, 0.0, 1.0)))
        set_world_rot(arm, "RightHand", Vector((0.20, -0.92, 0.33)), Vector((0.0, 0.0, 1.0)))
        # Lead Left Arm raised in rugged Spartan brawler guard
        set_world_rot(arm, "LeftUpperArm", Vector((0.40, -0.58, -0.71)), Vector((0.2, -0.9, 0.3)))
        set_world_rot(arm, "LeftLowerArm", Vector((-0.24, -0.76, 0.60)), Vector((0.0, 0.0, 1.0)))
        set_world_rot(arm, "LeftHand", Vector((-0.20, -0.80, 0.56)), Vector((0.0, 0.0, 1.0)))
        apply_spartan_hand_grips(arm)

    # 1. Idle_Kratos (0.90s loop = frames 1..27 @ 30fps)
    act_idle = make_action("Idle_Kratos")
    apply_axe_idle_pose(0.0); key_all(1)
    apply_axe_idle_pose(1.0); key_all(14)
    apply_axe_idle_pose(0.0); key_all(27)

    # 2. Axe_Light_Cut (0.36s snappy diagonal Leviathan chop: frame 1->3->6->11)
    act_jab = make_action("Axe_Light_Cut")
    apply_axe_idle_pose(0.0); key_all(1)
    reset_pose()
    apply_spartan_legs_stance(hip_dz=-0.06, hip_fwd=-0.04)
    set_world_rot(arm, "Chest", Vector((-0.18, -0.10, 0.98)), Vector((0.76, -0.64, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.55, 0.22, 0.80)), Vector((-1, 0, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.25, -0.35, 0.90)), Vector((0, -1, 0)))
    apply_spartan_hand_grips(arm)
    key_all(3)
    reset_pose()
    apply_spartan_legs_stance(hip_dz=-0.09, hip_fwd=-0.10)
    set_world_rot(arm, "Chest", Vector((0.22, -0.32, 0.92)), Vector((0.80, 0.60, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((0.42, -0.88, -0.22)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightLowerArm", Vector((0.55, -0.82, -0.16)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightHand", Vector((0.60, -0.78, -0.14)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.45, 0.25, -0.85)), Vector((0, 0, 1)))
    apply_spartan_hand_grips(arm)
    key_all(6)
    apply_axe_idle_pose(0.0); key_all(11)

    # 3. Axe_Heavy_Cross (0.45s wide brutal horizontal backhand cleave: 1->4->8->14)
    act_cross = make_action("Axe_Heavy_Cross")
    apply_axe_idle_pose(0.0); key_all(1)
    reset_pose()
    apply_spartan_legs_stance(hip_dz=-0.10)
    set_world_rot(arm, "Chest", Vector((0.28, -0.12, 0.95)), Vector((0.72, 0.68, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((0.62, -0.62, 0.48)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightLowerArm", Vector((0.45, -0.82, 0.35)), Vector((0, 0, 1)))
    apply_spartan_hand_grips(arm)
    key_all(4)
    reset_pose()
    apply_spartan_legs_stance(hip_dz=-0.11, hip_fwd=-0.12)
    set_world_rot(arm, "Chest", Vector((-0.34, -0.26, 0.90)), Vector((0.76, -0.64, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.78, -0.60, 0.16)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.68, -0.70, 0.22)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightHand", Vector((-0.62, -0.76, 0.20)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.55, 0.35, -0.76)), Vector((0, 0, 1)))
    apply_spartan_hand_grips(arm)
    key_all(8)
    apply_axe_idle_pose(0.0); key_all(14)

    # 4. Axe_Overhead_Slam (0.62s towering Leviathan Axe leap-slam: 1->5->11->19)
    act_heavy = make_action("Axe_Overhead_Slam")
    apply_axe_idle_pose(0.0); key_all(1)
    reset_pose()
    apply_spartan_legs_stance(hip_dz=0.14)
    set_world_rot(arm, "Chest", Vector((0.0, 0.24, 0.97)), Vector((1, 0, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.14, 0.15, 0.98)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((0.12, -0.25, 0.96)), Vector((0, -1, 0)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.16, 0.15, 0.97)), Vector((0, -1, 0)))
    set_world_rot(arm, "LeftLowerArm", Vector((-0.14, -0.25, 0.96)), Vector((0, -1, 0)))
    apply_spartan_hand_grips(arm)
    key_all(5)
    reset_pose()
    apply_spartan_legs_stance(hip_dz=-0.16, hip_fwd=-0.16)
    set_world_rot(arm, "Chest", Vector((0.0, -0.48, 0.88)), Vector((1, 0, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.06, -0.96, -0.26)), Vector((-1, 0, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((0.08, -0.92, -0.38)), Vector((-1, 0, 0)))
    set_world_rot(arm, "RightHand", Vector((0.10, -0.88, -0.46)), Vector((-1, 0, 0)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.12, -0.90, -0.42)), Vector((-1, 0, 0)))
    set_world_rot(arm, "LeftLowerArm", Vector((-0.08, -0.92, -0.38)), Vector((-1, 0, 0)))
    apply_spartan_hand_grips(arm)
    key_all(11)
    apply_axe_idle_pose(0.0); key_all(19)

    # 5. Axe_Throw_Windup (coiled over-shoulder Leviathan Axe hurl: 1->5->11->16)
    act_throw = make_action("Axe_Throw_Windup")
    apply_axe_idle_pose(0.0); key_all(1)
    reset_pose()
    apply_spartan_legs_stance(hip_dz=-0.08)
    set_world_rot(arm, "Chest", Vector((-0.34, 0.14, 0.93)), Vector((0.76, -0.64, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.62, 0.56, 0.55)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.24, 0.35, 0.90)), Vector((0, -1, 0)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.18, -0.94, 0.28)), Vector((0, 0, 1)))
    apply_spartan_hand_grips(arm)
    key_all(5)
    reset_pose()
    apply_spartan_legs_stance(hip_dz=-0.10, hip_fwd=-0.14)
    set_world_rot(arm, "Chest", Vector((0.40, -0.34, 0.85)), Vector((0.74, 0.66, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((0.10, -0.99, 0.10)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightLowerArm", Vector((0.06, -0.99, 0.08)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightHand", Vector((0.04, -0.99, 0.05)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.58, 0.42, -0.69)), Vector((0, 0, 1)))
    apply_spartan_hand_grips(arm)
    key_all(11)
    apply_axe_idle_pose(0.0); key_all(16)

    # 6. Spartan_Rage_Roar (clenched battle roar triggering Spartan Rage!)
    act_rage = make_action("Spartan_Rage_Roar")
    apply_axe_idle_pose(0.0); key_all(1)
    reset_pose()
    apply_spartan_legs_stance(hip_dz=-0.12)
    set_world_rot(arm, "Chest", Vector((0.0, 0.30, 0.95)), Vector((1, 0, 0)))
    set_world_rot(arm, "Head", Vector((0.0, 0.38, 0.92)), Vector((1, 0, 0)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.82, 0.30, -0.48)), Vector((0, -1, 0)))
    set_world_rot(arm, "RightLowerArm", Vector((-0.55, -0.62, 0.56)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.82, 0.30, -0.48)), Vector((0, -1, 0)))
    set_world_rot(arm, "LeftLowerArm", Vector((0.55, -0.62, 0.56)), Vector((0, 0, 1)))
    apply_spartan_hand_grips(arm)
    key_all(6)
    key_all(12)
    apply_axe_idle_pose(0.0); key_all(17)

    # 7. Guard_Block (tight Spartan forearm & Leviathan shaft shield block)
    act_blk = make_action("Guard_Block")
    reset_pose()
    apply_spartan_legs_stance(hip_dz=-0.08)
    set_world_rot(arm, "Chest", Vector((0.18, -0.20, 0.96)), Vector((0.92, 0.38, 0)))
    set_world_rot(arm, "LeftUpperArm", Vector((0.18, -0.78, 0.59)), Vector((0, 0, 1)))
    set_world_rot(arm, "LeftLowerArm", Vector((-0.55, -0.25, 0.79)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightUpperArm", Vector((-0.26, -0.76, 0.58)), Vector((0, 0, 1)))
    set_world_rot(arm, "RightLowerArm", Vector((0.35, -0.42, 0.84)), Vector((0, 0, 1)))
    apply_spartan_hand_grips(arm)
    key_all(1)
    key_all(15)

    bpy.ops.object.mode_set(mode="OBJECT")
    return [act_idle, act_jab, act_cross, act_heavy, act_throw, act_rage, act_blk]


def render_qa_and_portrait(arm, meshes):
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
    sc.cycles.samples = 48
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

    # Focus right hand + Axe grip in Idle_Kratos!
    arm.animation_data.action = bpy.data.actions["Idle_Kratos"]
    sc.frame_set(1)
    bpy.context.view_layer.update()
    rh_pos = arm.matrix_world @ arm.pose.bones["RightHand"].head

    shots = [
        ("kratos_01_front", "Idle_Kratos", 1, (0.0, -4.0, 1.02), (0.0, 0.0, 0.98), 75),
        ("kratos_02_back", "Idle_Kratos", 1, (0.0, 4.0, 1.02), (0.0, 0.0, 0.98), 75),
        ("kratos_03_axe_grip", "Idle_Kratos", 1, (rh_pos.x - 0.52, rh_pos.y - 0.85, rh_pos.z + 0.18), (rh_pos.x, rh_pos.y - 0.08, rh_pos.z + 0.05), 85),
        ("kratos_04_axe_slash", "Axe_Light_Cut", 6, (-1.8, -3.2, 1.25), (0.0, 0.0, 1.05), 68),
        ("kratos_05_axe_overhead", "Axe_Overhead_Slam", 11, (2.2, -3.0, 1.35), (0.0, -0.1, 0.96), 68),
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

    # Render sharp square UI Portrait JPG directly to web/assets/ui/portrait_kratos.jpg!
    sc.render.resolution_x = 512
    sc.render.resolution_y = 512
    sc.render.image_settings.file_format = "JPEG"
    sc.render.image_settings.quality = 92
    arm.animation_data.action = bpy.data.actions["Idle_Kratos"]
    sc.frame_set(1)
    bpy.context.view_layer.update()
    head_pos = arm.matrix_world @ arm.pose.bones["Head"].head
    cd.lens = 85
    cam.location = (head_pos.x - 0.14, head_pos.y - 0.88, head_pos.z + 0.08)
    cam.rotation_euler = (Vector((head_pos.x, head_pos.y, head_pos.z + 0.05)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = WEB_PORTRAIT
    bpy.ops.render.render(write_still=True)

    for o in (l1, l2, l3, cam):
        bpy.data.objects.remove(o, do_unlink=True)


def main():
    arm, meshes = build_clean_kratos_master()

    # 1. Retarget Mixamo Locomotion & Bandai Namco Slash/Kick/Dash onto Kratos_Armature
    mocap_jobs = [
        ("Idle", os.path.join(MIXAMO_DIR, "Idle.fbx"), ".fbx", 60, False),
        ("Walk", os.path.join(MIXAMO_DIR, "Walking.fbx"), ".fbx", 40, False),
        ("Run", os.path.join(MIXAMO_DIR, "Running.fbx"), ".fbx", 30, False),
        ("Jump", os.path.join(MIXAMO_DIR, "Jump.fbx"), ".fbx", 40, False),
        ("Slash_Combo", BANDAI_SLASH_1, ".bvh", 30, True),
        ("Punch_Cross", BANDAI_SLASH_2, ".bvh", 30, True),
        ("Kick_Roundhouse", BANDAI_KICK_1, ".bvh", 30, True),
        ("Dash", BANDAI_DASH_1, ".bvh", 30, True),
    ]
    baked_acts = []
    for cname, fp, ext, maxf, is_c in mocap_jobs:
        if os.path.exists(fp):
            a = retarget_mocap_onto_kratos(arm, cname, fp, ext, maxf, is_c)
            baked_acts.append(a)
            print(f"  + Retargeted mocap clip: {cname}")

    # 2. Author bespoke God of War Leviathan Axe animations
    axe_acts = author_kratos_axe_actions(arm)
    all_acts = axe_acts + baked_acts

    # Push all clips cleanly to dedicated NLA tracks for glTF multi-clip export
    arm.animation_data_create()
    arm.animation_data.use_nla = True
    while arm.animation_data.nla_tracks:
        arm.animation_data.nla_tracks.remove(arm.animation_data.nla_tracks[0])
    for act in sorted(all_acts, key=lambda x: x.name):
        act.use_fake_user = True
        tr = arm.animation_data.nla_tracks.new()
        tr.name = act.name
        strip = tr.strips.new(act.name, 1, act)
        strip.action_frame_start = act.frame_range[0]
        strip.action_frame_end = act.frame_range[1]

    # Set clean default action
    arm.animation_data.action = bpy.data.actions["Idle_Kratos"]
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    # Purge any stray mocap orphans BEFORE saving & remove broken external unpacked images
    for im in list(bpy.data.images):
        if im.source == "FILE" and not im.packed_file and im.size[0] == 0:
            bpy.data.images.remove(im)
    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    # Render QA stills & portrait
    render_qa_and_portrait(arm, meshes)

    # Restore Idle_Kratos cleanly & export compressed WebP + Draco GLB!
    arm.animation_data.action = bpy.data.actions["Idle_Kratos"]
    bpy.context.scene.frame_set(1)
    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for o in bpy.data.objects:
        if o in meshes or o.name in ("Axe_BladeBase", "Axe_BladeTip"):
            o.select_set(True)
    bpy.context.view_layer.objects.active = arm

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
