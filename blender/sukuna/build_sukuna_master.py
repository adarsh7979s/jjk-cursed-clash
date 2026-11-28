"""Build Sukuna V2 Hero Master Blend using Gojo V2 Studio Sculpt Pipeline (Yuji base sculpts + custom Kimono/Obi + 2K PBR + exact rig)."""
import math
import os
import subprocess
import sys
import traceback
import bpy
import bmesh
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import sukuna_parts as SP  # noqa: E402

YUJI_BLEND = os.path.join(HERE, "candidates", "hoch98_yuji", "yuji.blend")
TEX_DIR = os.path.join(HERE, "textures_2k")
OUT_BLEND = os.path.join(HERE, "Sukuna_Master.blend")
os.makedirs(TEX_DIR, exist_ok=True)

S = 1.90 / 1.861  # Exact 1.900m canonical height aligned with Yuji base sculpt


def setup_cycles_gpu():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type == "OPTIX")
    scene.cycles.device = "GPU"
    scene.cycles.samples = 16


def bake_world_position_npy(obj, out_npy_path, size=2048):
    import numpy as np

    mat = bpy.data.materials.new("BakeWorldPos")
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    comb = nt.nodes.new("ShaderNodeCombineColor")

    def mr(sock, lo, hi):
        n = nt.nodes.new("ShaderNodeMapRange")
        n.clamp = True
        n.inputs["From Min"].default_value = lo
        n.inputs["From Max"].default_value = hi
        nt.links.new(sock, n.inputs["Value"])
        return n.outputs["Result"]

    nt.links.new(geom.outputs["Position"], sep.inputs["Vector"])
    nt.links.new(mr(sep.outputs["X"], -0.75, 0.75), comb.inputs["Red"])
    nt.links.new(mr(sep.outputs["Y"], -0.45, 0.45), comb.inputs["Green"])
    nt.links.new(mr(sep.outputs["Z"], 0.00, 2.10), comb.inputs["Blue"])
    nt.links.new(comb.outputs["Color"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    img = bpy.data.images.new(f"pos_{obj.name}", width=size, height=size, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.nodes.active = tex

    orig_mats = list(obj.data.materials)
    orig_mi = [p.material_index for p in obj.data.polygons]
    obj.data.materials.clear()
    obj.data.materials.append(mat)

    scene = bpy.context.scene
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.margin = 12
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type="EMIT")

    arr = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)
    np.save(out_npy_path, np.flipud(arr))

    # Restore exact slots & polygon material indices without losing multi-material splits!
    obj.data.materials.clear()
    for m in orig_mats:
        obj.data.materials.append(m)
    for p, mi in zip(obj.data.polygons, orig_mi):
        p.material_index = mi
    bpy.data.images.remove(img)
    bpy.data.materials.remove(mat)


def load_tex_mat(name, alb_file=None, nrm_file=None, rgh_file=None, flat_col=None,
                 rgh_val=0.6, spec=0.25, metallic=0.0, sss=0.0, coat=0.0, aniso=0.0,
                 emi_file=None, emi_str=0.0, nrm_str=0.75, sheen=0.0):
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Specular IOR Level"].default_value = spec
    if sss > 0:
        bsdf.inputs["Subsurface Weight"].default_value = sss
        bsdf.inputs["Subsurface Scale"].default_value = 0.010
        bsdf.inputs["Subsurface Radius"].default_value = (0.85, 0.35, 0.22)
    if coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.025
    if aniso > 0:
        bsdf.inputs["Anisotropic"].default_value = aniso
    if sheen > 0:
        bsdf.inputs["Sheen Weight"].default_value = sheen
        bsdf.inputs["Sheen Roughness"].default_value = 0.65

    def img_node(fn, cs="sRGB"):
        p = fn if os.path.isabs(fn) else os.path.join(TEX_DIR, fn)
        im = bpy.data.images.load(p, check_existing=True)
        im.colorspace_settings.name = cs
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = im
        return n

    if flat_col is not None:
        bsdf.inputs["Base Color"].default_value = flat_col
    elif alb_file:
        nt.links.new(img_node(alb_file, "sRGB").outputs["Color"], bsdf.inputs["Base Color"])

    if rgh_file:
        nt.links.new(img_node(rgh_file, "Non-Color").outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = rgh_val

    if nrm_file:
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = nrm_str
        nt.links.new(img_node(nrm_file, "Non-Color").outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    if emi_file and emi_str > 0:
        nt.links.new(img_node(emi_file, "sRGB").outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emi_str
    return mat


def build_and_bind_armature(head_obj, hair_obj, scarf_obj, hand_obj, pants_obj,
                            body_obj, kimono_obj, lapel_obj, obi_obj, swirl_obj, tabi_obj, sole_obj, straps_obj):
    """Build canonical 1.90m Sukuna_Armature matched 1:1 to Yuji studio bone joints, align finger flexion axes, and bind weights cleanly."""
    def v(x, y, z):
        return Vector((x * S, y * S, z * S))

    # Measured exact Yuji joint coords (yuji.blend -> scaled by S to 1.90m)
    bone_specs = [
        ("Hips", None, v(0.0, -0.015, 0.960), v(0.0, -0.015, 1.070), None),
        ("Spine", "Hips", v(0.0, -0.015, 1.070), v(0.0, -0.012, 1.185), None),
        ("Spine1", "Spine", v(0.0, -0.012, 1.185), v(0.0, -0.005, 1.295), None),
        ("Chest", "Spine1", v(0.0, -0.005, 1.295), v(0.0, 0.015, 1.500), None),
        ("Neck", "Chest", v(0.0, 0.015, 1.500), v(0.0, 0.015, 1.585), None),
        ("Head", "Neck", v(0.0, 0.015, 1.585), v(0.0, 0.005, 1.775), None),
    ]

    # Exact Left hand finger joint coords measured directly from yuji.blend Finger0..42!
    # Fingers curl straight inward toward palm (-X on Left side, +X on Right side), Thumb curls diagonally inward/front!
    l_fingers = [
        ("Thumb",  (0.4158, -0.0647, 1.0354), (0.4150, -0.0758, 1.0141), (0.4143, -0.0868, 0.9929), (0.4161, -0.0958, 0.9617)),
        ("Index",  (0.4682, -0.0785, 0.9910), (0.4742, -0.0819, 0.9570), (0.4717, -0.0823, 0.9294), (0.4659, -0.0813, 0.9020)),
        ("Middle", (0.4743, -0.0582, 0.9891), (0.4816, -0.0602, 0.9556), (0.4767, -0.0607, 0.9253), (0.4677, -0.0600, 0.8982)),
        ("Ring",   (0.4782, -0.0373, 0.9891), (0.4827, -0.0368, 0.9560), (0.4746, -0.0373, 0.9303), (0.4659, -0.0375, 0.9068)),
        ("Little", (0.4778, -0.0163, 0.9932), (0.4791, -0.0176, 0.9640), (0.4713, -0.0177, 0.9438), (0.4622, -0.0179, 0.9271)),
    ]

    for side, sx in [("Left", 1.0), ("Right", -1.0)]:
        bone_specs += [
            (f"{side}Shoulder", "Chest", v(sx * 0.045, 0.025, 1.460), v(sx * 0.165, 0.032, 1.430), None),
            (f"{side}UpperArm", f"{side}Shoulder", v(sx * 0.165, 0.032, 1.430), v(sx * 0.286, 0.033, 1.254), None),
            (f"{side}LowerArm", f"{side}UpperArm", v(sx * 0.286, 0.033, 1.254), v(sx * 0.427, -0.020, 1.078), None),
            (f"{side}Hand", f"{side}LowerArm", v(sx * 0.427, -0.020, 1.078), v(sx * 0.472, -0.050, 0.990), None),
            (f"{side}UpperLeg", "Hips", v(sx * 0.128, -0.015, 0.944), v(sx * 0.124, 0.039, 0.561), None),
            (f"{side}LowerLeg", f"{side}UpperLeg", v(sx * 0.124, 0.039, 0.561), v(sx * 0.188, 0.038, 0.106), None),
            (f"{side}Foot", f"{side}LowerLeg", v(sx * 0.188, 0.038, 0.106), v(sx * 0.221, -0.054, 0.057), None),
            (f"{side}Toes", f"{side}Foot", v(sx * 0.221, -0.054, 0.057), v(sx * 0.236, -0.105, 0.022), None),
        ]
        # Finger Z-axis aligned strictly with dorsal outward normal so local Z-rotation flexes straight into palm!
        dorsal_hint = Vector((sx * 0.96, 0.25, 0.0)).normalized()
        thumb_hint = Vector((sx * 0.45, -0.88, 0.10)).normalized()
        for fname, p0, p1, p2, p3 in l_fingers:
            rh = thumb_hint if fname == "Thumb" else dorsal_hint
            bone_specs += [
                (f"{side}{fname}Proximal", f"{side}Hand", v(sx * p0[0], p0[1], p0[2]), v(sx * p1[0], p1[1], p1[2]), rh),
                (f"{side}{fname}Intermediate", f"{side}{fname}Proximal", v(sx * p1[0], p1[1], p1[2]), v(sx * p2[0], p2[1], p2[2]), rh),
                (f"{side}{fname}Distal", f"{side}{fname}Intermediate", v(sx * p2[0], p2[1], p2[2]), v(sx * p3[0], p3[1], p3[2]), rh),
            ]

    arm_data = bpy.data.armatures.new("Sukuna_Armature_Data")
    arm = bpy.data.objects.new("Sukuna_Armature", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")

    created = {}
    for bname, pname, hp, tp, r_hint in bone_specs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = hp
        eb.tail = tp
        if pname and pname in created:
            eb.parent = created[pname]
        if r_hint is not None:
            eb.align_roll(r_hint)
        created[bname] = eb
    bpy.ops.object.mode_set(mode="OBJECT")

    # Canonical VGROUP_MAP matching Yuji/Gojo studio weights!
    VGROUP_MAP = {
        "Bip001": "Hips", "Bip001 Pelvis": "Hips", "Bip001 Spine": "Spine",
        "Bip001 Spine1": "Spine1", "Bip001 Spine2": "Chest", "Bip001 Neck": "Neck", "Bip001 Head": "Head",
        "Bip001 L Clavicle": "LeftShoulder", "Bip001 L UpperArm": "LeftUpperArm", "Bip001 LUpArmTwist": "LeftUpperArm",
        "Bip001 L Forearm": "LeftLowerArm", "Bip001 L ForeTwist": "LeftLowerArm", "Bip001 L Hand": "LeftHand",
        "Bip001 L Finger0": "LeftThumbProximal", "Bip001 L Finger01": "LeftThumbIntermediate", "Bip001 L Finger02": "LeftThumbDistal",
        "Bip001 L Finger1": "LeftIndexProximal", "Bip001 L Finger11": "LeftIndexIntermediate", "Bip001 L Finger12": "LeftIndexDistal",
        "Bip001 L Finger2": "LeftMiddleProximal", "Bip001 L Finger21": "LeftMiddleIntermediate", "Bip001 L Finger22": "LeftMiddleDistal",
        "Bip001 L Finger3": "LeftRingProximal", "Bip001 L Finger31": "LeftRingIntermediate", "Bip001 L Finger32": "LeftRingDistal",
        "Bip001 L Finger4": "LeftLittleProximal", "Bip001 L Finger41": "LeftLittleIntermediate", "Bip001 L Finger42": "LeftLittleDistal",
        "Bip001 R Clavicle": "RightShoulder", "Bip001 R UpperArm": "RightUpperArm", "Bip001 RUpArmTwist": "RightUpperArm",
        "Bip001 R Forearm": "RightLowerArm", "Bip001 R ForeTwist": "RightLowerArm", "Bip001 R Hand": "RightHand",
        "Bip001 R Finger0": "RightThumbProximal", "Bip001 R Finger01": "RightThumbIntermediate", "Bip001 R Finger02": "RightThumbDistal",
        "Bip001 R Finger1": "RightIndexProximal", "Bip001 R Finger11": "RightIndexIntermediate", "Bip001 R Finger12": "RightIndexDistal",
        "Bip001 R Finger2": "RightMiddleProximal", "Bip001 R Finger21": "RightMiddleIntermediate", "Bip001 R Finger22": "RightMiddleDistal",
        "Bip001 R Finger3": "RightRingProximal", "Bip001 R Finger31": "RightRingIntermediate", "Bip001 R Finger32": "RightRingDistal",
        "Bip001 R Finger4": "RightLittleProximal", "Bip001 R Finger41": "RightLittleIntermediate", "Bip001 R Finger42": "RightLittleDistal",
        "Bip001 L Thigh": "LeftUpperLeg", "Bip001 L Calf": "LeftLowerLeg", "Bip001 L Foot": "LeftFoot", "Bip001 L Toe0": "LeftToes",
        "Bip001 R Thigh": "RightUpperLeg", "Bip001 R Calf": "RightLowerLeg", "Bip001 R Foot": "RightFoot", "Bip001 R Toe0": "RightToes",
    }

    def remap_existing(obj):
        accum = {}
        idx_c = {}
        for og in obj.vertex_groups:
            c = VGROUP_MAP.get(og.name, "Head" if any(k in og.name.lower() for k in ("bone", "hair")) else None)
            if c:
                idx_c[og.index] = c
        for vi, vert in enumerate(obj.data.vertices):
            for g in vert.groups:
                c = idx_c.get(g.group)
                if c and g.weight > 1e-6:
                    accum.setdefault(c, {})[vi] = accum.get(c, {}).get(vi, 0.0) + g.weight
        obj.vertex_groups.clear()
        for cn, vw in accum.items():
            ng = obj.vertex_groups.new(name=cn)
            for vi, w in vw.items():
                ng.add([vi], w, "REPLACE")
        bpy.context.view_layer.objects.active = obj
        if len(obj.vertex_groups) > 0:
            bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
        obj.modifiers.clear()
        obj.parent = arm
        obj.modifiers.new("Armature", "ARMATURE").object = arm

    def bind_rigid(obj, bn):
        obj.vertex_groups.clear()
        obj.vertex_groups.new(name=bn).add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        obj.modifiers.clear()
        obj.parent = arm
        obj.modifiers.new("Armature", "ARMATURE").object = arm

    # Preserve exact Yuji studio vertex weights on Head, Hands (+Claws!), and Hakama Pants!
    remap_existing(head_obj)
    remap_existing(hand_obj)
    remap_existing(pants_obj)
    bind_rigid(hair_obj, "Head")
    bind_rigid(scarf_obj, "Neck")

    # Automatic heat weights on Body Skin, Tabi, Sandals ONLY (Kimono/Lapel/Obi/Swirls use exact deterministic layer-locked weights so sleeves NEVER pull Obi!)
    for obj in (body_obj, tabi_obj, sole_obj, straps_obj):
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        bpy.context.view_layer.objects.active = obj
        if len(obj.vertex_groups) > 0:
            bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)

    torso_bone_names = ["Hips", "Spine", "Spine1", "Chest", "LeftUpperLeg", "RightUpperLeg",
                        "LeftShoulder", "LeftUpperArm", "LeftLowerArm", "RightShoulder", "RightUpperArm", "RightLowerArm"]

    def weight_torso_garment(p):
        res = {}
        z = p.z / S
        if z < 0.90:
            t_leg = min(1.0, (0.90 - z) / 0.50)
            w_l = 0.5 + 0.5 * max(-1.0, min(1.0, p.x / (0.14 * S)))
            res["Hips"] = 1.0 - t_leg * 0.75
            if w_l > 0.02:
                res["LeftUpperLeg"] = t_leg * 0.75 * w_l
            if (1.0 - w_l) > 0.02:
                res["RightUpperLeg"] = t_leg * 0.75 * (1.0 - w_l)
        elif z < 1.04:
            t_sp = (z - 0.90) / 0.14
            res["Hips"] = 1.0 - t_sp * 0.65
            res["Spine"] = t_sp * 0.65
        elif z < 1.18:
            t_s1 = (z - 1.04) / 0.14
            res["Spine"] = 1.0 - t_s1
            res["Spine1"] = t_s1
        elif z < 1.32:
            t_ch = (z - 1.18) / 0.14
            res["Spine1"] = 1.0 - t_ch
            res["Chest"] = t_ch
        else:
            res["Chest"] = 1.0
        return res

    # Identify Left & Right sleeve connected islands strictly before binding!
    bm_k = bmesh.new()
    bm_k.from_mesh(kimono_obj.data)
    k_comps = SP._get_components(bm_k)
    sleeve_verts_l, sleeve_verts_r = set(), set()
    for c in k_comps:
        pts = [v.co for f in c for v in f.verts]
        zmin = min(p.z for p in pts)
        avgx = sum(p.x for p in pts) / len(pts)
        if zmin > 0.75 * S and abs(avgx) > 0.14 * S:
            vset = sleeve_verts_l if avgx > 0 else sleeve_verts_r
            for f in c:
                for vert in f.verts:
                    vset.add(vert.index)
    bm_k.free()

    for obj, is_kimono in ((kimono_obj, True), (lapel_obj, False), (obi_obj, False), (swirl_obj, False)):
        obj.vertex_groups.clear()
        vgs = {bn: obj.vertex_groups.new(name=bn) for bn in torso_bone_names}
        for vert in obj.data.vertices:
            p = vert.co
            if is_kimono and (vert.index in sleeve_verts_l or vert.index in sleeve_verts_r):
                sx = 1.0 if vert.index in sleeve_verts_l else -1.0
                side_n = "Left" if sx > 0 else "Right"
                p_sh = v(sx * 0.165, 0.032, 1.430)
                p_wr = v(sx * 0.427, -0.020, 1.078)
                t_a = (p - p_sh).dot((p_wr - p_sh).normalized()) / max(0.05, (p_wr - p_sh).length)
                if t_a < 0.12:
                    w_u = max(0.0, min(1.0, (t_a + 0.05) / 0.17))
                    vgs[f"{side_n}Shoulder"].add([vert.index], 1.0 - w_u, "REPLACE")
                    vgs[f"{side_n}UpperArm"].add([vert.index], w_u, "REPLACE")
                elif t_a < 0.65:
                    w_l = max(0.0, min(1.0, (t_a - 0.35) / 0.30))
                    vgs[f"{side_n}UpperArm"].add([vert.index], 1.0 - w_l, "REPLACE")
                    if w_l > 0.01:
                        vgs[f"{side_n}LowerArm"].add([vert.index], w_l, "REPLACE")
                else:
                    vgs[f"{side_n}LowerArm"].add([vert.index], 1.0, "REPLACE")
            else:
                for bn, w in weight_torso_garment(p).items():
                    vgs[bn].add([vert.index], w, "REPLACE")
        obj.modifiers.clear()
        obj.parent = arm
        obj.modifiers.new("Armature", "ARMATURE").object = arm

    return arm


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    setup_cycles_gpu()

    with bpy.data.libraries.load(YUJI_BLEND, link=False) as (df, dt):
        dt.objects = ["head", "113_Skin02_high_01"]
    src_head, src_body = dt.objects
    bpy.context.scene.collection.objects.link(src_head)
    bpy.context.scene.collection.objects.link(src_body)

    # First pass: generate 2048px fabrics, hair, eyes, Yuji blended cloth normals
    subprocess.run(["python", os.path.join(HERE, "build_sukuna_pbr_textures.py"), "fabrics"], check=True)

    tmp_mat = bpy.data.materials.new("TmpMat")
    head_obj, hair_obj, scarf_obj, hand_obj, pants_obj = SP.prepare_yuji_studio_parts(src_head, src_body, S)
    body_obj = SP.build_sukuna_muscular_body(S, tmp_mat)
    kimono_obj, lapel_obj = SP.build_sukuna_kimono_v2(S, tmp_mat, tmp_mat)
    obi_obj, swirl_obj = SP.build_sukuna_obi_v2(S, tmp_mat, tmp_mat)
    tabi_obj, sole_obj, straps_obj = SP.build_sukuna_tabi_and_sandals(S, tmp_mat, tmp_mat, tmp_mat)

    # Temporarily restore skin mat slots on head/hands before position bake (bake preserves multi-slots cleanly)
    print("Baking Cycles World-Position maps for millimeter-exact Sukuna tattoos...", flush=True)
    bake_world_position_npy(head_obj, os.path.join(TEX_DIR, "sukuna_head_pos.npy"), size=2048)
    bake_world_position_npy(body_obj, os.path.join(TEX_DIR, "sukuna_body_pos.npy"), size=2048)
    bake_world_position_npy(hand_obj, os.path.join(TEX_DIR, "sukuna_hands_pos.npy"), size=1024)

    # Second pass: paint razor-sharp vector tattoos onto Yuji studio UV maps!
    subprocess.run(["python", os.path.join(HERE, "build_sukuna_pbr_textures.py"), "tattoos"], check=True)

    yuji_norm = os.path.join(TEX_DIR, "sukuna_yuji_blended_normal.png")
    mat_head = load_tex_mat("Mat_Sukuna_HeadSkin", "sukuna_head_skin_albedo.png", nrm_file=yuji_norm, rgh_val=0.58, spec=0.22, sss=0.11, nrm_str=0.60)
    mat_eyes = load_tex_mat("Mat_Sukuna_Eyes", "sukuna_eyes_albedo.png", rgh_val=0.35, spec=0.14, coat=0.0, emi_file="sukuna_eyes_emission.png", emi_str=0.42)
    mat_lashes = load_tex_mat("Mat_Sukuna_Lashes", flat_col=(0.025, 0.025, 0.032, 1.0), rgh_val=0.45, spec=0.15)
    mat_teeth = load_tex_mat("Mat_Sukuna_Teeth", flat_col=(0.90, 0.88, 0.85, 1.0), rgh_val=0.28, spec=0.45)
    mat_mouth_in = load_tex_mat("Mat_Sukuna_MouthInner", flat_col=(0.24, 0.09, 0.09, 1.0), rgh_val=0.65, spec=0.15)

    mat_body = load_tex_mat("Mat_Sukuna_BodySkin", "sukuna_body_skin_albedo.png", rgh_val=0.58, spec=0.22, sss=0.11)
    mat_hands = load_tex_mat("Mat_Sukuna_HandsSkin", "sukuna_hands_skin_albedo.png", nrm_file=yuji_norm, rgh_val=0.58, spec=0.22, sss=0.11, nrm_str=0.55)
    mat_claws = load_tex_mat("Mat_Sukuna_Claws", flat_col=(0.018, 0.018, 0.022, 1.0), rgh_val=0.36, spec=0.25)
    mat_hair = load_tex_mat("Mat_Sukuna_Hair", "sukuna_hair_albedo.png", "sukuna_hair_normal.png", "sukuna_hair_roughness.png", spec=0.35, aniso=0.40, sss=0.10, sheen=0.15, nrm_str=0.80)
    mat_scarf = load_tex_mat("Mat_Sukuna_Scarf", "sukuna_scarf_albedo.png", yuji_norm, "sukuna_scarf_roughness.png", spec=0.18, sheen=0.18, nrm_str=0.72)
    mat_kimono = load_tex_mat("Mat_Sukuna_Kimono", "sukuna_kimono_albedo.png", "sukuna_kimono_normal.png", "sukuna_kimono_roughness.png", spec=0.18, sheen=0.14, nrm_str=0.75)
    mat_lapel = load_tex_mat("Mat_Sukuna_Lapel", "sukuna_lapel_albedo.png", "sukuna_cloth_dark_normal.png", "sukuna_lapel_roughness.png", spec=0.20, nrm_str=0.72)
    mat_obi = load_tex_mat("Mat_Sukuna_Obi", "sukuna_obi_albedo.png", "sukuna_cloth_dark_normal.png", "sukuna_obi_roughness.png", spec=0.20, nrm_str=0.75)
    mat_obi_gold = load_tex_mat("Mat_Sukuna_ObiGold", flat_col=(0.74, 0.54, 0.25, 1.0), rgh_val=0.32, spec=0.55, metallic=0.55)
    mat_pants = load_tex_mat("Mat_Sukuna_Pants", "sukuna_pants_albedo.png", yuji_norm, "sukuna_pants_roughness.png", spec=0.18, sheen=0.12, nrm_str=0.72)
    mat_tabi = load_tex_mat("Mat_Sukuna_Tabi", flat_col=(0.78, 0.79, 0.80, 1.0), rgh_val=0.78, spec=0.20)
    mat_sole = load_tex_mat("Mat_Sukuna_SandalsSole", flat_col=(0.40, 0.32, 0.22, 1.0), rgh_val=0.82, spec=0.20)
    mat_straps = load_tex_mat("Mat_Sukuna_SandalsStraps", flat_col=(0.045, 0.045, 0.055, 1.0), rgh_val=0.72, spec=0.25)

    # IMPORTANT: Overwrite existing material slots in-place so polygon material_index values stay 100% intact!!
    for idx, m in enumerate((mat_head, mat_eyes, mat_lashes, mat_teeth, mat_mouth_in)):
        head_obj.data.materials[idx] = m
    for idx, m in enumerate((mat_hands, mat_claws)):
        hand_obj.data.materials[idx] = m

    for obj, m in [
        (hair_obj, mat_hair), (scarf_obj, mat_scarf), (pants_obj, mat_pants),
        (body_obj, mat_body), (kimono_obj, mat_kimono), (lapel_obj, mat_lapel),
        (obi_obj, mat_obi), (swirl_obj, mat_obi_gold), (tabi_obj, mat_tabi),
        (sole_obj, mat_sole), (straps_obj, mat_straps),
    ]:
        obj.data.materials.clear()
        obj.data.materials.append(m)

    bpy.data.materials.remove(tmp_mat)

    build_and_bind_armature(
        head_obj, hair_obj, scarf_obj, hand_obj, pants_obj,
        body_obj, kimono_obj, lapel_obj, obi_obj, swirl_obj, tabi_obj, sole_obj, straps_obj,
    )

    bpy.ops.outliner.orphans_purge(do_recursive=True)
    for img in list(bpy.data.images):
        if img.name != "Render Result" and (img.users == 0 or (img.source == "FILE" and not img.packed_file and img.filepath and not os.path.exists(bpy.path.abspath(img.filepath)))):
            bpy.data.images.remove(img)

    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print(f"Saved Sukuna V2 Master Blend -> {OUT_BLEND}")
    all_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    tot_t = sum(sum(len(p.vertices) - 2 for p in m.data.polygons) for m in all_meshes)
    print(f"SUKUNA V2 TOTAL TRIS = {tot_t} across {len(all_meshes)} meshes")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
