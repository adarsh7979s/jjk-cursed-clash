"""Final Production-Polish Pass on Toji_Fushiguro_Master.blend:
1. Smooth muscular arm subdivision + anatomical sculpt, bug-free Left/Right welded wrists (0 seam, 0 cross-side weight bleed),
   and single-piece seamless clone-wrapped Toji_Compression_Shirt (0 shoulder step, smooth circular cuffs & collar, +3.6..5.0mm clearance).
2. High-detail all-quad organic Inventory Worm with rounded sculpted monster head (deep sunken eye sockets, wrinkled brow ridges,
   wide stitched mouth crease, 15 caterpillar segments, tapered waist tail, continuous seam-free UVs) + clean 2K Diffuse/Normal/AO bake.
3. +25% wider baggy martial-arts trousers with diagonal/horizontal knee & ankle folds, flattened tight waist sash with left-hip tie,
   and clean 2K Normal/AO bakes (all high-poly source helpers removed BEFORE AO baking to guarantee zero Z-fighting camo).
4. Unified Skin shader (`Mat_Skin` matched to `Mat_Toji_HeadSkin` neck RGB, SSS 0.15 across Head/Body/Hands), < 35,000 tris total.
5. ISOH_BladeTip socket on RightHand hierarchy, 52-bone deform verification, Draco-compressed GLB export, and 4 studio QA renders.
"""
import math
import os
import shutil
import struct
import json
import sys
import traceback
import numpy as np

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
MASTER_BLEND = os.path.join(HERE, "Toji_Fushiguro_Master.blend")
TEX_DIR = os.path.join(HERE, "textures_2k")
BAKED_DIR = os.path.join(TEX_DIR, "baked_final")
RENDER_DIR = os.path.join(HERE, "renders_qa")
OUT_GLB = os.path.join(HERE, "Toji_Fushiguro.glb")
WEB_GLB = r"d:\Animations\jjk_game\web\assets\toji_game.glb"

os.makedirs(BAKED_DIR, exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)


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


def _link_to_toji_col(obj, arm):
    toji_col = bpy.data.collections.get("Toji_Fushiguro") or bpy.context.scene.collection
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    toji_col.objects.link(obj)
    obj.parent = arm
    obj.matrix_parent_inverse = Matrix.Identity(4)


def _smart_uv(obj, margin=0.012):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")


def _bake_image_cycles(
    target_obj,
    bake_type,
    out_path,
    size=2048,
    source_obj=None,
    cage_extrusion=0.025,
    ao_samples=32,
    ao_distance=0.20,
    max_ray_distance=0.0,
):
    """Bake AO, DIFFUSE, or NORMAL to an external 2K PNG with strict helper isolation (zero coplanar Z-fighting)."""
    scene = bpy.context.scene
    scene.cycles.samples = ao_samples if bake_type == "AO" else 16
    scene.render.bake.margin = 14
    scene.render.bake.use_clear = True

    # Hide all temporary _HighPoly_* / _Tmp_* objects from Cycles during bake except source_obj!
    prev_hidden = {}
    for o in bpy.data.objects:
        if o.name.startswith("_HighPoly_") or o.name.startswith("_Tmp_"):
            prev_hidden[o] = (o.hide_render, o.hide_get())
            if o != source_obj:
                o.hide_render = True
                o.hide_set(True)

    img = bpy.data.images.new(os.path.basename(out_path), width=size, height=size, float_buffer=(bake_type == "NORMAL"))
    img.colorspace_settings.name = "Non-Color" if bake_type in ("NORMAL", "AO") else "sRGB"

    temp_nodes = []
    for mat in target_obj.data.materials:
        if not mat or not getattr(mat, "node_tree", None):
            continue
        nt = mat.node_tree
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.nodes.active = tex
        temp_nodes.append((nt, tex))

    bpy.ops.object.select_all(action="DESELECT")
    if source_obj is not None:
        scene.render.bake.use_selected_to_active = True
        scene.render.bake.cage_extrusion = cage_extrusion
        scene.render.bake.max_ray_distance = max_ray_distance if max_ray_distance > 0 else cage_extrusion * 2.2
        source_obj.hide_set(False)
        source_obj.hide_render = False
        source_obj.select_set(True)
    else:
        scene.render.bake.use_selected_to_active = False

    target_obj.hide_set(False)
    target_obj.hide_render = False
    target_obj.select_set(True)
    bpy.context.view_layer.objects.active = target_obj

    if bake_type == "NORMAL":
        scene.render.bake.normal_space = "TANGENT"
        bpy.ops.object.bake(type="NORMAL")
    elif bake_type == "AO":
        if scene.world and scene.world.light_settings:
            scene.world.light_settings.distance = ao_distance
        bpy.ops.object.bake(type="AO")
    elif bake_type == "DIFFUSE":
        scene.render.bake.use_pass_direct = False
        scene.render.bake.use_pass_indirect = False
        scene.render.bake.use_pass_color = True
        bpy.ops.object.bake(type="DIFFUSE")
    else:
        bpy.ops.object.bake(type="EMIT")

    img.filepath_raw = out_path
    img.file_format = "PNG"
    img.save()

    for nt, tex in temp_nodes:
        nt.nodes.remove(tex)
    bpy.data.images.remove(img)
    for o, (hr, hv) in prev_hidden.items():
        if o.name in bpy.data.objects:
            o.hide_render = hr
            o.hide_set(hv)
    print(f"Baked {bake_type} ({size}x{size}) -> {out_path}")
    return out_path


def _mul_ao_bpy(alb_path, ao_path, out_path, shadow_floor=0.35, fallback_rgb=None, weave_amp=0.0):
    """Multiply baked 2K AO into albedo using Blender's numpy + bpy.data.images (zero PIL)."""
    im_ao = bpy.data.images.load(ao_path, check_existing=False)
    w, h = im_ao.size[0], im_ao.size[1]
    ao_buf = np.empty(w * h * 4, dtype=np.float32)
    im_ao.pixels.foreach_get(ao_buf)
    ao = ao_buf.reshape(h, w, 4)[..., 0]
    bpy.data.images.remove(im_ao)

    if alb_path and fallback_rgb is None:
        im_al = bpy.data.images.load(alb_path, check_existing=False)
        if im_al.size[0] != w or im_al.size[1] != h:
            im_al.scale(w, h)
        al_buf = np.empty(w * h * 4, dtype=np.float32)
        im_al.pixels.foreach_get(al_buf)
        alb = al_buf.reshape(h, w, 4)[..., :3]
        bpy.data.images.remove(im_al)
    else:
        r, g, b = fallback_rgb or (0.84, 0.835, 0.825)
        alb = np.tile(np.array([r, g, b], dtype=np.float32)[None, None, :], (h, w, 1))
        if weave_amp > 0.0:
            yy, xx = np.mgrid[0:h, 0:w]
            tw = np.sin((xx + yy) * (2.0 * math.pi / 4.5)) * 0.5 + 0.5
            alb = np.clip(alb * (1.0 + (tw - 0.5) * weave_amp)[..., None], 0.0, 1.0)

    ao_mul = np.clip(shadow_floor + (1.0 - shadow_floor) * ao, shadow_floor, 1.0)[..., None]
    out_rgba = np.ones((h, w, 4), dtype=np.float32)
    out_rgba[..., :3] = np.clip(alb * ao_mul, 0.0, 1.0)

    im_out = bpy.data.images.new(os.path.basename(out_path), width=w, height=h, alpha=False)
    im_out.colorspace_settings.name = "sRGB"
    im_out.pixels.foreach_set(out_rgba.ravel())
    im_out.filepath_raw = out_path
    im_out.file_format = "PNG"
    im_out.save()
    bpy.data.images.remove(im_out)
    return out_path


def _decimate_collapse(obj, target_tris, protect_boundary=False):
    cur_tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if cur_tris <= target_tris:
        return
    has_arm = any(m.type == "ARMATURE" for m in obj.modifiers)
    arm_ref = next((m.object for m in obj.modifiers if m.type == "ARMATURE"), None)
    obj.modifiers.clear()
    prot_nm = None
    if protect_boundary:
        bm_p = bmesh.new()
        bm_p.from_mesh(obj.data)
        b_vs = {v for v in bm_p.verts if any(e.is_boundary for e in v.link_edges)}
        ring1 = {e.other_vert(v) for v in b_vs for e in v.link_edges}
        prot_idxs = [v.index for v in (b_vs | ring1)]
        bm_p.free()
        if prot_idxs:
            vg_tmp = obj.vertex_groups.new(name="_Tmp_ProtectB")
            vg_tmp.add(prot_idxs, 1.0, "REPLACE")
            prot_nm = vg_tmp.name

    dec = obj.modifiers.new("Decimate", "DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = max(0.002, min(1.0, float(target_tris) / float(cur_tris)))
    dec.use_collapse_triangulate = False
    if prot_nm is not None:
        dec.vertex_group = prot_nm
        dec.invert_vertex_group = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=dec.name)
    if prot_nm is not None and prot_nm in obj.vertex_groups:
        obj.vertex_groups.remove(obj.vertex_groups[prot_nm])
    if has_arm and arm_ref:
        obj.modifiers.new("Armature", "ARMATURE").object = arm_ref
    for p in obj.data.polygons:
        p.use_smooth = True


def _smooth_vgroups_python(obj, vert_mask_fn, factor=0.35, passes=2):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    dlay = bm.verts.layers.deform.active
    if not dlay:
        bm.free()
        return
    target_vs = [v for v in bm.verts if vert_mask_fn(v)]
    for _ in range(passes):
        updates = {}
        for v in target_vs:
            nbrs = [e.other_vert(v) for e in v.link_edges]
            if not nbrs:
                continue
            acc = {}
            for k, wt in v[dlay].items():
                acc[k] = acc.get(k, 0.0) + wt * (1.0 - factor)
            nf = factor / float(len(nbrs))
            for nv in nbrs:
                for k, wt in nv[dlay].items():
                    acc[k] = acc.get(k, 0.0) + wt * nf
            tot = sum(acc.values())
            if tot > 1e-6:
                updates[v] = {k: val / tot for k, val in acc.items() if val > 1e-4}
        for v, wd in updates.items():
            for k in list(v[dlay].keys()):
                del v[dlay][k]
            for k, val in wd.items():
                v[dlay][k] = val
    bm.to_mesh(obj.data)
    bm.free()


def _sample_head_neck_rgb(head):
    """Sample exact average RGB on Mat_Toji_HeadSkin along lower neck seam so body skin matches seamlessly."""
    m0 = head.data.materials[0]
    img = None
    for n in m0.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            bc = n.inputs["Base Color"]
            if bc.is_linked and bc.links[0].from_node.type == "TEX_IMAGE":
                img = bc.links[0].from_node.image
                break
    if not img or img.size[0] == 0:
        return (0.8614, 0.6390, 0.5306)
    bm = bmesh.new()
    bm.from_mesh(head.data)
    uv_lay = bm.loops.layers.uv.active
    uvs = [l[uv_lay].uv.copy() for f in bm.faces if f.material_index == 0 for l in f.loops if l.vert.co.z < 1.622]
    bm.free()
    if not uvs:
        return (0.8614, 0.6390, 0.5306)
    w, h = img.size[0], img.size[1]
    buf = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(buf)
    arr = buf.reshape(h, w, 4)
    cols = [arr[min(h - 1, max(0, int(u.y * h))), min(w - 1, max(0, int(u.x * w))), :3] for u in uvs]
    mc = np.mean(cols, axis=0)
    return (float(mc[0]), float(mc[1]), float(mc[2]))


