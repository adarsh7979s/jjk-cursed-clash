extends StaticBody3D
class_name TrainingDummy

var pivot: Node3D
var hit_flash_mat: StandardMaterial3D
var tilt_rot := Vector2.ZERO
var tilt_vel := Vector2.ZERO
var flash_timer := 0.0

func _ready() -> void:
	add_to_group("attack_targets")
	_build_visual()

func _build_visual() -> void:
	# Collision capsule so Gojo cannot walk directly through the training post
	var col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.34
	cap.height = 1.9
	col.shape = cap
	col.position = Vector3(0.0, 0.95, 0.0)
	add_child(col)

	# Weighted granite pedestal base (remains stationary)
	var base := MeshInstance3D.new()
	var base_cyl := CylinderMesh.new()
	base_cyl.top_radius = 0.42
	base_cyl.bottom_radius = 0.48
	base_cyl.height = 0.18
	base.mesh = base_cyl
	base.position = Vector3(0, 0.09, 0)
	var stone_mat := StandardMaterial3D.new()
	stone_mat.albedo_color = Color(0.24, 0.25, 0.28)
	stone_mat.roughness = 0.86
	base.material_override = stone_mat
	add_child(base)

	# Spring-loaded pivot at base
	pivot = Node3D.new()
	pivot.position = Vector3(0, 0.18, 0)
	add_child(pivot)

	# Hardwood timber pole
	var wood_mat := StandardMaterial3D.new()
	wood_mat.albedo_color = Color(0.32, 0.20, 0.12)
	wood_mat.roughness = 0.78
	var pole := MeshInstance3D.new()
	var pole_m := CylinderMesh.new()
	pole_m.top_radius = 0.11
	pole_m.bottom_radius = 0.13
	pole_m.height = 1.65
	pole.mesh = pole_m
	pole.position = Vector3(0, 0.82, 0)
	pole.material_override = wood_mat
	pivot.add_child(pole)

	# Cross arm beam
	var arm := MeshInstance3D.new()
	var arm_m := BoxMesh.new()
	arm_m.size = Vector3(0.92, 0.11, 0.11)
	arm.mesh = arm_m
	arm.position = Vector3(0, 1.24, 0)
	arm.material_override = wood_mat
	pivot.add_child(arm)

	# Woven straw/leather strike wraps (head + torso pads) with cursed-hit glow override
	hit_flash_mat = StandardMaterial3D.new()
	hit_flash_mat.albedo_color = Color(0.76, 0.65, 0.44)
	hit_flash_mat.roughness = 0.90
	hit_flash_mat.emission_enabled = true
	hit_flash_mat.emission = Color(0.15, 0.82, 1.0)
	hit_flash_mat.emission_energy_multiplier = 0.0

	var chest_pad := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.25
	cm.bottom_radius = 0.23
	cm.height = 0.54
	chest_pad.mesh = cm
	chest_pad.position = Vector3(0, 1.08, 0)
	chest_pad.material_override = hit_flash_mat
	pivot.add_child(chest_pad)

	var head_pad := MeshInstance3D.new()
	var hm := SphereMesh.new()
	hm.radius = 0.19
	hm.height = 0.36
	head_pad.mesh = hm
	head_pad.position = Vector3(0, 1.56, 0)
	head_pad.material_override = hit_flash_mat
	pivot.add_child(head_pad)

	# Crimson Jujutsu sealing talisman strip pinned on torso
	var tag := MeshInstance3D.new()
	var tm := BoxMesh.new()
	tm.size = Vector3(0.09, 0.28, 0.02)
	tag.mesh = tm
	tag.position = Vector3(0.06, 1.08, 0.25)
	var tag_mat := StandardMaterial3D.new()
	tag_mat.albedo_color = Color(0.86, 0.82, 0.72)
	tag_mat.roughness = 0.7
	tag.material_override = tag_mat
	pivot.add_child(tag)

func _process(delta: float) -> void:
	# Critically damped spring recoil on strike
	var stiffness := 115.0
	var damping := 11.5
	var acc := -tilt_rot * stiffness - tilt_vel * damping
	tilt_vel += acc * delta
	tilt_rot += tilt_vel * delta
	pivot.rotation = Vector3(tilt_rot.x, 0.0, tilt_rot.y)

	if flash_timer > 0.0:
		flash_timer = max(0.0, flash_timer - delta)
		hit_flash_mat.emission_energy_multiplier = (flash_timer / 0.25) * 2.2

func take_hit(impulse_dir: Vector3, dmg: int, label_text: String, hit_pos: Vector3) -> void:
	# Convert horizontal impact vector into spring tilt impulse (rotate forward around X/Z)
	var flat := Vector3(impulse_dir.x, 0.0, impulse_dir.z).normalized()
	var kick_str := 7.2 if "KICK" in label_text else 5.0
	tilt_vel += Vector2(flat.z * kick_str, -flat.x * kick_str)
	flash_timer = 0.25
	_spawn_ce_impact(hit_pos, dmg, label_text)

func _spawn_ce_impact(hit_pos: Vector3, dmg: int, label_text: String) -> void:
	var root := get_tree().current_scene
	if root == null:
		return
	# Glowing sky-cyan Cursed Energy shockwave sphere (add_child FIRST before setting global_position!)
	var orb := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.085
	sm.height = 0.17
	orb.mesh = sm
	var om := StandardMaterial3D.new()
	om.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	om.albedo_color = Color(0.28, 0.88, 1.0, 0.82)
	om.emission_enabled = true
	om.emission = Color(0.22, 0.85, 1.0)
	om.emission_energy_multiplier = 2.8
	orb.material_override = om
	root.add_child(orb)
	orb.global_position = hit_pos

	var tw := orb.create_tween()
	tw.set_parallel(true)
	tw.tween_property(orb, "scale", Vector3.ONE * 2.4, 0.22).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tw.tween_property(om, "albedo_color:a", 0.0, 0.22)
	tw.chain().tween_callback(orb.queue_free)

	# Crisp compact floating 3D Damage Text
	var lbl := Label3D.new()
	lbl.text = "%d  %s" % [dmg, label_text]
	lbl.font_size = 34
	lbl.pixel_size = 0.0024
	lbl.outline_size = 8
	lbl.modulate = Color(0.45, 0.94, 1.0) if "KICK" in label_text else Color(1.0, 0.92, 0.45)
	lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	lbl.no_depth_test = true
	root.add_child(lbl)
	lbl.global_position = global_position + Vector3(0.0, 1.85, 0.0)

	var tw2 := lbl.create_tween()
	tw2.set_parallel(true)
	tw2.tween_property(lbl, "global_position:y", global_position.y + 2.45, 0.65).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	tw2.tween_property(lbl, "modulate:a", 0.0, 0.65).set_delay(0.18)
	tw2.chain().tween_callback(lbl.queue_free)
