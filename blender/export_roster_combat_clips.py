"""
Blender 5.0 CLI Roster Combat Clip Exporter (`export_roster_combat_clips.py`).

Retargets the cleaned 30 FPS staging clips from `web/assets/anims_staging/test_fighter_clips.glb`
onto each promoted character's exact skeleton (`gojo`, `sukuna`, `luffy`, `iron_man`, `kratos`,
`goku`, `naruto`) — leaving Toji and Spider-Man 100% untouched.

Uses world-space anatomical orthonormal frames (including true index-to-pinky palm planes on hands
and lateral hinge axes on knees/ankles) so Kratos (T-pose), Goku (`hips_02`), Naruto (`Bip01`), and
all canonical 52-bone Mixamo rigs (`gojo`, `sukuna`, `luffy`, `iron_man`) match every limb twist
without wrist, shoulder, or knee distortion.

Outputs lightweight animation-only GLBs (~80-220 KB, 0 meshes, 0 textures) into:
  `web/assets/combat_clips/<char_id>_combat.glb`
  `web/assets/combat_clips/manifest.json`
"""

import json
import math
import os
import struct
import sys
import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(HERE)
STAGING_GLB = os.path.join(REPO_ROOT, "web", "assets", "anims_staging", "test_fighter_clips.glb")
WEB_ASSETS = os.path.join(REPO_ROOT, "web", "assets")
OUT_DIR = os.path.join(WEB_ASSETS, "combat_clips")
OUT_MANIFEST = os.path.join(OUT_DIR, "manifest.json")

CANONICAL_LIMB_CLIPS_A = [
    ("StyleA_Punch1", "punch"),
    ("StyleA_Punch2", "punch"),
    ("StyleA_Punch3", "punch"),
    ("StyleA_Kick1", "kick"),
    ("StyleA_Kick2", "kick"),
    ("StyleA_Kick3", "kick"),
]
CANONICAL_LIMB_CLIPS_B = [
    ("StyleB_Punch1", "punch"),
    ("StyleB_Punch2", "punch"),
    ("StyleB_Punch3", "punch"),
    ("StyleB_Kick1", "kick"),
    ("StyleB_Kick2", "kick"),
    ("StyleB_Kick3", "kick"),
]
CANONICAL_LIMB_CLIPS_C = [
    ("StyleC_Punch1", "slash"),
    ("StyleC_Punch2", "slash"),
    ("StyleC_Punch3", "slash"),
    ("StyleC_Kick1", "kick"),
    ("StyleC_Kick2", "kick"),
    ("StyleC_Kick3", "kick"),
]
CANONICAL_LIMB_CLIPS_E_KRATOS = [
    ("StyleE_Kick1", "kick"),
    ("StyleE_Kick2", "kick"),
    ("StyleE_Kick3", "kick"),
]

NARUTO_FINGER_BONES = (
    "L thumb", "L thumb2",
    "L pointer", "L pointer2", "L pointer3",
    "L middle", "L middle2", "L middle3",
    "L ring", "L ring2", "L ring3",
    "L pinky", "L pinky2", "L pinky3",
    "R thumb", "R thumb2",
    "R pointer", "R pointer2", "R pointer3",
    "R middle", "R middle2", "R middle3",
    "R ring", "R ring2", "R ring3",
    "R pinky", "R pinky2", "R pinky3",
)

FIGHTER_JOBS = [
    {
        "id": "gojo",
        "glb": "gojo_satoru_game.glb",
        "rigType": "std52",
        "directCopy": True,
        "clips": CANONICAL_LIMB_CLIPS_A,
    },
    {
        "id": "sukuna",
        "glb": "sukuna_game.glb",
        "rigType": "std52",
        "directCopy": False,
        "clips": CANONICAL_LIMB_CLIPS_C,
    },
    {
        "id": "luffy",
        "glb": "luffy_game.glb",
        "rigType": "std52",
        "directCopy": False,
        "clips": CANONICAL_LIMB_CLIPS_B,
    },
    {
        "id": "iron_man",
        "glb": "iron_man_game.glb",
        "rigType": "std52",
        "directCopy": False,
        "clips": CANONICAL_LIMB_CLIPS_B,
    },
    {
        "id": "kratos",
        "glb": "kratos_game.glb",
        "rigType": "std52",
        "directCopy": False,
        "clips": CANONICAL_LIMB_CLIPS_E_KRATOS,
    },
    {
        "id": "goku",
        "glb": "goku_game.glb",
        "rigType": "goku",
        "directCopy": False,
        "refAction": "Idle",
        "refFrameOffset": 1,
        "rootBone": "hips_02",
        "preserveRoots": ("_rootJoint", "root_01"),
        "clips": CANONICAL_LIMB_CLIPS_A,
    },
    {
        "id": "naruto",
        "glb": "naruto_game.glb",
        "rigType": "naruto",
        "directCopy": False,
        "refAction": "Walk",
        "refFrameOffset": 1,
        "rootBone": "Bip01 Pelvis",
        "preserveRoots": ("Bip01",) + NARUTO_FINGER_BONES,
        "clips": CANONICAL_LIMB_CLIPS_A,
    },
]