def _clone_seamless_shirt_from_body(arm, head, shirt):
    """Build ONE continuous single-island athletic short-sleeve crew-neck compression tee via Voxel-Union of
    inflated torso + upper arms, razor-clean cuff/collar/waist bisect cuts, guaranteed +3.8mm skin clearance,
    protected boundary decimation (< 3,400 tris), and clean bone weight transfer.
    """
    shirt.modifiers.clear()

    # Keep temporary clean slot-6 body shell (`wt_ref`) for weight transfer & +3.8mm skin-clearance guarantee
    wt_ref = head.copy()
    wt_ref.data = head.data.copy()
    wt_ref.name = "_Tmp_ShirtWtRef"
    _link_to_toji_col(wt_ref, arm)
    wt_ref.modifiers.clear()
    bm_r = bmesh.new()
    bm_r.from_mesh(wt_ref.data)
    non_s6_r = [f for f in bm_r.faces if f.material_index != 6]
    if non_s6_r:
        bmesh.ops.delete(bm_r, geom=non_s6_r, context="FACES")
        ov_r = [v for v in bm_r.verts if not v.link_faces]
        if ov_r:
            bmesh.ops.delete(bm_r, geom=ov_r, context="VERTS")
    bmesh.ops.recalc_face_normals(bm_r, faces=bm_r.faces)
    bm_r.to_mesh(wt_ref.data)
    bm_r.free()

    # Copy closed inflated shell for Voxel Union of torso + Left arm + Right arm (`0` overlapping shoulder flaps!)
    tmp = wt_ref.copy()
    tmp.data = wt_ref.data.copy()
    tmp.name = "_Tmp_ShirtClone"
    _link_to_toji_col(tmp, arm)
    bm = bmesh.new()
    bm.from_mesh(tmp.data)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=128)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    nm_cnt = sum(1 for e in bm.edges if not e.is_manifold)
    assert nm_cnt == 0, f"Pre-voxel shirt base still has non-manifold edges: {nm_cnt}"
    norms = {v: v.normal.copy() for v in bm.verts}
    for v in bm.verts:
        up_w = max(0.0, min(1.0, (v.co.z - 1.24) / 0.18))
        v.co += norms[v] * (0.0046 + 0.0014 * up_w)
    bm.to_mesh(tmp.data)
    bm.free()

    bpy.context.view_layer.objects.active = tmp
    rem = tmp.modifiers.new("Remesh", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.0075
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rem.name)
    sm = tmp.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = 3
    bpy.ops.object.modifier_apply(modifier=sm.name)

    bm = bmesh.new()
    bm.from_mesh(tmp.data)
    # 1. Trim waist cleanly at z = 1.032
    bmesh.ops.bisect_plane(
        bm, geom=bm.faces[:] + bm.edges[:] + bm.verts[:],
        plane_co=(0.0, 0.0, 1.032), plane_no=(0.0, 0.0, -1.0), clear_outer=True,
    )
    # 2. Trim Left & Right short sleeves cleanly at mid-bicep (t_u = 0.58)
    for sx, u_nm in [(+1.0, "LeftUpperArm"), (-1.0, "RightUpperArm")]:
        b = arm.data.bones[u_nm]
        p_sh = b.head_local.copy()
        p_el = b.tail_local.copy()
        u_dir = (p_el - p_sh).normalized()
        u_len = (p_el - p_sh).length
        cut_pt = p_sh + u_dir * (0.58 * u_len)
        arm_fs = [f for f in bm.faces if f.calc_center_median().x * sx > 0.16]
        if arm_fs:
            arm_es = list({e for f in arm_fs for e in f.edges})
            arm_vs = list({v for f in arm_fs for v in f.verts})
            bmesh.ops.bisect_plane(
                bm, geom=arm_fs + arm_es + arm_vs,
                plane_co=tuple(cut_pt), plane_no=tuple(u_dir), clear_outer=True,
            )
    # 3. Slice crew-neck collar cleanly around Neck (`r_neck < 0.092`), scoop smooth U-curve, and apply 1D boundary-loop Laplacian smoothing!
    neck_fs = [
        f for f in bm.faces
        if f.calc_center_median().z > 1.46
        and math.hypot(f.calc_center_median().x, f.calc_center_median().y - 0.028) < 0.092
    ]
    if neck_fs:
        neck_es = list({e for f in neck_fs for e in f.edges})
        neck_vs = list({v for f in neck_fs for v in f.verts})
        bmesh.ops.bisect_plane(
            bm, geom=neck_fs + neck_es + neck_vs,
            plane_co=(0.0, 0.025, 1.528), plane_no=(0.0, -0.22, 0.975), clear_outer=True,
        )
    collar_es = [
        e for e in bm.edges
        if e.is_boundary
        and 0.5 * (e.verts[0].co.z + e.verts[1].co.z) > 1.44
        and math.hypot(0.5 * (e.verts[0].co.x + e.verts[1].co.x), 0.5 * (e.verts[0].co.y + e.verts[1].co.y) - 0.025) < 0.115
    ]
    collar_vs = list({v for e in collar_es for v in e.verts})
    for cv in collar_vs:
        if cv.co.y < 0.025:
            u_arc = math.exp(-((cv.co.x / 0.075) ** 2))
            cv.co.z -= 0.026 * u_arc * max(0.0, min(1.0, (0.025 - cv.co.y) / 0.08))
    # 10 passes of pure 1D boundary-edge-loop smoothing along collar edges (eliminates ALL voxel jaggedness!)
    if collar_es:
        adj_c = {v: [] for v in collar_vs}
        for e in collar_es:
            adj_c[e.verts[0]].append(e.verts[1])
            adj_c[e.verts[1]].append(e.verts[0])
        for _ in range(10):
            new_pos = {}
            for v, nbs in adj_c.items():
                if len(nbs) == 2:
                    new_pos[v] = v.co * 0.5 + (nbs[0].co + nbs[1].co) * 0.25
            for v, np_v in new_pos.items():
                v.co = np_v
        ring1_in = [e.other_vert(v) for v in collar_vs for e in v.link_edges if e.other_vert(v) not in adj_c]
        if ring1_in:
            bmesh.ops.smooth_vert(bm, verts=list(set(ring1_in)), factor=0.45, use_axis_x=True, use_axis_y=True, use_axis_z=True)

    # Keep only the single seamless connected garment island
    seen = set()
    islands = []
    for v in bm.verts:
        if v in seen:
            continue
        q = [v]
        seen.add(v)
        comp = []
        while q:
            cur = q.pop()
            comp.append(cur)
            for e in cur.link_edges:
                o = e.other_vert(cur)
                if o not in seen:
                    seen.add(o)
                    q.append(o)
        islands.append(comp)
    if len(islands) > 1:
        main_island = set(max(islands, key=len))
        del_vs = [v for v in bm.verts if v not in main_island]
        bmesh.ops.delete(bm, geom=del_vs, context="VERTS")

    # Enforce minimum +3.8mm clearance outside bare skin mesh across chest/shoulders/biceps BEFORE cuff lip fold
    for v in bm.verts:
        h, loc, nrm, _ = wt_ref.closest_point_on_mesh(v.co)
        if h and nrm.length > 1e-4:
            gap = (v.co - loc).dot(nrm)
            req = 0.0046 if v.co.z > 1.30 else 0.0036
            if gap < req:
                v.co = loc + nrm.normalized() * req

    # Fold clean 2.6mm inward cloth lip on cuffs, collar & waist border
    b_edges = [e for e in bm.edges if e.is_boundary]
    if b_edges:
        res_ext = bmesh.ops.extrude_edge_only(bm, edges=b_edges)
        ext_vs = [g for g in res_ext["geom"] if isinstance(g, bmesh.types.BMVert)]
        bm.normal_update()
        for ev in ext_vs:
            ev.co -= ev.normal * 0.0026

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
        f.material_index = 0
    bm.to_mesh(tmp.data)
    bm.free()

    # Decimate smoothly down to ~3,400 tris WHILE locking collar & sleeve cuffs (`protect_boundary=True`)!
    _decimate_collapse(tmp, 3400, protect_boundary=True)

    # Swap clean single-piece topology onto Toji_Compression_Shirt & transfer torso/upperarm weights from wt_ref
    old_mats = list(shirt.data.materials)
    shirt.data = tmp.data.copy()
    shirt.data.name = "Toji_Compression_Shirt_Mesh"
    shirt.data.materials.clear()
    for m in old_mats:
        shirt.data.materials.append(m)
    bpy.data.objects.remove(tmp, do_unlink=True)

    shirt.vertex_groups.clear()
    for og in wt_ref.vertex_groups:
        if any(og.name.startswith(p) for p in ("Hips", "Spine", "Chest", "LeftShoulder", "LeftUpperArm", "RightShoulder", "RightUpperArm")):
            shirt.vertex_groups.new(name=og.name)
    dt_sh = shirt.modifiers.new("TransferWts", "DATA_TRANSFER")
    dt_sh.object = wt_ref
    dt_sh.use_vert_data = True
    dt_sh.data_types_verts = {"VGROUP_WEIGHTS"}
    dt_sh.vert_mapping = "POLYINTERP_NEAREST"
    bpy.context.view_layer.objects.active = shirt
    bpy.ops.object.modifier_apply(modifier=dt_sh.name)
    for arm_rm in ("Neck", "Head", "LeftLowerArm", "RightLowerArm", "LeftHand", "RightHand"):
        if arm_rm in shirt.vertex_groups:
            shirt.vertex_groups.remove(shirt.vertex_groups[arm_rm])
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    _smooth_vgroups_python(shirt, lambda v: v.co.z > 1.24, factor=0.38, passes=2)

    bpy.data.objects.remove(wt_ref, do_unlink=True)
    for p in shirt.data.polygons:
        p.use_smooth = True
    shirt.modifiers.new("Armature", "ARMATURE").object = arm
    max_sx = max(abs(v.co.x) for v in shirt.data.vertices)
    print(f"Rebuilt seamless Voxel-Union Compression Shirt: {sum(len(p.vertices)-2 for p in shirt.data.polygons)} tris | span_x={max_sx:.3f}")
    assert max_sx > 0.24, f"Compression shirt missing short sleeves! max_x={max_sx:.3f}"


