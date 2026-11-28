"""Studio-sculpted Toji Zenin character builder (canonical 1.90m athletic Zenin build, tousled black hair, lip scar, tight black compression shirt, loose off-white trousers, Inventory Curse worm & Inverted Spear of Heaven)."""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix


def _loft_rings(bm: bmesh.types.BMesh, rings: list[list[Vector]], cap_start=False, cap_end=False):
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


def _ellipse_ring(center: Vector, rx: float, ry: float, segs: int = 28, z_tilt_y: float = 0.0, pinch_back: float = 0.0):
    pts = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        r_y = ry * (1.0 - pinch_back * max(0.0, sa) * math.exp(-((ca / 0.35) ** 2)))
        pts.append(Vector((center.x + ca * rx, center.y + sa * r_y, center.z + sa * z_tilt_y)))
    return pts


def _limb_ellipse(center: Vector, ax_f: Vector, ax_s: Vector, rs: float, rf: float, segs: int = 18):
    return [
        center + ax_s * (math.cos(2.0 * math.pi * i / segs) * rs) + ax_f * (math.sin(2.0 * math.pi * i / segs) * rf)
        for i in range(segs)
    ]


def _get_components(bm: bmesh.types.BMesh):
    vis = set()
    comps = []
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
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
    return comps


def _smart_uv(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(65.0), island_margin=0.008)
    bpy.ops.object.mode_set(mode="OBJECT")