STD52_BONES = [
    "Hips", "Spine", "Spine1", "Chest", "Neck", "Head",
    "LeftShoulder", "LeftUpperArm", "LeftLowerArm", "LeftHand",
    "RightShoulder", "RightUpperArm", "RightLowerArm", "RightHand",
    "LeftUpperLeg", "LeftLowerLeg", "LeftFoot", "LeftToes",
    "RightUpperLeg", "RightLowerLeg", "RightFoot", "RightToes",
]
for _side in ("Left", "Right"):
    for _fg in ("Thumb", "Index", "Middle", "Ring", "Little"):
        for _seg in ("Proximal", "Intermediate", "Distal"):
            STD52_BONES.append(f"{_side}{_fg}{_seg}")

GOKU_BONE_MAP = {
    "hips_02": "Hips",
    "spine_03": "Spine",
    "chest_04": "Chest",
    "neck_05": "Neck",
    "head_06": "Head",
    "shoulder.L_019": "LeftShoulder",
    "upper_arm.L_020": "LeftUpperArm",
    "lower_arm.L_021": "LeftLowerArm",
    "hand.L_022": "LeftHand",
    "shoulder.R_038": "RightShoulder",
    "upper_arm.R_039": "RightUpperArm",
    "lower_arm.R_040": "RightLowerArm",
    "hand.R_041": "RightHand",
    "upper_leg.L_062": "LeftUpperLeg",
    "lower_leg.L_063": "LeftLowerLeg",
    "foot.L_064": "LeftFoot",
    "toes.L_065": "LeftToes",
    "upper_leg.R_066": "RightUpperLeg",
    "lower_leg.R_067": "RightLowerLeg",
    "foot.R_068": "RightFoot",
    "toes.R_069": "RightToes",
    "thumb_proximal.L_023": "LeftThumbProximal",
    "thumb_intermediate.L_024": "LeftThumbIntermediate",
    "thumb_distal.L_025": "LeftThumbDistal",
    "index_proximal.L_026": "LeftIndexProximal",
    "index_intermediate.L_027": "LeftIndexIntermediate",
    "index_distal.L_028": "LeftIndexDistal",
    "middle_proximal.L_029": "LeftMiddleProximal",
    "middle_intermediate.L_030": "LeftMiddleIntermediate",
    "middle_distal.L_031": "LeftMiddleDistal",
    "ring_proximal.L_032": "LeftRingProximal",
    "ring_intermediate.L_033": "LeftRingIntermediate",
    "ring_distal.L_034": "LeftRingDistal",
    "little_proximal.L_035": "LeftLittleProximal",
    "little_intermediate.L_036": "LeftLittleIntermediate",
    "little_distal.L_037": "LeftLittleDistal",
    "thumb_proximal.R_042": "RightThumbProximal",
    "thumb_intermediate.R_043": "RightThumbIntermediate",
    "thumb_distal.R_044": "RightThumbDistal",
    "index_proximal.R_045": "RightIndexProximal",
    "index_intermediate.R_046": "RightIndexIntermediate",
    "index_distal.R_047": "RightIndexDistal",
    "middle_proximal.R_048": "RightMiddleProximal",
    "middle_intermediate.R_049": "RightMiddleIntermediate",
    "middle_distal.R_050": "RightMiddleDistal",
    "ring_proximal.R_051": "RightRingProximal",
    "ring_intermediate.R_052": "RightRingIntermediate",
    "ring_distal.R_053": "RightRingDistal",
    "little_proximal.R_00": "RightLittleProximal",
    "little_intermediate.R_054": "RightLittleIntermediate",
    "little_distal.R_055": "RightLittleDistal",
}

