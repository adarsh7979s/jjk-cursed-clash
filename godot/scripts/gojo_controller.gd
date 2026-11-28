extends CharacterBody3D
class_name GojoController

signal state_changed(state_text: String, mask_on: bool)
signal combo_hit(hit_count: int, dmg: int, label_text: String)

const WALK_SPEED := 3.4
const RUN_SPEED := 6.8
const JUMP_VELOCITY := 5.8
const GRAVITY := 16.5

var ui_move_vec := Vector2.ZERO
var sprint_toggle := false
var masked := true
var cam_yaw := -0.25
var cam_pitch := -0.20
var cam_dist := 3.45
var dragging_cam := false

var combo_step := 0
var combo_reset_timer := 0.0
var attack_lock_timer := 0.0
var emote_timer := 0.0
var dash_timer := 0.0
var dash_dir := Vector3.ZERO
var hit_count := 0
var hit_combo_timer := 0.0

var rig_root: Node3D
var anim_player: AnimationPlayer
var skeleton: Skeleton3D
var cam_pivot: Node3D
var spring_arm: SpringArm3D
var camera: Camera3D
var six_eyes_light: OmniLight3D
var ce_aura_ring: MeshInstance3D

var mesh_blindfold: Node3D
var mesh_hair_masked: Node3D
var mesh_hair_unmasked: Node3D

func _ready() -> void:
	_setup_collision()
	_setup_camera()
	_load_gojo_model()
	_set_masked(true)

func _setup_collision() -> void:
	var col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.34
	cap.height = 1.86
	col.shape = cap
	col.position = Vector3(0, 0.93, 0)
	add_child(col)

func _setup_camera() -> void:
	cam_pivot = Node3D.new()
	cam_pivot.position = Vector3(0.0, 1.46, 0.0)
	add_child(cam_pivot)

	spring_arm = SpringArm3D.new()
	spring_arm.spring_length = cam_dist
	spring_arm.margin = 0.25
	# Only collide camera spring arm with layer 2 (outer arena perimeter walls), never training dummies!
	spring_arm.collision_mask = 2
	cam_pivot.add_child(spring_arm)

	camera = Camera3D.new()
	camera.fov = 56.0
	camera.current = true
	spring_arm.add_child(camera)
	_apply_camera_rot()

func _load_gojo_model() -> void:
	var packed := load("res://assets/characters/gojo_satoru_game.glb")
	if packed == null:
		printerr("Could not load res://assets/characters/gojo_satoru_game.glb")
		return
	rig_root = packed.instantiate()
	# Rotate Gojo +Z forward cleanly away from initial camera (-Z view toward +Z arena)
	rig_root.rotation.y = PI
	add_child(rig_root)

	anim_player = _find_node_type(rig_root, "AnimationPlayer") as AnimationPlayer
	skeleton = _find_node_type(rig_root, "Skeleton3D") as Skeleton3D
	mesh_blindfold = rig_root.find_child("Gojo_Blindfold", true, false) as Node3D
	mesh_hair_masked = rig_root.find_child("Gojo_Hair_Masked", true, false) as Node3D
	mesh_hair_unmasked = rig_root.find_child("Gojo_Hair_Unmasked", true, false) as Node3D

	if anim_player:
		# Ensure Idle, Walk, Run animations loop smoothly!
		for loop_name in ["Idle", "Walk", "Run"]:
			if anim_player.has_animation(loop_name):
				var anim := anim_player.get_animation(loop_name)
				anim.loop_mode = Animation.LOOP_LINEAR
		if anim_player.has_animation("Idle"):
			anim_player.play("Idle")

	# Subtle glowing Six Eyes point light near face (enabled when unmasked!)
	six_eyes_light = OmniLight3D.new()
	six_eyes_light.light_color = Color(0.25, 0.88, 1.0)
	six_eyes_light.light_energy = 0.55
	six_eyes_light.omni_range = 1.6
	six_eyes_light.position = Vector3(0, 1.70, 0.28)
	rig_root.add_child(six_eyes_light)

	# Grounded Cursed Energy ring beneath feet on dashes/attacks
	ce_aura_ring = MeshInstance3D.new()
	var tm := TorusMesh.new()
	tm.inner_radius = 0.42
	tm.outer_radius = 0.56
	ce_aura_ring.mesh = tm
	var ring_mat := StandardMaterial3D.new()
	ring_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ring_mat.albedo_color = Color(0.25, 0.85, 1.0, 0.0)
	ring_mat.emission_enabled = true
	ring_mat.emission = Color(0.20, 0.82, 1.0)
	ring_mat.emission_energy_multiplier = 3.0
	ce_aura_ring.material_override = ring_mat
	ce_aura_ring.position = Vector3(0, 0.04, 0)
	add_child(ce_aura_ring)

