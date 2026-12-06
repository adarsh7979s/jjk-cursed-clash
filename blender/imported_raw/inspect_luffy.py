import bpy, os
from mathutils import Vector

luffy_dir = r"d:\Animations\jjk_game\blender\imported_raw\luffy"
obj_path = os.path.join(luffy_dir, "luffy.obj")
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.obj_import(filepath=obj_path)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
tris = sum(len(m.data.polygons) for m in meshes)
print(f"LUFFY meshes={len(meshes)} tris={tris}")
for m in meshes:
    print("  mesh:", m.name, "mats:", [mat.name if mat else None for mat in m.data.materials])
mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
for m in meshes:
    for c in m.bound_box:
        wc = m.matrix_world @ Vector(c)
        mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
        maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
print("Luffy BBox:", tuple(round(v, 3) for v in mins), "->", tuple(round(v, 3) for v in maxs))
for m in meshes:
    for mat in m.data.materials:
        if not mat: continue
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        nlow = mat.name.lower()
        tex_map = {
            "body": "T_Chr0060_body_C.png",
            "cloth": "T_Chr0060_cloth_C.png",
            "face": "T_Chr0060_face_C.png",
            "eye": "T_Chr0060_eyeball_C.png",
            "hair": "T_Chr0060_hair_C.png",
            "straw": "T_Chr0060_strow_C.png",
            "strow": "T_Chr0060_strow_C.png",
            "hat": "T_Chr0060_strow_C.png",
        }
        chosen = None
        for k, v in tex_map.items():
            if k in nlow: chosen = v; break
        if bsdf and chosen and os.path.exists(os.path.join(luffy_dir, chosen)):
            tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
            tex.image = bpy.data.images.load(os.path.join(luffy_dir, chosen))
            mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

h = max(0.01, maxs.z - mins.z)
sc = 1.75 / h
cx, cy = (mins.x + maxs.x)*0.5, (mins.y + maxs.y)*0.5
p_empty = bpy.data.objects.new("NormRoot", None)
bpy.context.collection.objects.link(p_empty)
for o in meshes:
    o.parent = p_empty
p_empty.scale = (sc, sc, sc)
p_empty.location = (-cx*sc, -cy*sc, -mins.z*sc)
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
cam_loc = Vector((0.5, -2.8, 1.1))
cam_o.location = cam_loc
cam_o.rotation_euler = (center - cam_loc).to_track_quat("-Z", "Y").to_euler()
bpy.context.scene.camera = cam_o
bpy.context.scene.render.engine = "BLENDER_EEVEE"
bpy.context.scene.render.resolution_x = 512; bpy.context.scene.render.resolution_y = 512
out_png = r"d:\Animations\jjk_game\blender\imported_raw\previews\luffy_clean.png"
bpy.context.scene.render.filepath = out_png
bpy.ops.render.render(write_still=True)
print("LUFFY_RENDER:", out_png)