def _extract_faces_to_obj(src_obj, keep_fn, new_name: str, scale: float):
    bpy.ops.object.select_all(action="DESELECT")
    dup = src_obj.copy()
    dup.data = src_obj.data.copy()
    dup.name = new_name
    dup.data.name = f"{new_name}_Mesh"
    bpy.context.scene.collection.objects.link(dup)

    mw = dup.matrix_world.copy()
    bm = bmesh.new()
    bm.from_mesh(dup.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    for v in bm.verts:
        v.co = (mw @ v.co) * scale
    del_faces = [f for f in bm.faces if not keep_fn(f, dup)]
    if del_faces:
        bmesh.ops.delete(bm, geom=del_faces, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(dup.data)
    bm.free()

    dup.matrix_world = Matrix.Identity(4)
    for p in dup.data.polygons:
        p.use_smooth = True
    return dup


def prepare_toji_yuji_parts(src_head, src_body, S: float):
    """Extract & reshape Head (stoic smirk + sharp Zenin brow/jaw), tousled black Toji Hair (+ full cranial cap), clean Hands, and loose Martial-Arts Trousers."""
    # 1. HEAD: preserve studio UVs & material indices (0:skin, 1:eyes, 2:lashes, 3:teeth, 4:mouth_inner)
    head_obj = src_head
    head_obj.name = "Toji_Head"
    mw_h = head_obj.matrix_world.copy()
    for v in head_obj.data.vertices:
        v.co = (mw_h @ v.co) * S
    head_obj.matrix_world = Matrix.Identity(4)
    head_obj.data.update()

    bm = bmesh.new()
    bm.from_mesh(head_obj.data)
    uv = bm.loops.layers.uv.active
    comps = _get_components(bm)

    head_obj.data.materials.clear()
    for _ in range(5):
        head_obj.data.materials.append(None)

    for c in comps:
        uvs = [l[uv].uv for f in c for l in f.loops]
        pts = [v.co for f in c for v in f.verts]
        umin, umax = min(u.x for u in uvs), max(u.x for u in uvs)
        vmin, vmax = min(u.y for u in uvs), max(u.y for u in uvs)
        zmax = max(p.z for p in pts)
        ymin = min(p.y for p in pts)
        nf = len(c)

        if 0.52 <= umin and umax <= 0.68 and 0.62 <= vmin and vmax <= 0.78 and nf >= 100:
            mi = 1  # Eyes
        elif nf <= 90 and zmax > 1.675 * S and ymin < -0.060 * S and umax < 0.28 and vmin > 0.78:
            mi = 2  # Eyelashes
        elif nf <= 40 and zmax < 1.66 * S and 0.08 <= umin and umax <= 0.28 and vmin > 0.93:
            mi = 3  # Teeth
        elif nf >= 30 and zmax < 1.66 * S and umax < 0.10 and vmin > 0.88:
            mi = 4  # Inner mouth
        else:
            mi = 0  # Head skin + neck + ears

        for f in c:
            f.material_index = mi

    # Subtle masculine Zenin sculpt: slightly stronger jaw angle + stoic cold brow + closed slight smirk
    z_slit = 1.6326 * S
    for v in bm.verts:
        p = v.co
        if abs(p.x) < 0.007 * S and p.y < -0.092 * S and (1.642 * S < p.z < 1.652 * S):
            p.y += 0.0012 * S
            p.z += 0.0008 * S
        # Chiseled Zenin jawline subtly broader
        if 1.59 * S < p.z < 1.66 * S and abs(p.x) > 0.032 * S and p.y < 0.02 * S:
            p.x *= 1.045
        if p.y < -0.065 * S and abs(p.x) < 0.044 * S:
            # Cold sharp brow furrow
            if 1.698 * S < p.z < 1.725 * S and abs(p.x) < 0.030 * S:
                t_g = max(0.0, 1.0 - abs(p.x) / (0.030 * S))
                p.z -= 0.0022 * S * t_g
            # Subtle confident Zenin smirk without wide open gap
            if p.y < -0.075 * S and abs(p.x) < 0.022 * S and abs(p.z - z_slit) < 0.012 * S:
                if p.x < -0.006 * S:
                    p.z += 0.0018 * S * max(0.0, 1.0 - abs(p.x + 0.014 * S) / (0.014 * S))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(head_obj.data)
    bm.free()
    bpy.context.view_layer.objects.active = head_obj
    bpy.ops.object.shade_smooth()

    body_mats = [m.name if m else "" for m in src_body.data.materials]
    idx_hair = body_mats.index("Cartoon_hair")
    idx_skin = body_mats.index("Cartoon_skin")
    idx_cloth = body_mats.index("Cartoon_body")
    mw_b = src_body.matrix_world.copy()

    def f_ctr(f):
        return (mw_b @ sum((v.co for v in f.verts), Vector()) / len(f.verts))

    # 2. TOJI HAIR: Extract Yuji crown/strands (z > 1.64) + relax bangs forward/down across brow & add solid inner black cranial cap + nape strands so ZERO scalp ever shows!
    hair_obj = _extract_faces_to_obj(
        src_body,
        lambda f, _: (f.material_index == idx_hair and f_ctr(f).z > 1.64),
        "Toji_Hair",
        S,
    )
    bm_h = bmesh.new()
    bm_h.from_mesh(hair_obj.data)
    hinge = Vector((0.0, 0.004 * S, 1.745 * S))
    for comp in _get_components(bm_h):
        c_verts = {v for f in comp for v in f.verts}
        pts = [v.co for v in c_verts]
        min_y = min(p.y for p in pts)
        max_z = max(p.z for p in pts)
        # Front bangs: pitch forward & droop downward like Toji's signature parted fringe over eyes!
        if min_y < -0.018 * S:
            w_front = max(0.0, min(1.0, (-min_y - 0.018 * S) / (0.080 * S)))
            rot_c = Matrix.Rotation(math.radians(24.0 * w_front), 3, "X")
            for v in c_verts:
                rel = v.co - hinge
                v.co = hinge + (rot_c @ rel) + Vector((0.0, -0.008 * w_front * S, -0.022 * w_front * S))
        else:
            # Tame top crown spikes down cleanly into sleek layered Toji cut
            for v in c_verts:
                if v.co.z > 1.76 * S:
                    over = v.co.z - 1.76 * S
                    v.co.z -= over * 0.42
        # Slightly lengthen side/back hair coverage down past upper ears & nape
        if min_y >= -0.025 * S and max_z < 1.79 * S:
            for v in c_verts:
                if v.co.z < 1.69 * S:
                    v.co.z -= 0.024 * S

    # Add sculpted black under-hair cranial shell covering crown, temples, and nape seamlessly under lock blades
    cap_rings = []
    cap_specs = [
        (1.622 * S, 0.022 * S, 0.068 * S, 0.064 * S),  # back nape base
        (1.680 * S, 0.016 * S, 0.080 * S, 0.078 * S),  # occiput / above ears
        (1.742 * S, 0.002 * S, 0.086 * S, 0.094 * S),  # forehead/crown rim
        (1.790 * S, 0.002 * S, 0.076 * S, 0.082 * S),
        (1.825 * S, 0.004 * S, 0.044 * S, 0.048 * S),
    ]
    for ri, (zc, yc, rx, ry) in enumerate(cap_specs):
        ring = []
        for k in range(24):
            a = 2.0 * math.pi * k / 24
            ca, sa = math.cos(a), math.sin(a)
            # Keep lower front face opening completely open below z=1.74*S!
            pz = zc
            if ri <= 1 and sa < 0.05:
                pz = max(pz, (1.735 - 0.015 * abs(ca)) * S)
            ring.append(Vector((ca * rx, yc + sa * ry, pz)))
        cap_rings.append(ring)
    _loft_rings(bm_h, cap_rings, cap_start=False, cap_end=True)

    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    bm_h.to_mesh(hair_obj.data)
    bm_h.free()
    _smart_uv(hair_obj)
    for p in hair_obj.data.polygons:
        p.use_smooth = True

    # 3. HANDS: Clean sculpted human hands (zero Sukuna black claws!)
    hand_obj = _extract_faces_to_obj(
        src_body,
        lambda f, _: (f.material_index == idx_skin and abs(f_ctr(f).x) > 0.37 and 0.85 < f_ctr(f).z < 1.15),
        "Toji_Hands",
        S,
    )
    hand_obj.data.materials.clear()
    hand_obj.data.materials.append(None)

    # 4. WIDE BAGGY OFF-WHITE MARTIAL ARTS TROUSERS (plus clean tucked waistband!)
    pants_obj = _extract_faces_to_obj(
        src_body,
        lambda f, _: (f.material_index == idx_cloth and abs(f_ctr(f).x) < 0.28 and f_ctr(f).z < 1.11),
        "Toji_Pants",
        S,
    )
    bm_pt = bmesh.new()
    bm_pt.from_mesh(pants_obj.data)
    for v in bm_pt.verts:
        p = v.co
        # Give mid-thighs & shins iconic loose Toji martial-arts drape while sealing waist smoothly to shirt!
        if p.z > 0.88 * S:
            t_w = min(1.0, (p.z - 0.88 * S) / (0.16 * S))
            p.x *= (1.0 - 0.06 * t_w)
            p.y *= (1.0 - 0.06 * t_w)
        elif 0.26 * S < p.z <= 0.86 * S:
            mid_w = math.sin(min(1.0, max(0.0, (p.z - 0.26 * S) / (0.60 * S))) * math.pi)
            cx_leg = (0.135 if p.x >= 0 else -0.135) * S
            p.x = cx_leg + (p.x - cx_leg) * (1.0 + 0.08 * mid_w)
            p.y *= (1.0 + 0.07 * mid_w)
    bmesh.ops.remove_doubles(bm_pt, verts=bm_pt.verts, dist=0.0003 * S)
    bmesh.ops.recalc_face_normals(bm_pt, faces=bm_pt.faces)
    bm_pt.to_mesh(pants_obj.data)
    bm_pt.free()

    bpy.data.objects.remove(src_body, do_unlink=True)
    return head_obj, hair_obj, hand_obj, pants_obj


def build_toji_arms_and_neck(S: float, mat_skin):
    """Build muscular exposed neck & thick vascular athletic biceps/forearms cleanly overlapping under short compression sleeves."""
    bm = bmesh.new()

    # Neck core bridging Head chin/nape into Shirt crewneck collar (z = 1.44..1.585*S)
    neck_rings = [
        _ellipse_ring(Vector((0.0, 0.015 * S, 1.43 * S)), 0.088 * S, 0.072 * S, segs=24),
        _ellipse_ring(Vector((0.0, 0.016 * S, 1.49 * S)), 0.064 * S, 0.056 * S, segs=24),
        _ellipse_ring(Vector((0.0, 0.016 * S, 1.54 * S)), 0.052 * S, 0.050 * S, segs=24),
        _ellipse_ring(Vector((0.0, 0.015 * S, 1.585 * S)), 0.048 * S, 0.048 * S, segs=24),
    ]
    _loft_rings(bm, neck_rings, cap_start=True, cap_end=True)

    # Broad muscular arms extending from upper-mid humerus (inside short sleeve cuff) to wrists (matching Yuji hands!)
    for sx in (1.0, -1.0):
        p_sh = Vector((sx * 0.165 * S, 0.032 * S, 1.430 * S))
        p_el = Vector((sx * 0.286 * S, 0.033 * S, 1.254 * S))
        p_wr = Vector((sx * 0.422 * S, -0.012 * S, 1.095 * S))

        pts_r = [
            (p_sh.lerp(p_el, 0.22), 0.055 * S, 0.053 * S),  # Inside sleeve overlap!
            (p_sh.lerp(p_el, 0.48), 0.052 * S, 0.050 * S),  # Peak bicep just below sleeve hem
            (p_sh.lerp(p_el, 0.78), 0.046 * S, 0.044 * S),
            (p_el, 0.042 * S, 0.040 * S),                   # Elbow
            (p_el.lerp(p_wr, 0.34), 0.045 * S, 0.042 * S),  # Heavy Zenin brachioradialis forearm
            (p_el.lerp(p_wr, 0.72), 0.035 * S, 0.033 * S),
            (p_wr, 0.027 * S, 0.025 * S),
        ]
        a_rings = []
        for idx, (pt, rs, rf) in enumerate(pts_r):
            fd = (pts_r[idx + 1][0] - pt).normalized() if idx < len(pts_r) - 1 else (pt - pts_r[idx - 1][0]).normalized()
            ax_f = Vector((0.0, -1.0, 0.0))
            ax_s = ax_f.cross(fd).normalized()
            ax_f = fd.cross(ax_s).normalized()
            a_rings.append(_limb_ellipse(pt, ax_f, ax_s, rs, rf, segs=20))
        _loft_rings(bm, a_rings, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Toji_Body_Skin")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Toji_Body_Skin", mesh)
    bpy.context.scene.collection.objects.link(obj)
    for p in obj.data.polygons:
        p.use_smooth = True
    _smart_uv(obj)
    obj.data.materials.append(mat_skin)
    return obj


def build_toji_compression_shirt(S: float, mat_shirt):
    """Build tight fitted athletic black compression t-shirt sculpting heavy Toji pectorals, traps, abs & snug bicep short sleeves."""
    bm = bmesh.new()

    # Main fitted torso from waist tuck (0.94*S) cleanly up to crewneck collar rim (1.515*S)
    torso_specs = [
        (0.95 * S, -0.010 * S, 0.132, 0.088, 0.000, 0.08),
        (1.03 * S, -0.008 * S, 0.142, 0.092, 0.002, 0.10),
        (1.13 * S, -0.004 * S, 0.152, 0.098, 0.003, 0.14),
        (1.24 * S,  0.000 * S, 0.178, 0.114, 0.005, 0.18),  # Broad V-taper lower chest
        (1.36 * S,  0.008 * S, 0.194, 0.124, 0.008, 0.16),  # Heavy Toji upper pecs / lats
        (1.44 * S,  0.018 * S, 0.176, 0.108, 0.008, 0.10),  # Traps
        (1.495 * S, 0.020 * S, 0.090, 0.072, 0.004, 0.04),  # Crewneck base
        (1.515 * S, 0.018 * S, 0.068, 0.060, 0.002, 0.00),  # Snug collar rim
    ]
    t_rings = []
    for zc, yc, rx, ry, zt, pb in torso_specs:
        ring = _ellipse_ring(Vector((0.0, yc, zc)), rx * S, ry * S, segs=36, z_tilt_y=zt * S, pinch_back=pb)
        for p in ring:
            # Defined pectoral shelf & subtle athletic sternum tension
            if p.y < yc - 0.025 * S and 1.24 * S < p.z < 1.42 * S:
                pec = math.exp(-(((abs(p.x) - 0.072 * S) / (0.056 * S)) ** 2))
                p.y -= 0.014 * S * pec
            # Defined abs ripple along midline
            if p.y < yc - 0.030 * S and 1.04 * S < p.z < 1.22 * S:
                abs_line = math.exp(-(((abs(p.x) - 0.032 * S) / (0.024 * S)) ** 2))
                p.y -= 0.006 * S * abs_line
        t_rings.append(ring)
    _loft_rings(bm, t_rings, cap_start=True, cap_end=True)

    # Short compression sleeves snugly wrapping broad deltoids down to mid-bicep (t=0.38)
    for sx in (1.0, -1.0):
        p_in = Vector((sx * 0.112 * S, 0.018 * S, 1.422 * S))
        p_sh = Vector((sx * 0.165 * S, 0.032 * S, 1.430 * S))
        p_el = Vector((sx * 0.286 * S, 0.033 * S, 1.254 * S))

        sl_pts = [
            (p_in, 0.078 * S, 0.074 * S),
            (p_sh, 0.068 * S, 0.065 * S),
            (p_sh.lerp(p_el, 0.18), 0.062 * S, 0.060 * S),
            (p_sh.lerp(p_el, 0.38), 0.056 * S, 0.054 * S),
            (p_sh.lerp(p_el, 0.42), 0.054 * S, 0.052 * S),  # Hem cuff
        ]
        s_rings = []
        for idx, (pt, rs, rf) in enumerate(sl_pts):
            fd = (sl_pts[idx + 1][0] - pt).normalized() if idx < len(sl_pts) - 1 else (pt - sl_pts[idx - 1][0]).normalized()
            ax_f = Vector((0.0, -1.0, 0.0))
            ax_s = ax_f.cross(fd).normalized()
            ax_f = fd.cross(ax_s).normalized()
            s_rings.append(_limb_ellipse(pt, ax_f, ax_s, rs, rf, segs=22))
        _loft_rings(bm, s_rings, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Toji_Compression_Shirt")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Toji_Compression_Shirt", mesh)
    bpy.context.scene.collection.objects.link(obj)
    sub = obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier="Subsurf")
    for p in obj.data.polygons:
        p.use_smooth = True
    _smart_uv(obj)
    obj.data.materials.append(mat_shirt)
    return obj


def build_toji_shoes(S: float, mat_shoe, mat_sole):
    """Build sleek black kung-fu martial-arts slippers + crisp rubber soles grounded at Z=0."""
    bm_u = bmesh.new()
    bm_s = bmesh.new()

    for sx in (1.0, -1.0):
        cuff_pt = Vector((sx * 0.174 * S, 0.052 * S, 0.250 * S))
        ankle = Vector((sx * 0.188 * S, 0.038 * S, 0.106 * S))
        toe = Vector((sx * 0.236 * S, -0.105 * S, 0.022 * S))

        fwd_f = (Vector((toe.x, toe.y, 0.0)) - Vector((ankle.x, ankle.y, 0.0))).normalized()
        side_f = fwd_f.cross(Vector((0, 0, 1))).normalized()
        heel_c = Vector((ankle.x, ankle.y, 0.018 * S))

        shoe_pts = [
            _limb_ellipse(cuff_pt, fwd_f, side_f, 0.044 * S, 0.046 * S, segs=18),
            _limb_ellipse(ankle, fwd_f, side_f, 0.046 * S, 0.050 * S, segs=18),
            _limb_ellipse(heel_c + fwd_f * (0.048 * S) + Vector((0, 0, 0.026 * S)), fwd_f, side_f, 0.047 * S, 0.054 * S, segs=18),
            _limb_ellipse(heel_c + fwd_f * (0.118 * S) + Vector((0, 0, 0.018 * S)), fwd_f, side_f, 0.048 * S, 0.042 * S, segs=18),
            _limb_ellipse(heel_c + fwd_f * (0.182 * S) + Vector((0, 0, 0.010 * S)), fwd_f, side_f, 0.040 * S, 0.024 * S, segs=18),
            _limb_ellipse(heel_c + fwd_f * (0.208 * S) + Vector((0, 0, 0.008 * S)), fwd_f, side_f, 0.024 * S, 0.014 * S, segs=18),
        ]
        _loft_rings(bm_u, shoe_pts, cap_start=True, cap_end=True)

        sole_c = Vector((ankle.x, ankle.y, 0.0)) + fwd_f * (0.088 * S)
        s_rings = []
        for sz in (0.0, 0.016 * S):
            ring = []
            for k in range(22):
                a = 2.0 * math.pi * k / 22
                ring.append(sole_c + side_f * (math.cos(a) * 0.052 * S) + fwd_f * (math.sin(a) * 0.132 * S) + Vector((0, 0, sz)))
            s_rings.append(ring)
        _loft_rings(bm_s, s_rings, cap_start=True, cap_end=True)

    out = []
    for nm, bm_cur, mat in [("Toji_Shoes", bm_u, mat_shoe), ("Toji_Shoes_Sole", bm_s, mat_sole)]:
        bmesh.ops.recalc_face_normals(bm_cur, faces=bm_cur.faces)
        me = bpy.data.meshes.new(nm)
        bm_cur.to_mesh(me)
        bm_cur.free()
        ob = bpy.data.objects.new(nm, me)
        bpy.context.scene.collection.objects.link(ob)
        for p in ob.data.polygons:
            p.use_smooth = True
        _smart_uv(ob)
        ob.data.materials.append(mat)
        out.append(ob)
    return out


def build_inventory_worm(S: float, shirt_obj, mat_worm, mat_eye):
    """Build coiled segmented Inventory Curse worm draped proudly over Toji's right-to-left shoulder & chest with zero clipping."""
    bm = bmesh.new()

    # Path sweeps from head resting on front-left chest/collarbone -> over left shoulder -> across back -> curving down near lower ribcage!
    raw_pts = [
        (Vector((0.055 * S, -0.145 * S, 1.300 * S)), 0.036 * S),   # Head nose tip
        (Vector((0.088 * S, -0.132 * S, 1.335 * S)), 0.044 * S),   # Bulbous head / eyes
        (Vector((0.125 * S, -0.105 * S, 1.395 * S)), 0.042 * S),   # Front collarbone wrap
        (Vector((0.138 * S, -0.045 * S, 1.465 * S)), 0.043 * S),   # Top of left shoulder
        (Vector((0.128 * S,  0.045 * S, 1.472 * S)), 0.044 * S),   # Back left shoulder
        (Vector((0.080 * S,  0.118 * S, 1.410 * S)), 0.045 * S),   # Mid upper back diagonal
        (Vector((0.005 * S,  0.135 * S, 1.330 * S)), 0.045 * S),   # Across spine
        (Vector((-0.095 * S, 0.118 * S, 1.245 * S)), 0.042 * S),   # Right mid back
        (Vector((-0.165 * S, 0.042 * S, 1.175 * S)), 0.038 * S),   # Right lateral rib wrap
        (Vector((-0.148 * S, -0.065 * S, 1.135 * S)), 0.032 * S),  # Right front waist drape
        (Vector((-0.090 * S, -0.128 * S, 1.115 * S)), 0.022 * S),  # Tapered tail tip!
    ]

    # Resample smoothly to 42 spine stations & project cleanly onto shirt outer surface!
    pts_s = []
    steps = 44
    n_seg = len(raw_pts) - 1
    for si in range(steps):
        u = si / (steps - 1)
        sf = u * n_seg
        i0 = min(n_seg - 1, int(sf))
        f = sf - i0
        p = raw_pts[i0][0].lerp(raw_pts[i0 + 1][0], f)
        base_r = raw_pts[i0][1] * (1.0 - f) + raw_pts[i0 + 1][1] * f

        hit, loc, nrm, _ = shirt_obj.closest_point_on_mesh(p)
        if hit and nrm.length > 1e-4:
            n_out = nrm.normalized()
            # Sit smoothly proud of shirt (+base_r * 0.72 outward so body hugs chest naturally without sinking inside!)
            p = loc + n_out * (base_r * 0.78)
        # Rhythmic segmented worm folds (15 prominent curse segments!)
        seg_wave = 1.0 + 0.14 * abs(math.sin(u * math.pi * 15.0))
        if si == 0:
            seg_wave = 0.52
        pts_s.append((p, base_r * seg_wave))

    w_rings = []
    for idx, (pt, r_seg) in enumerate(pts_s):
        tan = (pts_s[idx + 1][0] - pt).normalized() if idx < len(pts_s) - 1 else (pt - pts_s[idx - 1][0]).normalized()
        ref = Vector((0, 0, 1)) if abs(tan.z) < 0.85 else Vector((1, 0, 0))
        ax_a = tan.cross(ref).normalized()
        ax_b = tan.cross(ax_a).normalized()
        w_rings.append(_limb_ellipse(pt, ax_a, ax_b, r_seg * 1.08, r_seg * 0.94, segs=18))
    _loft_rings(bm, w_rings, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Toji_Inventory_Worm")
    bm.to_mesh(mesh)
    bm.free()
    worm_obj = bpy.data.objects.new("Toji_Inventory_Worm", mesh)
    bpy.context.scene.collection.objects.link(worm_obj)
    for p in worm_obj.data.polygons:
        p.use_smooth = True
    _smart_uv(worm_obj)
    worm_obj.data.materials.append(mat_worm)

    # Dark oval eyes on Inventory Worm's bulbous front-left head (`pts_s[2]` facing `-Y` forward)
    eye_bm = bmesh.new()
    h_ctr = pts_s[2][0] + Vector((0.0, -0.022 * S, 0.012 * S))
    for ex in (-0.018 * S, 0.018 * S):
        ec = h_ctr + Vector((ex, -0.016 * S, 0.010 * S))
        m_loc = Matrix.Translation(ec) @ Matrix.Diagonal((0.0085 * S, 0.0075 * S, 0.0105 * S, 1.0))
        bmesh.ops.create_icosphere(eye_bm, subdivisions=2, radius=1.0, matrix=m_loc)
    bmesh.ops.recalc_face_normals(eye_bm, faces=eye_bm.faces)
    emesh = bpy.data.meshes.new("Toji_Worm_Eyes")
    eye_bm.to_mesh(emesh)
    eye_bm.free()
    eye_obj = bpy.data.objects.new("Toji_Worm_Eyes", emesh)
    bpy.context.scene.collection.objects.link(eye_obj)
    for p in eye_obj.data.polygons:
        p.use_smooth = True
    eye_obj.data.materials.append(mat_eye)
    return worm_obj, eye_obj


def build_inverted_spear(S: float, mat_steel, mat_hilt, mat_gold):
    """Build iconic Inverted Spear of Heaven dagger rigidly positioned inside Toji's right fist grip!"""
    # Exact right-hand palm grip coords in yuji.blend scaled to 1.90m:
    # RightHand head=(-0.427, -0.020, 1.078)*S, knuckles=(-0.472, -0.050, 0.990)*S
    grip_c = Vector((-0.448 * S, -0.056 * S, 0.966 * S))
    fwd_ax = Vector((0.06, -0.97, -0.22)).normalized()   # Blade juts cleanly forward/down along fist!
    side_ax = Vector((-0.96, -0.08, 0.26)).normalized()   # Flat blade face normal-perp
    thick_ax = fwd_ax.cross(side_ax).normalized()
    side_ax = thick_ax.cross(fwd_ax).normalized()

    def wpt(f, s, t):
        return grip_c + fwd_ax * (f * S) + side_ax * (s * S) + thick_ax * (t * S)

    # 1. CRIMSON CORD-WRAPPED HILT (behind palm -> guard)
    bm_h = bmesh.new()
    hilt_rings = []
    for f, r in [(-0.105, 0.0145), (-0.075, 0.0135), (0.0, 0.0140), (0.068, 0.0155)]:
        hilt_rings.append(_limb_ellipse(wpt(f, 0, 0), side_ax, thick_ax, r * S, r * 0.85 * S, segs=14))
    _loft_rings(bm_h, hilt_rings, cap_start=True, cap_end=True)
    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    hm = bpy.data.meshes.new("Toji_Spear_Hilt")
    bm_h.to_mesh(hm)
    bm_h.free()
    hilt_obj = bpy.data.objects.new("Toji_Spear_Hilt", hm)
    bpy.context.scene.collection.objects.link(hilt_obj)
    for p in hilt_obj.data.polygons:
        p.use_smooth = True
    _smart_uv(hilt_obj)
    hilt_obj.data.materials.append(mat_hilt)

    # 2. GOLD POMMEL RING & COLLAR ACCENT
    bm_g = bmesh.new()
    collar_rings = [
        _limb_ellipse(wpt(0.068, 0, 0), side_ax, thick_ax, 0.018 * S, 0.015 * S, segs=14),
        _limb_ellipse(wpt(0.084, 0, 0), side_ax, thick_ax, 0.022 * S, 0.016 * S, segs=14),
    ]
    _loft_rings(bm_g, collar_rings, cap_start=True, cap_end=True)
    # Pommel chain ring
    ring_c = wpt(-0.122, 0, 0)
    prings = []
    for k in range(16):
        a = 2.0 * math.pi * k / 16
        c0 = ring_c + fwd_ax * (math.cos(a) * 0.018 * S) + side_ax * (math.sin(a) * 0.018 * S)
        tang = (-fwd_ax * math.sin(a) + side_ax * math.cos(a)).normalized()
        inw = (c0 - ring_c).normalized()
        prings.append(_limb_ellipse(c0, inw, thick_ax, 0.0045 * S, 0.0045 * S, segs=8))
    _loft_rings(bm_g, prings, cap_start=False, cap_end=False)
    # Connect wrap seam on torus
    bmesh.ops.bridge_loops(bm_g, edges=[e for e in bm_g.edges if e.is_boundary])
    bmesh.ops.recalc_face_normals(bm_g, faces=bm_g.faces)
    gm = bpy.data.meshes.new("Toji_Spear_Gold")
    bm_g.to_mesh(gm)
    bm_g.free()
    gold_obj = bpy.data.objects.new("Toji_Spear_Gold", gm)
    bpy.context.scene.collection.objects.link(gold_obj)
    for p in gold_obj.data.polygons:
        p.use_smooth = True
    gold_obj.data.materials.append(mat_gold)

    # 3. ASYMMETRIC DOUBLE-PRONGED AZURE-STEEL BLADE + JUTTE HOOK + GUARD
    bm_b = bmesh.new()

    # Crossguard diamond block
    guard_r = [
        [wpt(0.084, 0.044, 0.0), wpt(0.095, 0.0, 0.014), wpt(0.084, -0.044, 0.0), wpt(0.095, 0.0, -0.014)],
        [wpt(0.112, 0.032, 0.0), wpt(0.112, 0.0, 0.012), wpt(0.112, -0.032, 0.0), wpt(0.112, 0.0, -0.012)],
    ]
    _loft_rings(bm_b, guard_r, cap_start=True, cap_end=True)

    # Main sharp beveled spear blade (center/lower side, tapering to razor point at f=0.49!)
    main_specs = [
        (0.110, 0.008, 0.022, 0.0085),
        (0.220, 0.008, 0.034, 0.0095),
        (0.360, 0.004, 0.028, 0.0075),
        (0.470, 0.000, 0.010, 0.0032),
        (0.505, 0.000, 0.001, 0.0008),
    ]
    mb_rings = []
    for f, s_off, hw, ht in main_specs:
        # Diamond cross section for razor-sharp center ridge!
        mb_rings.append([
            wpt(f, s_off + hw, 0.0),
            wpt(f, s_off, ht),
            wpt(f, s_off - hw, 0.0),
            wpt(f, s_off, -ht),
        ])
    _loft_rings(bm_b, mb_rings, cap_start=True, cap_end=True)

    # Iconic asymmetrical secondary jutte prong (jutting off upper edge f=0.11..0.34!)
    prong_specs = [
        (0.110, -0.024, 0.010, 0.0065),
        (0.165, -0.056, 0.014, 0.0070),
        (0.255, -0.058, 0.011, 0.0055),
        (0.325, -0.042, 0.004, 0.0024),
        (0.345, -0.036, 0.001, 0.0008),
    ]
    pr_rings = []
    for f, s_off, hw, ht in prong_specs:
        pr_rings.append([
            wpt(f, s_off + hw, 0.0),
            wpt(f, s_off, ht),
            wpt(f, s_off - hw, 0.0),
            wpt(f, s_off, -ht),
        ])
    _loft_rings(bm_b, pr_rings, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    bm_d = bpy.data.meshes.new("Toji_Inverted_Spear")
    bm_b.to_mesh(bm_d)
    bm_b.free()
    blade_obj = bpy.data.objects.new("Toji_Inverted_Spear", bm_d)
    bpy.context.scene.collection.objects.link(blade_obj)
    for p in blade_obj.data.polygons:
        p.use_smooth = False  # Sharp crisp specular metal facets on blade edges!
    _smart_uv(blade_obj)
    blade_obj.data.materials.append(mat_steel)

    return blade_obj, hilt_obj, gold_obj