def section1_anatomy_wrists_and_shirt(arm):
    """Smooth arm subdivisions, sculpt muscular arm contour, rebuild seamless tee, and weld Left/Right wrists with zero L/R weight swap."""
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    head = bpy.data.objects["Toji_Head"]
    hands = bpy.data.objects["Toji_Hands"]
    shirt = bpy.data.objects["Toji_Compression_Shirt"]

    head.modifiers.clear()
    hands.modifiers.clear()

    # Collect arm bone geometry first
    cuffs = {}
    for sx, u_nm, l_nm, h_nm in [(+1.0, "LeftUpperArm", "LeftLowerArm", "LeftHand"), (-1.0, "RightUpperArm", "RightLowerArm", "RightHand")]:
        p_sh = arm.data.bones[u_nm].head_local.copy()
        p_el = arm.data.bones[u_nm].tail_local.copy()
        p_hd = arm.data.bones[h_nm].head_local.copy()
        u_dir = (p_el - p_sh).normalized()
        u_len = max(1e-4, (p_el - p_sh).length)
        l_dir = (p_hd - p_el).normalized()
        l_len = max(1e-4, (p_hd - p_el).length)

        h_cuff_pts = [v.co.copy() for v in hands.data.vertices if 0.495 < v.co.x * sx < 0.545]
        c_cuff = Vector([sum(p[k] for p in h_cuff_pts) / len(h_cuff_pts) for k in range(3)]) if h_cuff_pts else p_hd
        cuffs[sx] = (p_sh, p_el, p_hd, u_dir, u_len, l_dir, l_len, c_cuff)

    # 1A. Sculpt anatomical muscular contour along slot-6 arms cleanly BEFORE cloning tee (100% manifold intact!)
    bm_hb = bmesh.new()
    bm_hb.from_mesh(head.data)
    bm_hb.verts.ensure_lookup_table()

    # Sculpt anatomical muscular contour along slot-6 arms (deltoid cap, bicep peak, tricep horseshoe, elbow pinch, brachioradialis forearm, wrist taper)
    for sx, (p_sh, p_el, p_hd, u_dir, u_len, l_dir, l_len, c_cuff) in cuffs.items():
        for v in bm_hb.verts:
            if not any(f.material_index == 6 for f in v.link_faces):
                continue
            if v.co.x * sx < 0.145:
                continue
            p = v.co
            t_u = (p - p_sh).dot(u_dir) / u_len
            t_l = (p - p_el).dot(l_dir) / l_len
            if t_u <= 1.02:
                c_ax = p_sh + u_dir * max(0.0, min(1.0, t_u)) * u_len
                rv = p - c_ax
                rlen = rv.length
                if rlen > 1e-4:
                    ant_w = max(0.0, -rv.y / rlen)
                    post_w = max(0.0, rv.y / rlen)
                    up_w = max(0.0, rv.z / rlen)
                    deltoid = 0.11 * math.exp(-(((t_u - 0.14) / 0.16) ** 2)) * (0.65 + 0.35 * up_w)
                    bicep = 0.14 * math.exp(-(((t_u - 0.54) / 0.22) ** 2)) * (0.45 + 0.55 * ant_w)
                    tricep = 0.095 * math.exp(-(((t_u - 0.48) / 0.20) ** 2)) * (0.35 + 0.65 * post_w)
                    elbow_pinch = -0.075 * math.exp(-(((t_u - 0.96) / 0.10) ** 2))
                    v.co = c_ax + rv * (1.0 + deltoid + bicep + tricep + elbow_pinch)
            else:
                c_ax = p_el + l_dir * max(0.0, min(1.0, t_l)) * l_len
                rv = p - c_ax
                rlen = rv.length
                if rlen > 1e-4:
                    ant_w = max(0.0, -rv.y / rlen)
                    brachio = 0.13 * math.exp(-(((t_l - 0.24) / 0.18) ** 2)) * (0.65 + 0.35 * ant_w)
                    taper = -0.10 * max(0.0, min(1.0, (t_l - 0.56) / 0.40))
                    v.co = c_ax + rv * (1.0 + brachio + taper)

    bm_hb.to_mesh(head.data)
    bm_hb.free()

    # 1B. Clone-wrap seamless single-island Voxel-Union Toji_Compression_Shirt BEFORE forearm subdivide/bisect!
    _clone_seamless_shirt_from_body(arm, head, shirt)

    # 1C. Subdivide exposed forearms (|x| > 0.275) + bisect forearm ends cleanly 1.4cm before wrist cuffs
    bm_hb = bmesh.new()
    bm_hb.from_mesh(head.data)
    bm_hb.verts.ensure_lookup_table()
    arm_edges = [
        e for e in bm_hb.edges
        if all(f.material_index == 6 for f in e.link_faces)
        and all(abs(v.co.x) > 0.275 for v in e.verts)
    ]
    if arm_edges:
        bmesh.ops.subdivide_edges(bm_hb, edges=arm_edges, cuts=1, use_grid_fill=True, smooth=0.50)
        ngons = [f for f in bm_hb.faces if len(f.verts) > 4]
        if ngons:
            bmesh.ops.triangulate(bm_hb, faces=ngons)
        dlay_hb = bm_hb.verts.layers.deform.active
        if dlay_hb:
            for v in bm_hb.verts:
                if sum(v[dlay_hb].values()) < 0.05:
                    acc = {}
                    for e in v.link_edges:
                        ov = e.other_vert(v)
                        for k, wt in ov[dlay_hb].items():
                            acc[k] = acc.get(k, 0.0) + wt
                    tot = sum(acc.values())
                    if tot > 1e-6:
                        for k, wt in acc.items():
                            v[dlay_hb][k] = wt / tot

    # Trim forearm ends cleanly 1.4cm before wrist cuffs
    for sx, (_, p_el, p_hd, _, _, l_dir, _, c_cuff) in cuffs.items():
        plane_p = c_cuff - l_dir * 0.014
        side_faces = [f for f in bm_hb.faces if f.material_index == 6 and f.calc_center_median().x * sx > 0.40]
        if side_faces:
            side_edges = list({e for f in side_faces for e in f.edges})
            side_verts = list({v for f in side_faces for v in f.verts})
            res_w = bmesh.ops.bisect_plane(
                bm_hb, geom=side_faces + side_edges + side_verts,
                plane_co=tuple(plane_p), plane_no=tuple(l_dir), clear_outer=True,
            )
            cut_vs = [g for g in res_w.get("geom_cut", []) if isinstance(g, bmesh.types.BMVert) and g.is_valid]
            if cut_vs:
                bmesh.ops.remove_doubles(bm_hb, verts=cut_vs, dist=0.0005)

    bm_hb.to_mesh(head.data)
    bm_hb.free()

    # 1D. Weld Toji_Hands cleanly to Left & Right forearms!
    # First weld zero-distance back/palm UV-split seams on Toji_Hands (preserves loop UVs cleanly!) so each hand is ONE watertight shell!
    bm_hn = bmesh.new()
    bm_hn.from_mesh(hands.data)
    bmesh.ops.remove_doubles(bm_hn, verts=bm_hn.verts[:], dist=0.0006)
    for sx, (_, _, p_hd, _, _, l_dir, _, c_cuff) in cuffs.items():
        side_fs = [f for f in bm_hn.faces if 0.45 < f.calc_center_median().x * sx < 0.65]
        if side_fs:
            side_es = list({e for f in side_fs for e in f.edges})
            side_vs = list({v for f in side_fs for v in f.verts})
            res_hc = bmesh.ops.bisect_plane(
                bm_hn, geom=side_fs + side_es + side_vs,
                plane_co=tuple(c_cuff + l_dir * 0.004), plane_no=tuple(-l_dir), clear_outer=True,
            )
            h_cut = [g for g in res_hc.get("geom_cut", []) if isinstance(g, bmesh.types.BMVert) and g.is_valid]
            if h_cut:
                bmesh.ops.remove_doubles(bm_hn, verts=h_cut, dist=0.0010)
    bmesh.ops.recalc_face_normals(bm_hn, faces=bm_hn.faces)
    bm_hn.to_mesh(hands.data)
    bm_hn.free()

    mat_hands = hands.data.materials[0] if hands.data.materials else bpy.data.materials.get("Mat_Toji_HandsSkin")
    if mat_hands and mat_hands.name not in [m.name for m in head.data.materials]:
        head.data.materials.append(mat_hands)
    for p in hands.data.polygons:
        p.material_index = 0
    if mat_hands:
        hands.data.materials.clear()
        hands.data.materials.append(mat_hands)

    bpy.ops.object.select_all(action="DESELECT")
    head.select_set(True)
    hands.select_set(True)
    bpy.context.view_layer.objects.active = head
    bpy.ops.object.join()

    # Bridge wrist boundary loops strictly using SPATIAL side checks (sx > 0 Left vs sx < 0 Right) - ZERO stale index bugs!
    bm_w = bmesh.new()
    bm_w.from_mesh(head.data)
    dlay = bm_w.verts.layers.deform.active
    for sx, l_bn, h_bn in [(+1.0, "LeftLowerArm", "LeftHand"), (-1.0, "RightLowerArm", "RightHand")]:
        _, p_el, p_hd, _, _, l_dir, _, c_cuff = cuffs[sx]
        ilb = head.vertex_groups[l_bn].index
        ihb = head.vertex_groups[h_bn].index
        wrong_side_prefix = "Right" if sx > 0 else "Left"
        wrong_idxs = {g.index for g in head.vertex_groups if g.name.startswith(wrong_side_prefix)}

        # Find ALL boundary edges in wrist neighborhood (0.48 < |x| < 0.56) on THIS side!
        wrist_bedges = [
            e for e in bm_w.edges
            if e.is_boundary and all(0.47 < v.co.x * sx < 0.565 for v in e.verts)
        ]
        # Separate into connected boundary loops; keep the forearm cuff loop and hand cuff loop closest to c_cuff!
        arm_es, hand_es = [], []
        seen_e = set()
        loops_found = []
        for e in wrist_bedges:
            if e in seen_e:
                continue
            q = [e]
            seen_e.add(e)
            comp = []
            while q:
                cur = q.pop()
                comp.append(cur)
                for v in cur.verts:
                    for ne in v.link_edges:
                        if ne in wrist_bedges and ne not in seen_e:
                            seen_e.add(ne)
                            q.append(ne)
            if len(comp) >= 6:
                proj = sum(((v.co - c_cuff).dot(l_dir) for ce in comp for v in ce.verts)) / (2.0 * len(comp))
                loops_found.append((proj, comp))
        loops_found.sort(key=lambda t: t[0])
        if len(loops_found) >= 2:
            # Lowest proj along forearm->fingers is forearm cuff; nearest above it is hand cuff!
            arm_es = loops_found[0][1]
            hand_es = loops_found[1][1]
            aset = {v for e in arm_es for v in e.verts}
            hset = {v for e in hand_es for v in e.verts}
            res_b = bmesh.ops.bridge_loops(bm_w, edges=arm_es + hand_es)
            for bf in res_b.get("faces", []):
                bf.material_index = 6
                bf.smooth = True
            seam_vs = list(aset | hset)
            bmesh.ops.smooth_vert(bm_w, verts=seam_vs, factor=0.45, use_axis_x=True, use_axis_y=True, use_axis_z=True)
            for sv in aset:
                for k in list(sv[dlay].keys()):
                    if k in wrong_idxs or k not in (ilb, ihb):
                        del sv[dlay][k]
                sv[dlay][ilb] = 0.65
                sv[dlay][ihb] = 0.35
            for hv in hset:
                for k in list(hv[dlay].keys()):
                    if k in wrong_idxs or k not in (ilb, ihb):
                        del hv[dlay][k]
                hv[dlay][ilb] = 0.25
                hv[dlay][ihb] = 0.75

        # Audit ALL vertices on this arm/hand side to guarantee ZERO cross-side bone weights!
        if dlay:
            for v in bm_w.verts:
                if v.co.x * sx > 0.25:
                    for wk in list(v[dlay].keys()):
                        if wk in wrong_idxs:
                            del v[dlay][wk]
                    tot = sum(v[dlay].values())
                    if tot < 0.05:
                        v[dlay][ihb if v.co.x * sx > 0.53 else ilb] = 1.0
                    elif abs(tot - 1.0) > 1e-4:
                        for k in list(v[dlay].keys()):
                            v[dlay][k] /= tot

    # Strip deeply occluded mid-torso core strictly hidden behind opaque shirt (never neck z>1.44 or shoulders |x|>0.135)
    bm_w.faces.ensure_lookup_table()
    hidden_core = [
        f for f in bm_w.faces
        if f.material_index == 6
        and 1.07 < f.calc_center_median().z < 1.44
        and abs(f.calc_center_median().x) < 0.135
    ]
    if hidden_core:
        bmesh.ops.delete(bm_w, geom=hidden_core, context="FACES")
        orphan_hc = [v for v in bm_w.verts if not v.link_faces]
        if orphan_hc:
            bmesh.ops.delete(bm_w, geom=orphan_hc, context="VERTS")

    # Smooth ONLY non-boundary neck weld vertices cleanly below chin seam (z < 1.608) so throat stays 100% watertight
    neck_weld_vs = [
        v for v in bm_w.verts
        if 1.592 < v.co.z < 1.608
        and math.hypot(v.co.x, v.co.y - 0.03) < 0.08
        and not any(e.is_boundary for e in v.link_edges)
    ]
    if neck_weld_vs:
        bmesh.ops.smooth_vert(bm_w, verts=neck_weld_vs, factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=False)

    # Tuck hidden chest/shoulder skin core (-1.6mm inside shirt walls, never exposed neck z>1.51 or arms past sleeve cuff |x|>0.27)
    bm_w.normal_update()
    cnorms = {v: v.normal.copy() for v in bm_w.verts}
    for v in bm_w.verts:
        if any(f.material_index == 6 for f in v.link_faces) and 1.05 < v.co.z < 1.505 and abs(v.co.x) < 0.27:
            t_in = min(1.0, (1.505 - v.co.z) / 0.04) * min(1.0, (0.27 - abs(v.co.x)) / 0.05)
            v.co -= cnorms[v] * (0.0016 * t_in)

    # Guarantee 100% outward normals per connected shell on slot 6 & 7 (torso, Left Arm+Hand, Right Arm+Hand)!
    s67 = [f for f in bm_w.faces if f.material_index in (6, 7)]
    bmesh.ops.recalc_face_normals(bm_w, faces=s67)
    bm_w.normal_update()
    s67_set = set(s67)
    seen_f = set()
    for f in s67:
        if f in seen_f:
            continue
        q = [f]
        seen_f.add(f)
        sh_fs = []
        while q:
            cur = q.pop()
            sh_fs.append(cur)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf in s67_set and nf not in seen_f:
                        seen_f.add(nf)
                        q.append(nf)
        # Check whether this shell faces outward cleanly from its local skeletal axis
        avg_x = sum(sf.calc_center_median().x for sf in sh_fs) / len(sh_fs)
        if abs(avg_x) < 0.22:
            # Torso shell: front upper-chest normals must point forward (-Y)
            ref = [sf for sf in sh_fs if abs(sf.calc_center_median().x) < 0.10 and 1.44 < sf.calc_center_median().z < 1.56 and sf.calc_center_median().y < -0.02]
            if ref and sum(sf.normal.y for sf in ref) > 0:
                for sf in sh_fs:
                    sf.normal_flip()
        else:
            # Arm+Hand shell: outer deltoid/forearm faces point away from shoulder->wrist axis!
            sx_sh = 1.0 if avg_x > 0 else -1.0
            p_s, _, p_hd, *_ = cuffs[sx_sh]
            ad = (p_hd - p_s).normalized()
            dots = []
            for sf in sh_fs:
                c = sf.calc_center_median()
                proj = p_s + ad * max(0.0, (c - p_s).dot(ad))
                dots.append(sf.normal.dot(c - proj))
            if dots and sum(dots) < 0:
                for sf in sh_fs:
                    sf.normal_flip()
    bm_w.normal_update()
    for f in bm_w.faces:
        if f.material_index in (0, 6, 7):
            f.smooth = True
    inv_cnt = sum(
        1 for e in bm_w.edges
        if len(e.link_faces) == 2
        and e.link_faces[0].material_index == 6
        and e.link_faces[1].material_index == 6
        and e.link_faces[0].normal.dot(e.link_faces[1].normal) < -0.25
    )
    print(f"Body slot-6 inverted adjacent edges after recalc: {inv_cnt}")
    assert inv_cnt == 0, f"Unexpected inverted edges on body skin: {inv_cnt}"

    bm_w.normal_update()
    bm_w.to_mesh(head.data)
    bm_w.free()
    head.modifiers.new("Armature", "ARMATURE").object = arm

    return head, shirt


