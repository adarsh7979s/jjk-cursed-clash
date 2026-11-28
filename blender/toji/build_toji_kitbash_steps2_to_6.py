"""Steps 2-6 Kitbash Pipeline on Toji_Fushiguro_Master.blend:
- Step 2: Strip Gojo accessories, keep & reshape Toji_Hair_Unmasked (jet-black spiky brow-framing hair),
          split Toji_Uniform at waist into wide martial-arts Toji_Pants + tattered dark sash,
          sculpt muscular Toji_Body_Skin + tight short-sleeve Toji_Compression_Shirt with DATA_TRANSFER weights,
          and upgrade Toji_Shoes.
- Step 3: Model hard-surface Inverted Spear of Heaven directly inside RightHand's curled palm grip.
- Step 4: Model high-subsurf Bezier-curved segmented Inventory Curse worm around left shoulder & chest.
- Step 5: Match Gojo's Principled BSDF lighting/PBR shaders + single 1-sided right lip-corner scar + dark eyes.
- Step 6: Save Toji_Fushiguro_Master.blend, render 3/4 + close-up Cycles studio previews, and export toji_game.glb.
"""
import math
import os
import shutil
import sys
import traceback
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
MASTER_BLEND = os.path.join(HERE, "Toji_Fushiguro_Master.blend")
OUT_GLB = os.path.join(HERE, "toji_game.glb")
WEB_GLB = r"d:\Animations\jjk_game\web\assets\toji_game.glb"
GOJO_TEX = r"d:\Animations\jjk_game\blender\gojo_satoru\textures_2k"
TEX_DIR = os.path.join(HERE, "textures_2k")
RENDER_DIR = os.path.join(HERE, "renders_qa")
os.makedirs(TEX_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)


def _loft_rings(bm, rings, cap_start=True, cap_end=True):
    vrings = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(vrings[0])
    for ri in range(len(vrings) - 1):
        r0, r1 = vrings[ri], vrings[ri + 1]
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    if cap_start and n >= 3:
        bm.faces.new(list(reversed(vrings[0])))
    if cap_end and n >= 3:
        bm.faces.new(vrings[-1])
    return vrings


def _ellipse_ring(center, rx, ry, segs=32, z_tilt_y=0.0, pinch_back=0.0):
    pts = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        r_y = ry * (1.0 - pinch_back * max(0.0, sa) * math.exp(-((ca / 0.35) ** 2)))
        pts.append(Vector((center.x + ca * rx, center.y + sa * r_y, center.z + sa * z_tilt_y)))
    return pts


def _limb_ellipse(center, ax_f, ax_s, rs, rf, segs=20):
    return [
        center + ax_s * (math.cos(2.0 * math.pi * i / segs) * rs) + ax_f * (math.sin(2.0 * math.pi * i / segs) * rf)
        for i in range(segs)
    ]


def _smart_uv(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(65.0), island_margin=0.008)
    bpy.ops.object.mode_set(mode="OBJECT")


def _link_to_toji_col(obj, arm):
    toji_col = bpy.data.collections.get("Toji_Fushiguro") or bpy.context.scene.collection
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    toji_col.objects.link(obj)
    obj.parent = arm
    obj.matrix_parent_inverse = Matrix.Identity(4)


def setup_cycles_gpu():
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


