"""
Blender 5.0 CLI Batch Retargeter for Isolated Animation Sandbox (`retarget_staging_anims.py`).
Retargets real local + CMU + SFU + Bandai Namco + custom-dropped (.fbx/.bvh) clips onto
Gojo_Satoru_Master.blend's canonical 52-bone humanoid skeleton at 30 FPS with:
1. Full bone normalization across Mixamo, Rokoko, Bandai Namco BVH, SFU BVH, and CMU FBX.
2. Automatic lead-limb acceleration detection trimming dead lead-in frames to 3-5 frames
   before acceleration onset, plus multi-strike peak extraction for long mocap takes.
3. Lightweight animation-only GLB export (`web/assets/anims_staging/test_fighter_clips.glb`)
   plus per-clip telemetry manifest (`web/assets/anims_staging/clips_manifest.json`).
"""

import json
import math
import os
import re
import sys
import bpy
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import retarget_mocap_to_fighter as rmf

MASTER_BLEND = os.path.join(HERE, "gojo_satoru", "Gojo_Satoru_Master.blend")
ROKOKO_COMBAT_DIR = os.path.join(HERE, "kratos", "anims_raw", "rokoko_combat", "Combat")
ROKOKO_MARTIAL_DIR = os.path.join(HERE, "kratos", "anims_raw", "rokoko_martial_arts", "MARTIAL-ARTS-MOCAP")
BANDAI_D1_DIR = os.path.join(HERE, "shared_mocap", "bandai_namco", "dataset", "Bandai-Namco-Research-Motiondataset-1", "data")
BANDAI_D2_DIR = os.path.join(HERE, "shared_mocap", "bandai_namco", "dataset", "Bandai-Namco-Research-Motiondataset-2", "data")
SFU_DIR = os.path.join(HERE, "anims_staging_raw", "sfu")
CMU_DIR = os.path.join(HERE, "anims_staging_raw", "cmu")
DROP_DIR = os.path.join(HERE, "anims_raw_drop")
OUT_DIR = os.path.join(os.path.dirname(HERE), "web", "assets", "anims_staging")
OUT_GLB = os.path.join(OUT_DIR, "test_fighter_clips.glb")
OUT_MANIFEST = os.path.join(OUT_DIR, "clips_manifest.json")

# Extend canonical bone synonyms so CMU FBX + SFU BVH map cleanly onto the 52-bone rig
EXTRA_SYNONYMS = {
    "Hips": ["hip"],
    "Spine": ["abdomen"],
    "Chest": ["chest"],
    "Neck": ["neck"],
    "Head": ["head"],
    "LeftShoulder": ["lCollar", "LeftCollar"],
    "LeftUpperArm": ["lShldr", "LeftArm"],
    "LeftLowerArm": ["lForeArm", "LeftForeArm"],
    "LeftHand": ["lHand"],
    "RightShoulder": ["rCollar", "RightCollar"],
    "RightUpperArm": ["rShldr", "RightArm"],
    "RightLowerArm": ["rForeArm", "RightForeArm"],
    "RightHand": ["rHand"],
    "LeftUpperLeg": ["lThigh", "LeftUpLeg"],
    "LeftLowerLeg": ["lShin", "LeftLeg"],
    "LeftFoot": ["lFoot"],
    "LeftToes": ["lToe", "LeftToeBase"],
    "RightUpperLeg": ["rThigh", "RightUpLeg"],
    "RightLowerLeg": ["rShin", "RightLeg"],
    "RightFoot": ["rFoot"],
    "RightToes": ["rToe", "RightToeBase"],
}
for k, extras in EXTRA_SYNONYMS.items():
    cur = rmf.BONE_SYNONYMS.setdefault(k, [])
    for tok in extras:
        if tok not in cur:
            cur.append(tok)

for side_dst, side_src in [("Left", "l"), ("Right", "r")]:
    for cmu_f, dst_f in [("Thumb", "Thumb"), ("Index", "Index"), ("Mid", "Middle"), ("Ring", "Ring"), ("Pinky", "Little")]:
        rmf.BONE_SYNONYMS.setdefault(f"{side_dst}{dst_f}Proximal", []).append(f"{side_src}{cmu_f}1")
        rmf.BONE_SYNONYMS.setdefault(f"{side_dst}{dst_f}Intermediate", []).append(f"{side_src}{cmu_f}2")