func _find_node_type(node: Node, type_name: String) -> Node:
	if node.get_class() == type_name:
		return node
	for ch in node.get_children():
		var found := _find_node_type(ch, type_name)
		if found != null:
			return found
	return null

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT or mb.button_index == MOUSE_BUTTON_RIGHT:
			dragging_cam = mb.pressed
		elif mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			cam_dist = clamp(cam_dist - 0.35, 2.1, 6.2)
			spring_arm.spring_length = cam_dist
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			cam_dist = clamp(cam_dist + 0.35, 2.1, 6.2)
			spring_arm.spring_length = cam_dist
	elif event is InputEventMouseMotion and dragging_cam:
		var mm := event as InputEventMouseMotion
		cam_yaw -= mm.relative.x * 0.0055
		cam_pitch = clamp(cam_pitch - mm.relative.y * 0.0045, -1.05, 0.35)
		_apply_camera_rot()
	elif event is InputEventScreenDrag:
		var sd := event as InputEventScreenDrag
		cam_yaw -= sd.relative.x * 0.006
		cam_pitch = clamp(cam_pitch - sd.relative.y * 0.005, -1.05, 0.35)
		_apply_camera_rot()
	elif event.is_action_pressed("attack_punch"):
		trigger_punch()
	elif event.is_action_pressed("attack_kick"):
		trigger_kick()
	elif event.is_action_pressed("jump"):
		trigger_jump()
	elif event.is_action_pressed("toggle_mask"):
		toggle_mask()
	elif event.is_action_pressed("unlimited_void"):
		trigger_unlimited_void()

func _apply_camera_rot() -> void:
	cam_pivot.rotation = Vector3(cam_pitch, cam_yaw, 0.0)

func set_ui_move(dir: Vector2) -> void:
	ui_move_vec = dir

func toggle_sprint() -> bool:
	sprint_toggle = !sprint_toggle
	return sprint_toggle

func toggle_mask() -> void:
	_set_masked(!masked)

func _set_masked(val: bool) -> void:
	masked = val
	if mesh_blindfold:
		mesh_blindfold.visible = masked
	if mesh_hair_masked:
		mesh_hair_masked.visible = masked
	if mesh_hair_unmasked:
		mesh_hair_unmasked.visible = !masked
	if six_eyes_light:
		six_eyes_light.visible = !masked
	emit_signal("state_changed", "MASKED" if masked else "SIX EYES", masked)

func trigger_jump() -> void:
	if is_on_floor() and attack_lock_timer <= 0.0:
		velocity.y = JUMP_VELOCITY
		emote_timer = 0.0
		if anim_player and anim_player.has_animation("Jump"):
			anim_player.play("Jump", 0.08)

func trigger_dash() -> void:
	if dash_timer > 0.0:
		return
	var fwd := _get_move_or_facing_dir()
	dash_dir = fwd.normalized()
	dash_timer = 0.20
	attack_lock_timer = max(attack_lock_timer, 0.16)
	emote_timer = 0.0
	_pulse_ce_ring(Color(0.28, 0.88, 1.0, 0.85), 1.65)

func trigger_unlimited_void() -> void:
	if attack_lock_timer > 0.0:
		return
	emote_timer = 2.0
	if masked:
		_set_masked(false)
	if anim_player and anim_player.has_animation("Unlimited_Void"):
		anim_player.play("Unlimited_Void", 0.15)
	_pulse_ce_ring(Color(0.32, 0.92, 1.0, 0.95), 2.3)
	emit_signal("state_changed", "UNLIMITED VOID", masked)

