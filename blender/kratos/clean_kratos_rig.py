"""
clean_kratos_rig.py
Step 1: Cleanly convert 'Kratos rig V1.0.blend' -> normalized 53-bone fighting-game
base rig ('Kratos_Clean_Base.blend') with:
  - Baked/cleared shape keys BEFORE coordinate normalization (fixes the beard/body scale split!)
  - Deduplicated <= 1024px packed textures & clean opaque materials
  - Anatomically exact Leviathan Axe placement through RightHand pinky->index grip channel
  - Clean 52-bone humanoid hierarchy + Leviathan_Axe + Axe_BladeBase/Axe_BladeTip sockets
  - Zero animation keyframes yet; renders 4 REST-pose Cycles QA images to verify model first.
"""

import math
import os
import re
import sys
import traceback
import bpy
from mathutils import Vector, Matrix

RAW_BLEND = r"d:\Animations\jjk_game\blender\imported_raw\kratos\Kratos rig V1.0.blend"
HERE = os.path.dirname(os.path.abspath(__file__))
CLEAN_BLEND = os.path.join(HERE, "Kratos_Clean_Base.blend")
QA_DIR = os.path.join(HERE, "renders_qa")
TARGET_HEIGHT = 1.84

os.makedirs(HERE, exist_ok=True)
os.makedirs(QA_DIR, exist_ok=True)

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

    if gname == "DEF-ARM_ARMOR_1":
        return [("RightShoulder", 1.0)]
    if gname == "DEF-ARM_ARMOR_2":
        return [("RightUpperArm", 1.0)]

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
        if gname == f"DEF-hand.{sfx}" or (gname.startswith("DEF-palm.") and gname.endswith(f".{sfx}")):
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


def measure_axe_landmarks_from_posed_scene(axe_obj):
    """
    In 'Kratos rig V1.0.blend', default POSE places the Axe vertically on Kratos's back
    (Z ~ 0.85..1.72), making pommel / grip / head / blade-edge identification exact.
    We record the vertex indices once in POSE mode so we can map them accurately in REST mode!
    """
    dg = bpy.context.evaluated_depsgraph_get()
    eo = axe_obj.evaluated_get(dg)
    me = eo.to_mesh()
    pts = [(i, (eo.matrix_world @ v.co).copy()) for i, v in enumerate(me.vertices)]
    eo.to_mesh_clear()

    z_min = min(p.z for _, p in pts)
    z_max = max(p.z for _, p in pts)
    span = z_max - z_min

    pommel_ids = [i for i, p in pts if p.z <= z_min + span * 0.12]
    grip_ids = [i for i, p in pts if z_min + span * 0.27 <= p.z <= z_min + span * 0.45]
    head_pts = [(i, p) for i, p in pts if p.z >= z_min + span * 0.74]
    head_ids = [i for i, _ in head_pts]
    blade_tip_idx = min(head_pts, key=lambda item: item[1].x)[0]
    blade_back_idx = max(head_pts, key=lambda item: item[1].x)[0]
    return {
        "pommel_ids": pommel_ids,
        "grip_ids": grip_ids,
        "head_ids": head_ids,
        "blade_tip_idx": blade_tip_idx,
        "blade_back_idx": blade_back_idx,
    }


