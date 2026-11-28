import math
import os
import sys
import traceback
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

BASE_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98"
TEX_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\textures_2k"
OUT_BLEND = r"d:\Animations\jjk_game\blender\gojo_satoru\Gojo_Satoru_Master.blend"
OUT_GLB = r"d:\Animations\jjk_game\blender\gojo_satoru\gojo_satoru_game.glb"
RENDER_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\renders_v2"
os.makedirs(RENDER_DIR, exist_ok=True)


def load_img(name, colorspace="sRGB"):
    path = os.path.join(TEX_DIR, name)
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def make_pbr_mat(name, albedo_file, normal_file=None, rough_file=None, rough_val=0.5,
                 spec=0.35, metallic=0.0, sss=0.0, sss_scale=0.012, sss_radius=(0.8, 0.35, 0.22),
                 sheen=0.0, sheen_tint=(0.8, 0.85, 0.95, 1.0), aniso=0.0, coat=0.0, coat_rough=0.05,
                 emi_file=None, emi_strength=0.0, normal_str=0.85, flat_color=None):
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
        bsdf.inputs["Subsurface Scale"].default_value = sss_scale
        bsdf.inputs["Subsurface Radius"].default_value = sss_radius
    if sheen > 0:
        bsdf.inputs["Sheen Weight"].default_value = sheen
        bsdf.inputs["Sheen Roughness"].default_value = 0.65
        bsdf.inputs["Sheen Tint"].default_value = sheen_tint
    if aniso > 0:
        bsdf.inputs["Anisotropic"].default_value = aniso
    if coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = coat_rough

    if flat_color is not None:
        bsdf.inputs["Base Color"].default_value = flat_color
    elif albedo_file:
        tex_a = nt.nodes.new("ShaderNodeTexImage")
        tex_a.image = load_img(albedo_file, "sRGB")
        nt.links.new(tex_a.outputs["Color"], bsdf.inputs["Base Color"])

    if rough_file:
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = load_img(rough_file, "Non-Color")
        nt.links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = rough_val

    if normal_file:
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = load_img(normal_file, "Non-Color")
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_str
        nt.links.new(tex_n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    if emi_file and emi_strength > 0:
        tex_e = nt.nodes.new("ShaderNodeTexImage")
        tex_e.image = load_img(emi_file, "sRGB")
        nt.links.new(tex_e.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emi_strength

    return mat


def get_components(bm):
    visited = set()
    comps = []
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        if f.index in visited:
            continue
        st = [f]
        comp = []
        visited.add(f.index)
        while st:
            cur = st.pop()
            comp.append(cur)
            for v in cur.verts:
                for nf in v.link_faces:
                    if nf.index not in visited:
                        visited.add(nf.index)
                        st.append(nf)
        comps.append(comp)
    return comps


def build_materials():
    return {
        "uniform": make_pbr_mat(
            "Mat_Uniform_Cloth",
            "uniform_albedo.png",
            "uniform_normal.png",
            "uniform_roughness.png",
            spec=0.22,
            sheen=0.14,
            sheen_tint=(0.14, 0.17, 0.26, 1.0),
            normal_str=0.80,
        ),
        "skin": make_pbr_mat(
            "Mat_Skin",
            "face_skin_albedo.png",
            "face_skin_normal.png",
            "face_skin_roughness.png",
            spec=0.26,
            sss=0.12,
            sss_scale=0.010,
            sss_radius=(0.85, 0.35, 0.22),
            normal_str=0.65,
        ),
        "eyes": make_pbr_mat(
            "Mat_SixEyes",
            "six_eyes_albedo.png",
            rough_val=0.07,
            spec=0.68,
            coat=0.90,
            coat_rough=0.025,
            emi_file="six_eyes_emission.png",
            emi_strength=1.25,
        ),
        "lashes": make_pbr_mat(
            "Mat_Eyelashes_Silver",
            None,
            rough_val=0.66,
            spec=0.18,
            sss=0.08,
            sss_scale=0.005,
            flat_color=(0.76, 0.80, 0.88, 1.0),
        ),
        "brows": make_pbr_mat(
            "Mat_Eyebrows_Silver",
            None,
            rough_val=0.68,
            spec=0.18,
            flat_color=(0.68, 0.72, 0.82, 1.0),
        ),
        "mouth": make_pbr_mat(
            "Mat_Mouth_Inner",
            "face_skin_albedo.png",
            rough_val=0.45,
            spec=0.30,
        ),
        "undercap": make_pbr_mat(
            "Mat_UnderHair_Cap",
            None,
            rough_val=0.88,
            spec=0.08,
            flat_color=(0.45, 0.49, 0.60, 1.0),
        ),
        "hair": make_pbr_mat(
            "Mat_Hair_Gojo",
            "hair_albedo.png",
            "hair_normal.png",
            "hair_roughness.png",
            spec=0.35,
            aniso=0.42,
            sss=0.10,
            sss_scale=0.008,
            sss_radius=(0.75, 0.82, 0.95),
            sheen=0.18,
            sheen_tint=(0.85, 0.90, 1.0, 1.0),
            normal_str=0.85,
        ),
        "blindfold": make_pbr_mat(
            "Mat_Blindfold_Cloth",
            "blindfold_albedo.png",
            "blindfold_normal.png",
            "blindfold_roughness.png",
            spec=0.16,
            sheen=0.20,
            sheen_tint=(0.16, 0.16, 0.20, 1.0),
            normal_str=0.72,
        ),
        "shoes": make_pbr_mat(
            "Mat_Shoes_Leather",
            "shoes_albedo.png",
            "shoes_normal.png",
            "shoes_roughness.png",
            spec=0.48,
            normal_str=0.60,
        ),
        "button": make_pbr_mat(
            "Mat_Spiral_Button",
            None,
            rough_val=0.28,
            spec=0.60,
            metallic=0.92,
            flat_color=(0.48, 0.51, 0.58, 1.0),
        ),
        "button_recess": make_pbr_mat(
            "Mat_Spiral_Button_Recess",
            None,
            rough_val=0.52,
            spec=0.40,
            metallic=0.75,
            flat_color=(0.08, 0.09, 0.12, 1.0),
        ),
    }


def separate_face_materials(face_obj, mats):
    face_obj.data.materials.clear()
    slot_names = ["skin", "eyes", "lashes", "brows", "mouth", "undercap"]
    for sn in slot_names:
        face_obj.data.materials.append(mats[sn])
    idx_map = {sn: i for i, sn in enumerate(slot_names)}

    bm = bmesh.new()
    bm.from_mesh(face_obj.data)
    uv = bm.loops.layers.uv.active
    for c in get_components(bm):
        uvs = [l[uv].uv for f in c for l in f.loops]
        pts = [v.co for f in c for v in f.verts]
        umin, vmin = min(u.x for u in uvs), min(u.y for u in uvs)
        umax, vmax = max(u.x for u in uvs), max(u.y for u in uvs)
        zmin, zmax = min(p.z for p in pts), max(p.z for p in pts)
        ymin, ymax = min(p.y for p in pts), max(p.y for p in pts)
        xmax = max(abs(p.x) for p in pts)
        nf = len(c)

        # Eyeballs
        if nf >= 100 and 0.06 <= umin and umax <= 0.20 and 0.86 <= vmin and vmax <= 1.0 and 1.585 <= zmin <= 1.63:
            target = "eyes"
        # Back under-hair scalp cap
        elif 0.37 <= umin and umax <= 0.495 and 0.48 <= vmin and vmax <= 0.53 and ymin > 0.04:
            target = "undercap"
        # Inner mouth & teeth
        elif nf <= 110 and zmax <= 1.582 and xmax <= 0.032 and ymin > -0.032:
            target = "mouth"
        # Eyebrows / upper eye lid brow cards (zmax >= 1.613, small face strips with uv in 0.16..0.21, 0.75..0.84)
        elif nf <= 90 and 0.165 <= umin and umax <= 0.205 and 0.75 <= vmin and vmax <= 0.845:
            target = "brows"
        # Eyelashes (small components near eye z=[1.592..1.622], y < 0.0)
        elif nf <= 170 and 1.590 <= zmin and zmax <= 1.625 and ymax <= 0.002:
            target = "lashes"
        else:
            target = "skin"

        mi = idx_map[target]
        for f in c:
            f.material_index = mi
    bm.to_mesh(face_obj.data)
    bm.free()


def split_hands_and_shoes(hand_obj, mats):
    """Split shoes (z < 0.4) into Gojo_Shoes object with dedicated leather material."""
    bpy.context.view_layer.objects.active = hand_obj
    bpy.ops.object.select_all(action="DESELECT")
    hand_obj.select_set(True)
    bm = bmesh.new()
    bm.from_mesh(hand_obj.data)
    for f in bm.faces:
        f.select = all(v.co.z < 0.40 for v in f.verts)
    bm.to_mesh(hand_obj.data)
    bm.free()

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")

    # Find newly separated shoes object
    shoes_obj = next(o for o in bpy.context.selected_objects if o != hand_obj)
    shoes_obj.name = "Gojo_Shoes"
    shoes_obj.data.name = "Gojo_Shoes_Mesh"
    shoes_obj.data.materials.clear()
    shoes_obj.data.materials.append(mats["shoes"])

    hand_obj.name = "Gojo_Hands"
    hand_obj.data.materials.clear()
    hand_obj.data.materials.append(mats["skin"])
    return hand_obj, shoes_obj


def refine_blindfold(bf_obj, mats):
    """Weld center nose-bridge seam, unwrap yanzhao cleanly, prevent lash poke-through."""
    bf_obj.name = "Gojo_Blindfold"
    bm = bmesh.new()
    bm.from_mesh(bf_obj.data)
    bm.verts.ensure_lookup_table()
    # Weld split left/right midline vertices cleanly BEFORE displacement/subsurf!
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    uv = bm.loops.layers.uv.active or bm.loops.layers.uv.new("UV0")

    head_c = Vector((0.0, 0.045, 1.618))
    for v in bm.verts:
        # 2.3mm outward clearance across eye sockets/temples so eyelashes never clip through!
        offset = 0.0023 if v.co.y < 0.025 else 0.0010
        v.co += v.normal * offset

    zs = [v.co.z for v in bm.verts]
    zmin, zmax = min(zs), max(zs)
    for f in bm.faces:
        angles = []
        for l in f.loops:
            d = l.vert.co - head_c
            a = math.atan2(d.x, -d.y)
            angles.append(a)
        if max(angles) - min(angles) > math.pi:
            angles = [a + 2.0 * math.pi if a < 0 else a for a in angles]
        for l, a in zip(f.loops, angles):
            u = 0.5 + (a / (2.0 * math.pi)) * 0.88
            v = 0.12 + ((l.vert.co.z - zmin) / max(1e-5, zmax - zmin)) * 0.76
            l[uv].uv = (u, v)

    bm.to_mesh(bf_obj.data)
    bm.free()

    bf_obj.data.materials.clear()
    bf_obj.data.materials.append(mats["blindfold"])

    bf_obj.modifiers.clear()
    mod = bf_obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = 1
    mod.render_levels = 1
    mod.uv_smooth = "PRESERVE_CORNERS"
    mod.boundary_smooth = "PRESERVE_CORNERS"
    bpy.context.view_layer.objects.active = bf_obj
    bpy.ops.object.modifier_apply(modifier="Subsurf")
    bpy.ops.object.shade_smooth()


def refine_hair_unmasked(hair2_obj, mats):
    """Slightly lift/part ONLY the front-right-eye bang tips so BOTH Six Eyes shine cleanly like reference."""
    hair2_obj.name = "Gojo_Hair_Unmasked"
    bm = bmesh.new()
    bm.from_mesh(hair2_obj.data)
    bm.faces.ensure_lookup_table()
    # Identify connected hair locks that overlap Gojo's right eye (-0.030, -0.016, 1.610)
    for comp in get_components(bm):
        pts = [v.co for f in comp for v in f.verts]
        mnz = min(p.z for p in pts)
        mxz = max(p.z for p in pts)
        mny = min(p.y for p in pts)
        avgx = sum(p.x for p in pts) / len(pts)
        # Only touch locks whose lowest tip hangs over/in front of right eye (x in [-0.055, +0.012], min_z < 1.615, front mny < -0.015)
        if mny < -0.015 and mnz < 1.615 and -0.055 < avgx < 0.012:
            span = max(0.01, mxz - mnz)
            # Get unique vertices of this strand
            c_verts = {v for f in comp for v in f.verts}
            for v in c_verts:
                # Smooth tip-only cosine lift (root at mxz stays 100% locked!)
                t = max(0.0, min(1.0, (mxz - v.co.z) / span))
                w = t ** 1.45
                v.co.z += 0.021 * w
                # Gently sweep outward & forward slightly so lifted strand clears adjacent behind-lock with zero shadow seam!
                if v.co.x < -0.018:
                    v.co.x -= 0.009 * w
                else:
                    v.co.x += 0.007 * w
                v.co.y -= 0.007 * w

    bm.to_mesh(hair2_obj.data)
    bm.free()
    hair2_obj.data.materials.clear()
    hair2_obj.data.materials.append(mats["hair"])
    bpy.context.view_layer.objects.active = hair2_obj
    bpy.ops.object.shade_smooth()


def build_spiral_button(body_obj, mats):
    """Build crisp 3D Jujutsu High spiral button perched cleanly on collar placket."""
    bm = bmesh.new()
    radius = 0.0078
    depth = 0.0022
    segs = 32

    # Base cylindrical bezel + gently domed face (in local XY plane, facing -Y or +Z rotated later)
    ring_back = [bm.verts.new((radius * math.cos(2 * math.pi * i / segs), radius * math.sin(2 * math.pi * i / segs), 0.0)) for i in range(segs)]
    ring_rim = [bm.verts.new((radius * math.cos(2 * math.pi * i / segs), radius * math.sin(2 * math.pi * i / segs), depth * 0.72)) for i in range(segs)]
    ring_in = [bm.verts.new((radius * 0.78 * math.cos(2 * math.pi * i / segs), radius * 0.78 * math.sin(2 * math.pi * i / segs), depth)) for i in range(segs)]
    ring_dish = [bm.verts.new((radius * 0.73 * math.cos(2 * math.pi * i / segs), radius * 0.73 * math.sin(2 * math.pi * i / segs), depth * 0.55)) for i in range(segs)]
    c_dish = bm.verts.new((0.0, 0.0, depth * 0.55))

    for i in range(segs):
        j = (i + 1) % segs
        f1 = bm.faces.new([ring_back[i], ring_back[j], ring_rim[j], ring_rim[i]])
        f2 = bm.faces.new([ring_rim[i], ring_rim[j], ring_in[j], ring_in[i]])
        f3 = bm.faces.new([ring_in[i], ring_in[j], ring_dish[j], ring_dish[i]])
        f4 = bm.faces.new([ring_dish[i], ring_dish[j], c_dish])
        f1.material_index = 0
        f2.material_index = 0
        f3.material_index = 1
        f4.material_index = 1
    bm.faces.new(list(reversed(ring_back))).material_index = 0

    # Embossed 3D Archimedean spiral ribbon (2.25 turns) in dish
    sp_steps = 64
    w_arm = 0.00072
    z_top = depth * 1.12
    z_bot = depth * 0.50
    prev_pair = None
    for k in range(sp_steps + 1):
        u = k / sp_steps
        ang = u * (2.25 * 2.0 * math.pi)
        r_mid = radius * 0.66 * (1.0 - 0.88 * u)
        nx, ny = math.cos(ang), math.sin(ang)
        p_o_top = bm.verts.new(((r_mid + w_arm * 0.5) * nx, (r_mid + w_arm * 0.5) * ny, z_top))
        p_i_top = bm.verts.new(((r_mid - w_arm * 0.5) * nx, (r_mid - w_arm * 0.5) * ny, z_top))
        p_o_bot = bm.verts.new(((r_mid + w_arm * 0.55) * nx, (r_mid + w_arm * 0.55) * ny, z_bot))
        p_i_bot = bm.verts.new(((r_mid - w_arm * 0.55) * nx, (r_mid - w_arm * 0.55) * ny, z_bot))
        cur = (p_o_top, p_i_top, p_o_bot, p_i_bot)
        if prev_pair:
            po_t, pi_t, po_b, pi_b = prev_pair
            bm.faces.new([po_t, p_o_top, p_i_top, pi_t]).material_index = 0
            bm.faces.new([po_b, p_o_bot, p_o_top, po_t]).material_index = 0
            bm.faces.new([pi_t, p_i_top, p_i_bot, pi_b]).material_index = 0
        else:
            bm.faces.new([p_o_bot, p_o_top, p_i_top, p_i_bot]).material_index = 0
        if k == sp_steps:
            bm.faces.new([p_i_bot, p_i_top, p_o_top, p_o_bot]).material_index = 0
        prev_pair = cur

    mesh = bpy.data.meshes.new("Gojo_Spiral_Button_Mesh")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    btn = bpy.data.objects.new("Gojo_Spiral_Button", mesh)
    bpy.context.scene.collection.objects.link(btn)
    btn.data.materials.append(mats["button"])
    btn.data.materials.append(mats["button_recess"])

    # Snap neatly to collar front left placket point using BVHTree ray/closest on body_obj!
    deps = bpy.context.evaluated_depsgraph_get()
    ev = body_obj.evaluated_get(deps)
    hit, loc, norm, _ = body_obj.closest_point_on_mesh(Vector((0.020, -0.038, 1.502)))
    if hit:
        btn.location = loc + norm * 0.0005
        btn.rotation_euler = norm.to_track_quat("Z", "Y").to_euler()
    else:
        btn.location = Vector((0.020, -0.029, 1.502))
        btn.rotation_euler = (math.radians(82), 0.0, math.radians(-18))

    bpy.context.view_layer.objects.active = btn
    bpy.ops.object.shade_smooth()
    return btn


def smooth_uniform_body(body_obj, mats):
    """Weld split shoulder/collar UV seams cleanly without losing UVs, then smooth & Subsurf."""
    body_obj.name = "Gojo_Uniform"
    body_obj.data.materials.clear()
    body_obj.data.materials.append(mats["uniform"])

    bm = bmesh.new()
    bm.from_mesh(body_obj.data)
    # Remove split duplicate seam vertices at shoulders/collar/hem (0.3mm) so Subsurf doesn't open corner gaps!
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0003)
    bm.edges.ensure_lookup_table()
    crease_layer = bm.edges.layers.float.get("crease_edge") or bm.edges.layers.float.new("crease_edge")
    for e in bm.edges:
        if e.is_boundary or e.calc_face_angle(0.0) > math.radians(48.0):
            e[crease_layer] = 0.90
    bm.to_mesh(body_obj.data)
    bm.free()

    body_obj.modifiers.clear()
    mod = body_obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = 1
    mod.render_levels = 1
    mod.uv_smooth = "PRESERVE_CORNERS"
    mod.boundary_smooth = "PRESERVE_CORNERS"
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.modifier_apply(modifier="Subsurf")
    bpy.ops.object.shade_smooth()


def remap_and_build_armature(mesh_objs, scale_factor):
    """Create canonical 1.90m Godot/Mixamo humanoid Armature cleanly aligned to A-Pose meshes + remap all artist vertex groups."""
    # Anatomical rest coordinates in original gojo.blend space, multiplied by scale_factor for 1.90m height!
    S = scale_factor

    def v(x, y, z):
        return Vector((x * S, y * S, z * S))

    # Build clean vertex-group remapping table (old Bip001/hair -> canonical skeleton)
    VGROUP_MAP = {
        "Bip001": "Hips",
        "Bip001 Pelvis": "Hips",
        "Bip001 Spine": "Spine",
        "Bip001 Spine1": "Spine1",
        "Bip001 Spine2": "Chest",
        "Bip001 Neck": "Neck",
        "Bip001 Head": "Head",
        "Dummy004": "Head",
        "eye-l2": "Head",
        "eye_l1": "Head",
        "eye_L": "Head",
        "eye_R": "Head",
        "yanzhao": "Head",
        "toufa01": "Head",
        "toufa02": "Head",
        "toufa01 1": "Head",
        "toufa02 1": "Head",
        # Left Arm
        "Bip001 L Clavicle": "LeftShoulder",
        "Bip001 L UpperArm": "LeftUpperArm",
        "Bip001 LUpArmTwist": "LeftUpperArm",
        "Bip001 LUpArmTwist1": "LeftUpperArm",
        "Bip001 L Forearm": "LeftLowerArm",
        "Bip001 L ForeTwist": "LeftLowerArm",
        "Bip001 L ForeTwist1": "LeftLowerArm",
        "Bip001 L Hand": "LeftHand",
        # Left Fingers
        "Bip001 L Finger0": "LeftThumbProximal",
        "Bip001 L Finger01": "LeftThumbIntermediate",
        "Bip001 L Finger02": "LeftThumbDistal",
        "Bip001 L Finger1": "LeftIndexProximal",
        "Bip001 L Finger11": "LeftIndexIntermediate",
        "Bip001 L Finger12": "LeftIndexDistal",
        "Bip001 L Finger2": "LeftMiddleProximal",
        "Bip001 L Finger21": "LeftMiddleIntermediate",
        "Bip001 L Finger22": "LeftMiddleDistal",
        "Bip001 L Finger3": "LeftRingProximal",
        "Bip001 L Finger31": "LeftRingIntermediate",
        "Bip001 L Finger32": "LeftRingDistal",
        "Bip001 L Finger4": "LeftLittleProximal",
        "Bip001 L Finger41": "LeftLittleIntermediate",
        "Bip001 L Finger42": "LeftLittleDistal",
        # Right Arm
        "Bip001 R Clavicle": "RightShoulder",
        "Bip001 R UpperArm": "RightUpperArm",
        "Bip001 RUpArmTwist": "RightUpperArm",
        "Bip001 RUpArmTwist1": "RightUpperArm",
        "Bip001 R Forearm": "RightLowerArm",
        "Bip001 R ForeTwist": "RightLowerArm",
        "Bip001 R ForeTwist1": "RightLowerArm",
        "Bip001 R Hand": "RightHand",
        # Right Fingers
        "Bip001 R Finger0": "RightThumbProximal",
        "Bip001 R Finger01": "RightThumbIntermediate",
        "Bip001 R Finger02": "RightThumbDistal",
        "Bip001 R Finger1": "RightIndexProximal",
        "Bip001 R Finger11": "RightIndexIntermediate",
        "Bip001 R Finger12": "RightIndexDistal",
        "Bip001 R Finger2": "RightMiddleProximal",
        "Bip001 R Finger21": "RightMiddleIntermediate",
        "Bip001 R Finger22": "RightMiddleDistal",
        "Bip001 R Finger3": "RightRingProximal",
        "Bip001 R Finger31": "RightRingIntermediate",
        "Bip001 R Finger32": "RightRingDistal",
        "Bip001 R Finger4": "RightLittleProximal",
        "Bip001 R Finger41": "RightLittleIntermediate",
        "Bip001 R Finger42": "RightLittleDistal",
        # Legs
        "Bip001 L Thigh": "LeftUpperLeg",
        "Bip001 LThighTwist": "LeftUpperLeg",
        "Bip001 L Calf": "LeftLowerLeg",
        "Bip001 LCalfTwist": "LeftLowerLeg",
        "Bip001 L Foot": "LeftFoot",
        "Bip001 L Toe0": "LeftToes",
        "Bip001 R Thigh": "RightUpperLeg",
        "Bip001 RThighTwist": "RightUpperLeg",
        "Bip001 R Calf": "RightLowerLeg",
        "Bip001 RCalfTwist": "RightLowerLeg",
        "Bip001 R Foot": "RightFoot",
        "Bip001 R Toe0": "RightToes",
    }

    # Exact skeleton joint specs: (name, parent_name, head, tail, roll_deg)
    # Note: joint coords come directly from inspected city_idle.fbx Bip001 joints + weighted anatomical shoulder/hip pivots!
    bone_specs = [
        ("Hips", None, v(0.0, 0.044, 0.960), v(0.0, 0.044, 1.070), 0),
        ("Spine", "Hips", v(0.0, 0.044, 1.070), v(0.0, 0.046, 1.175), 0),
        ("Spine1", "Spine", v(0.0, 0.046, 1.175), v(0.0, 0.048, 1.275), 0),
        ("Chest", "Spine1", v(0.0, 0.048, 1.275), v(0.0, 0.075, 1.465), 0),
        ("Neck", "Chest", v(0.0, 0.075, 1.465), v(0.0, 0.062, 1.540), 0),
        ("Head", "Neck", v(0.0, 0.062, 1.540), v(0.0, 0.048, 1.720), 0),
    ]

    # Left & Right arms + 15 fingers each
    l_fingers = [
        ("Thumb", (0.4997, -0.0119, 1.0620), (0.5058, -0.0291, 1.0391), (0.5145, -0.0353, 1.0118), (0.5210, -0.0400, 0.9900)),
        ("Index", (0.5661, -0.0147, 1.0339), (0.5850, -0.0190, 1.0054), (0.5914, -0.0238, 0.9758), (0.5950, -0.0270, 0.9520)),
        ("Middle", (0.5696, 0.0068, 1.0288), (0.5805, 0.0028, 0.9978), (0.5810, -0.0011, 0.9710), (0.5810, -0.0040, 0.9460)),
        ("Ring", (0.5638, 0.0308, 1.0233), (0.5747, 0.0275, 0.9965), (0.5737, 0.0230, 0.9688), (0.5720, 0.0190, 0.9480)),
        ("Little", (0.5587, 0.0488, 1.0179), (0.5683, 0.0475, 0.9938), (0.5699, 0.0450, 0.9776), (0.5710, 0.0420, 0.9620)),
    ]
    for side, sx in [("Left", 1.0), ("Right", -1.0)]:
        bone_specs += [
            (f"{side}Shoulder", "Chest", v(sx * 0.052, 0.066, 1.439), v(sx * 0.172, 0.072, 1.402), 0),
            (f"{side}UpperArm", f"{side}Shoulder", v(sx * 0.172, 0.072, 1.402), v(sx * 0.336, 0.074, 1.244), 0),
            (f"{side}LowerArm", f"{side}UpperArm", v(sx * 0.336, 0.074, 1.244), v(sx * 0.507, 0.026, 1.084), 0),
            (f"{side}Hand", f"{side}LowerArm", v(sx * 0.507, 0.026, 1.084), v(sx * 0.565, 0.010, 1.025), 0),
            (f"{side}UpperLeg", "Hips", v(sx * 0.092, 0.048, 0.915), v(sx * 0.141, 0.054, 0.566), 0),
            (f"{side}LowerLeg", f"{side}UpperLeg", v(sx * 0.141, 0.054, 0.566), v(sx * 0.200, 0.125, 0.116), 0),
            (f"{side}Foot", f"{side}LowerLeg", v(sx * 0.200, 0.125, 0.116), v(sx * 0.234, -0.001, 0.015), 0),
            (f"{side}Toes", f"{side}Foot", v(sx * 0.234, -0.001, 0.015), v(sx * 0.244, -0.068, 0.015), 0),
        ]
        for fname, p0, p1, p2, p3 in l_fingers:
            bone_specs += [
                (f"{side}{fname}Proximal", f"{side}Hand", v(sx * p0[0], p0[1], p0[2]), v(sx * p1[0], p1[1], p1[2]), 0),
                (f"{side}{fname}Intermediate", f"{side}{fname}Proximal", v(sx * p1[0], p1[1], p1[2]), v(sx * p2[0], p2[1], p2[2]), 0),
                (f"{side}{fname}Distal", f"{side}{fname}Intermediate", v(sx * p2[0], p2[1], p2[2]), v(sx * p3[0], p3[1], p3[2]), 0),
            ]

    arm_data = bpy.data.armatures.new("Gojo_Armature_Data")
    arm = bpy.data.objects.new("Gojo_Armature", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")

    created = {}
    for bname, pname, h_pos, t_pos, _ in bone_specs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = h_pos
        eb.tail = t_pos
        if pname and pname in created:
            eb.parent = created[pname]
        created[bname] = eb
    bpy.ops.object.mode_set(mode="OBJECT")

    # Apply uniform 1.90m scale to meshes first, then remap vertex groups cleanly & bind armature!
    for obj in mesh_objs:
        # Scale vertices cleanly around origin (0,0,0) in mesh data so transforms remain clean identity!
        if obj.name == "Gojo_Spiral_Button":
            obj.location *= S
        else:
            for vert in obj.data.vertices:
                vert.co *= S
            obj.data.update()

        # Consolidate all artist vertex group weights into canonical skeleton groups
        nverts = len(obj.data.vertices)
        if obj.name == "Gojo_Spiral_Button":
            vg = obj.vertex_groups.new(name="Neck")
            vg.add(list(range(nverts)), 1.0, "REPLACE")
        elif obj.name == "Gojo_Hair_Unmasked":
            # hair02 has 42 hair strand bones (all attached to head) -> clean rigid Head binding!
            obj.vertex_groups.clear()
            vg = obj.vertex_groups.new(name="Head")
            vg.add(list(range(nverts)), 1.0, "REPLACE")
        else:
            accum = {}
            old_groups = list(obj.vertex_groups)
            idx_to_canon = {}
            for og in old_groups:
                canon = VGROUP_MAP.get(og.name, "Head" if any(k in og.name.lower() for k in ["hair", "bone", "toufa", "eye", "dummy", "yanzhao"]) else None)
                if canon:
                    idx_to_canon[og.index] = canon
            for vi, vert in enumerate(obj.data.vertices):
                for g in vert.groups:
                    c = idx_to_canon.get(g.group)
                    if c and g.weight > 1e-6:
                        accum.setdefault(c, {})[vi] = accum.get(c, {}).get(vi, 0.0) + g.weight
            obj.vertex_groups.clear()
            for cname, vw in accum.items():
                ng = obj.vertex_groups.new(name=cname)
                for vi, w in vw.items():
                    ng.add([vi], w, "REPLACE")
            # Normalize per vertex cleanly
            bpy.context.view_layer.objects.active = obj
            if len(obj.vertex_groups) > 0:
                bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)

        # Parent cleanly to Armature
        obj.modifiers.clear()
        obj.parent = arm
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm

    return arm


def pose_bone_world_axes(arm, pb_name, target_y, target_x_hint):
    """Orient pose bone so its world +Y matches target_y and +X aligns closest to target_x_hint."""
    pb = arm.pose.bones[pb_name]
    bpy.context.view_layer.update()
    y_w = target_y.normalized()
    z_w = target_x_hint.cross(y_w).normalized()
    if z_w.length < 1e-4:
        z_w = Vector((0, 0, 1)).cross(y_w).normalized()
    x_w = y_w.cross(z_w).normalized()
    R_target_world = Matrix((x_w, y_w, z_w)).transposed()  # columns = world X, Y, Z

    if pb.parent:
        parent_world = (arm.matrix_world @ pb.parent.matrix).to_3x3()
        rest_rel = pb.parent.bone.matrix_local.to_3x3().inverted() @ pb.bone.matrix_local.to_3x3()
    else:
        parent_world = arm.matrix_world.to_3x3()
        rest_rel = pb.bone.matrix_local.to_3x3()
    R_rest_pose_world = parent_world @ rest_rel
    R_basis = R_rest_pose_world.inverted() @ R_target_world
    pb.rotation_mode = "XYZ"
    pb.rotation_euler = R_basis.to_euler("XYZ")
    bpy.context.view_layer.update()


def create_poses(arm):
    """Create A_Pose_Rest, Unlimited_Void (vector-solved crossed fingers), and Combat_Ready actions."""
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")

    def reset_bones():
        for pb in arm.pose.bones:
            pb.rotation_mode = "XYZ"
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.location = (0.0, 0.0, 0.0)

    # 1. A_Pose_Rest
    reset_bones()
    act_rest = bpy.data.actions.new("A_Pose_Rest")
    act_rest.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act_rest
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="rotation_euler", frame=1)
        pb.keyframe_insert(data_path="rotation_euler", frame=30)

    # 2. Unlimited_Void: vector-solved Domain Expansion pose!
    reset_bones()
    act_uv = bpy.data.actions.new("Unlimited_Void")
    act_uv.use_fake_user = True
    arm.animation_data.action = act_uv

    # Slight heroic torso & head attitude
    arm.pose.bones["Spine"].rotation_euler = tuple(math.radians(d) for d in (2, -3, 0))
    arm.pose.bones["Chest"].rotation_euler = tuple(math.radians(d) for d in (-3, 4, 0))
    arm.pose.bones["Head"].rotation_euler = tuple(math.radians(d) for d in (5, 7, -4))

    # Solve Right Arm world orientations:
    # Shoulder raises slightly, UpperArm angles forward & down, Forearm bends straight UP in front of chest/chin, Hand palm faces viewer (-Y)
    arm.pose.bones["RightShoulder"].rotation_euler = tuple(math.radians(d) for d in (0, 6, 8))
    pose_bone_world_axes(arm, "RightUpperArm", Vector((0.18, -0.82, -0.54)), Vector((0.85, 0.25, 0.0)))
    pose_bone_world_axes(arm, "RightLowerArm", Vector((0.30, -0.35, 0.89)), Vector((0.80, -0.55, -0.25)))
    # Orient Hand: fingers point mostly straight UP (+Z, slightly inward +X), PALM (+X_bone) faces forward-camera (-Y) & slightly left (+X)
    pose_bone_world_axes(arm, "RightHand", Vector((0.08, -0.10, 0.99)), Vector((0.35, -0.93, -0.08)))

    # Note: In Rest, +X_dir is PALM direction & -Z rotation curls fingers toward +X (into palm!).
    # Wait: verify RightHand finger curl in hand space: rotation around local Z by -deg folds finger toward +X (palm)!
    finger_deg = {
        # Index: tall, straight upright
        "RightIndexProximal": (0, 0, -4),
        "RightIndexIntermediate": (0, 0, -3),
        "RightIndexDistal": (0, 0, -2),
        # Middle: curves smoothly forward (-Z) and leans sideways (-X / +Y tilt) cleanly over Index front face!
        "RightMiddleProximal": (14, -18, -22),
        "RightMiddleIntermediate": (12, -16, -24),
        "RightMiddleDistal": (6, -12, -18),
        # Ring & Little curled cleanly into palm (-Z curl!)
        "RightRingProximal": (0, 0, -78),
        "RightRingIntermediate": (0, 0, -96),
        "RightRingDistal": (0, 0, -68),
        "RightLittleProximal": (0, 0, -82),
        "RightLittleIntermediate": (0, 0, -98),
        "RightLittleDistal": (0, 0, -72),
        # Left Arm & Fingers naturally relaxed at side
        "LeftUpperArm": (6, 0, 14),
        "LeftLowerArm": (-16, 0, -5),
        "LeftHand": (0, 0, 8),
        "LeftIndexProximal": (0, 0, 18),
        "LeftMiddleProximal": (0, 0, 24),
        "LeftRingProximal": (0, 0, 30),
        "LeftLittleProximal": (0, 0, 36),
    }
    for bname, degs in finger_deg.items():
        pb = arm.pose.bones.get(bname)
        if pb:
            pb.rotation_euler = tuple(math.radians(d) for d in degs)

    # Solve Thumb direction across palm over curled Ring finger mathematically
    pose_bone_world_axes(arm, "RightThumbProximal", Vector((-0.72, -0.42, 0.55)), Vector((0.35, -0.92, -0.15)))
    arm.pose.bones["RightThumbIntermediate"].rotation_euler = tuple(math.radians(d) for d in (0, 0, -28))
    arm.pose.bones["RightThumbDistal"].rotation_euler = tuple(math.radians(d) for d in (0, 0, -18))

    # Tuck Thumb neatly forward across palm/Ring via world aim after finger curl
    pose_bone_world_axes(arm, "RightThumbProximal", Vector((-0.45, -0.55, 0.70)), Vector((0.35, -0.90, 0.25)))
    arm.pose.bones["RightThumbIntermediate"].rotation_euler = tuple(math.radians(d) for d in (0, 0, -35))
    arm.pose.bones["RightThumbDistal"].rotation_euler = tuple(math.radians(d) for d in (0, 0, -25))

    bpy.context.view_layer.update()
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="rotation_euler", frame=1)
        pb.keyframe_insert(data_path="rotation_euler", frame=30)

    # Push NLA tracks so glTF 2.0 exports BOTH named animations reliably for Godot
    for act in (act_rest, act_uv):
        tr = arm.animation_data.nla_tracks.new()
        tr.name = act.name
        tr.strips.new(act.name, 1, act)

    # Print verified world positions of hand/index/middle tips in Unlimited_Void pose
    for bn in ["RightHand", "RightIndexDistal", "RightMiddleDistal", "RightRingDistal", "RightThumbDistal"]:
        pb = arm.pose.bones[bn]
        print(f"  UV POSE {bn:18s}: tail={tuple(round(c, 3) for c in (arm.matrix_world @ pb.tail))}")

    arm.animation_data.action = act_rest
    reset_bones()
    bpy.ops.object.mode_set(mode="OBJECT")
    return act_rest, act_uv


