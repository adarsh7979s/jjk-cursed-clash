"""Studio-sculpted Sukuna V2 character builder (Gojo V2 pipeline: Yuji studio base + tailored off-shoulder kimono + obi bow + non-clipping muscular torso)."""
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
    """Duplicate src_obj, delete unselected faces safely (preserving UVs + vertex weights + materials), apply world xform + scale."""
    bpy.ops.object.select_all(action="DESELECT")
    dup = src_obj.copy()
    dup.data = src_obj.data.copy()
    dup.name = new_name
    dup.data.name = f"{new_name}_Mesh"
    bpy.context.scene.collection.objects.link(dup)

    # Apply source world transform to vertices and scale by S cleanly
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


def prepare_yuji_studio_parts(src_head, src_body, S: float):
    """Extract & refine Head (grin+scowl+slots), Swept-Back Hair, Folded Scarf, Clawed Hands, and Baggy Hakama Pants from yuji.blend."""
    # 1. HEAD: preserve studio UVs + material indices cleanly (NO clearing slots afterward!)
    head_obj = src_head
    head_obj.name = "Sukuna_Head"
    mw_h = head_obj.matrix_world.copy()
    for v in head_obj.data.vertices:
        v.co = (mw_h @ v.co) * S
    head_obj.matrix_world = Matrix.Identity(4)
    head_obj.data.update()

    bm = bmesh.new()
    bm.from_mesh(head_obj.data)
    uv = bm.loops.layers.uv.active
    comps = _get_components(bm)

    # Create 5 material slots in place BEFORE assigning indices
    head_obj.data.materials.clear()
    for _ in range(5):
        head_obj.data.materials.append(None)  # 0:skin, 1:eyes, 2:lashes, 3:teeth, 4:mouth_inner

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
            mi = 3  # Upper & lower teeth rows
        elif nf >= 30 and zmax < 1.66 * S and umax < 0.10 and vmin > 0.88:
            mi = 4  # Inner mouth / tongue
        else:
            mi = 0  # Head skin + ears + neck + undercut

        for f in c:
            f.material_index = mi

    # Fix 1-face tiny nose underside pinhole (around z=1.682..1.687, y < -0.095, |x|<0.008) & sculpt open sinister Sukuna grin + brow scowl!
    z_slit = 1.6668 * 1.0  # measured exact Yuji lip crease AFTER S scale (=1.6326*S -> ~1.6668m)!
    for v in bm.verts:
        p = v.co
        # Close microscopic nose underside crease
        if abs(p.x) < 0.007 * S and p.y < -0.092 * S and (1.642 * S < p.z < 1.652 * S):
            p.y += 0.0012 * S
            p.z += 0.0008 * S
        if p.y < -0.065 * S and abs(p.x) < 0.042 * S:
            # Menacing inner brow scowl (glabella pulled down)
            if 1.698 * S < p.z < 1.725 * S and abs(p.x) < 0.028 * S:
                t_g = max(0.0, 1.0 - abs(p.x) / (0.028 * S))
                p.z -= 0.0028 * S * t_g
            # Open cocky Sukuna grin RIGHT around true mouth slit z_slit (=1.6668m)!
            if p.y < -0.075 * S and abs(p.x) < 0.023 * S:
                if z_slit <= p.z < z_slit + 0.015 * S:
                    t_c = max(0.0, 1.0 - abs(p.x) / (0.023 * S))
                    p.z += (0.0038 + 0.0015 * abs(p.x) / (0.023 * S)) * S * t_c
                    p.y -= 0.0014 * S * t_c
                elif z_slit - 0.016 * S < p.z < z_slit:
                    t_c = max(0.0, 1.0 - abs(p.x) / (0.023 * S))
                    p.z -= 0.0052 * S * (t_c ** 0.85)
                    p.y -= 0.0010 * S * t_c
                if z_slit - 0.008 * S < p.z < z_slit + 0.009 * S and 0.011 * S < abs(p.x) < 0.024 * S:
                    p.z += 0.0032 * S

    # Move teeth slightly forward (-Y) so upper white tooth row shines cleanly inside parted grin!
    teeth_verts = {v for f in bm.faces if f.material_index == 3 for v in f.verts}
    for v in teeth_verts:
        v.co.y -= 0.0042 * S

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(head_obj.data)
    bm.free()
    bpy.context.view_layer.objects.active = head_obj
    bpy.ops.object.shade_smooth()

    # Map material names/indices on src_body
    body_mats = [m.name if m else "" for m in src_body.data.materials]
    idx_weibo = body_mats.index("Cartoon_weibo")
    idx_hair = body_mats.index("Cartoon_hair")
    idx_skin = body_mats.index("Cartoon_skin")
    idx_cloth = body_mats.index("Cartoon_body")

    mw_b = src_body.matrix_world.copy()

    def f_ctr(f):
        return (mw_b @ sum((v.co for v in f.verts), Vector()) / len(f.verts))

    # 2. SCARF: C042 (Cartoon_weibo around neck Z = 1.44..1.66) MINUS front 2 buttons!
    scarf_obj = _extract_faces_to_obj(
        src_body,
        lambda f, _: (f.material_index == idx_weibo and 1.44 < f_ctr(f).z < 1.67 and abs(f_ctr(f).x) < 0.22),
        "Sukuna_Scarf",
        S,
    )
    # Remove any small button-like bumps protruding past front scarf surface & weld clean normals
    bm_sc = bmesh.new()
    bm_sc.from_mesh(scarf_obj.data)
    bmesh.ops.remove_doubles(bm_sc, verts=bm_sc.verts, dist=0.0004 * S)
    bmesh.ops.recalc_face_normals(bm_sc, faces=bm_sc.faces)
    bm_sc.to_mesh(scarf_obj.data)
    bm_sc.free()

    # 3. HAIR: Studio Cartoon_hair blades swept gently back/up while framing forehead hairline cleanly!
    hair_obj = _extract_faces_to_obj(
        src_body,
        lambda f, _: (f.material_index == idx_hair and f_ctr(f).z > 1.64),
        "Sukuna_Hair",
        S,
    )
    bm_h = bmesh.new()
    bm_h.from_mesh(hair_obj.data)
    hinge = Vector((0.0, 0.005 * S, 1.745 * S))
    front_locks = []
    for comp in _get_components(bm_h):
        c_verts = {v for f in comp for v in f.verts}
        pts = [v.co for v in c_verts]
        min_y = min(p.y for p in pts)
        if min_y < -0.022 * S:
            front_locks.append(comp)
            w_front = max(0.0, min(1.0, (-min_y - 0.022 * S) / (0.078 * S)))
            rot_c = Matrix.Rotation(math.radians(-12.0 * w_front), 3, "X")
            for v in c_verts:
                rel = v.co - hinge
                v.co = hinge + (rot_c @ rel) + Vector((0.0, 0.004 * w_front * S, -0.005 * w_front * S))
        for v in c_verts:
            t_up = max(0.0, (v.co.z - 1.72 * S) / (0.14 * S))
            v.co.z += 0.010 * t_up * S
            v.co.y += 0.005 * t_up * S
            v.co.x *= (1.0 + 0.05 * t_up)

    # Bring upper crown hairline forward slightly to cover black dome edge cleanly without overhanging forehead!
    for v in bm_h.verts:
        if v.co.y < -0.02 * S and 1.745 * S < v.co.z < 1.81 * S:
            v.co.z -= 0.014 * S
            v.co.y -= 0.006 * S

    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    bm_h.to_mesh(hair_obj.data)
    bm_h.free()
    bpy.context.view_layer.objects.active = hair_obj
    bpy.ops.object.shade_smooth()

    # 4. HANDS + SCULPTED BLACK FINGERNAIL CLAWS: C523..C526 (|X| > 0.37, Z in [0.85, 1.15])
    hand_obj = _extract_faces_to_obj(
        src_body,
        lambda f, _: (f.material_index == idx_skin and abs(f_ctr(f).x) > 0.37 and 0.85 < f_ctr(f).z < 1.15),
        "Sukuna_Hands",
        S,
    )
    # Sculpt sleek black fingernail claws onto existing 10 distal fingertip regions!
    hand_obj.data.materials.clear()
    hand_obj.data.materials.append(None)  # 0: hand skin + dorsal seal
    hand_obj.data.materials.append(None)  # 1: sleek black claws

    bm_hd = bmesh.new()
    bm_hd.from_mesh(hand_obj.data)
    bm_hd.verts.ensure_lookup_table()
    # Identify distal vertex tips using each Bip001 L/R Finger{0..4}2 group directly!
    claw_verts = set()
    for side_c in ("L", "R"):
        sx = 1.0 if side_c == "L" else -1.0
        for fi in range(5):
            vg = hand_obj.vertex_groups.get(f"Bip001 {side_c} Finger{fi}2")
            if not vg:
                continue
            dverts = []
            for v in hand_obj.data.vertices:
                if any(g.group == vg.index and g.weight > 0.50 for g in v.groups):
                    dverts.append(bm_hd.verts[v.index])
            if not dverts:
                continue
            # Tip direction toward lowest/outermost distal point of this finger
            center_d = sum((dv.co for dv in dverts), Vector()) / len(dverts)
            tip_pt = min(dverts, key=lambda dv: dv.co.z).co
            ax_d = (tip_pt - center_d)
            if ax_d.length < 1e-4:
                ax_d = Vector((0, 0, -1))
            ax_d.normalize()
            dorsal_dir = Vector((sx * 0.90, -0.25, 0.15)).normalized()
            # Project all distal vertices along ax_d to find outermost 35% (fingernail tip & bed!)
            projs = [(dv, (dv.co - center_d).dot(ax_d)) for dv in dverts]
            pmax = max(pr for _, pr in projs)
            pmin = min(pr for _, pr in projs)
            span = max(0.005 * S, pmax - pmin)
            for dv, pr in projs:
                u_tip = (pr - (pmax - 0.42 * span)) / (0.42 * span)
                if u_tip > 0.0:
                    is_dorsal = (dv.co - center_d).dot(dorsal_dir) > 0.0005 * S
                    if u_tip > 0.58 or (u_tip > 0.25 and is_dorsal):
                        claw_verts.add(dv.index)
                        ext = max(0.0, u_tip - 0.48) / 0.52
                        if ext > 0.0:
                            dv.co += ax_d * (0.0065 * ext * S) + Vector(((-sx) * 0.0014 * ext * S, 0.0, 0.0))
                            perp = dv.co - (center_d + ax_d * (dv.co - center_d).dot(ax_d))
                            dv.co -= perp * (0.34 * ext)

    for f in bm_hd.faces:
        f.material_index = 1 if all(v.index in claw_verts for v in f.verts) else 0

    bmesh.ops.recalc_face_normals(bm_hd, faces=bm_hd.faces)
    bm_hd.to_mesh(hand_obj.data)
    bm_hd.free()

    # 5. BAGGY HAKAMA PANTS: C543..C551 (STRICTLY |X| < 0.28 and Z < 1.11 to exclude sleeve cuffs!)
    pants_obj = _extract_faces_to_obj(
        src_body,
        lambda f, _: (f.material_index == idx_cloth and abs(f_ctr(f).x) < 0.28 and f_ctr(f).z < 1.11),
        "Sukuna_Hakama_Pants",
        S,
    )
    bm_pt = bmesh.new()
    bm_pt.from_mesh(pants_obj.data)
    for v in bm_pt.verts:
        p = v.co
        # Smoothly narrow outer thigh/pelvis volume above knee (z > 0.48*S) so kimono skirt NEVER gets poked!
        if p.z > 0.48 * S:
            t_in = min(1.0, (p.z - 0.48 * S) / (0.45 * S))
            hip_x = (0.115 if p.x >= 0 else -0.115) * S * (1.0 - t_in * 0.65)
            p.x = hip_x + (p.x - hip_x) * (1.0 - 0.16 * t_in)
            p.y *= (1.0 - 0.14 * t_in)
    bmesh.ops.remove_doubles(bm_pt, verts=bm_pt.verts, dist=0.0003 * S)
    bmesh.ops.recalc_face_normals(bm_pt, faces=bm_pt.faces)
    bm_pt.to_mesh(pants_obj.data)
    bm_pt.free()

    # Delete original src_body (replaced by sculpted Sukuna_Scarf, Hair, Hands, Pants + custom Kimono & Bare Torso!)
    bpy.data.objects.remove(src_body, do_unlink=True)
    return head_obj, hair_obj, scarf_obj, hand_obj, pants_obj


