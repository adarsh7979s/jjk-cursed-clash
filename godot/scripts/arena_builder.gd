extends Node3D
class_name ArenaBuilder

func _ready() -> void:
	_setup_sky_and_lighting()
	_build_courtyard_floor()
	_build_perimeter_walls_and_gate()
	_build_lanterns_and_trees()
	_spawn_training_dummies()
	_spawn_gojo_and_hud()

func _setup_sky_and_lighting() -> void:
	var env := Environment.new()
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.18, 0.34, 0.58)
	sky_mat.sky_horizon_color = Color(0.86, 0.68, 0.54)
	sky_mat.ground_bottom_color = Color(0.14, 0.16, 0.20)
	sky_mat.ground_horizon_color = Color(0.45, 0.40, 0.38)
	sky_mat.sun_angle_max = 32.0
	sky.sky_material = sky_mat
	env.sky = sky
	env.background_mode = Environment.BG_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.glow_enabled = true
	env.glow_intensity = 0.55
	env.glow_bloom = 0.25
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.72

	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)

	var sun := DirectionalLight3D.new()
	sun.light_color = Color(1.0, 0.92, 0.80)
	sun.light_energy = 1.65
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 45.0
	sun.rotation_degrees = Vector3(-42.0, 32.0, 0.0)
	add_child(sun)

	# Cool atmospheric rim fill so Gojo's navy coat & silver hair stay crisp against stone
	var fill := DirectionalLight3D.new()
	fill.light_color = Color(0.70, 0.84, 1.0)
	fill.light_energy = 0.45
	fill.rotation_degrees = Vector3(-28.0, -145.0, 0.0)
	add_child(fill)

func _build_courtyard_floor() -> void:
	# Generate procedural tiled stone courtyard texture cleanly
	var img := Image.create(512, 512, false, Image.FORMAT_RGB8)
	for y in range(512):
		for x in range(512):
			var gx := (x % 64)
			var gy := (y % 64)
			var is_grout := (gx < 3 or gy < 3)
			var tx := x / 64
			var ty := y / 64
			var h := float((tx * 37 + ty * 91) % 17) / 17.0
			var grain := float(((x * 13 ^ y * 29) & 15)) / 255.0
			var c := 0.16 if is_grout else (0.31 + h * 0.07 + grain * 0.4)
			img.set_pixel(x, y, Color(c * 0.96, c * 0.97, c * 1.02))
	var tex := ImageTexture.create_from_image(img)

	var ground_body := StaticBody3D.new()
	ground_body.collision_layer = 3
	add_child(ground_body)
	var gcol := CollisionShape3D.new()
	var gbox := BoxShape3D.new()
	gbox.size = Vector3(34.0, 0.4, 34.0)
	gcol.shape = gbox
	gcol.position = Vector3(0, -0.2, 0)
	ground_body.add_child(gcol)

	var gmesh := MeshInstance3D.new()
	var gm := BoxMesh.new()
	gm.size = Vector3(34.0, 0.4, 34.0)
	gmesh.mesh = gm
	gmesh.position = Vector3(0, -0.2, 0)
	var gmat := StandardMaterial3D.new()
	gmat.albedo_texture = tex
	gmat.uv1_scale = Vector3(12, 12, 12)
	gmat.roughness = 0.88
	gmesh.material_override = gmat
	ground_body.add_child(gmesh)

	# Central raised Jujutsu Sparring Plaza Ring
	var ring := MeshInstance3D.new()
	var rcyl := CylinderMesh.new()
	rcyl.top_radius = 6.2
	rcyl.bottom_radius = 6.5
	rcyl.height = 0.08
	rcyl.radial_segments = 48
	ring.mesh = rcyl
	ring.position = Vector3(0, 0.04, 0)
	var rmat := StandardMaterial3D.new()
	rmat.albedo_color = Color(0.24, 0.26, 0.30)
	rmat.roughness = 0.84
	ring.material_override = rmat
	add_child(ring)

	# Glowing Cursed Energy Boundary Ring around sparring circle
	var trim := MeshInstance3D.new()
	var tmesh := TorusMesh.new()
	tmesh.inner_radius = 5.95
	tmesh.outer_radius = 6.08
	tmesh.rings = 48
	trim.mesh = tmesh
	trim.position = Vector3(0, 0.08, 0)
	var tmat := StandardMaterial3D.new()
	tmat.albedo_color = Color(0.18, 0.56, 0.78)
	tmat.emission_enabled = true
	tmat.emission = Color(0.16, 0.72, 1.0)
	tmat.emission_energy_multiplier = 0.85
	trim.material_override = tmat
	add_child(trim)