def render_qa_suite(arm, act_rest, act_uv, only_shot=None):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
    scene.cycles.samples = 96
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_use_gpu = True
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 1500
    scene.view_settings.view_transform = "AgX"

    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.36, 0.38, 0.43, 1.0)
        bg.inputs[1].default_value = 1.05

    for nm in ["QA_Key", "QA_Fill", "QA_Rim", "QA_Cam", "QA_Floor"]:
        o = bpy.data.objects.get(nm)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)

    # Clean matte pedestal shadow-catcher ground plane at z=0
    bpy.ops.mesh.primitive_plane_add(size=8.0, location=(0, 0, 0))
    fl = bpy.context.active_object
    fl.name = "QA_Floor"
    fl.is_shadow_catcher = True

    def add_area(name, loc, tgt, e, sz, col=(1.0, 1.0, 1.0)):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = e
        ld.size = sz
        ld.color = col
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(tgt) - lo.location).to_track_quat("-Z", "Y").to_euler()

    add_area("QA_Key", (1.8, -2.8, 2.2), (0, 0, 0.98), 320, 2.2, (1.0, 0.98, 0.96))
    add_area("QA_Fill", (-2.2, -2.4, 1.4), (0, 0, 0.95), 145, 3.0, (0.88, 0.93, 1.0))
    add_area("QA_Rim", (-0.4, 2.5, 2.2), (0, 0, 1.15), 260, 1.6, (0.92, 0.96, 1.0))

    cd = bpy.data.cameras.new("QA_Cam")
    cd.lens = 75
    cam = bpy.data.objects.new("QA_Cam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam

    bf = bpy.data.objects["Gojo_Blindfold"]
    h1 = bpy.data.objects["Gojo_Hair_Masked"]
    h2 = bpy.data.objects["Gojo_Hair_Unmasked"]

    def set_variant(unmasked=False):
        bf.hide_render = unmasked
        bf.hide_viewport = unmasked
        h1.hide_render = unmasked
        h1.hide_viewport = unmasked
        h2.hide_render = not unmasked
        h2.hide_viewport = not unmasked

    shots = [
        ("v2_01_masked_front", False, act_rest, (0.0, -4.35, 0.96), (0.0, 0.0, 0.95), 75),
        ("v2_02_masked_side", False, act_rest, (4.35, 0.0, 0.96), (0.0, 0.04, 0.95), 75),
        ("v2_03_masked_back", False, act_rest, (0.0, 4.35, 0.96), (0.0, 0.0, 0.95), 75),
        ("v2_04_masked_threeq", False, act_rest, (2.75, -3.35, 1.05), (0.0, 0.0, 0.95), 75),
        ("v2_05_masked_face", False, act_rest, (0.22, -0.95, 1.72), (0.0, 0.0, 1.69), 85),
        ("v2_06_unmasked_front", True, act_rest, (0.0, -4.35, 0.96), (0.0, 0.0, 0.95), 75),
        ("v2_07_unmasked_face_six_eyes", True, act_rest, (0.05, -0.82, 1.72), (0.0, 0.0, 1.71), 85),
        ("v2_08_unmasked_threeq_face", True, act_rest, (0.38, -0.76, 1.74), (0.0, 0.0, 1.71), 85),
        ("v2_09_collar_spiral_button", False, act_rest, (0.14, -0.58, 1.63), (0.015, -0.025, 1.59), 95),
        ("v2_10_unlimited_void_pose", True, act_uv, (0.35, -1.45, 1.54), (-0.08, -0.15, 1.54), 80),
        ("v2_11_shoes_detail", False, act_rest, (0.55, -0.95, 0.25), (0.12, 0.02, 0.08), 85),
    ]
    for sname, unmasked, act, loc, tgt, lens in shots:
        if only_shot and sname != only_shot:
            continue
        set_variant(unmasked)
        arm.animation_data.action = act
        bpy.context.scene.frame_set(1)
        cd.lens = lens
        cam.location = Vector(loc)
        cam.rotation_euler = (Vector(tgt) - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(RENDER_DIR, f"{sname}.png")
        bpy.ops.render.render(write_still=True)

    # Leave Master default in Masked A-Pose cleanly, hide floor helper
    set_variant(False)
    arm.animation_data.action = act_rest
    bpy.data.objects.remove(fl, do_unlink=True)
    for nm in ["QA_Key", "QA_Fill", "QA_Rim", "QA_Cam"]:
        o = bpy.data.objects.get(nm)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(BASE_DIR, "gojo.blend"))
    # Remove any leftover old objects (camera/lights) cleanly
    for o in list(bpy.data.objects):
        if o.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(o, do_unlink=True)

    # Append sculpted hair02
    with bpy.data.libraries.load(os.path.join(BASE_DIR, "hair02_lib.blend"), link=False) as (df, dt):
        dt.objects = ["zeweier_Skin02_high_hair02"]
    hair2 = dt.objects[0]
    bpy.context.scene.collection.objects.link(hair2)

    mats = build_materials()

    body = bpy.data.objects["zeweier_Skin02_high_body001"]
    face = bpy.data.objects["zeweier_Skin02_high_face001"]
    hair1 = bpy.data.objects["zeweier_Skin02_high_hair01"]
    bf = bpy.data.objects["zeweier_Skin02_high_yanzhao"]
    hand = bpy.data.objects["zeweier_Skin02_high_hand"]

    face.name = "Gojo_Head"
    hair1.name = "Gojo_Hair_Masked"
    hair1.data.materials.clear()
    hair1.data.materials.append(mats["hair"])
    bpy.context.view_layer.objects.active = hair1
    bpy.ops.object.shade_smooth()

    smooth_uniform_body(body, mats)
    separate_face_materials(face, mats)
    hand, shoes = split_hands_and_shoes(hand, mats)
    refine_blindfold(bf, mats)
    refine_hair_unmasked(hair2, mats)
    btn = build_spiral_button(body, mats)

    all_meshes = [body, face, hair1, hair2, hand, shoes, bf, btn]

    # Exact canonical 1.900m height scale from shoe bottom (0.0) to hair01 peak (1.7901)
    scale_factor = 1.90 / 1.7901
    arm = remap_and_build_armature(all_meshes, scale_factor)
    act_rest, act_uv = create_poses(arm)

    # Remove unused legacy actions and broken/unused image datablocks before packing/exporting
    for act in list(bpy.data.actions):
        if act not in (act_rest, act_uv):
            bpy.data.actions.remove(act)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)
    for img in list(bpy.data.images):
        if img.name != "Render Result" and (img.users == 0 or "gojo.png" in img.name.lower() or img.size[0] == 0):
            bpy.data.images.remove(img)

    # Pack all 2K textures inside Master .blend
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    print(f"Saved Master blend: {OUT_BLEND}")

    # Export clean GLB with ALL parts + armature + both pose actions
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for m in all_meshes:
        m.hide_viewport = False
        m.hide_render = False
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
        export_yup=True,
    )
    print(f"Exported Game GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")

    # Print final mesh triangle totals
    total_tris = 0
    for m in all_meshes:
        tris = sum(len(p.vertices) - 2 for p in m.data.polygons)
        total_tris += tris
        print(f"  FINAL MESH {m.name:20s}: verts={len(m.data.vertices):5d} tris={tris:5d}")
    print(f"  TOTAL HERO TRIS = {total_tris}, ARMATURE BONES = {len(arm.data.bones)}")

    # Render full QA suite (or single target shot if --shot is passed after --)
    only_shot = None
    if "--" in sys.argv:
        extra = sys.argv[sys.argv.index("--") + 1 :]
        if "--shot" in extra:
            only_shot = extra[extra.index("--shot") + 1]
    render_qa_suite(arm, act_rest, act_uv, only_shot=only_shot)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