def build_sukuna_muscular_body(S: float, mat_skin):
    """Build muscular chest/pecs/shoulders/arms cleanly matched to Yuji neck/wrists with covered abdomen recessed inside kimono."""
    bm = bmesh.new()

    # Torso aligned 1:1 with Yuji chest/waist; hidden waist & lower chest recessed cleanly (-24mm) inside kimono so torso NEVER clips chest/obi in Malevolent_Shrine!
    torso_specs = [
        (1.06 * S, -0.008 * S, 0.105, 0.068, 0.000, 0.08),
        (1.16 * S, -0.004 * S, 0.126, 0.082, 0.002, 0.12),
        (1.27 * S,  0.000 * S, 0.168, 0.110, 0.006, 0.18),
        (1.37 * S,  0.008 * S, 0.184, 0.118, 0.008, 0.16),
        (1.44 * S,  0.018 * S, 0.168, 0.102, 0.008, 0.10),
        (1.50 * S,  0.022 * S, 0.082, 0.068, 0.004, 0.04),
        (1.56 * S,  0.016 * S, 0.046, 0.048, 0.002, 0.00),
    ]
    t_rings = []
    for zc, yc, rx, ry, zt, pb in torso_specs:
        ring = _ellipse_ring(Vector((0.0, yc, zc)), rx * S, ry * S, segs=32, z_tilt_y=zt * S, pinch_back=pb)
        for p in ring:
            if p.y < yc - 0.03 * S and 1.25 * S < p.z < 1.40 * S:
                pec = math.exp(-(((abs(p.x) - 0.068 * S) / (0.052 * S)) ** 2))
                p.y -= 0.012 * S * pec
            if p.z < 1.22 * S or (p.x > 0.035 * S and p.z < 1.44 * S):
                inw = 0.80 if p.z < 1.22 * S else 0.86
                p.x *= inw
                p.y = yc + (p.y - yc) * inw
        t_rings.append(ring)
    _loft_rings(bm, t_rings, cap_start=True, cap_end=True)

    # Arms matched 1:1 to Yuji joint coordinates with smooth flare bridging into scapula/pecs
    for sx in (1.0, -1.0):
        p_sh_in = Vector((sx * 0.108 * S, 0.018 * S, 1.418 * S))
        p_sh = Vector((sx * 0.165 * S, 0.032 * S, 1.430 * S))
        p_el = Vector((sx * 0.286 * S, 0.033 * S, 1.254 * S))
        p_wr = Vector((sx * 0.422 * S, -0.012 * S, 1.095 * S))

        pts_r = [
            (p_sh_in, 0.072 * S, 0.068 * S),
            (p_sh, 0.062 * S, 0.059 * S),
            (p_sh.lerp(p_el, 0.26), 0.054 * S, 0.052 * S),  # deltoid cap
            (p_sh.lerp(p_el, 0.65), 0.047 * S, 0.045 * S),  # bicep
            (p_el, 0.040 * S, 0.038 * S),                   # elbow
            (p_el.lerp(p_wr, 0.35), 0.042 * S, 0.040 * S),  # forearm belly
            (p_el.lerp(p_wr, 0.72), 0.033 * S, 0.031 * S),
            (p_wr, 0.026 * S, 0.024 * S),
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
    mesh = bpy.data.meshes.new("Sukuna_Body_Skin")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Sukuna_Body_Skin", mesh)
    bpy.context.scene.collection.objects.link(obj)
    for p in obj.data.polygons:
        p.use_smooth = True
    _smart_uv(obj)
    obj.data.materials.append(mat_skin)
    return obj


def _kimono_top_edge(a: float, S: float) -> float:
    """Smooth parametric upper neckline Z(angle) with clean V-collar front & bare right scapula back."""
    ca, sa = math.cos(a), math.sin(a)
    z_val = 1.495
    if sa < 0.10:
        front_w = max(0.0, min(1.0, (0.10 - sa) / 1.10))
        if ca > -0.05:
            # Left chest V-collar smoothly sloping from Left neck (1.495) down to sternum overlap (1.20)
            t_v = max(0.0, min(1.0, (0.42 - ca) / 0.47))
            z_val = min(z_val, 1.495 - 0.295 * (t_v ** 1.10) * front_w)
    if ca < 0.28:
        t_r = max(0.0, min(1.0, (0.28 - ca) / 1.05))
        if sa >= -0.10:
            # Back diagonal drop exposing bare right scapula & shoulder blade tattoo cleanly!
            z_val = min(z_val, 1.495 - 0.305 * (t_r ** 0.90))
        else:
            # Smooth angled dip across right ribcage/chest below right pectoral
            z_val = min(z_val, 1.245 - 0.045 * t_r)
    return z_val * S


def build_sukuna_kimono_v2(S: float, mat_kimono, mat_lapel):
    """Build smooth Subsurf-ready asymmetric off-shoulder Kimono + draped bell sleeves + surface-snapped charcoal lapel trim."""
    bm_k = bmesh.new()
    n_ang = 48

    # 1. SKIRT SECTION (z = 0.36..1.03*S): Wide A-line wrap clearing Yuji pants generously + right-over-left front panel!
    z_sk_levels = [0.36, 0.50, 0.66, 0.84, 0.96, 1.03]
    sk_rings = []
    n_wrap = 48
    for zv in z_sk_levels:
        t_hem = max(0.0, (1.00 - zv) / 0.64)
        rx = (0.172 + 0.105 * (t_hem ** 0.85)) * S
        ry = (0.122 + 0.068 * (t_hem ** 0.85)) * S
        yc = (0.008 + 0.025 * t_hem) * S
        if zv >= 0.95:
            rx *= 0.96
            ry *= 0.96
        row = []
        for i in range(n_wrap):
            u = i / (n_wrap - 1)
            ang = math.radians(-82.0 + u * 366.0)
            ca, sa = math.cos(ang), math.sin(ang)
            ov = (0.007 * (u ** 3.0) - 0.006 * ((1.0 - u) ** 3.0)) * S
            pleat = 0.005 * S * math.sin(ang * 7.0) * t_hem
            px = ca * (rx + ov + pleat)
            py = yc + sa * (ry + ov + pleat)
            pz = zv * S
            if zv < 0.42 and u > 0.88:
                pz += 0.038 * S * ((u - 0.88) / 0.12)
            row.append(Vector((px, py, pz)))
        sk_rings.append(row)

    sk_vrings = [[bm_k.verts.new(p) for p in ring] for ring in sk_rings]
    for ri in range(len(sk_vrings) - 1):
        r0, r1 = sk_vrings[ri], sk_vrings[ri + 1]
        for i in range(n_wrap - 1):
            bm_k.faces.new((r0[i], r0[i + 1], r1[i + 1], r1[i]))

    # 2. UPPER BODICE SECTION (waist z=1.02*S -> parametric z_top(ang))
    n_up_rows = 10
    up_rings = []
    for ir in range(n_up_rows):
        v_t = ir / (n_up_rows - 1)
        ring = []
        for i in range(n_ang):
            ang = 2.0 * math.pi * i / n_ang
            ca, sa = math.cos(ang), math.sin(ang)
            zt = _kimono_top_edge(ang, S)
            pz = (1.02 * S) * (1.0 - v_t) + zt * v_t
            u_z = max(0.0, min(1.0, (pz / S - 1.02) / 0.48))
            rx = (0.168 + 0.044 * math.sin(u_z * math.pi * 0.72)) * S
            ry = (0.118 + 0.020 * math.sin(u_z * math.pi * 0.75)) * S
            yc = (-0.006 + 0.020 * u_z) * S
            if pz / S < 1.08:
                rx *= 0.96
                ry *= 0.96
            pleat = 0.004 * S * math.sin(ang * 6.0) * (1.0 - v_t * 0.5)
            pt = Vector((ca * (rx + pleat), yc + sa * (ry + pleat), pz))
            if ir >= n_up_rows - 2 and ca < 0.18:
                pt.x *= 0.95
                pt.y = yc + (pt.y - yc) * 0.94
            ring.append(pt)
        up_rings.append(ring)
    _loft_rings(bm_k, up_rings, cap_start=False, cap_end=False)

    # 3. TAILORED WIDE BELL KIMONO SLEEVES (Sode): overlap Left shoulder cleanly (+X cap) to seal shoulder gap!
    for side, sx in [("L", 1.0), ("R", -1.0)]:
        u_start = -0.06 if side == "L" else 0.34
        p_sh = Vector((sx * 0.165 * S, 0.032 * S, 1.432 * S))
        p_wr = Vector((sx * 0.382 * S, 0.002 * S, 1.148 * S))
        s_steps = 9
        sl_rings = []
        n_sl = 24
        for is_step in range(s_steps):
            t = u_start + (1.0 - u_start) * (is_step / (s_steps - 1))
            c = p_sh.lerp(p_wr, t)
            arm_dir = (p_wr - p_sh).normalized()
            ax_f = Vector((0.0, -1.0, 0.0))
            ax_u = ax_f.cross(arm_dir).normalized()
            if ax_u.z < 0:
                ax_u = -ax_u
            hang_drop = (0.110 + 0.135 * (max(0.0, t) ** 0.72)) * S
            top_rad = (0.078 if side == "L" else 0.066) * S
            side_rad = (0.070 + 0.015 * max(0.0, t)) * S
            ring = []
            for k in range(n_sl):
                ang = 2.0 * math.pi * k / n_sl
                cf, cu = math.cos(ang), math.sin(ang)
                fold = 0.004 * S * math.sin(ang * 5.0 + t * 3.5)
                if cu >= 0:
                    pt = c + ax_f * (cf * (side_rad + fold)) + ax_u * (cu * top_rad)
                else:
                    pt = c + ax_f * (cf * (side_rad * (1.0 + 0.12 * abs(cu)) + fold)) + ax_u * (cu * hang_drop)
                ring.append(pt)
            sl_rings.append(ring)
        _loft_rings(bm_k, sl_rings, cap_start=False, cap_end=False)

    bmesh.ops.recalc_face_normals(bm_k, faces=bm_k.faces)
    kmesh = bpy.data.meshes.new("Sukuna_Kimono")
    bm_k.to_mesh(kmesh)
    bm_k.free()
    kobj = bpy.data.objects.new("Sukuna_Kimono", kmesh)
    bpy.context.scene.collection.objects.link(kobj)

    sol = kobj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.006 * S
    sol.offset = 1.0
    bpy.context.view_layer.objects.active = kobj
    bpy.ops.object.modifier_apply(modifier="Solidify")
    sub = kobj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    bpy.ops.object.modifier_apply(modifier="Subsurf")
    for p in kobj.data.polygons:
        p.use_smooth = True
    _smart_uv(kobj)
    kobj.data.materials.append(mat_kimono)

    # 4. SURFACE-SNAPPED DARK CHARCOAL KIMONO LAPEL TRIM (snapped strictly +3.5mm proud onto kobj outer surface!)
    def snap_to_kimono(pt_approx):
        probe = pt_approx + Vector((0.0, -0.06 * S, 0.0))
        hit, loc, norm, _ = kobj.closest_point_on_mesh(probe)
        if hit and norm.length > 1e-4:
            return loc + norm.normalized() * (0.0038 * S), norm.normalized()
        return pt_approx, Vector((0.0, -1.0, 0.0))

    bm_l = bmesh.new()
    lapel_main = [
        Vector(( 0.068 * S, -0.015 * S, 1.488 * S)),
        Vector(( 0.045 * S, -0.065 * S, 1.400 * S)),
        Vector(( 0.012 * S, -0.095 * S, 1.300 * S)),
        Vector((-0.025 * S, -0.105 * S, 1.185 * S)),
        Vector((-0.038 * S, -0.110 * S, 1.045 * S)),
        Vector((-0.040 * S, -0.130 * S, 0.840 * S)),
        Vector((-0.036 * S, -0.155 * S, 0.650 * S)),
        Vector((-0.028 * S, -0.180 * S, 0.480 * S)),
        Vector((-0.020 * S, -0.220 * S, 0.362 * S)),
    ]
    lapel_right = [
        Vector((-0.145 * S, -0.055 * S, 1.215 * S)),
        Vector((-0.088 * S, -0.095 * S, 1.225 * S)),
        Vector((-0.030 * S, -0.106 * S, 1.238 * S)),
        Vector((-0.002 * S, -0.104 * S, 1.250 * S)),
    ]
    for path in (lapel_main, lapel_right):
        snapped = [snap_to_kimono(pt) for pt in path]
        l_rings = []
        for idx, (pt, nrm) in enumerate(snapped):
            tan = (snapped[idx + 1][0] - pt).normalized() if idx < len(snapped) - 1 else (pt - snapped[idx - 1][0]).normalized()
            side_w = tan.cross(nrm).normalized()
            hw, ht = 0.026 * S, 0.0075 * S
            l_rings.append([
                pt + side_w * hw - nrm * ht,
                pt + side_w * hw + nrm * ht,
                pt - side_w * hw + nrm * ht,
                pt - side_w * hw - nrm * ht,
            ])
        _loft_rings(bm_l, l_rings, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm_l, faces=bm_l.faces)
    lmesh = bpy.data.meshes.new("Sukuna_Kimono_Lapel")
    bm_l.to_mesh(lmesh)
    bm_l.free()
    lobj = bpy.data.objects.new("Sukuna_Kimono_Lapel", lmesh)
    bpy.context.scene.collection.objects.link(lobj)
    for p in lobj.data.polygons:
        p.use_smooth = True
    _smart_uv(lobj)
    lobj.data.materials.append(mat_lapel)
    return kobj, lobj


def build_sukuna_obi_v2(S: float, mat_obi, mat_obi_gold):
    """Build pleated Obi waist sash strictly OUTSIDE pinched kimono + folded back bow knot + surface-proud bronze-gold swirls."""
    bm_ob = bmesh.new()
    # Waist sash band (rx=0.186..0.198*S, ry=0.135..0.146*S -> +18mm clear OUTSIDE pinched kimono waist!)
    ob_rings = []
    for k in range(10):
        t = k / 9.0
        zc = (0.955 + t * 0.145) * S
        bulge = 0.011 * math.sin(t * math.pi) + 0.006 * math.sin(t * math.pi * 6.0)
        ob_rings.append(_ellipse_ring(Vector((0.0, -0.004 * S, zc)), (0.184 + bulge) * S, (0.134 + bulge) * S, segs=36))
    _loft_rings(bm_ob, ob_rings, cap_start=True, cap_end=True)

    # Back Bow Knot + 2 Folded Sash Wings & Hanging Tails
    knot_c = Vector((0.0, 0.138 * S, 1.028 * S))
    for sx, tilt_z in [(-1.0, 0.36), (1.0, -0.36)]:
        w_dir = Vector((sx * math.cos(tilt_z), 0.12, sx * math.sin(tilt_z) * 0.65)).normalized()
        up_d = Vector((0.0, 0.0, 1.0))
        th_d = w_dir.cross(up_d).normalized()
        up_d = th_d.cross(w_dir).normalized()
        w_rings = []
        for s_i in range(6):
            u = s_i / 5.0
            p = knot_c + w_dir * (0.014 * S + u * 0.118 * S) + Vector((0, 0.018 * (1 - u * 0.5) * S, 0))
            w_h = (0.038 + 0.014 * math.sin(u * math.pi)) * S
            th_h = (0.020 + 0.008 * math.sin(u * math.pi)) * S
            w_rings.append(_limb_ellipse(p, th_d, up_d, w_h, th_h, segs=14))
        _loft_rings(bm_ob, w_rings, cap_start=True, cap_end=True)

    # Center vertical bow knot wrap
    c_rings = []
    for k in range(6):
        u = (k / 5.0) * 2.0 - 1.0
        p = knot_c + Vector((0.0, 0.022 * S, u * 0.048 * S))
        c_rings.append(_limb_ellipse(p, Vector((0, 1, 0)), Vector((1, 0, 0)), 0.038 * S, 0.024 * S, segs=14))
    _loft_rings(bm_ob, c_rings, cap_start=True, cap_end=True)

    # Hanging folded bow sash tails
    for sx in (-1.0, 1.0):
        t_rings = []
        for k in range(5):
            u = k / 4.0
            p = knot_c + Vector((sx * (0.032 + u * 0.048) * S, (0.016 + u * 0.016) * S, (-0.018 - u * 0.092) * S))
            t_rings.append(_limb_ellipse(p, Vector((0, 1, 0)), Vector((1, 0, 0)), 0.032 * S, 0.012 * S, segs=12))
        _loft_rings(bm_ob, t_rings, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm_ob, faces=bm_ob.faces)
    omesh = bpy.data.meshes.new("Sukuna_Obi_Sash")
    bm_ob.to_mesh(omesh)
    bm_ob.free()
    oobj = bpy.data.objects.new("Sukuna_Obi_Sash", omesh)
    bpy.context.scene.collection.objects.link(oobj)
    sub_o = oobj.modifiers.new("Subsurf", "SUBSURF")
    sub_o.levels = 1
    sub_o.render_levels = 1
    bpy.context.view_layer.objects.active = oobj
    bpy.ops.object.modifier_apply(modifier="Subsurf")
    for p in oobj.data.polygons:
        p.use_smooth = True
    _smart_uv(oobj)
    oobj.data.materials.append(mat_obi)

    # Surface-Snapped Proud Antique Bronze-Gold Swirl Emblems (0% buried inside bow wings!)
    bm_g = bmesh.new()
    for sx, tilt_z in [(-1.0, 0.36), (1.0, -0.36)]:
        w_dir = Vector((sx * math.cos(tilt_z), 0.12, sx * math.sin(tilt_z) * 0.65)).normalized()
        probe = knot_c + w_dir * (0.080 * S) + Vector((0, 0.060 * S, 0))
        hit, loc, norm, _ = oobj.closest_point_on_mesh(probe)
        sw_c = (loc + norm * (0.0042 * S)) if hit else (knot_c + w_dir * (0.080 * S) + Vector((0, 0.045 * S, 0)))
        out_n = norm.normalized() if (hit and norm.length > 1e-4) else Vector((0.0, 1.0, 0.0))
        u_ax = (w_dir - out_n * w_dir.dot(out_n)).normalized()
        v_ax = out_n.cross(u_ax).normalized()
        n_sp = 42
        pts_c = []
        for i in range(n_sp):
            f = i / (n_sp - 1)
            p_flat = sw_c + u_ax * (math.cos(f * 4.2 * math.pi) * (0.003 + 0.022 * f) * S) + v_ax * (math.sin(f * 4.2 * math.pi) * (0.003 + 0.022 * f) * S)
            h_i, l_i, n_i, _ = oobj.closest_point_on_mesh(p_flat + out_n * (0.02 * S))
            pts_c.append((l_i + n_i * (0.0038 * S)) if h_i else p_flat)
        g_rings = []
        for idx, pc in enumerate(pts_c):
            tan = (pts_c[idx + 1] - pc).normalized() if idx < len(pts_c) - 1 else (pc - pts_c[idx - 1]).normalized()
            bn = tan.cross(out_n).normalized()
            g_rings.append([
                pc + bn * (math.cos(2 * math.pi * k / 8) * 0.0028 * S) + out_n * (math.sin(2 * math.pi * k / 8) * 0.0028 * S)
                for k in range(8)
            ])
        _loft_rings(bm_g, g_rings, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm_g, faces=bm_g.faces)
    gmesh = bpy.data.meshes.new("Sukuna_Obi_Swirls")
    bm_g.to_mesh(gmesh)
    bm_g.free()
    gobj = bpy.data.objects.new("Sukuna_Obi_Swirls", gmesh)
    bpy.context.scene.collection.objects.link(gobj)
    for p in gobj.data.polygons:
        p.use_smooth = True
    gobj.data.materials.append(mat_obi_gold)
    return oobj, gobj


def build_sukuna_tabi_and_sandals(S: float, mat_tabi, mat_sole, mat_straps):
    """Build crisp white Japanese Tabi socks & strapped Waraji sandals matched 1:1 to Yuji ankle cuffs."""
    # From yuji.blend measurements: Ankle ctr (~±0.188, 0.038, 0.106), Ball/Toe (~±0.221, -0.054, 0.057)
    bm_t = bmesh.new()
    bm_s = bmesh.new()
    bm_st = bmesh.new()

    for sx in (1.0, -1.0):
        cuff_pt = Vector((sx * 0.174 * S, 0.052 * S, 0.300 * S))
        ankle = Vector((sx * 0.188 * S, 0.038 * S, 0.106 * S))
        toe = Vector((sx * 0.236 * S, -0.105 * S, 0.022 * S))

        fwd_f = (Vector((toe.x, toe.y, 0.0)) - Vector((ankle.x, ankle.y, 0.0))).normalized()
        side_f = fwd_f.cross(Vector((0, 0, 1))).normalized()
        heel_c = Vector((ankle.x, ankle.y, 0.022 * S))

        sock_pts = [
            _limb_ellipse(cuff_pt, fwd_f, side_f, 0.042 * S, 0.044 * S, segs=18),
            _limb_ellipse(ankle, fwd_f, side_f, 0.044 * S, 0.048 * S, segs=18),
            _limb_ellipse(heel_c + fwd_f * (0.045 * S) + Vector((0, 0, 0.024 * S)), fwd_f, side_f, 0.044 * S, 0.050 * S, segs=18),
            _limb_ellipse(heel_c + fwd_f * (0.115 * S) + Vector((0, 0, 0.015 * S)), fwd_f, side_f, 0.045 * S, 0.040 * S, segs=18),
            _limb_ellipse(heel_c + fwd_f * (0.175 * S) + Vector((0, 0, 0.008 * S)), fwd_f, side_f, 0.038 * S, 0.022 * S, segs=18),
            _limb_ellipse(heel_c + fwd_f * (0.200 * S) + Vector((0, 0, 0.006 * S)), fwd_f, side_f, 0.022 * S, 0.012 * S, segs=18),
        ]
        _loft_rings(bm_t, sock_pts, cap_start=True, cap_end=True)

        # Grounded sandal sole at Z = 0.0
        sole_c = Vector((ankle.x, ankle.y, 0.0)) + fwd_f * (0.088 * S)
        s_rings = []
        for sz in (0.0, 0.018 * S):
            ring = []
            for k in range(22):
                a = 2.0 * math.pi * k / 22
                ring.append(sole_c + side_f * (math.cos(a) * 0.050 * S) + fwd_f * (math.sin(a) * 0.128 * S) + Vector((0, 0, sz)))
            s_rings.append(ring)
        _loft_rings(bm_s, s_rings, cap_start=True, cap_end=True)

        # Dark V-straps raised +4mm clear above white sock instep
        toe_post = sole_c + fwd_f * (0.088 * S) + Vector((0, 0, 0.018 * S))
        for st_sx in (-1.0, 1.0):
            s_path = [
                toe_post,
                sole_c + fwd_f * (0.040 * S) + side_f * (st_sx * 0.036 * S) + Vector((0, 0, 0.048 * S)),
                sole_c - fwd_f * (0.022 * S) + side_f * (st_sx * 0.049 * S) + Vector((0, 0, 0.028 * S)),
                sole_c - fwd_f * (0.050 * S) + side_f * (st_sx * 0.049 * S) + Vector((0, 0, 0.014 * S)),
            ]
            st_rings = []
            for idx, sp in enumerate(s_path):
                tan = (s_path[idx + 1] - sp).normalized() if idx < len(s_path) - 1 else (sp - s_path[idx - 1]).normalized()
                up = Vector((0, 0, 1))
                sn = tan.cross(up).normalized()
                st_rings.append(_limb_ellipse(sp, up, sn, 0.007 * S, 0.004 * S, segs=10))
            _loft_rings(bm_st, st_rings, cap_start=True, cap_end=True)

    created = []
    for nm, bm_cur, mat in [
        ("Sukuna_Tabi_Socks", bm_t, mat_tabi),
        ("Sukuna_Sandals_Sole", bm_s, mat_sole),
        ("Sukuna_Sandals_Straps", bm_st, mat_straps),
    ]:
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
        created.append(ob)
    return created