NARUTO_BONE_MAP = {
    "Bip01 Pelvis": "Hips",
    "Bip01 Spine": "Spine",
    "Bip01 Spine1": "Spine1",
    "Bip01 Spine3": "Chest",
    "Bip01 Neck": "Neck",
    "Bip01 Head": "Head",
    "Bip01 L Arm": "LeftShoulder",
    "Bip01 L Arm1": "LeftUpperArm",
    "Bip01 L Arm2": "LeftLowerArm",
    "Bip01 L Hand": "LeftHand",
    "Bip01 R Arm": "RightShoulder",
    "Bip01 R Arm1": "RightUpperArm",
    "Bip01 R Arm2": "RightLowerArm",
    "Bip01 R Hand": "RightHand",
    "Bip01 L Leg": "LeftUpperLeg",
    "Bip01 L Leg1": "LeftLowerLeg",
    "Bip01 L Foot": "LeftFoot",
    "Bip01 L Toe1": "LeftToes",
    "Bip01 R Leg": "RightUpperLeg",
    "Bip01 R Leg1": "RightLowerLeg",
    "Bip01 R Foot": "RightFoot",
    "Bip01 R Toe1": "RightToes",
}

CANON_CHILD = {
    "Hips": "Spine",
    "Spine": "Spine1",
    "Spine1": "Chest",
    "Chest": "Neck",
    "Neck": "Head",
    "LeftShoulder": "LeftUpperArm",
    "LeftUpperArm": "LeftLowerArm",
    "LeftLowerArm": "LeftHand",
    "LeftHand": "LeftMiddleProximal",
    "RightShoulder": "RightUpperArm",
    "RightUpperArm": "RightLowerArm",
    "RightLowerArm": "RightHand",
    "RightHand": "RightMiddleProximal",
    "LeftUpperLeg": "LeftLowerLeg",
    "LeftLowerLeg": "LeftFoot",
    "LeftFoot": "LeftToes",
    "RightUpperLeg": "RightLowerLeg",
    "RightLowerLeg": "RightFoot",
    "RightFoot": "RightToes",
}
for _side in ("Left", "Right"):
    for _fg in ("Thumb", "Index", "Middle", "Ring", "Little"):
        CANON_CHILD[f"{_side}{_fg}Proximal"] = f"{_side}{_fg}Intermediate"
        CANON_CHILD[f"{_side}{_fg}Intermediate"] = f"{_side}{_fg}Distal"


def _iter_fcurves(act):
    if hasattr(act, "layers") and act.layers:
        for lay in act.layers:
            for st in lay.strips:
                if hasattr(st, "channelbags"):
                    for bag in st.channelbags:
                        yield bag.fcurves
    elif hasattr(act, "fcurves"):
        yield act.fcurves


def _bone_head_w(arm, bname, use_rest):
    if use_rest:
        return (arm.matrix_world @ arm.data.bones[bname].head_local).copy()
    return (arm.matrix_world @ arm.pose.bones[bname].head).copy()


def _bone_tail_w(arm, bname, use_rest):
    if use_rest:
        return (arm.matrix_world @ arm.data.bones[bname].tail_local).copy()
    return (arm.matrix_world @ arm.pose.bones[bname].tail).copy()


def _bone_mat_w(arm, bname, use_rest):
    if use_rest:
        return (arm.matrix_world @ arm.data.bones[bname].matrix_local).to_3x3().normalized()
    return (arm.matrix_world @ arm.pose.bones[bname].matrix).to_3x3().normalized()


def _ortho_frame(primary_y: Vector, hint: Vector, prefer_x: bool = True) -> Matrix:
    """Build a right-handed 3x3 orthonormal rotation matrix whose Y axis aligns with `primary_y`."""
    y = primary_y.normalized()
    h = hint - y * hint.dot(y)
    if h.length < 1e-4:
        alt = Vector((0.0, 0.0, 1.0)) if abs(y.z) < 0.85 else Vector((1.0, 0.0, 0.0))
        h = alt - y * alt.dot(y)
    h.normalize()
    if prefer_x:
        x = h
        z = x.cross(y).normalized()
        x = y.cross(z).normalized()
    else:
        z = h
        x = y.cross(z).normalized()
        z = x.cross(y).normalized()
    return Matrix((x, y, z)).transposed()


