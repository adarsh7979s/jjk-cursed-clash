import os
import sys
import traceback
import json
import bpy
import bmesh
from mathutils import Vector

BASE_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98"


def inspect_face_and_eyes():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(BASE_DIR, "gojo.blend"))
    face = bpy.data.objects["zeweier_Skin02_high_face001"]
    bm = bmesh.new()
    bm.from_mesh(face.data)
    bm.faces.ensure_lookup_table()
    uv_layer = bm.loops.layers.uv.active

    # Connected components
    visited = set()
    comps = []
    for f in bm.faces:
        if f.index in visited:
            continue
        st = [f]
        c = []
        visited.add(f.index)
        while st:
            cur = st.pop()
            c.append(cur)
            for v in cur.verts:
                for nf in v.link_faces:
                    if nf.index not in visited:
                        visited.add(nf.index)
                        st.append(nf)
        comps.append(c)

    print(f"=== face001 ALL {len(comps)} COMPONENTS (sorted by size) ===")
    for i, c in enumerate(sorted(comps, key=len, reverse=True)):
        pts = [v.co for f in c for v in f.verts]
        uvs = [l[uv_layer].uv for f in c for l in f.loops]
        xs = [p.x for p in pts]
        ys = [p.y for p in pts]
        zs = [p.z for p in pts]
        us = [u.x for u in uvs]
        vs = [u.y for u in uvs]
        # Compute iris disk center if eyeball
        print(
            f"  comp[{i:02d}] f={len(c):3d} x=[{min(xs):.3f},{max(xs):.3f}] y=[{min(ys):.3f},{max(ys):.3f}] "
            f"z=[{min(zs):.3f},{max(zs):.3f}] uv=[({min(us):.3f},{min(vs):.3f})..({max(us):.3f},{max(vs):.3f})]"
        )

    # Check exact UV of eyeballs (comp with uv around 0.07..0.19, 0.87..0.99)
    for i, c in enumerate(sorted(comps, key=len, reverse=True)):
        uvs = [l[uv_layer].uv for f in c for l in f.loops]
        if any(0.08 < u.x < 0.18 and 0.90 < u.y < 0.96 for u in uvs) and len(c) > 100:
            # Find UV of center-most point of eye mesh
            avg_x = sum(v.co.x for f in c for v in f.verts) / (len(c) * 3)
            best_v = min((v for f in c for v in f.verts), key=lambda v: v.co.y)
            # Find UV at best_v
            best_uvs = [l[uv_layer].uv for l in best_v.link_loops if l.face in c]
            print(f"  EYEBALL comp[{i}] frontmost vertex={tuple(round(x,4) for x in best_v.co)} UV={[tuple(round(u,4) for u in bu) for bu in best_uvs]}")
    bm.free()

    # Check city_idle.fbx bone rest positions vs gojo.blend scale
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(BASE_DIR, "city_idle.fbx"))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    print("=== city_idle.fbx BONE WORLD POSITIONS (armature.matrix_world @ bone.head_local) ===")
    important = [
        "Bip001", "Bip001 Pelvis", "Bip001 Spine", "Bip001 Spine1", "Bip001 Spine2",
        "Bip001 Neck", "Bip001 Head",
        "Bip001 L Clavicle", "Bip001 L UpperArm", "Bip001 L Forearm", "Bip001 L Hand",
        "Bip001 L Finger0", "Bip001 L Finger01", "Bip001 L Finger02",
        "Bip001 L Finger1", "Bip001 L Finger11", "Bip001 L Finger12",
        "Bip001 L Finger2", "Bip001 L Finger21", "Bip001 L Finger22",
        "Bip001 L Finger3", "Bip001 L Finger31", "Bip001 L Finger32",
        "Bip001 L Finger4", "Bip001 L Finger41", "Bip001 L Finger42",
        "Bip001 L Thigh", "Bip001 L Calf", "Bip001 L Foot", "Bip001 L Toe0",
        "Bip001 R Clavicle", "Bip001 R UpperArm", "Bip001 R Forearm", "Bip001 R Hand",
        "Bip001 R Thigh", "Bip001 R Calf", "Bip001 R Foot", "Bip001 R Toe0",
    ]
    for bname in important:
        b = arm.data.bones.get(bname)
        if b:
            h = arm.matrix_world @ b.head_local
            t = arm.matrix_world @ b.tail_local
            # Multiply by 100 to compare directly in meter units (since arm.scale=0.01)
            print(f"  {bname:22s}: head=({h.x*100:.4f}, {h.y*100:.4f}, {h.z*100:.4f}) tail=({t.x*100:.4f}, {t.y*100:.4f}, {t.z*100:.4f})")


if __name__ == "__main__":
    try:
        inspect_face_and_eyes()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
