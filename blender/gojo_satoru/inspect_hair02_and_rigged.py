import os
import sys
import traceback
import bpy
from mathutils import Vector, Matrix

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
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.35, 0.37, 0.42, 1.0)
        bg.inputs[1].default_value = 1.2


def add_lights_and_cam(center):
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
    cd = bpy.data.cameras.new("DiagCam")
    cd.lens = 65
    cam = bpy.data.objects.new("DiagCam", cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


def main():
    # Step 1: Extract pure world-aligned hair02 from city_idle.fbx into a temp blend
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(BASE_DIR, "city_idle.fbx"))
    face_fbx = bpy.data.objects["zeweier_Skin02_high_face001"]
    hair2_fbx = bpy.data.objects["zeweier_Skin02_high_hair02"]
    hair1_fbx = bpy.data.objects["zeweier_Skin02_high_hair01"]
    # Evaluate raw mesh positions in frame 0 vs bone Rest
    bpy.context.view_layer.update()
    print("city_idle.fbx raw mesh centers (world):")
    for nm in ["zeweier_Skin02_high_face001", "zeweier_Skin02_high_hair01", "zeweier_Skin02_high_hair02"]:
        o = bpy.data.objects[nm]
        pts = [o.matrix_world @ v.co for v in o.data.vertices]
        c = sum(pts, Vector()) / len(pts)
        print(f"  {nm}: mean={tuple(round(x, 4) for x in c)} min={tuple(round(min(p[i] for p in pts), 4) for i in range(3))} max={tuple(round(max(p[i] for p in pts), 4) for i in range(3))}")

    # Clear armature parenting on hair02 keeping zeroed local transforms so it matches gojo.blend space
    hair2_fbx.parent = None
    hair2_fbx.modifiers.clear()
    hair2_fbx.location = (0, 0, 0)
    hair2_fbx.rotation_euler = (0, 0, 0)
    hair2_fbx.scale = (1, 1, 1)
    # Remove everything except hair2_fbx and save temp library
    for o in list(bpy.data.objects):
        if o != hair2_fbx:
            bpy.data.objects.remove(o, do_unlink=True)
    temp_hair2 = os.path.join(BASE_DIR, "hair02_lib.blend")
    bpy.ops.wm.save_as_mainfile(filepath=temp_hair2)

    # Step 2: Open gojo.blend, inspect face001 vs hair01 coords, append hair02, align it cleanly, render!
    bpy.ops.wm.open_mainfile(filepath=os.path.join(BASE_DIR, "gojo.blend"))
    with bpy.data.libraries.load(temp_hair2, link=False) as (data_from, data_to):
        data_to.objects = ["zeweier_Skin02_high_hair02"]
    hair2 = data_to.objects[0]
    bpy.context.scene.collection.objects.link(hair2)
    print("gojo.blend object transforms:")
    for nm in ["zeweier_Skin02_high_face001", "zeweier_Skin02_high_hair01", "zeweier_Skin02_high_hair02", "zeweier_Skin02_high_yanzhao"]:
        o = bpy.data.objects[nm]
        pts = [o.matrix_world @ v.co for v in o.data.vertices]
        print(f"  {nm}: loc={tuple(round(x,4) for x in o.location)} rot={tuple(round(x,4) for x in o.rotation_euler)} min={tuple(round(min(p[i] for p in pts), 4) for i in range(3))} max={tuple(round(max(p[i] for p in pts), 4) for i in range(3))}")

    d02 = bpy.data.images.load(os.path.join(BASE_DIR, "115_zeweier_Skin02_High_d02.png"), check_existing=True)
    for mat in bpy.data.materials:
        if mat.node_tree:
            for n in mat.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image and (n.image.size[0] == 0 or "gojo" in n.image.name.lower() or "_d" in n.image.name.lower() or "fukazee" in n.image.name.lower()):
                    n.image = d02

    # Hide hair01 and yanzhao to see hair02!
    bpy.data.objects["zeweier_Skin02_high_hair01"].hide_render = True
    bpy.data.objects["zeweier_Skin02_high_yanzhao"].hide_render = True
    hair2.hide_render = False

    setup_cycles()
    cam = add_lights_and_cam(Vector((0.0, 0.0, 0.90)))
    for vname, loc, tgt in [
        ("hair02_front", Vector((0.0, -3.2, 0.90)), Vector((0.0, 0.0, 0.90))),
        ("hair02_face", Vector((0.10, -0.78, 1.62)), Vector((0.0, 0.0, 1.61))),
        ("hair02_threeq", Vector((0.42, -0.68, 1.66)), Vector((0.0, 0.0, 1.61))),
        ("hair02_side", Vector((0.78, 0.0, 1.62)), Vector((0.0, 0.0, 1.61))),
    ]:
        cam.location = loc
        cam.rotation_euler = (tgt - loc).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.render.filepath = os.path.join(OUT_DIR, f"{vname}.png")
        bpy.ops.render.render(write_still=True)

    # Also test hair01 + hair02 together!
    bpy.data.objects["zeweier_Skin02_high_hair01"].hide_render = False
    cam.location = Vector((0.10, -0.78, 1.62))
    cam.rotation_euler = (Vector((0.0, 0.0, 1.61)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.render.filepath = os.path.join(OUT_DIR, "hair01_plus_02_face.png")
    bpy.ops.render.render(write_still=True)

    # Step 3: Check gojo_rigged.fbx
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(BASE_DIR, "rigged", "gojo_rigged.fbx"))
    d02 = bpy.data.images.load(os.path.join(BASE_DIR, "115_zeweier_Skin02_High_d02.png"), check_existing=True)
    for mat in bpy.data.materials:
        if mat.node_tree:
            for n in mat.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image and ("gojo" in n.image.name.lower() or "base_color" in n.image.name.lower() or n.image.size[0] == 0):
                    if "n" not in n.image.name.lower():
                        n.image = d02
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm:
        print("gojo_rigged.fbx Armature scale:", tuple(arm.scale), "loc:", tuple(arm.location))
        for m in bpy.data.objects:
            if m.type == "MESH":
                pts = [m.matrix_world @ v.co for v in m.data.vertices]
                print(f"  rigged mesh {m.name}: z=({min(p.z for p in pts):.3f}, {max(p.z for p in pts):.3f})")
    setup_cycles()
    cam = add_lights_and_cam(Vector((0.0, 0.0, 0.90)))
    cam.location = Vector((0.8, -3.1, 0.95))
    cam.rotation_euler = (Vector((0.0, 0.0, 0.90)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.render.filepath = os.path.join(OUT_DIR, "rigged_fbx_idle.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