def build_anatomical_frames(arm, dst_to_canon, use_rest: bool):
    """
    Build world-space anatomical frames `(X, Y, Z)` + actual bone world matrices `M_w`
    for every canonical bone present in `arm` during a known upright `-Y`-facing pose.
    """
    canon_to_dst = {}
    for dname, cname in dst_to_canon.items():
        if dname in arm.pose.bones:
            canon_to_dst[cname] = dname

    pos = {cn: _bone_head_w(arm, dn, use_rest) for cn, dn in canon_to_dst.items()}
    torso_lr = (pos["LeftUpperArm"] - pos["RightUpperArm"]).normalized()
    pelvis_lr = (pos["LeftUpperLeg"] - pos["RightUpperLeg"]).normalized()
    fwd_world = Vector((0.0, -1.0, 0.0))
    up_world = Vector((0.0, 0.0, 1.0))
    lat_world = Vector((1.0, 0.0, 0.0))

    # Extra probe positions for Naruto un-bent metacarpal palm & knuckle axes
    hand_probe_pos = {}
    for pbone_name in ("- L Hand Base", "- R Hand Base", "L pointer", "L pinky", "R pointer", "R pinky"):
        if pbone_name in arm.pose.bones:
            hand_probe_pos[pbone_name] = _bone_head_w(arm, pbone_name, use_rest)

    frames = {}
    mats_w = {}
    for cn, dn in canon_to_dst.items():
        mats_w[cn] = _bone_mat_w(arm, dn, use_rest)
        ch_cn = CANON_CHILD.get(cn)
        if ch_cn == "Spine1" and "Spine1" not in pos and "Chest" in pos:
            ch_cn = "Chest"

        # Primary bone ray
        if cn in ("Head",):
            ray = up_world.copy()
        elif cn in ("LeftHand", "RightHand"):
            side = "Left" if cn.startswith("Left") else "Right"
            b_side = "L" if side == "Left" else "R"
            hb = hand_probe_pos.get(f"- {b_side} Hand Base")
            idx_k = pos.get(f"{side}IndexProximal") or hand_probe_pos.get(f"{b_side} pointer")
            pnk_k = pos.get(f"{side}LittleProximal") or hand_probe_pos.get(f"{b_side} pinky")
            if hb is not None and (hb - pos[cn]).length > 1e-4:
                ray = (hb - pos[cn])
            elif idx_k is not None and pnk_k is not None:
                mid = (idx_k + pnk_k) * 0.5
                ray = (mid - pos[cn])
            elif ch_cn and ch_cn in pos:
                ray = (pos[ch_cn] - pos[cn])
            else:
                ray = _bone_tail_w(arm, dn, use_rest) - pos[cn]
        elif cn in ("LeftToes", "RightToes"):
            ray = fwd_world.copy()
        elif ch_cn and ch_cn in pos and (pos[ch_cn] - pos[cn]).length > 1e-4:
            ray = (pos[ch_cn] - pos[cn])
        else:
            ray = _bone_tail_w(arm, dn, use_rest) - pos[cn]

        if ray.length < 1e-4:
            ray = up_world.copy()
        ray.normalize()

        # Secondary orthogonal twist hint
        if cn == "Hips":
            frames[cn] = _ortho_frame(ray, pelvis_lr, prefer_x=True)
        elif cn in ("Spine", "Spine1", "Chest", "Neck", "Head"):
            frames[cn] = _ortho_frame(ray, torso_lr, prefer_x=True)
        elif cn in ("LeftHand", "RightHand"):
            side = "Left" if cn.startswith("Left") else "Right"
            b_side = "L" if side == "Left" else "R"
            idx_k = pos.get(f"{side}IndexProximal") or hand_probe_pos.get(f"{b_side} pointer")
            pnk_k = pos.get(f"{side}LittleProximal") or hand_probe_pos.get(f"{b_side} pinky")
            if idx_k is not None and pnk_k is not None and (idx_k - pnk_k).length > 1e-4:
                frames[cn] = _ortho_frame(ray, (idx_k - pnk_k).normalized(), prefer_x=True)
            else:
                frames[cn] = _ortho_frame(ray, fwd_world, prefer_x=False)
        elif any(f in cn for f in ("Thumb", "Index", "Middle", "Ring", "Little")):
            side = "Left" if cn.startswith("Left") else "Right"
            idx_k = pos.get(f"{side}IndexProximal")
            pnk_k = pos.get(f"{side}LittleProximal")
            if idx_k is not None and pnk_k is not None and (idx_k - pnk_k).length > 1e-4:
                frames[cn] = _ortho_frame(ray, (idx_k - pnk_k).normalized(), prefer_x=True)
            else:
                frames[cn] = _ortho_frame(ray, fwd_world, prefer_x=False)
        elif "Leg" in cn or "Foot" in cn or "Toes" in cn:
            frames[cn] = _ortho_frame(ray, lat_world, prefer_x=True)
        else:
            # Shoulders, UpperArm, LowerArm
            frames[cn] = _ortho_frame(ray, fwd_world, prefer_x=False)

    hips_z = pos["Hips"].z if "Hips" in pos else 0.9
    return frames, mats_w, hips_z, canon_to_dst


