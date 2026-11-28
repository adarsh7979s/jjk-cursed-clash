"""Properly normalize and render full diagnostic views of raw Gojo GLB meshes."""
from pathlib import Path
import bpy
from mathutils import Vector

RAW_DIR = Path(r"d:\Animations\jjk_game\blender\gojo_satoru\raw_meshes")
OUT_DIR = Path(r"d:\Animations\jjk_game\blender\gojo_satoru\inspect_renders")
OUT_DIR.mkdir(parents=True, exist_ok=True)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_cycles(samples: int = 24, res=(800, 1000)) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type == "OPTIX")
    scene.cycles.device = "GPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_use_gpu = True
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"


def add_studio_lights() -> None:
    world = bpy.data.worlds.new("Studio")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.14, 0.15, 0.18, 1.0)
    bg.inputs[1].default_value = 1.0

    def area(name, loc, target, energy, size, color=(1, 1, 1)):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.size = size
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

    area("Key", (2.2, -2.6, 2.4), (0, 0, 1.0), 190.0, 1.6, (1.0, 0.98, 0.95))
    area("Fill", (-2.6, -1.8, 1.4), (0, 0, 1.0), 80.0, 2.2, (0.88, 0.93, 1.0))
    area("Rim", (0.2, 2.8, 2.2), (0, 0, 1.2), 140.0, 1.4, (0.85, 0.92, 1.0))


def inspect_glb(glb_path: Path, prefix: str) -> None:
    clear_scene()
    setup_cycles(samples=24, res=(800, 1000))
    add_studio_lights()

    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        return

    # Bake glTF parent transforms directly into mesh vertices cleanly
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        mat_w = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mat_w
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Remove empty glTF helper nodes
    for o in list(bpy.context.scene.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)

    # Check bounding box in baked world space
    all_verts = [v.co for m in meshes for v in m.data.vertices]
    xs = [v.x for v in all_verts]
    ys = [v.y for v in all_verts]
    zs = [v.z for v in all_verts]
    min_v = Vector((min(xs), min(ys), min(zs)))
    max_v = Vector((max(xs), max(ys), max(zs)))
    size = max_v - min_v
    print(f"=== {glb_path.name} === verts={len(all_verts)} size=({size.x:.3f},{size.y:.3f},{size.z:.3f}) minZ={min_v.z:.3f} maxZ={max_v.z:.3f}", flush=True)

    # Normalize height to 1.90m, soles at Z=0, centered X=0, Y=0
    scale = 1.90 / max(size.z, 1e-4)
    cx = (min_v.x + max_v.x) * 0.5
    cy = (min_v.y + max_v.y) * 0.5
    cz = min_v.z
    for m in meshes:
        for v in m.data.vertices:
            v.co.x = (v.co.x - cx) * scale
            v.co.y = (v.co.y - cy) * scale
            v.co.z = (v.co.z - cz) * scale
        m.data.update()

    # Recompute normalized bbox
    all_verts = [v.co for m in meshes for v in m.data.vertices]
    min_x = min(v.x for v in all_verts)
    max_x = max(v.x for v in all_verts)
    # Locate hand center roughly near max_x * 0.85, z ~ 0.90..1.05
    hand_verts = [v for v in all_verts if v.x > max_x * 0.72 and 0.65 < v.z < 1.25]
    if hand_verts:
        hx = sum(v.x for v in hand_verts) / len(hand_verts)
        hy = sum(v.y for v in hand_verts) / len(hand_verts)
        hz = sum(v.z for v in hand_verts) / len(hand_verts)
    else:
        hx, hy, hz = max_x * 0.82, 0.0, 0.95

    clay = bpy.data.materials.new("Clay")
    clay.use_nodes = True
    bsdf = clay.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.58, 0.60, 0.65, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.42
    for o in meshes:
        o.data.materials.clear()
        o.data.materials.append(clay)
        for p in o.data.polygons:
            p.use_smooth = True

    cam_data = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    shots = [
        ("front", (0.0, -3.15, 0.96), (0.0, 0.0, 0.95), 50, (800, 1000)),
        ("back", (0.0, 3.15, 0.96), (0.0, 0.0, 0.95), 50, (800, 1000)),
        ("side", (-3.15, 0.0, 0.96), (0.0, 0.0, 0.95), 50, (800, 1000)),
        ("three_quarter", (2.0, -2.5, 1.25), (0.0, 0.0, 0.96), 50, (800, 1000)),
        ("head_close", (0.20, -0.78, 1.72), (0.0, 0.0, 1.70), 65, (800, 800)),
        ("hand_close", (hx + 0.12, hy - 0.55, hz + 0.06), (hx, hy, hz), 65, (800, 800)),
        ("shoes_close", (0.28, -0.95, 0.22), (0.0, 0.0, 0.10), 60, (800, 600)),
    ]
    for sname, loc, tgt, lens, res in shots:
        bpy.context.scene.render.resolution_x = res[0]
        bpy.context.scene.render.resolution_y = res[1]
        cam_data.lens = lens
        cam.location = loc
        cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.render.filepath = str(OUT_DIR / f"{prefix}_{sname}.png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    for fname, tag in [
        ("gojo_2mv_shape.glb", "mv448"),
        ("cached_9b5b2905_white_mesh.glb", "v21_384"),
    ]:
        p = RAW_DIR / fname
        if p.exists():
            inspect_glb(p, tag)
