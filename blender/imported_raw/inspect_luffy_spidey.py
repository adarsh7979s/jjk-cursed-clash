import bpy, os
from mathutils import Vector

raw_dir = r"d:\Animations\jjk_game\blender\imported_raw"
luffy_dir = os.path.join(raw_dir, "luffy")
out_dir = os.path.join(raw_dir, "previews")

# 1. Inspect Luffy materials/UV/face stats
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=os.path.join(luffy_dir, "luffy.obj"))
luffy = next(o for o in bpy.data.objects if o.type == "MESH")
from collections import Counter
mat_cnt = Counter(p.material_index for p in luffy.data.polygons)
for idx, mat in enumerate(luffy.data.materials):
    # Compute average z and bounding box of polygons using this material
    zs = []
    for p in luffy.data.polygons:
        if p.material_index == idx:
            zs.append(p.center.z)
    zmin, zmax = (min(zs), max(zs)) if zs else (0,0)
    print(f"LUFFY_MAT[{idx}] {mat.name}: tris={mat_cnt[idx]} z=({round(zmin,1)}..{round(zmax,1)})")

# 2. Check Spider-Man vertices stretched in Object_151 / 153
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(raw_dir, "spiderman.glb"))
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
idle_act = next((a for a in bpy.data.actions if "@idle" in a.name.lower()), None)
if idle_act:
    arm.animation_data_create(); arm.animation_data.action = idle_act
    bpy.context.scene.frame_set(int(idle_act.frame_range[0]) + 2)
    bpy.context.view_layer.update()
depsgraph = bpy.context.evaluated_depsgraph_get()
for o in bpy.data.objects:
    if o.type == "MESH" and any(k in o.name for k in ("151", "153", "155", "161")):
        eo = o.evaluated_get(depsgraph); me = eo.to_mesh()
        far_verts = [(i, (eo.matrix_world @ v.co).length) for i, v in enumerate(me.vertices) if abs((eo.matrix_world @ v.co).x) > 1.2 or abs((eo.matrix_world @ v.co).y) > 1.2]
        vgs = [g.name for g in o.vertex_groups]
        print(f"SPIDEY {o.name}: total_v={len(me.vertices)} far_v={len(far_verts)} vgroups_sample={[g for g in vgs if 'web' in g.lower() or 'wing' in g.lower() or 'root' in g.lower() or 'wp' in g.lower() or 'bone' in g.lower()][:10]}")
        eo.to_mesh_clear()