func _build_perimeter_walls_and_gate() -> void:
	# Low stone & timber courtyard perimeter walls with collisions
	var wall_mat := StandardMaterial3D.new()
	wall_mat.albedo_color = Color(0.28, 0.27, 0.29)
	wall_mat.roughness = 0.90
	var roof_mat := StandardMaterial3D.new()
	roof_mat.albedo_color = Color(0.16, 0.19, 0.24)
	roof_mat.roughness = 0.75

	for spec in [
		[Vector3(0, 1.1, 14.5), Vector3(30.0, 2.2, 0.8)],
		[Vector3(-14.8, 1.1, 0), Vector3(0.8, 2.2, 29.0)],
		[Vector3(14.8, 1.1, 0), Vector3(0.8, 2.2, 29.0)],
		[Vector3(-8.5, 1.1, -14.5), Vector3(13.0, 2.2, 0.8)],
		[Vector3(8.5, 1.1, -14.5), Vector3(13.0, 2.2, 0.8)],
	]:
		var pos: Vector3 = spec[0]
		var sz: Vector3 = spec[1]
		var sb := StaticBody3D.new()
		sb.collision_layer = 3  # Layer 1 (player) + Layer 2 (camera spring arm)
		sb.position = pos
		add_child(sb)
		var cs := CollisionShape3D.new()
		var bs := BoxShape3D.new()
		bs.size = sz
		cs.shape = bs
		sb.add_child(cs)
		var mi := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = sz
		mi.mesh = bm
		mi.material_override = wall_mat
		sb.add_child(mi)
		# Dark slate coping cap
		var cap := MeshInstance3D.new()
		var cm := BoxMesh.new()
		cm.size = Vector3(sz.x + 0.25, 0.22, sz.z + 0.25)
		cap.mesh = cm
		cap.position = Vector3(0, sz.y * 0.5 + 0.11, 0)
		cap.material_override = roof_mat
		sb.add_child(cap)

	# North Torii Gate Entry Archway at z = -12.8
	var torii := Node3D.new()
	torii.position = Vector3(0, 0, -12.8)
	add_child(torii)
	var vermilion := StandardMaterial3D.new()
	vermilion.albedo_color = Color(0.68, 0.16, 0.12)
	vermilion.roughness = 0.58
	var dark_wood := StandardMaterial3D.new()
	dark_wood.albedo_color = Color(0.11, 0.11, 0.14)
	dark_wood.roughness = 0.55

	for px in [-2.4, 2.4]:
		var col_p := MeshInstance3D.new()
		var pm := CylinderMesh.new()
		pm.top_radius = 0.22
		pm.bottom_radius = 0.26
		pm.height = 5.4
		col_p.mesh = pm
		col_p.position = Vector3(px, 2.7, 0)
		col_p.material_override = vermilion
		torii.add_child(col_p)

		var plinth := MeshInstance3D.new()
		var plm := CylinderMesh.new()
		plm.top_radius = 0.34
		plm.bottom_radius = 0.38
		plm.height = 0.45
		plinth.mesh = plm
		plinth.position = Vector3(px, 0.22, 0)
		plinth.material_override = dark_wood
		torii.add_child(plinth)

	# Kasagi top lintel & Nuki crossbeam
	var nuki := MeshInstance3D.new()
	var nm := BoxMesh.new()
	nm.size = Vector3(6.4, 0.26, 0.26)
	nuki.mesh = nm
	nuki.position = Vector3(0, 4.35, 0)
	nuki.material_override = vermilion
	torii.add_child(nuki)

	var kasagi := MeshInstance3D.new()
	var km := BoxMesh.new()
	km.size = Vector3(7.6, 0.38, 0.48)
	kasagi.mesh = km
	kasagi.position = Vector3(0, 5.45, 0)
	kasagi.material_override = dark_wood
	torii.add_child(kasagi)

	# Stepped stone shrine path extending beyond the North Torii archway
	for si in range(5):
		var step := MeshInstance3D.new()
		var sm := BoxMesh.new()
		sm.size = Vector3(5.6, 0.28, 1.2)
		step.mesh = sm
		step.position = Vector3(0, 0.14 + float(si) * 0.24, -1.6 - float(si) * 1.1)
		step.material_override = wall_mat
		torii.add_child(step)
	# Distant dojo pavilion silhouette atop the steps
	var pav := MeshInstance3D.new()
	var pvm := BoxMesh.new()
	pvm.size = Vector3(11.0, 4.2, 6.0)
	pav.mesh = pvm
	pav.position = Vector3(0, 3.0, -10.5)
	pav.material_override = wall_mat
	torii.add_child(pav)
	var pav_roof := MeshInstance3D.new()
	var prm := CylinderMesh.new()
	prm.top_radius = 1.2
	prm.bottom_radius = 7.6
	prm.height = 2.0
	prm.radial_segments = 4
	pav_roof.mesh = prm
	pav_roof.position = Vector3(0, 6.1, -10.5)
	pav_roof.rotation_degrees.y = 45.0
	pav_roof.material_override = roof_mat
	torii.add_child(pav_roof)

