extends Node3D
class_name ShushWorld
## Main lobby, hunt lobby, and one hunt map. Codes are shared. The rooms are not.

signal travel(to: String)
signal voted(slot: int)
signal computer(action: String)

var vote_labels: Array[Label3D] = []
var clock: Label3D
var computer_label: Label3D
var preview: MeshInstance3D


func clear() -> void:
	for child in get_children():
		child.queue_free()
	vote_labels.clear()


func show_main() -> void:
	clear()
	_shell(Color(0.16, 0.16, 0.17), 22.0, 16.0)
	_carpet(Vector3(0, 0.02, 1.0), Vector2(6.0, 4.0))
	_lights_warm()
	_computer(Vector3(-5.2, 0, 1.0))
	_shop(Vector3(4.8, 0, 1.2))
	_door("HUNT", Vector3(0, 1.2, -6.2), "btm")
	_door("MINES", Vector3(-6.5, 1.2, -2.0), "mines")
	_crate(Vector3(2.2, 0.3, 3.0))
	_crate(Vector3(-3.2, 0.3, -2.2))
	_box(Vector3(3.4, 0.9, -3.2), Vector3(1.6, 1.8, 0.4), MeshFactory.concrete(), true)
	_box(Vector3(4.4, 0.28, 1.2), Vector3(1.1, 0.56, 0.45), MeshFactory.mat(Color(0.42, 0.28, 0.16), 0.8), true)
	_pipe(Vector3(0, 3.5, -4.5), 6.0)


func show_btm() -> void:
	clear()
	_shell(Color(0.14, 0.13, 0.14), 20.0, 16.0)
	_carpet(Vector3(0, 0.02, 1.2), Vector2(5.0, 3.2))
	_lights_warm()
	clock = _label("BE THE MONSTER\n0:20", Vector3(0, 3.1, -6.4), 0.18)
	var xs := [-3.3, -1.1, 1.1, 3.3]
	for i in 4:
		var title: String = "NEXT" if i == 3 else ["BACKROOMS", "FACILITY", "WAREHOUSE"][i]
		vote_labels.append(_screen(title, Vector3(xs[i], 1.7, -6.3), i))
	_computer(Vector3(6.0, 0, 0.5))
	_door("MAIN", Vector3(0, 1.2, 6.2), "main")
	_crate(Vector3(-3.6, 0.3, 1.0))
	_box(Vector3(3.2, 0.4, -1.4), Vector3(0.9, 0.8, 0.7), MeshFactory.mat(Color(0.22, 0.16, 0.16), 0.75), true)
	_pipe(Vector3(0, 3.2, -1.2), 5.0)


func show_backrooms() -> void:
	clear()
	_shell(Color(0.72, 0.62, 0.28), 14.0, 28.0)
	var mat := MeshFactory.mat(Color(0.76, 0.66, 0.32), 0.95, 0.0)
	_box(Vector3(0, -0.1, 0), Vector3(14, 0.2, 28), mat, false)
	for z in range(-10, 12, 4):
		_tube(Vector3(0, 3.2, z))
	_door("BACK", Vector3(0, 1.2, 12.5), "btm")


func show_mines() -> void:
	clear()
	_shell(Color(0.08, 0.07, 0.06), 14.0, 14.0)
	var ore := _box(Vector3(0, 0.4, -2), Vector3(0.8, 0.6, 0.8), MeshFactory.mat(Color(0.45, 0.28, 0.12), 0.7, 0.2), true)
	ore.set_meta("ore", true)
	_door("LOBBY", Vector3(0, 1.2, 5.5), "main")


func set_vote_text(lines: PackedStringArray, clock_text: String) -> void:
	if clock:
		clock.text = clock_text
	for i in mini(lines.size(), vote_labels.size()):
		vote_labels[i].text = lines[i]


func set_computer_text(text: String) -> void:
	if computer_label:
		computer_label.text = text
	if preview:
		var m := preview.material_override as StandardMaterial3D
		if m:
			m.albedo_color = ShushGame.color_albedo()


