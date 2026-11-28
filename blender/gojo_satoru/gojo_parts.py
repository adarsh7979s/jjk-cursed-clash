"""Procedural high-detail anatomical & signature sub-parts for Gojo Satoru in Blender 5.0."""
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix


def _ensure_collection(name: str):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def _link_obj(obj, col_name: str):
    col = _ensure_collection(col_name)
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def _loft_rings(bm: bmesh.types.BMesh, rings: list[list[Vector]], cap_start=True, cap_end=True) -> None:
    """Connect sequential vertex rings cleanly into quads."""
    vert_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(vert_rings[0])
    for r_idx in range(len(vert_rings) - 1):
        r0 = vert_rings[r_idx]
        r1 = vert_rings[r_idx + 1]
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    if cap_start and len(vert_rings[0]) >= 3:
        bm.faces.new(list(reversed(vert_rings[0])))
    if cap_end and len(vert_rings[-1]) >= 3:
        bm.faces.new(vert_rings[-1])


def _ring_ellipse(center: Vector, axis_a: Vector, axis_b: Vector, ra: float, rb: float, segs: int = 12) -> list[Vector]:
    return [
        center + axis_a * (math.cos(2.0 * math.pi * i / segs) * ra) + axis_b * (math.sin(2.0 * math.pi * i / segs) * rb)
        for i in range(segs)
    ]


def get_hand_frame(side: str):
    """Return consistent (u_down, u_fwd, u_palm_in, curl_ax) basis vectors for L or R hand."""
    sx = 1.0 if side == "L" else -1.0
    u_down = Vector((sx * 0.25, -0.05, -0.967)).normalized()
    u_palm_in = Vector((-sx * 0.94, 0.22, -0.22)).normalized()
    u_fwd = u_palm_in.cross(u_down).normalized()
    u_palm_in = u_down.cross(u_fwd).normalized()
    if u_palm_in.x * (-sx) < 0:
        u_palm_in = -u_palm_in
        u_fwd = -u_fwd
    if u_fwd.y > 0:
        u_fwd = -u_fwd

    curl_ax = u_fwd
    if (Matrix.Rotation(math.radians(30.0), 3, curl_ax) @ u_down).dot(u_palm_in) < 0:
        curl_ax = -curl_ax
    return u_down, u_fwd, u_palm_in, curl_ax


def get_hand_finger_specs(side: str, wrist_center: Vector) -> dict:
    """Return exact 3D joint chain [MCP, PIP, DIP, Tip] for all 5 splayed fingers of a hand."""
    u_down, u_fwd, u_palm_in, curl_ax = get_hand_frame(side)

    thumb_dir = (u_down * 0.78 + u_fwd * 0.45 + u_palm_in * 0.42).normalized()
    thumb_curl = (u_down * 0.38 - u_fwd * 0.56 + u_palm_in * 0.73).normalized()
    if (Matrix.Rotation(math.radians(25.0), 3, thumb_curl) @ thumb_dir).dot(u_palm_in) < 0:
        thumb_curl = -thumb_curl

    defs = {
        "Thumb":  ((0.020, +0.024, 0.006), thumb_dir, (0.029, 0.023, 0.017), (6.0, 9.0, 7.0), (0.0118, 0.0096, 0.0082, 0.0065), thumb_curl),
        "Index":  ((0.072, +0.029, 0.001), (u_down + u_fwd * 0.16 + u_palm_in * 0.07).normalized(), (0.036, 0.024, 0.019), (7.0, 11.0, 8.0), (0.0092, 0.0080, 0.0070, 0.0055), curl_ax),
        "Middle": ((0.075, +0.010, 0.000), (u_down + u_fwd * 0.04 + u_palm_in * 0.08).normalized(), (0.041, 0.026, 0.020), (8.0, 12.0, 9.0), (0.0094, 0.0082, 0.0072, 0.0056), curl_ax),
        "Ring":   ((0.073, -0.009, 0.001), (u_down - u_fwd * 0.06 + u_palm_in * 0.09).normalized(), (0.037, 0.024, 0.019), (9.0, 13.0, 9.0), (0.0089, 0.0077, 0.0067, 0.0052), curl_ax),
        "Pinky":  ((0.068, -0.027, 0.002), (u_down - u_fwd * 0.17 + u_palm_in * 0.11).normalized(), (0.029, 0.019, 0.015), (10.0, 14.0, 10.0), (0.0079, 0.0068, 0.0059, 0.0046), curl_ax),
    }

    joints = {}
    for fname, (rloc, bdir, slens, curls, _rads, rax) in defs.items():
        p = wrist_center + u_down * rloc[0] + u_fwd * rloc[1] + u_palm_in * rloc[2]
        d = bdir
        pts = [p]
        for sl, cu in zip(slens, curls):
            d = (Matrix.Rotation(math.radians(cu), 3, rax) @ d).normalized()
            p = p + d * sl
            pts.append(p)
        joints[fname] = (pts, defs[fname])
    return joints


