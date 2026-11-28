import math
import os
import sys
import traceback
import bpy
from mathutils import Vector

OUT_DIR = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98\renders"
os.makedirs(OUT_DIR, exist_ok=True)


def log_scene_info(tag):
    print(f"=== SCENE INFO ({tag}) ===")
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            mats = [m.name for m in obj.data.materials if m]
            print(
                f"  MESH: {obj.name!r} verts={len(obj.data.vertices)} polys={len(obj.data.polygons)} "
                f"uvs={[u.name for u in obj.data.uv_layers]} mats={mats}"
            )
        elif obj.type == "ARMATURE":
            print(f"  ARMATURE: {obj.name!r} bones={len(obj.data.bones)}")
    print("=== IMAGES ===")
    for img in bpy.data.images:
        print(f"  IMG: {img.name!r} filepath={img.filepath!r} size={list(img.size)} packed={img.packed_file is not None}")


def bounds_of_meshes(meshes):
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for obj in meshes:
        for co in obj.bound_box:
            w = obj.matrix_world @ Vector(co)
            mn.x = min(mn.x, w.x)
            mn.y = min(mn.y, w.y)
            mn.z = min(mn.z, w.z)
            mx.x = max(mx.x, w.x)
            mx.y = max(mx.y, w.y)
            mx.z = max(mx.z, w.z)
    return mn, mx


def render_views(prefix):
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
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"

    # Ensure bright neutral world lighting
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.35, 0.37, 0.42, 1.0)
        bg.inputs[1].default_value = 1.2

    # Remove old cameras/lights created earlier or ensure lighting exists
    for nm in ["DiagCam", "DiagKey", "DiagFill", "DiagRim"]:
        o = bpy.data.objects.get(nm)
        if o:
            bpy.data.objects.remove(o, do_unlink=True)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    mn, mx = bounds_of_meshes(meshes)
    center = (mn + mx) * 0.5
    height = max(0.01, mx.z - mn.z)
    print(f"Bounds mn={tuple(round(v, 4) for v in mn)} mx={tuple(round(v, 4) for v in mx)} height={height:.4f}")

    def add_area(name, loc, target, energy, size):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy * (height / 1.8) ** 2
        ld.size = size * (height / 1.8)
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        direction = target - lo.location
        lo.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    add_area("DiagKey", Vector((center.x + height * 0.9, center.y - height * 1.4, center.z + height * 0.6)), center, 320.0, 2.0)
    add_area("DiagFill", Vector((center.x - height * 1.1, center.y - height * 1.2, center.z + height * 0.3)), center, 160.0, 2.5)
    add_area("DiagRim", Vector((center.x, center.y + height * 1.4, center.z + height * 0.7)), center, 220.0, 1.8)

    cam_data = bpy.data.cameras.new("DiagCam")
    cam_data.lens = 65
    cam = bpy.data.objects.new("DiagCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    dist = height * 1.85
    views = [
        ("front", Vector((center.x, center.y - dist, center.z)), center),
        ("back", Vector((center.x, center.y + dist, center.z)), center),
        ("side", Vector((center.x + dist, center.y, center.z)), center),
        ("threeq", Vector((center.x + dist * 0.65, center.y - dist * 0.78, center.z + height * 0.05)), center),
        ("face", Vector((center.x + height * 0.12, center.y - height * 0.48, mn.z + height * 0.87)), Vector((center.x, center.y, mn.z + height * 0.87))),
    ]
    for vname, loc, tgt in views:
        cam.location = loc
        cam.rotation_euler = (tgt - loc).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(OUT_DIR, f"{prefix}_{vname}.png")
        bpy.ops.render.render(write_still=True)
        print(f"Rendered {scene.render.filepath}")


def main():
    try:
        blend_path = r"d:\Animations\jjk_game\blender\gojo_satoru\candidates\hoch98\gojo.blend"
        bpy.ops.wm.open_mainfile(filepath=blend_path)
        # Re-link any missing images from local folder
        local_dir = os.path.dirname(blend_path)
        for img in bpy.data.images:
            if not img.packed_file:
                bn = os.path.basename(img.filepath.replace("\\", "/"))
                cand = os.path.join(local_dir, bn)
                if os.path.isfile(cand):
                    img.filepath = cand
                    img.reload()
                    print(f"Relinked {img.name} -> {cand}")
        log_scene_info("gojo.blend")
        render_views("blend")
    except Exception:
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()