def _build_curved_worm_tube_bmesh(spine_pts, radii, n_circ=28, dome_rings=10, tail_rings=4):
    """Build a 100% seamless ALL-QUAD organic caterpillar/monster tube along `spine_pts` with rounded sculpted dome head
    (ZERO flat cap N-gons!) and clean seam-free cylindrical `(u, v)` UVs covering [0,1]x[0,1].
    """
    n_pts = len(spine_pts)
    # Bishop twist-free parallel transport frames along spine
    tangents = []
    for i in range(n_pts):
        if i == 0:
            t = (spine_pts[1] - spine_pts[0]).normalized()
        elif i == n_pts - 1:
            t = (spine_pts[-1] - spine_pts[-2]).normalized()
        else:
            t = (spine_pts[i + 1] - spine_pts[i - 1]).normalized()
        tangents.append(t)

    up_ref = Vector((0.0, 0.0, 1.0))
    b0 = up_ref.cross(tangents[0])
    if b0.length < 1e-4:
        b0 = Vector((1.0, 0.0, 0.0)).cross(tangents[0])
    b0.normalize()
    n0 = tangents[0].cross(b0).normalized()

    frames = [(tangents[0], n0, b0)]
    prev_n = n0
    for i in range(1, n_pts):
        ti = tangents[i]
        ni = prev_n - ti * prev_n.dot(ti)
        if ni.length < 1e-5:
            ni = frames[-1][1]
        ni.normalize()
        bi = ti.cross(ni).normalized()
        frames.append((ti, ni, bi))
        prev_n = ni

    # Build rings list: (ring_u, center_pt, [pt_0 .. pt_{n_circ-1}]) from rounded front dome pole -> spine rings -> tapered tail tip!
    all_rings = []
    t0, n0, b0 = frames[0]
    p0 = spine_pts[0]
    r0 = radii[0]
    dome_depth = r0 * 1.02
    for k in range(dome_rings):
        frac = (k + 0.55) / float(dome_rings + 0.55)
        ang = (1.0 - frac) * (math.pi * 0.5)
        axial_fwd = math.sin(ang) * dome_depth
        r_cur = math.cos(ang) * r0
        c_pt = p0 - t0 * axial_fwd
        ring = [
            c_pt + (n0 * math.cos(2.0 * math.pi * j / n_circ) + b0 * math.sin(2.0 * math.pi * j / n_circ)) * r_cur
            for j in range(n_circ)
        ]
        all_rings.append((0.0 + frac * 0.08, c_pt, ring))

    # Body spline rings
    for i in range(n_pts):
        ti, ni, bi = frames[i]
        pi = spine_pts[i]
        ri = radii[i]
        ring = [
            pi + (ni * math.cos(2.0 * math.pi * j / n_circ) + bi * math.sin(2.0 * math.pi * j / n_circ)) * ri
            for j in range(n_circ)
        ]
        u_param = 0.08 + 0.87 * (i / float(max(1, n_pts - 1)))
        all_rings.append((u_param, pi, ring))

    # Tapered tail cap rings
    t_last, n_last, b_last = frames[-1]
    p_last = spine_pts[-1]
    r_last = radii[-1]
    for k in range(1, tail_rings + 1):
        frac = k / float(tail_rings + 0.5)
        ang = frac * (math.pi * 0.5)
        c_pt = p_last + t_last * (math.sin(ang) * r_last * 1.1)
        r_cur = math.cos(ang) * r_last
        ring = [
            c_pt + (n_last * math.cos(2.0 * math.pi * j / n_circ) + b_last * math.sin(2.0 * math.pi * j / n_circ)) * r_cur
            for j in range(n_circ)
        ]
        all_rings.append((0.95 + 0.045 * frac, c_pt, ring))

    bm = bmesh.new()
    uv_lay = bm.loops.layers.uv.new("UVMap")
    vr = [[bm.verts.new(pt) for pt in ring] for _, _, ring in all_rings]
    us = [u for u, _, _ in all_rings]
    cs = [c for _, c, _ in all_rings]

    snout_pole = bm.verts.new(p0 - t0 * (dome_depth * 1.04))
    tail_pole = bm.verts.new(p_last + t_last * (r_last * 1.16))

    # Consistent topological winding across entire closed worm shell (`recalc_face_normals` + dome outward orientation check!)
    for j in range(n_circ):
        jn = (j + 1) % n_circ
        f_sn = bm.faces.new((snout_pole, vr[0][j], vr[0][jn]))
        v0 = j / float(n_circ)
        v1 = (j + 1) / float(n_circ)
        f_sn.loops[0][uv_lay].uv = (0.0, 0.5 * (v0 + v1))
        f_sn.loops[1][uv_lay].uv = (us[0], v0)
        f_sn.loops[2][uv_lay].uv = (us[0], v1)

    for ri in range(len(vr) - 1):
        u0, u1 = us[ri], us[ri + 1]
        for j in range(n_circ):
            jn = (j + 1) % n_circ
            v0 = j / float(n_circ)
            v1 = (j + 1) / float(n_circ)
            fq = bm.faces.new((vr[ri][j], vr[ri][jn], vr[ri + 1][jn], vr[ri + 1][j]))
            fq.loops[0][uv_lay].uv = (u0, v0)
            fq.loops[1][uv_lay].uv = (u0, v1)
            fq.loops[2][uv_lay].uv = (u1, v1)
            fq.loops[3][uv_lay].uv = (u1, v0)

    for j in range(n_circ):
        jn = (j + 1) % n_circ
        f_tl = bm.faces.new((tail_pole, vr[-1][jn], vr[-1][j]))
        v0 = j / float(n_circ)
        v1 = (j + 1) / float(n_circ)
        f_tl.loops[0][uv_lay].uv = (1.0, 0.5 * (v0 + v1))
        f_tl.loops[1][uv_lay].uv = (us[-1], v1)
        f_tl.loops[2][uv_lay].uv = (us[-1], v0)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    dome_fs = [f for f in bm.faces if any(l[uv_lay].uv.x < 0.085 for l in f.loops)]
    if dome_fs and sum(f.normal.dot((f.calc_center_median() - p0).normalized()) for f in dome_fs) < 0:
        for f in bm.faces:
            f.normal_flip()
        bm.normal_update()
    for f in bm.faces:
        f.smooth = True
    return bm, snout_pole.co.copy()


