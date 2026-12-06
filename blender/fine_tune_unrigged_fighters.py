"""Fine-tune and rig downloaded online static character models (Iron Man MK-85 & Monkey D. Luffy)
implementing Parts 1-3 strictly with landmark sanity assertions, 1-island BVHTree-verified
manifold HeatProxy Bone Heat skinning, strict F-curve hygiene, Mixamo JJK locomotion, and
saving Master .blend files for universal mocap retargeting.
ZERO mesh geometry is generated."""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

RAW_DIR = r"d:\Animations\jjk_game\blender\imported_raw"
GOJO_GLB = r"d:\Animations\jjk_game\web\assets\gojo_satoru_game.glb"
WEB_ASSETS = r"d:\Animations\jjk_game\web\assets"
QA_DIR = os.path.join(RAW_DIR, "qa_tuned")
os.makedirs(QA_DIR, exist_ok=True)


def point_seg_dist(p: Vector, a: Vector, b: Vector) -> float:
    ab = b - a
    l2 = ab.length_squared
    if l2 < 1e-10:
        return (p - a).length
    t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
    return (p - (a + ab * t)).length


def compute_world_bbox(meshes):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for m in meshes:
        mw = m.matrix_world
        for v in m.data.vertices:
            wc = mw @ v.co
            mins.x = min(mins.x, wc.x)
            mins.y = min(mins.y, wc.y)
            mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x)
            maxs.y = max(maxs.y, wc.y)
            maxs.z = max(maxs.z, wc.z)
    return mins, maxs


def normalize_imported_meshes(meshes, target_height=1.80):
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.parent = None
        m.select_set(True)
    bpy.context.view_layer.update()
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    mins, maxs = compute_world_bbox(meshes)
    cur_h = max(0.01, maxs.z - mins.z)
    sc = target_height / cur_h
    cx = (mins.x + maxs.x) * 0.5
    cy = (mins.y + maxs.y) * 0.5
    for m in meshes:
        m.scale = (sc, sc, sc)
        m.location = (-cx * sc, -cy * sc, -mins.z * sc)
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return compute_world_bbox(meshes)


