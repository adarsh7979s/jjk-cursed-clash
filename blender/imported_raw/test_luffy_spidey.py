import bpy, bmesh, os
from mathutils import Vector

raw_dir = r"d:\Animations\jjk_game\blender\imported_raw"
out_dir = os.path.join(raw_dir, "previews")
os.makedirs(out_dir, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=os.path.join(raw_dir, "luffy", "luffy.obj"))
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
print("Luffy images after MTL:", [(i.name, i.size[0], i.size[1]) for i in bpy.data.images])
mins = Vector((1e9,1e9,1e9)); maxs = Vector((-1e9,-1e9,-1e9))
for m in meshes:
    for c in m.bound_box:
        wc = m.matrix_world @ Vector(c)
        mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
        maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
sc = 1.74 / max(0.01, maxs.z - mins.z)
cx, cy = (mins.x+maxs.x)*0.5, (mins.y+maxs.y)*0.5
p = bpy.data.objects.new("NR", None); bpy.context.collection.objects.link(p)
for m in meshes: m.parent = p
p.scale = (sc, sc, sc); p.location = (-cx*sc, -cy*sc, -mins.z*sc)
bpy.context.view_layer.update()
world = bpy.data.worlds.new("W"); bpy.context.scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.16, 0.22, 1.0)
for name, loc, e in [("Key", (3,-3.5,4), 4), ("Fill", (-3,-2.5,2), 2.5)]:
    ld = bpy.data.lights.new(name,"SUN"); ld.energy = e
    lo = bpy.data.objects.new(name,ld); bpy.context.collection.objects.link(lo)
    lo.location = loc; lo.rotation_euler = (Vector((0,0,0.9)) - Vector(loc)).to_track_quat("-Z","Y").to_euler()
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); bpy.context.collection.objects.link(cam)
cam.location = Vector((0.5, -2.8, 1.1)); cam.rotation_euler = (Vector((0,0,0.9)) - cam.location).to_track_quat("-Z","Y").to_euler()
bpy.context.scene.camera = cam; bpy.context.scene.render.engine = "BLENDER_EEVEE"
bpy.context.scene.render.resolution_x = 512; bpy.context.scene.render.resolution_y = 512
bpy.context.scene.render.filepath = os.path.join(out_dir, "luffy_textured.png")
bpy.ops.render.render(write_still=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(raw_dir, "spiderman.glb"))
for o in list(bpy.data.objects):
    if o.type == "MESH" and any(k in o.name for k in ("149", "157", "159", "Icosphere")):
        bpy.data.objects.remove(o, do_unlink=True)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
idle_act = next((a for a in bpy.data.actions if "@idle" in a.name.lower()), None)
if idle_act:
    arm.animation_data_create(); arm.animation_data.action = idle_act
    bpy.context.scene.frame_set(int(idle_act.frame_range[0]) + 2); bpy.context.view_layer.update()
for o in [ob for ob in bpy.data.objects if ob.type == "MESH"]:
    chain_gids = {g.index for g in o.vertex_groups if "Bone_Chain_" in g.name}
    if not chain_gids: continue
    to_del = set()
    for v in o.data.vertices:
        for grp in v.groups:
            if grp.group in chain_gids and grp.weight > 0.15:
                to_del.add(v.index); break
    if to_del:
        bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
        del_verts = [bm.verts[i] for i in to_del if i < len(bm.verts)]
        bmesh.ops.delete(bm, geom=del_verts, context='VERTS')
        bm.to_mesh(o.data); bm.free()
        print(f"SPIDEY_CLEANED {o.name}: removed {len(to_del)} chain verts")

depsgraph = bpy.context.evaluated_depsgraph_get()
mins = Vector((1e9,1e9,1e9)); maxs = Vector((-1e9,-1e9,-1e9))
for o in bpy.data.objects:
    if o.type == "MESH":
        eo = o.evaluated_get(depsgraph); me = eo.to_mesh()
        for v in me.vertices:
            wc = eo.matrix_world @ v.co
            mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
        eo.to_mesh_clear()
sc = 1.76 / max(0.01, maxs.z - mins.z)
cx, cy = (mins.x+maxs.x)*0.5, (mins.y+maxs.y)*0.5
arm.scale = (arm.scale.x*sc, arm.scale.y*sc, arm.scale.z*sc)
arm.location = Vector((-cx*sc, -cy*sc, -mins.z*sc)); bpy.context.view_layer.update()
world = bpy.data.worlds.new("W"); bpy.context.scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.16, 0.22, 1.0)
for name, loc, e in [("Key", (3,-3.5,4), 4), ("Fill", (-3,-2.5,2), 2.5)]:
    ld = bpy.data.lights.new(name,"SUN"); ld.energy = e
    lo = bpy.data.objects.new(name,ld); bpy.context.collection.objects.link(lo)
    lo.location = loc; lo.rotation_euler = (Vector((0,0,0.9)) - Vector(loc)).to_track_quat("-Z","Y").to_euler()
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); bpy.context.collection.objects.link(cam)
cam.location = Vector((0.55, -2.7, 1.05)); cam.rotation_euler = (Vector((0,0,0.9)) - cam.location).to_track_quat("-Z","Y").to_euler()
bpy.context.scene.camera = cam; bpy.context.scene.render.engine = "BLENDER_EEVEE"
bpy.context.scene.render.resolution_x = 512; bpy.context.scene.render.resolution_y = 512
bpy.context.scene.render.filepath = os.path.join(out_dir, "spiderman_fixed.png")
bpy.ops.render.render(write_still=True)
print("SPIDEY_FIXED_RENDER_OK")