def sample_source_clips():
    """Extract frame-accurate 30 FPS world-space bone poses and Hips displacements from staging GLB."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    bpy.context.scene.render.fps_base = 1.0
    bpy.ops.import_scene.gltf(filepath=STAGING_GLB)
    src_arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    src_map = {bn: bn for bn in STD52_BONES if bn in src_arm.data.bones}

    src_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    src_frames, src_mats_w, src_hips_z, _ = build_anatomical_frames(src_arm, src_map, use_rest=True)
    rest_hips_pos = (src_arm.matrix_world @ src_arm.data.bones["Hips"].head_local).copy()

    needed = {
        cname
        for job in FIGHTER_JOBS
        if not job.get("directCopy")
        for cname, _ in job["clips"]
    }

    src_arm.data.pose_position = "POSE"
    src_arm.animation_data_create()
    clips_data = {}

    for act in list(bpy.data.actions):
        if act.name not in needed:
            continue
        src_arm.animation_data.action = act
        if hasattr(act, "slots") and act.slots:
            src_arm.animation_data.action_slot = act.slots[0]
        f0 = int(round(act.frame_range[0]))
        f1 = int(round(act.frame_range[1]))
        samples = []
        for fr in range(f0, f1 + 1):
            bpy.context.scene.frame_set(fr)
            bpy.context.view_layer.update()
            hips_cur = (src_arm.matrix_world @ src_arm.pose.bones["Hips"].matrix.translation).copy()
            # Measure actual displacement from Rest hips pos
            hips_delta = Vector((
                hips_cur.x - rest_hips_pos.x,
                hips_cur.y - rest_hips_pos.y,
                hips_cur.z - rest_hips_pos.z,
            ))
            rel_rot = {}
            for cn in src_frames:
                cur_m = (src_arm.matrix_world @ src_arm.pose.bones[cn].matrix).to_3x3().normalized()
                # Exact world delta R(t) applied to bone cn from Gojo's REST
                rel_rot[cn] = cur_m @ src_mats_w[cn].inverted()
            samples.append((fr - f0 + 1, rel_rot, hips_delta))
        clips_data[act.name] = {
            "samples": samples,
            "src_frames": src_frames,
            "src_hips_z": src_hips_z,
        }
    return clips_data


def measure_clip_metrics(arm, act, total_frames, kind, canon_to_dst):
    """Measure limb displacement, peak timestamp, and animated bone count directly on target rig."""
    arm.data.pose_position = "POSE"
    arm.animation_data_create()
    arm.animation_data.action = act
    if hasattr(act, "slots") and act.slots:
        arm.animation_data.action_slot = act.slots[0]

    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    limb_cns = ["LeftHand", "RightHand"] if kind in ("punch", "slash") else ["LeftFoot", "RightFoot"]
    start_pos = {
        cn: (arm.matrix_world @ arm.pose.bones[canon_to_dst[cn]].head).copy()
        for cn in limb_cns
        if cn in canon_to_dst and canon_to_dst[cn] in arm.pose.bones
    }
    f1_q = {pb.name: pb.matrix_basis.to_quaternion().copy() for pb in arm.pose.bones}

    max_delta = 0.0
    lead_bone = limb_cns[0]
    peak_fr = max(1, int(total_frames * 0.45))
    bone_max_ang = {pb.name: 0.0 for pb in arm.pose.bones}

    for fr in range(1, total_frames + 1):
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        for cn, p0 in start_pos.items():
            dn = canon_to_dst[cn]
            p = arm.matrix_world @ arm.pose.bones[dn].head
            d = (p - p0).length
            if d > max_delta:
                max_delta = d
                lead_bone = cn
                peak_fr = fr
        for pb in arm.pose.bones:
            ang = math.degrees(pb.matrix_basis.to_quaternion().rotation_difference(f1_q[pb.name]).angle)
            if ang > bone_max_ang[pb.name]:
                bone_max_ang[pb.name] = ang

    anim_bones = sum(1 for a in bone_max_ang.values() if a > 3.0)
    duration = round(max(1, total_frames - 1) / 30.0, 4)
    peak_time = round((peak_fr - 1) / 30.0, 4)
    return {
        "frames": int(total_frames),
        "fps": 30,
        "duration": duration,
        "peakFrame": int(peak_fr),
        "peakTime": peak_time,
        "peakNorm": round(peak_time / max(1e-4, duration), 4),
        "maxDelta": round(max_delta, 4),
        "leadBone": lead_bone,
        "animatedBones": int(anim_bones),
    }


def retarget_and_export_fighter(job, clips_data):
    """Export one character's lightweight animation-only GLB + return manifest metrics."""
    cid = job["id"]
    out_glb = os.path.join(OUT_DIR, f"{cid}_combat.glb")
    print(f"\n=== Exporting Combat Clips: {cid} -> {out_glb} ===")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    bpy.context.scene.render.fps_base = 1.0

    # Special zero-drift direct copy for Gojo (exact Gojo_Armature match)
    if job.get("directCopy"):
        bpy.ops.import_scene.gltf(filepath=STAGING_GLB)
        arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        wanted = {cn for cn, _ in job["clips"]}
        for act in list(bpy.data.actions):
            if act.name not in wanted:
                bpy.data.actions.remove(act)
            else:
                act.use_fake_user = True
        metrics = {}
        map_id = {bn: bn for bn in STD52_BONES if bn in arm.pose.bones}
        for cname, kind in job["clips"]:
            act = bpy.data.actions[cname]
            flen = int(round(act.frame_range[1] - act.frame_range[0])) + 1
            # Normalize to start at frame 1
            stats = measure_clip_metrics(arm, act, flen, kind, map_id)
            metrics[cname] = stats
            print(f"  + {cname:16s} {flen:2d}f | peak={stats['peakTime']:.2f}s ({stats['peakNorm']*100:.0f}%) | maxDelta={stats['maxDelta']:.2f}m ({stats['leadBone']}) | bones={stats['animatedBones']}")

        arm.animation_data_create()
        while arm.animation_data.nla_tracks:
            arm.animation_data.nla_tracks.remove(arm.animation_data.nla_tracks[0])
        for cname, _ in job["clips"]:
            act = bpy.data.actions[cname]
            tr = arm.animation_data.nla_tracks.new()
            tr.name = act.name
            tr.strips.new(act.name, 1, act)
        arm.animation_data.action = bpy.data.actions[job["clips"][0][0]]
        bpy.context.scene.render.fps = 30
        bpy.context.scene.render.fps_base = 1.0
        bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
        bpy.ops.export_scene.gltf(
            filepath=out_glb,
            export_format="GLB",
            use_selection=False,
            export_apply=False,
            export_animations=True,
            export_nla_strips=True,
            export_current_frame=False,
        )
        return metrics

    # Import target character GLB to match its EXACT bone rest & coordinate space
    bpy.ops.import_scene.gltf(filepath=os.path.join(WEB_ASSETS, job["glb"]))
    bpy.context.scene.render.fps = 30
    bpy.context.scene.render.fps_base = 1.0
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")

    # Strip all meshes, cameras, lights (keep skeleton hierarchy + optional empty parents like RotPivot cleanly)
    for o in list(bpy.data.objects):
        if o.type not in ("ARMATURE", "EMPTY"):
            bpy.data.objects.remove(o, do_unlink=True)

    rig_type = job["rigType"]
    if rig_type == "std52":
        dst_to_canon = {bn: bn for bn in STD52_BONES if bn in arm.data.bones}
        use_rest = True
        root_bone_dst = "Hips"
        preserve_roots = ()
    elif rig_type == "goku":
        dst_to_canon = {k: v for k, v in GOKU_BONE_MAP.items() if k in arm.data.bones}
        use_rest = False
        root_bone_dst = job["rootBone"]
        preserve_roots = set(job.get("preserveRoots", ()))
    elif rig_type == "naruto":
        dst_to_canon = {k: v for k, v in NARUTO_BONE_MAP.items() if k in arm.data.bones}
        use_rest = False
        root_bone_dst = job["rootBone"]
        preserve_roots = set(job.get("preserveRoots", ()))
    else:
        raise ValueError(f"Unknown rigType {rig_type}")

    # Evaluate target character's upright reference pose
    if use_rest:
        arm.data.pose_position = "REST"
        bpy.context.view_layer.update()
        idle_root_q = {}
        idle_root_loc = {}
    else:
        arm.data.pose_position = "POSE"
        arm.animation_data_create()
        ref_act = bpy.data.actions.get(job["refAction"]) or bpy.data.actions.get("Idle")
        arm.animation_data.action = ref_act
        if hasattr(ref_act, "slots") and ref_act.slots:
            arm.animation_data.action_slot = ref_act.slots[0]
        bpy.context.scene.frame_set(int(round(ref_act.frame_range[0])) + job.get("refFrameOffset", 1))
        bpy.context.view_layer.update()
        idle_root_q = {
            bn: (
                arm.pose.bones[bn].rotation_euler.to_quaternion()
                if arm.pose.bones[bn].rotation_mode != "QUATERNION"
                else arm.pose.bones[bn].rotation_quaternion.copy()
            )
            for bn in arm.data.bones.keys()
        }
        idle_root_loc = {bn: arm.pose.bones[bn].location.copy() for bn in arm.data.bones.keys()}

    dst_frames, dst_mats_w, dst_hips_z, canon_to_dst = build_anatomical_frames(arm, dst_to_canon, use_rest=use_rest)

    # Record destination bone hierarchy traversal order (parents strictly before children!)
    bone_order = []
    def _visit(b):
        bone_order.append(b.name)
        for ch in b.children:
            _visit(ch)
    for b in arm.data.bones:
        if b.parent is None:
            _visit(b)

    # Record resting local bone offsets relative to parent in world space
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    arm_world_3 = arm.matrix_world.to_3x3().normalized()
    arm_world_inv_3 = arm_world_3.inverted()
    arm_world_scale_avg = sum(arm.matrix_world.to_scale()) / 3.0
    dst_rest_world = {b.name: (arm.matrix_world @ b.matrix_local).to_3x3().normalized() for b in arm.data.bones}
    dst_rest_rel = {
        b.name: (
            (dst_rest_world[b.parent.name].inverted() @ dst_rest_world[b.name])
            if b.parent
            else (arm_world_inv_3 @ dst_rest_world[b.name])
        )
        for b in arm.data.bones
    }
    root_pb = arm.pose.bones[root_bone_dst]
    root_hips_local_mat_inv = (arm_world_3 @ root_pb.bone.matrix_local.to_3x3()).inverted()

    # Clear all old actions imported from target GLB so ONLY our newly baked clips get exported!
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    arm.data.pose_position = "POSE"
    arm.animation_data_create()
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"

    # Keep track of animated bones ONLY (non-mapped facial/weapon bones stay untouched in animation tracks!)
    animated_dst_bones = set(dst_to_canon.keys()) | set(preserve_roots)
    if rig_type == "std52":
        animated_dst_bones -= {"Leviathan_Axe"}

    metrics = {}
    for cname, kind in job["clips"]:
        cdata = clips_data[cname]
        samples = cdata["samples"]
        src_frames = cdata["src_frames"]
        src_hips_z = cdata["src_hips_z"]
        hips_scale = dst_hips_z / max(0.25, src_hips_z)

        # Constant offset `C_D = F_D_ref^-1 * M_D_ref` and `F_S_rest * C_D` per canonical bone
        mapped_world_target_base = {}
        for cn in dst_frames:
            if cn not in src_frames:
                continue
            C_D = dst_frames[cn].inverted() @ dst_mats_w[cn]
            mapped_world_target_base[cn] = src_frames[cn] @ C_D

        act = bpy.data.actions.new(cname)
        act.use_fake_user = True
        arm.animation_data.action = act
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode="POSE")

        for f_out, rel_rot, hips_delta in samples:
            cur_world = {}
            for bname in bone_order:
                pb = arm.pose.bones[bname]
                parent_w = cur_world[pb.parent.name] if pb.parent else arm_world_3

                if bname in preserve_roots:
                    q_loc = idle_root_q[bname]
                    pb.rotation_quaternion = q_loc
                    cur_world[bname] = parent_w @ dst_rest_rel[bname] @ q_loc.to_matrix()
                    if bname in animated_dst_bones:
                        pb.keyframe_insert(data_path="rotation_quaternion", frame=f_out)
                    continue

                cn = dst_to_canon.get(bname)
                if cn and cn in mapped_world_target_base and cn in rel_rot:
                    tgt_w = rel_rot[cn] @ mapped_world_target_base[cn]
                    r_rest_w = parent_w @ dst_rest_rel[bname]
                    q_loc = (r_rest_w.inverted() @ tgt_w).to_quaternion()
                    pb.rotation_quaternion = q_loc
                    cur_world[bname] = tgt_w
                    pb.keyframe_insert(data_path="rotation_quaternion", frame=f_out)
                    if bname == root_bone_dst:
                        # Scale Hips world translation offset into target armature local delta
                        ref_loc = idle_root_loc.get(bname, Vector((0.0, 0.0, 0.0)))
                        scaled_w = hips_delta * hips_scale
                        local_d = (root_hips_local_mat_inv @ scaled_w) / max(1e-4, arm_world_scale_avg)
                        pb.location = ref_loc + local_d
                        pb.keyframe_insert(data_path="location", frame=f_out)
                else:
                    q_loc = idle_root_q.get(bname, Quaternion((1, 0, 0, 0)))
                    cur_world[bname] = parent_w @ dst_rest_rel[bname] @ q_loc.to_matrix()

        bpy.ops.object.mode_set(mode="OBJECT")
        stats = measure_clip_metrics(arm, act, len(samples), kind, canon_to_dst)
        metrics[cname] = stats
        print(
            f"  + {cname:16s} {len(samples):2d}f | peak={stats['peakTime']:.2f}s ({stats['peakNorm']*100:4.0f}%) | "
            f"maxDelta={stats['maxDelta']:.2f}m ({stats['leadBone']:9s}) | bones={stats['animatedBones']:2d}"
        )

    # Strip any lingering NLA/scale/orphan tracks and populate clean NLA strips
    while arm.animation_data.nla_tracks:
        arm.animation_data.nla_tracks.remove(arm.animation_data.nla_tracks[0])
    for cname, _ in job["clips"]:
        act = bpy.data.actions[cname]
        act.use_fake_user = True
        tr = arm.animation_data.nla_tracks.new()
        tr.name = act.name
        tr.strips.new(act.name, 1, act)

    arm.animation_data.action = bpy.data.actions[job["clips"][0][0]]
    bpy.context.scene.render.fps = 30
    bpy.context.scene.render.fps_base = 1.0
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=False,
        export_apply=False,
        export_animations=True,
        export_nla_strips=True,
        export_current_frame=False,
    )
    return metrics