func _build_lanterns_and_trees() -> void:
	var stone := StandardMaterial3D.new()
	stone.albedo_color = Color(0.38, 0.38, 0.40)
	stone.roughness = 0.88
	var amber := StandardMaterial3D.new()
	amber.albedo_color = Color(1.0, 0.82, 0.45)
	amber.emission_enabled = true
	amber.emission = Color(1.0, 0.72, 0.32)
	amber.emission_energy_multiplier = 2.6

	for pos in [Vector3(-4.8, 0, -9.2), Vector3(4.8, 0, -9.2), Vector3(-9.0, 0, 5.0), Vector3(9.0, 0, 5.0)]:
		var lan := StaticBody3D.new()
		lan.position = pos
		add_child(lan)
		var cs := CollisionShape3D.new()
		var bs := BoxShape3D.new()
		bs.size = Vector3(0.7, 2.2, 0.7)
		cs.shape = bs
		cs.position = Vector3(0, 1.1, 0)
		lan.add_child(cs)

		var post := MeshInstance3D.new()
		var pm := CylinderMesh.new()
		pm.top_radius = 0.18
		pm.bottom_radius = 0.28
		pm.height = 1.4
		post.mesh = pm
		post.position = Vector3(0, 0.7, 0)
		post.material_override = stone
		lan.add_child(post)

		var box := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.42, 0.42, 0.42)
		box.mesh = bm
		box.position = Vector3(0, 1.62, 0)
		box.material_override = amber
		lan.add_child(box)

		var roof := MeshInstance3D.new()
		var rm := CylinderMesh.new()
		rm.top_radius = 0.06
		rm.bottom_radius = 0.46
		rm.height = 0.32
		rm.radial_segments = 4
		roof.mesh = rm
		roof.position = Vector3(0, 1.98, 0)
		roof.rotation_degrees.y = 45.0
		roof.material_override = stone
		lan.add_child(roof)

		var light := OmniLight3D.new()
		light.light_color = Color(1.0, 0.78, 0.42)
		light.light_energy = 1.35
		light.omni_range = 7.0
		light.position = Vector3(0, 1.65, 0)
		lan.add_child(light)

	# Stylized courtyard pine/sakura canopy trees at outer corners
	var trunk_m := StandardMaterial3D.new()
	trunk_m.albedo_color = Color(0.24, 0.16, 0.12)
	var leaf_m := StandardMaterial3D.new()
	leaf_m.albedo_color = Color(0.18, 0.32, 0.20)
	leaf_m.roughness = 0.85

	for tpos in [Vector3(-11.5, 0, -10.5), Vector3(11.5, 0, -10.5), Vector3(-11.5, 0, 11.0), Vector3(11.5, 0, 11.0)]:
		var tree := Node3D.new()
		tree.position = tpos
		add_child(tree)
		var tr := MeshInstance3D.new()
		var tm := CylinderMesh.new()
		tm.top_radius = 0.22
		tm.bottom_radius = 0.35
		tm.height = 3.2
		tr.mesh = tm
		tr.position = Vector3(0, 1.6, 0)
		tr.material_override = trunk_m
		tree.add_child(tr)
		for ci in [[Vector3(0, 3.6, 0), 1.6], [Vector3(0.8, 3.1, 0.4), 1.15], [Vector3(-0.7, 3.2, -0.3), 1.2]]:
			var lf := MeshInstance3D.new()
			var lm := SphereMesh.new()
			lm.radius = ci[1]
			lm.height = ci[1] * 1.4
			lf.mesh = lm
			lf.position = ci[0]
			lf.material_override = leaf_m
			tree.add_child(lf)

