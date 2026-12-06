import bpy, os
from mathutils import Vector

raw_dir = r"d:\Animations\jjk_game\blender\imported_raw"
out_dir = os.path.join(raw_dir, "previews")

def render_char(path, out_png, skip_names=(), rx=0.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    for o in list(bpy.data.objects):
        if o.type == "MESH" and any(s.lower() in o.name.lower() for s in skip_names):
            bpy.data.objects.remove(o, do_unlink=True)
    # Also drop huge single-plane/manhole mats
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.data.materials:
            if any(m and any(s in m.name.lower() for s in ("manhole", "web")) for m in o.data.materials):
                bpy.data.objects.remove(o, do_unlink=True)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    # Normalize height to 1.8m centered at origin for clean preview
    mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
    for m in meshes:
        for c in m.bound_box:
            wc = m.matrix_world @ Vector(c)
            mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
    h = max(0.01, maxs.z - mins.z)
    sc_fac = 1.85 / h
    cx = (mins.x + maxs.x) * 0.5
    cy = (mins.y + maxs.y) * 0.5
    p_empty = bpy.data.objects.new("NormRoot", None)
    bpy.context.collection.objects.link(p_empty)
    for o in list(bpy.data.objects):
        if o != p_empty and o.parent is None and o.type in ("MESH", "ARMATURE"):
            o.parent = p_empty
    p_empty.scale = (sc_fac, sc_fac, sc_fac)
    p_empty.location = (-cx * sc_fac, -cy * sc_fac, -mins.z * sc_fac)
    bpy.context.view_layer.update()

    world = bpy.data.worlds.new("W")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.16, 0.22, 1.0)
    center = Vector((0, 0, 0.95))
    for name, loc, e in [("Key", (3.0, -3.5, 4.0), 4.0), ("Fill", (-3.0, -2.5, 2.0), 2.5)]:
        ld = bpy.data.lights.new(name, "SUN"); ld.energy = e
        lo = bpy.data.objects.new(name, ld); bpy.context.collection.objects.link(lo)
        lo.location = loc; lo.rotation_euler = (center - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cam_d = bpy.data.cameras.new("Cam")
    cam_o = bpy.data.objects.new("Cam", cam_d); bpy.context.collection.objects.link(cam_o)
    cam_loc = Vector((0.65, -3.1, 1.15))
    cam_o.location = cam_loc
    cam_o.rotation_euler = (center - cam_loc).to_track_quat("-Z", "Y").to_euler()
    sc = bpy.context.scene
    sc.camera = cam_o
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 512; sc.render.resolution_y = 512
    sc.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    print("CLEAN_RENDER:", out_png)

render_char(os.path.join(raw_dir, "iron_man_opt.glb"), os.path.join(out_dir, "iron_man_clean.png"))
render_char(os.path.join(raw_dir, "spiderman.glb"), os.path.join(out_dir, "spiderman_clean.png"), skip_names=("Icosphere",))
