"""Build Gojo Satoru master Blender scene, high-to-low PBR bakes, sculpted parts, and test renders."""
import math
import subprocess
import sys
from pathlib import Path

import bpy
import bmesh
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import gojo_parts as GP  # noqa: E402

RAW_GLB = HERE / "raw_meshes" / "gojo_2mv_shape.glb"
TEX_DIR = HERE / "textures"
OUT_DIR = HERE / "renders"
OUT_DIR.mkdir(parents=True, exist_ok=True)
TEX_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_cycles(samples: int = 48, res=(960, 1200)) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type == "OPTIX")
    scene.cycles.device = "GPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_use_gpu = True
    scene.cycles.max_bounces = 6
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"


def load_and_normalize_raw():
    """Import raw 402k-face multi-view mesh and normalize to 1.90m height at origin."""
    bpy.ops.import_scene.gltf(filepath=str(RAW_GLB))
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.context.scene.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)

    obj = meshes[0]
    obj.name = "Gojo_Body_High"
    vs = [v.co for v in obj.data.vertices]
    min_v = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    max_v = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    scale = 1.90 / max(max_v.z - min_v.z, 1e-4)
    cx = 0.5 * (min_v.x + max_v.x)
    cy = 0.5 * (min_v.y + max_v.y)
    cz = min_v.z
    for v in obj.data.vertices:
        v.co = Vector(((v.co.x - cx) * scale, (v.co.y - cy) * scale, (v.co.z - cz) * scale))
    obj.data.update()
    return obj