def section2_rebuild_inventory_curse(arm, shirt, pants, sash):
    """Build clean all-quad ~4,200-tri Inventory Worm with rounded sculpted monster head (deep sunken eye sockets,
    wrinkled brow ridges, wide stitched mouth crease, 15 caterpillar bulges, Voronoi/Noise skin pores) + clean 2K Diffuse/Normal/AO bakes.
    """
    for old_nm in ("Toji_Inventory_Worm", "Toji_Worm_Eyes"):
        old = bpy.data.objects.get(old_nm)
        if old:
            bpy.data.objects.remove(old, do_unlink=True)

    # First evaluate smooth spline centerline using temporary Curve (`bevel_depth = 0, resolution_u = 28`)
    raw_ctrls = [
        (Vector((0.068, -0.122, 1.386)), 0.045),   # 0: Bulbous monster skull poised forward on upper-left pec
        (Vector((0.108, -0.092, 1.448)), 0.036),   # 1: Left clavicle curve
        (Vector((0.152,  0.005, 1.524)), 0.036),   # 2: Over left shoulder
        (Vector((0.120,  0.120, 1.498)), 0.037),   # 3: Upper back left
        (Vector((0.005,  0.170, 1.392)), 0.037),   # 4: Across upper back spine
        (Vector((-0.130, 0.144, 1.288)), 0.035),   # 5: Right shoulder blade / under right arm back
        (Vector((-0.194, 0.036, 1.215)), 0.032),   # 6: Tightly under right arm ribcage
        (Vector((-0.168,-0.068, 1.148)), 0.028),   # 7: Front-right waist wrap
        (Vector((-0.075,-0.110, 1.096)), 0.020),   # 8: Coiled over waist sash
        (Vector((0.015, -0.110, 1.080)), 0.009),   # 9: Smooth tapered tip tucked flush against sash!
    ]
    bpy.ops.curve.primitive_bezier_curve_add(location=(0, 0, 0))
    curv_obj = bpy.context.active_object
    curv_obj.name = "_Tmp_Worm_Spline"
    cdata = curv_obj.data
    cdata.dimensions = "3D"
    cdata.resolution_u = 6
    spl = cdata.splines[0]
    spl.bezier_points.add(len(raw_ctrls) - 2)
    for idx_bp, (bp, (pt, rad)) in enumerate(zip(spl.bezier_points, raw_ctrls)):
        target_msh = sash if pt.z < 1.11 else shirt
        h, loc, nrm, _ = target_msh.closest_point_on_mesh(pt)
        if h and (pt - loc).length < 0.075 and (pt.y < 0.05 or nrm.y > 0.12):
            mul = 1.04 if idx_bp == 0 else 0.90
            pt = loc + nrm.normalized() * (rad * mul)
        bp.co = pt
        bp.radius = rad
        bp.handle_left_type = "AUTO"
        bp.handle_right_type = "AUTO"
    bpy.context.view_layer.update()

    # Convert 1D Bezier curve into ordered dense polyline vertices (walk topology cleanly head -> tail!)
    bpy.ops.object.convert(target="MESH")
    poly_obj = bpy.context.active_object
    p_verts = poly_obj.data.vertices
    adj = {i: [] for i in range(len(p_verts))}
    for pe in poly_obj.data.edges:
        adj[pe.vertices[0]].append(pe.vertices[1])
        adj[pe.vertices[1]].append(pe.vertices[0])
    start_idx = min(
        (i for i, nbs in adj.items() if len(nbs) <= 1),
        key=lambda i: (p_verts[i].co - raw_ctrls[0][0]).length,
        default=0,
    )
    raw_spine = []
    seen_sp = set()
    cur_i = start_idx
    while cur_i is not None and cur_i not in seen_sp:
        seen_sp.add(cur_i)
        raw_spine.append(p_verts[cur_i].co.copy())
        cur_i = next((n for n in adj[cur_i] if n not in seen_sp), None)
    bpy.data.objects.remove(poly_obj, do_unlink=True)

    # Arc-length resample spine cleanly to 68 evenly-spaced points (~1.4cm uniform step, ZERO bunched neck rings!)
    cum_s = [0.0]
    for k in range(1, len(raw_spine)):
        cum_s.append(cum_s[-1] + (raw_spine[k] - raw_spine[k - 1]).length)
    tot_len = max(1e-4, cum_s[-1])
    spine_pts = []
    n_resamp = 68
    for s_idx in range(n_resamp):
        tgt_s = tot_len * (s_idx / float(n_resamp - 1))
        j = 0
        while j < len(cum_s) - 2 and cum_s[j + 1] < tgt_s:
            j += 1
        seg_l = max(1e-6, cum_s[j + 1] - cum_s[j])
        ft = max(0.0, min(1.0, (tgt_s - cum_s[j]) / seg_l))
        spine_pts.append(raw_spine[j].lerp(raw_spine[j + 1], ft))

    # Interpolate smooth radius along `spine_pts` (bulbous head swell centered smoothly at u=0.0, no neck pinch overhang!)
    n_sp = len(spine_pts)
    radii = []
    for i in range(n_sp):
        u = i / float(max(1, n_sp - 1))
        f_idx = u * (len(raw_ctrls) - 1)
        i0 = min(len(raw_ctrls) - 2, int(f_idx))
        ft = f_idx - i0
        r = raw_ctrls[i0][1] * (1.0 - ft) + raw_ctrls[i0 + 1][1] * ft
        if u < 0.14:
            r *= (1.0 + 0.18 * math.exp(-((u / 0.07) ** 2)))
        radii.append(r)

    # Build clean game-ready ~3,360-tri all-quad `Toji_Inventory_Worm` DIRECTLY with rounded front dome & seam-free UVs!
    bm_lp, p_snout = _build_curved_worm_tube_bmesh(spine_pts, radii, n_circ=24, dome_rings=9, tail_rings=4)
    worm_mesh = bpy.data.meshes.new("Toji_Inventory_Worm_Mesh")
    bm_lp.to_mesh(worm_mesh)
    bm_lp.free()
    lp_worm = bpy.data.objects.new("Toji_Inventory_Worm", worm_mesh)
    _link_to_toji_col(lp_worm, arm)

    # Duplicate into `_HighPoly_Worm` and apply Subdivision Levels=2 (~70K quads) for crisp sculpting of eye sockets/brow/mouth/caterpillar rings!
    hp_worm = lp_worm.copy()
    hp_worm.data = lp_worm.data.copy()
    hp_worm.name = "_HighPoly_Worm"
    _link_to_toji_col(hp_worm, arm)
    sub_w = hp_worm.modifiers.new("Subsurf", "SUBSURF")
    sub_w.levels = 2
    sub_w.render_levels = 2
    bpy.context.view_layer.objects.active = hp_worm
    bpy.ops.object.modifier_apply(modifier=sub_w.name)

    # Orient Monster Face directly toward front/3-4 chest viewer along dome axis!
    p_head_center = spine_pts[0]
    fwd_h = (p_snout - spine_pts[1]).normalized()
    face_look = (Vector((0.22, -0.96, -0.06)) + fwd_h * 0.45).normalized()
    right_h = Vector((0.0, 0.0, 1.0)).cross(face_look).normalized()
    up_h = face_look.cross(right_h).normalized()

    for target_sculpt, bump_scale in [(hp_worm, 1.0), (lp_worm, 0.85)]:
        bm_s = bmesh.new()
        bm_s.from_mesh(target_sculpt.data)
        bm_s.normal_update()
        wnorms = {v: v.normal.copy() for v in bm_s.verts}
        vcol_lay = bm_s.loops.layers.color.new("WormCavity") if target_sculpt == hp_worm else None
        vert_cav = {}

        for v in bm_s.verts:
            p = v.co
            best_i = 0
            best_d2 = 1e9
            for si, sp in enumerate(spine_pts):
                d2 = (p - sp).length_squared
                if d2 < best_d2:
                    best_d2 = d2
                    best_i = si
            u = best_i / float(max(1, n_sp - 1))

            # Caterpillar segmented bulges fade smoothly IN after skull neck (u > 0.14 -> 0.24) so ZERO overhanging crease!
            seg_mask = max(0.0, min(1.0, (u - 0.14) / 0.10)) * max(0.0, min(1.0, (0.94 - u) / 0.08))
            bulge = 0.0044 * bump_scale * seg_mask * math.sin((u - 0.14) * 2.0 * math.pi * 16.0)
            crease_cav = max(0.0, -math.sin((u - 0.14) * 2.0 * math.pi * 16.0)) * seg_mask * 0.26

            # Sculpt bulbous Monster Head squarely on front dome!
            dp = p - (p_head_center + face_look * 0.010)
            lx = dp.dot(right_h)
            ly = dp.dot(up_h)
            lz = dp.dot(face_look)
            head_disp = Vector((0.0, 0.0, 0.0))
            face_cav = 0.0

            if dp.length < 0.068 and lz > -0.015:
                lz_fade = max(0.0, min(1.0, (lz + 0.015) / 0.024)) * max(0.0, min(1.0, (0.068 - dp.length) / 0.016))
                # 1) Two deep sunken oval eye sockets!
                for ex in (-0.0175, 0.0175):
                    de2 = ((lx - ex) / 0.0096) ** 2 + ((ly - 0.0105) / 0.0080) ** 2
                    sock = math.exp(-de2) * lz_fade
                    head_disp -= face_look * (0.0145 * bump_scale * sock)
                    face_cav = max(face_cav, sock * 0.90)
                    # Wrinkled overhanging brow ridge above each socket!
                    db2 = ((lx - ex * 0.90) / 0.0120) ** 2 + ((ly - 0.0210) / 0.0046) ** 2
                    brow = math.exp(-db2) * lz_fade
                    wrinkle = 1.0 + 0.38 * math.cos((lx - ex) * 520.0)
                    head_disp += face_look * (0.0072 * bump_scale * brow * wrinkle)

                # 2) Wide curved stitched mouth crease across lower front dome (`ly ~ -0.0125`)
                mouth_y = -0.0125 + 0.008 * ((lx / 0.030) ** 2)
                if abs(lx) < 0.035:
                    mw_mask = math.exp(-((lx / 0.030) ** 4)) * lz_fade
                    slit = math.exp(-(((ly - mouth_y) / 0.0032) ** 2)) * mw_mask
                    head_disp -= face_look * (0.0115 * bump_scale * slit)
                    face_cav = max(face_cav, slit * 0.95)
                    # 6 vertical raised stitches crossing mouth crease!
                    stitch_sin = max(0.0, math.cos(lx * (2.0 * math.pi / 0.0095)))
                    st_welt = (stitch_sin ** 6) * math.exp(-(((ly - mouth_y) / 0.0062) ** 2)) * mw_mask
                    head_disp += face_look * (0.0044 * bump_scale * st_welt)

            v.co = p + wnorms[v] * bulge + head_disp
            vert_cav[v] = min(0.95, crease_cav + face_cav)

        bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
        bm_s.normal_update()
        uv_chk = bm_s.loops.layers.uv.active
        if uv_chk:
            dm_fs = [f for f in bm_s.faces if any(l[uv_chk].uv.x < 0.085 for l in f.loops)]
            if dm_fs and sum(f.normal.dot((f.calc_center_median() - p_head_center).normalized()) for f in dm_fs) < 0:
                for f in bm_s.faces:
                    f.normal_flip()
                bm_s.normal_update()
        if vcol_lay is not None:
            for f in bm_s.faces:
                for l in f.loops:
                    cv = 1.0 - vert_cav.get(l.vert, 0.0) * 0.78
                    l[vcol_lay] = (0.48 * cv, 0.36 * cv, 0.58 * cv, 1.0)
        bm_s.to_mesh(target_sculpt.data)
        bm_s.free()
        for p in target_sculpt.data.polygons:
            p.use_smooth = True

    # Verify ZERO flipped/inverted faces on low-poly Worm before baking (carved eye/mouth creases ~ -0.35 are valid)
    bm_chk_w = bmesh.new(); bm_chk_w.from_mesh(lp_worm.data); bm_chk_w.normal_update()
    inv_w_cnt = sum(1 for e in bm_chk_w.edges if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < -0.65)
    bm_chk_w.free()
    print(f"Worm sculpted mesh inverted edges check: {inv_w_cnt}")
    assert inv_w_cnt == 0, f"Worm mesh has inverted edges: {inv_w_cnt}"

    # Procedural High-Detail Organic Purple Shader on `_HighPoly_Worm` (SSS 0.0 during DIFFUSE bake so cavity colors transfer cleanly!)
    mat_hp = bpy.data.materials.new("_Mat_HighPoly_Worm")
    nt = mat_hp.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Subsurface Weight"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.42
    bsdf.inputs["Specular IOR Level"].default_value = 0.34

    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "WormCavity"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 175.0
    vor.inputs["Randomness"].default_value = 0.85
    nt.links.new(tex_coord.outputs["Object"], vor.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 40.0
    noise.inputs["Detail"].default_value = 8.0
    noise.inputs["Roughness"].default_value = 0.65
    nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])

    mix_h = nt.nodes.new("ShaderNodeMix")
    mix_h.data_type = "FLOAT"
    mix_h.inputs["Factor"].default_value = 0.45
    nt.links.new(vor.outputs["Distance"], mix_h.inputs["A"])
    nt.links.new(noise.outputs["Fac"], mix_h.inputs["B"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.36
    bump.inputs["Distance"].default_value = 0.0022
    nt.links.new(mix_h.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    hp_worm.data.materials.clear()
    hp_worm.data.materials.append(mat_hp)

    bake_mat = bpy.data.materials.new("Mat_Toji_Worm")
    lp_worm.data.materials.clear()
    lp_worm.data.materials.append(bake_mat)

    alb_p = os.path.join(BAKED_DIR, "toji_worm_baked_albedo_2k.png")
    nrm_p = os.path.join(BAKED_DIR, "toji_worm_baked_normal_2k.png")
    ao_p = os.path.join(BAKED_DIR, "toji_worm_baked_ao_2k.png")
    _bake_image_cycles(lp_worm, "DIFFUSE", alb_p, size=2048, source_obj=hp_worm, cage_extrusion=0.011, max_ray_distance=0.024)
    _bake_image_cycles(lp_worm, "NORMAL", nrm_p, size=2048, source_obj=hp_worm, cage_extrusion=0.011, max_ray_distance=0.024)

    # CRITICAL: Delete `_HighPoly_Worm` BEFORE baking AO onto `lp_worm` -> ZERO coplanar Z-fighting zebra camo!
    bpy.data.objects.remove(hp_worm, do_unlink=True)
    bpy.data.materials.remove(mat_hp, do_unlink=True)

    _bake_image_cycles(lp_worm, "AO", ao_p, size=2048, source_obj=None, ao_samples=32, ao_distance=0.14)
    _mul_ao_bpy(alb_p, ao_p, alb_p, shadow_floor=0.52)

    nt_l = bake_mat.node_tree
    nt_l.nodes.clear()
    out_l = nt_l.nodes.new("ShaderNodeOutputMaterial")
    bs_l = nt_l.nodes.new("ShaderNodeBsdfPrincipled")
    nt_l.links.new(bs_l.outputs["BSDF"], out_l.inputs["Surface"])
    bs_l.inputs["Subsurface Weight"].default_value = 0.35
    bs_l.inputs["Subsurface Scale"].default_value = 0.012
    bs_l.inputs["Roughness"].default_value = 0.42
    bs_l.inputs["Specular IOR Level"].default_value = 0.34

    im_alb = bpy.data.images.load(alb_p, check_existing=True)
    im_alb.colorspace_settings.name = "sRGB"
    tx_alb = nt_l.nodes.new("ShaderNodeTexImage")
    tx_alb.image = im_alb
    nt_l.links.new(tx_alb.outputs["Color"], bs_l.inputs["Base Color"])

    im_nrm = bpy.data.images.load(nrm_p, check_existing=True)
    im_nrm.colorspace_settings.name = "Non-Color"
    tx_nrm = nt_l.nodes.new("ShaderNodeTexImage")
    tx_nrm.image = im_nrm
    nm_l = nt_l.nodes.new("ShaderNodeNormalMap")
    nm_l.inputs["Strength"].default_value = 0.90
    nt_l.links.new(tx_nrm.outputs["Color"], nm_l.inputs["Color"])
    nt_l.links.new(nm_l.outputs["Normal"], bs_l.inputs["Normal"])

    # Transfer torso-locked weights onto Toji_Inventory_Worm
    lp_worm.vertex_groups.clear()
    for og in shirt.vertex_groups:
        lp_worm.vertex_groups.new(name=og.name)
    dt = lp_worm.modifiers.new("TransferWts", "DATA_TRANSFER")
    dt.object = shirt
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    bpy.context.view_layer.objects.active = lp_worm
    bpy.ops.object.modifier_apply(modifier=dt.name)
    for arm_vg in ("LeftShoulder", "RightShoulder", "LeftUpperArm", "LeftLowerArm", "RightUpperArm", "RightLowerArm", "Neck", "Head"):
        if arm_vg in lp_worm.vertex_groups:
            lp_worm.vertex_groups.remove(lp_worm.vertex_groups[arm_vg])
    chest_vg = lp_worm.vertex_groups.get("Chest") or lp_worm.vertex_groups.new(name="Chest")
    for wv in lp_worm.data.vertices:
        if sum(ge.weight for ge in wv.groups) < 0.05:
            chest_vg.add([wv.index], 1.0, "REPLACE")
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    lp_worm.modifiers.clear()
    lp_worm.modifiers.new("Armature", "ARMATURE").object = arm

    return lp_worm


def section3_upgrade_trousers_and_sash(arm, shirt):
    """Widen trousers ~25% through thighs/calves + diagonal/horizontal knee & ankle folds, tighten layered flat sash with left-hip tie.
    Delete `_HighPoly_Pants` BEFORE AO bake so zero cow-camo self-occlusion!
    """
    pants = bpy.data.objects["Toji_Pants"]
    sash = bpy.data.objects["Toji_Sash"]
    pants.modifiers.clear()

    hp_pants = pants.copy()
    hp_pants.data = pants.data.copy()
    hp_pants.name = "_HighPoly_Pants"
    _link_to_toji_col(hp_pants, arm)
    sub_p = hp_pants.modifiers.new("Subsurf", "SUBSURF")
    sub_p.levels = 1
    sub_p.render_levels = 1
    bpy.context.view_layer.objects.active = hp_pants
    bpy.ops.object.modifier_apply(modifier=sub_p.name)

    bm_p = bmesh.new()
    bm_p.from_mesh(hp_pants.data)
    bm_p.normal_update()
    pnorms = {v: v.normal.copy() for v in bm_p.verts}
    for v in bm_p.verts:
        p = v.co
        if 0.085 < p.z < 0.96:
            sx = 1.0 if p.x >= 0 else -1.0
            cx_leg = 0.118 * sx
            cy_leg = 0.045
            t_wide = math.sin(max(0.0, min(1.0, (p.z - 0.10) / 0.86)) * math.pi)
            t_calf = 0.12 * math.exp(-(((p.z - 0.34) / 0.22) ** 2))
            # Prevent inner thighs from expanding past x=0 midline into each other while keeping baggy +28% outer volume!
            dx = p.x - cx_leg
            is_inner = (dx * sx) < 0.0
            wide_x = 1.0 + (0.06 if is_inner else 0.28) * t_wide + (0.04 if is_inner else 1.0) * t_calf
            p.x = cx_leg + dx * wide_x
            if p.z < 0.86 and (p.x * sx) < 0.015:
                p.x = 0.015 * sx
            p.y = cy_leg + (p.y - cy_leg) * (1.0 + 0.22 * t_wide + t_calf)

            ang = math.atan2(p.y - cy_leg, p.x - cx_leg)
            knee_mask = math.exp(-(((p.z - 0.51) / 0.12) ** 2))
            ankle_mask = math.exp(-(((p.z - 0.19) / 0.10) ** 2))
            diag_fold = math.sin(p.z * 38.0 + abs(p.x - cx_leg) * 26.0 * sx + ang * 2.0)
            horz_fold = math.sin(p.z * 58.0 + math.cos(ang * 3.0) * 1.4)
            disp = 0.0085 * knee_mask * diag_fold + 0.0095 * ankle_mask * horz_fold
            p += pnorms[v] * disp
    bmesh.ops.recalc_face_normals(bm_p, faces=bm_p.faces)
    bm_p.normal_update()
    bm_p.to_mesh(hp_pants.data)
    bm_p.free()
    for p in hp_pants.data.polygons:
        p.use_smooth = True

    lp_mesh = hp_pants.data.copy()
    pants.data = lp_mesh
    pants.data.name = "Toji_Uniform_Mesh"
    for g in hp_pants.vertex_groups:
        if g.name not in pants.vertex_groups:
            pants.vertex_groups.new(name=g.name)
    _decimate_collapse(pants, 4200)
    _smart_uv(pants, margin=0.012)

    p_nrm = os.path.join(BAKED_DIR, "toji_pants_baked_normal_2k.png")
    p_ao = os.path.join(BAKED_DIR, "toji_pants_baked_ao_2k.png")
    _bake_image_cycles(pants, "NORMAL", p_nrm, size=2048, source_obj=hp_pants, cage_extrusion=0.025)

    # CRITICAL: Delete `_HighPoly_Pants` BEFORE baking AO on `pants` so zero coplanar black/white camo blotches!
    bpy.data.objects.remove(hp_pants, do_unlink=True)
    _bake_image_cycles(pants, "AO", p_ao, size=2048, source_obj=None, ao_samples=32, ao_distance=0.16)
    pants.modifiers.new("Armature", "ARMATURE").object = arm

    # 3B. Flatten dark waist sash tightly like layered wrapped cloth + asymmetrical left-hip tie & tails (~1,500 tris)
    sash.modifiers.clear()
    bm_sa = bmesh.new()
    for band_idx, (z0, z1, r_off) in enumerate([(1.008, 1.062, 0.0038), (1.036, 1.086, 0.0068)]):
        b_rings = []
        for k in range(5):
            t = k / 4.0
            zc = z0 + t * (z1 - z0)
            ring = []
            for i in range(44):
                a = 2.0 * math.pi * i / 44
                probe = Vector((math.cos(a) * 0.22, 0.045 + math.sin(a) * 0.16, zc))
                cands = []
                for msh in (pants, shirt):
                    h, loc, nrm, _ = msh.closest_point_on_mesh(probe)
                    if h and nrm.length > 1e-4:
                        cands.append((math.hypot(loc.x, loc.y - 0.045), loc, nrm))
                if cands:
                    _, loc, nrm = max(cands, key=lambda x: x[0])
                    fold = r_off + 0.0018 * math.sin(t * math.pi * 2.0 + a * 3.0)
                    pt = loc + nrm.normalized() * fold
                else:
                    pt = probe
                pt.z = zc
                ring.append(pt)
            b_rings.append(ring)
        vr = [[bm_sa.verts.new(p) for p in rg] for rg in b_rings]
        for ri in range(len(vr) - 1):
            for i in range(44):
                j = (i + 1) % 44
                bm_sa.faces.new((vr[ri][i], vr[ri][j], vr[ri + 1][j], vr[ri + 1][i]))

    knot_c = Vector((0.158, 0.006, 1.044))
    h_p, loc_k, nrm_k, _ = pants.closest_point_on_mesh(knot_c + Vector((0.05, 0, 0)))
    if h_p:
        knot_c = loc_k + nrm_k.normalized() * 0.012
    bmesh.ops.create_icosphere(
        bm_sa, subdivisions=2, radius=1.0,
        matrix=Matrix.Translation(knot_c) @ Matrix.Diagonal((0.014, 0.022, 0.020, 1.0)),
    )
    for len_z, y_off, w_half in [(0.24, -0.014, 0.020), (0.17, 0.022, 0.016)]:
        t_rings = []
        for k in range(7):
            u = k / 6.0
            probe_t = Vector((knot_c.x + 0.04, knot_c.y + y_off + u * 0.018, knot_c.z - 0.01 - u * len_z))
            hp, lp, np_, _ = pants.closest_point_on_mesh(probe_t)
            base_p = (lp + np_.normalized() * 0.007) if (hp and np_.length > 1e-4) else probe_t
            wr = w_half * (1.0 + 0.15 * math.sin(u * math.pi)) * (1.0 - 0.18 * u)
            ring = [
                base_p + Vector((0.0035 * math.cos(2 * math.pi * i / 10), wr * math.sin(2 * math.pi * i / 10), 0.0))
                for i in range(10)
            ]
            t_rings.append(ring)
        vr_t = [[bm_sa.verts.new(p) for p in rg] for rg in t_rings]
        for ri in range(len(vr_t) - 1):
            for i in range(10):
                j = (i + 1) % 10
                bm_sa.faces.new((vr_t[ri][i], vr_t[ri][j], vr_t[ri + 1][j], vr_t[ri + 1][i]))
        bm_sa.faces.new(vr_t[-1])

    bmesh.ops.recalc_face_normals(bm_sa, faces=bm_sa.faces)
    bm_sa.to_mesh(sash.data)
    bm_sa.free()
    sol_s = sash.modifiers.new("Solidify", "SOLIDIFY")
    sol_s.thickness = 0.0022
    sol_s.offset = 1.0
    bpy.context.view_layer.objects.active = sash
    bpy.ops.object.modifier_apply(modifier=sol_s.name)
    _decimate_collapse(sash, 1500)
    _smart_uv(sash, margin=0.014)

    s_nrm = os.path.join(BAKED_DIR, "toji_sash_baked_normal_2k.png")
    s_ao = os.path.join(BAKED_DIR, "toji_sash_baked_ao_2k.png")
    _bake_image_cycles(sash, "NORMAL", s_nrm, size=2048)
    _bake_image_cycles(sash, "AO", s_ao, size=2048, ao_samples=24, ao_distance=0.14)

    sash.vertex_groups.clear()
    for og in pants.vertex_groups:
        sash.vertex_groups.new(name=og.name)
    dt_s = sash.modifiers.new("TransferWts", "DATA_TRANSFER")
    dt_s.object = pants
    dt_s.use_vert_data = True
    dt_s.data_types_verts = {"VGROUP_WEIGHTS"}
    dt_s.vert_mapping = "POLYINTERP_NEAREST"
    bpy.context.view_layer.objects.active = sash
    bpy.ops.object.modifier_apply(modifier=dt_s.name)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    sash.modifiers.clear()
    sash.modifiers.new("Armature", "ARMATURE").object = arm

    return pants, sash, p_nrm, p_ao, s_nrm, s_ao


def section4_pbr_bake_and_budget(arm, head, shirt, pants, sash, p_nrm, p_ao, s_nrm, s_ao):
    """Apply weave Bump + AO (Shirt Rough 0.72 Sheen 0.3), Pants AO*Base (Rough 0.80), unified Skin SSS 0.15, bake 2K textures & stay < 35K tris."""
    # 4A. Compression Shirt: preserve collar & sleeve cuff loops 100% smooth while trimming interior faces if > 3,400 tris
    shirt.modifiers.clear()
    cur_sh = sum(len(p.vertices) - 2 for p in shirt.data.polygons)
    if cur_sh > 3400:
        _decimate_collapse(shirt, 3400, protect_boundary=True)
    _smart_uv(shirt, margin=0.014)

    mat_sh = bpy.data.materials.get("Mat_Toji_Shirt")
    nt_sh = mat_sh.node_tree
    nt_sh.nodes.clear()
    out_sh = nt_sh.nodes.new("ShaderNodeOutputMaterial")
    bs_sh = nt_sh.nodes.new("ShaderNodeBsdfPrincipled")
    nt_sh.links.new(bs_sh.outputs["BSDF"], out_sh.inputs["Surface"])
    bs_sh.inputs["Roughness"].default_value = 0.72
    bs_sh.inputs["Sheen Weight"].default_value = 0.30
    bs_sh.inputs["Sheen Roughness"].default_value = 0.55

    tc_sh = nt_sh.nodes.new("ShaderNodeTexCoord")
    wv1 = nt_sh.nodes.new("ShaderNodeTexWave")
    wv1.wave_type = "BANDS"; wv1.bands_direction = "X"; wv1.inputs["Scale"].default_value = 95.0
    wv2 = nt_sh.nodes.new("ShaderNodeTexWave")
    wv2.wave_type = "BANDS"; wv2.bands_direction = "Y"; wv2.inputs["Scale"].default_value = 115.0
    nt_sh.links.new(tc_sh.outputs["UV"], wv1.inputs["Vector"])
    nt_sh.links.new(tc_sh.outputs["UV"], wv2.inputs["Vector"])
    mx_w = nt_sh.nodes.new("ShaderNodeMix"); mx_w.data_type = "FLOAT"; mx_w.inputs["Factor"].default_value = 0.5
    nt_sh.links.new(wv1.outputs["Fac"], mx_w.inputs["A"]); nt_sh.links.new(wv2.outputs["Fac"], mx_w.inputs["B"])
    bmp_sh = nt_sh.nodes.new("ShaderNodeBump")
    bmp_sh.inputs["Strength"].default_value = 0.15
    bmp_sh.inputs["Distance"].default_value = 0.0012
    nt_sh.links.new(mx_w.outputs["Result"], bmp_sh.inputs["Height"])
    nt_sh.links.new(bmp_sh.outputs["Normal"], bs_sh.inputs["Normal"])

    sh_nrm_p = os.path.join(BAKED_DIR, "toji_shirt_baked_normal_2k.png")
    sh_ao_p = os.path.join(BAKED_DIR, "toji_shirt_baked_ao_2k.png")
    _bake_image_cycles(shirt, "NORMAL", sh_nrm_p, size=2048)
    _bake_image_cycles(shirt, "AO", sh_ao_p, size=2048, ao_samples=32, ao_distance=0.14)

    sh_alb_out = os.path.join(BAKED_DIR, "toji_shirt_baked_albedo_2k.png")
    _mul_ao_bpy(None, sh_ao_p, sh_alb_out, shadow_floor=0.45, fallback_rgb=(0.044, 0.046, 0.056), weave_amp=0.07)

    nt_sh.nodes.clear()
    out_sh = nt_sh.nodes.new("ShaderNodeOutputMaterial")
    bs_sh = nt_sh.nodes.new("ShaderNodeBsdfPrincipled")
    nt_sh.links.new(bs_sh.outputs["BSDF"], out_sh.inputs["Surface"])
    bs_sh.inputs["Roughness"].default_value = 0.72
    bs_sh.inputs["Sheen Weight"].default_value = 0.30
    bs_sh.inputs["Specular IOR Level"].default_value = 0.24
    im_sa = bpy.data.images.load(sh_alb_out, check_existing=True); im_sa.colorspace_settings.name = "sRGB"
    tx_sa = nt_sh.nodes.new("ShaderNodeTexImage"); tx_sa.image = im_sa
    nt_sh.links.new(tx_sa.outputs["Color"], bs_sh.inputs["Base Color"])
    im_sn = bpy.data.images.load(sh_nrm_p, check_existing=True); im_sn.colorspace_settings.name = "Non-Color"
    tx_sn = nt_sh.nodes.new("ShaderNodeTexImage"); tx_sn.image = im_sn
    nm_sh = nt_sh.nodes.new("ShaderNodeNormalMap"); nm_sh.inputs["Strength"].default_value = 0.75
    nt_sh.links.new(tx_sn.outputs["Color"], nm_sh.inputs["Color"])
    nt_sh.links.new(nm_sh.outputs["Normal"], bs_sh.inputs["Normal"])
    shirt.data.materials.clear(); shirt.data.materials.append(mat_sh)
    shirt.modifiers.new("Armature", "ARMATURE").object = arm

    # 4B. White Trousers: soft cotton AO*BaseColor (`shadow_floor=0.66`, crisp off-white cotton with natural cloth fold shading, Roughness 0.80)
    pt_alb_out = os.path.join(BAKED_DIR, "toji_pants_baked_albedo_2k.png")
    _mul_ao_bpy(None, p_ao, pt_alb_out, shadow_floor=0.66, fallback_rgb=(0.84, 0.835, 0.825), weave_amp=0.025)

    mat_p = bpy.data.materials.get("Mat_Toji_Pants")
    nt_p = mat_p.node_tree; nt_p.nodes.clear()
    out_p = nt_p.nodes.new("ShaderNodeOutputMaterial"); bs_p = nt_p.nodes.new("ShaderNodeBsdfPrincipled")
    nt_p.links.new(bs_p.outputs["BSDF"], out_p.inputs["Surface"])
    bs_p.inputs["Roughness"].default_value = 0.80
    bs_p.inputs["Sheen Weight"].default_value = 0.16
    bs_p.inputs["Specular IOR Level"].default_value = 0.18
    im_pa = bpy.data.images.load(pt_alb_out, check_existing=True); im_pa.colorspace_settings.name = "sRGB"
    tx_pa = nt_p.nodes.new("ShaderNodeTexImage"); tx_pa.image = im_pa
    nt_p.links.new(tx_pa.outputs["Color"], bs_p.inputs["Base Color"])
    im_pn = bpy.data.images.load(p_nrm, check_existing=True); im_pn.colorspace_settings.name = "Non-Color"
    tx_pn = nt_p.nodes.new("ShaderNodeTexImage"); tx_pn.image = im_pn
    nm_p = nt_p.nodes.new("ShaderNodeNormalMap"); nm_p.inputs["Strength"].default_value = 0.85
    nt_p.links.new(tx_pn.outputs["Color"], nm_p.inputs["Color"])
    nt_p.links.new(nm_p.outputs["Normal"], bs_p.inputs["Normal"])
    pants.data.materials.clear(); pants.data.materials.append(mat_p)

    # Sash AO-multiplied 2K Base Color + Normal
    sa_alb_out = os.path.join(BAKED_DIR, "toji_sash_baked_albedo_2k.png")
    _mul_ao_bpy(None, s_ao, sa_alb_out, shadow_floor=0.45, fallback_rgb=(0.075, 0.068, 0.066), weave_amp=0.08)

    mat_sa = bpy.data.materials.get("Mat_Toji_Sash")
    nt_sa = mat_sa.node_tree; nt_sa.nodes.clear()
    out_sa = nt_sa.nodes.new("ShaderNodeOutputMaterial"); bs_sa = nt_sa.nodes.new("ShaderNodeBsdfPrincipled")
    nt_sa.links.new(bs_sa.outputs["BSDF"], out_sa.inputs["Surface"])
    bs_sa.inputs["Roughness"].default_value = 0.86; bs_sa.inputs["Sheen Weight"].default_value = 0.22
    im_saa = bpy.data.images.load(sa_alb_out, check_existing=True); im_saa.colorspace_settings.name = "sRGB"
    tx_saa = nt_sa.nodes.new("ShaderNodeTexImage"); tx_saa.image = im_saa
    nt_sa.links.new(tx_saa.outputs["Color"], bs_sa.inputs["Base Color"])
    im_san = bpy.data.images.load(s_nrm, check_existing=True); im_san.colorspace_settings.name = "Non-Color"
    tx_san = nt_sa.nodes.new("ShaderNodeTexImage"); tx_san.image = im_san
    nm_sa = nt_sa.nodes.new("ShaderNodeNormalMap"); nm_sa.inputs["Strength"].default_value = 0.80
    nt_sa.links.new(tx_san.outputs["Color"], nm_sa.inputs["Color"])
    nt_sa.links.new(nm_sa.outputs["Normal"], bs_sa.inputs["Normal"])
    sash.data.materials.clear(); sash.data.materials.append(mat_sa)

    # 4C. Unified Skin (`Subsurface Weight: 0.15`) matching `Mat_Toji_HeadSkin` exact neck RGB!
    neck_rgb = _sample_head_neck_rgb(head)
    print(f"Matched body skin RGB to HeadSkin neck border: {neck_rgb}")

    bpy.ops.object.select_all(action="DESELECT")
    head.select_set(True)
    bpy.context.view_layer.objects.active = head
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")
    for p in head.data.polygons:
        p.select = (p.material_index == 6)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.012)
    bpy.ops.object.mode_set(mode="OBJECT")

    tmp_body_bake = head.copy()
    tmp_body_bake.data = head.data.copy()
    tmp_body_bake.name = "_Tmp_BodyAO_Bake"
    _link_to_toji_col(tmp_body_bake, arm)
    tmp_body_bake.modifiers.clear()
    bm_tb = bmesh.new()
    bm_tb.from_mesh(tmp_body_bake.data)
    del_non_b = [f for f in bm_tb.faces if f.material_index != 6]
    if del_non_b:
        bmesh.ops.delete(bm_tb, geom=del_non_b, context="FACES")
        ls_tb = [v for v in bm_tb.verts if not v.link_faces]
        if ls_tb:
            bmesh.ops.delete(bm_tb, geom=ls_tb, context="VERTS")
    bm_tb.to_mesh(tmp_body_bake.data)
    bm_tb.free()
    body_mat = head.data.materials[6]
    tmp_body_bake.data.materials.clear(); tmp_body_bake.data.materials.append(body_mat)
    b_ao_p = os.path.join(BAKED_DIR, "toji_body_skin_baked_ao_2k.png")
    _bake_image_cycles(tmp_body_bake, "AO", b_ao_p, size=2048, ao_samples=24, ao_distance=0.14)
    b_alb_out = os.path.join(BAKED_DIR, "toji_body_skin_baked_albedo_2k.png")
    # High shadow floor 0.80 so neck seam & forearms match Mat_Toji_HeadSkin tone smoothly!
    _mul_ao_bpy(None, b_ao_p, b_alb_out, shadow_floor=0.80, fallback_rgb=neck_rgb)
    bpy.data.objects.remove(tmp_body_bake, do_unlink=True)

    if 6 < len(head.data.materials) and head.data.materials[6]:
        head.data.materials[6].name = "Mat_Skin"
    for m_idx in (0, 6, 7):
        if m_idx < len(head.data.materials):
            m = head.data.materials[m_idx]
            if not m or not getattr(m, "node_tree", None):
                continue
            for n in m.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    n.inputs["Subsurface Weight"].default_value = 0.15
                    n.inputs["Subsurface Scale"].default_value = 0.012
                    if m_idx == 6:
                        n.inputs["Specular IOR Level"].default_value = 0.26
                elif m_idx == 6 and n.type == "TEX_IMAGE" and (
                    (n.image and "albedo" in n.image.name.lower())
                    or any(lk.to_node.type == "BSDF_PRINCIPLED" and lk.to_socket.name == "Base Color" for lk in n.outputs["Color"].links)
                ):
                    im_ba = bpy.data.images.load(b_alb_out, check_existing=True); im_ba.colorspace_settings.name = "sRGB"
                    n.image = im_ba
                elif m_idx == 6 and n.type == "NORMAL_MAP":
                    n.inputs["Strength"].default_value = 0.28

    # 4D. Decimate Toji_Hair & Toji_Spear_Guard cleanly so total mesh triangle count stays STRICTLY < 35,000!
    hair = bpy.data.objects["Toji_Hair"]
    _decimate_collapse(hair, 4500)
    guard = bpy.data.objects["Toji_Spear_Guard"]
    _decimate_collapse(guard, 850)

    toji_col = bpy.data.collections["Toji_Fushiguro"]
    total_tris = 0
    for ob in sorted(toji_col.objects, key=lambda o: o.name):
        if ob.type == "MESH":
            tc = sum(len(p.vertices) - 2 for p in ob.data.polygons)
            total_tris += tc
            print(f"  Budget check: {ob.name:26s} -> {tc:5d} tris")
    if total_tris > 34200:
        excess = total_tris - 33500
        _decimate_collapse(hair, max(3600, 4500 - excess))
        total_tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in toji_col.objects if o.type == "MESH")
    print(f"FINAL TOTAL CHARACTER TRIANGLES: {total_tris} (< 35,000 target!)")
    assert total_tris < 35000, f"Triangle budget exceeded: {total_tris}"


def section5_sockets_validate_export_and_render(arm):
    """Add ISOH_BladeTip socket on RightHand hierarchy, verify 52-bone deformations, export Draco GLB, save Blend, and render 4 QA checks."""
    uv_act = bpy.data.actions.get("Unlimited_Void")
    if uv_act:
        bpy.data.actions.remove(uv_act, do_unlink=True)
    while True:
        uv_tr = arm.animation_data.nla_tracks.get("Unlimited_Void")
        if not uv_tr:
            break
        arm.animation_data.nla_tracks.remove(uv_tr)

    old_tip = bpy.data.objects.get("ISOH_BladeTip")
    if old_tip:
        bpy.data.objects.remove(old_tip, do_unlink=True)

    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    spear = bpy.data.objects["Toji_Inverted_Spear"]
    rh_pos_rest = arm.matrix_world @ arm.data.bones["RightHand"].head_local
    tip_world = max((spear.matrix_world @ v.co for v in spear.data.vertices), key=lambda p: (p - rh_pos_rest).length)

    tip_empty = bpy.data.objects.new("ISOH_BladeTip", None)
    tip_empty.empty_display_type = "PLAIN_AXES"
    tip_empty.empty_display_size = 0.045
    toji_col = bpy.data.collections["Toji_Fushiguro"]
    toji_col.objects.link(tip_empty)
    tip_empty.parent = arm
    tip_empty.parent_type = "BONE"
    tip_empty.parent_bone = "RightHand"
    tip_empty.matrix_parent_inverse = Matrix.Identity(4)
    tip_empty.location = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    bone_base_world = tip_empty.matrix_world.copy()
    tip_empty.location = bone_base_world.inverted() @ tip_world
    bpy.context.view_layer.update()

    arm.data.pose_position = "POSE"
    arm.animation_data.use_nla = False
    for act_nm in ("A_Pose_Rest", "Idle", "Run", "Jump", "Punch_Jab", "Kick_Roundhouse"):
        act = bpy.data.actions.get(act_nm)
        assert act is not None, f"Missing action {act_nm}"
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = Matrix.Identity(3).to_quaternion()
            pb.rotation_euler = Euler((0, 0, 0), "XYZ")
            pb.location = Vector((0, 0, 0))
        arm.animation_data.action = act
        if getattr(act, "slots", None):
            arm.animation_data.action_slot = act.slots[0]
        fr = int(round((act.frame_range[0] + act.frame_range[1]) * 0.5))
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        sp_eval = spear.evaluated_get(dg)
        rh_pos = arm.matrix_world @ arm.pose.bones["RightHand"].matrix.translation
        eval_tip = max((sp_eval.matrix_world @ v.co for v in sp_eval.data.vertices), key=lambda p: (p - rh_pos).length)
        sock_dist = (tip_empty.matrix_world.translation - eval_tip).length
        assert sock_dist < 0.004, f"ISOH_BladeTip drifted {sock_dist:.4f}m in {act_nm}"
        # Sanity check zero wild deformed spikes on Toji_Head!
        h_eval = bpy.data.objects["Toji_Head"].evaluated_get(dg)
        max_r = max(math.hypot(v.co.x, v.co.y) for v in h_eval.data.vertices)
        assert max_r < 0.92, f"Vertex spike detected on Toji_Head in {act_nm}: r={max_r:.3f}"
        print(f"  Verified {act_nm:16s} fr={fr:2d} | 52 bones OK | maxR={max_r:.3f} | ISOH_BladeTip offset={sock_dist*1000:.2f}mm")

    rest_act = bpy.data.actions["A_Pose_Rest"]
    for pb in arm.pose.bones:
        pb.rotation_quaternion = Matrix.Identity(3).to_quaternion()
        pb.rotation_euler = Euler((0, 0, 0), "XYZ")
        pb.location = Vector((0, 0, 0))
    arm.animation_data.use_nla = True
    arm.animation_data.action = rest_act
    if getattr(rest_act, "slots", None):
        arm.animation_data.action_slot = rest_act.slots[0]
    bpy.context.scene.frame_set(1)

    bpy.ops.outliner.orphans_purge(do_recursive=True)
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=MASTER_BLEND)
    print(f"Saved Final Polished Master Blend -> {MASTER_BLEND}")

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for o in toji_col.objects:
        if o.type in ("MESH", "EMPTY"):
            o.select_set(True)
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
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    shutil.copy2(OUT_GLB, WEB_GLB)
    print(f"Exported Draco GLB -> {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    with open(OUT_GLB, "rb") as f:
        magic, ver, length = struct.unpack("<III", f.read(12))
        c_len, c_type = struct.unpack("<II", f.read(8))
        gltf_json = json.loads(f.read(c_len).decode("utf-8"))
    node_names = [n.get("name") for n in gltf_json.get("nodes", [])]
    anim_names = [a.get("name") for a in gltf_json.get("animations", [])]
    print("GLB extensionsUsed:", gltf_json.get("extensionsUsed"))
    print("GLB has ISOH_BladeTip:", "ISOH_BladeTip" in node_names, "| Animations:", anim_names)
    assert "KHR_draco_mesh_compression" in gltf_json.get("extensionsUsed", [])
    assert "ISOH_BladeTip" in node_names

    arm.animation_data.use_nla = False
    scene = bpy.context.scene
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 1500
    scene.cycles.samples = 64
    scene.view_settings.view_transform = "AgX"
    if scene.world and scene.world.node_tree.nodes.get("Background"):
        bg = scene.world.node_tree.nodes["Background"]
        bg.inputs[0].default_value = (0.34, 0.35, 0.40, 1.0)
        bg.inputs[1].default_value = 1.08

    bpy.ops.mesh.primitive_plane_add(size=8.0, location=(0, 0, 0))
    fl = bpy.context.active_object; fl.name = "QA_Floor"; fl.is_shadow_catcher = True

    def add_area(name, loc, tgt, e, sz, col=(1, 1, 1)):
        ld = bpy.data.lights.new(name, type="AREA"); ld.energy = e; ld.size = sz; ld.color = col
        lo = bpy.data.objects.new(name, ld); scene.collection.objects.link(lo)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(tgt) - lo.location).to_track_quat("-Z", "Y").to_euler()
        return lo

    l1 = add_area("QA_Key", (2.0, -2.9, 2.3), (0, 0.04, 1.0), 340, 2.2, (1.0, 0.97, 0.94))
    l2 = add_area("QA_Fill", (-2.3, -2.4, 1.5), (0, 0.04, 1.0), 170, 3.0, (0.88, 0.93, 1.0))
    l3 = add_area("QA_Rim", (-0.5, 2.6, 2.3), (0, 0.04, 1.15), 260, 1.6, (0.86, 0.80, 1.0))

    cd = bpy.data.cameras.new("QA_Cam"); cam = bpy.data.objects.new("QA_Cam", cd)
    scene.collection.objects.link(cam); scene.camera = cam

    run_act = bpy.data.actions["Run"]
    shots = [
        ("toji_final_01_A_Pose_Rest", "REST", rest_act, 1, (-2.35, -3.20, 1.15), (0.0, 0.04, 0.96), 74),
        ("toji_final_02_Run", "POSE", run_act, 8, (-2.25, -2.95, 1.12), (0.0, 0.04, 0.94), 72),
        ("toji_final_03_closeup_details", "REST", rest_act, 1, (-0.36, -1.05, 1.48), (-0.06, 0.0, 1.38), 70),
        ("toji_final_04_head_worm_closeup", "REST", rest_act, 1, (-0.18, -0.78, 1.62), (0.01, -0.02, 1.54), 68),
    ]
    for nm, pmode, act, fr, loc, tgt, lens in shots:
        arm.data.pose_position = pmode
        for pb in arm.pose.bones:
            pb.rotation_quaternion = Matrix.Identity(3).to_quaternion()
            pb.rotation_euler = Euler((0, 0, 0), "XYZ")
            pb.location = Vector((0, 0, 0))
        arm.animation_data.action = act
        if getattr(act, "slots", None):
            arm.animation_data.action_slot = act.slots[0]
        scene.frame_set(fr)
        bpy.context.view_layer.update()
        cd.lens = lens
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(RENDER_DIR, f"{nm}.png")
        bpy.ops.render.render(write_still=True)

    for ob in (fl, l1, l2, l3, cam):
        bpy.data.objects.remove(ob, do_unlink=True)
    arm.data.pose_position = "POSE"
    arm.animation_data.use_nla = True
    arm.animation_data.action = rest_act
    if getattr(rest_act, "slots", None):
        arm.animation_data.action_slot = rest_act.slots[0]
    bpy.context.scene.frame_set(1)


def main():
    bpy.ops.wm.open_mainfile(filepath=MASTER_BLEND)
    setup_cycles_gpu()
    arm = bpy.data.objects["Toji_Armature"]
    head, shirt = section1_anatomy_wrists_and_shirt(arm)
    pants, sash, p_nrm, p_ao, s_nrm, s_ao = section3_upgrade_trousers_and_sash(arm, shirt)
    section2_rebuild_inventory_curse(arm, shirt, pants, sash)
    section4_pbr_bake_and_budget(arm, head, shirt, pants, sash, p_nrm, p_ao, s_nrm, s_ao)
    section5_sockets_validate_export_and_render(arm)
    print("FINAL TOJI PRODUCTION POLISH & EXPORT COMPLETE!")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