def bake_head_pos(head_obj, out_npy_path, size=2048):
    import numpy as np

    mat = bpy.data.materials.new("BakeTojiHeadPos")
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
    nt.links.new(mr(sep.outputs["X"], -0.5, 0.5), comb.inputs["Red"])
    nt.links.new(mr(sep.outputs["Y"], -0.5, 0.5), comb.inputs["Green"])
    nt.links.new(mr(sep.outputs["Z"], 1.4, 2.0), comb.inputs["Blue"])
    nt.links.new(comb.outputs["Color"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])

    img = bpy.data.images.new("pos_toji_head", width=size, height=size, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    nt.nodes.active = tex

    orig_mats = list(head_obj.data.materials)
    orig_mi = [p.material_index for p in head_obj.data.polygons]
    head_obj.data.materials.clear()
    head_obj.data.materials.append(mat)

    scene = bpy.context.scene
    scene.render.bake.use_selected_to_active = False
    scene.render.bake.margin = 10
    bpy.ops.object.select_all(action="DESELECT")
    head_obj.select_set(True)
    bpy.context.view_layer.objects.active = head_obj
    bpy.ops.object.bake(type="EMIT")

    arr = np.array(img.pixels[:], dtype=np.float32).reshape(size, size, 4)
    np.save(out_npy_path, np.flipud(arr))

    head_obj.data.materials.clear()
    for m in orig_mats:
        head_obj.data.materials.append(m)
    for p, mi in zip(head_obj.data.polygons, orig_mi):
        p.material_index = mi
    bpy.data.images.remove(img)
    bpy.data.materials.remove(mat)


def load_pbr_mat(name, alb_path=None, nrm_path=None, rgh_path=None, flat_col=None,
                 rgh_val=0.5, spec=0.25, metallic=0.0, sss=0.0, coat=0.0, aniso=0.0,
                 sheen=0.0, nrm_str=0.80):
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
        bsdf.inputs["Subsurface Scale"].default_value = 0.012
        bsdf.inputs["Subsurface Radius"].default_value = (0.85, 0.35, 0.25)
    if coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.04
    if aniso > 0:
        bsdf.inputs["Anisotropic"].default_value = aniso
    if sheen > 0:
        bsdf.inputs["Sheen Weight"].default_value = sheen
        bsdf.inputs["Sheen Roughness"].default_value = 0.60

    def img_n(p, cs="sRGB"):
        im = bpy.data.images.load(p, check_existing=True)
        im.colorspace_settings.name = cs
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = im
        return n

    if flat_col is not None:
        bsdf.inputs["Base Color"].default_value = flat_col
    elif alb_path:
        nt.links.new(img_n(alb_path, "sRGB").outputs["Color"], bsdf.inputs["Base Color"])

    if rgh_path:
        nt.links.new(img_n(rgh_path, "Non-Color").outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = rgh_val

    if nrm_path:
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = nrm_str
        nt.links.new(img_n(nrm_path, "Non-Color").outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def step2_strip_and_reshape(arm):
    import subprocess
    subprocess.run(["python", os.path.join(HERE, "build_toji_kitbash_textures.py"), "base"], check=True)

    # 1. Delete Gojo-specific accessories cleanly
    for rm_name in ("Toji_Blindfold", "Toji_Hair_Masked", "Toji_Spiral_Button"):
        ob = bpy.data.objects.get(rm_name)
        if ob:
            bpy.data.objects.remove(ob, do_unlink=True)

    # 2. Keep & reshape Toji_Hair_Unmasked (flatten high crown slightly, drop jagged front bangs gently toward brow, widen temple framing)
    hair = bpy.data.objects["Toji_Hair_Unmasked"]
    hair.name = "Toji_Hair"
    head_ctr = Vector((0.0, 0.055, 1.725))
    for v in hair.data.vertices:
        p = v.co
        # Smooth proportional flatten on tall crown spikes (z > 1.785) WITHOUT touching skull root vertices!
        if p.z > 1.785:
            dist_root = (p - head_ctr).length
            w_tip = max(0.0, min(1.0, (dist_root - 0.082) / 0.075))
            excess = p.z - 1.785
            p.z -= excess * 0.34 * w_tip
        # Pull outer front bangs cleanly onto upper brow while keeping both eyes clearly visible!
        if p.y < 0.015 and 1.675 < p.z < 1.778:
            tip_w = max(0.0, min(1.0, (0.015 - p.y) / 0.085))
            p.z -= 0.004 * tip_w
            p.y -= 0.004 * tip_w
        # Slight relaxed drape on side/temple locks around ears
        if abs(p.x) > 0.078 and 1.618 < p.z < 1.720:
            s_w = max(0.0, min(1.0, (abs(p.x) - 0.078) / 0.045))
            p.z -= 0.010 * s_w
            p.x *= (1.0 - 0.04 * s_w)
    hair.data.update()

    # 3. Un-mirror right mouth-corner UVs (+0.50 U) & flat-bisect Toji_Head neck at z = 1.614 for a clean circular loop!
    head = bpy.data.objects["Toji_Head"]
    bm_hd = bmesh.new()
    bm_hd.from_mesh(head.data)
    uv_lay = bm_hd.loops.layers.uv.active
    for f in bm_hd.faces:
        if f.material_index != 0:
            continue
        ctr = f.calc_center_median()
        if ctr.x < -0.004 and ctr.y < 0.010 and 1.622 < ctr.z < 1.705:
            for l in f.loops:
                if l[uv_lay].uv.x < 0.48:
                    l[uv_lay].uv.x += 0.50

    skin_faces = [f for f in bm_hd.faces if f.material_index == 0]
    skin_edges = list({e for f in skin_faces for e in f.edges})
    skin_verts = list({v for f in skin_faces for v in f.verts})
    res_cut = bmesh.ops.bisect_plane(
        bm_hd, geom=skin_faces + skin_edges + skin_verts,
        plane_co=(0.0, 0.0, 1.614), plane_no=(0.0, 0.0, 1.0), clear_inner=True,
    )
    cut_verts = [g for g in res_cut.get("geom_cut", []) if isinstance(g, bmesh.types.BMVert) and g.is_valid]
    if cut_verts:
        bmesh.ops.remove_doubles(bm_hd, verts=cut_verts, dist=0.0008)
    loose_h = [v for v in bm_hd.verts if not v.link_faces]
    if loose_h:
        bmesh.ops.delete(bm_hd, geom=loose_h, context="VERTS")
    bm_hd.verts.index_update()
    valid_cut_vs = [v for v in cut_verts if v.is_valid]
    head_neck_verts = {v.index for v in valid_cut_vs}
    head_neck_pts = [v.co.copy() for v in valid_cut_vs]
    hx_ctr = sum(p.x for p in head_neck_pts) / max(1, len(head_neck_pts))
    hy_ctr = sum(p.y for p in head_neck_pts) / max(1, len(head_neck_pts))
    hz_min = 1.614
    head_neck_rx = max((abs(p.x - hx_ctr) for p in head_neck_pts), default=0.0421)
    bm_hd.to_mesh(head.data)
    bm_hd.free()
    # Bake pure head UVs BEFORE joining Sukuna_Body_Skin so right-cheek scar coordinates never collide!
    bake_head_pos(head, os.path.join(TEX_DIR, "toji_head_pos.npy"), size=2048)

    vg_bh = head.vertex_groups.new(name="_Tmp_BridgeHead")
    if head_neck_verts:
        vg_bh.add(list(head_neck_verts), 1.0, "REPLACE")

    # Keep a temporary full-jacket weight donor copy of Toji_Uniform ONLY for waist sash weights!
    uni = bpy.data.objects["Toji_Uniform"]
    wt_donor = uni.copy()
    wt_donor.data = uni.data.copy()
    wt_donor.name = "_Tmp_WeightDonor"
    bpy.context.scene.collection.objects.link(wt_donor)

    # 4. Separate & widen Trousers (comp 1 in Toji_Uniform extends 0.082..1.168; keep crisp waist at 1.078 & baggy legs!)
    bm_u = bmesh.new()
    bm_u.from_mesh(uni.data)
    vis = set()
    comps = []
    for f in bm_u.faces:
        if f.index in vis:
            continue
        st = [f]
        comp = []
        vis.add(f.index)
        while st:
            cur = st.pop()
            comp.append(cur)
            for v in cur.verts:
                for nf in v.link_faces:
                    if nf.index not in vis:
                        vis.add(nf.index)
                        st.append(nf)
        comps.append(comp)
    del_faces = []
    for comp in comps:
        pts = [v.co for f in comp for v in f.verts]
        if max(p.z for p in pts) > 1.30 or max(abs(p.x) for p in pts) > 0.35:
            del_faces.extend(comp)
    if del_faces:
        bmesh.ops.delete(bm_u, geom=del_faces, context="FACES")
    loose = [v for v in bm_u.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm_u, geom=loose, context="VERTS")

    # Flat-slice trousers top cleanly at z = 1.062 so waist edge sits 100% hidden behind Toji_Sash (1.012..1.088)!
    bmesh.ops.bisect_plane(
        bm_u, geom=list(bm_u.faces) + list(bm_u.edges) + list(bm_u.verts),
        plane_co=(0.0, 0.0, 1.062), plane_no=(0.0, 0.0, 1.0), clear_outer=True,
    )
    loose2 = [v for v in bm_u.verts if not v.link_faces]
    if loose2:
        bmesh.ops.delete(bm_u, geom=loose2, context="VERTS")

    for v in bm_u.verts:
        p = v.co
        if 0.135 < p.z < 0.94:
            t_bag = math.sin(min(1.0, (p.z - 0.135) / 0.805) * math.pi)
            t_low = max(0.0, min(1.0, (0.72 - p.z) / 0.50))
            cx_leg = 0.118 if p.x >= 0 else -0.118
            cy_leg = 0.045
            bag_scale = 1.0 + 0.21 * t_bag + 0.11 * t_low
            p.x = cx_leg + (p.x - cx_leg) * bag_scale
            p.y = cy_leg + (p.y - cy_leg) * (1.0 + 0.22 * t_bag + 0.09 * t_low)
        elif p.z >= 0.94:
            p.x *= 0.94
            p.y = 0.045 + (p.y - 0.045) * 0.92

    bmesh.ops.recalc_face_normals(bm_u, faces=bm_u.faces)
    bm_u.to_mesh(uni.data)
    bm_u.free()
    uni.name = "Toji_Pants"
    for p in uni.data.polygons:
        p.use_smooth = True

    # 5. Append Sukuna's Muscular Body Mesh, Align to Toji_Armature, Buff +12%, Subsurf(1), and Bridge to Toji_Head!
    suk_blend = r"D:\Animations\jjk_game\blender\sukuna\Sukuna_Master_Anim.blend"
    with bpy.data.libraries.load(suk_blend, link=False) as (df, dt):
        dt.objects = ["Sukuna_Body_Skin", "Sukuna_Armature"]
    suk_body = [o for o in bpy.data.objects if o.name.startswith("Sukuna_Body_Skin")][-1]
    suk_arm = [o for o in bpy.data.objects if o.name.startswith("Sukuna_Armature")][-1]
    suk_body.name = "Toji_Body_Sukuna"
    _link_to_toji_col(suk_body, arm)

    # Linear-Blend Bone Re-Rest Transform: maps Sukuna's exact rig pose & limb lengths onto Toji_Armature 1:1!
    b_mats = {}
    for bname in {g.name for g in suk_body.vertex_groups}:
        sb = suk_arm.data.bones.get(bname)
        tb = arm.data.bones.get(bname)
        if not sb or not tb:
            continue
        s_len = max(1e-4, (sb.tail_local - sb.head_local).length)
        t_len = max(1e-4, (tb.tail_local - tb.head_local).length)
        ratio = max(0.85, min(1.22, t_len / s_len))
        m_scale = Matrix.Diagonal((1.0, ratio, 1.0, 1.0))
        b_mats[bname] = arm.matrix_world @ tb.matrix_local @ m_scale @ (suk_arm.matrix_world @ sb.matrix_local).inverted()

    vgi = {g.index: g.name for g in suk_body.vertex_groups}
    for v in suk_body.data.vertices:
        p = suk_body.matrix_world @ v.co
        acc = Vector((0.0, 0.0, 0.0))
        wsum = 0.0
        for ge in v.groups:
            bn = vgi.get(ge.group)
            if bn in b_mats and ge.weight > 0.0:
                acc += (b_mats[bn] @ p) * ge.weight
                wsum += ge.weight
        if wsum > 1e-5:
            v.co = acc / wsum
    suk_body.data.update()
    bpy.data.objects.remove(suk_arm, do_unlink=True)
    suk_body.modifiers.clear()
    suk_body.modifiers.new("Armature", "ARMATURE").object = arm

    # Identify Torso vs Left Arm vs Right Arm components, remove inner/neck/waist flat N-gon caps!
    bm_sk = bmesh.new()
    bm_sk.from_mesh(suk_body.data)
    cap_faces = [
        f for f in bm_sk.faces
        if (len(f.verts) >= 20 and f.calc_center_median().z > 1.50)  # Top neck cap (open loop for bridge!)
        or (len(f.verts) >= 20 and f.calc_center_median().z < 1.18)  # Bottom waist cap (tucked cleanly into pants)
        or (len(f.verts) >= 16 and abs(f.calc_center_median().x) < 0.16 and 1.35 < f.calc_center_median().z < 1.56)  # Inner arm sockets
    ]
    if cap_faces:
        bmesh.ops.delete(bm_sk, geom=cap_faces, context="FACES")
        loose_s = [v for v in bm_sk.verts if not v.link_faces]
        if loose_s:
            bmesh.ops.delete(bm_sk, geom=loose_s, context="VERTS")

    # Separate components cleanly in bmesh to treat Torso & Left/Right Arms anatomically!
    vis_s = set()
    sk_comps = []
    for f in bm_sk.faces:
        if f.index in vis_s:
            continue
        st = [f]
        comp = []
        vis_s.add(f.index)
        while st:
            cur = st.pop()
            comp.append(cur)
            for v in cur.verts:
                for nf in v.link_faces:
                    if nf.index not in vis_s:
                        vis_s.add(nf.index)
                        st.append(nf)
        sk_comps.append(comp)
    torso_verts = set()
    larm_verts = set()
    rarm_verts = set()
    for comp in sk_comps:
        vs = {v for f in comp for v in f.verts}
        max_x = max(abs(v.co.x) for v in vs)
        mean_x = sum(v.co.x for v in vs) / len(vs)
        if max_x < 0.28:
            torso_verts.update(vs)
        elif mean_x > 0:
            larm_verts.update(vs)
        else:
            rarm_verts.update(vs)

    # Requirement 2: Buff Toji's shoulders, chest & biceps by ~12%, widen waist to match Toji_Pants, align top neck loop & wrist cuffs!
    top_neck_vs = {v for e in bm_sk.edges if e.is_boundary and all(ov in torso_verts and ov.co.z > 1.54 for ov in e.verts) for v in e.verts}
    if top_neck_vs:
        cur_nx = sum(v.co.x for v in top_neck_vs) / len(top_neck_vs)
        cur_ny = sum(v.co.y for v in top_neck_vs) / len(top_neck_vs)
        cur_nrx = max((abs(v.co.x - cur_nx) for v in top_neck_vs), default=0.048)
    else:
        cur_nx, cur_ny, cur_nrx = 0.0, 0.065, 0.048

    for v in torso_verts:
        p = v.co
        if p.z < 1.575 and v not in top_neck_vs:
            up_w = max(0.0, min(1.0, (p.z - 1.15) / 0.22))
            neck_fade = max(0.0, min(1.0, (1.575 - p.z) / 0.045))
            buff = 0.13 * up_w * neck_fade
            p.x *= (1.0 + buff)
            p.y = 0.056 + (p.y - 0.056) * (1.0 + buff * 0.92)
        if p.z < 1.25:
            wt = max(0.0, min(1.0, (1.25 - p.z) / 0.13))
            p.z -= 0.088 * (wt ** 1.1)
            p.x *= (1.0 + 0.44 * wt)
            p.y = 0.050 + (p.y - 0.050) * (1.0 + 0.38 * wt)
        if v in top_neck_vs:
            rad_s = head_neck_rx / max(1e-4, cur_nrx)
            p.x = hx_ctr + (p.x - cur_nx) * rad_s
            p.y = hy_ctr + (p.y - cur_ny) * rad_s
            p.z = hz_min - 0.016

    # Expand Left & Right Upper Arms/Biceps radially by +12% while sealing forearm wrists cleanly INSIDE Toji_Hands!
    wrist_hand_blend = []
    for arm_vs, u_name, l_name, h_name in [
        (larm_verts, "LeftUpperArm", "LeftLowerArm", "LeftHand"),
        (rarm_verts, "RightUpperArm", "RightLowerArm", "RightHand"),
    ]:
        p_sh = arm.data.bones[u_name].head_local.copy()
        p_el = arm.data.bones[u_name].tail_local.copy()
        p_wr = arm.data.bones[l_name].tail_local.copy()
        p_hd = arm.data.bones[h_name].head_local.copy()
        u_dir = (p_el - p_sh).normalized()
        u_len = max(1e-4, (p_el - p_sh).length)
        l_dir = (p_wr - p_el).normalized()
        l_len = max(1e-4, (p_wr - p_el).length)
        for v in arm_vs:
            p = v.co
            t_u = (p - p_sh).dot(u_dir) / u_len
            t_l = (p - p_el).dot(l_dir) / l_len
            if t_u <= 1.0:
                c_pt = p_sh + u_dir * max(0.0, t_u) * u_len
                buff_a = 0.12 * max(0.0, 1.0 - max(0.0, t_u - 0.55) / 0.65)
            else:
                c_pt = p_el + l_dir * min(1.0, t_l) * l_len
                buff_a = 0.07 * max(0.0, 1.0 - max(0.0, t_l) / 0.72)
            radial = p - c_pt
            p_new = c_pt + radial * (1.0 + buff_a)
            if t_l >= 0.80:
                wt_w = max(0.0, min(1.0, (t_l - 0.80) / 0.20))
                c_wr = p_wr.lerp(p_hd + l_dir * 0.020, wt_w)
                rad_vec = (p_new - c_pt)
                if rad_vec.length > 1e-5:
                    target_r = rad_vec.length * (1.0 - wt_w) + 0.0295 * wt_w
                    rad_vec = rad_vec.normalized() * target_r
                p_new = c_wr + rad_vec
                wrist_hand_blend.append((v.index, l_name, h_name, wt_w))
            v.co = p_new

    bm_sk.verts.index_update()
    bmesh.ops.recalc_face_normals(bm_sk, faces=bm_sk.faces)
    bm_sk.to_mesh(suk_body.data)
    bm_sk.free()

    # Taper Toji_Hands' loose flared wrist rim snugly onto 0.029m radius so forearm meets hand seamlessly with ZERO cuff gap!
    hands_obj = bpy.data.objects["Toji_Hands"]
    bm_hnd = bmesh.new()
    bm_hnd.from_mesh(hands_obj.data)
    for l_name, h_name in [("LeftLowerArm", "LeftHand"), ("RightLowerArm", "RightHand")]:
        p_wr = arm.data.bones[l_name].tail_local.copy()
        p_hd = arm.data.bones[h_name].head_local.copy()
        h_dir = (p_hd - arm.data.bones[l_name].head_local).normalized()
        for hv in bm_hnd.verts:
            d_along = (hv.co - p_hd).dot(h_dir)
            if -0.045 < d_along < 0.014 and (hv.co - p_hd).length < 0.055:
                c_ax = p_hd + h_dir * d_along
                rv = hv.co - c_ax
                t_rim = max(0.0, min(1.0, (0.014 - d_along) / 0.026))
                if rv.length > 0.0250:
                    target_hr = rv.length * (1.0 - t_rim) + 0.0250 * t_rim
                    hv.co = c_ax + rv.normalized() * target_hr
    bm_hnd.to_mesh(hands_obj.data)
    bm_hnd.free()

    # Bind distal wrist lip smoothly into Hand bone so flexing wrist never exposes hollow cuff gap!
    for vi, l_nm, h_nm, wt_w in wrist_hand_blend:
        if l_nm in suk_body.vertex_groups and h_nm in suk_body.vertex_groups:
            suk_body.vertex_groups[l_nm].add([vi], max(0.0, 1.0 - wt_w * 0.85), "REPLACE")
            suk_body.vertex_groups[h_nm].add([vi], min(1.0, wt_w * 0.85), "REPLACE")

    # Subdivide buffed Sukuna muscular body cleanly BEFORE Armature modifier (zero modifier-order warning!)
    suk_body.modifiers.clear()
    sub_sk = suk_body.modifiers.new("Subsurf", "SUBSURF")
    sub_sk.levels = 1
    sub_sk.render_levels = 1
    sub_sk.boundary_smooth = "PRESERVE_CORNERS"
    bpy.context.view_layer.objects.active = suk_body
    bpy.ops.object.modifier_apply(modifier=sub_sk.name)
    for p in suk_body.data.polygons:
        p.use_smooth = True
    _smart_uv(suk_body)

    # 6. Clone-Wrap Tight Compression Shirt directly from buffed Sukuna muscular body (+3mm outward along normals + hem rim!)
    shirt_obj = suk_body.copy()
    shirt_obj.data = suk_body.data.copy()
    shirt_obj.name = "Toji_Compression_Shirt"
    shirt_obj.data.name = "Toji_Compression_Shirt_Mesh"
    shirt_obj.modifiers.clear()
    _link_to_toji_col(shirt_obj, arm)

    bm_sh = bmesh.new()
    bm_sh.from_mesh(shirt_obj.data)
    vis_sh = set()
    sh_comps = []
    for f in bm_sh.faces:
        if f.index in vis_sh:
            continue
        st = [f]
        comp = []
        vis_sh.add(f.index)
        while st:
            cur = st.pop()
            comp.append(cur)
            for v in cur.verts:
                for nf in v.link_faces:
                    if nf.index not in vis_sh:
                        vis_sh.add(nf.index)
                        st.append(nf)
        sh_comps.append(comp)

    l_sh = arm.data.bones["LeftUpperArm"].head_local.copy()
    l_el = arm.data.bones["LeftUpperArm"].tail_local.copy()
    l_dir = (l_el - l_sh).normalized()
    l_len = max(1e-4, (l_el - l_sh).length)
    r_sh = arm.data.bones["RightUpperArm"].head_local.copy()
    r_el = arm.data.bones["RightUpperArm"].tail_local.copy()
    r_dir = (r_el - r_sh).normalized()
    r_len = max(1e-4, (r_el - r_sh).length)

    for comp in sh_comps:
        c_verts = list({v for f in comp for v in f.verts if f.is_valid})
        c_edges = list({e for f in comp for e in f.edges if f.is_valid})
        max_x = max(abs(v.co.x) for v in c_verts)
        mean_x = sum(v.co.x for v in c_verts) / len(c_verts)
        if max_x < 0.28:
            # Slice torso crewneck cleanly along smooth slightly-dipped athletic collarbone base!
            bmesh.ops.bisect_plane(
                bm_sh, geom=comp + c_edges + c_verts,
                plane_co=(0.0, 0.056, 1.564), plane_no=(0.0, -0.14, 0.990), clear_outer=True,
            )
        else:
            # Slice short sleeves cleanly at mid-bicep (0.45) AND keep full upper shoulder deltoid dome covering collarbone crease!
            p_sh, a_dir, a_len = (l_sh, l_dir, l_len) if mean_x > 0 else (r_sh, r_dir, r_len)
            bmesh.ops.bisect_plane(
                bm_sh, geom=comp + c_edges + c_verts,
                plane_co=tuple(p_sh + a_dir * (0.45 * a_len)), plane_no=tuple(a_dir), clear_outer=True,
            )
            # Trim ONLY deep inner-chest sleeve cap verts buried inside center chest (|x| < 0.132)
            in_chest = [f for f in list(bm_sh.faces) if f.is_valid and (f in comp) and abs(f.calc_center_median().x) < 0.132]
            if in_chest:
                bmesh.ops.delete(bm_sh, geom=in_chest, context="FACES")

    loose_sh = [v for v in bm_sh.verts if not v.link_faces]
    if loose_sh:
        bmesh.ops.delete(bm_sh, geom=loose_sh, context="VERTS")

    bmesh.ops.recalc_face_normals(bm_sh, faces=bm_sh.faces)
    bm_sh.normal_update()
    bm_sh.verts.index_update()
    orig_normals = {v: v.normal.copy() for v in bm_sh.verts}
    for v in bm_sh.verts:
        extra = 0.0008 if abs(v.co.x) > 0.12 else 0.0
        v.co += orig_normals[v] * (0.0030 + extra)
    bm_sh.to_mesh(shirt_obj.data)
    bm_sh.free()

    sol_sh = shirt_obj.modifiers.new("Solidify", "SOLIDIFY")
    sol_sh.thickness = 0.0022
    sol_sh.offset = 1.0
    sol_sh.use_rim = True
    bpy.context.view_layer.objects.active = shirt_obj
    bpy.ops.object.modifier_apply(modifier=sol_sh.name)
    shirt_obj.modifiers.new("Armature", "ARMATURE").object = arm
    for p in shirt_obj.data.polygons:
        p.use_smooth = True
    _smart_uv(shirt_obj)

    # 6b. Bridge/Weld suk_body top neck edge loop (STRICTLY |x| < 0.085, z > 1.575!) DIRECTLY to Toji_Head neck loop!
    bm_sk2 = bmesh.new()
    bm_sk2.from_mesh(suk_body.data)
    bm_sk2.verts.ensure_lookup_table()
    bm_sk2.edges.ensure_lookup_table()
    sk_neck_verts = {
        v.index
        for e in bm_sk2.edges
        if e.is_boundary and all(abs(ov.co.x) < 0.085 and ov.co.z > 1.575 for ov in e.verts)
        for v in e.verts
    }
    bm_sk2.free()
    vg_bb = suk_body.vertex_groups.new(name="_Tmp_BridgeBody")
    if sk_neck_verts:
        vg_bb.add(list(sk_neck_verts), 1.0, "REPLACE")

    placeholder_skin = bpy.data.materials.get("Mat_Toji_Skin") or bpy.data.materials.new("Mat_Toji_Skin")
    head.data.materials.append(placeholder_skin)  # Slot 6
    suk_body.data.materials.clear()
    suk_body.data.materials.append(placeholder_skin)
    for p in suk_body.data.polygons:
        p.material_index = 0

    bpy.ops.object.select_all(action="DESELECT")
    head.select_set(True)
    suk_body.select_set(True)
    bpy.context.view_layer.objects.active = head
    bpy.ops.object.join()

    bm_hb = bmesh.new()
    bm_hb.from_mesh(head.data)
    dvert_lay = bm_hb.verts.layers.deform.active
    vg_bh_idx = head.vertex_groups["_Tmp_BridgeHead"].index
    vg_bb_idx = head.vertex_groups["_Tmp_BridgeBody"].index
    bh_set = {v for v in bm_hb.verts if dvert_lay and vg_bh_idx in v[dvert_lay] and v[dvert_lay][vg_bh_idx] > 0.5}
    bb_set = {v for v in bm_hb.verts if dvert_lay and vg_bb_idx in v[dvert_lay] and v[dvert_lay][vg_bb_idx] > 0.5}
    bridge_edges = [
        e for e in bm_hb.edges
        if e.is_boundary and ((e.verts[0] in bh_set and e.verts[1] in bh_set) or (e.verts[0] in bb_set and e.verts[1] in bb_set))
    ]
    if bridge_edges:
        res_br = bmesh.ops.bridge_loops(bm_hb, edges=bridge_edges)
        br_faces = res_br.get("faces", [])
        for bf in br_faces:
            bf.material_index = 6
            bf.smooth = True
        smooth_ring = set(bh_set) | set(bb_set)
        for _ in range(3):
            bmesh.ops.smooth_vert(bm_hb, verts=list(smooth_ring), factor=0.62, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    body_and_bridge_faces = [f for f in bm_hb.faces if f.material_index == 6]
    bm_hb.normal_update()
    for f in body_and_bridge_faces:
        c = f.calc_center_median()
        if abs(c.x) < 0.22:
            out_dir = Vector((c.x - hx_ctr, c.y - hy_ctr, (c.z - 1.38) * 0.22 if c.z > 1.45 and c.z < 1.57 else 0.0))
        else:
            sx = 1.0 if c.x > 0 else -1.0
            p_s = arm.data.bones["LeftUpperArm" if sx > 0 else "RightUpperArm"].head_local
            p_w = arm.data.bones["LeftHand" if sx > 0 else "RightHand"].head_local
            ad = (p_w - p_s).normalized()
            proj = p_s + ad * max(0.0, (c - p_s).dot(ad))
            out_dir = c - proj
        if out_dir.length > 1e-4 and f.normal.dot(out_dir) < 0:
            f.normal_flip()
    bm_hb.normal_update()
    bm_hb.to_mesh(head.data)
    bm_hb.free()
    for tmp_vg in ("_Tmp_BridgeHead", "_Tmp_BridgeBody"):
        if tmp_vg in head.vertex_groups:
            head.vertex_groups.remove(head.vertex_groups[tmp_vg])
    body_obj = head

    # 7. Crisp Dark Cloth Waist Sash hugging BOTH trouser waistband & compression shirt waist + left hip knot tails!
    bm_sa = bmesh.new()
    sash_rings = []
    for k in range(8):
        t = k / 7.0
        zc = 1.012 + t * 0.076  # 1.012..1.088 covers shirt-to-trousers seam completely with ZERO white gaps!
        ring = []
        for i in range(44):
            a = 2.0 * math.pi * i / 44
            probe = Vector((math.cos(a) * 0.22, 0.045 + math.sin(a) * 0.16, zc))
            candidates = []
            for msh in (uni, shirt_obj):
                h, loc, nrm, _ = msh.closest_point_on_mesh(probe)
                if h and nrm.length > 1e-4:
                    candidates.append((math.hypot(loc.x, loc.y - 0.045), loc, nrm))
            if candidates:
                _, loc, nrm = max(candidates, key=lambda item: item[0])
                pt = loc + nrm.normalized() * (0.0085 + 0.0028 * math.sin(t * math.pi))
            else:
                pt = probe
            pt.z = zc
            ring.append(pt)
        sash_rings.append(ring)
    _loft_rings(bm_sa, sash_rings, cap_start=False, cap_end=False)

    # Compact cloth knot + two tailored tails draping cleanly along LEFT HIP side (+X)!
    for off_z, len_z, sx_off, y_off in [(1.028, 0.22, 0.155, -0.012), (1.024, 0.16, 0.150, 0.024)]:
        t_rings = []
        for k in range(7):
            u = k / 6.0
            probe_t = Vector((sx_off + 0.04, y_off, off_z - u * len_z))
            hit_p, loc_p, nrm_p, _ = uni.closest_point_on_mesh(probe_t)
            base_p = (loc_p + nrm_p.normalized() * 0.011) if (hit_p and nrm_p.length > 1e-4) else Vector((sx_off, y_off, off_z - u * len_z))
            w_r = 0.022 * (1.0 - 0.28 * u)
            t_rings.append(_limb_ellipse(base_p, Vector((1, 0, 0)), Vector((0, 1, 0)), w_r, 0.0045, segs=12))
        _loft_rings(bm_sa, t_rings, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm_sa, faces=bm_sa.faces)
    sa_mesh = bpy.data.meshes.new("Toji_Sash_Mesh")
    bm_sa.to_mesh(sa_mesh)
    bm_sa.free()
    sash_obj = bpy.data.objects.new("Toji_Sash", sa_mesh)
    _link_to_toji_col(sash_obj, arm)
    sub_sa = sash_obj.modifiers.new("Subsurf", "SUBSURF")
    sub_sa.levels = 1
    sub_sa.render_levels = 1
    bpy.context.view_layer.objects.active = sash_obj
    bpy.ops.object.modifier_apply(modifier="Subsurf")
    sol_sa = sash_obj.modifiers.new("Solidify", "SOLIDIFY")
    sol_sa.thickness = 0.0024
    sol_sa.offset = 1.0
    bpy.ops.object.modifier_apply(modifier=sol_sa.name)
    for p in sash_obj.data.polygons:
        p.use_smooth = True
    _smart_uv(sash_obj)

    # 8. Transfer Sash weights directly from Toji_Pants waistband (so Sash tracks hip crouches identically!)
    sash_obj.vertex_groups.clear()
    for og in uni.vertex_groups:
        sash_obj.vertex_groups.new(name=og.name)
    dt = sash_obj.modifiers.new("TransferWts", "DATA_TRANSFER")
    dt.object = uni
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    bpy.context.view_layer.objects.active = sash_obj
    bpy.ops.object.modifier_apply(modifier=dt.name)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    sash_obj.modifiers.clear()
    sash_obj.modifiers.new("Armature", "ARMATURE").object = arm

    bpy.data.objects.remove(wt_donor, do_unlink=True)
    return head, hair, uni, body_obj, shirt_obj, sash_obj


def step3_inverted_spear(arm):
    """Model high-detail hard-surface Inverted Spear of Heaven inside RightHand curled fist grip, parented to RightHand bone."""
    # Exact palm-pocket center inside +X curled fingers: RightHand local (0.004, 0.064, 0.0), shaft along RightHand local -Z!
    rh_bone = arm.data.bones["RightHand"]
    rh_mat = arm.matrix_world @ rh_bone.matrix_local
    fwd_ax = (rh_mat.to_3x3() @ Vector((0.0, 0.0, -1.0))).normalized()   # Out toward thumb/index forward edge!
    side_ax = (rh_mat.to_3x3() @ Vector((0.0, 1.0, 0.0))).normalized()   # Flat face direction across palm
    thick_ax = fwd_ax.cross(side_ax).normalized()
    side_ax = thick_ax.cross(fwd_ax).normalized()
    grip_c = (rh_mat @ Vector((0.004, 0.064, 0.0)))

    def wpt(f, s, t):
        return grip_c + fwd_ax * f + side_ax * s + thick_ax * t

    # 1. Crimson Cord-Wrapped Cylindrical Hilt + Pommel Ring
    bm_h = bmesh.new()
    h_rings = []
    for f, r in [(-0.072, 0.0132), (-0.045, 0.0124), (0.0, 0.0128), (0.036, 0.0138)]:
        h_rings.append(_limb_ellipse(wpt(f, 0, 0), side_ax, thick_ax, r, r * 0.90, segs=18))
    _loft_rings(bm_h, h_rings, cap_start=True, cap_end=True)
    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    hm = bpy.data.meshes.new("Toji_Spear_Hilt_Mesh")
    bm_h.to_mesh(hm)
    bm_h.free()
    hilt_obj = bpy.data.objects.new("Toji_Spear_Hilt", hm)
    _link_to_toji_col(hilt_obj, arm)
    for p in hilt_obj.data.polygons:
        p.use_smooth = True
    _smart_uv(hilt_obj)

    # 2. Ornate Gold/Brass Circular Handguard + Pommel Ring
    bm_g = bmesh.new()
    guard_r = []
    for f, rx, rt in [(0.036, 0.015, 0.014), (0.044, 0.035, 0.022), (0.053, 0.037, 0.023), (0.060, 0.020, 0.013)]:
        guard_r.append(_limb_ellipse(wpt(f, 0, 0), side_ax, thick_ax, rx, rt, segs=24))
    _loft_rings(bm_g, guard_r, cap_start=True, cap_end=True)

    # Pommel cap & chain ring at hilt base
    pom_r = [
        _limb_ellipse(wpt(-0.072, 0, 0), side_ax, thick_ax, 0.015, 0.013, segs=16),
        _limb_ellipse(wpt(-0.086, 0, 0), side_ax, thick_ax, 0.012, 0.010, segs=16),
    ]
    _loft_rings(bm_g, pom_r, cap_start=True, cap_end=True)
    ring_c = wpt(-0.098, 0, 0)
    torus_pts = []
    for k in range(18):
        a = 2.0 * math.pi * k / 18
        p0 = ring_c + fwd_ax * (math.cos(a) * 0.015) + side_ax * (math.sin(a) * 0.015)
        inw = (p0 - ring_c).normalized()
        torus_pts.append(_limb_ellipse(p0, inw, thick_ax, 0.0040, 0.0040, segs=10))
    _loft_rings(bm_g, torus_pts, cap_start=False, cap_end=False)
    bmesh.ops.bridge_loops(bm_g, edges=[e for e in bm_g.edges if e.is_boundary])
    bmesh.ops.recalc_face_normals(bm_g, faces=bm_g.faces)
    gm = bpy.data.meshes.new("Toji_Spear_Guard_Mesh")
    bm_g.to_mesh(gm)
    bm_g.free()
    guard_obj = bpy.data.objects.new("Toji_Spear_Guard", gm)
    _link_to_toji_col(guard_obj, arm)
    bev_g = guard_obj.modifiers.new("Bevel", "BEVEL")
    bev_g.width = 0.0012
    bev_g.segments = 2
    bpy.context.view_layer.objects.active = guard_obj
    bpy.ops.object.modifier_apply(modifier=bev_g.name)
    for p in guard_obj.data.polygons:
        p.use_smooth = True
    _smart_uv(guard_obj)

    # 3. Sharp Double-Pronged Jitte Silver/Steel Blade + Central Fuller Groove + Bevel & Weighted Normal
    bm_b = bmesh.new()
    main_specs = [
        (0.060, -0.004, 0.022, 0.0075),
        (0.165, -0.006, 0.028, 0.0085),
        (0.300, -0.005, 0.024, 0.0068),
        (0.405, -0.003, 0.009, 0.0032),
        (0.442, -0.002, 0.001, 0.0008),
    ]
    mb_r = []
    for f, s_off, hw, ht in main_specs:
        mb_r.append([
            wpt(f, s_off + hw, 0.0),
            wpt(f, s_off + hw * 0.25, ht),
            wpt(f, s_off, ht * 0.58),
            wpt(f, s_off - hw * 0.25, ht),
            wpt(f, s_off - hw, 0.0),
            wpt(f, s_off - hw * 0.25, -ht),
            wpt(f, s_off, -ht * 0.58),
            wpt(f, s_off + hw * 0.25, -ht),
        ])
    _loft_rings(bm_b, mb_r, cap_start=True, cap_end=True)

    prong_specs = [
        (0.060,  0.020, 0.009, 0.0055),
        (0.115,  0.048, 0.013, 0.0062),
        (0.200,  0.052, 0.011, 0.0052),
        (0.275,  0.038, 0.005, 0.0028),
        (0.302,  0.032, 0.001, 0.0008),
    ]
    pr_r = []
    for f, s_off, hw, ht in prong_specs:
        pr_r.append([
            wpt(f, s_off + hw, 0.0),
            wpt(f, s_off, ht),
            wpt(f, s_off - hw, 0.0),
            wpt(f, s_off, -ht),
        ])
    _loft_rings(bm_b, pr_r, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    bm_d = bpy.data.meshes.new("Toji_Inverted_Spear_Mesh")
    bm_b.to_mesh(bm_d)
    bm_b.free()
    blade_obj = bpy.data.objects.new("Toji_Inverted_Spear", bm_d)
    _link_to_toji_col(blade_obj, arm)
    for p in blade_obj.data.polygons:
        p.use_smooth = True
    bev = blade_obj.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.0008
    bev.segments = 2
    bpy.context.view_layer.objects.active = blade_obj
    bpy.ops.object.modifier_apply(modifier=bev.name)
    wn = blade_obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    wn.keep_sharp = True
    bpy.ops.object.modifier_apply(modifier=wn.name)
    _smart_uv(blade_obj)

    for obj in (blade_obj, guard_obj, hilt_obj):
        obj.vertex_groups.clear()
        obj.vertex_groups.new(name="RightHand").add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
        obj.modifiers.clear()
        obj.modifiers.new("Armature", "ARMATURE").object = arm

    return blade_obj, guard_obj, hilt_obj


def step4_inventory_curse(arm, shirt_obj):
    """Sculpt smooth organic Bezier-guided Inventory Curse worm snugly coiled over left shoulder & upper chest."""
    ctrl_pts = [
        (Vector((0.056, -0.095, 1.385)), 0.036),   # Bulbous rounded head resting on front-left chest
        (Vector((0.098, -0.075, 1.448)), 0.035),   # Smooth neck transition over left collarbone
        (Vector((0.142,  0.005, 1.515)), 0.036),   # Left trapezius / shoulder arch (proud clear of deltoid)
        (Vector((0.132,  0.115, 1.505)), 0.037),   # Upper back left (proud clear of shoulder blade!)
        (Vector((0.060,  0.175, 1.430)), 0.037),   # Diagonal across upper shoulder blades
        (Vector((-0.025, 0.175, 1.335)), 0.036),   # Mid spine
        (Vector((-0.115, 0.150, 1.245)), 0.033),   # Right lower back
        (Vector((-0.170, 0.075, 1.182)), 0.029),   # Right lateral ribcage
        (Vector((-0.148, -0.025, 1.142)), 0.023),  # Front-right waist wrap clear of spear!
        (Vector((-0.078, -0.082, 1.118)), 0.011),  # Clean tapered resting worm tail tip!
    ]

    bpy.ops.curve.primitive_bezier_curve_add(location=(0, 0, 0))
    curv_obj = bpy.context.active_object
    curv_data = curv_obj.data
    spl = curv_data.splines[0]
    spl.bezier_points.add(len(ctrl_pts) - 2)
    for bp, (pt, _r) in zip(spl.bezier_points, ctrl_pts):
        bp.co = pt
        bp.handle_left_type = "AUTO"
        bp.handle_right_type = "AUTO"
    bpy.context.view_layer.update()

    bpy.ops.object.convert(target="MESH")
    curve_mesh_obj = bpy.context.active_object
    spine_pts = [v.co.copy() for v in curve_mesh_obj.data.vertices]
    bpy.data.objects.remove(curve_mesh_obj, do_unlink=True)

    n_sp = len(spine_pts)
    surf_pts = []
    for i, sp in enumerate(spine_pts):
        u = i / max(1, n_sp - 1)
        rf = u * (len(ctrl_pts) - 1)
        i0 = min(len(ctrl_pts) - 2, int(rf))
        f = rf - i0
        r_base = ctrl_pts[i0][1] * (1.0 - f) + ctrl_pts[i0 + 1][1] * f

        hit, loc, nrm, _ = shirt_obj.closest_point_on_mesh(sp)
        if hit and nrm.length > 1e-4:
            sp = loc + nrm.normalized() * (r_base * 0.88)
        fold = 1.0 + 0.022 * math.sin(u * math.pi * 16.0)
        if i == 0:
            fold *= 0.90
        elif i == 1:
            fold *= 1.02
        surf_pts.append([sp, r_base * fold])

    # Laplacian smooth projected spine path (5 passes) so Worm arches silky-smooth over shoulder seam without clipping!
    for _ in range(5):
        smoothed = [surf_pts[0][0].copy()]
        for i in range(1, len(surf_pts) - 1):
            smoothed.append(surf_pts[i - 1][0] * 0.25 + surf_pts[i][0] * 0.50 + surf_pts[i + 1][0] * 0.25)
        smoothed.append(surf_pts[-1][0].copy())
        for i, p_sm in enumerate(smoothed):
            hit, loc, nrm, _ = shirt_obj.closest_point_on_mesh(p_sm)
            if hit and (p_sm - loc).dot(nrm) < surf_pts[i][1] * 0.85:
                p_sm = loc + nrm.normalized() * (surf_pts[i][1] * 0.86)
            surf_pts[i][0] = p_sm
    surf_pts = [(p, r) for p, r in surf_pts]

    bm_w = bmesh.new()
    w_rings = []
    for i, (pt, rad) in enumerate(surf_pts):
        tan = (surf_pts[i + 1][0] - pt).normalized() if i < len(surf_pts) - 1 else (pt - surf_pts[i - 1][0]).normalized()
        ref = Vector((0, 0, 1)) if abs(tan.z) < 0.85 else Vector((1, 0, 0))
        ax_a = tan.cross(ref).normalized()
        ax_b = tan.cross(ax_a).normalized()
        w_rings.append(_limb_ellipse(pt, ax_a, ax_b, rad * 1.03, rad * 0.92, segs=22))
    _loft_rings(bm_w, w_rings, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm_w, faces=bm_w.faces)
    wm = bpy.data.meshes.new("Toji_Inventory_Worm_Mesh")
    bm_w.to_mesh(wm)
    bm_w.free()
    worm_obj = bpy.data.objects.new("Toji_Inventory_Worm", wm)
    _link_to_toji_col(worm_obj, arm)
    sub_w = worm_obj.modifiers.new("Subsurf", "SUBSURF")
    sub_w.levels = 1
    sub_w.render_levels = 1
    bpy.context.view_layer.objects.active = worm_obj
    bpy.ops.object.modifier_apply(modifier="Subsurf")
    for p in worm_obj.data.polygons:
        p.use_smooth = True
    _smart_uv(worm_obj)

    # Shiny black oval eyes on bulbous front-left head
    eye_bm = bmesh.new()
    eye_base = surf_pts[1][0] + Vector((0.0, -0.024, 0.008))
    for ex in (-0.014, 0.014):
        ec = eye_base + Vector((ex, -0.008, 0.006))
        bmesh.ops.create_icosphere(
            eye_bm, subdivisions=2, radius=1.0,
            matrix=Matrix.Translation(ec) @ Matrix.Diagonal((0.0060, 0.0055, 0.0074, 1.0)),
        )
    bmesh.ops.recalc_face_normals(eye_bm, faces=eye_bm.faces)
    em = bpy.data.meshes.new("Toji_Worm_Eyes_Mesh")
    eye_bm.to_mesh(em)
    eye_bm.free()
    worm_eyes = bpy.data.objects.new("Toji_Worm_Eyes", em)
    _link_to_toji_col(worm_eyes, arm)
    for p in worm_eyes.data.polygons:
        p.use_smooth = True

    # Skin cleanly via DATA_TRANSFER from Toji_Compression_Shirt
    for w_ob in (worm_obj, worm_eyes):
        w_ob.vertex_groups.clear()
        for og in shirt_obj.vertex_groups:
            w_ob.vertex_groups.new(name=og.name)
        dt = w_ob.modifiers.new("TransferWts", "DATA_TRANSFER")
        dt.object = shirt_obj
        dt.use_vert_data = True
        dt.data_types_verts = {"VGROUP_WEIGHTS"}
        dt.vert_mapping = "POLYINTERP_NEAREST"
        bpy.context.view_layer.objects.active = w_ob
        bpy.ops.object.modifier_apply(modifier=dt.name)
        for arm_vg in ("LeftUpperArm", "LeftLowerArm", "RightUpperArm", "RightLowerArm"):
            if arm_vg in w_ob.vertex_groups:
                w_ob.vertex_groups.remove(w_ob.vertex_groups[arm_vg])
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
        w_ob.modifiers.clear()
        w_ob.modifiers.new("Armature", "ARMATURE").object = arm

    return worm_obj, worm_eyes


def step5_assign_shaders(head, hair, hands, pants, body, shirt, sash, shoes, spear_objs, worm_objs):
    import subprocess
    subprocess.run(["python", os.path.join(HERE, "build_toji_kitbash_textures.py"), "scar"], check=True)

    # Matching Gojo Principled BSDF lighting / specular response 1:1
    mat_head_skin = load_pbr_mat(
        "Mat_Toji_HeadSkin",
        alb_path=os.path.join(TEX_DIR, "toji_head_skin_albedo.png"),
        nrm_path=os.path.join(TEX_DIR, "toji_head_skin_normal.png"),
        rgh_path=os.path.join(GOJO_TEX, "face_skin_roughness.png"),
        spec=0.26, sss=0.10, nrm_str=0.80,
    )
    mat_body_skin = load_pbr_mat(
        "Mat_Toji_Skin",
        alb_path=os.path.join(TEX_DIR, "toji_body_skin_albedo.png"),
        nrm_path=os.path.join(TEX_DIR, "toji_body_skin_normal.png"),
        rgh_val=0.52, spec=0.26, sss=0.10, nrm_str=0.60,
    )
    mat_eyes = load_pbr_mat(
        "Mat_Toji_Eyes",
        alb_path=os.path.join(TEX_DIR, "toji_eyes_albedo.png"),
        rgh_val=0.08, spec=0.68, coat=0.25,
    )
    mat_hair = load_pbr_mat(
        "Mat_Toji_Hair",
        alb_path=os.path.join(TEX_DIR, "toji_hair_albedo.png"),
        nrm_path=os.path.join(GOJO_TEX, "hair_normal.png"),
        rgh_path=os.path.join(GOJO_TEX, "hair_roughness.png"),
        rgh_val=0.48, spec=0.35, aniso=0.35, sheen=0.10, nrm_str=0.80,
    )
    mat_brows = load_pbr_mat("Mat_Toji_Brows", flat_col=(0.022, 0.024, 0.032, 1.0), rgh_val=0.60, spec=0.22)
    mat_lashes = load_pbr_mat("Mat_Toji_Lashes", flat_col=(0.018, 0.018, 0.024, 1.0), rgh_val=0.58, spec=0.22)
    mat_cap = load_pbr_mat("Mat_Toji_UnderHairCap", flat_col=(0.018, 0.020, 0.026, 1.0), rgh_val=0.88, spec=0.08)
    mat_mouth = bpy.data.materials.get("Mat_Mouth_Inner")

    mat_shirt = load_pbr_mat(
        "Mat_Toji_Shirt",
        alb_path=os.path.join(TEX_DIR, "toji_shirt_albedo.png"),
        nrm_path=os.path.join(TEX_DIR, "toji_shirt_normal.png"),
        rgh_path=os.path.join(TEX_DIR, "toji_shirt_roughness.png"),
        spec=0.24, sheen=0.18, nrm_str=0.72,
    )
    mat_pants = load_pbr_mat(
        "Mat_Toji_Pants",
        alb_path=os.path.join(TEX_DIR, "toji_pants_albedo.png"),
        nrm_path=os.path.join(GOJO_TEX, "uniform_normal.png"),
        rgh_path=os.path.join(TEX_DIR, "toji_pants_roughness.png"),
        spec=0.18, sheen=0.14, nrm_str=0.82,
    )
    mat_sash = load_pbr_mat(
        "Mat_Toji_Sash",
        alb_path=os.path.join(TEX_DIR, "toji_sash_albedo.png"),
        nrm_path=os.path.join(TEX_DIR, "toji_sash_normal.png"),
        rgh_val=0.88, spec=0.14, sheen=0.20, nrm_str=0.82,
    )
    mat_shoes = load_pbr_mat(
        "Mat_Toji_Shoes",
        flat_col=(0.028, 0.030, 0.038, 1.0),
        nrm_path=os.path.join(GOJO_TEX, "shoes_normal.png"),
        rgh_path=os.path.join(GOJO_TEX, "shoes_roughness.png"),
        spec=0.38, nrm_str=0.65,
    )
    mat_spear_blade = load_pbr_mat(
        "Mat_Toji_SpearBlade",
        alb_path=os.path.join(TEX_DIR, "toji_spear_steel_albedo.png"),
        rgh_val=0.25, spec=0.65, metallic=0.90, coat=0.18,
    )
    mat_spear_guard = load_pbr_mat("Mat_Toji_SpearGuard", flat_col=(0.82, 0.64, 0.28, 1.0), rgh_val=0.26, spec=0.65, metallic=0.88)
    mat_spear_hilt = load_pbr_mat(
        "Mat_Toji_SpearHilt",
        alb_path=os.path.join(TEX_DIR, "toji_spear_hilt_albedo.png"),
        nrm_path=os.path.join(TEX_DIR, "toji_spear_hilt_normal.png"),
        rgh_val=0.78, spec=0.20, nrm_str=0.75,
    )
    mat_worm = load_pbr_mat(
        "Mat_Toji_Worm",
        alb_path=os.path.join(TEX_DIR, "toji_worm_albedo.png"),
        nrm_path=os.path.join(TEX_DIR, "toji_worm_normal.png"),
        rgh_path=os.path.join(TEX_DIR, "toji_worm_roughness.png"),
        spec=0.32, sss=0.22, coat=0.18, nrm_str=0.82,
    )
    mat_worm_eye = load_pbr_mat("Mat_Toji_WormEyes", flat_col=(0.015, 0.012, 0.018, 1.0), rgh_val=0.18, coat=0.6)

    # Preserve Gojo_Head material slot order: [Skin, Eyes, Lashes, Brows, Mouth, UnderHair_Cap], plus unified Sukuna body Skin at slot 6!
    head_mats = [mat_head_skin, mat_eyes, mat_lashes, mat_brows, mat_mouth or mat_head_skin, mat_cap, mat_body_skin]
    for i, m in enumerate(head_mats):
        if i < len(head.data.materials):
            head.data.materials[i] = m
        else:
            head.data.materials.append(m)

    hands.data.materials[0] = load_pbr_mat(
        "Mat_Toji_HandsSkin",
        alb_path=os.path.join(GOJO_TEX, "face_skin_albedo.png"),
        nrm_path=os.path.join(GOJO_TEX, "face_skin_normal.png"),
        rgh_path=os.path.join(GOJO_TEX, "face_skin_roughness.png"),
        spec=0.26, sss=0.10, nrm_str=0.75,
    )

    hair.data.materials.clear(); hair.data.materials.append(mat_hair)
    pants.data.materials.clear(); pants.data.materials.append(mat_pants)
    shirt.data.materials.clear(); shirt.data.materials.append(mat_shirt)
    sash.data.materials.clear(); sash.data.materials.append(mat_sash)
    shoes.data.materials.clear(); shoes.data.materials.append(mat_shoes)

    blade_obj, guard_obj, hilt_obj = spear_objs
    blade_obj.data.materials.clear(); blade_obj.data.materials.append(mat_spear_blade)
    guard_obj.data.materials.clear(); guard_obj.data.materials.append(mat_spear_guard)
    hilt_obj.data.materials.clear(); hilt_obj.data.materials.append(mat_spear_hilt)

    worm_obj, worm_eyes = worm_objs
    worm_obj.data.materials.clear(); worm_obj.data.materials.append(mat_worm)
    worm_eyes.data.materials.clear(); worm_eyes.data.materials.append(mat_worm_eye)


def step6_anim_export_and_render(arm):
    """Update Toji NLA clips with tight RightHand spear grip, export toji_game.glb, save Master.blend, and render studio QA views."""
    def reset_pose_bones():
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Matrix.Identity(3).to_quaternion()
            pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
            pb.location = Vector((0.0, 0.0, 0.0))

    def curl_chain(side, fname, dp, di, dd):
        for seg, deg in [("Proximal", dp), ("Intermediate", di), ("Distal", dd)]:
            pb = arm.pose.bones.get(f"{side}{fname}{seg}")
            if pb:
                pb.rotation_mode = "QUATERNION"
                # +deg around local +X curls ALL 5 fingers & thumb INWARD around the palm grip!
                pb.rotation_quaternion = Matrix.Rotation(math.radians(+deg), 3, "X").to_quaternion()

    def curl_spear_fist(side="Right"):
        curl_chain(side, "Thumb", 38, 28, 18)
        for fn, p in [("Index", (84, 96, 66)), ("Middle", (86, 98, 68)), ("Ring", (86, 96, 68)), ("Little", (84, 92, 65))]:
            curl_chain(side, fn, *p)

    # Create dedicated Zero_CE_Blitz action from Punch_Jab combat grip + add NLA tracks cleanly for GLB export!
    arm.data.pose_position = "POSE"
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    def bind_action(act):
        reset_pose_bones()
        arm.animation_data.action = act
        if hasattr(arm.animation_data, "action_slot") and getattr(act, "slots", None):
            arm.animation_data.action_slot = act.slots[0]

    def iter_action_fcurve_bags(act):
        if hasattr(act, "fcurves"):
            yield act.fcurves
        for layer in getattr(act, "layers", ()):
            for strip in getattr(layer, "strips", ()):
                for cb in getattr(strip, "channelbags", ()):
                    yield cb.fcurves

    # Remove old Right finger curves first & re-key tight +X spear fist across EVERY frame of every clip!
    right_finger_bones = {
        f"Right{fn}{seg}"
        for fn in ("Thumb", "Index", "Middle", "Ring", "Little")
        for seg in ("Proximal", "Intermediate", "Distal")
    }
    keep_acts = []
    arm.animation_data_create()
    arm.animation_data.use_nla = False
    for src_name in ("A_Pose_Rest", "Idle", "Walk", "Run", "Jump", "Punch_Jab", "Punch_Cross", "Kick_Roundhouse"):
        src_act = bpy.data.actions.get(src_name)
        if not src_act:
            continue
        act = src_act.copy()
        act.name = f"Toji_{src_name}"
        act.use_fake_user = True
        for sl in getattr(act, "slots", ()):
            sl.name_display = arm.name
        for bag in iter_action_fcurve_bags(act):
            for fc in list(bag):
                for rfb in right_finger_bones:
                    if f'["{rfb}"]' in fc.data_path:
                        bag.remove(fc)
                        break
        bind_action(act)
        f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))
        for fr in range(f0, f1 + 1):
            bpy.context.scene.frame_set(fr)
            curl_spear_fist("Right")
            for rfb in right_finger_bones:
                pb = arm.pose.bones.get(rfb)
                if pb:
                    pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)
        bpy.data.actions.remove(src_act)
        act.name = src_name
        keep_acts.append(act)

    # Also author crouched Zero_CE_Blitz showcase pose (clear out-swept spear arm, crouched assassin stance!)
    reset_pose_bones()
    act_blitz = bpy.data.actions.new("Zero_CE_Blitz")
    act_blitz.use_fake_user = True
    bind_action(act_blitz)
    arm.pose.bones["Hips"].location = Vector((0.0, -0.10, 0.0))
    for bname, rot_e in [
        ("Spine", (math.radians(16), 0, math.radians(-12))),
        ("Chest", (math.radians(16), math.radians(-16), math.radians(-8))),
        ("Head", (math.radians(-20), math.radians(14), math.radians(10))),
        ("LeftUpperLeg", (math.radians(-32), 0, math.radians(10))),
        ("LeftLowerLeg", (math.radians(48), 0, 0)),
        ("RightUpperLeg", (math.radians(22), 0, math.radians(-12))),
        ("RightLowerLeg", (math.radians(28), 0, 0)),
        ("RightUpperArm", (math.radians(16), math.radians(14), math.radians(-36))),
        ("RightLowerArm", (math.radians(-42), 0, math.radians(20))),
        ("RightHand", (math.radians(0), math.radians(-18), math.radians(-28))),
        ("LeftUpperArm", (math.radians(-26), math.radians(20), math.radians(-46))),
        ("LeftLowerArm", (math.radians(-60), 0, math.radians(22))),
    ]:
        pb = arm.pose.bones.get(bname)
        if pb:
            pb.rotation_quaternion = Euler(rot_e, "XYZ").to_quaternion()
    curl_spear_fist("Right")
    curl_spear_fist("Left")
    for fr in (1, 24):
        arm.pose.bones["Hips"].keyframe_insert(data_path="location", frame=fr)
        for pb in arm.pose.bones:
            pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)
    if getattr(act_blitz, "slots", None):
        act_blitz.slots[0].name_display = arm.name
        arm.animation_data.action_slot = act_blitz.slots[0]
    keep_acts.append(act_blitz)
    bpy.ops.object.mode_set(mode="OBJECT")

    while arm.animation_data.nla_tracks:
        arm.animation_data.nla_tracks.remove(arm.animation_data.nla_tracks[0])
    for a in keep_acts:
        tr = arm.animation_data.nla_tracks.new()
        tr.name = a.name
        st = tr.strips.new(a.name, 1, a)
        if hasattr(st, "action_slot") and getattr(a, "slots", None):
            st.action_slot = a.slots[0]

    rest_act = next((a for a in keep_acts if a.name == "A_Pose_Rest"), keep_acts[0])
    arm.animation_data.use_nla = True
    bind_action(rest_act)
    bpy.context.scene.frame_set(1)

    bpy.ops.outliner.orphans_purge(do_recursive=True)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=MASTER_BLEND)
    print(f"Saved updated Toji_Fushiguro_Master.blend -> {MASTER_BLEND}")

    # Export Toji visible collection to GLB (with NLA tracks enabled)
    toji_col = bpy.data.collections.get("Toji_Fushiguro")
    toji_meshes = [o for o in toji_col.objects if o.type == "MESH"] if toji_col else []
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for m in toji_meshes:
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
    print(f"Exported Toji Kitbash GLB -> {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    # Render crisp studio QA views: disable NLA evaluation during pose renders so zero bleed occurs!
    arm.animation_data.use_nla = False
    scene = bpy.context.scene
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 1250
    scene.view_settings.view_transform = "AgX"
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.34, 0.35, 0.40, 1.0)
        bg.inputs[1].default_value = 1.08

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

    l1 = add_area("QA_Key", (2.0, -2.9, 2.3), (0, 0.04, 1.0), 340, 2.2, (1.0, 0.97, 0.94))
    l2 = add_area("QA_Fill", (-2.3, -2.4, 1.5), (0, 0.04, 1.0), 170, 3.0, (0.88, 0.93, 1.0))
    l3 = add_area("QA_Rim", (-0.5, 2.6, 2.3), (0, 0.04, 1.15), 260, 1.6, (0.86, 0.80, 1.0))

    cd = bpy.data.cameras.new("QA_Cam")
    cam = bpy.data.objects.new("QA_Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam

    jab_act = next((a for a in keep_acts if a.name == "Punch_Jab"), rest_act)
    arm.data.pose_position = "POSE"
    bind_action(jab_act)
    bpy.context.scene.frame_set(10)
    bpy.context.view_layer.update()
    rh_jab_pos = (arm.matrix_world @ arm.pose.bones["RightHand"].matrix @ Vector((0.004, 0.064, 0.0)))
    shots = [
        ("toji_v2_01_threeq_front", "REST", rest_act, 1, (-2.55, -3.35, 1.15), (0.0, 0.04, 0.98), 75),
        ("toji_v2_02_front", "REST", rest_act, 1, (0.0, -4.35, 1.0), (0.0, 0.04, 0.98), 75),
        ("toji_v2_03_back", "REST", rest_act, 1, (0.0, 4.35, 1.0), (0.0, 0.04, 0.98), 75),
        ("toji_v2_04_face_scar_hair", "REST", rest_act, 1, (-0.18, -0.78, 1.72), (0.0, 0.02, 1.69), 86),
        ("toji_v2_05_spear_in_hand", "POSE", jab_act, 10, (rh_jab_pos.x - 0.36, rh_jab_pos.y - 0.50, rh_jab_pos.z + 0.14), tuple(rh_jab_pos), 78),
        ("toji_v2_06_blitz_pose", "POSE", act_blitz, 1, (-1.85, -2.35, 1.35), (0.0, 0.0, 1.02), 68),
    ]
    for nm, pmode, act, fr, loc, tgt, lens in shots:
        arm.data.pose_position = pmode
        bind_action(act)
        scene.frame_set(fr)
        bpy.context.view_layer.update()
        cd.lens = lens
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(RENDER_DIR, f"{nm}.png")
        bpy.ops.render.render(write_still=True)

    for obj in (fl, l1, l2, l3, cam):
        bpy.data.objects.remove(obj, do_unlink=True)
    arm.data.pose_position = "POSE"
    arm.animation_data.use_nla = True
    bind_action(rest_act)
    bpy.context.scene.frame_set(1)


def main():
    bpy.ops.wm.open_mainfile(filepath=MASTER_BLEND)
    setup_cycles_gpu()
    arm = bpy.data.objects["Toji_Armature"]
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    head, hair, pants, body, shirt, sash = step2_strip_and_reshape(arm)
    spear_objs = step3_inverted_spear(arm)
    worm_objs = step4_inventory_curse(arm, shirt)

    hands = bpy.data.objects["Toji_Hands"]
    shoes = bpy.data.objects["Toji_Shoes"]
    step5_assign_shaders(head, hair, hands, pants, body, shirt, sash, shoes, spear_objs, worm_objs)
    step6_anim_export_and_render(arm)
    print("ALL TOJI KITBASH STEPS 2-6 COMPLETE!")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