def build_sculpted_hand(
    side: str,
    wrist_center: Vector,
    arm_dir: Vector,
    col_name: str = "Gojo_Character",
):
    """Build a seamless voxel-remeshed 5-finger articulated anatomical hand."""
    name = f"Gojo_Hand_{side}"
    u_down, u_fwd, u_palm_in, _ = get_hand_frame(side)

    bm = bmesh.new()

    # 1. Wrist + Natural Tapered Palm Loft (shortened to 7.6cm for authentic palm:finger ratio)
    palm_specs = [
        (-0.022, 0.000, 0.024, 0.015, 0.000),  # tucked cleanly inside sleeve cuff
        (0.000,  0.000, 0.026, 0.016, 0.000),  # wrist crease
        (0.020,  0.002, 0.032, 0.016, 0.002),  # heel / thenar base
        (0.042,  0.003, 0.037, 0.014, 0.003),  # mid palm
        (0.062,  0.001, 0.038, 0.012, 0.002),  # metacarpal arch
        (0.075,  0.000, 0.034, 0.009, 0.001),  # tapered knuckle ridge
    ]
    palm_rings = []
    segs = 16
    for d_len, d_in, w_half, t_half, cup in palm_specs:
        c = wrist_center + u_down * d_len + u_palm_in * d_in
        ring = []
        for i in range(segs):
            ang = 2.0 * math.pi * i / segs
            ca, sa = math.cos(ang), math.sin(ang)
            palm_offset = -cup * max(0.0, sa) + (cup * 0.45) * max(0.0, -sa)
            ring.append(c + u_fwd * (ca * w_half) + u_palm_in * (sa * t_half + palm_offset))
        palm_rings.append(ring)
    _loft_rings(bm, palm_rings, cap_start=True, cap_end=True)

    # 2. 5 Separated Splayed Fingers
    joint_map = get_hand_finger_specs(side, wrist_center)
    for fname, (pts, (rloc, bdir, slens, curls, radii, rax)) in joint_map.items():
        p_embed = pts[0] - bdir * 0.010
        pos_pts = [
            p_embed,
            pts[0],
            pts[0].lerp(pts[1], 0.5),
            pts[1],
            pts[1].lerp(pts[2], 0.5),
            pts[2],
            pts[2].lerp(pts[3], 0.55),
            pts[3],
        ]
        r_profile = [
            radii[0] * 1.15,
            radii[0] * 1.02,
            radii[0] * 0.89,
            radii[1] * 1.02,
            radii[1] * 0.87,
            radii[2] * 1.01,
            radii[2] * 0.83,
            radii[3] * 0.42,
        ]
        rings = []
        for idx, (pt, rad) in enumerate(zip(pos_pts, r_profile)):
            fd = (pos_pts[idx + 1] - pt).normalized() if idx < len(pos_pts) - 1 else (pt - pos_pts[idx - 1]).normalized()
            side_ax = rax.normalized()
            thick_ax = fd.cross(side_ax).normalized()
            side_ax = thick_ax.cross(fd).normalized()
            rings.append(_ring_ellipse(pt, side_ax, thick_ax, rad * 1.02, rad * 0.90, segs=12))
        _loft_rings(bm, rings, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    _link_obj(obj, col_name)

    rem = obj.modifiers.new("VoxelMerge", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.0018
    rem.use_smooth_shade = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=rem.name)

    sm = obj.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.55
    sm.iterations = 6
    bpy.ops.object.modifier_apply(modifier=sm.name)

    dec = obj.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = 0.24
    bpy.ops.object.modifier_apply(modifier=dec.name)

    for p in obj.data.polygons:
        p.use_smooth = True

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.01)
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj


def build_eyes_and_brows(
    eye_center_l: Vector,
    eye_center_r: Vector,
    eye_radius: float = 0.0135,
    col_name: str = "Gojo_Character",
):
    """Build modeled eyeballs (UV-mapped to Six Eyes), sculpted skin eyelids, lashes, and brows."""
    created = []
    for side, center in [("L", eye_center_l), ("R", eye_center_r)]:
        bm_e = bmesh.new()
        bmesh.ops.create_uvsphere(bm_e, u_segments=32, v_segments=20, radius=eye_radius)
        bmesh.ops.transform(bm_e, matrix=Matrix.Rotation(math.radians(90.0), 4, "X"), verts=bm_e.verts)
        for v in bm_e.verts:
            v.co.x *= 1.08
            v.co.y *= 0.85
            v.co.z *= 0.96
        bmesh.ops.recalc_face_normals(bm_e, faces=bm_e.faces)

        emesh = bpy.data.meshes.new(f"Gojo_Eye_{side}")
        bm_e.to_mesh(emesh)
        bm_e.free()

        eye = bpy.data.objects.new(f"Gojo_Eye_{side}", emesh)
        eye.location = center
        for p in eye.data.polygons:
            p.use_smooth = True

        uv_layer = emesh.uv_layers.new(name="UVMap")
        r_proj = eye_radius * 0.86
        for poly in emesh.polygons:
            for li in poly.loop_indices:
                v = emesh.vertices[emesh.loops[li].vertex_index].co
                u = 0.5 + (v.x / (2.0 * r_proj))
                vv = 0.5 + (v.z / (2.0 * r_proj))
                if v.y > 0.002:
                    u, vv = 0.05, 0.05
                uv_layer.data[li].uv = (max(0.0, min(1.0, u)), max(0.0, min(1.0, vv)))
        _link_obj(eye, col_name)
        created.append(eye)

        # Skin Eyelid Hoods (upper + lower lids wrapping smoothly around eyeball to form almond anime eye!)
        sx = 1.0 if side == "L" else -1.0
        bm_lid = bmesh.new()
        # Upper eyelid hood covers top 35% of eyeball seamlessly into brow socket
        n_lpts = 15
        lid_rings_up = []
        for i in range(n_lpts):
            t = (i / (n_lpts - 1)) * 2.0 - 1.0
            lx = center.x + sx * (t * 0.0155 + 0.0012 * max(0.0, t))
            lz_bot = center.z + 0.0056 - 0.0046 * (t ** 2) + 0.0018 * t
            lz_top = center.z + 0.0155 - 0.0025 * (t ** 2)
            ly_front = center.y - math.sqrt(max(0.00002, (eye_radius * 0.94) ** 2 - min(eye_radius * 0.90, abs(lx - center.x)) ** 2))
            lid_rings_up.append([
                Vector((lx, ly_front - 0.0012, lz_bot)),
                Vector((lx, ly_front + 0.0055, lz_bot + 0.0012)),
                Vector((lx, ly_front + 0.0070, lz_top)),
                Vector((lx, ly_front - 0.0005, lz_top)),
            ])
        _loft_rings(bm_lid, lid_rings_up, cap_start=True, cap_end=True)

        # Lower eyelid rim covers bottom 30% of eyeball cleanly
        lid_rings_lo = []
        for i in range(n_lpts):
            t = (i / (n_lpts - 1)) * 2.0 - 1.0
            lx = center.x + sx * t * 0.0148
            lz_top = center.z - 0.0048 + 0.0024 * (t ** 2) + 0.0008 * t
            lz_bot = center.z - 0.0145 + 0.0020 * (t ** 2)
            ly_front = center.y - math.sqrt(max(0.00002, (eye_radius * 0.92) ** 2 - min(eye_radius * 0.88, abs(lx - center.x)) ** 2))
            lid_rings_lo.append([
                Vector((lx, ly_front - 0.0008, lz_top)),
                Vector((lx, ly_front + 0.0055, lz_top - 0.0008)),
                Vector((lx, ly_front + 0.0065, lz_bot)),
                Vector((lx, ly_front - 0.0002, lz_bot)),
            ])
        _loft_rings(bm_lid, lid_rings_lo, cap_start=True, cap_end=True)

        bmesh.ops.recalc_face_normals(bm_lid, faces=bm_lid.faces)
        lid_mesh = bpy.data.meshes.new(f"Gojo_Eyelid_{side}")
        bm_lid.to_mesh(lid_mesh)
        bm_lid.free()
        lid_obj = bpy.data.objects.new(f"Gojo_Eyelid_{side}", lid_mesh)
        for p in lid_obj.data.polygons:
            p.use_smooth = True
        _link_obj(lid_obj, col_name)
        created.append(lid_obj)

        # Bold Almond Anime Upper Eyelash + Wing + Soft Lower Rim
        bm = bmesh.new()
        n_pts = 15
        up_rings = []
        for i in range(n_pts):
            t = (i / (n_pts - 1)) * 2.0 - 1.0
            lx = center.x + sx * (t * 0.0155 + 0.0018 * max(0.0, t))
            lz = center.z + 0.0056 - 0.0046 * (t ** 2) + 0.0018 * t
            ly = center.y - math.sqrt(max(0.00002, (eye_radius * 0.96) ** 2 - min(eye_radius * 0.92, abs(lx - center.x)) ** 2))
            thick = 0.0022 * (1.05 - 0.35 * (t ** 2)) + 0.0009 * max(0.0, t)
            up_rings.append([
                Vector((lx, ly - 0.0020, lz + thick * 0.65)),
                Vector((lx, ly + 0.0038, lz + thick * 0.45)),
                Vector((lx, ly + 0.0030, lz - thick * 0.45)),
                Vector((lx, ly - 0.0022, lz - thick * 0.45)),
            ])
        _loft_rings(bm, up_rings, cap_start=True, cap_end=True)

        lo_rings = []
        for i in range(n_pts):
            t = (i / (n_pts - 1)) * 2.0 - 1.0
            lx = center.x + sx * t * 0.0135
            lz = center.z - 0.0048 + 0.0024 * (t ** 2) + 0.0008 * t
            ly = center.y - math.sqrt(max(0.00002, (eye_radius * 0.94) ** 2 - min(eye_radius * 0.90, abs(lx - center.x)) ** 2))
            thick = 0.0009 * (1.0 - 0.35 * (t ** 2))
            lo_rings.append([
                Vector((lx, ly - 0.0014, lz + thick)),
                Vector((lx, ly + 0.0030, lz + thick)),
                Vector((lx, ly + 0.0030, lz - thick)),
                Vector((lx, ly - 0.0014, lz - thick)),
            ])
        _loft_rings(bm, lo_rings, cap_start=True, cap_end=True)

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        lm = bpy.data.meshes.new(f"Gojo_Eyelash_{side}")
        bm.to_mesh(lm)
        bm.free()
        l_obj = bpy.data.objects.new(f"Gojo_Eyelash_{side}", lm)
        for p in l_obj.data.polygons:
            p.use_smooth = True
        _link_obj(l_obj, col_name)
        created.append(l_obj)

        # Crisp Expressive Eyebrow Arch
        bm_b = bmesh.new()
        b_rings = []
        for i in range(9):
            t = i / 8.0
            bx = center.x + sx * (-0.013 + t * 0.029)
            bz = center.z + 0.0145 + 0.0038 * math.sin(t * math.pi * 0.85) + 0.0022 * t
            by = center.y - 0.0148 + 0.009 * (t ** 2)
            w = 0.0017 * math.sin(max(0.08, t) * math.pi * 0.88 + 0.2)
            b_rings.append([
                Vector((bx, by - 0.0016, bz + w)),
                Vector((bx, by + 0.0026, bz + w)),
                Vector((bx, by + 0.0026, bz - w)),
                Vector((bx, by - 0.0016, bz - w)),
            ])
        _loft_rings(bm_b, b_rings, cap_start=True, cap_end=True)
        bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
        bm_mesh = bpy.data.meshes.new(f"Gojo_Brow_{side}")
        bm_b.to_mesh(bm_mesh)
        bm_b.free()
        b_obj = bpy.data.objects.new(f"Gojo_Brow_{side}", bm_mesh)
        for p in b_obj.data.polygons:
            p.use_smooth = True
        _link_obj(b_obj, col_name)
        created.append(b_obj)

    return created


