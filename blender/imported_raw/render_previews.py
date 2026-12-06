import bpy, os
from mathutils import Vector

raw_dir = r"d:\Animations\jjk_game\blender\imported_raw"
out_dir = os.path.join(raw_dir, "previews")
os.makedirs(out_dir, exist_ok=True)

files = ["goku.glb", "spiderman.glb", "iron_man_opt.glb", "naruto.fbx"]
for fn in files:
    p = os.path.join(raw_dir, fn)
    if not os.path.exists(p): continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if fn.endswith(".glb"):
        bpy.ops.import_scene.gltf(filepath=p)
    else:
        bpy.ops.import_scene.fbx(filepath=p)
    # Remove any extra ground plane props if named Icosphere giant or manhole if huge? Keep all first to inspect accurately
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if not meshes: continue
    mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
    for m in meshes:
        for c in m.bound_box:
            wc = m.matrix_world @ Vector(c)
            mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
    center = (mins + maxs) * 0.5
    size = max(maxs.x - mins.x, maxs.y - mins.y, maxs.z - mins.z, 0.1)

    # Setup simple crisp studio lights + camera
    world = bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.16, 0.22, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.0

    for name, loc, e in [("Key", (size*2, -size*2, size*2), 4.0), ("Fill", (-size*2, -size*1.5, size), 2.5)]:
        ld = bpy.data.lights.new(name, "SUN")
        ld.energy = e
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (center - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    cam_d = bpy.data.cameras.new("Cam")
    cam_o = bpy.data.objects.new("Cam", cam_d)
    bpy.context.collection.objects.link(cam_o)
    cam_loc = center + Vector((0.35 * size, -1.65 * size, 0.15 * size))
    cam_o.location = cam_loc
    cam_o.rotation_euler = (center - cam_loc).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_o

    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 512
    sc.render.resolution_y = 512
    sc.render.filepath = os.path.join(out_dir, os.path.splitext(fn)[0] + ".png")
    bpy.ops.render.render(write_still=True)
    print("RENDERED:", sc.render.filepath)
