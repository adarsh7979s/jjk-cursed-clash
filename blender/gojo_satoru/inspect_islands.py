import json
import os
import sys
import traceback
import bpy
import bmesh
from mathutils import Vector

BASE_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98"


def island_report(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bm.verts.ensure_lookup_table()
    uv_layer = bm.loops.layers.uv.active

    # Connected components via shared vertices
    visited = set()
    comps = []
    for f in bm.faces:
        if f.index in visited:
            continue
        stack = [f]
        comp = []
        visited.add(f.index)
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for v in cur.verts:
                for nf in v.link_faces:
                    if nf.index not in visited:
                        visited.add(nf.index)
                        stack.append(nf)
        comps.append(comp)

    print(f"=== OBJECT {obj.name}: {len(comps)} connected mesh components ===")
    for idx, comp in enumerate(sorted(comps, key=len, reverse=True)):
        pts = [obj.matrix_world @ v.co for f in comp for v in f.verts]
        mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        if uv_layer:
            uvs = [l[uv_layer].uv for f in comp for l in f.loops]
            umn = (round(min(u.x for u in uvs), 3), round(min(u.y for u in uvs), 3))
            umx = (round(max(u.x for u in uvs), 3), round(max(u.y for u in uvs), 3))
        else:
            umn = umx = None
        if len(comp) >= 15 or idx < 15:
            print(
                f"  comp[{idx:02d}] faces={len(comp):4d} "
                f"world_x=[{mn.x:.3f},{mx.x:.3f}] y=[{mn.y:.3f},{mx.y:.3f}] z=[{mn.z:.3f},{mx.z:.3f}] "
                f"uv=[{umn}..{umx}]"
            )
    bm.free()


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(BASE_DIR, "gojo.blend"))
    with bpy.data.libraries.load(os.path.join(BASE_DIR, "hair02_lib.blend"), link=False) as (df, dt):
        dt.objects = ["zeweier_Skin02_high_hair02"]
    for o in dt.objects:
        bpy.context.scene.collection.objects.link(o)

    for nm in [
        "zeweier_Skin02_high_body001",
        "zeweier_Skin02_high_face001",
        "zeweier_Skin02_high_hand",
        "zeweier_Skin02_high_hair01",
        "zeweier_Skin02_high_hair02",
        "zeweier_Skin02_high_yanzhao",
    ]:
        obj = bpy.data.objects.get(nm)
        if obj:
            island_report(obj)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