def build_blindfold(
    head_center: Vector,
    wrap_targets: list,
    col_name: str = "Gojo_Character",
):
    """Build wrapped cloth blindfold shrinkwrapped cleanly around Gojo's head + scalp with zero clipping."""
    bm = bmesh.new()
    n_ang = 64
    n_v = 11
    rings = []
    for iv in range(n_v):
        v_frac = iv / (n_v - 1)
        ring = []
        for ia in range(n_ang):
            ang = 2.0 * math.pi * ia / n_ang
            sin_a = math.sin(ang)
            cos_a = math.cos(ang)
            front_w = max(0.0, cos_a)

            rx = 0.135
            ry = 0.155
            half_h = 0.031 * front_w + 0.022 * (1.0 - front_w)
            z_center = head_center.z + 0.003 * front_w - 0.003 * (1.0 - front_w)
            nose_dip = -0.006 * math.exp(-((sin_a / 0.16) ** 2)) * front_w * (1.0 - v_frac)

            px = head_center.x + sin_a * rx
            py = head_center.y - cos_a * ry
            pz = z_center + (v_frac - 0.5) * 2.0 * half_h + nose_dip
            ring.append(Vector((px, py, pz)))
        rings.append(ring)

    _loft_rings(bm, rings, cap_start=False, cap_end=False)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Gojo_Blindfold")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("Gojo_Blindfold", mesh)
    _link_obj(obj, col_name)
    bpy.context.view_layer.objects.active = obj

    for idx_t, tgt in enumerate(wrap_targets):
        sw = obj.modifiers.new(f"Shrinkwrap_{idx_t}", "SHRINKWRAP")
        sw.target = tgt
        sw.wrap_method = "NEAREST_SURFACEPOINT"
        sw.wrap_mode = "OUTSIDE_SURFACE"
        sw.offset = 0.0048
        bpy.ops.object.modifier_apply(modifier=sw.name)

    sm = obj.modifiers.new("Smooth", "SMOOTH")
    sm.factor = 0.5
    sm.iterations = 3
    bpy.ops.object.modifier_apply(modifier=sm.name)

    bm2 = bmesh.new()
    bm2.from_mesh(obj.data)
    for v in bm2.verts:
        if v.co.y < head_center.y:
            vf = (v.co.z - (head_center.z - 0.028)) / 0.056
            pleat = 0.0014 * math.sin(vf * math.pi * 4.0 + v.co.x * 18.0)
            v.co.y -= pleat
    bm2.to_mesh(obj.data)
    bm2.free()

    sol = obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.0030
    sol.offset = 1.0
    sol.use_rim = True
    bpy.ops.object.modifier_apply(modifier=sol.name)

    uv_layer = obj.data.uv_layers.new(name="UVMap")
    for poly in obj.data.polygons:
        for li in poly.loop_indices:
            v = obj.data.vertices[obj.data.loops[li].vertex_index].co
            ang = math.atan2(v.x - head_center.x, -(v.y - head_center.y))
            uv_layer.data[li].uv = (((ang / (2.0 * math.pi)) % 1.0) * 3.0, (v.z - (head_center.z - 0.03)) / 0.06)

    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def _add_anime_hair_strand(
    bm: bmesh.types.BMesh,
    root: Vector,
    tip_dir: Vector,
    length: float,
    width: float,
    thickness: float,
    bend_dir: Vector,
    bend_amt: float,
    n_seg: int = 7,
) -> None:
    """Create a sleek sharp-crested anime hair clump with embedded wide base and fine pointed tip."""
    d0 = tip_dir.normalized()
    b0 = bend_dir - d0 * bend_dir.dot(d0)
    b0 = b0.normalized() if b0.length > 1e-5 else Vector((0, 0, 1))

    rings = []
    for i in range(n_seg):
        t = i / n_seg
        pos = root + d0 * (length * t) + b0 * (bend_amt * (t ** 1.6))
        tan = (d0 * length + b0 * (bend_amt * 1.6 * max(0.05, t) ** 0.6)).normalized()
        s_ax = tan.cross(b0).normalized()
        n_ax = s_ax.cross(tan).normalized()

        # Wide root base (no pill pinch!) tapering smoothly to sharp anime tip
        prof_w = max(0.05, (1.0 - t) ** 0.72 * (1.0 + 0.15 * math.sin(t * math.pi)))
        prof_th = max(0.05, (1.0 - t) ** 0.80)
        w = width * prof_w
        th = thickness * prof_th

        # 4-point diamond blade with crisp central spine ridge
        rings.append([
            pos + s_ax * w,
            pos + n_ax * th,
            pos - s_ax * w,
            pos - n_ax * (th * 0.75),
        ])

    vert_rings = [[bm.verts.new(p) for p in r] for r in rings]
    n = 4
    for ir in range(len(vert_rings) - 1):
        r0, r1 = vert_rings[ir], vert_rings[ir + 1]
        for k in range(n):
            kn = (k + 1) % n
            bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
    bm.faces.new(list(reversed(vert_rings[0])))

    tip_v = bm.verts.new(root + d0 * length + b0 * bend_amt)
    last_r = vert_rings[-1]
    for k in range(n):
        kn = (k + 1) % n
        bm.faces.new((last_r[k], last_r[kn], tip_v))