func _spawn_training_dummies() -> void:
	for pos in [Vector3(0.0, 0.0, -3.4), Vector3(-3.6, 0.0, -1.8), Vector3(3.6, 0.0, -1.8)]:
		var d := TrainingDummy.new()
		d.position = pos
		add_child(d)

func _spawn_gojo_and_hud() -> void:
	var gojo := GojoController.new()
	gojo.position = Vector3(0.0, 0.05, 1.4)
	add_child(gojo)

	var hud := CombatHud.new()
	add_child(hud)
	hud.setup(gojo)

	if OS.get_environment("JJK_AUTO_QA") == "1":
		_run_auto_qa(gojo, hud)

func _run_auto_qa(gojo: GojoController, hud: CombatHud) -> void:
	var qa_dir := "res://qa_shots"
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(qa_dir))
	await get_tree().process_frame
	await get_tree().process_frame
	for a_name in gojo.anim_player.get_animation_list():
		print("GODOT ANIM LIST ITEM:", a_name)

	# 1. Idle hero shot in courtyard with full HUD
	await get_tree().create_timer(0.35).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(ProjectSettings.globalize_path(qa_dir + "/qa_01_courtyard_idle.png"))

	# 2. Walk forward using HUD movement button simulation toward north dummy
	hud.hold_up = true
	await get_tree().create_timer(0.65).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(ProjectSettings.globalize_path(qa_dir + "/qa_02_walk_toward_dummy.png"))
	hud.hold_up = false

	# 3. Walk closer, orbit camera to crisp 3/4 combat view, and trigger Fist Punch -> capture impact!
	hud.hold_up = true
	await get_tree().create_timer(0.65).timeout
	hud.hold_up = false
	gojo.cam_yaw = 0.78
	gojo.cam_pitch = -0.18
	gojo._apply_camera_rot()
	gojo.trigger_punch()
	await get_tree().create_timer(0.24).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(ProjectSettings.globalize_path(qa_dir + "/qa_03_punch_impact.png"))

	# 4. Toggle Six Eyes Unmasked & Kick button -> capture High Kick + Unmasked Six Eyes cleanly
	await get_tree().create_timer(0.45).timeout
	gojo.toggle_mask()
	gojo.cam_yaw = -0.85
	gojo.cam_pitch = -0.16
	gojo._apply_camera_rot()
	gojo.trigger_kick()
	await get_tree().create_timer(0.32).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(ProjectSettings.globalize_path(qa_dir + "/qa_04_kick_unmasked.png"))
	print("AUTO QA SCREENSHOTS SAVED OK")
	get_tree().quit(0)
