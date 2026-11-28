import os
import sys
import traceback
import bpy
from mathutils import Vector

OUT_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98\renders"
BASE_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98"
os.makedirs(OUT_DIR, exist_ok=True)


def inspect_materials_and_uvs():
    print("=== MATERIALS ===")
    for mat in bpy.data.materials:
        print(f"MAT: {mat.name}")
        if mat.use_nodes and mat.node_tree:
            for n in mat.node_tree.nodes:
                img_info = ""
                if n.type == "TEX_IMAGE":
                    img_info = f" img={n.image.name if n.image else None} path={n.image.filepath if n.image else None}"
                print(f"  node: {n.name} ({n.type}){img_info}")


def link_textures():
    d02 = bpy.data.images.load(os.path.join(BASE_DIR, "115_zeweier_Skin02_High_d02.png"), check_existing=True)
    n01 = bpy.data.images.load(os.path.join(BASE_DIR, "115_zeweier_Skin02_High_n.png"), check_existing=True)
    n02 = bpy.data.images.load(os.path.join(BASE_DIR, "115_zeweier_Skin02_High_n02.png"), check_existing=True)
    n01.colorspace_settings.name = "Non-Color"
    n02.colorspace_settings.name = "Non-Color"

    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        for n in mat.node_tree.nodes:
            if n.type == "TEX_IMAGE":
                if n.image and ("gojo" in n.image.name.lower() or n.image.size[0] == 0):
                    n.image = d02
                    print(f"Replaced {mat.name}.{n.name} -> {d02.name}")


def inspect_fbx():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    fbx_path = os.path.join(BASE_DIR, "city_idle.fbx")
    bpy.ops.import_scene.fbx(filepath=fbx_path)
    print("=== city_idle.fbx CONTENTS ===")
    for o in bpy.data.objects:
        if o.type == "ARMATURE":
            print(f"  ARMATURE: {o.name} bones={len(o.data.bones)} -> {[b.name for b in o.data.bones[:15]]}")
        elif o.type == "MESH":
            print(f"  MESH: {o.name} verts={len(o.data.vertices)} polys={len(o.data.polygons)} vgroups={len(o.vertex_groups)}")
        else:
            print(f"  OBJ: {o.name} ({o.type})")
    print("  ACTIONS:", [a.name for a in bpy.data.actions])
    print("  IMAGES:", [(i.name, list(i.size)) for i in bpy.data.images])


def render_diag(tag, hide_mask=False):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_use_gpu = True
    scene.render.resolution_x = 900
    scene.render.resolution_y = 1125
    scene.view_settings.view_transform = "AgX"

    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    nt = scene.world.node_tree
    bg = nt.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.35, 0.37, 0.42, 1.0)
        bg.inputs[1].default_value = 1.2

    mask_obj = bpy.data.objects.get("zeweier_Skin02_high_yanzhao")
    if mask_obj:
        mask_obj.hide_render = hide_mask

    for nm in ["DiagCam", "DiagKey", "DiagFill", "DiagRim"]:
        o = bpy.data.objects.get(nm)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)

    meshes = [o for o in bpy.data.objects if o.type == "MESH" and not o.hide_render]
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for obj in meshes:
        for co in obj.bound_box:
            w = obj.matrix_world @ Vector(co)
            mn.x, mn.y, mn.z = min(mn.x, w.x), min(mn.y, w.y), min(mn.z, w.z)
            mx.x, mx.y, mx.z = max(mx.x, w.x), max(mx.y, w.y), max(mx.z, w.z)
    center = (mn + mx) * 0.5
    height = max(0.01, mx.z - mn.z)

    def add_area(name, loc, target, energy, size):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (target - lo.location).to_track_quat("-Z", "Y").to_euler()

    add_area("DiagKey", Vector((center.x + 1.6, center.y - 2.5, center.z + 1.1)), center, 340.0, 2.0)
    add_area("DiagFill", Vector((center.x - 2.0, center.y - 2.2, center.z + 0.6)), center, 170.0, 2.5)
    add_area("DiagRim", Vector((center.x, center.y + 2.4, center.z + 1.2)), center, 240.0, 1.8)

    cam_data = bpy.data.cameras.new("DiagCam")
    cam_data.lens = 65
    cam = bpy.data.objects.new("DiagCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    dist = height * 1.85
    views = [
        ("front", Vector((center.x, center.y - dist, center.z)), center),
        ("threeq", Vector((center.x + dist * 0.65, center.y - dist * 0.78, center.z + 0.08)), center),
        ("face", Vector((center.x + 0.14, center.y - 0.85, mn.z + height * 0.87)), Vector((center.x, center.y, mn.z + height * 0.87))),
    ]
    if not hide_mask:
        views.append(("back", Vector((center.x, center.y + dist, center.z)), center))
    for vname, loc, tgt in views:
        cam.location = loc
        cam.rotation_euler = (tgt - loc).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(OUT_DIR, f"{tag}_{vname}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    try:
        bpy.ops.wm.open_mainfile(filepath=os.path.join(BASE_DIR, "gojo.blend"))
        inspect_materials_and_uvs()
        link_textures()
        render_diag("tex_masked", hide_mask=False)
        render_diag("tex_unmasked", hide_mask=True)
        inspect_fbx()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
