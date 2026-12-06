import bpy, bmesh, os
from mathutils import Vector

raw_dir = r"d:\Animations\jjk_game\blender\imported_raw"

def inspect_rest_info(label, loader_fn):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    loader_fn()
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    print(f"\n=== {label} === meshes={len(meshes)} arms={len(arms)}")
    for a in arms:
        bnames = [b.name for b in a.data.bones]
        print(f"  arm={a.name} bones={len(bnames)} rot={tuple(round(v,3) for v in a.rotation_euler)} scale={tuple(round(v,4) for v in a.scale)}")
        # Check sample bone positions in world space (rest pose)
        for b in a.data.bones:
            if any(k in b.name.lower() for k in ("hip","pelvis","spine","chest","head","upperarm","upper_arm","arm_l","arm_r","shoulder","thigh","upleg","leg","foot","hand")):
                if any(f in b.name.lower() for f in ("thumb","index","middle","ring","little","pinky","twist","hair","pupil","brow","tongue","toe")):
                    continue
                hw = a.matrix_world @ b.head_local
                print(f"    {b.name:28s} head=({hw.x:.3f}, {hw.y:.3f}, {hw.z:.3f})")
                if bnames.index(b.name) > 55 and len(bnames) > 65:
                    pass
    mins = Vector((1e9,1e9,1e9)); maxs = Vector((-1e9,-1e9,-1e9))
    for m in meshes:
        if "icosphere" in m.name.lower(): continue
        for c in m.bound_box:
            wc = m.matrix_world @ Vector(c)
            mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
    print("  REST BBox:", tuple(round(v,3) for v in mins), "->", tuple(round(v,3) for v in maxs))

inspect_rest_info("GOKU", lambda: bpy.ops.import_scene.gltf(filepath=os.path.join(raw_dir,"goku.glb")))
inspect_rest_info("NARUTO", lambda: bpy.ops.import_scene.fbx(filepath=os.path.join(raw_dir,"naruto.fbx")))
inspect_rest_info("IRON_MAN", lambda: bpy.ops.import_scene.gltf(filepath=os.path.join(raw_dir,"iron_man_opt.glb")))
inspect_rest_info("LUFFY", lambda: bpy.ops.wm.obj_import(filepath=os.path.join(raw_dir,"luffy","luffy.obj")))