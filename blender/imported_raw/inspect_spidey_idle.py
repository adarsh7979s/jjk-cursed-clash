import bpy
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"d:\Animations\jjk_game\blender\imported_raw\spiderman.glb")

# Remove giant web strings & manhole & Icosphere
for o in list(bpy.data.objects):
    if o.type == "MESH" and any(k in o.name for k in ("149", "157", "159", "Icosphere")):
        bpy.data.objects.remove(o, do_unlink=True)

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
idle_act = next((a for a in bpy.data.actions if "@idle" in a.name.lower()), None)
if idle_act:
    arm.animation_data_create()
    arm.animation_data.action = idle_act
    bpy.context.scene.frame_set(int(idle_act.frame_range[0]) + 2)
    bpy.context.view_layer.update()

# Evaluate deformed bounding box in idle pose
depsgraph = bpy.context.evaluated_depsgraph_get()
mins = Vector((1e9,1e9,1e9)); maxs = Vector((-1e9,-1e9,-1e9))
for o in bpy.data.objects:
    if o.type == "MESH":
        eo = o.evaluated_get(depsgraph)
        me = eo.to_mesh()
        for v in me.vertices:
            wc = eo.matrix_world @ v.co
            mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
        eo.to_mesh_clear()
        print("DEFORMED:", o.name, "zmin=", round(mins.z,3), "zmax=", round(maxs.z,3))

h = max(0.01, maxs.z - mins.z)
sc = 1.76 / h
cx, cy = (mins.x + maxs.x)*0.5, (mins.y + maxs.y)*0.5
arm.scale = (arm.scale.x*sc, arm.scale.y*sc, arm.scale.z*sc)
arm.location = Vector((-cx*sc, -cy*sc, -mins.z*sc))
bpy.context.view_layer.update()

world = bpy.data.worlds.new("W"); bpy.context.scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.16, 0.22, 1.0)
center = Vector((0, 0, 0.9))
for name, loc, e in [("Key", (3.0, -3.5, 4.0), 4.0), ("Fill", (-3.0, -2.5, 2.0), 2.5)]:
    ld = bpy.data.lights.new(name, "SUN"); ld.energy = e
    lo = bpy.data.objects.new(name, ld); bpy.context.collection.objects.link(lo)
    lo.location = loc; lo.rotation_euler = (center - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
cam_o = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
bpy.context.collection.objects.link(cam_o)
cam_o.location = Vector((0.65, -3.0, 1.1))
cam_o.rotation_euler = (center - cam_o.location).to_track_quat("-Z", "Y").to_euler()
bpy.context.scene.camera = cam_o
bpy.context.scene.render.engine = "BLENDER_EEVEE"
bpy.context.scene.render.resolution_x = 512; bpy.context.scene.render.resolution_y = 512
out = r"d:\Animations\jjk_game\blender\imported_raw\previews\spiderman_idle.png"
bpy.context.scene.render.filepath = out
bpy.ops.render.render(write_still=True)
print("SPIDEY_IDLE_OK")
