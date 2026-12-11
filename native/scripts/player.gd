extends Node3D
class_name ShushPlayer
## Arm locomotion. A planted hand moves the body the other way. There is no stick walk.

signal caught_player

var origin: Node3D
var camera: Camera3D
var controllers: Array[Node] = []
var hands: Array[CharacterBody3D] = []
var avatar: MonkieAvatar
var xr_on := false
var panel: Node3D
var y_was := false
var launch := Vector3.ZERO
var self_hold := ""
var self_start := 0.0


func setup(enable_xr: bool) -> void:
	xr_on = enable_xr
	origin = Node3D.new()
	origin.name = "Origin"
	add_child(origin)
	if enable_xr:
		var xr_origin := XROrigin3D.new()
		origin.add_child(xr_origin)
		var cam := XRCamera3D.new()
		xr_origin.add_child(cam)
		camera = cam
		for side in ["left_hand", "right_hand"]:
			var ctl := XRController3D.new()
			ctl.tracker = side
			ctl.pose = "grip"
			xr_origin.add_child(ctl)
			controllers.append(ctl)
			var hand := _make_hand()
			add_child(hand)
			hands.append(hand)
	else:
		camera = Camera3D.new()
		camera.position = Vector3(0, 1.45, 0.15)
		origin.add_child(camera)
		for side in [-1.0, 1.0]:
			var ctl := Node3D.new()
			ctl.position = Vector3(side * 0.28, 0.9, -0.35)
			origin.add_child(ctl)
			controllers.append(ctl)
			var hand := _make_hand()
			add_child(hand)
			hands.append(hand)
	avatar = MonkieAvatar.new()
	origin.add_child(avatar)
	avatar.setup(ShushGame.color_albedo())
	panel = _build_panel()
	origin.add_child(panel)
	panel.visible = false


func _make_hand() -> CharacterBody3D:
	var body := CharacterBody3D.new()
	body.collision_layer = 2
	body.collision_mask = 1
	var shape := CollisionShape3D.new()
	var sphere := SphereShape3D.new()
	sphere.radius = 0.055
	shape.shape = sphere
	body.add_child(shape)
	var ball := MeshInstance3D.new()
	ball.mesh = MeshFactory.sphere(0.05, 12, 8)
	ball.material_override = MeshFactory.mat(ShushGame.color_albedo(), 0.5)
	body.add_child(ball)
	return body


func _build_panel() -> Node3D:
	var root := Node3D.new()
	root.name = "WristPanel"
	var vp := SubViewport.new()
	vp.size = Vector2i(900, 700)
	vp.transparent_bg = true
	var ui := Control.new()
	ui.set_anchors_preset(Control.PRESET_FULL_RECT)
	ui.offset_right = 900
	ui.offset_bottom = 700
	vp.add_child(ui)
	var title := Label.new()
	title.name = "Title"
	title.position = Vector2(24, 16)
	title.add_theme_font_size_override("font_size", 42)
	title.text = "PANEL"
	ui.add_child(title)
	var body := Label.new()
	body.name = "Body"
	body.position = Vector2(24, 80)
	body.size = Vector2(850, 580)
	body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	body.add_theme_font_size_override("font_size", 28)
	ui.add_child(body)
	var quad := MeshInstance3D.new()
	var plane := QuadMesh.new()
	plane.size = Vector2(0.34, 0.26)
	quad.mesh = plane
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_texture = vp.get_texture()
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	quad.material_override = mat
	root.add_child(vp)
	root.add_child(quad)
	quad.position = Vector3(0, 0.08, 0.02)
	return root


func set_fur(color: Color) -> void:
	if avatar:
		avatar.set_fur(color)
	for hand in hands:
		var ball := hand.get_child(1) as MeshInstance3D
		if ball and ball.material_override is StandardMaterial3D:
			ball.material_override.albedo_color = color