def align_leviathan_axe_to_right_hand(axe_obj, old_arm, lm_ids):
    """
    Place Leviathan Axe cleanly inside Kratos's RightHand grip:
      - Origin at grip center nestled inside curled palm (center of Index/Middle/Ring/Thumb pocket)
      - Shaft (+Y_axe: pommel->head) exits through Thumb/Index radial-forward side (outward & forward)
      - Blade cutting edge (+X_axe: head->blade_tip) faces FORWARD/OUTWARD away from inner palm/wrist
    """
    verts = axe_obj.data.vertices
    pommel_c = sum((axe_obj.matrix_world @ verts[i].co for i in lm_ids["pommel_ids"]), Vector()) / len(lm_ids["pommel_ids"])
    grip_c = sum((axe_obj.matrix_world @ verts[i].co for i in lm_ids["grip_ids"]), Vector()) / len(lm_ids["grip_ids"])
    head_c = sum((axe_obj.matrix_world @ verts[i].co for i in lm_ids["head_ids"]), Vector()) / len(lm_ids["head_ids"])
    blade_edge = axe_obj.matrix_world @ verts[lm_ids["blade_tip_idx"]].co

    src_y = (head_c - pommel_c).normalized()  # Shaft axis toward Axe head
    raw_blade = (blade_edge - head_c).normalized()
    src_x = (raw_blade - src_y * raw_blade.dot(src_y)).normalized()  # Blade edge outward normal
    src_z = src_x.cross(src_y).normalized()
    R_src = Matrix((src_x, src_y, src_z)).transposed()

    # Exact RightHand & finger bone coordinates in REST pose
    def bone_w(bname, end="head"):
        b = old_arm.data.bones[bname]
        return old_arm.matrix_world @ (b.head_local if end == "head" else b.tail_local)

    idx_h = bone_w("DEF-f_index.01.R", "head")
    idx_mid = bone_w("DEF-f_index.02.R", "head")
    mid_h = bone_w("DEF-f_middle.01.R", "head")
    pink_h = bone_w("DEF-f_pinky.01.R", "head")
    hand_h = bone_w("DEF-hand.R", "head")
    hand_t = bone_w("DEF-hand.R", "tail")
    thumb_h = bone_w("DEF-thumb.01.R", "head")

    # RightHand palm faces INWARD (+X roughly, toward body); knuckles/fingers curve INWARD!
    # Measure true RightHand axes from DEF-hand.R:
    hand_m = (old_arm.matrix_world @ old_arm.data.bones["DEF-hand.R"].matrix_local).to_3x3().normalized()
    hand_dorsum_x = hand_m.col[0]  # earlier measured: (-0.726, -0.004, +0.688) points outward/up (dorsum)
    hand_palm_in = -hand_dorsum_x   # (+0.726, +0.004, -0.688) points into palm hollow!

    # Grip center inside hollow just in front of palm surface along index/middle/ring finger trough:
    palm_hollow = ((idx_h * 0.40 + mid_h * 0.35 + pink_h * 0.25) * 0.55 + hand_t * 0.45) + hand_palm_in * 0.045 + (idx_mid - idx_h) * 0.36

    # Shaft axis: runs cleanly from pinky side -> index/thumb side, pitched slightly forward!
    radial_vec = (idx_h - pink_h).normalized()
    finger_dir = (hand_t - hand_h).normalized()  # wrist -> knuckles
    tgt_y = (radial_vec * 0.90 + finger_dir * 0.35 + Vector((0.0, -0.25, 0.0))).normalized()
    # Slide handle slightly back along shaft so curled fingers clamp directly over leather grip wrap!
    palm_hollow = palm_hollow - tgt_y * 0.025

    # Cutting edge normal: perpendicular to shaft, pointing away from forearm/back-of-hand (along finger_dir/forward)!
    raw_edge = (finger_dir * 0.85 + Vector((-0.25, -0.45, 0.0))).normalized()
    tgt_x = (raw_edge - tgt_y * raw_edge.dot(tgt_y)).normalized()
    tgt_z = tgt_x.cross(tgt_y).normalized()
    R_tgt = Matrix((tgt_x, tgt_y, tgt_z)).transposed()

    R_delta = R_tgt @ R_src.inverted()
    M_transform = Matrix.Translation(palm_hollow) @ R_delta.to_4x4() @ Matrix.Translation(-grip_c)

    for v in axe_obj.data.vertices:
        v.co = M_transform @ (axe_obj.matrix_world @ v.co)
    axe_obj.matrix_world = Matrix.Identity(4)
    axe_obj.data.update()

    w_grip = M_transform @ grip_c
    w_head = M_transform @ head_c
    w_tip = M_transform @ blade_edge
    w_blade_base = w_head.lerp(w_tip, 0.35)
    print(f"Axe aligned -> grip={tuple(round(x,3) for x in w_grip)} head={tuple(round(x,3) for x in w_head)} tip={tuple(round(x,3) for x in w_tip)}")
    print(f"  shaft_dir={tuple(round(x,3) for x in tgt_y)} blade_edge_dir={tuple(round(x,3) for x in tgt_x)}")
    return w_grip, w_head, w_blade_base, w_tip


def dedupe_and_resize_images(max_dim=1024):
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
        # Note: All Kratos materials (Body, Head, Beard, Axe_LP) have depth=24 (no alpha channel).
        # Using OPAQUE prevents glTF alpha-blend sorting & transparency artifacts in WebGL!
        mat.blend_method = "OPAQUE"

    for img in list(bpy.data.images):
        base_nm = re.sub(r"\.\d{3}$", "", img.name)
        if img.name != base_nm and base_nm in canonical and img.users == 0:
            bpy.data.images.remove(img)
            continue
        if img.size[0] > max_dim or img.size[1] > max_dim:
            if img.size[0] >= img.size[1]:
                sy = max(1, int(round(img.size[1] * (max_dim / img.size[0]))))
                sx = max_dim
            else:
                sx = max(1, int(round(img.size[0] * (max_dim / img.size[1]))))
                sy = max_dim
            img.scale(sx, sy)
        if img.size[0] > 0 and not img.packed_file and img.source == "FILE":
            try:
                img.pack()
            except Exception:
                pass


