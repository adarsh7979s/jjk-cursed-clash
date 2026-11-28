extends Control
class_name HudIcon

@export_enum("Fist", "Kick", "Up", "Down", "Left", "Right", "Jump", "Dash", "Eye")
var icon_type: String = "Fist"
@export var icon_color: Color = Color(0.95, 0.98, 1.0, 0.96)
@export var accent_color: Color = Color(0.24, 0.85, 1.0, 1.0)

func _draw() -> void:
	var c := size * 0.5
	var s: float = min(size.x, size.y) * 0.42
	match icon_type:
		"Fist":
			# Stylized clenched fist silhouette + cursed impact flare
			var knuckle := PackedVector2Array([
				c + Vector2(-s * 0.52, -s * 0.30),
				c + Vector2(s * 0.48, -s * 0.34),
				c + Vector2(s * 0.56, s * 0.16),
				c + Vector2(s * 0.30, s * 0.48),
				c + Vector2(-s * 0.36, s * 0.48),
				c + Vector2(-s * 0.58, s * 0.08),
			])
			draw_colored_polygon(knuckle, icon_color)
			# Knuckle grooves
			for i in range(3):
				var kx: float = c.x - s * 0.25 + float(i) * s * 0.24
				draw_line(Vector2(kx, c.y - s * 0.30), Vector2(kx, c.y + s * 0.02), Color(0.08, 0.12, 0.20, 0.9), 2.5)
			# Wrapped thumb across front
			draw_line(c + Vector2(-s * 0.38, s * 0.16), c + Vector2(s * 0.24, s * 0.10), Color(0.08, 0.12, 0.20, 0.9), 3.0)
			# Cursed glow shock lines
			draw_arc(c + Vector2(s * 0.45, -s * 0.35), s * 0.28, -1.2, 0.6, 12, accent_color, 2.5)
		"Kick":
			# Dynamic high roundhouse leg & boot kick silhouette + speed arc
			var leg := PackedVector2Array([
				c + Vector2(-s * 0.55, s * 0.45),
				c + Vector2(-s * 0.22, s * 0.10),
				c + Vector2(s * 0.12, -s * 0.18),
				c + Vector2(s * 0.58, -s * 0.36),
				c + Vector2(s * 0.64, -s * 0.12),
				c + Vector2(s * 0.28, s * 0.02),
				c + Vector2(-s * 0.08, s * 0.22),
				c + Vector2(-s * 0.36, s * 0.58),
			])
			draw_colored_polygon(leg, icon_color)
			# Motion slash arc
			draw_arc(c + Vector2(-s * 0.1, s * 0.1), s * 0.72, -1.35, -0.25, 16, accent_color, 3.0)
			draw_arc(c + Vector2(-s * 0.1, s * 0.1), s * 0.54, -1.25, -0.35, 14, accent_color * Color(1,1,1,0.6), 2.0)
		"Up", "Down", "Left", "Right":
			var dir := Vector2(0, -1)
			if icon_type == "Down": dir = Vector2(0, 1)
			elif icon_type == "Left": dir = Vector2(-1, 0)
			elif icon_type == "Right": dir = Vector2(1, 0)
			var perp := Vector2(-dir.y, dir.x)
			var tri := PackedVector2Array([
				c + dir * (s * 0.56),
				c - dir * (s * 0.34) + perp * (s * 0.52),
				c - dir * (s * 0.14),
				c - dir * (s * 0.34) - perp * (s * 0.52),
			])
			draw_colored_polygon(tri, icon_color)
		"Jump":
			# Double upward chevron + platform line
			for off_y in [-s * 0.14, s * 0.20]:
				var pt := c + Vector2(0, off_y)
				draw_polyline(PackedVector2Array([pt + Vector2(-s * 0.44, s * 0.18), pt + Vector2(0, -s * 0.24), pt + Vector2(s * 0.44, s * 0.18)]), icon_color, 3.5, true)
			draw_line(c + Vector2(-s * 0.46, s * 0.56), c + Vector2(s * 0.46, s * 0.56), accent_color, 3.0)
		"Dash":
			var bolt := PackedVector2Array([
				c + Vector2(s * 0.14, -s * 0.62),
				c + Vector2(-s * 0.36, s * 0.06),
				c + Vector2(s * 0.02, s * 0.06),
				c + Vector2(-s * 0.16, s * 0.64),
				c + Vector2(s * 0.40, -s * 0.08),
				c + Vector2(s * 0.02, -s * 0.08),
			])
			draw_colored_polygon(bolt, icon_color)
		"Eye":
			draw_arc(c, s * 0.48, 0.25, PI - 0.25, 16, icon_color, 3.0)
			draw_arc(c, s * 0.48, PI + 0.25, TAU - 0.25, 16, icon_color, 3.0)
			draw_circle(c, s * 0.24, accent_color)
			draw_circle(c, s * 0.10, Color(0.05, 0.10, 0.20))
