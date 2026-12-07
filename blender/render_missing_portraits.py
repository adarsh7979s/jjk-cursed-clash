import math
import os
import bpy
from mathutils import Vector

ASSETS_DIR = r"d:\Animations\jjk_game\web\assets"
OUT_DIR = os.path.join(ASSETS_DIR, "ui")

TARGETS = [
    ("iron_man_game.glb", "portrait_iron_man.jpg", (0.28, 0.85, 1.0), (1.0, 0.72, 0.25)),
    ("luffy_game.glb", "portrait_luffy.jpg", (1.0, 0.28, 0.22), (1.0, 0.78, 0.30)),
    ("goku_game.glb", "portrait_goku.jpg", (0.30, 0.80, 1.0), (1.0, 0.82, 0.32)),
    ("naruto_game.glb", "portrait_naruto.jpg", (1.0, 0.52, 0.14), (1.0, 0.86, 0.40)),
    ("spiderman_game.glb", "portrait_spiderman.jpg", (1.0, 0.22, 0.30), (0.28, 0.72, 1.0)),
]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_render_engine(scene):
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            continue
    if hasattr(scene, "eevee"):
        for attr, val in (("taa_render_samples", 16), ("use_gtao", True)):
            if hasattr(scene.eevee, attr):
                setattr(scene.eevee, attr, val)
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 92
    try:
        scene.view_settings.view_transform = "AgX"
    except Exception:
        scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = 0.25


def setup_world(scene, bg_tint):
    world = bpy.data.worlds.new("PortraitWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (bg_tint[0] * 0.045, bg_tint[1] * 0.05, bg_tint[2] * 0.08, 1.0)
        bg.inputs[1].default_value = 0.85


def compute_mesh_bounds():
    depsgraph = bpy.context.evaluated_depsgraph_get()
    pts = []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(depsgraph)
        me = ev.to_mesh()
        for v in me.vertices:
            pts.append(ev.matrix_world @ v.co)
        ev.to_mesh_clear()
    if not pts:
        return Vector((0, 0, 0)), Vector((0, 0, 1.8))
    min_v = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    max_v = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return min_v, max_v


def add_light(name, energy, color, loc, target, size=1.4):
    ldata = bpy.data.lights.new(name=name, type="AREA")
    ldata.energy = energy
    ldata.color = color
    ldata.size = size
    lobj = bpy.data.objects.new(name, ldata)
    bpy.context.scene.collection.objects.link(lobj)
    lobj.location = loc
    direction = Vector(target) - Vector(loc)
    lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return lobj


def render_portrait(glb_name, out_name, rim_col, key_col):
    clear_scene()
    scene = bpy.context.scene
    set_render_engine(scene)
    setup_world(scene, rim_col)

    glb_path = os.path.join(ASSETS_DIR, glb_name)
    bpy.ops.import_scene.gltf(filepath=glb_path)

    min_v, max_v = compute_mesh_bounds()
    h = max(0.5, max_v.z - min_v.z)
    cx = (min_v.x + max_v.x) * 0.5
    cy = (min_v.y + max_v.y) * 0.5

    # Focus upper chest -> head hero framing
    aim_z = min_v.z + h * 0.77
    target = Vector((cx, cy, aim_z))
    dist = max(0.95, h * 0.68)

    cam_data = bpy.data.cameras.new("PortraitCam")
    cam_data.lens = 68.0
    cam_obj = bpy.data.objects.new("PortraitCam", cam_data)
    scene.collection.objects.link(cam_obj)
    cam_loc = Vector((cx + dist * 0.24, cy - dist, aim_z + h * 0.03))
    cam_obj.location = cam_loc
    cam_obj.rotation_euler = (target - cam_loc).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    # 3-Point Hero Studio Lighting
    scale_e = (dist * dist)
    add_light("KeyLight", 42.0 * scale_e, key_col, (cx + dist * 0.9, cy - dist * 0.9, aim_z + h * 0.38), target, size=1.2)
    add_light("FillLight", 18.0 * scale_e, (0.78, 0.88, 1.0), (cx - dist * 1.1, cy - dist * 0.75, aim_z + h * 0.1), target, size=1.6)
    add_light("RimLight", 68.0 * scale_e, rim_col, (cx - dist * 0.55, cy + dist * 0.95, aim_z + h * 0.35), target, size=1.0)
    add_light("TopRim", 28.0 * scale_e, (1.0, 0.98, 0.95), (cx, cy + dist * 0.3, aim_z + h * 0.75), target, size=0.9)

    out_path = os.path.join(OUT_DIR, out_name)
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED: {out_path}")


if __name__ == "__main__":
    os.makedirs(OUT_DIR, exist_ok=True)
    for glb_name, out_name, rim_col, key_col in TARGETS:
        render_portrait(glb_name, out_name, rim_col, key_col)