def build_gojo_hair(head_center: Vector, col_name: str = "Gojo_Character"):
    """Build dense, flowing, sharp-tipped anime hair hugging head down to blindfold edge."""
    rng = random.Random(314)

    # 1. Cranial Hair Cap covering forehead above blindfold -> crown -> nape cleanly
    bm_sc = bmesh.new()
    bmesh.ops.create_uvsphere(bm_sc, u_segments=40, v_segments=24, radius=0.095)
    for v in bm_sc.verts:
        v.co.x *= 1.02
        # Shift center forward (y=0.004) so front scalp cleanly covers forehead (y ~ -0.105) without bald gap!
        v.co.y *= 1.15
        v.co.z *= 1.02
        v.co += Vector((head_center.x, head_center.y + 0.003, head_center.z + 0.028))
        # Slightly tuck lower back scalp inside blindfold band so hair never clips back of blindfold
        if v.co.y > head_center.y + 0.04 and v.co.z < head_center.z + 0.032:
            v.co.y = min(v.co.y, head_center.y + 0.092)
    del_v = [
        v for v in bm_sc.verts
        if (v.co.y < head_center.y + 0.005 and v.co.z < head_center.z + 0.012)
        or (v.co.z < head_center.z - 0.068)
    ]
    if del_v:
        bmesh.ops.delete(bm_sc, geom=del_v, context="VERTS")
    bmesh.ops.recalc_face_normals(bm_sc, faces=bm_sc.faces)
    smesh = bpy.data.meshes.new("Gojo_Scalp")
    bm_sc.to_mesh(smesh)
    bm_sc.free()
    scalp = bpy.data.objects.new("Gojo_Scalp", smesh)
    for p in scalp.data.polygons:
        p.use_smooth = True
    _link_obj(scalp, col_name)

    # 2. Dense Overlapping Swept Crown Spikes (roots embedded inside scalp)
    bm = bmesh.new()
    crown_c = Vector((head_center.x, head_center.y + 0.006, head_center.z + 0.032))

    tiers = [
        (10, 14.0, 0.102, 0.025, 0.012, 0.024),
        (18, 30.0, 0.098, 0.024, 0.011, 0.025),
        (26, 48.0, 0.092, 0.023, 0.010, 0.022),
        (30, 66.0, 0.086, 0.021, 0.009, 0.018),
        (28, 82.0, 0.078, 0.019, 0.008, 0.015),
    ]
    for n_sp, phi_deg, l_base, w_base, th_base, b_amt in tiers:
        phi = math.radians(phi_deg)
        for i in range(n_sp):
            theta = 2.0 * math.pi * (i + rng.uniform(-0.22, 0.22)) / n_sp
            nx = math.sin(phi) * math.sin(theta)
            ny = -math.sin(phi) * math.cos(theta)
            nz = math.cos(phi)

            root = crown_c + Vector((nx * 0.068, ny * 0.076, nz * 0.062))
            side_swirl = 0.14 * (1.0 if nx >= 0 else -1.0)
            tip_dir = Vector((
                nx * 0.88 + side_swirl * 0.2 + rng.uniform(-0.14, 0.14),
                ny * 0.65 + 0.40 + rng.uniform(-0.10, 0.10),
                nz * 0.72 + 0.28 + rng.uniform(-0.10, 0.16),
            )).normalized()
            bend_dir = Vector((nx * 0.15, 0.55, 0.65)).normalized()
            _add_anime_hair_strand(
                bm,
                root=root,
                tip_dir=tip_dir,
                length=l_base * rng.uniform(0.84, 1.18),
                width=w_base * rng.uniform(0.82, 1.18),
                thickness=th_base,
                bend_dir=bend_dir,
                bend_amt=b_amt,
                n_seg=7,
            )

    # Front hairline upward/outward mini-tufts tucked cleanly behind blindfold top rim (zero forehead skin gap!)
    for i in range(20):
        frac = (i / 19.0) * 2.0 - 1.0
        ang = frac * math.radians(84.0)
        root = Vector((
            head_center.x + math.sin(ang) * 0.076,
            head_center.y - math.cos(ang) * 0.095,
            head_center.z + 0.012,
        ))
        tip_dir = Vector((
            math.sin(ang) * 0.62 + rng.uniform(-0.10, 0.10),
            -math.cos(ang) * 0.22 + 0.10,
            0.86,
        )).normalized()
        _add_anime_hair_strand(
            bm,
            root=root,
            tip_dir=tip_dir,
            length=0.074 * rng.uniform(0.84, 1.14),
            width=0.017,
            thickness=0.008,
            bend_dir=Vector((0.0, 0.6, 0.8)),
            bend_amt=0.016,
            n_seg=6,
        )

    # Back nape undercut strands below blindfold
    for i in range(24):
        frac = i / 23.0
        ang = math.radians(102.0) + frac * math.radians(156.0)
        sx = math.sin(ang)
        sy = -math.cos(ang)
        root = Vector((head_center.x + sx * 0.072, head_center.y + sy * 0.082, head_center.z - 0.008))
        tip_dir = Vector((sx * 0.20, sy * 0.26, -0.94)).normalized()
        _add_anime_hair_strand(
            bm,
            root=root,
            tip_dir=tip_dir,
            length=0.056 * rng.uniform(0.84, 1.12),
            width=0.015,
            thickness=0.007,
            bend_dir=Vector((-sx, -sy, 0.0)),
            bend_amt=0.008,
            n_seg=5,
        )

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    hm = bpy.data.meshes.new("Gojo_Hair_Spikes")
    bm.to_mesh(hm)
    bm.free()
    hair_obj = bpy.data.objects.new("Gojo_Hair_Spikes", hm)
    for p in hair_obj.data.polygons:
        p.use_smooth = True
    _link_obj(hair_obj, col_name)

    # 3. Unmasked Forehead Bangs: roots curve cleanly OUT of crown (no chopped top edge!), graceful irregular V-wisps!
    bm_u = bmesh.new()
    bang_specs = [
        # (ang_deg, length, width, x_sweep, y_pad)
        (-76, 0.132, 0.015, -0.22, 0.006),
        (-62, 0.125, 0.016, -0.18, 0.008),
        (-48, 0.112, 0.015, -0.14, 0.010),
        (-34, 0.090, 0.014, -0.11, 0.012),
        (-22, 0.074, 0.013, -0.07, 0.013),  # stops cleanly above left eyebrow!
        (-11, 0.084, 0.013, -0.02, 0.014),  # center-left nose-bridge wisp
        (-1,  0.092, 0.014, +0.02, 0.015),  # center nose-bridge lock
        (+9,  0.086, 0.013, +0.05, 0.014),  # center-right wisp
        (+20, 0.074, 0.013, +0.08, 0.013),  # stops cleanly above right eyebrow!
        (+33, 0.092, 0.014, +0.12, 0.012),
        (+47, 0.112, 0.015, +0.16, 0.010),
        (+61, 0.124, 0.016, +0.20, 0.008),
        (+75, 0.132, 0.015, +0.24, 0.006),
    ]
    for ang_d, blen, bw, xsweep, yclr in bang_specs:
        ang = math.radians(ang_d)
        # Start deep inside upper crown (z + 0.078) so bangs sweep gracefully forward->downward without flat root seams!
        root = Vector((
            head_center.x + math.sin(ang) * 0.056,
            head_center.y - math.cos(ang) * 0.068,
            head_center.z + 0.076,
        ))
        tip_dir = Vector((xsweep * 0.85, -0.45, -0.84)).normalized()
        _add_anime_hair_strand(
            bm_u,
            root=root,
            tip_dir=tip_dir,
            length=blen,
            width=bw,
            thickness=0.006,
            bend_dir=Vector((0.0, 0.85, -0.35)).normalized(),
            bend_amt=0.024 + yclr * 0.4,
            n_seg=8,
        )
    bmesh.ops.recalc_face_normals(bm_u, faces=bm_u.faces)
    um = bpy.data.meshes.new("Gojo_Hair_Unmasked_Bangs")
    bm_u.to_mesh(um)
    bm_u.free()
    unmasked_bangs = bpy.data.objects.new("Gojo_Hair_Unmasked_Bangs", um)
    for p in unmasked_bangs.data.polygons:
        p.use_smooth = True
    _link_obj(unmasked_bangs, col_name)
    unmasked_bangs.hide_render = True
    unmasked_bangs.hide_viewport = True

    for h_o in (scalp, hair_obj, unmasked_bangs):
        uv = h_o.data.uv_layers.new(name="UVMap")
        for poly in h_o.data.polygons:
            for li in poly.loop_indices:
                v = h_o.data.vertices[h_o.data.loops[li].vertex_index].co
                u = 0.5 + (v.x / 0.26)
                vv = (v.z - (head_center.z - 0.08)) / 0.24
                uv.data[li].uv = (max(0.0, min(1.0, u)), max(0.0, min(1.0, vv)))

    return scalp, hair_obj, unmasked_bangs


