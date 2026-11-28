import os
import sys
import traceback
import bpy
from mathutils import Vector

OUT_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98\renders"
BASE_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98"
os.makedirs(OUT_DIR, exist_ok=True)


def setup_cycles():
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


def add_studio_lights(center):
    scene = bpy.context.scene
    for nm in ["DiagCam", "DiagKey", "DiagFill", "DiagRim"]:
        o = bpy.data.objects.get(nm)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)
    for name, off, e, sz in [
        ("DiagKey", Vector((1.6, -2.5, 1.1)), 320.0, 2.0),
        ("DiagFill", Vector((-2.0, -2.2, 0.6)), 160.0, 2.5),
        ("DiagRim", Vector((0.0, 2.4, 1.2)), 240.0, 1.8),
    ]:
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = e
        ld.size = sz
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = center + off
        lo.rotation_euler = (center - lo.location).to_track_quat("-Z", "Y").to_euler()


def inspect_city_idle():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(BASE_DIR, "city_idle.fbx"))

    d02 = bpy.data.images.load(os.path.join(BASE_DIR, "115_zeweier_Skin02_High_d02.png"), check_existing=True)
    for mat in bpy.data.materials:
        if mat.node_tree:
            for n in mat.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image and n.image.size[0] == 0:
                    if "_d" in n.image.name.lower() or "fukazee" in n.image.name.lower():
                        n.image = d02

    print("=== city_idle BONES LIST ===")
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm:
        print(f"Armature scale={tuple(arm.scale)} bones={len(arm.data.bones)}")
        for b in arm.data.bones:
            if any(k in b.name.lower() for k in ["bip", "hair", "head", "neck", "spine", "hand", "finger", "clav", "upper", "fore"]):
                print(f"  bone: {b.name} (parent={b.parent.name if b.parent else None})")

    for o in bpy.data.objects:
        if o.type == "MESH":
            print(f"MESH: {o.name} mats={[m.name for m in o.data.materials]} v={len(o.data.vertices)} p={len(o.data.polygons)}")

    # Render hair02 unmasked vs hair01 unmasked
    setup_cycles()
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for obj in meshes:
        for co in obj.bound_box:
            w = obj.matrix_world @ Vector(co)
            mn.x, mn.y, mn.z = min(mn.x, w.x), min(mn.y, w.y), min(mn.z, w.z)
            mx.x, mx.y, mx.z = max(mx.x, w.x), max(mx.y, w.y), max(mx.z, w.z)
    center = (mn + mx) * 0.5
    height = mx.z - mn.z
    print(f"city_idle Bounds mn={tuple(round(v, 3) for v in mn)} mx={tuple(round(v, 3) for v in mx)} h={height:.3f}")

    add_studio_lights(center)
    cam_d = bpy.data.cameras.new("DiagCam")
    cam_d.lens = 65
    cam = bpy.data.objects.new("DiagCam", cam_d)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    for mode, show in [
        ("fbx_hair02_unmasked", {"zeweier_Skin02_high_hair02"}),
        ("fbx_both_hairs_masked", {"zeweier_Skin02_high_hair01", "zeweier_Skin02_high_hair02", "zeweier_Skin02_high_yanzhao"}),
        ("fbx_hair02_threeq", {"zeweier_Skin02_high_hair02"}),
    ]:
        for o in bpy.data.objects:
            if o.type == "MESH":
                if "hair" in o.name.lower() or "yanzhao" in o.name.lower():
                    o.hide_render = o.name not in show
                else:
                    o.hide_render = False
        tgt = Vector((center.x, center.y, mn.z + height * 0.87))
        loc = Vector((center.x + (0.28 if "threeq" in mode else 0.08), center.y - 0.82, mn.z + height * 0.87))
        cam.location = loc
        cam.rotation_euler = (tgt - loc).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.render.filepath = os.path.join(OUT_DIR, f"{mode}.png")
        bpy.ops.render.render(write_still=True)


def inspect_other_gojo():
    for label, path in [
        ("gojo_rigged.fbx", os.path.join(BASE_DIR, "rigged", "gojo_rigged.fbx")),
        ("gojo_animations.blend", os.path.join(BASE_DIR, "rigged", "gojo_animations.blend")),
    ]:
        if not os.path.isfile(path):
            print(f"Missing {path}")
            continue
        if path.endswith(".blend"):
            bpy.ops.wm.open_mainfile(filepath=path)
        else:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.ops.import_scene.fbx(filepath=path)
        print(f"=== {label} ===")
        for o in bpy.data.objects:
            if o.type == "MESH":
                print(f"  MESH {o.name} v={len(o.data.vertices)} p={len(o.data.polygons)}")
            elif o.type == "ARMATURE":
                print(f"  ARM {o.name} bones={len(o.data.bones)} sample={[b.name for b in o.data.bones[:12]]}")
        print("  ACTIONS:", [a.name for a in bpy.data.actions])
        print("  IMAGES:", [(i.name, list(i.size), i.packed_file is not None) for i in bpy.data.images])


if __name__ == "__main__":
    try:
        inspect_city_idle()
        inspect_other_gojo()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
