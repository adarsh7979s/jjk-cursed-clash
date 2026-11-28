extends SceneTree

func _init() -> void:
	var packed = load("res://assets/characters/gojo_satoru_game.glb")
	if packed == null:
		printerr("FAILED TO LOAD gojo_satoru_game.glb")
		quit(1)
		return
	var root = packed.instantiate()
	var meshes: Array = []
	var skeletons: Array = []
	var anims: Array = []
	_walk(root, meshes, skeletons, anims)
	print("GODOT IMPORT OK -> Meshes:", meshes.size(), meshes)
	for s in skeletons:
		print("GODOT SKELETON:", s.name, "bones=", s.get_bone_count(), "head_idx=", s.find_bone("Head"), "r_index=", s.find_bone("RightIndexDistal"))
	for a in anims:
		print("GODOT ANIMATION_PLAYER:", a.name, "anims=", a.get_animation_list())
	if meshes.size() < 7 or skeletons.size() == 0:
		printerr("MISSING MESHES OR SKELETON IN GLB!")
		quit(1)
		return
	root.free()
	quit(0)

func _walk(node: Node, meshes: Array, skeletons: Array, anims: Array) -> void:
	if node is MeshInstance3D:
		meshes.append(node.name)
	elif node is Skeleton3D:
		skeletons.append(node)
	elif node is AnimationPlayer:
		anims.append(node)
	for c in node.get_children():
		_walk(c, meshes, skeletons, anims)