def sculpt_highpoly_body(obj) -> tuple[Vector, Vector]:
    """Slice off fused AI hands cleanly with bisect_plane, tuck AI hair, and sculpt face/eye sockets."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()

    # 1. Clean plane bisect at wrist cuff so sleeve openings have razor-smooth circular edge loops!
    sh_l = Vector((0.20, 0.06, 1.40))
    wr_l = Vector((0.46, 0.01, 1.03))
    u_l = (wr_l - sh_l).normalized()
    cut_l = sh_l + u_l * 0.442

    sh_r = Vector((-0.20, 0.06, 1.40))
    wr_r = Vector((-0.46, 0.01, 1.03))
    u_r = (wr_r - sh_r).normalized()
    cut_r = sh_r + u_r * 0.442

    for side_sign, cut_p, u_dir in [(1.0, cut_l, u_l), (-1.0, cut_r, u_r)]:
        # Select only arm geometry on this side past elbow so bisect never touches torso/hips
        arm_geom = [
            g for g in list(bm.verts) + list(bm.edges) + list(bm.faces)
            if (
                (isinstance(g, bmesh.types.BMVert) and g.co.x * side_sign > 0.36 and g.co.z < 1.25)
                or (isinstance(g, bmesh.types.BMEdge) and any(v.co.x * side_sign > 0.36 and v.co.z < 1.25 for v in g.verts))
                or (isinstance(g, bmesh.types.BMFace) and any(v.co.x * side_sign > 0.36 and v.co.z < 1.25 for v in g.verts))
            )
        ]
        if arm_geom:
            bmesh.ops.bisect_plane(
                bm,
                geom=arm_geom,
                dist=0.0001,
                plane_co=cut_p,
                plane_no=u_dir,
                clear_outer=True,
                clear_inner=False,
            )
        bm.verts.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        b_edges = [
            e for e in bm.edges
            if e.is_boundary and (e.verts[0].co.x * side_sign > 0.35) and e.verts[0].co.z < 1.25
        ]
        if b_edges:
            b_verts = list({v for e in b_edges for v in e.verts})
            c_ring = sum((v.co for v in b_verts), Vector()) / len(b_verts)
            res = bmesh.ops.extrude_edge_only(bm, edges=b_edges)
            ext_verts = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
            ext_edges = [g for g in res["geom"] if isinstance(g, bmesh.types.BMEdge)]
            for v in ext_verts:
                v.co = c_ring + (v.co - c_ring) * 0.72 - u_dir * 0.016
            bmesh.ops.edgeloop_fill(bm, edges=ext_edges)

    bm.verts.ensure_lookup_table()

    # 2. Tuck lumpy AI hair crown/back inward beneath Gojo_Scalp + Gojo_Hair_Spikes
    hair_center = Vector((0.0, 0.014, 1.755))
    for v in bm.verts:
        p = v.co
        if p.z > 1.746 or (p.z > 1.646 and p.y > 0.025):
            in_ear = (abs(p.x) > 0.078 and 1.675 < p.z < 1.740 and -0.035 < p.y < 0.035)
            if not in_ear:
                d = p - hair_center
                w_top = max(0.0, min(1.0, (p.z - 1.746) / 0.020))
                w_back = max(0.0, min(1.0, (p.y - 0.025) / 0.026)) * max(0.0, min(1.0, (p.z - 1.646) / 0.024))
                w = max(w_top, w_back)
                target_r = min(d.length, 0.072)
                if d.length > 1e-5:
                    p_shrunk = hair_center + d.normalized() * target_r
                    v.co = p.lerp(p_shrunk, w)

    # 3. Sculpt smooth forehead/cheek base + deep anatomical eye sockets + nose bridge + smirk
    face_verts = []
    for v in bm.verts:
        p = v.co
        if abs(p.x) < 0.080 and p.y < -0.045 and 1.645 < p.z < 1.775:
            if 1.706 < p.z < 1.772:
                t_b = math.sin(min(1.0, max(0.0, (p.z - 1.706) / 0.066)) * math.pi)
                t_x = math.exp(-((p.x / 0.072) ** 2))
                target_y = -0.096 + 0.018 * ((p.x / 0.075) ** 2)
                if p.y < target_y:
                    p.y = p.y * (1.0 - 0.78 * t_b * t_x) + target_y * (0.78 * t_b * t_x)

            # Deep anatomical eye sockets at x = ±0.029, z = 1.734 so eyeballs sit cleanly inside eyelids!
            for ex in (-0.029, 0.029):
                dx = (p.x - ex) / 0.0170
                dz = (p.z - 1.734) / 0.0102
                r2 = dx * dx + dz * dz
                if r2 < 2.6:
                    sock = math.exp(-r2 * 1.30)
                    p.y += 0.0195 * sock

            # Sleek anime nose bridge (narrower & cleaner tip)
            if 1.688 < p.z < 1.746 and abs(p.x) < 0.018:
                nz_t = (p.z - 1.688) / 0.058
                ridge = math.exp(-((p.x / 0.0055) ** 2)) * math.sin(nz_t * math.pi)
                # Slightly narrow nose wings for sleek anime nose
                p.x *= 0.86 if abs(p.x) < 0.014 else 1.0
                p.y -= 0.0072 * ridge

            # Smirk mouth crease
            if abs(p.x) < 0.024 and 1.658 < p.z < 1.678:
                smirk_z = 1.668 + 0.0042 * ((p.x / 0.020) ** 2)
                dm = math.exp(-(((p.z - smirk_z) / 0.0020) ** 2)) * math.exp(-((p.x / 0.018) ** 2))
                p.y += 0.0028 * dm

            face_verts.append(v)

    if face_verts:
        bmesh.ops.smooth_vert(bm, verts=face_verts, factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    wrist_l = sh_l + u_l * 0.448
    wrist_r = sh_r + u_r * 0.448
    return wrist_l, wrist_r


def create_game_body_and_bake(high_obj):
    """Decimate Gojo_Body_High -> Gojo_Body_Outfit (~34k tris), UV unwrap, and bake Normal + AO + Pos."""
    low_obj = high_obj.copy()
    low_obj.data = high_obj.data.copy()
    low_obj.name = "Gojo_Body_Outfit"
    bpy.context.collection.objects.link(low_obj)

    dec = low_obj.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = 0.088  # ~35,000 triangles: ideal Free Fire / BGMI hero density
    bpy.context.view_layer.objects.active = low_obj
    bpy.ops.object.modifier_apply(modifier=dec.name)

    for p in low_obj.data.polygons:
        p.use_smooth = True

    # Clean UV unwrap
    bpy.ops.object.select_all(action="DESELECT")
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.005)
    bpy.ops.object.mode_set(mode="OBJECT")

    print(
        f"Gojo_Body_Outfit decimated: verts={len(low_obj.data.vertices)} tris={sum(len(p.vertices)-2 for p in low_obj.data.polygons)}",
        flush=True,
    )

    # Set up Cycles GPU bake onto 2048x2048 images
    setup_cycles(samples=16, res=(512, 512))
    scene = bpy.context.scene
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = 0.006
    scene.render.bake.max_ray_distance = 0.018
    scene.render.bake.margin = 6

    bake_mat = bpy.data.materials.new("BakeTmp")
    bake_mat.use_nodes = True
    nt = bake_mat.node_tree
    nt.nodes.clear()
    out_n = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf_n = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf_n.outputs["BSDF"], out_n.inputs["Surface"])

    # Bake 1: Tangent-Space Normal Map (Selected High -> Active Low)
    img_norm = bpy.data.images.new("gojo_body_normal_raw", width=2048, height=2048)
    img_norm.colorspace_settings.name = "Non-Color"
    tex_n = nt.nodes.new("ShaderNodeTexImage")
    tex_n.image = img_norm
    nt.nodes.active = tex_n

    low_obj.data.materials.clear()
    low_obj.data.materials.append(bake_mat)

    bpy.ops.object.select_all(action="DESELECT")
    high_obj.hide_render = False
    high_obj.hide_viewport = False
    high_obj.select_set(True)
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT")
    img_norm.filepath_raw = str(TEX_DIR / "gojo_body_normal_raw.png")
    img_norm.file_format = "PNG"
    img_norm.save()
    print("Baked gojo_body_normal_raw.png", flush=True)

    # Bake 2: Ambient Occlusion (High -> Low)
    img_ao = bpy.data.images.new("gojo_body_ao", width=2048, height=2048)
    img_ao.colorspace_settings.name = "Non-Color"
    tex_n.image = img_ao
    bpy.ops.object.bake(type="AO")
    img_ao.filepath_raw = str(TEX_DIR / "gojo_body_ao.png")
    img_ao.file_format = "PNG"
    img_ao.save()
    print("Baked gojo_body_ao.png", flush=True)

    # Bake 3: World Position (X, Y, Z) onto Low UVs using Emission shader on Low mesh
    # Encode X in [-0.7, 0.7] -> [0,1], Y in [-0.35, 0.35] -> [0,1], Z in [0.0, 1.95] -> [0,1]
    pos_mat = bpy.data.materials.new("BakePos")
    pos_mat.use_nodes = True
    pnt = pos_mat.node_tree
    pnt.nodes.clear()
    p_out = pnt.nodes.new("ShaderNodeOutputMaterial")
    p_emit = pnt.nodes.new("ShaderNodeEmission")
    p_geom = pnt.nodes.new("ShaderNodeNewGeometry")
    p_sep = pnt.nodes.new("ShaderNodeSeparateXYZ")
    p_comb = pnt.nodes.new("ShaderNodeCombineColor")

    def map_range(src_sock, from_min, from_max):
        mr = pnt.nodes.new("ShaderNodeMapRange")
        mr.clamp = True
        mr.inputs["From Min"].default_value = from_min
        mr.inputs["From Max"].default_value = from_max
        pnt.links.new(src_sock, mr.inputs["Value"])
        return mr.outputs["Result"]

    pnt.links.new(p_geom.outputs["Position"], p_sep.inputs["Vector"])
    pnt.links.new(map_range(p_sep.outputs["X"], -0.70, 0.70), p_comb.inputs["Red"])
    pnt.links.new(map_range(p_sep.outputs["Y"], -0.35, 0.35), p_comb.inputs["Green"])
    pnt.links.new(map_range(p_sep.outputs["Z"], 0.00, 1.95), p_comb.inputs["Blue"])
    pnt.links.new(p_comb.outputs["Color"], p_emit.inputs["Color"])
    pnt.links.new(p_emit.outputs["Emission"], p_out.inputs["Surface"])

    img_pos = bpy.data.images.new("gojo_body_pos", width=2048, height=2048, float_buffer=True)
    img_pos.colorspace_settings.name = "Non-Color"
    ptex = pnt.nodes.new("ShaderNodeTexImage")
    ptex.image = img_pos
    pnt.nodes.active = ptex

    low_obj.data.materials.clear()
    low_obj.data.materials.append(pos_mat)
    scene.render.bake.use_selected_to_active = False
    bpy.ops.object.select_all(action="DESELECT")
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj
    bpy.ops.object.bake(type="EMIT")
    img_pos.filepath_raw = str(TEX_DIR / "gojo_body_pos.exr")
    img_pos.file_format = "OPEN_EXR"
    img_pos.save()
    print("Baked gojo_body_pos.exr", flush=True)

    # Also bake World Normal onto 2048x2048 to separate upward/front/side details cleanly
    nrm_mat = bpy.data.materials.new("BakeWorldNrm")
    nrm_mat.use_nodes = True
    nnt = nrm_mat.node_tree
    nnt.nodes.clear()
    n_out = nnt.nodes.new("ShaderNodeOutputMaterial")
    n_emit = nnt.nodes.new("ShaderNodeEmission")
    n_geom = nnt.nodes.new("ShaderNodeNewGeometry")
    n_vec = nnt.nodes.new("ShaderNodeVectorMath")
    n_vec.operation = "MULTIPLY_ADD"
    n_vec.inputs[1].default_value = (0.5, 0.5, 0.5)
    n_vec.inputs[2].default_value = (0.5, 0.5, 0.5)
    nnt.links.new(n_geom.outputs["Normal"], n_vec.inputs[0])
    nnt.links.new(n_vec.outputs["Vector"], n_emit.inputs["Color"])
    nnt.links.new(n_emit.outputs["Emission"], n_out.inputs["Surface"])

    img_wn = bpy.data.images.new("gojo_body_wn", width=2048, height=2048)
    img_wn.colorspace_settings.name = "Non-Color"
    wtex = nnt.nodes.new("ShaderNodeTexImage")
    wtex.image = img_wn
    nnt.nodes.active = wtex
    low_obj.data.materials.clear()
    low_obj.data.materials.append(nrm_mat)
    bpy.ops.object.bake(type="EMIT")
    img_wn.filepath_raw = str(TEX_DIR / "gojo_body_wn.png")
    img_wn.file_format = "PNG"
    img_wn.save()

    # Copy raw float pixel buffer from img_pos directly for Python map synthesis!
    pos_arr = np.array(img_pos.pixels[:], dtype=np.float32).reshape(2048, 2048, 4)
    # Blender image pixels are bottom-to-top; flip vertically to match PNG row order
    pos_arr = np.flipud(pos_arr)
    np.save(str(TEX_DIR / "gojo_body_pos.npy"), pos_arr)

    # Remove highpoly helper mesh from final scene (saved in memory or delete)
    bpy.data.objects.remove(high_obj, do_unlink=True)
    return low_obj


def synthesize_pbr_maps() -> None:
    """Invoke system Python to synthesize 2048px Albedo/Roughness/Normal from baked buffers."""
    subprocess.run(["python", str(HERE / "synthesize_gojo_maps.py")], check=True)


def assign_materials(body_obj, hand_l, hand_r, eyes_parts, blindfold_obj, hair_parts, button_obj) -> None:
    """Create and assign crisp PBR materials for every part of Gojo Satoru."""
    def new_mat(name):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        return m, m.node_tree, m.node_tree.nodes["Principled BSDF"]

    def load_tex(fname, colorspace="sRGB"):
        img = bpy.data.images.load(str(TEX_DIR / fname), check_existing=True)
        img.colorspace_settings.name = colorspace
        return img

    # 1. Body/Outfit Unified PBR Material
    mat_body, nt, bsdf = new_mat("Mat_Gojo_Body")
    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.image = load_tex("gojo_body_albedo.png", "sRGB")
    nt.links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])

    tex_rgh = nt.nodes.new("ShaderNodeTexImage")
    tex_rgh.image = load_tex("gojo_body_roughness.png", "Non-Color")
    nt.links.new(tex_rgh.outputs["Color"], bsdf.inputs["Roughness"])

    tex_nrm = nt.nodes.new("ShaderNodeTexImage")
    tex_nrm.image = load_tex("gojo_body_normal.png", "Non-Color")
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.85
    nt.links.new(tex_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    body_obj.data.materials.clear()
    body_obj.data.materials.append(mat_body)

    # 2. Hands Skin Material (exact match to face/neck skin tone + subtle SSS)
    mat_skin, nt_s, bsdf_s = new_mat("Mat_Gojo_Skin")
    bsdf_s.inputs["Base Color"].default_value = (0.83, 0.56, 0.45, 1.0)  # sRGB ~ (234,193,173)
    bsdf_s.inputs["Roughness"].default_value = 0.56
    if "Subsurface Weight" in bsdf_s.inputs:
        bsdf_s.inputs["Subsurface Weight"].default_value = 0.15
        bsdf_s.inputs["Subsurface Scale"].default_value = 0.015
    for h in (hand_l, hand_r):
        h.data.materials.clear()
        h.data.materials.append(mat_skin)

    # 3. Six Eyes Glowing Cyan Material
    mat_eye, nt_e, bsdf_e = new_mat("Mat_Gojo_SixEyes")
    t_ea = nt_e.nodes.new("ShaderNodeTexImage")
    t_ea.image = load_tex("six_eyes_albedo.png", "sRGB")
    t_ee = nt_e.nodes.new("ShaderNodeTexImage")
    t_ee.image = load_tex("six_eyes_emissive.png", "sRGB")
    nt_e.links.new(t_ea.outputs["Color"], bsdf_e.inputs["Base Color"])
    bsdf_e.inputs["Roughness"].default_value = 0.08
    if "Coat Weight" in bsdf_e.inputs:
        bsdf_e.inputs["Coat Weight"].default_value = 0.90
        bsdf_e.inputs["Coat Roughness"].default_value = 0.03
    if "Emission Color" in bsdf_e.inputs:
        nt_e.links.new(t_ee.outputs["Color"], bsdf_e.inputs["Emission Color"])
        bsdf_e.inputs["Emission Strength"].default_value = 1.85

    # Eyelashes (deep charcoal-navy) & Silver-White Brows
    mat_lash, _, bsdf_l = new_mat("Mat_Gojo_Eyelash")
    bsdf_l.inputs["Base Color"].default_value = (0.04, 0.045, 0.06, 1.0)
    bsdf_l.inputs["Roughness"].default_value = 0.45

    mat_brow, _, bsdf_br = new_mat("Mat_Gojo_Hair")
    # Silver-white hair with soft cool lavender-gray root gradient via UV Y
    nt_h = mat_brow.node_tree
    uv_n = nt_h.nodes.new("ShaderNodeTexCoord")
    sep_uv = nt_h.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt_h.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.15
    ramp.color_ramp.elements[0].color = (0.46, 0.48, 0.58, 1.0)  # cool shadow roots
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (0.90, 0.92, 0.97, 1.0)  # crisp silver-white tips
    nt_h.links.new(uv_n.outputs["UV"], sep_uv.inputs["Vector"])
    nt_h.links.new(sep_uv.outputs["Y"], ramp.inputs["Fac"])
    nt_h.links.new(ramp.outputs["Color"], bsdf_br.inputs["Base Color"])
    bsdf_br.inputs["Roughness"].default_value = 0.38
    if "Anisotropic" in bsdf_br.inputs:
        bsdf_br.inputs["Anisotropic"].default_value = 0.55

    for obj in eyes_parts:
        obj.data.materials.clear()
        if "Eye_" in obj.name:
            obj.data.materials.append(mat_eye)
        elif "Eyelash_" in obj.name:
            obj.data.materials.append(mat_lash)
        elif "Eyelid_" in obj.name:
            obj.data.materials.append(mat_skin)
        else:
            obj.data.materials.append(mat_brow)

    for obj in hair_parts:
        obj.data.materials.clear()
        obj.data.materials.append(mat_brow)

    # 4. Blindfold Matte Cotton Wrap Material
    mat_bf, nt_bf, bsdf_bf = new_mat("Mat_Gojo_Blindfold")
    bsdf_bf.inputs["Base Color"].default_value = (0.018, 0.019, 0.022, 1.0)
    bsdf_bf.inputs["Roughness"].default_value = 0.86
    t_bfn = nt_bf.nodes.new("ShaderNodeTexImage")
    t_bfn.image = load_tex("blindfold_weave_normal.png", "Non-Color")
    nm_bf = nt_bf.nodes.new("ShaderNodeNormalMap")
    nm_bf.inputs["Strength"].default_value = 0.65
    nt_bf.links.new(t_bfn.outputs["Color"], nm_bf.inputs["Color"])
    nt_bf.links.new(nm_bf.outputs["Normal"], bsdf_bf.inputs["Normal"])
    blindfold_obj.data.materials.clear()
    blindfold_obj.data.materials.append(mat_bf)

    # 5. Spiral Metallic Jujutsu High Button
    mat_btn, _, bsdf_bt = new_mat("Mat_Gojo_SilverButton")
    bsdf_bt.inputs["Base Color"].default_value = (0.72, 0.73, 0.76, 1.0)
    bsdf_bt.inputs["Metallic"].default_value = 0.94
    bsdf_bt.inputs["Roughness"].default_value = 0.24
    button_obj.data.materials.clear()
    button_obj.data.materials.append(mat_btn)


def add_showcase_lighting() -> None:
    world = bpy.data.worlds.new("GojoShowcase")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.14, 0.16, 0.21, 1.0)
    bg.inputs[1].default_value = 1.0

    # Neutral dark studio backdrop floor
    bpy.ops.mesh.primitive_plane_add(size=12.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    floor.name = "Studio_Floor"
    m_f = bpy.data.materials.new("Mat_Floor")
    m_f.use_nodes = True
    bsdf_f = m_f.node_tree.nodes["Principled BSDF"]
    bsdf_f.inputs["Base Color"].default_value = (0.10, 0.11, 0.14, 1.0)
    bsdf_f.inputs["Roughness"].default_value = 0.65
    floor.data.materials.append(m_f)

    def area(name, loc, target, energy, size, color=(1, 1, 1)):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    area("Key_Light", (2.1, -2.5, 2.3), (0.0, 0.0, 1.05), 220.0, 1.5, (1.0, 0.98, 0.95))
    area("Fill_Light", (-2.4, -1.9, 1.4), (0.0, 0.0, 1.05), 95.0, 2.0, (0.85, 0.92, 1.0))
    area("Rim_Light", (-0.3, 2.6, 2.2), (0.0, 0.0, 1.30), 190.0, 1.4, (0.75, 0.90, 1.0))


def render_qa_shots(blindfold_obj, bangs_obj) -> None:
    setup_cycles(samples=40, res=(900, 1125))
    add_showcase_lighting()

    cam_data = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    def shoot(fname, loc, tgt, lens, res=(900, 1125)):
        bpy.context.scene.render.resolution_x = res[0]
        bpy.context.scene.render.resolution_y = res[1]
        cam_data.lens = lens
        cam.location = loc
        cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.render.filepath = str(OUT_DIR / fname)
        bpy.ops.render.render(write_still=True)

    # Masked turnaround shots
    blindfold_obj.hide_render = False
    bangs_obj.hide_render = True
    shoot("gojo_01_front.png", (0.0, -3.1, 0.98), (0.0, 0.0, 0.96), 52)
    shoot("gojo_02_back.png", (0.0, 3.1, 0.98), (0.0, 0.0, 0.96), 52)
    shoot("gojo_03_side.png", (-3.1, 0.0, 0.98), (0.0, 0.0, 0.96), 52)
    shoot("gojo_04_three_quarter.png", (2.0, -2.5, 1.25), (0.0, 0.0, 0.96), 52)
    shoot("gojo_05_head_masked.png", (0.18, -0.68, 1.73), (0.0, 0.0, 1.72), 68, (900, 900))
    shoot("gojo_06_hand_detail.png", (0.56, -0.52, 1.02), (0.48, 0.0, 0.94), 72, (900, 900))

    # Unmasked Six Eyes close-up!
    blindfold_obj.hide_render = True
    bangs_obj.hide_render = False
    shoot("gojo_07_head_unmasked_six_eyes.png", (0.08, -0.66, 1.73), (0.0, 0.0, 1.72), 68, (900, 900))

    # Restore Masked default for master file
    blindfold_obj.hide_render = False
    bangs_obj.hide_render = True


def main() -> None:
    clear_scene()
    high_obj = load_and_normalize_raw()
    wrist_l, wrist_r = sculpt_highpoly_body(high_obj)

    body_obj = create_game_body_and_bake(high_obj)
    synthesize_pbr_maps()

    # Build crisp modular character sub-parts
    sh_l = Vector((0.20, 0.06, 1.40))
    sh_r = Vector((-0.20, 0.06, 1.40))
    arm_l = (wrist_l - sh_l).normalized()
    arm_r = (wrist_r - sh_r).normalized()

    hand_l = GP.build_sculpted_hand("L", wrist_l, arm_l)
    hand_r = GP.build_sculpted_hand("R", wrist_r, arm_r)

    head_center = Vector((0.0, 0.004, 1.736))
    eye_l = Vector((0.029, -0.084, 1.734))
    eye_r = Vector((-0.029, -0.084, 1.734))
    eyes_parts = GP.build_eyes_and_brows(eye_l, eye_r, eye_radius=0.0135)
    hair_parts = GP.build_gojo_hair(head_center)
    blindfold_obj = GP.build_blindfold(head_center, [body_obj, hair_parts[0]])
    button_obj = GP.build_spiral_button(Vector((-0.025, -0.089, 1.600)))

    assign_materials(body_obj, hand_l, hand_r, eyes_parts, blindfold_obj, hair_parts, button_obj)

    # Save unrigged sculpted master checkpoint before rigging
    bpy.ops.wm.save_as_mainfile(filepath=str(HERE / "Gojo_Satoru_Sculpted.blend"))
    print("Saved Gojo_Satoru_Sculpted.blend", flush=True)

    render_qa_shots(blindfold_obj, hair_parts[2])
    print("ALL QA RENDERS COMPLETE.", flush=True)


if __name__ == "__main__":
    main()
