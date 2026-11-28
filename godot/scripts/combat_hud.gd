extends CanvasLayer
class_name CombatHud

var player: GojoController

var hold_up := false
var hold_down := false
var hold_left := false
var hold_right := false

var btn_up: Button
var btn_down: Button
var btn_left: Button
var btn_right: Button
var btn_run_toggle: Button
var btn_mask: Button
var lbl_status: Label
var lbl_combo: Label
var combo_fade_timer := 0.0

func setup(gojo: GojoController) -> void:
	player = gojo
	player.state_changed.connect(_on_state_changed)
	player.combo_hit.connect(_on_combo_hit)
	_build_hud()

func _style_round_btn(btn: Button, bg: Color, border: Color, radius: int, icon_name: String, subtitle: String, icon_col := Color(0.95, 0.98, 1.0), acc := Color(0.28, 0.88, 1.0)) -> void:
	btn.focus_mode = Control.FOCUS_NONE
	btn.mouse_filter = Control.MOUSE_FILTER_STOP
	btn.text = ""

	var sb_norm := StyleBoxFlat.new()
	sb_norm.bg_color = bg
	sb_norm.border_color = border
	sb_norm.set_border_width_all(2)
	sb_norm.set_corner_radius_all(radius)
	sb_norm.shadow_color = Color(0, 0, 0, 0.45)
	sb_norm.shadow_size = 6

	var sb_press := sb_norm.duplicate() as StyleBoxFlat
	sb_press.bg_color = bg.lightened(0.22)
	sb_press.border_color = Color(0.42, 0.94, 1.0, 1.0)
	sb_press.set_border_width_all(3)

	var sb_hover := sb_norm.duplicate() as StyleBoxFlat
	sb_hover.bg_color = bg.lightened(0.10)

	btn.add_theme_stylebox_override("normal", sb_norm)
	btn.add_theme_stylebox_override("hover", sb_hover)
	btn.add_theme_stylebox_override("pressed", sb_press)

	var icon := HudIcon.new()
	icon.icon_type = icon_name
	icon.icon_color = icon_col
	icon.accent_color = acc
	icon.mouse_filter = Control.MOUSE_FILTER_IGNORE
	icon.set_anchors_preset(Control.PRESET_FULL_RECT)
	icon.offset_bottom = -18 if subtitle != "" else 0
	btn.add_child(icon)

	if subtitle != "":
		var lbl := Label.new()
		lbl.text = subtitle
		lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		lbl.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
		lbl.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
		lbl.offset_top = -28
		lbl.offset_bottom = -10
		lbl.add_theme_font_size_override("font_size", 10)
		lbl.add_theme_color_override("font_color", Color(0.90, 0.95, 1.0, 0.95))
		lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		btn.add_child(lbl)