func _physics_process(dt: float) -> void:
	if origin == null:
		return
	var pushed := Vector3.ZERO
	var hits := 0
	for i in hands.size():
		var ctl: Node3D = controllers[i]
		var hand := hands[i]
		# A little below the grip, so the palm meets the floor on a Quest.
		var target: Vector3 = ctl.global_position + Vector3(0, -0.08, 0)
		var motion: Vector3 = target - hand.global_position
		var hit := hand.move_and_collide(motion)
		if hit:
			var corr: Vector3 = hand.global_position - target
			origin.global_position += corr
			pushed += corr
			hits += 1
			if hit.get_collider() and hit.get_collider().has_meta("catch"):
				caught_player.emit()
	if hits > 0:
		launch = pushed / maxf(dt, 0.001)
		if launch.length() > 8.0:
			launch = launch.normalized() * 8.0
	else:
		origin.global_position += launch * dt
		launch.y -= 9.81 * dt
		if _grounded():
			if launch.y < 0.0:
				launch.y = 0.0
			launch.x *= 0.9
			launch.z *= 0.9
			origin.position.y = 0.0
		if launch.length() < 0.08:
			launch = Vector3.ZERO
	_self_rip()
	if avatar and camera and hands.size() >= 2:
		avatar.align(camera)
		avatar.pose_hands(hands[0].global_position, hands[1].global_position)
	_panel()


func _self_rip() -> void:
	if avatar == null or not avatar.using_model:
		return
	if ShushGame.lobby != "btm":
		self_hold = ""
		return
	if hands.size() < 2:
		return
	if self_hold == "":
		for i in 2:
			if grip(i) < 0.55:
				continue
			var other := 1 - i
			var part := "hand" + ("L" if other == 0 else "R")
			if hands[i].global_position.distance_to(hands[other].global_position) < 0.18:
				self_hold = part
				self_start = hands[i].global_position.distance_to(origin.global_position)
				return
		return
	var grabber := 0 if self_hold.ends_with("R") else 1
	if grip(grabber) < 0.45:
		self_hold = ""
		return
	var pull := hands[grabber].global_position.distance_to(origin.global_position) - self_start
	if pull > 0.34:
		var part := self_hold
		self_hold = ""
		avatar.rip_part(part)


func _grounded() -> bool:
	var space := get_world_3d().direct_space_state
	var query := PhysicsRayQueryParameters3D.create(origin.global_position + Vector3(0, 0.2, 0), origin.global_position + Vector3(0, -0.15, 0))
	query.collision_mask = 1
	return not space.intersect_ray(query).is_empty()


func _panel() -> void:
	if panel == null or controllers.is_empty():
		return
	var left: Node = controllers[0]
	var show := false
	if left is XRController3D:
		show = (left as XRController3D).is_button_pressed("by_button")
	panel.visible = show and ShushAccount.is_staff()
	if not panel.visible:
		y_was = false
		return
	panel.global_position = hands[0].global_position + Vector3(0, 0.12, 0)
	if camera:
		panel.look_at(camera.global_position)
	var title := panel.find_child("Title", true, false) as Label
	var body := panel.find_child("Body", true, false) as Label
	if title:
		title.text = "OWNER" if ShushAccount.is_owner() else "CO PANEL"
	if body:
		body.text = _panel_text()


func _panel_text() -> String:
	var lines := PackedStringArray([
		ShushAccount.display_name + "  " + ShushAccount.note,
		"Room %s/%s   Lv %d   %d zolts" % [ShushGame.lobby, ShushGame.code, ShushGame.level(), ShushGame.zolts],
		"Kick, ban, zolts, teleport, fly, map, vote, mute, freeze, announce, close.",
	])
	if ShushAccount.is_owner():
		lines.append("VIP and roles are owner only.")
	else:
		lines.append("VIP and roles stay with vxfs.")
	if ShushAccount.dev_fallback:
		lines.append("Offline fallback. A display name is not a Meta login.")
	return "\n".join(lines)


func grip(index: int) -> float:
	var ctl := controllers[index]
	if ctl is XRController3D:
		return (ctl as XRController3D).get_float("grip")
	return 0.0


func hand_pos(index: int) -> Vector3:
	return hands[index].global_position


func note_impact(speed: float) -> void:
	if avatar:
		avatar.note_impact(speed)


func rip_part(part: String) -> void:
	if avatar:
		avatar.rip_part(part)


func clear_gore() -> void:
	if avatar:
		avatar.clear_gore()