func _shell(tint: Color, w: float, d: float) -> void:
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = tint.darkened(0.55)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.45, 0.42, 0.38)
	e.ambient_light_energy = 0.28
	e.tonemap_mode = Environment.TONE_MAPPER_ACES
	e.fog_enabled = true
	e.fog_mode = Environment.FOG_MODE_EXPONENTIAL
	e.fog_density = 0.035
	e.fog_light_color = tint.darkened(0.35)
	env.environment = e
	add_child(env)
	var gi := LightmapGI.new()
	gi.quality = LightmapGI.BAKE_QUALITY_LOW
	add_child(gi)
	var floor_mat := MeshFactory.concrete()
	floor_mat.albedo_color = tint
	_box(Vector3(0, -0.2, 0), Vector3(w, 0.4, d), floor_mat, true)
	_box(Vector3(0, 2.2, -d * 0.5), Vector3(w, 4.4, 0.3), floor_mat, true)
	_box(Vector3(0, 2.2, d * 0.5), Vector3(w, 4.4, 0.3), floor_mat, true)
	_box(Vector3(-w * 0.5, 2.2, 0), Vector3(0.3, 4.4, d), floor_mat, true)
	_box(Vector3(w * 0.5, 2.2, 0), Vector3(0.3, 4.4, d), floor_mat, true)
	var sun := DirectionalLight3D.new()
	sun.light_energy = 0.15
	sun.rotation_degrees = Vector3(-50, 30, 0)
	sun.shadow_enabled = false
	add_child(sun)


func _box(pos: Vector3, size: Vector3, material: Material, solid: bool) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.position = pos
	body.collision_layer = 1
	body.collision_mask = 0
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = size
	shape.shape = box
	body.add_child(shape)
	var mesh := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = size
	mesh.mesh = bm
	mesh.material_override = material
	mesh.gi_mode = GeometryInstance3D.GI_MODE_STATIC
	body.add_child(mesh)
	if not solid:
		body.collision_layer = 0
	add_child(body)
	return body


func _carpet(pos: Vector3, size: Vector2) -> void:
	var mesh := MeshInstance3D.new()
	var plane := BoxMesh.new()
	plane.size = Vector3(size.x, 0.02, size.y)
	mesh.mesh = plane
	mesh.material_override = MeshFactory.mat(Color(0.45, 0.08, 0.1), 0.9, 0.0)
	mesh.position = pos
	add_child(mesh)


func _lights_warm() -> void:
	var lamp := OmniLight3D.new()
	lamp.light_color = Color(1.0, 0.72, 0.4)
	lamp.light_energy = 1.4
	lamp.omni_range = 8.0
	lamp.position = Vector3(4.5, 2.4, 1.0)
	lamp.shadow_enabled = false
	add_child(lamp)
	var tube := OmniLight3D.new()
	tube.light_color = Color(0.85, 0.9, 1.0)
	tube.light_energy = 0.6
	tube.omni_range = 7.0
	tube.position = Vector3(0, 3.4, 0)
	tube.shadow_enabled = false
	add_child(tube)


func _pipe(pos: Vector3, length: float) -> void:
	var mesh := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.05
	cyl.bottom_radius = 0.05
	cyl.height = length
	cyl.radial_segments = 8
	mesh.mesh = cyl
	mesh.material_override = MeshFactory.mat(Color(0.55, 0.58, 0.6), 0.45, 0.35)
	mesh.position = pos
	mesh.rotation.z = PI * 0.5
	mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mesh)


func _tube(pos: Vector3) -> void:
	var mesh := MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(1.6, 0.06, 0.2)
	mesh.mesh = box
	var m := MeshFactory.mat(Color(0.9, 0.95, 1.0), 0.3, 0.0)
	m.emission_enabled = true
	m.emission = Color(0.8, 0.85, 0.7)
	m.emission_energy_multiplier = 1.2
	mesh.material_override = m
	mesh.position = pos
	add_child(mesh)