func _build_hud() -> void:
	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)

	# ==============================================================
	# TOP-LEFT HERO STATUS CARD (Free Fire / BGMI Hero Profile)
	# ==============================================================
	var card := Panel.new()
	card.position = Vector2(20, 18)
	card.size = Vector2(360, 88)
	card.mouse_filter = Control.MOUSE_FILTER_STOP
	var card_sb := StyleBoxFlat.new()
	card_sb.bg_color = Color(0.06, 0.08, 0.13, 0.80)
	card_sb.border_color = Color(0.24, 0.78, 1.0, 0.65)
	card_sb.set_border_width_all(2)
	card_sb.set_corner_radius_all(12)
	card.add_theme_stylebox_override("panel", card_sb)
	root.add_child(card)

	var title := Label.new()
	title.text = "GOJO SATORU · SPECIAL GRADE"
	title.position = Vector2(14, 10)
	title.add_theme_font_size_override("font_size", 13)
	title.add_theme_color_override("font_color", Color(0.95, 0.98, 1.0))
	card.add_child(title)

	# HP Bar (Emerald/White) & Cursed Energy Bar (Electric Cyan)
	var hp_bg := ColorRect.new()
	hp_bg.color = Color(0.14, 0.17, 0.24, 0.9)
	hp_bg.position = Vector2(14, 34)
	hp_bg.size = Vector2(236, 8)
	card.add_child(hp_bg)
	var hp_fill := ColorRect.new()
	hp_fill.color = Color(0.25, 0.90, 0.58)
	hp_fill.size = Vector2(236, 8)
	hp_bg.add_child(hp_fill)

	var ce_bg := ColorRect.new()
	ce_bg.color = Color(0.14, 0.17, 0.24, 0.9)
	ce_bg.position = Vector2(14, 46)
	ce_bg.size = Vector2(236, 7)
	card.add_child(ce_bg)
	var ce_fill := ColorRect.new()
	ce_fill.color = Color(0.22, 0.85, 1.0)
	ce_fill.size = Vector2(236, 7)
	ce_bg.add_child(ce_fill)

	lbl_status = Label.new()
	lbl_status.text = "MODE: BLINDFOLD ON"
	lbl_status.position = Vector2(14, 60)
	lbl_status.add_theme_font_size_override("font_size", 11)
	lbl_status.add_theme_color_override("font_color", Color(0.68, 0.84, 0.98))
	card.add_child(lbl_status)

	# Six Eyes Mask Toggle Button on Hero Card
	btn_mask = Button.new()
	btn_mask.position = Vector2(264, 14)
	btn_mask.size = Vector2(82, 60)
	_style_round_btn(btn_mask, Color(0.10, 0.14, 0.24, 0.92), Color(0.32, 0.86, 1.0, 0.85), 10, "Eye", "EYES [M]")
	btn_mask.pressed.connect(func(): player.toggle_mask())
	card.add_child(btn_mask)

	# Domain Sign Pose Button next to Hero Card
	var btn_uv := Button.new()
	btn_uv.position = Vector2(392, 24)
	btn_uv.size = Vector2(132, 42)
	btn_uv.text = "DOMAIN SIGN [V]"
	btn_uv.focus_mode = Control.FOCUS_NONE
	var uv_sb := StyleBoxFlat.new()
	uv_sb.bg_color = Color(0.10, 0.14, 0.26, 0.86)
	uv_sb.border_color = Color(0.30, 0.85, 1.0, 0.85)
	uv_sb.set_border_width_all(2)
	uv_sb.set_corner_radius_all(10)
	btn_uv.add_theme_stylebox_override("normal", uv_sb)
	btn_uv.add_theme_font_size_override("font_size", 12)
	btn_uv.pressed.connect(func(): player.trigger_unlimited_void())
	root.add_child(btn_uv)

	# Bottom-Center unobtrusive controls helper strip
	var hint := Label.new()
	hint.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	hint.offset_top = -34
	hint.offset_bottom = -10
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint.text = "Hold D-Pad / WASD to Move  ·  Fist [J] / Kick [K] to Attack  ·  Drag Screen to Rotate Camera"
	hint.add_theme_font_size_override("font_size", 11)
	hint.add_theme_color_override("font_color", Color(0.85, 0.92, 1.0, 0.72))
	hint.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(hint)

	# Top-Right Hit Combo Readout
	lbl_combo = Label.new()
	lbl_combo.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	lbl_combo.offset_left = -280
	lbl_combo.offset_top = 24
	lbl_combo.offset_right = -24
	lbl_combo.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	lbl_combo.add_theme_font_size_override("font_size", 26)
	lbl_combo.add_theme_color_override("font_color", Color(0.42, 0.94, 1.0))
	lbl_combo.modulate.a = 0.0
	root.add_child(lbl_combo)

	# ==============================================================
	# BOTTOM-LEFT MOVEMENT BUTTON CLUSTER (D-PAD + SPRINT/WALK)
	# ==============================================================
	var move_anchor := Control.new()
	move_anchor.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	move_anchor.offset_left = 26
	move_anchor.offset_top = -245
	move_anchor.offset_right = 275
	move_anchor.offset_bottom = -20
	move_anchor.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(move_anchor)

	var d_bg := Color(0.08, 0.10, 0.16, 0.78)
	var d_bd := Color(0.35, 0.76, 0.98, 0.70)

	btn_up = Button.new()
	btn_up.position = Vector2(72, 10)
	btn_up.size = Vector2(68, 68)
	_style_round_btn(btn_up, d_bg, d_bd, 16, "Up", "W")
	btn_up.button_down.connect(func(): hold_up = true)
	btn_up.button_up.connect(func(): hold_up = false)
	btn_up.mouse_exited.connect(func(): hold_up = false)
	move_anchor.add_child(btn_up)

	btn_down = Button.new()
	btn_down.position = Vector2(72, 150)
	btn_down.size = Vector2(68, 68)
	_style_round_btn(btn_down, d_bg, d_bd, 16, "Down", "S")
	btn_down.button_down.connect(func(): hold_down = true)
	btn_down.button_up.connect(func(): hold_down = false)
	btn_down.mouse_exited.connect(func(): hold_down = false)
	move_anchor.add_child(btn_down)

	btn_left = Button.new()
	btn_left.position = Vector2(2, 80)
	btn_left.size = Vector2(68, 68)
	_style_round_btn(btn_left, d_bg, d_bd, 16, "Left", "A")
	btn_left.button_down.connect(func(): hold_left = true)
	btn_left.button_up.connect(func(): hold_left = false)
	btn_left.mouse_exited.connect(func(): hold_left = false)
	move_anchor.add_child(btn_left)

	btn_right = Button.new()
	btn_right.position = Vector2(142, 80)
	btn_right.size = Vector2(68, 68)
	_style_round_btn(btn_right, d_bg, d_bd, 16, "Right", "D")
	btn_right.button_down.connect(func(): hold_right = true)
	btn_right.button_up.connect(func(): hold_right = false)
	btn_right.mouse_exited.connect(func(): hold_right = false)
	move_anchor.add_child(btn_right)

	btn_run_toggle = Button.new()
	btn_run_toggle.position = Vector2(158, 10)
	btn_run_toggle.size = Vector2(78, 40)
	btn_run_toggle.text = "WALK"
	btn_run_toggle.focus_mode = Control.FOCUS_NONE
	var rt_sb := StyleBoxFlat.new()
	rt_sb.bg_color = Color(0.10, 0.13, 0.22, 0.85)
	rt_sb.border_color = Color(0.40, 0.82, 1.0, 0.70)
	rt_sb.set_border_width_all(2)
	rt_sb.set_corner_radius_all(12)
	btn_run_toggle.add_theme_stylebox_override("normal", rt_sb)
	btn_run_toggle.add_theme_font_size_override("font_size", 12)
	btn_run_toggle.pressed.connect(func():
		var is_run := player.toggle_sprint()
		btn_run_toggle.text = "RUN ON" if is_run else "WALK"
		rt_sb.bg_color = Color(0.14, 0.42, 0.62, 0.92) if is_run else Color(0.10, 0.13, 0.22, 0.85)
	)
	move_anchor.add_child(btn_run_toggle)

	# ==============================================================
	# BOTTOM-RIGHT COMBAT ACTION CLUSTER (FIST / KICK / JUMP / DASH)
	# ==============================================================
	var act_anchor := Control.new()
	act_anchor.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	act_anchor.offset_left = -310
	act_anchor.offset_top = -250
	act_anchor.offset_right = -22
	act_anchor.offset_bottom = -20
	act_anchor.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(act_anchor)

	# Large Primary FIST PUNCH Button
	var btn_punch := Button.new()
	btn_punch.position = Vector2(168, 108)
	btn_punch.size = Vector2(106, 106)
	_style_round_btn(btn_punch, Color(0.10, 0.16, 0.30, 0.88), Color(0.25, 0.88, 1.0, 0.95), 53, "Fist", "PUNCH [J]", Color(1.0, 0.98, 0.95), Color(0.28, 0.90, 1.0))
	btn_punch.pressed.connect(func(): player.trigger_punch())
	act_anchor.add_child(btn_punch)

	# Primary LEG KICK Button
	var btn_kick := Button.new()
	btn_kick.position = Vector2(54, 126)
	btn_kick.size = Vector2(92, 92)
	_style_round_btn(btn_kick, Color(0.18, 0.11, 0.24, 0.88), Color(0.95, 0.68, 0.24, 0.95), 46, "Kick", "KICK [K]", Color(1.0, 0.96, 0.90), Color(0.98, 0.72, 0.24))
	btn_kick.pressed.connect(func(): player.trigger_kick())
	act_anchor.add_child(btn_kick)

	# JUMP Button above Kick
	var btn_jump := Button.new()
	btn_jump.position = Vector2(86, 28)
	btn_jump.size = Vector2(76, 76)
	_style_round_btn(btn_jump, Color(0.09, 0.12, 0.20, 0.84), Color(0.50, 0.86, 1.0, 0.80), 38, "Jump", "JUMP")
	btn_jump.pressed.connect(func(): player.trigger_jump())
	act_anchor.add_child(btn_jump)

	# DASH Button above Punch
	var btn_dash := Button.new()
	btn_dash.position = Vector2(190, 14)
	btn_dash.size = Vector2(76, 76)
	_style_round_btn(btn_dash, Color(0.09, 0.12, 0.20, 0.84), Color(0.32, 0.90, 1.0, 0.85), 38, "Dash", "DASH")
	btn_dash.pressed.connect(func(): player.trigger_dash())
	act_anchor.add_child(btn_dash)

func _process(delta: float) -> void:
	if player == null:
		return
	var ui_dir := Vector2(
		(1.0 if hold_right else 0.0) - (1.0 if hold_left else 0.0),
		(1.0 if hold_down else 0.0) - (1.0 if hold_up else 0.0)
	)
	player.set_ui_move(ui_dir)

	if combo_fade_timer > 0.0:
		combo_fade_timer = max(0.0, combo_fade_timer - delta)
		lbl_combo.modulate.a = clamp(combo_fade_timer / 0.5, 0.0, 1.0)

func _on_state_changed(state_text: String, mask_on: bool) -> void:
	lbl_status.text = "MODE: %s" % ("BLINDFOLD ON" if mask_on else state_text)

func _on_combo_hit(hits: int, dmg: int, label_text: String) -> void:
	lbl_combo.text = "%d HIT COMBO!\n%s (%d)" % [hits, label_text, dmg]
	combo_fade_timer = 1.8