# Curated 34 combat + power-up clips (NO clip reused across the 30 melee moves or 4 power-ups!)
STAGING_SPECS = [
    # Style A — Rapid Martial Artist (Wing-Chun / Kung-Fu)
    {"name": "StyleA_Punch1", "source": os.path.join(CMU_DIR, "144_13.fbx"), "pack": "CMU 144_13 (Left_Punch_Sequence)", "kind": "punch", "frac": (0.08, 0.55), "lead_pre": 4, "follow": 11, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleA_Punch2", "source": os.path.join(CMU_DIR, "135_02.fbx"), "pack": "CMU 135_02 (Empi Karate Strike)", "kind": "punch", "frac": (0.12, 0.55), "lead_pre": 4, "follow": 11, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleA_Punch3", "source": os.path.join(CMU_DIR, "135_09.fbx"), "pack": "CMU 135_09 (Oiduki Lunge Punch)", "kind": "punch", "frac": (0.12, 0.68), "lead_pre": 4, "max_pre": 10, "follow": 14, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleA_Kick1", "source": os.path.join(CMU_DIR, "135_11.fbx"), "pack": "CMU 135_11 (Yokogeri Side Kick)", "kind": "kick", "frac": (0.15, 0.72), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleA_Kick2", "source": os.path.join(CMU_DIR, "135_07.fbx"), "pack": "CMU 135_07 (Mawashigeri Roundhouse)", "kind": "kick", "frac": (0.10, 0.75), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleA_Kick3", "source": os.path.join(SFU_DIR, "0017_WushuKicks001.bvh"), "pack": "SFU 0017_WushuKicks (Cyclone Segment)", "kind": "kick", "frac": (0.52, 0.96), "lead_pre": 4, "follow": 13, "root_lock": "lunge", "crouch_z": 0.0},

    # Style B — Heavy Brawler / Boxer
    {"name": "StyleB_Punch1", "source": os.path.join(CMU_DIR, "13_17.fbx"), "pack": "CMU 13_17 (Boxing Haymaker)", "kind": "punch", "frac": (0.15, 0.55), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleB_Punch2", "source": os.path.join(CMU_DIR, "14_01.fbx"), "pack": "CMU 14_01 (Boxing Uppercut)", "kind": "punch", "frac": (0.20, 0.65), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleB_Punch3", "source": os.path.join(ROKOKO_COMBAT_DIR, "Boxing_mixamo.fbx"), "pack": "Rokoko Boxing (Body Hook Rush)", "kind": "punch", "frac": (0.28, 0.68), "lead_pre": 4, "follow": 9, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleB_Kick1", "source": os.path.join(ROKOKO_COMBAT_DIR, "BigFrontKick_mixamo.fbx"), "pack": "Rokoko BigFrontKick (Spartan Kick)", "kind": "kick", "frac": (0.10, 0.75), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleB_Kick2", "source": os.path.join(CMU_DIR, "86_06.fbx"), "pack": "CMU 86_06 (Kick/Knee Segment)", "kind": "kick", "frac": (0.25, 0.68), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleB_Kick3", "source": os.path.join(ROKOKO_COMBAT_DIR, "RoundHouseKick_mixamo.fbx"), "pack": "Rokoko RoundHouseKick", "kind": "kick", "frac": (0.10, 0.75), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": 0.0},

    # Style C — Predator / Feral Slasher
    {"name": "StyleC_Punch1", "source": os.path.join(CMU_DIR, "144_20.fbx"), "pack": "CMU 144_20 (Feral Claw Strike Left)", "kind": "slash", "frac": (0.10, 0.70), "lead_pre": 4, "follow": 10, "root_lock": "lunge", "crouch_z": -0.07},
    {"name": "StyleC_Punch2", "source": os.path.join(BANDAI_D1_DIR, "dataset-1_slash_normal_002.bvh"), "pack": "Bandai slash_normal_002", "kind": "slash", "frac": (0.10, 0.72), "lead_pre": 4, "max_pre": 10, "follow": 6, "root_lock": "lunge", "crouch_z": -0.07},
    {"name": "StyleC_Punch3", "source": os.path.join(ROKOKO_COMBAT_DIR, "KnifeFight_mixamo.fbx"), "pack": "Rokoko KnifeFight (Lunging Rake)", "kind": "slash", "frac": (0.14, 0.50), "lead_pre": 4, "follow": 8, "max_pre": 9, "root_lock": "lunge", "crouch_z": -0.06},
    {"name": "StyleC_Kick1", "source": os.path.join(CMU_DIR, "74_03.fbx"), "pack": "CMU 74_03 (Predator Low Sweep Kick)", "kind": "kick", "frac": (0.05, 0.95), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": -0.05},
    {"name": "StyleC_Kick2", "source": os.path.join(BANDAI_D1_DIR, "dataset-1_kick_normal_001.bvh"), "pack": "Bandai kick_normal_001", "kind": "kick", "frac": (0.05, 0.95), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": -0.04},
    {"name": "StyleC_Kick3", "source": os.path.join(CMU_DIR, "74_04.fbx"), "pack": "CMU 74_04 (High Whip Slash Kick)", "kind": "kick", "frac": (0.05, 0.95), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": -0.04},

    # Style D — Acrobat / Flip Striker
    {"name": "StyleD_Punch1", "source": os.path.join(BANDAI_D1_DIR, "dataset-1_punch_normal_001.bvh"), "pack": "Bandai punch_normal_001 (Dash Jab)", "kind": "punch", "frac": (0.05, 0.95), "lead_pre": 3, "follow": 11, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleD_Punch2", "source": os.path.join(ROKOKO_COMBAT_DIR, "ShadowBoxing_mixamo.fbx"), "pack": "Rokoko ShadowBoxing (Rapid Burst)", "kind": "punch", "frac": (0.12, 0.50), "lead_pre": 4, "follow": 11, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleD_Punch3", "source": os.path.join(CMU_DIR, "02_05.fbx"), "pack": "CMU 02_05 (Acrobat Punch Strike)", "kind": "punch", "frac": (0.10, 0.85), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleD_Kick1", "source": os.path.join(SFU_DIR, "0017_WushuKicks001.bvh"), "pack": "SFU 0017_WushuKicks (Axe Kick Seg)", "kind": "kick", "frac": (0.05, 0.45), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleD_Kick2", "source": os.path.join(SFU_DIR, "0007_Cartwheel001.bvh"), "pack": "SFU 0007_Cartwheel (Acro Flip Sweep)", "kind": "acro", "frac": (0.12, 0.72), "lead_pre": 4, "follow": 13, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleD_Kick3", "source": os.path.join(CMU_DIR, "87_01.fbx"), "pack": "CMU 87_01 (Jump Spin Kick)", "kind": "acro", "frac": (0.05, 0.95), "lead_pre": 4, "follow": 12, "root_lock": "lunge", "crouch_z": 0.0},

    # Style E — Titan / Heavy Bruiser
    {"name": "StyleE_Punch1", "source": os.path.join(BANDAI_D1_DIR, "dataset-1_punch_normal_002.bvh"), "pack": "Bandai punch_normal_002 (Heavy Cross)", "kind": "punch", "frac": (0.05, 0.95), "lead_pre": 4, "follow": 13, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleE_Punch2", "source": os.path.join(SFU_DIR, "0015_Kirikaeshi001.bvh"), "pack": "SFU 0015_Kirikaeshi (Overhead Crush)", "kind": "slash", "frac": (0.22, 0.62), "lead_pre": 4, "follow": 13, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleE_Punch3", "source": os.path.join(CMU_DIR, "143_23.fbx"), "pack": "CMU 143_23 (Heavy Fist Smash)", "kind": "punch", "frac": (0.15, 0.85), "lead_pre": 4, "follow": 13, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleE_Kick1", "source": os.path.join(SFU_DIR, "0005_Stomping001.bvh"), "pack": "SFU 0005_Stomping (Crushing Stomp)", "kind": "kick", "frac": (0.15, 0.42), "lead_pre": 4, "follow": 8, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleE_Kick2", "source": os.path.join(CMU_DIR, "135_04.fbx"), "pack": "CMU 135_04 (Front Thrust Kick)", "kind": "kick", "frac": (0.08, 0.78), "lead_pre": 4, "follow": 13, "root_lock": "lunge", "crouch_z": 0.0},
    {"name": "StyleE_Kick3", "source": os.path.join(CMU_DIR, "143_24.fbx"), "pack": "CMU 143_24 (Heavy Back Kick)", "kind": "kick", "frac": (0.12, 0.85), "lead_pre": 4, "follow": 13, "root_lock": "lunge", "crouch_z": 0.0},

    # 4 Distinct Power-Up / Special Attack Clips
    {"name": "PowerUp1_AuraRoar", "source": os.path.join(BANDAI_D2_DIR, "dataset-2_raise-up-both-hands_active_001.bvh"), "pack": "Bandai raise-up-both-hands_active", "kind": "powerup", "frac": (0.05, 0.90), "lead_pre": 4, "follow": 18, "root_lock": "inplace", "crouch_z": 0.0},
    {"name": "PowerUp2_BeamCharge", "source": os.path.join(SFU_DIR, "0015_BasicKendo001.bvh"), "pack": "SFU 0015_BasicKendo (Two-Hand Charge/Thrust)", "kind": "powerup", "frac": (0.45, 0.78), "lead_pre": 3, "max_pre": 10, "follow": 15, "root_lock": "inplace", "crouch_z": 0.0},
    {"name": "PowerUp3_MysticChannel", "source": os.path.join(BANDAI_D2_DIR, "dataset-2_raise-up-right-hand_active_001.bvh"), "pack": "Bandai raise-up-right-hand_active", "kind": "powerup", "frac": (0.05, 0.90), "lead_pre": 4, "follow": 18, "root_lock": "inplace", "crouch_z": 0.0},
    {"name": "PowerUp4_MeteorSlam", "source": os.path.join(CMU_DIR, "141_06.fbx"), "pack": "CMU 141_06 (Meteor Leap/Twist Slam)", "kind": "powerup", "frac": (0.08, 0.92), "lead_pre": 4, "follow": 15, "root_lock": "vertical_leap", "crouch_z": 0.0},

    # Utility clips
    {"name": "Combat_FightingIdle", "source": os.path.join(ROKOKO_COMBAT_DIR, "FightingIdle_mixamo.fbx"), "pack": "Rokoko FightingIdle", "kind": "idle", "frac": (0.15, 0.72), "lead_pre": 0, "follow": 36, "root_lock": "inplace", "crouch_z": 0.0},
]


def select_best_armature_action(src_arm, new_acts):
    """Pick the true skeletal animation action (skipping 2-frame leaf/camera stub layers)."""
    cur = src_arm.animation_data.action if src_arm.animation_data else None
    cands = list(new_acts) if new_acts else ([cur] if cur else [])
    if not cands:
        return None
    src_bone_names = {b.name for b in src_arm.data.bones}

    def score_action(act):
        fspan = max(0.0, act.frame_range[1] - act.frame_range[0])
        bone_hits = 0
        for _coll, fcs in rmf.iter_fcurves(act):
            for fc in fcs:
                m = re.search(r'pose\.bones\["([^"]+)"\]', fc.data_path)
                if m and m.group(1) in src_bone_names:
                    bone_hits += 1
        return (bone_hits * 100.0) + fspan

    return max(cands, key=score_action)


def map_source_bones_extended(src_arm, dst_arm):
    """Map source bones cleanly while guarding SFU BVH Spine->Spine1 chest hierarchy."""
    mapping = rmf.map_source_bones(src_arm, dst_arm)
    # SFU BVH uses Hips -> Spine -> Spine1 -> Neck (no Chest/Spine2). Reassign Spine1 -> Chest so torso twists!
    if "Chest" not in mapping and "Spine1" in mapping and not src_arm.data.bones.get("Chest"):
        mapping["Chest"] = mapping.pop("Spine1")
    return mapping


def detect_window_by_accel(src_arm, src_map, f_raw0, f_raw1, spec, src_fps):
    """Scan sub-window [frac0..frac1], locate limb peak, and trim start 3-5 30fps frames before acceleration."""
    span = max(1, f_raw1 - f_raw0)
    lo_frac, hi_frac = spec.get("frac", (0.0, 1.0))
    scan_f0 = f_raw0 + int(span * lo_frac)
    scan_f1 = max(scan_f0 + 4, f_raw0 + int(span * hi_frac))

    kind = spec.get("kind", "punch")
    if kind == "idle":
        stride = max(1, int(round(src_fps / 30.0)))
        end_fr = min(f_raw1, scan_f0 + 48 * stride)
        return scan_f0, end_fr, int((scan_f0 + end_fr) * 0.5), stride

    stride = max(1, int(round(src_fps / 30.0)))
    key_names = [src_map[k] for k in ("LeftHand", "RightHand", "LeftFoot", "RightFoot", "Chest") if k in src_map]
    src_arm.data.pose_position = "POSE"

    prev_pts = None
    samples = []
    # Measure positions relative to Chest so whole-body locomotion walk speed doesn't mask limb snap
    chest_key = src_map.get("Chest", src_map.get("Spine"))
    for fr in range(scan_f0, scan_f1 + 1, stride):
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        pts = {bn: (src_arm.matrix_world @ src_arm.pose.bones[bn].head).copy() for bn in key_names}
        chest_p = (src_arm.matrix_world @ src_arm.pose.bones[chest_key].head).copy() if chest_key else Vector((0, 0, 1))
        if prev_pts:
            def limb_speed(map_key):
                bn = src_map.get(map_key)
                if not bn:
                    return 0.0
                rel_cur = pts[bn] - chest_p
                rel_prv = prev_pts[bn] - prev_pts["_chest"]
                return (rel_cur - rel_prv).length * 30.0  # m/s in 30fps steps

            hand_sp = max(limb_speed("LeftHand"), limb_speed("RightHand"))
            foot_sp = max(limb_speed("LeftFoot"), limb_speed("RightFoot"))
            foot_lift = max(
                pts.get(src_map.get("LeftFoot", ""), Vector((0, 0, 0))).z,
                pts.get(src_map.get("RightFoot", ""), Vector((0, 0, 0))).z,
            )
            lunge_sp = (chest_p - prev_pts["_chest"]).length * 30.0
            if kind in ("kick", "acro"):
                score = foot_sp + foot_lift * 3.5 + (hand_sp * 0.25 if kind == "acro" else 0.0)
                drive = foot_sp + foot_lift * 1.8
            elif kind == "powerup":
                score = hand_sp * 0.8 + lunge_sp * 0.6 + foot_lift * 1.4
                drive = score
            else:
                score = hand_sp + lunge_sp * 0.35
                drive = hand_sp
            samples.append((fr, score, drive))
        prev_pts = dict(pts)
        prev_pts["_chest"] = chest_p

    if len(samples) < 4:
        return scan_f0, min(f_raw1, scan_f0 + 24 * stride), scan_f0 + 10 * stride, stride

    # Ignore first/last 2 samples inside sub-window so edge spikes don't distort peak
    core = samples[1:-1] if len(samples) > 5 else samples
    peak_idx = max(range(len(core)), key=lambda i: core[i][1])
    peak_fr = core[peak_idx][0]
    peak_drive = max(core[peak_idx][2], 0.5)

    # Walk backwards from peak to locate acceleration onset (>= 22% of peak relative speed)
    thresh = max(0.85, peak_drive * 0.22)
    accel_fr = peak_fr
    for i in range(peak_idx, -1, -1):
        if core[i][2] < thresh:
            accel_fr = core[min(peak_idx, i + 1)][0]
            break
        accel_fr = core[i][0]

    lead_pre = max(3, min(5, int(spec.get("lead_pre", 4)))) if kind != "idle" else 0
    follow = int(spec.get("follow", 12))
    f_start = max(f_raw0, accel_fr - lead_pre * stride)
    max_pre = 14 if kind != "powerup" else 20
    if ((peak_fr - f_start) // stride) > max_pre:
        f_start = max(f_raw0, peak_fr - max_pre * stride)

    # Locate true displacement extension peak starting from f_start within a crisp combat window
    check_end = min(f_raw1, peak_fr + (follow + 6) * stride)
    limb_keys = [src_map[k] for k in (("LeftHand", "RightHand") if kind in ("punch", "slash") else ("LeftFoot", "RightFoot") if kind in ("kick", "acro") else ("LeftHand", "RightHand", "LeftFoot", "RightFoot")) if k in src_map]
    bpy.context.scene.frame_set(f_start)
    bpy.context.view_layer.update()
    ch_bn = src_map.get("Chest", src_map.get("Hips"))
    ch0 = (src_arm.matrix_world @ src_arm.pose.bones[ch_bn].head).copy() if ch_bn else Vector((0, 0, 1))
    start_rel = {bn: ((src_arm.matrix_world @ src_arm.pose.bones[bn].head) - ch0).copy() for bn in limb_keys}
    disp_peak_fr = peak_fr
    best_disp = -1.0
    for fr in range(f_start, check_end + 1, stride):
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        ch_cur = (src_arm.matrix_world @ src_arm.pose.bones[ch_bn].head) if ch_bn else Vector((0, 0, 1))
        for bn in limb_keys:
            d = (((src_arm.matrix_world @ src_arm.pose.bones[bn].head) - ch_cur) - start_rel[bn]).length
            if d > best_disp:
                best_disp = d
                disp_peak_fr = fr

    anchor_peak = max(peak_fr, disp_peak_fr)
    default_max_pre = 12 if kind not in ("powerup", "acro") else 18
    max_disp_pre = int(spec.get("max_pre", default_max_pre))
    if ((anchor_peak - f_start) // stride) > max_disp_pre:
        f_start = max(f_raw0, anchor_peak - max_disp_pre * stride)
    pre_steps = max(4, (anchor_peak - f_start) // stride)
    needed_follow = follow if follow <= 9 else max(follow, int(math.ceil(pre_steps * 1.15)))
    f_end = min(f_raw1, anchor_peak + needed_follow * stride)
    min_frames_30 = 18 if kind != "powerup" else 26
    out_cnt = ((f_end - f_start) // stride) + 1
    if out_cnt < min_frames_30:
        f_end = min(f_raw1, f_end + (min_frames_30 - out_cnt) * stride)
    return f_start, f_end, anchor_peak, stride


def retarget_spec_onto_armature(dst_arm, spec, idle_ref=None):
    """Retarget a single source FBX/BVH spec onto dst_arm at canonical 30 FPS with orientation + root locks."""
    clip_name = spec["name"]
    anim_path = spec["source"]
    ext = os.path.splitext(anim_path)[1].lower()
    if not os.path.isfile(anim_path):
        print(f"  SKIP (missing file): {clip_name} <- {anim_path}")
        return None

    bpy.context.scene.render.fps = 30
    bpy.context.scene.render.fps_base = 1.0

    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)

    if ext == ".bvh":
        bpy.ops.import_anim.bvh(filepath=anim_path, global_scale=0.01, use_fps_scale=True, update_scene_fps=False)
        src_fps = 30.0
    else:
        bpy.ops.import_scene.fbx(filepath=anim_path)
        src_fps = bpy.context.scene.render.fps / max(1e-3, bpy.context.scene.render.fps_base)

    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    new_acts = [a for a in bpy.data.actions if a not in before_acts]
    src_arm = next((o for o in new_objs if o.type == "ARMATURE"), None)
    if not src_arm:
        for o in new_objs:
            bpy.data.objects.remove(o, do_unlink=True)
        print(f"  SKIP (no armature): {clip_name} <- {anim_path}")
        return None

    src_act = select_best_armature_action(src_arm, new_acts)
    if not src_act:
        for o in new_objs:
            bpy.data.objects.remove(o, do_unlink=True)
        print(f"  SKIP (no action): {clip_name} <- {anim_path}")
        return None

    src_arm.animation_data_create()
    src_arm.animation_data.action = src_act
    if hasattr(src_act, "slots") and src_act.slots:
        src_arm.animation_data.action_slot = src_act.slots[0]

    src_map = map_source_bones_extended(src_arm, dst_arm)
    if "Hips" not in src_map or "LeftUpperArm" not in src_map or "LeftFoot" not in src_map:
        print(f"  SKIP (insufficient bone map {list(src_map.keys())}): {clip_name}")
        for o in new_objs:
            bpy.data.objects.remove(o, do_unlink=True)
        return None
    src_map_inv = {v: k for k, v in src_map.items()}

    f_raw0, f_raw1 = int(round(src_act.frame_range[0])), int(round(src_act.frame_range[1]))
    f_start, f_end, peak_abs, stride = detect_window_by_accel(src_arm, src_map, f_raw0, f_raw1, spec, src_fps)

    # Clear dst_arm to exact REST
    dst_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dst_rest_world = {b.name: (dst_arm.matrix_world @ b.matrix_local).to_3x3().normalized() for b in dst_arm.data.bones}
    dst_rest_dir = {
        b.name: ((dst_arm.matrix_world @ b.tail_local) - (dst_arm.matrix_world @ b.head_local)).normalized()
        for b in dst_arm.data.bones
    }
    dst_hips_pos = (dst_arm.matrix_world @ dst_arm.data.bones["Hips"].head_local).copy()
    dst_hips_z = dst_hips_pos.z

    # Decide upright REST vs POSE reference
    src_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    s_head_r = (src_arm.matrix_world @ src_arm.data.bones[src_map["Head"]].head_local).z
    s_hips_r = (src_arm.matrix_world @ src_arm.data.bones[src_map["Hips"]].head_local).z
    s_foot_r = (src_arm.matrix_world @ src_arm.data.bones[src_map["LeftFoot"]].head_local).z
    use_rest_as_ref = (s_head_r > s_hips_r + 0.30) and (s_foot_r < s_hips_r - 0.50)

    def get_head_w(bn, pose_override=False):
        if use_rest_as_ref and not pose_override:
            return (src_arm.matrix_world @ src_arm.data.bones[bn].head_local).copy()
        return (src_arm.matrix_world @ src_arm.pose.bones[bn].head).copy()

    def get_mat_w(bn, pose_override=False):
        if use_rest_as_ref and not pose_override:
            return (src_arm.matrix_world @ src_arm.data.bones[bn].matrix_local).to_3x3().normalized()
        return (src_arm.matrix_world @ src_arm.pose.bones[bn].matrix).to_3x3().normalized()

    # Align source actor facing forward (-Y in Blender -> +Z in Three.js) AT f_start!
    src_arm.data.pose_position = "POSE"
    bpy.context.scene.frame_set(f_start)
    bpy.context.view_layer.update()
    lua_p = get_head_w(src_map.get("LeftUpperLeg", src_map["LeftUpperArm"]), pose_override=True)
    rua_p = get_head_w(src_map.get("RightUpperLeg", src_map["RightUpperArm"]), pose_override=True)
    lr_vec = Vector((lua_p.x - rua_p.x, lua_p.y - rua_p.y, 0.0))
    if lr_vec.length > 0.03:
        fwd_src = lr_vec.normalized().cross(Vector((0.0, 0.0, 1.0))).normalized()
        yaw_fix = fwd_src.rotation_difference(Vector((0.0, -1.0, 0.0)))
        orig_q = src_arm.matrix_world.to_3x3().normalized().to_quaternion()
        src_arm.rotation_mode = "QUATERNION"
        src_arm.rotation_quaternion = yaw_fix @ orig_q
        bpy.context.view_layer.update()

    # Scale source to dst Hips height using reference REST/start-stance height
    src_arm.data.pose_position = "REST" if use_rest_as_ref else "POSE"
    if not use_rest_as_ref:
        bpy.context.scene.frame_set(f_start)
    bpy.context.view_layer.update()

    src_hips_w = get_head_w(src_map["Hips"])
    src_foot_w = min(get_head_w(src_map["LeftFoot"]).z, get_head_w(src_map["RightFoot"]).z)
    src_hips_h = max(0.30, src_hips_w.z - max(0.0, src_foot_w - 0.07))
    hip_scale = dst_hips_z / src_hips_h
    src_arm.scale = (src_arm.scale.x * hip_scale, src_arm.scale.y * hip_scale, src_arm.scale.z * hip_scale)
    bpy.context.view_layer.update()

    # Re-center Hips horizontally at f_start (in Pose) to (dst_hips_pos.x, dst_hips_pos.y) & align floor Z
    src_arm.data.pose_position = "POSE"
    bpy.context.scene.frame_set(f_start)
    bpy.context.view_layer.update()
    hips_start_w = get_head_w(src_map["Hips"], pose_override=True)
    min_foot_start_z = min(
        get_head_w(src_map["LeftFoot"], pose_override=True).z,
        get_head_w(src_map["RightFoot"], pose_override=True).z,
    )
    target_floor_off = 0.075 - min_foot_start_z
    src_arm.location += Vector((
        dst_hips_pos.x - hips_start_w.x,
        dst_hips_pos.y - hips_start_w.y,
        target_floor_off,
    ))
    bpy.context.view_layer.update()

    # Build Helper_{D} bones relative to f_ref (REST for T-pose Mixamo/CMU/SFU rigs, f_start for BVH)
    f_ref = f_start
    src_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    src_rest_world = {b.name: (src_arm.matrix_world @ b.matrix_local).to_3x3().normalized() for b in src_arm.data.bones}

    src_arm.data.pose_position = "REST" if use_rest_as_ref else "POSE"
    if not use_rest_as_ref:
        bpy.context.scene.frame_set(f_ref)
    bpy.context.view_layer.update()

    lsh_p = get_head_w(src_map.get("LeftUpperArm", src_map["LeftUpperLeg"]))
    rsh_p = get_head_w(src_map.get("RightUpperArm", src_map["RightUpperLeg"]))
    torso_lr = (lsh_p - rsh_p).normalized() if (lsh_p - rsh_p).length > 0.05 else Vector((1.0, 0.0, 0.0))
    pelvis_lr = (get_head_w(src_map["LeftUpperLeg"]) - get_head_w(src_map["RightUpperLeg"])).normalized()
    src_arm_rot_inv = src_arm.matrix_world.to_3x3().normalized().inverted()

    M_helper_rest_world = {}
    for dst_name, src_name in src_map.items():
        pb_s = src_arm.pose.bones[src_name]
        m_s_ref = get_mat_w(src_name)
        ray_s = rmf.find_anatomical_ray(src_arm, pb_s, use_rest_as_ref, src_map_inv)
        if ray_s and ray_s.length > 1e-4:
            q_swing = dst_rest_dir[dst_name].rotation_difference(ray_s)
            m_d_ref = q_swing.to_matrix() @ dst_rest_world[dst_name]
        else:
            m_d_ref = dst_rest_world[dst_name].copy()

        if dst_name in ("Hips", "Spine", "Spine1", "Chest", "Neck", "Head"):
            lr_goal = pelvis_lr if dst_name == "Hips" else torso_lr
            y_ax = (m_d_ref @ Vector((0, 1, 0))).normalized()
            x_cur = (m_d_ref @ Vector((1, 0, 0))).normalized()
            x_perp = x_cur - y_ax * x_cur.dot(y_ax)
            g_perp = lr_goal - y_ax * lr_goal.dot(y_ax)
            if x_perp.length > 0.1 and g_perp.length > 0.1:
                q_tw = x_perp.normalized().rotation_difference(g_perp.normalized())
                m_d_ref = q_tw.to_matrix() @ m_d_ref

        if ray_s is None and dst_name in ("LeftToes", "RightToes"):
            m_d_ref = dst_rest_world[dst_name].copy()

        q_off = m_s_ref.inverted() @ m_d_ref
        M_helper_rest_world[dst_name] = (src_name, src_rest_world[src_name] @ q_off)

    bpy.ops.object.select_all(action="DESELECT")
    src_arm.select_set(True)
    bpy.context.view_layer.objects.active = src_arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb_s = src_arm.data.edit_bones
    for dst_name, (src_name, m_hw) in M_helper_rest_world.items():
        par_eb = eb_s[src_name]
        hb = eb_s.new(f"Helper_{dst_name}")
        hb.use_deform = False
        hb.parent = par_eb
        m_local = src_arm_rot_inv @ m_hw
        y_loc = (m_local @ Vector((0, 1, 0))).normalized()
        z_loc = (m_local @ Vector((0, 0, 1))).normalized()
        hb.head = par_eb.head.copy()
        hb.tail = hb.head + y_loc * max(0.05, par_eb.length * 0.5)
        hb.align_roll(z_loc)
    bpy.ops.object.mode_set(mode="OBJECT")

    src_arm.data.pose_position = "POSE"
    dst_arm.data.pose_position = "POSE"
    dst_arm.animation_data_create()
    for pb in dst_arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
        pb.location = Vector((0, 0, 0))
        pb.scale = Vector((1, 1, 1))
        for c in list(pb.constraints):
            pb.constraints.remove(c)

    for dst_name, src_name in src_map.items():
        pb_d = dst_arm.pose.bones[dst_name]
        c_rot = pb_d.constraints.new("COPY_ROTATION")
        c_rot.target = src_arm
        c_rot.subtarget = f"Helper_{dst_name}"
        c_rot.target_space = "WORLD"
        c_rot.owner_space = "WORLD"
        c_rot.mix_mode = "REPLACE"
        if dst_name == "Hips":
            c_loc = pb_d.constraints.new("COPY_LOCATION")
            c_loc.target = src_arm
            c_loc.subtarget = src_name
            c_loc.target_space = "WORLD"
            c_loc.owner_space = "WORLD"

    if "Spine1" not in src_map and dst_arm.pose.bones.get("Spine1") and "Chest" in src_map:
        pb_s1 = dst_arm.pose.bones["Spine1"]
        c_s1 = pb_s1.constraints.new("COPY_ROTATION")
        c_s1.target = src_arm
        c_s1.subtarget = "Helper_Chest"
        c_s1.target_space = "WORLD"
        c_s1.owner_space = "WORLD"
        c_s1.influence = 0.45

    if bpy.data.actions.get(clip_name):
        bpy.data.actions.remove(bpy.data.actions[clip_name])
    act = bpy.data.actions.new(clip_name)
    act.use_fake_user = True
    dst_arm.animation_data.action = act

    bpy.ops.object.select_all(action="DESELECT")
    dst_arm.select_set(True)
    bpy.context.view_layer.objects.active = dst_arm
    bpy.ops.nla.bake(
        frame_start=f_start,
        frame_end=f_end,
        step=stride,
        only_selected=False,
        visual_keying=True,
        clear_constraints=True,
        use_current_action=True,
        bake_types={"POSE"},
    )

    # Compact resampled keyframes sequentially onto 1..N at 30fps!
    f_baked_len = ((f_end - f_start) // stride) + 1
    for _coll, fcs in rmf.iter_fcurves(act):
        for fc in fcs:
            for kp in fc.keyframe_points:
                new_x = 1.0 + ((kp.co.x - f_start) / stride)
                dx = new_x - kp.co.x
                kp.co.x = new_x
                kp.handle_left.x += dx
                kp.handle_right.x += dx

    rmf.strip_illegal_fcurves(act, keep_root_bone="Hips")

    # Clamp Hips root drift & optional feral crouch offset across 1..N while keeping floor contact clean
    hips_pb = dst_arm.pose.bones["Hips"]
    inv_hips = hips_pb.bone.matrix_local.to_3x3().inverted()
    arm_world_inv = dst_arm.matrix_world.inverted()
    rest_head_w = (dst_arm.matrix_world @ hips_pb.bone.head_local).copy()
    lock_mode = spec.get("root_lock", "lunge")
    crouch_z = float(spec.get("crouch_z", 0.0))

    dst_arm.animation_data.action = act
    bpy.context.view_layer.objects.active = dst_arm
    bpy.ops.object.mode_set(mode="POSE")
    for fr in range(1, f_baked_len + 1):
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        cur_w = (dst_arm.matrix_world @ hips_pb.matrix.translation).copy()
        dx = cur_w.x - rest_head_w.x
        dy = cur_w.y - rest_head_w.y
        dz = (cur_w.z - rest_head_w.z) + crouch_z

        if lock_mode == "inplace":
            dx, dy = 0.0, 0.0
        elif lock_mode == "vertical_leap":
            dx = max(-0.25, min(0.25, dx))
            dy = max(-0.25, min(0.25, dy))
            dz = max(-0.20, min(1.35, dz))
        else:
            dx = max(-0.35, min(0.35, dx))
            dy = max(-0.55, min(0.20, dy))
            dz = max(-0.22, min(0.65, dz))

        # Keep lowest foot from sinking underground (< -0.04m)
        min_fz = min(
            (dst_arm.matrix_world @ dst_arm.pose.bones["LeftFoot"].head).z,
            (dst_arm.matrix_world @ dst_arm.pose.bones["RightFoot"].head).z,
        )
        if min_fz < 0.05:
            dz += (0.05 - min_fz)

        hips_pb.location = inv_hips @ (arm_world_inv.to_3x3() @ Vector((dx, dy, dz)))
        hips_pb.keyframe_insert(data_path="location", frame=fr)
    bpy.ops.object.mode_set(mode="OBJECT")

    # If starting far from FightingIdle OR ending extended/late peak, add crisp 3f ease-in and smooth guard recovery!
    if spec.get("kind") != "idle":
        tmp_stats = measure_baked_clip(dst_arm, act, f_baked_len, spec.get("kind", "punch"), idle_ref=idle_ref)
        dst_arm.animation_data.action = act
        if hasattr(act, "slots") and act.slots:
            dst_arm.animation_data.action_slot = act.slots[0]

        # Prepend 3 eased guard-in frames if initial pose differs sharply from FightingIdle
        need_lead_ease = idle_ref is not None and (
            tmp_stats.get("idleStartDelta", 0.0) > 0.45 * max(0.25, tmp_stats.get("idleMaxDelta", 0.5))
            or tmp_stats.get("idlePeakNorm", 0.5) < 0.24
        )
        if need_lead_ease:
            shift_f = 4
            for _coll, fcs in rmf.iter_fcurves(act):
                for fc in fcs:
                    for kp in fc.keyframe_points:
                        kp.co.x += shift_f
                        kp.handle_left.x += shift_f
                        kp.handle_right.x += shift_f
            bpy.context.scene.frame_set(1 + shift_f)
            bpy.context.view_layer.update()
            f1_q = {pb.name: pb.rotation_quaternion.copy() for pb in dst_arm.pose.bones}
            f1_loc = dst_arm.pose.bones["Hips"].location.copy()
            bpy.context.view_layer.objects.active = dst_arm
            bpy.ops.object.mode_set(mode="POSE")
            for k in range(shift_f):
                u = k / float(shift_f)
                s = u * u * (3.0 - 2.0 * u)
                fr = 1 + k
                for pb in dst_arm.pose.bones:
                    q_idle = idle_ref["quats"].get(pb.name, f1_q[pb.name])
                    pb.rotation_quaternion = q_idle.slerp(f1_q[pb.name], s)
                    pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)
                    if pb.name == "Hips":
                        l_idle = idle_ref["hips_loc"]
                        pb.location = l_idle.lerp(f1_loc, s)
                        pb.keyframe_insert(data_path="location", frame=fr)
            bpy.ops.object.mode_set(mode="OBJECT")
            f_baked_len += shift_f
            tmp_stats = measure_baked_clip(dst_arm, act, f_baked_len, spec.get("kind", "punch"), idle_ref=idle_ref)

        # Synthesize smooth follow-through return to guard if end stays extended or peak sits past 50%
        end_stays_out = tmp_stats.get("endDeltaRatio", 0.0) > 0.62 or tmp_stats.get("idleEndDeltaRatio", 0.0) > 0.68
        if tmp_stats["peakNorm"] > 0.50 or tmp_stats.get("idlePeakNorm", 0.0) > 0.54 or end_stays_out:
            peak_f = max(4, tmp_stats["peakFrame"], tmp_stats.get("idlePeakFrame", 4))
            target_total = max(f_baked_len + 8, int(round(peak_f / 0.43)))
            add_frames = max(8, min(26, target_total - f_baked_len))
            dst_arm.animation_data.action = act
            if hasattr(act, "slots") and act.slots:
                dst_arm.animation_data.action_slot = act.slots[0]
            bpy.context.scene.frame_set(1)
            bpy.context.view_layer.update()
            guard_quats = dict(idle_ref["quats"]) if idle_ref else {pb.name: pb.rotation_quaternion.copy() for pb in dst_arm.pose.bones}
            guard_hips_loc = idle_ref["hips_loc"].copy() if idle_ref else dst_arm.pose.bones["Hips"].location.copy()
            bpy.context.scene.frame_set(f_baked_len)
            bpy.context.view_layer.update()
            end_quats = {pb.name: pb.rotation_quaternion.copy() for pb in dst_arm.pose.bones}
            end_hips_loc = dst_arm.pose.bones["Hips"].location.copy()
            bpy.context.view_layer.objects.active = dst_arm
            bpy.ops.object.mode_set(mode="POSE")
            for k in range(1, add_frames + 1):
                u = k / float(add_frames)
                s = u * u * (3.0 - 2.0 * u)
                fr = f_baked_len + k
                for pb in dst_arm.pose.bones:
                    q_tgt = guard_quats.get(pb.name, end_quats[pb.name])
                    pb.rotation_quaternion = end_quats[pb.name].slerp(q_tgt, s)
                    pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)
                    if pb.name == "Hips":
                        pb.location = end_hips_loc.lerp(guard_hips_loc, s)
                        pb.keyframe_insert(data_path="location", frame=fr)
            bpy.ops.object.mode_set(mode="OBJECT")
            f_baked_len += add_frames

    # Remove imported source rig/actions cleanly
    for o in new_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    for a in new_acts:
        if a.name in bpy.data.actions and a != act:
            bpy.data.actions.remove(a, do_unlink=True)

    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    return act, f_baked_len


def measure_baked_clip(dst_arm, act, length: int, kind: str, idle_ref=None):
    """Evaluate retargeted clip directly on the 52-bone rig to record limb travel, peak time, & animated bones."""
    dst_arm.animation_data.action = act
    if hasattr(act, "slots") and act.slots:
        dst_arm.animation_data.action_slot = act.slots[0]

    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()

    limbs = ["LeftHand", "RightHand"] if kind in ("punch", "slash") else ["LeftFoot", "RightFoot"] if kind in ("kick", "acro") else ["LeftHand", "RightHand", "LeftFoot", "RightFoot"]
    start_pos = {bn: (dst_arm.matrix_world @ dst_arm.pose.bones[bn].head).copy() for bn in limbs if bn in dst_arm.pose.bones}
    idle_limbs = (idle_ref or {}).get("limbs") or start_pos
    f1_quats = {pb.name: pb.matrix_basis.to_quaternion().copy() for pb in dst_arm.pose.bones}

    max_delta = 0.0
    end_delta = 0.0
    lead_bone = limbs[0]
    peak_fr = max(1, int(length * 0.45))

    idle_max_delta = 0.0
    idle_start_delta = max(((start_pos[bn] - idle_limbs[bn]).length for bn in limbs if bn in start_pos and bn in idle_limbs), default=0.0)
    idle_end_delta = 0.0
    idle_peak_fr = peak_fr
    bone_max_ang = {pb.name: 0.0 for pb in dst_arm.pose.bones}

    for fr in range(1, length + 1):
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        step_d = 0.0
        step_id = 0.0
        for bn in limbs:
            if bn not in dst_arm.pose.bones:
                continue
            p = dst_arm.matrix_world @ dst_arm.pose.bones[bn].head
            d = (p - start_pos[bn]).length
            if d > step_d:
                step_d = d
            if d > max_delta:
                max_delta = d
                lead_bone = bn
                peak_fr = fr
            if bn in idle_limbs:
                id_d = (p - idle_limbs[bn]).length
                if id_d > step_id:
                    step_id = id_d
                if id_d > idle_max_delta:
                    idle_max_delta = id_d
                    idle_peak_fr = fr
        if fr == length:
            end_delta = step_d
            idle_end_delta = step_id
        for pb in dst_arm.pose.bones:
            ang = math.degrees(pb.matrix_basis.to_quaternion().rotation_difference(f1_quats[pb.name]).angle)
            if ang > bone_max_ang[pb.name]:
                bone_max_ang[pb.name] = ang

    anim_bones = sum(1 for ang in bone_max_ang.values() if ang > 3.0)
    duration = round(max(1, length - 1) / 30.0, 4)
    peak_time = round((peak_fr - 1) / 30.0, 4)
    peak_norm = round(peak_time / max(1e-4, duration), 4)
    idle_peak_norm = round(((idle_peak_fr - 1) / 30.0) / max(1e-4, duration), 4)
    return {
        "frames": int(length),
        "fps": 30,
        "duration": duration,
        "peakFrame": int(peak_fr),
        "peakTime": peak_time,
        "peakNorm": peak_norm,
        "trimStart": 0.0,
        "trimEnd": duration,
        "maxDelta": round(max_delta, 4),
        "leadBone": lead_bone,
        "animatedBones": int(anim_bones),
        "endDeltaRatio": round(end_delta / max(1e-4, max_delta), 4),
        "idleStartDelta": round(idle_start_delta, 4),
        "idleMaxDelta": round(idle_max_delta, 4),
        "idlePeakFrame": int(idle_peak_fr),
        "idlePeakNorm": idle_peak_norm,
        "idleEndDeltaRatio": round(idle_end_delta / max(1e-4, idle_max_delta), 4),
    }


def append_drop_folder_specs(specs):
    """Discover any user-dropped .fbx/.bvh files under blender/anims_raw_drop/ automatically."""
    if not os.path.isdir(DROP_DIR):
        return specs
    out = list(specs)
    seen = {s["name"] for s in out}
    for root, _dirs, files in os.walk(DROP_DIR):
        for fn in sorted(files):
            if fn.startswith("._"):
                continue
            ext = os.path.splitext(fn)[1].lower()
            if ext not in (".fbx", ".bvh"):
                continue
            stem = re.sub(r"[^A-Za-z0-9_]+", "_", os.path.splitext(fn)[0]).strip("_")
            cname = f"Drop_{stem}"
            if cname in seen:
                continue
            seen.add(cname)
            low = stem.lower()
            kind = "kick" if "kick" in low else "powerup" if any(t in low for t in ("roar", "power", "beam", "cast", "slam")) else "punch"
            out.append({
                "name": cname,
                "source": os.path.join(root, fn),
                "pack": f"DropFolder: {fn}",
                "kind": kind,
                "frac": (0.05, 0.95),
                "lead_pre": 4,
                "follow": 13,
                "root_lock": "lunge",
                "crouch_z": 0.0,
            })
    return out


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(DROP_DIR, exist_ok=True)

    bpy.ops.wm.open_mainfile(filepath=MASTER_BLEND)
    dst_arm = rmf.find_target_armature()
    dst_arm.data.pose_position = "REST"

    # Keep only canonical Gojo_Armature (zero mesh/material/texture bloat!) & clear master actions
    for o in list(bpy.data.objects):
        if o != dst_arm:
            bpy.data.objects.remove(o, do_unlink=True)
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    specs = append_drop_folder_specs(STAGING_SPECS)
    # Process idle clip first so every strike clip captures a true FightingIdle reference pose
    specs = sorted(specs, key=lambda s: 0 if s.get("kind") == "idle" else 1)
    manifest = {"fps": 30, "skeletonBones": len(dst_arm.data.bones), "clips": {}}
    idle_ref = None

    print(f"\n=== Batch Retargeting Staging Library ({len(specs)} specs -> {OUT_GLB}) ===")
    for sp in specs:
        res = retarget_spec_onto_armature(dst_arm, sp, idle_ref=idle_ref)
        if not res:
            continue
        act, flen = res
        stats = measure_baked_clip(dst_arm, act, flen, sp["kind"], idle_ref=idle_ref)
        if sp.get("kind") == "idle" and idle_ref is None:
            dst_arm.animation_data.action = act
            if hasattr(act, "slots") and act.slots:
                dst_arm.animation_data.action_slot = act.slots[0]
            bpy.context.scene.frame_set(1)
            bpy.context.view_layer.update()
            idle_ref = {
                "quats": {pb.name: pb.rotation_quaternion.copy() for pb in dst_arm.pose.bones},
                "hips_loc": dst_arm.pose.bones["Hips"].location.copy(),
                "limbs": {
                    bn: (dst_arm.matrix_world @ dst_arm.pose.bones[bn].head).copy()
                    for bn in ("LeftHand", "RightHand", "LeftFoot", "RightFoot")
                    if bn in dst_arm.pose.bones
                },
            }
        stats["source"] = sp["pack"]
        stats["kind"] = sp["kind"]
        manifest["clips"][sp["name"]] = stats
        print(
            f"  + {sp['name']:22s} {stats['frames']:2d}f ({stats['duration']:.2f}s) | "
            f"peak={stats['peakTime']:.2f}s ({stats['peakNorm']*100:4.0f}%, vsIdle={stats['idlePeakNorm']*100:4.0f}%) | "
            f"maxDelta={stats['maxDelta']:.2f}m ({stats['leadBone']:9s}) | "
            f"bones>3deg={stats['animatedBones']:2d} | {sp['pack']}"
        )

    bpy.context.scene.render.fps = 30
    bpy.context.scene.render.fps_base = 1.0

    dst_arm.animation_data_create()
    while dst_arm.animation_data.nla_tracks:
        dst_arm.animation_data.nla_tracks.remove(dst_arm.animation_data.nla_tracks[0])
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        act.use_fake_user = True
        tr = dst_arm.animation_data.nla_tracks.new()
        tr.name = act.name
        tr.strips.new(act.name, 1, act)

    if bpy.data.actions.get("Combat_FightingIdle"):
        dst_arm.animation_data.action = bpy.data.actions["Combat_FightingIdle"]
    bpy.context.scene.render.fps = 30
    bpy.context.scene.render.fps_base = 1.0
    bpy.context.scene.frame_set(1)
    bpy.context.view_layer.update()
    bpy.ops.outliner.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)

    bpy.ops.object.select_all(action="DESELECT")
    dst_arm.select_set(True)
    bpy.context.view_layer.objects.active = dst_arm
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_animations=True,
        export_nla_strips=True,
        export_current_frame=False,
    )
    with open(OUT_MANIFEST, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(f"\n  EXPORTED STAGING GLB: {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes, clips={len(manifest['clips'])})")
    print(f"  EXPORTED MANIFEST   : {OUT_MANIFEST}")


if __name__ == "__main__":
    main()
