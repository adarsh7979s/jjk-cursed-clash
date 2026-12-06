import bpy, os

raw_dir = r"d:\Animations\jjk_game\blender\imported_raw"
for fname in ["naruto.fbx", "goku_ssj.fbx"]:
    p = os.path.join(raw_dir, fname)
    if not os.path.exists(p): continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    print("\n===", fname, "===")
    try:
        bpy.ops.import_scene.fbx(filepath=p)
    except Exception as e:
        print("ERR:", e)
        continue
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    tris = sum(len(m.data.polygons) for m in meshes)
    print(f"Meshes: {len(meshes)}, Tris~{tris}, Armatures: {len(arms)}")
    for a in arms:
        bnames = [b.name for b in a.data.bones]
        print(f"Armature {a.name}: {len(bnames)} bones -> {bnames[:25]}")
    print("Actions:", [act.name for act in bpy.data.actions])
    mats = [mat.name for mat in bpy.data.materials]
    imgs = [(img.name, img.size[0], img.size[1]) for img in bpy.data.images]
    print("Materials:", mats[:12], "Images:", imgs[:10])

# Also inspect our target web rig gojo_satoru_game.glb & toji_game.glb
for g in [r"d:\Animations\jjk_game\web\assets\gojo_satoru_game.glb", r"d:\Animations\jjk_game\web\assets\Toji_Fushiguro.glb"]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=g)
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    print("\n=== TARGET RIG:", os.path.basename(g), "===")
    for a in arms:
        print(f"Armature {a.name}: {len(a.data.bones)} bones -> {[b.name for b in a.data.bones[:30]]}")
    print("Actions:", [act.name for act in bpy.data.actions])
