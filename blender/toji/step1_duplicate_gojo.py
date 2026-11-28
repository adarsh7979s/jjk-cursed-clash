"""Step 1: Non-destructively inspect Gojo_Satoru_Master_Anim.blend, create Toji_Fushiguro collection, duplicate Gojo Armature + meshes with Toji_ prefix, hide original Gojo objects, and report exact hierarchy."""
import os
import bpy

SRC_BLEND = r"d:\Animations\jjk_game\blender\gojo_satoru\Gojo_Satoru_Master_Anim.blend"
DST_BLEND = r"d:\Animations\jjk_game\blender\toji\Toji_Fushiguro_Master.blend"


def inspect_shader(mat):
    if not mat or not mat.use_nodes or not mat.node_tree:
        return "no_nodes"
    nodes = [n.type for n in mat.node_tree.nodes]
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    rgh = round(bsdf.inputs["Roughness"].default_value, 3) if bsdf else None
    spec = round(bsdf.inputs["Specular IOR Level"].default_value, 3) if bsdf else None
    met = round(bsdf.inputs["Metallic"].default_value, 3) if bsdf else None
    return f"nodes={nodes} (roughness={rgh}, specular={spec}, metallic={met})"


def main():
    bpy.ops.wm.open_mainfile(filepath=SRC_BLEND)
    scene = bpy.context.scene

    print("=== SOURCE SCENE OBJECTS ===")
    orig_objs = list(bpy.data.objects)
    for o in orig_objs:
        col_names = [c.name for c in o.users_collection]
        mats = [m.name if m else None for m in getattr(o.data, "materials", [])]
        print(f"  {o.name} | type={o.type} | parent={o.parent.name if o.parent else None} | cols={col_names} | mats={mats}")

    print("\n=== SOURCE MATERIALS & SHADERS ===")
    for m in bpy.data.materials:
        print(f"  MAT: {m.name} | {inspect_shader(m)}")

    src_arm = bpy.data.objects.get("Gojo_Armature")
    if src_arm:
        print(f"\n=== ARMATURE BONES ({len(src_arm.data.bones)} total) ===")
        for b in src_arm.data.bones:
            print(f"  {b.name} (parent={b.parent.name if b.parent else None})")

    # Group all original Gojo objects into Gojo_Original collection cleanly and hide non-destructively
    gojo_col = bpy.data.collections.get("Collection") or bpy.data.collections.new("Gojo_Original")
    if gojo_col.name == "Collection":
        gojo_col.name = "Gojo_Original"
    if gojo_col.name not in scene.collection.children:
        scene.collection.children.link(gojo_col)

    for o in orig_objs:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        gojo_col.objects.link(o)

    # Create Toji_Fushiguro collection
    toji_col = bpy.data.collections.get("Toji_Fushiguro")
    if toji_col is None:
        toji_col = bpy.data.collections.new("Toji_Fushiguro")
        scene.collection.children.link(toji_col)

    # Duplicate Armature
    new_arm = src_arm.copy()
    new_arm.data = src_arm.data.copy()
    new_arm.name = "Toji_Armature"
    new_arm.data.name = "Toji_Armature_Data"
    if src_arm.animation_data and src_arm.animation_data.action:
        new_arm.animation_data_create()
        new_arm.animation_data.action = src_arm.animation_data.action
    toji_col.objects.link(new_arm)

    # Duplicate every Gojo_* mesh object into Toji_Fushiguro with Toji_ prefix & re-bind Armature
    duplicated = [new_arm.name]
    for o in orig_objs:
        if o == src_arm or o.type != "MESH":
            continue
        new_name = o.name.replace("Gojo_", "Toji_", 1) if o.name.startswith("Gojo_") else f"Toji_{o.name}"
        dup = o.copy()
        dup.data = o.data.copy()
        dup.name = new_name
        dup.data.name = f"{new_name}_Mesh"
        toji_col.objects.link(dup)

        if o.parent == src_arm:
            dup.parent = new_arm
            dup.matrix_parent_inverse = o.matrix_parent_inverse.copy()

        for mod in dup.modifiers:
            if mod.type == "ARMATURE" and mod.object == src_arm:
                mod.object = new_arm
        duplicated.append(dup.name)

    # Hide original Gojo collection & objects non-destructively
    gojo_col.hide_viewport = True
    gojo_col.hide_render = True
    for o in orig_objs:
        o.hide_set(True)
        o.hide_viewport = True
        o.hide_render = True

    layer_col_gojo = bpy.context.view_layer.layer_collection.children.get(gojo_col.name)
    if layer_col_gojo:
        layer_col_gojo.hide_viewport = True

    os.makedirs(os.path.dirname(DST_BLEND), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=DST_BLEND)
    print(f"\n=== STEP 1 COMPLETE -> {DST_BLEND} ===")
    print("Hidden collection:", gojo_col.name)
    print("Visible Toji_Fushiguro objects:", duplicated)


if __name__ == "__main__":
    main()
