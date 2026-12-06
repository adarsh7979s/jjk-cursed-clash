import bpy, os, glob

raw_dir = r"d:\Animations\jjk_game\blender\imported_raw"
for path in sorted(glob.glob(os.path.join(raw_dir, "*.glb"))):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    print("\n===", os.path.basename(path), "===")
    try:
        bpy.ops.import_scene.gltf(filepath=path)
    except Exception as e:
        print("IMPORT ERR:", e)
        continue
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    tris = sum(len(m.data.polygons) for m in meshes)
    print(f"Meshes: {len(meshes)} ({[m.name for m in meshes[:8]]}), Tris~{tris}, Armatures: {len(arms)}")
    for a in arms:
        bnames = [b.name for b in a.data.bones]
        print(f"Armature {a.name}: {len(bnames)} bones -> {bnames[:20]}")
    print("Actions:", [act.name for act in bpy.data.actions])
    mats = [mat.name for mat in bpy.data.materials]
    imgs = [(img.name, img.size[0], img.size[1]) for img in bpy.data.images]
    print("Materials:", mats[:12], "Images:", imgs[:10])
    # Check bounding box
    from mathutils import Vector
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for m in meshes:
        for c in m.bound_box:
            wc = m.matrix_world @ Vector(c)
            mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
    print("BBox min:", tuple(round(v, 3) for v in mins), "max:", tuple(round(v, 3) for v in maxs), "size:", tuple(round(maxs[i]-mins[i], 3) for i in range(3)))
