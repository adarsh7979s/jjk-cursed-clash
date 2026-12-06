import bpy
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"d:\Animations\jjk_game\blender\imported_raw\goku.glb")
for o in bpy.data.objects:
    print(f"OBJ {o.name:20s} type={o.type:8s} parent={o.parent.name if o.parent else None} loc={tuple(round(x,3) for x in o.location)} rot={tuple(round(x,3) for x in o.rotation_euler)} sc={tuple(round(x,4) for x in o.scale)}")