def verify_glb_against_target(cid, target_glb, combat_glb):
    """Verify 100% of animation track target node names exist in `target_glb` & zero meshes/textures exported."""
    def _load_json(p):
        b = open(p, "rb").read()
        jlen = struct.unpack_from("<I", b, 12)[0]
        return json.loads(b[20 : 20 + jlen].decode("utf-8")), len(b)

    tgt_g, _ = _load_json(os.path.join(WEB_ASSETS, target_glb))
    cmb_g, size_b = _load_json(combat_glb)
    tgt_names = {n.get("name") for n in tgt_g.get("nodes", []) if n.get("name")}
    cmb_nodes = cmb_g.get("nodes", [])

    missing = set()
    clip_names = []
    for a in cmb_g.get("animations", []):
        clip_names.append(a["name"])
        for ch in a.get("channels", []):
            ni = ch["target"].get("node")
            if ni is not None and 0 <= ni < len(cmb_nodes):
                nname = cmb_nodes[ni].get("name")
                if nname not in tgt_names:
                    missing.add(nname)

    assert len(cmb_g.get("meshes", [])) == 0, f"{cid}: unexpected meshes exported"
    assert len(cmb_g.get("images", [])) == 0, f"{cid}: unexpected images exported"
    assert not missing, f"{cid}: orphan bone track names not found in {target_glb}: {sorted(missing)}"
    print(f"  [VERIFIED] {cid}_combat.glb: {size_b // 1024} KB, {len(clip_names)} clips {clip_names}, 0 missing tracks, 0 meshes/images.")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    print("=== Sampling Staging Clips from test_fighter_clips.glb ===")
    clips_data = sample_source_clips()
    print(f"  Loaded {len(clips_data)} staging clips.")

    manifest = {"fps": 30, "fighters": {}}
    for job in FIGHTER_JOBS:
        metrics = retarget_and_export_fighter(job, clips_data)
        cid = job["id"]
        manifest["fighters"][cid] = metrics
        verify_glb_against_target(cid, job["glb"], os.path.join(OUT_DIR, f"{cid}_combat.glb"))

    with open(OUT_MANIFEST, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"\n=== ALL 7 COMBAT PACKS EXPORTED & VERIFIED -> {OUT_MANIFEST} ===")


if __name__ == "__main__":
    main()