func trigger_punch() -> void:
	if attack_lock_timer > 0.10:
		return
	emote_timer = 0.0
	_face_nearest_target(3.6)

	var is_combo2 := (combo_step == 1 and combo_reset_timer > 0.0)
	combo_step = 0 if is_combo2 else 1
	combo_reset_timer = 0.85
	attack_lock_timer = 0.44

	var anim_name := "Punch_Cross" if is_combo2 else "Punch_Jab"
	if anim_player and anim_player.has_animation(anim_name):
		anim_player.play(anim_name, 0.06)

	# Forward micro-lunge + timed hand strike
	var fwd := _get_rig_forward()
	velocity.x = fwd.x * 2.6
	velocity.z = fwd.z * 2.6
	_pulse_ce_ring(Color(0.35, 0.85, 1.0, 0.72), 1.35)
	_schedule_strike_check(0.20, 2.25, 120 if !is_combo2 else 165, "CURSED CROSS!" if is_combo2 else "PUNCH!", is_combo2)

func trigger_kick() -> void:
	if attack_lock_timer > 0.10:
		return
	emote_timer = 0.0
	_face_nearest_target(3.8)
	combo_step = 0
	attack_lock_timer = 0.56

	if anim_player and anim_player.has_animation("Kick_Roundhouse"):
		anim_player.play("Kick_Roundhouse", 0.07)

	var fwd := _get_rig_forward()
	velocity.x = fwd.x * 3.1
	velocity.z = fwd.z * 3.1
	_pulse_ce_ring(Color(0.20, 0.75, 1.0, 0.88), 1.8)
	_schedule_strike_check(0.28, 2.55, 220, "HEAVY KICK!", false)

func _schedule_strike_check(delay: float, reach: float, dmg: int, tag: String, left_hand: bool) -> void:
	var t := get_tree().create_timer(delay)
	t.timeout.connect(func():
		if not is_inside_tree():
			return
		var fwd := _get_rig_forward()
		var strike_origin := global_position + Vector3(0, 1.15, 0) + fwd * 0.72
		if skeleton:
			var bone_name := "RightFoot" if "KICK" in tag else ("LeftHand" if left_hand else "RightHand")
			var bidx := skeleton.find_bone(bone_name)
			if bidx >= 0:
				strike_origin = skeleton.global_transform * skeleton.get_bone_global_pose(bidx).origin
		_spawn_limb_flash(strike_origin)
		_hit_targets_in_arc(fwd, reach, dmg, tag, strike_origin)
	)

func _hit_targets_in_arc(fwd: Vector3, reach: float, dmg: int, tag: String, hit_pos: Vector3) -> void:
	var did_hit := false
	for node in get_tree().get_nodes_in_group("attack_targets"):
		if not (node is Node3D):
			continue
		var tgt := node as Node3D
		var to_tgt := tgt.global_position - global_position
		to_tgt.y = 0.0
		var dist := to_tgt.length()
		if dist <= reach:
			var dot := fwd.dot(to_tgt.normalized()) if dist > 0.05 else 1.0
			if dot > 0.15 or dist < 1.35:
				did_hit = true
				var impact := tgt.global_position + Vector3(0, 1.20, 0)
				if "KICK" in tag:
					impact = tgt.global_position + Vector3(0, 1.35, 0)
				tgt.call("take_hit", fwd, dmg, tag, (impact + hit_pos) * 0.5)
	if did_hit:
		hit_count += 1
		hit_combo_timer = 2.4
		emit_signal("combo_hit", hit_count, dmg, tag)
		# Micro camera kick shake (via h_offset / v_offset so SpringArm3D distance z stays untouched!)
		var tw := camera.create_tween()
		tw.set_parallel(true)
		tw.tween_property(camera, "h_offset", randf_range(-0.05, 0.05), 0.04)
		tw.tween_property(camera, "v_offset", randf_range(-0.04, 0.04), 0.04)
		tw.chain().tween_property(camera, "h_offset", 0.0, 0.10)
		tw.parallel().tween_property(camera, "v_offset", 0.0, 0.10)

func _face_nearest_target(max_dist: float) -> void:
	var best: Node3D = null
	var best_d := max_dist
	for node in get_tree().get_nodes_in_group("attack_targets"):
		if node is Node3D:
			var d := global_position.distance_to((node as Node3D).global_position)
			if d < best_d:
				best_d = d
				best = node as Node3D
	if best and rig_root:
		var delta := best.global_position - global_position
		rig_root.rotation.y = atan2(delta.x, delta.z)

func _get_rig_forward() -> Vector3:
	if rig_root:
		return Vector3(sin(rig_root.rotation.y), 0.0, cos(rig_root.rotation.y)).normalized()
	return Vector3(0, 0, -1)

func _get_move_or_facing_dir() -> Vector3:
	var raw := _read_move_input()
	if raw.length() > 0.1:
		return _camera_rel_dir(raw)
	return _get_rig_forward()

