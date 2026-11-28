import os
import sys
import traceback
import json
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
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.35, 0.37, 0.42, 1.0)
        bg.inputs[1].default_value = 1.2


def add_lights_and_cam(mn, mx):
    scene = bpy.context.scene
    for nm in ["DiagCam", "DiagKey", "DiagFill", "DiagRim"]:
        o = bpy.data.objects.get(nm)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)
    center = (mn + mx) * 0.5
    h = max(0.01, mx.z - mn.z)
    scale2 = (h / 1.8) ** 2
    for name, off, e, sz in [
        ("DiagKey", Vector((h * 0.9, -h * 1.4, h * 0.6)), 320.0 * scale2, 2.0 * (h / 1.8)),
        ("DiagFill", Vector((-h * 1.1, -h * 1.2, h * 0.3)), 160.0 * scale2, 2.5 * (h / 1.8)),
        ("DiagRim", Vector((0.0, h * 1.4, h * 0.7)), 240.0 * scale2, 1.8 * (h / 1.8)),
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
    return cam, center, h


def compute_bounds(meshes):
    deps = bpy.context.evaluated_depsgraph_get()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for obj in meshes:
        ev = obj.evaluated_get(deps)
        mesh = ev.to_mesh()
        for v in mesh.vertices:
            w = ev.matrix_world @ v.co
            mn.x, mn.y, mn.z = min(mn.x, w.x), min(mn.y, w.y), min(mn.z, w.z)
            mx.x, mx.y, mx.z = max(mx.x, w.x), max(mx.y, w.y), max(mx.z, w.z)
        ev.to_mesh_clear()
    return mn, mx


def dump_uv_edges():
    uv_dump = {}
    for obj in bpy.data.objects:
        if obj.type != "MESH" or not obj.data.uv_layers:
            continue
        uv = obj.data.uv_layers.active.data
        edges = []
        polys = []
        for p in obj.data.polygons:
            pts = [[round(uv[li].uv.x, 4), round(uv[li].uv.y, 4)] for li in p.loop_indices]
            polys.append(pts)
        xs = [pt[0] for poly in polys for pt in poly]
        ys = [pt[1] for poly in polys for pt in poly]
        uv_dump[obj.name] = {
            "bbox": [min(xs), min(ys), max(xs), max(ys)] if xs else None,
            "polys": polys,
        }
    out_json = os.path.join(BASE_DIR, "uv_dump.json")
    with open(out_json, "w") as f:
        json.dump(uv_dump, f)
    print("Wrote", out_json)


def inspect_city_rest():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(BASE_DIR, "city_idle.fbx"))

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm:
        arm.data.pose_position = "REST"
        if arm.animation_data:
            arm.animation_data.action = None
        arm.rotation_euler = (0.0, 0.0, 0.0)
        arm.location = (0.0, 0.0, 0.0)
        arm.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()

    d02 = bpy.data.images.load(os.path.join(BASE_DIR, "115_zeweier_Skin02_High_d02.png"), check_existing=True)
    for mat in bpy.data.materials:
        if mat.node_tree:
            for n in mat.node_tree.nodes:
                if n.type == "TEX_IMAGE" and n.image and n.image.size[0] == 0:
                    if "_d" in n.image.name.lower() or "fukazee" in n.image.name.lower():
                        n.image = d02

    dump_uv_edges()

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    mn, mx = compute_bounds(meshes)
    print(f"REST city_idle Bounds: mn={tuple(round(v, 3) for v in mn)} mx={tuple(round(v, 3) for v in mx)} h={mx.z - mn.z:.3f}")
    for m in meshes:
        mb, mx2 = compute_bounds([m])
        print(f"  {m.name}: z=[{mb.z:.3f}, {mx2.z:.3f}], x=[{mb.x:.3f}, {mx2.x:.3f}], y=[{mb.y:.3f}, {mx2.y:.3f}]")

    setup_cycles()
    cam, center, h = add_lights_and_cam(mn, mx)

    modes = [
        ("rest_hair01_masked", {"zeweier_Skin02_high_hair01", "zeweier_Skin02_high_yanzhao"}),
        ("rest_hair02_only", {"zeweier_Skin02_high_hair02"}),
        ("rest_hair01_plus_02", {"zeweier_Skin02_high_hair01", "zeweier_Skin02_high_hair02"}),
    ]
    for mode, show_hair in modes:
        for o in meshes:
            if "hair" in o.name.lower() or "yanzhao" in o.name.lower():
                o.hide_render = o.name not in show_hair
            else:
                o.hide_render = False
        # Face closeup
        tgt = Vector((center.x, center.y, mn.z + h * 0.87))
        loc = Vector((center.x + h * 0.14, center.y - h * 0.45, mn.z + h * 0.87))
        cam.location = loc
        cam.rotation_euler = (tgt - loc).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.render.filepath = os.path.join(OUT_DIR, f"{mode}_face.png")
        bpy.ops.render.render(write_still=True)

        # Side view of head
        loc = Vector((center.x + h * 0.45, center.y, mn.z + h * 0.87))
        cam.location = loc
        cam.rotation_euler = (tgt - loc).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.render.filepath = os.path.join(OUT_DIR, f"{mode}_side.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    try:
        inspect_city_rest()
    except Exception:
        traceback.print_exc()
        sys.exit(1)
