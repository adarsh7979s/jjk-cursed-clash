import os
import sys
import traceback
import bpy
import bmesh
from mathutils import Vector

BASE_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98"


def check_weights_and_details():
    # Check vertex counts match between gojo.blend and city_idle.fbx
    bpy.ops.wm.open_mainfile(filepath=os.path.join(BASE_DIR, "gojo.blend"))
    blend_verts = {o.name: len(o.data.vertices) for o in bpy.data.objects if o.type == "MESH"}
    blend_vgroups = {o.name: [g.name for g in o.vertex_groups] for o in bpy.data.objects if o.type == "MESH"}
    print("gojo.blend verts:", blend_verts)
    print("gojo.blend vgroups count:", {k: len(v) for k, v in blend_vgroups.items()})

    # Check body collar placket coordinates around z=1.45..1.55 front (min y)
    body = bpy.data.objects["zeweier_Skin02_high_body001"]
    collar_front = [v.co for v in body.data.vertices if v.co.z > 1.46 and v.co.y < -0.02 and abs(v.co.x) < 0.05]
    if collar_front:
        print(
            "Collar front sample z=[%.4f..%.4f] y=[%.4f..%.4f]"
            % (min(p.z for p in collar_front), max(p.z for p in collar_front), min(p.y for p in collar_front), max(p.y for p in collar_front))
        )
        # Find exact point around x=-0.022 (wearer's right) or x=+0.022 (wearer's left), z=1.50
        for tx in [-0.022, -0.012, 0.0, 0.012, 0.022]:
            best = min(collar_front, key=lambda p: (p.x - tx) ** 2 + (p.z - 1.505) ** 2)
            print(f"  Collar point near x={tx}: co={tuple(round(c, 4) for c in best)}")

    # Check hair02 front hanging strands (over eyes: y < -0.015, z < 1.66)
    with bpy.data.libraries.load(os.path.join(BASE_DIR, "hair02_lib.blend"), link=False) as (df, dt):
        dt.objects = ["zeweier_Skin02_high_hair02"]
    hair2 = dt.objects[0]
    bpy.context.scene.collection.objects.link(hair2)
    bm = bmesh.new()
    bm.from_mesh(hair2.data)
    bm.faces.ensure_lookup_table()
    visited = set()
    front_strands = []
    for f in bm.faces:
        if f.index in visited:
            continue
        stack = [f]
        comp = []
        visited.add(f.index)
        while stack:
            c = stack.pop()
            comp.append(c)
            for v in c.verts:
                for nf in v.link_faces:
                    if nf.index not in visited:
                        visited.add(nf.index)
                        stack.append(nf)
        pts = [v.co for f2 in comp for v in f2.verts]
        mnz = min(p.z for p in pts)
        mny = min(p.y for p in pts)
        avgx = sum(p.x for p in pts) / len(pts)
        avgy = sum(p.y for p in pts) / len(pts)
        if mny < -0.02 and mnz < 1.635:
            front_strands.append((mnz, avgx, avgy, len(comp), (min(p.x for p in pts), max(p.x for p in pts))))
    bm.free()
    print("=== hair02 front eye-area strands (mnz < 1.635, mny < -0.02) ===")
    for s in sorted(front_strands):
        print(f"  min_z={s[0]:.4f} avg_x={s[1]:.4f} avg_y={s[2]:.4f} faces={s[3]} x_range=({s[4][0]:.4f},{s[4][1]:.4f})")

    # Now inspect city_idle.fbx vertex counts & vertex group alignment
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(BASE_DIR, "city_idle.fbx"))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    print("=== city_idle.fbx vgroups per mesh ===")
    for o in bpy.data.objects:
        if o.type == "MESH":
            print(f"  {o.name}: verts={len(o.data.vertices)} match_blend={len(o.data.vertices)==blend_verts.get(o.name)} vgroups={[g.name for g in o.vertex_groups[:8]]}")
    # Also test what A-pose in city_idle looks like vs blend_verts positions!
    if arm.animation_data and arm.animation_data.action:
        print("city_idle action range:", arm.animation_data.action.frame_range)


if __name__ == "__main__":
    try:
        check_weights_and_details()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
