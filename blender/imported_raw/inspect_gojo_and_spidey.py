import bpy
from mathutils import Vector

# 1. Inspect gojo_satoru_game.glb exact alignment & skeleton rest
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"d:\Animations\jjk_game\web\assets\gojo_satoru_game.glb")
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
print("GOJO arm rot:", tuple(round(x,3) for x in arm.rotation_euler), "scale:", tuple(round(x,3) for x in arm.scale), "loc:", tuple(round(x,3) for x in arm.location))
mins = Vector((1e9,1e9,1e9)); maxs = Vector((-1e9,-1e9,-1e9))
for m in [o for o in bpy.data.objects if o.type == "MESH"]:
    for c in m.bound_box:
        wc = m.matrix_world @ Vector(c)
        mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
        maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
print("GOJO mesh world min:", tuple(round(v,3) for v in mins), "max:", tuple(round(v,3) for v in maxs))
for bname in ["Hips","Spine","Chest","Head","LeftUpperArm","LeftHand","RightUpperArm","RightHand","LeftUpperLeg","LeftFoot"]:
    b = arm.data.bones.get(bname)
    if b:
        h = arm.matrix_world @ b.head_local
        t = arm.matrix_world @ b.tail_local
        print(f"  BONE {bname:14s} head={tuple(round(v,3) for v in h)} tail={tuple(round(v,3) for v in t)}")

# 2. Check exact bone weights of outlier vertices in spiderman.glb
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"d:\Animations\jjk_game\blender\imported_raw\spiderman.glb")
arm_s = next(o for o in bpy.data.objects if o.type == "ARMATURE")
idle_act = next((a for a in bpy.data.actions if "@idle" in a.name.lower()), None)
arm_s.animation_data_create(); arm_s.animation_data.action = idle_act
bpy.context.scene.frame_set(int(idle_act.frame_range[0]) + 2); bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
for o in [ob for ob in bpy.data.objects if ob.type == "MESH" and any(k in ob.name for k in ("151","153"))]:
    eo = o.evaluated_get(dg); me = eo.to_mesh()
    far_groups = {}
    for i, v in enumerate(me.vertices):
        wp = eo.matrix_world @ v.co
        if abs(wp.x) > 1.2 or abs(wp.y) > 1.2 or wp.z > 3.0:
            for g in o.data.vertices[i].groups:
                gn = o.vertex_groups[g.group].name
                far_groups[gn] = far_groups.get(gn, 0) + 1
    eo.to_mesh_clear()
    print(f"SPIDEY OUTLIER GROUPS {o.name}:", sorted(far_groups.items(), key=lambda x:-x[1])[:12])