func _label(text: String, pos: Vector3, size: float) -> Label3D:
	var label := Label3D.new()
	label.text = text
	label.font_size = 48
	label.pixel_size = 0.002
	label.width = 0.0
	label.scale = Vector3.ONE
	label.position = pos
	label.modulate = Color(0.95, 0.55, 0.2)
	label.billboard = BaseMaterial3D.BILLBOARD_DISABLED
	label.rotation.y = PI
	add_child(label)
	return label


func _screen(title: String, pos: Vector3, slot: int) -> Label3D:
	var body := _box(pos, Vector3(1.7, 1.15, 0.08), MeshFactory.mat(Color(0.02, 0.05, 0.03), 0.4, 0.1), false)
	body.set_meta("vote", slot)
	var label := _label(title + "\nTAKE TO VOTE", pos + Vector3(0, 0, 0.06), 0.08)
	label.modulate = Color(0.45, 0.95, 0.4)
	return label


func _door(title: String, pos: Vector3, dest: String) -> void:
	var body := _box(pos, Vector3(1.4, 0.5, 0.08), MeshFactory.mat(Color(0.1, 0.1, 0.12), 0.6, 0.2), false)
	body.set_meta("door", dest)
	_label(title, pos + Vector3(0, 0, 0.08), 0.1)


func _computer(pos: Vector3) -> void:
	_box(pos + Vector3(0, 0.72, 0), Vector3(1.6, 0.08, 0.8), MeshFactory.mat(Color(0.35, 0.24, 0.16), 0.7, 0.05), true)
	_box(pos + Vector3(0, 1.15, -0.15), Vector3(0.7, 0.55, 0.4), MeshFactory.mat(Color(0.78, 0.7, 0.55), 0.55, 0.05), true)
	computer_label = _label("SHUSHOS\nR2 G8 B3", pos + Vector3(0, 1.15, 0.12), 0.05)
	computer_label.modulate = Color(0.4, 0.95, 0.35)
	var labels := ["R+", "G+", "B+", "NEW", "JOIN", "LEAVE"]
	var ids := ["r+", "g+", "b+", "new", "join", "leave"]
	for i in labels.size():
		var key := _box(pos + Vector3(-0.45 + (i % 3) * 0.22, 0.78, 0.15 + floor(i / 3.0) * 0.18), Vector3(0.16, 0.04, 0.12), MeshFactory.mat(Color(0.86, 0.82, 0.74), 0.55), false)
		key.set_meta("ckey", ids[i])
		_label(labels[i], pos + Vector3(-0.45 + (i % 3) * 0.22, 0.84, 0.15 + floor(i / 3.0) * 0.18), 0.04)
	preview = MeshInstance3D.new()
	preview.mesh = MeshFactory.sphere(0.1, 20, 14)
	preview.material_override = MeshFactory.mat(ShushGame.color_albedo(), 0.5)
	preview.position = pos + Vector3(0.45, 1.15, 0.1)
	add_child(preview)
	# Handheld
	_box(pos + Vector3(0.7, 0.95, 0.05), Vector3(0.28, 0.18, 0.04), MeshFactory.mat(Color(0.12, 0.12, 0.1), 0.6, 0.1), false)


func _shop(pos: Vector3) -> void:
	var body := _box(pos + Vector3(0, 0.8, 0), Vector3(0.7, 1.6, 0.45), MeshFactory.mat(Color(0.75, 0.28, 0.12), 0.55, 0.08), true)
	body.set_meta("shop", "pack")
	_label("SHOP\nPACK 40", pos + Vector3(0, 1.2, 0.24), 0.06)


func _crate(pos: Vector3) -> void:
	_box(pos, Vector3(0.6, 0.6, 0.6), MeshFactory.mat(Color(0.45, 0.28, 0.14), 0.8, 0.0), true)


func nearest_meta(hand: Vector3, key: String) -> Node:
	var best: Node = null
	var best_d := 0.22
	for child in get_children():
		if not (child is Node3D):
			continue
		if not (child as Node).has_meta(key):
			continue
		var d := hand.distance_to((child as Node3D).global_position)
		if d < best_d:
			best_d = d
			best = child
	return best
