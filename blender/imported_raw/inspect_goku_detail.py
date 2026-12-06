import bpy
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"d:\Animations\jjk_game\blender\imported_raw\goku.glb")
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
for o in bpy.data.objects:
    if o.type == "MESH":
        xs = [o.matrix_world @ v.co for v in o.data.vertices]
        print("GOKU MESH:", o.name, "verts:", len(xs), "x:", round(min(v.x for v in xs),3), round(max(v.x for v in xs),3), "y:", round(min(v.y for v in xs),3), round(max(v.y for v in xs),3), "z:", round(min(v.z for v in xs),3), round(max(v.z for v in xs),3))
for bname in ["_rootJoint", "root_01", "hips_02", "chest_04", "head_06", "upper_arm.L_020", "hand.L_022", "upper_leg.L_062", "foot.L_064"]:
    b = arm.data.bones.get(bname)
    if b:
        h = arm.matrix_world @ b.head_local
        t = arm.matrix_world @ b.tail_local
        print(f"  {bname:16s} h=({h.x:.3f},{h.y:.3f},{h.z:.3f}) t=({t.x:.3f},{t.y:.3f},{t.z:.3f})")
print("00-IDLE action range:", bpy.data.actions["00-IDLE"].frame_range if "00-IDLE" in bpy.data.actions else None)
arm.animation_data_create(); arm.animation_data.action = bpy.data.actions.get("00-IDLE")
bpy.context.scene.frame_set(1); bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
for o in bpy.data.objects:
    if o.type == "MESH":
        eo = o.evaluated_get(dg); me = eo.to_mesh()
        xs = [eo.matrix_world @ v.co for v in me.vertices]
        print("EVAL IDLE:", o.name, "x:", round(min(v.x for v in xs),3), round(max(v.x for v in xs),3), "y:", round(min(v.y for v in xs),3), round(max(v.y for v in xs),3), "z:", round(min(v.z for v in xs),3), round(max(v.z for v in xs),3))
        eo.to_mesh_clear()