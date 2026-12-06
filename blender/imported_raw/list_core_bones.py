import bpy, os
raw_dir = r"d:\Animations\jjk_game\blender\imported_raw"
for label, loader in [
    ("GOKU", lambda: bpy.ops.import_scene.gltf(filepath=os.path.join(raw_dir,"goku.glb"))),
    ("NARUTO", lambda: bpy.ops.import_scene.fbx(filepath=os.path.join(raw_dir,"naruto.fbx"))),
    ("SPIDEY", lambda: bpy.ops.import_scene.gltf(filepath=os.path.join(raw_dir,"spiderman.glb"))),
]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    loader()
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    bnames = [b.name for b in arm.data.bones if not any(x in b.name.lower() for x in ("finger","thumb","index","middle","ring","pinky","little","toe","hair","eye","pupil","brow","tongue","chain","end","twist"))]
    print(f"=== {label} CORE BONES ({len(bnames)} / {len(arm.data.bones)}) ===")
    print(bnames)