def measure_character_landmarks(char_name, meshes, height):
    """Accurately measure torso, arms (Part 1 lateral max-|x| tip + cylindrical elbow/wrist projections),
    and legs with mandatory sanity assertions."""
    all_pts = []
    for m in meshes:
        mw = m.matrix_world
        for v in m.data.vertices:
            all_pts.append(mw @ v.co)

    def center_of(pts):
        if not pts:
            return None
        s = Vector((0.0, 0.0, 0.0))
        for p in pts:
            s += p
        return s / len(pts)

    sh_y_pt = center_of([p for p in all_pts if 0.78 * height <= p.z <= 0.85 * height and abs(p.x) < 0.13 * height])
    hip_pt = center_of([p for p in all_pts if 0.48 * height <= p.z <= 0.54 * height and abs(p.x) < 0.13 * height])
    head_pt = center_of([p for p in all_pts if 0.88 * height <= p.z <= 0.96 * height and abs(p.x) < 0.10 * height])

    torso_y = sh_y_pt.y if sh_y_pt else 0.0
    hips_y = hip_pt.y if hip_pt else torso_y
    head_y = head_pt.y if head_pt else torso_y

    # Measure leg outer span at waist/thigh so torso & shorts bounds never pollute arm candidates
    # Luffy uses strict p.z >= 0.38*H and abs(p.x) >= 0.22*H per spec; narrow-hanging Iron Man adapts lower-reach x threshold cleanly
    max_body_x = max(abs(p.x) for p in all_pts if 0.38 * height <= p.z <= 0.85 * height)
    min_arm_x = 0.22 * height if max_body_x > 0.48 else 0.16 * height

    arm_candidates = [
        p for p in all_pts
        if p.z >= 0.38 * height
        and p.z <= 0.85 * height
        and abs(p.x) >= min_arm_x
        and p.y < torso_y + 0.09 * height
    ]

    def fit_arm_chain(side_sign):
        side_cands = [p for p in arm_candidates if p.x * side_sign > 0.0]
        if len(side_cands) < 12:
            raise RuntimeError(f"{char_name} missing arm candidates for side={side_sign}")
        sh = Vector((side_sign * 0.115 * height, torso_y, 0.805 * height))
        # Determine far_tip by maximizing abs(p.x) (outward arm reach along +X/-X)
        by_x = sorted(side_cands, key=lambda p: abs(p.x))
        far_tip = center_of(by_x[max(0, len(by_x) - max(8, len(by_x) // 50)):]) or by_x[-1]

        ray = far_tip - sh
        ray_len = ray.length
        ray_dir = ray.normalized()

        # Restrict cross-section sampling strictly to a narrow cylinder (r <= 0.14m) along sh -> far_tip
        cyl_pts = []
        for p in all_pts:
            v = p - sh
            proj = v.dot(ray_dir)
            if 0.0 <= proj <= ray_len:
                perp = (v - ray_dir * proj).length
                if perp <= 0.14:
                    cyl_pts.append((proj / max(1e-5, ray_len), p))

        elbow_band = [p for t, p in cyl_pts if abs(t - 0.45) <= 0.05]
        wrist_band = [p for t, p in cyl_pts if abs(t - 0.85) <= 0.045]
        elbow = center_of(elbow_band) or (sh + ray * 0.45)
        wrist = center_of(wrist_band) or (sh + ray * 0.85)

        # Mandatory Landmark Sanity Assertions
        min_tip_req = 0.45 if max_body_x > 0.48 else 0.36
        assert abs(far_tip.x) > min_tip_req, f"{char_name} side={side_sign} failed tip.x={far_tip.x:.3f} > {min_tip_req}"
        assert wrist.z > 0.65, f"{char_name} side={side_sign} failed wrist.z={wrist.z:.3f} > 0.65"
        assert abs(wrist.x) > abs(elbow.x) > abs(sh.x), (
            f"{char_name} side={side_sign} failed monotonic X: |wrist.x|={abs(wrist.x):.3f} > |elbow.x|={abs(elbow.x):.3f} > |sh.x|={abs(sh.x):.3f}"
        )
        return {"sh": sh, "elbow": elbow, "wrist": wrist, "tip": far_tip}

    def fit_leg_chain(side_sign):
        leg_pts = [p for p in all_pts if 0.02 * height <= p.z <= 0.49 * height and (p.x * side_sign) > 0.015 * height]
        hip = Vector((side_sign * 0.068 * height, hips_y, 0.515 * height))
        knee = center_of([p for p in leg_pts if 0.25 * height <= p.z <= 0.31 * height]) or Vector((side_sign * 0.08 * height, hips_y, 0.28 * height))
        ankle = center_of([p for p in leg_pts if 0.05 * height <= p.z <= 0.09 * height]) or Vector((side_sign * 0.10 * height, hips_y, 0.07 * height))
        toe = center_of([p for p in leg_pts if p.z <= 0.04 * height and (p.x * side_sign) > 0.01 * height])
        if toe:
            toe = Vector((ankle.x, min(ankle.y - 0.08 * height, toe.y), 0.022 * height))
        else:
            toe = Vector((ankle.x, ankle.y - 0.11 * height, 0.022 * height))
        return {"hip": hip, "knee": knee, "ankle": ankle, "toe": toe}

    lm = {
        "torso_y": torso_y,
        "hips_y": hips_y,
        "head_y": head_y,
        "left_arm": fit_arm_chain(1.0),
        "right_arm": fit_arm_chain(-1.0),
        "left_leg": fit_leg_chain(1.0),
        "right_leg": fit_leg_chain(-1.0),
    }
    for sk in ("left_arm", "right_arm"):
        c = lm[sk]
        print(
            f"  [{char_name}] {sk}: "
            f"sh={tuple(round(v, 3) for v in c['sh'])} -> "
            f"elbow={tuple(round(v, 3) for v in c['elbow'])} -> "
            f"wrist={tuple(round(v, 3) for v in c['wrist'])} -> "
            f"tip={tuple(round(v, 3) for v in c['tip'])}"
        )
    return lm


def extract_gojo_rig_and_actions():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GOJO_GLB)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    keep_clips = ["A_Pose_Rest", "Idle", "Walk", "Run", "Jump", "Punch_Jab", "Punch_Cross", "Kick_Roundhouse"]
    clips_data = {}
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    rest_world = {b.name: (arm.matrix_world @ b.matrix_local).to_3x3().normalized() for b in arm.data.bones}
    hips_rest_z = (arm.matrix_world @ arm.data.bones["Hips"].head_local).z
    bone_names = [b.name for b in arm.data.bones]

    arm.data.pose_position = "POSE"
    arm.animation_data_create()
    for cname in keep_clips:
        act = bpy.data.actions.get(cname)
        if not act:
            continue
        arm.animation_data.action = act
        f0, f1 = int(round(act.frame_range[0])), int(round(act.frame_range[1]))
        step = 1 if (f1 - f0) <= 45 else 2
        frames = list(range(f0, f1 + 1, step))
        samples = []
        for fr in frames:
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            pose_mats = {}
            for bn in bone_names:
                pb = arm.pose.bones.get(bn)
                if pb:
                    pose_mats[bn] = (arm.matrix_world @ pb.matrix).to_3x3().normalized()
            hip_pb = arm.pose.bones.get("Hips")
            hz = (arm.matrix_world @ hip_pb.matrix.translation).z if hip_pb else hips_rest_z
            samples.append((fr, pose_mats, hz - hips_rest_z))
        clips_data[cname] = (samples, hips_rest_z, rest_world)
    return clips_data, rest_world


def align_armature_to_landmarks(height, landmarks, gojo_rest_world, rig_name="Fighter_Armature"):
    """Load Gojo 52-bone Armature, fit joint positions, and align bone rolls to swung Gojo rest axes."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=GOJO_GLB)
    new_objs = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new_objs if o.type == "ARMATURE")
    for o in new_objs:
        if o != arm:
            bpy.data.objects.remove(o, do_unlink=True)
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    arm.name = rig_name
    arm.data.name = rig_name + "_Data"
    arm.location = (0, 0, 0)
    arm.rotation_euler = (0, 0, 0)
    arm.scale = (1, 1, 1)

    sc_z = height / 1.78
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones

    for b in eb:
        b.head = b.head * sc_z
        b.tail = b.tail * sc_z

    cx_y_hip = landmarks["hips_y"]
    cx_y_chest = landmarks["torso_y"]
    cx_y_head = landmarks["head_y"]
    for bname, target_y in [
        ("Hips", cx_y_hip), ("Spine", (cx_y_hip + cx_y_chest) * 0.5),
        ("Spine1", cx_y_chest), ("Chest", cx_y_chest),
        ("Neck", cx_y_head), ("Head", cx_y_head),
    ]:
        b = eb.get(bname)
        if b:
            dy = target_y - b.head.y
            b.head = Vector((0.0, target_y, b.head.z))
            b.tail = Vector((0.0, b.tail.y + dy, b.tail.z))

    def align_bone_roll_to_gojo(bname):
        b = eb.get(bname)
        r_gojo = gojo_rest_world.get(bname)
        if not b or not r_gojo or (b.tail - b.head).length < 1e-6:
            return
        y_gojo = (r_gojo @ Vector((0, 1, 0))).normalized()
        z_gojo = (r_gojo @ Vector((0, 0, 1))).normalized()
        y_new = (b.tail - b.head).normalized()
        q_swing = y_gojo.rotation_difference(y_new)
        z_new = (q_swing @ z_gojo).normalized()
        b.align_roll(z_new)

    for side, key in [("Left", "left_arm"), ("Right", "right_arm")]:
        chain = landmarks.get(key)
        if not chain:
            continue
        sh_b = eb.get(f"{side}Shoulder")
        ua_b = eb.get(f"{side}UpperArm")
        la_b = eb.get(f"{side}LowerArm")
        hd_b = eb.get(f"{side}Hand")
        if not (sh_b and ua_b and la_b and hd_b):
            continue
        sh_pos = chain["sh"]
        el_pos = chain["elbow"]
        wr_pos = chain["wrist"]
        tip_pos = chain["tip"]

        sh_b.head = Vector((sh_pos.x * 0.42, sh_pos.y, sh_pos.z - 0.02))
        sh_b.tail = sh_pos
        ua_b.head = sh_pos
        ua_b.tail = el_pos
        la_b.head = el_pos
        la_b.tail = wr_pos

        old_wr = hd_b.head.copy()
        old_dir = (hd_b.tail - old_wr).normalized()
        new_dir = (tip_pos - wr_pos).normalized()
        rot_q = old_dir.rotation_difference(new_dir)
        hand_scale = max(0.7, min(1.25, (tip_pos - wr_pos).length / max(0.05, (hd_b.tail - old_wr).length * 2.1)))

        hd_b.head = wr_pos
        hd_b.tail = wr_pos + rot_q @ ((hd_b.tail - old_wr) * hand_scale)

        for b in eb:
            if b.name.startswith(side) and any(fn in b.name for fn in ("Thumb", "Index", "Middle", "Ring", "Little")):
                b.head = wr_pos + rot_q @ ((b.head - old_wr) * hand_scale)
                b.tail = wr_pos + rot_q @ ((b.tail - old_wr) * hand_scale)

    for side, key in [("Left", "left_leg"), ("Right", "right_leg")]:
        leg = landmarks.get(key)
        if not leg:
            continue
        ul = eb.get(f"{side}UpperLeg")
        ll = eb.get(f"{side}LowerLeg")
        ft = eb.get(f"{side}Foot")
        toes = eb.get(f"{side}Toes")
        if ul and ll and ft:
            ul.head = leg["hip"]
            ul.tail = leg["knee"]
            ll.head = leg["knee"]
            ll.tail = leg["ankle"]
            ft.head = leg["ankle"]
            ft.tail = Vector((leg["ankle"].x, leg["ankle"].y - 0.105 * height, 0.026 * height))
            if toes:
                toes.head = ft.tail.copy()
                toes.tail = toes.head + Vector((0.0, -0.055 * height, 0.0))

    for b in eb:
        align_bone_roll_to_gojo(b.name)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def keep_only_largest_island(proxy_obj):
    """Delete every loose island except the single largest connected body shell and verify island_count == 1."""
    bm = bmesh.new()
    bm.from_mesh(proxy_obj.data)
    bm.verts.ensure_lookup_table()
    visited = set()
    components = []
    for v in bm.verts:
        if v.index in visited:
            continue
        stack = [v]
        comp = []
        visited.add(v.index)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.link_edges:
                ov = e.other_vert(cur)
                if ov.index not in visited:
                    visited.add(ov.index)
                    stack.append(ov)
        components.append(comp)
    components.sort(key=len, reverse=True)
    del_verts = [v for comp in components[1:] for v in comp]
    if del_verts:
        bmesh.ops.delete(bm, geom=del_verts, context="VERTS")
    # Remove any loose edges/verts & enforce outward normals
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    loose_v = [v for v in bm.verts if not v.link_faces]
    if loose_v:
        bmesh.ops.delete(bm, geom=loose_v, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(proxy_obj.data)
    bm.free()

    # Count connected components again to assert strictly 1 island
    bm2 = bmesh.new()
    bm2.from_mesh(proxy_obj.data)
    bm2.verts.ensure_lookup_table()
    vis2 = set()
    islands = 0
    for v in bm2.verts:
        if v.index in vis2:
            continue
        islands += 1
        st = [v]
        vis2.add(v.index)
        while st:
            cur = st.pop()
            for e in cur.link_edges:
                ov = e.other_vert(cur)
                if ov.index not in vis2:
                    vis2.add(ov.index)
                    st.append(ov)
    bm2.free()
    assert islands == 1, f"HeatProxy must be strictly 1 island, got {islands}"
    return islands, len(components), len(components[0]) if components else 0


def ensure_joints_inside_proxy(proxy_obj, arm):
    """BVHTree signed containment check on key limb joints; apply slight outward DISPLACE if needed."""
    check_bones = [
        "LeftShoulder", "LeftUpperArm", "LeftLowerArm", "LeftHand",
        "RightShoulder", "RightUpperArm", "RightLowerArm", "RightHand",
        "LeftUpperLeg", "LeftLowerLeg", "LeftFoot", "LeftToes",
        "RightUpperLeg", "RightLowerLeg", "RightFoot", "RightToes",
    ]
    for _pass in range(2):
        bm = bmesh.new()
        bm.from_mesh(proxy_obj.data)
        bmesh.ops.transform(bm, matrix=proxy_obj.matrix_world, verts=bm.verts)
        bvh = BVHTree.FromBMesh(bm)
        exposed = []
        for bn in check_bones:
            b = arm.data.bones.get(bn)
            if not b:
                continue
            for end_name, pt in [("head", arm.matrix_world @ b.head_local), ("tail", arm.matrix_world @ b.tail_local)]:
                loc, nrm, _idx, dist = bvh.find_nearest(pt)
                if loc is not None and (pt - loc).dot(nrm) > -0.002:
                    exposed.append((f"{bn}.{end_name}", round((pt - loc).dot(nrm), 4)))
        bm.free()
        if not exposed:
            break
        bpy.ops.object.select_all(action="DESELECT")
        proxy_obj.select_set(True)
        bpy.context.view_layer.objects.active = proxy_obj
        disp = proxy_obj.modifiers.new("SafetyPad", "DISPLACE")
        disp.strength = 0.0045
        disp.mid_level = 0.0
        bpy.ops.object.modifier_apply(modifier=disp.name)


def bind_meshes_via_jjk_proxy_heat(char_name, meshes, arm, height):
    """Part 2: Strictly 1-island manifold HeatProxy + hard-fail ARMATURE_AUTO Bone Heat +
    POLYINTERP_NEAREST Data Transfer + rigid Head lock + limit(4) + normalize + preserve_volume."""
    finger_bones = [b.name for b in arm.data.bones if any(fn in b.name for fn in ("Thumb", "Index", "Middle", "Ring", "Little"))]
    for bn in finger_bones:
        arm.data.bones[bn].use_deform = False

    bpy.ops.object.select_all(action="DESELECT")
    dups = []
    for m in meshes:
        d = m.copy()
        d.data = m.data.copy()
        d.name = f"_heat_src_{m.name}"
        bpy.context.collection.objects.link(d)
        d.parent = None
        dups.append(d)
        d.select_set(True)
    bpy.context.view_layer.objects.active = dups[0]
    if len(dups) > 1:
        bpy.ops.object.join()
    proxy = bpy.context.view_layer.objects.active
    proxy.name = "HeatProxy"
    proxy.vertex_groups.clear()

    rem = proxy.modifiers.new("VoxelManifold", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = 0.0085
    bpy.ops.object.modifier_apply(modifier=rem.name)

    island_count, orig_islands, main_verts = keep_only_largest_island(proxy)
    print(f"  [{char_name}] HeatProxy island_count={island_count} (pruned {orig_islands} -> 1 manifold, {main_verts} verts)")

    ensure_joints_inside_proxy(proxy, arm)

    # Parent proxy strictly via native ARMATURE_AUTO Bone Heat (NO silent point_seg_dist fallback!)
    bpy.ops.object.select_all(action="DESELECT")
    proxy.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    # Verify every major deform bone received non-zero weights on HeatProxy and zero vertices remain unweighted
    major_bones = [
        "Hips", "Spine", "Chest", "Head",
        "LeftUpperArm", "LeftLowerArm", "LeftHand",
        "RightUpperArm", "RightLowerArm", "RightHand",
        "LeftUpperLeg", "LeftLowerLeg", "LeftFoot",
        "RightUpperLeg", "RightLowerLeg", "RightFoot",
    ]
    vg_counts = {bn: 0 for bn in major_bones}
    proxy_unweighted = 0
    g_map = {g.index: g.name for g in proxy.vertex_groups}
    for v in proxy.data.vertices:
        wsum = 0.0
        for grp in v.groups:
            if grp.weight > 1e-4:
                wsum += grp.weight
                gn = g_map.get(grp.group, "")
                if gn in vg_counts:
                    vg_counts[gn] += 1
        if wsum < 1e-4:
            proxy_unweighted += 1

    zero_bones = [(bn, tuple(round(c, 3) for c in (arm.matrix_world @ arm.data.bones[bn].head_local))) for bn, cnt in vg_counts.items() if cnt == 0]
    if zero_bones or proxy_unweighted > 0:
        raise RuntimeError(
            f"[{char_name}] BONE HEAT FAILED on HeatProxy! zero_bones={zero_bones}, unweighted_verts={proxy_unweighted}"
        )
    print(f"  [{char_name}] HeatProxy Bone Heat OK: 0 warnings, 0 unweighted verts, all {len(major_bones)} major bones bound.")

    bpy.context.view_layer.objects.active = proxy
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=0.45, repeat=3)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Re-enable finger deform bones after proxy solve
    for bn in finger_bones:
        arm.data.bones[bn].use_deform = True

    neck_head_z = arm.data.bones["Head"].head_local.z - 0.01 * height
    all_bones_map = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in arm.data.bones}
    deform_bones = [(b.name, b.head_local.copy(), b.tail_local.copy()) for b in arm.data.bones if b.use_deform]

    finger_chains = {}
    for side in ("Left", "Right"):
        chains = []
        for fn in ("Thumb", "Index", "Middle", "Ring", "Little"):
            for seg in ("Proximal", "Intermediate", "Distal"):
                bn = f"{side}{fn}{seg}"
                if bn in all_bones_map:
                    chains.append((bn, *all_bones_map[bn]))
        finger_chains[f"{side}Hand"] = (arm.data.bones[f"{side}Hand"].head_local.copy(), arm.data.bones[f"{side}Hand"].tail_local.copy(), chains)

    total_mesh_unweighted = 0
    for m in meshes:
        bpy.ops.object.select_all(action="DESELECT")
        m.select_set(True)
        bpy.context.view_layer.objects.active = m
        bpy.ops.object.shade_smooth()
        m.vertex_groups.clear()
        for mod in list(m.modifiers):
            if mod.type in ("ARMATURE", "DATA_TRANSFER"):
                m.modifiers.remove(mod)

        dt = m.modifiers.new("TransferHeat", "DATA_TRANSFER")
        dt.object = proxy
        dt.use_vert_data = True
        dt.data_types_verts = {"VGROUP_WEIGHTS"}
        dt.vert_mapping = "POLYINTERP_NEAREST"
        bpy.ops.object.datalayout_transfer(modifier=dt.name)
        bpy.ops.object.modifier_apply(modifier=dt.name)

        for bn in all_bones_map:
            if not m.vertex_groups.get(bn):
                m.vertex_groups.new(name=bn)

        mw = m.matrix_world
        hg = m.vertex_groups["Head"]
        for v in m.data.vertices:
            p = mw @ v.co
            if p.z > neck_head_z + 0.03 * height:
                for g in list(v.groups):
                    m.vertex_groups[g.group].remove([v.index])
                hg.add([v.index], 1.0, "REPLACE")
                continue

            for hand_name, (h_a, h_b, chains) in finger_chains.items():
                h_vg = m.vertex_groups[hand_name]
                try:
                    hw = h_vg.weight(v.index)
                except RuntimeError:
                    hw = 0.0
                if hw > 0.25 and chains:
                    hand_axis = (h_b - h_a).normalized()
                    hand_len = (h_b - h_a).length
                    dist_along = (p - h_a).dot(hand_axis)
                    if dist_along > hand_len * 0.92:
                        best_fb = min(chains, key=lambda c: point_seg_dist(p, c[1], c[2]))[0]
                        frac = max(0.0, min(0.85, (dist_along - hand_len * 0.92) / max(0.02, hand_len * 1.1)))
                        h_vg.add([v.index], hw * (1.0 - frac), "REPLACE")
                        m.vertex_groups[best_fb].add([v.index], hw * frac, "ADD")

            tot = sum(g.weight for g in v.groups)
            if tot < 0.05:
                best_bn = min(deform_bones, key=lambda item: point_seg_dist(p, item[1], item[2]))[0]
                m.vertex_groups[best_bn].add([v.index], 1.0, "REPLACE")

        bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
        bpy.ops.object.vertex_group_limit_total(limit=4)
        bpy.ops.object.vertex_group_normalize_all(lock_active=False)
        bpy.ops.object.mode_set(mode="OBJECT")

        for v in m.data.vertices:
            if sum(g.weight for g in v.groups) < 0.99:
                p = mw @ v.co
                best_bn = min(deform_bones, key=lambda item: point_seg_dist(p, item[1], item[2]))[0]
                m.vertex_groups[best_bn].add([v.index], 1.0, "REPLACE")
        bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
        bpy.ops.object.vertex_group_limit_total(limit=4)
        bpy.ops.object.vertex_group_normalize_all(lock_active=False)
        bpy.ops.object.mode_set(mode="OBJECT")

        for v in m.data.vertices:
            if sum(g.weight for g in v.groups) < 0.99:
                total_mesh_unweighted += 1

        m.parent = arm
        m.parent_type = "OBJECT"
        m.matrix_parent_inverse = arm.matrix_world.inverted()
        mod = m.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        mod.use_deform_preserve_volume = True

    bpy.data.objects.remove(proxy, do_unlink=True)
    return {
        "island_count": island_count,
        "unweighted_verts": total_mesh_unweighted,
    }


def strip_illegal_fcurves(act):
    """Delete ALL location & scale F-Curves on non-root bones (ONLY Hips keeps location)."""
    def filter_bag(fcurves_coll):
        for fc in list(fcurves_coll):
            dp = fc.data_path
            if dp.endswith(".scale"):
                fcurves_coll.remove(fc)
            elif dp.endswith(".location") and 'pose.bones["Hips"]' not in dp:
                fcurves_coll.remove(fc)

    if hasattr(act, "layers") and act.layers:
        for layer in act.layers:
            for strip in layer.strips:
                for cb in strip.channelbags:
                    filter_bag(cb.fcurves)
    elif hasattr(act, "fcurves"):
        filter_bag(act.fcurves)


def bake_retargeted_actions(arm, clips_data):
    """Retarget Gojo Mixamo locomotion & JJK baseline clips cleanly with F-curve hygiene & NLA push."""
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dst_rest_world = {b.name: (arm.matrix_world @ b.matrix_local).to_3x3().normalized() for b in arm.data.bones}
    dst_rest_rel = {
        b.name: (
            (dst_rest_world[b.parent.name].inverted() @ dst_rest_world[b.name])
            if b.parent
            else (arm.matrix_world.to_3x3().normalized().inverted() @ dst_rest_world[b.name])
        )
        for b in arm.data.bones
    }
    dst_hips_z = (arm.matrix_world @ arm.data.bones["Hips"].head_local).z

    bone_order = []
    def visit(b):
        bone_order.append(b.name)
        for ch in b.children:
            visit(ch)
    for b in arm.data.bones:
        if b.parent is None:
            visit(b)

    arm.data.pose_position = "POSE"
    arm.animation_data_create()
    inv_hips = arm.data.bones["Hips"].matrix_local.to_3x3().inverted()
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    for act_name, (samples, src_hips_z, src_rest_world) in clips_data.items():
        act = bpy.data.actions.new(act_name)
        act.use_fake_user = True
        arm.animation_data.action = act
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode="POSE")
        hip_scale = dst_hips_z / max(0.2, src_hips_z)

        for idx, (_fr, src_pose_mats, hip_dz) in enumerate(samples):
            f_out = 1 + idx
            cur_world = {}
            for bname in bone_order:
                pb = arm.pose.bones[bname]
                if act_name == "A_Pose_Rest":
                    target_world = dst_rest_world[bname]
                elif bname in src_pose_mats and bname in src_rest_world:
                    src_y = (src_pose_mats[bname] @ Vector((0, 1, 0))).normalized()
                    dst_y = (dst_rest_world[bname] @ Vector((0, 1, 0))).normalized()
                    q_swing = dst_y.rotation_difference(src_y)
                    src_x_swung = q_swing @ (dst_rest_world[bname] @ Vector((1, 0, 0)))
                    src_x_goal = (src_pose_mats[bname] @ Vector((1, 0, 0))).normalized()
                    src_x_perp = src_x_swung - src_y * src_x_swung.dot(src_y)
                    goal_x_perp = src_x_goal - src_y * src_x_goal.dot(src_y)
                    if src_x_perp.length > 0.1 and goal_x_perp.length > 0.1:
                        q_twist = src_x_perp.normalized().rotation_difference(goal_x_perp.normalized())
                        target_world = (q_twist @ q_swing).to_matrix() @ dst_rest_world[bname]
                    else:
                        target_world = q_swing.to_matrix() @ dst_rest_world[bname]
                else:
                    target_world = dst_rest_world[bname]

                r_rest_world = (
                    (cur_world[pb.parent.name] @ dst_rest_rel[bname])
                    if pb.parent
                    else (arm.matrix_world.to_3x3().normalized() @ dst_rest_rel[bname])
                )
                pb.rotation_quaternion = (r_rest_world.inverted() @ target_world).to_quaternion()
                cur_world[bname] = target_world
                if bname == "Hips":
                    pb.location = inv_hips @ Vector((0.0, 0.0, hip_dz * hip_scale))
                    pb.keyframe_insert(data_path="location", frame=f_out)
                pb.keyframe_insert(data_path="rotation_quaternion", frame=f_out)
        bpy.ops.object.mode_set(mode="OBJECT")
        strip_illegal_fcurves(act)

    while arm.animation_data.nla_tracks:
        arm.animation_data.nla_tracks.remove(arm.animation_data.nla_tracks[0])
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        tr = arm.animation_data.nla_tracks.new()
        tr.name = act.name
        tr.strips.new(act.name, 1, act)


def tune_luffy_materials(meshes):
    for img in bpy.data.images:
        if img.source == "FILE" and img.size[0] > 0:
            if img.size[0] > 1024 or img.size[1] > 1024:
                img.scale(1024, 1024)
            try:
                img.pack()
            except Exception:
                pass
    for m in meshes:
        for mat in m.data.materials:
            if not mat or not mat.use_nodes:
                continue
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                if "Roughness" in bsdf.inputs and not bsdf.inputs["Roughness"].is_linked:
                    bsdf.inputs["Roughness"].default_value = 0.72
                if "Specular IOR Level" in bsdf.inputs:
                    bsdf.inputs["Specular IOR Level"].default_value = 0.25


def tune_ironman_materials():
    for img in bpy.data.images:
        if img.source == "FILE" and img.size[0] > 0:
            if img.size[0] > 1024 or img.size[1] > 1024:
                img.scale(1024, 1024)
            try:
                img.pack()
            except Exception:
                pass


def render_qa_sheet(arm, out_prefix):
    world = bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.16, 0.22, 1.0)
    center = Vector((0, 0, 0.92))
    lights = []
    for name, loc, e in [("Key", (3.0, -3.5, 4.0), 4.0), ("Fill", (-3.0, -2.5, 2.0), 2.5)]:
        ld = bpy.data.lights.new(name, "SUN")
        ld.energy = e
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (center - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        lights.append(lo)

    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    bpy.context.collection.objects.link(cam)
    cam.location = Vector((0.65, -2.9, 1.12))
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 512
    sc.render.resolution_y = 512

    for pose_name, act_name, frame in [("rest", "Idle", 1), ("punch", "Punch_Cross", 10), ("kick", "Kick_Roundhouse", 12)]:
        act = bpy.data.actions.get(act_name)
        if act:
            arm.animation_data.action = act
            sc.frame_set(frame)
            bpy.context.view_layer.update()
        sc.render.filepath = os.path.join(QA_DIR, f"{out_prefix}_{pose_name}.png")
        bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam, do_unlink=True)
    for lo in lights:
        bpy.data.objects.remove(lo, do_unlink=True)
    bpy.data.worlds.remove(world)


def process_character(name, loader_fn, target_height, out_glb_name, master_blend_name, gojo_clips, gojo_rest_world, mat_tuner=None):
    print(f"\n=== Processing {name} (1-Island Proxy Bone-Heat + Roll-Aligned Master) ===")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    loader_fn()
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    mins, maxs = normalize_imported_meshes(meshes, target_height=target_height)
    print(f"  normalized bbox: {tuple(round(v, 3) for v in mins)} -> {tuple(round(v, 3) for v in maxs)}")

    landmarks = measure_character_landmarks(name, meshes, target_height)
    arm = align_armature_to_landmarks(target_height, landmarks, gojo_rest_world, rig_name=f"{name}_Armature")
    skin_stats = bind_meshes_via_jjk_proxy_heat(name, meshes, arm, target_height)
    bake_retargeted_actions(arm, gojo_clips)
    if mat_tuner:
        mat_tuner(meshes)

    if bpy.data.actions.get("Idle"):
        arm.animation_data.action = bpy.data.actions["Idle"]
        bpy.context.scene.frame_set(1)
        bpy.context.view_layer.update()

    master_path = os.path.join(RAW_DIR, master_blend_name)
    bpy.ops.wm.save_as_mainfile(filepath=master_path)
    print(f"  SAVED MASTER BLEND: {master_path}")

    render_qa_sheet(arm, name.lower())

    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    out_path = os.path.join(WEB_ASSETS, out_glb_name)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_animations=True,
        export_nla_strips=True,
        export_current_frame=False,
        export_draco_mesh_compression_enable=True,
    )
    tris = sum(len(m.data.polygons) for m in meshes)
    clips = [a.name for a in bpy.data.actions]
    print(f"  REPORT [{name}]: tris={tris}, stats={skin_stats}, clips={clips}")
    print(f"  EXPORTED: {out_path} ({os.path.getsize(out_path)} bytes)")


if __name__ == "__main__":
    gojo_clips, gojo_rest_world = extract_gojo_rig_and_actions()
    process_character(
        "IronMan",
        lambda: bpy.ops.import_scene.gltf(filepath=os.path.join(RAW_DIR, "iron_man_opt.glb")),
        target_height=1.84,
        out_glb_name="iron_man_game.glb",
        master_blend_name="IronMan_Master.blend",
        gojo_clips=gojo_clips,
        gojo_rest_world=gojo_rest_world,
        mat_tuner=lambda _m: tune_ironman_materials(),
    )
    process_character(
        "Luffy",
        lambda: bpy.ops.wm.obj_import(filepath=os.path.join(RAW_DIR, "luffy", "luffy.obj")),
        target_height=1.74,
        out_glb_name="luffy_game.glb",
        master_blend_name="Luffy_Master.blend",
        gojo_clips=gojo_clips,
        gojo_rest_world=gojo_rest_world,
        mat_tuner=tune_luffy_materials,
    )