def build_spiral_button(pos: Vector, col_name: str = "Gojo_Character"):
    """Build Gojo's iconic Tokyo Jujutsu High metallic spiral collar button."""
    bm = bmesh.new()
    outer_r = 0.0115
    inner_r = 0.0090
    depth = 0.0034
    segs = 32

    bezel_profile = [
        (outer_r, 0.0),
        (outer_r, -depth * 0.55),
        (outer_r * 0.92, -depth),
        (inner_r, -depth),
        (inner_r, -depth * 0.35),
        (0.0005, -depth * 0.35),
    ]
    rings = [
        [pos + Vector((math.cos(2.0 * math.pi * i / segs) * rad, y_off, math.sin(2.0 * math.pi * i / segs) * rad)) for i in range(segs)]
        for rad, y_off in bezel_profile
    ]
    _loft_rings(bm, rings, cap_start=True, cap_end=True)

    n_spiral = 54
    coil_rad = 0.00110
    coil_rings = []
    max_theta = 2.25 * 2.0 * math.pi
    pts_c = [
        pos + Vector((math.cos((i / (n_spiral - 1)) * max_theta) * (0.0010 + (i / (n_spiral - 1)) * (inner_r - 0.0016)),
                      -depth * 0.65,
                      math.sin((i / (n_spiral - 1)) * max_theta) * (0.0010 + (i / (n_spiral - 1)) * (inner_r - 0.0016))))
        for i in range(n_spiral)
    ]

    for i, p_c in enumerate(pts_c):
        tan = (pts_c[i + 1] - p_c).normalized() if i < len(pts_c) - 1 else (p_c - pts_c[i - 1]).normalized()
        up_n = Vector((0.0, -1.0, 0.0))
        binorm = tan.cross(up_n).normalized()
        coil_rings.append([
            p_c + binorm * (math.cos(2.0 * math.pi * k / 8.0) * coil_rad) + up_n * (math.sin(2.0 * math.pi * k / 8.0) * coil_rad)
            for k in range(8)
        ])
    _loft_rings(bm, coil_rings, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Gojo_Collar_Button")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("Gojo_Collar_Button", mesh)
    for p in obj.data.polygons:
        p.use_smooth = True
    _link_obj(obj, col_name)
    return obj