func _read_move_input() -> Vector2:
	var kb := Vector2(
		Input.get_action_strength("move_right") - Input.get_action_strength("move_left"),
		Input.get_action_strength("move_back") - Input.get_action_strength("move_forward")
	)
	var combined := kb + ui_move_vec
	if combined.length() > 1.0:
		combined = combined.normalized()
	return combined

func _camera_rel_dir(inp: Vector2) -> Vector3:
	var cam_fwd := Vector3(-sin(cam_yaw), 0.0, -cos(cam_yaw)).normalized()
	var cam_right := Vector3(cos(cam_yaw), 0.0, -sin(cam_yaw)).normalized()
	return (cam_right * inp.x - cam_fwd * inp.y).normalized()

func _spawn_limb_flash(pos: Vector3) -> void:
	var root := get_tree().current_scene
	if root == null:
		return
	var sp := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.07
	sm.height = 0.14
	sp.mesh = sm
	var m := StandardMaterial3D.new()
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.albedo_color = Color(0.45, 0.92, 1.0, 0.80)
	m.emission_enabled = true
	m.emission = Color(0.25, 0.85, 1.0)
	m.emission_energy_multiplier = 2.6
	sp.material_override = m
	root.add_child(sp)
	sp.global_position = pos
	var tw := sp.create_tween()
	tw.set_parallel(true)
	tw.tween_property(sp, "scale", Vector3.ONE * 1.9, 0.16)
	tw.tween_property(m, "albedo_color:a", 0.0, 0.16)
	tw.chain().tween_callback(sp.queue_free)

func _pulse_ce_ring(col: Color, target_scale: float) -> void:
	if ce_aura_ring == null:
		return
	var mat := ce_aura_ring.material_override as StandardMaterial3D
	mat.albedo_color = col
	ce_aura_ring.scale = Vector3(0.4, 1.0, 0.4)
	var tw := ce_aura_ring.create_tween()
	tw.set_parallel(true)
	tw.tween_property(ce_aura_ring, "scale", Vector3(target_scale, 1.0, target_scale), 0.28).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tw.tween_property(mat, "albedo_color:a", 0.0, 0.28)

func _physics_process(delta: float) -> void:
	if combo_reset_timer > 0.0:
		combo_reset_timer = max(0.0, combo_reset_timer - delta)
	if attack_lock_timer > 0.0:
		attack_lock_timer = max(0.0, attack_lock_timer - delta)
	if emote_timer > 0.0:
		emote_timer = max(0.0, emote_timer - delta)
	if hit_combo_timer > 0.0:
		hit_combo_timer = max(0.0, hit_combo_timer - delta)
		if hit_combo_timer == 0.0:
			hit_count = 0

	if not is_on_floor():
		velocity.y -= GRAVITY * delta

	var inp := _read_move_input()
	var is_sprinting := sprint_toggle or Input.is_action_pressed("sprint")

	if dash_timer > 0.0:
		dash_timer = max(0.0, dash_timer - delta)
		velocity.x = dash_dir.x * 13.5
		velocity.z = dash_dir.z * 13.5
	elif attack_lock_timer > 0.0:
		velocity.x = move_toward(velocity.x, 0.0, 12.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, 12.0 * delta)
	elif inp.length() > 0.12:
		emote_timer = 0.0
		var move_dir := _camera_rel_dir(inp)
		var speed := RUN_SPEED if is_sprinting else WALK_SPEED
		velocity.x = move_dir.x * speed
		velocity.z = move_dir.z * speed
		if rig_root:
			var target_yaw := atan2(move_dir.x, move_dir.z)
			rig_root.rotation.y = lerp_angle(rig_root.rotation.y, target_yaw, 12.0 * delta)
	else:
		velocity.x = move_toward(velocity.x, 0.0, 18.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, 18.0 * delta)

	move_and_slide()
	_update_locomotion_anim(inp, is_sprinting)

func _update_locomotion_anim(inp: Vector2, is_sprinting: bool) -> void:
	if anim_player == null:
		return
	if attack_lock_timer > 0.0 or emote_timer > 0.0:
		return
	var desired := "Idle"
	if not is_on_floor():
		desired = "Jump"
	elif inp.length() > 0.12:
		desired = "Run" if is_sprinting else "Walk"

	if anim_player.current_animation != desired and anim_player.has_animation(desired):
		anim_player.play(desired, 0.14)