def build_clean_base():
    print("\n=== Step 1: Clean Static Kratos Model & 53-Bone Rig Conversion ===")
    bpy.ops.wm.open_mainfile(filepath=RAW_BLEND)
    old_arm = bpy.data.objects["MB_Kratos"]
    axe_obj = bpy.data.objects["Axe"]

    # 1. Measure Axe landmarks while MB_Kratos is in default POSE (Axe vertical on back)
    old_arm.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    axe_lm_ids = measure_axe_landmarks_from_posed_scene(axe_obj)

    # 2. Switch armature to REST pose before touching meshes/bones
    old_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    # Remove widget helper shapes
    for obj in list(bpy.data.objects):
        if obj.name.startswith("WGT-"):
            bpy.data.objects.remove(obj, do_unlink=True)

    dedupe_and_resize_images(1024)

    body_objs = [bpy.data.objects["KRATOS BODY"], bpy.data.objects["KRATOS BEARD"], bpy.data.objects["KRATOS CLOTH"]]
    meshes = body_objs + [axe_obj]

    # CRITICAL FIX FOR BEARD BUG:
    # Clear ALL shape keys on meshes (specifically KRATOS BODY's 7 corrective shape keys) BEFORE
    # mutating vertex positions! Otherwise Basis resets KRATOS BODY back to 1.94m while BEARD scales to 1.84m!
    bpy.ops.object.mode_set(mode="OBJECT") if bpy.context.object and bpy.context.object.mode != "OBJECT" else None
    for m in meshes:
        if m.data.shape_keys:
            bpy.ops.object.select_all(action="DESELECT")
            m.select_set(True)
            bpy.context.view_layer.objects.active = m
            bpy.ops.object.shape_key_remove(all=True)
            print(f"Cleared shape keys on {m.name}")
        m.parent = None
        m.matrix_world = Matrix.Identity(4)
        for mod in list(m.modifiers):
            m.modifiers.remove(mod)

    # Align Axe cleanly into RightHand grip in raw world coords before global normalization
    w_grip, w_head, w_blade_base, w_tip = align_leviathan_axe_to_right_hand(axe_obj, old_arm, axe_lm_ids)

    # Measure true REST bounds from body meshes ONLY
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

    # Verify normalized Beard & Body heights match seamlessly!
    b_zs = [v.co.z for v in bpy.data.objects["KRATOS BODY"].data.vertices]
    bd_zs = [v.co.z for v in bpy.data.objects["KRATOS BEARD"].data.vertices]
    print(f"Normalized Body Z=({min(b_zs):.4f}..{max(b_zs):.4f}) | Beard Z=({min(bd_zs):.4f}..{max(bd_zs):.4f})")

    # Build clean normalized 53-bone Kratos_Armature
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
        m_loc = (old_arm.matrix_world @ b_h.matrix_local).to_3x3().normalized()
        z_ref = (m_loc @ Vector((0, 0, 1))).normalized()
        nb.align_roll(z_ref)
        created_eb[bname] = nb

    axe_eb = eb.new("Leviathan_Axe")
    axe_eb.head = norm_pt(w_grip)
    axe_eb.tail = norm_pt(w_head)
    axe_eb.align_roll((norm_pt(w_tip) - norm_pt(w_head)).normalized())
    created_eb["Leviathan_Axe"] = axe_eb

    for bname, parent_name in STD_HIERARCHY.items():
        if bname in created_eb and parent_name in created_eb:
            created_eb[bname].parent = created_eb[parent_name]

    bpy.ops.object.mode_set(mode="OBJECT")

    for m in meshes:
        m.parent = new_arm
        mod = m.modifiers.new("Armature", "ARMATURE")
        mod.object = new_arm
        mod.use_deform_preserve_volume = True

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

    # Remove old Rigify armature + scripts
    bpy.data.objects.remove(old_arm, do_unlink=True)
    for t in list(bpy.data.texts):
        bpy.data.texts.remove(t)
    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    bpy.ops.wm.save_as_mainfile(filepath=CLEAN_BLEND)
    print(f"SAVED CLEAN BASE BLEND: {CLEAN_BLEND}")
    return new_arm, meshes


def render_clean_rest_qa(arm):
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
        bg.inputs[0].default_value = (0.14, 0.16, 0.22, 1.0)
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

    sc.render.image_settings.file_format = "PNG"
    head_pos = arm.matrix_world @ arm.data.bones["Head"].head_local
    rh_pos = arm.matrix_world @ arm.data.bones["RightHand"].head_local

    shots = [
        ("qa_clean_face", 512, 512, (head_pos.x - 0.14, head_pos.y - 0.86, head_pos.z + 0.06), (head_pos.x, head_pos.y, head_pos.z + 0.03), 85),
        ("qa_clean_front", 768, 960, (0.0, -3.8, 1.0), (0.0, 0.0, 0.96), 75),
        ("qa_clean_back", 768, 960, (0.0, 3.8, 1.0), (0.0, 0.0, 0.96), 75),
        ("qa_clean_grip", 640, 640, (rh_pos.x - 0.55, rh_pos.y - 1.15, rh_pos.z + 0.28), (rh_pos.x - 0.12, rh_pos.y - 0.24, rh_pos.z - 0.05), 60),
    ]
    for nm, rx, ry, loc, tgt, lens in shots:
        sc.render.resolution_x = rx
        sc.render.resolution_y = ry
        cd.lens = lens
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(QA_DIR, f"{nm}.png")
        bpy.ops.render.render(write_still=True)

    for o in (l1, l2, l3, cam):
        bpy.data.objects.remove(o, do_unlink=True)


if __name__ == "__main__":
    try:
        arm, meshes = build_clean_base()
        render_clean_rest_qa(arm)
    except Exception:
        traceback.print_exc()
        sys.exit(1)
