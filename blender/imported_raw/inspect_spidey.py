import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"d:\Animations\jjk_game\blender\imported_raw\spiderman.glb")
for o in bpy.data.objects:
    if o.type == "MESH":
        from mathutils import Vector
        xs = [o.matrix_world @ Vector(c) for c in o.bound_box]
        dims = (max(v.x for v in xs)-min(v.x for v in xs), max(v.y for v in xs)-min(v.y for v in xs), max(v.z for v in xs)-min(v.z for v in xs))
        print(f"SPIDER_MESH: {o.name} verts={len(o.data.vertices)} tris={len(o.data.polygons)} dims={tuple(round(d,2) for d in dims)} mats={[m.name for m in o.data.materials]}")
