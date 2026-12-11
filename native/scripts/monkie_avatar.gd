extends Node3D
class_name MonkieAvatar
## Loads native/assets/monkie/monkie.glb when that file is in the project.
## Fur takes the RGB 1-9 color. Arm bones reach the controllers.
## Until the model is here, the body is the procedural fallback.

const MODEL_PATH := "res://assets/monkie/monkie.glb"

var using_model := false
var skeleton: Skeleton3D
var ik: TwoBoneIK3D
var head_height := 0.4
var targets: Array[Marker3D] = []
var poles: Array[Marker3D] = []
var upper_name: Array[String] = ["", ""]
var fore_name: Array[String] = ["", ""]
var hand_name: Array[String] = ["", ""]
var shoulder_name: Array[String] = ["", ""]
var head_name := ""
var neck_name := ""
var procedural_arms: Array[Node3D] = []
var rip_arm: Array[bool] = [false, false]
var rip_fore: Array[bool] = [false, false]
var rip_hand: Array[bool] = [false, false]
var brk_arm: Array[bool] = [false, false]
var brk_hand: Array[bool] = [false, false]
var rip_head := false
var ko := 0.0
var impact_cd := 0.0
var _applying := false
var stumps: Array[Node] = []

signal gore_event(kind: String)


func setup(fur: Color) -> void:
	name = "Monkie"
	if _try_model():
		using_model = true
	else:
		_procedural(fur)
	set_fur(fur)


func set_fur(color: Color) -> void:
	var tinted := 0
	for node in find_children("*", "MeshInstance3D", true, false):
		tinted += _tint_mesh(node as MeshInstance3D, color)
	if using_model and tinted == 0:
		push_warning("monkie.glb loaded, but no material named Fur was found to tint.")


func align(camera: Camera3D) -> void:
	if camera == null:
		return
	var back := camera.global_transform.basis.z
	back.y = 0.0
	if back.length() < 0.001:
		back = Vector3(0, 0, 1)
	else:
		back = back.normalized()
	var drop := head_height if using_model else 0.4
	global_position = camera.global_position - Vector3(0, drop, 0) + back * 0.08
	var slump := clampf(ko / 1.4, 0.0, 1.0)
	rotation = Vector3(slump * 1.15, camera.global_rotation.y, 0.0)


func pose_hands(left: Vector3, right: Vector3) -> void:
	if using_model:
		if targets.size() < 2:
			return
		var points: Array[Vector3] = [left, right]
		for i in 2:
			var aim := points[i]
			var bone := skeleton.find_bone(upper_name[i])
			var origin := global_position
			if bone >= 0:
				origin = skeleton.to_global(skeleton.get_bone_global_pose(bone).origin)
			if rip_arm[i]:
				aim = origin
			elif brk_arm[i] or brk_hand[i]:
				aim = origin + Vector3(0, -0.42, 0.05)
			targets[i].global_position = aim
		_place_poles()
		return
	if procedural_arms.size() < 2:
		return
	var shoulder_l := global_position + global_transform.basis.x * -0.16
	var shoulder_r := global_position + global_transform.basis.x * 0.16
	_span_arm(procedural_arms[0], shoulder_l, left)
	_span_arm(procedural_arms[1], shoulder_r, right)


func _try_model() -> bool:
	if not ResourceLoader.exists(MODEL_PATH):
		push_warning("monkie.glb is not in the project yet. Using the procedural body.")
		return false
	var packed: Resource = load(MODEL_PATH)
	if not (packed is PackedScene):
		push_warning("monkie.glb did not import as a scene. Using the procedural body.")
		return false
	var inst: Node = (packed as PackedScene).instantiate()
	# The mesh faces +Z. Godot looks down -Z, so turn the model around.
	var spin := Node3D.new()
	spin.name = "Facing"
	spin.rotation.y = PI
	add_child(spin)
	spin.add_child(inst)
	_stop_clips(inst)
	skeleton = _find_skeleton(inst)
	if skeleton == null or not _match_bones():
		var listed := ""
		if skeleton:
			var names: PackedStringArray = []
			for i in skeleton.get_bone_count():
				names.append(String(skeleton.get_bone_name(i)))
			listed = " Bones: " + ", ".join(names)
		push_warning("monkie.glb has no left/right upper arm, forearm, and hand bones." + listed)
		spin.remove_child(inst)
		remove_child(spin)
		inst.free()
		spin.free()
		skeleton = null
		return false
	if skeleton.find_bone("neck") >= 0:
		neck_name = "neck"
	if not skeleton.skeleton_updated.is_connected(_on_skeleton_updated):
		skeleton.skeleton_updated.connect(_on_skeleton_updated)
	set_process(true)
	_measure_head()
	_build_ik()
	for node in find_children("*", "MeshInstance3D", true, false):
		(node as MeshInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	print("Loaded monkie.glb with Fur tint and arm IK.")
	return true


func _stop_clips(inst: Node) -> void:
	for node in inst.find_children("*", "AnimationPlayer", true, false):
		var player := node as AnimationPlayer
		player.stop()
		player.active = false
	for node in inst.find_children("*", "AnimationTree", true, false):
		(node as AnimationTree).active = false


func _find_skeleton(inst: Node) -> Skeleton3D:
	var pool: Array = []
	if inst is Skeleton3D:
		pool.append(inst)
	for node in inst.find_children("*", "Skeleton3D", true, false):
		pool.append(node)
	var best: Skeleton3D = null
	var best_count := -1
	for node in pool:
		var skel := node as Skeleton3D
		if skel and skel.get_bone_count() > best_count:
			best = skel
			best_count = skel.get_bone_count()
	return best


func _match_bones() -> bool:
	upper_name = ["", ""]
	fore_name = ["", ""]
	hand_name = ["", ""]
	var head := ""
	for i in skeleton.get_bone_count():
		var raw := String(skeleton.get_bone_name(i))
		var kind := _kind(raw)
		var side := _side(raw)
		if kind == "head" and (head == "" or raw.length() < head.length()):
			head = raw
			head_name = raw
		if kind == "shoulder" and side >= 0 and (shoulder_name[side] == "" or raw.length() < shoulder_name[side].length()):
			shoulder_name[side] = raw
		if kind == "" or side < 0 or kind == "head" or kind == "shoulder":
			continue
		var slot: Array[String] = upper_name
		if kind == "forearm":
			slot = fore_name
		elif kind == "hand":
			slot = hand_name
		if slot[side] == "" or raw.length() < slot[side].length():
			slot[side] = raw
	return upper_name[0] != "" and upper_name[1] != "" and fore_name[0] != "" and fore_name[1] != "" and hand_name[0] != "" and hand_name[1] != ""


func _kind(raw: String) -> String:
	var n := raw.to_lower().replace("mixamorig:", "").replace(" ", "").replace("_", "").replace("-", "").replace(".", "")
	if n.contains("thumb") or n.contains("index") or n.contains("middle") or n.contains("ring") or n.contains("pinky") or n.contains("finger"):
		return ""
	if n.contains("shoulder") or n.contains("clavicle"):
		return "shoulder"
	if n.contains("forearm") or n.contains("lowerarm"):
		return "forearm"
	if n.contains("upperarm"):
		return "upper"
	if n.contains("hand"):
		return "hand"
	if n.ends_with("arm"):
		return "upper"
	if n == "head" or (n.ends_with("head") and not n.contains("headset")):
		return "head"
	return ""


func _side(raw: String) -> int:
	var n := raw.to_lower()
	if n.contains("left") or n.contains(".l") or n.ends_with("_l") or n.begins_with("l_"):
		return 0
	if n.contains("right") or n.contains(".r") or n.ends_with("_r") or n.begins_with("r_"):
		return 1
	return -1


func _measure_head() -> void:
	skeleton.reset_bone_poses()
	skeleton.force_update_all_bone_transforms()
	var idx := skeleton.find_bone(head_name) if head_name != "" else -1
	if idx < 0:
		head_height = 0.55
		return
	var gp: Vector3 = skeleton.to_global(skeleton.get_bone_global_pose(idx).origin)
	head_height = maxf(0.2, gp.y - global_position.y)


func _build_ik() -> void:
	for i in 2:
		var target := Marker3D.new()
		target.name = "HandTarget%d" % i
		add_child(target)
		targets.append(target)
		var pole := Marker3D.new()
		pole.name = "ElbowPole%d" % i
		add_child(pole)
		poles.append(pole)
	ik = TwoBoneIK3D.new()
	ik.name = "ArmIK"
	skeleton.add_child(ik)
	ik.set_setting_count(2)
	for i in 2:
		ik.set_root_bone_name(i, upper_name[i])
		ik.set_middle_bone_name(i, fore_name[i])
		ik.set_end_bone_name(i, hand_name[i])
		ik.set_target_node(i, ik.get_path_to(targets[i]))
		ik.set_pole_node(i, ik.get_path_to(poles[i]))
	ik.active = true
	ik.influence = 1.0


func _place_poles() -> void:
	for i in 2:
		var sign := -1.0 if i == 0 else 1.0
		var origin := global_position
		var bone := skeleton.find_bone(upper_name[i])
		if bone >= 0:
			origin = skeleton.global_transform * skeleton.get_bone_global_pose(bone).origin
		poles[i].global_position = origin + global_transform.basis.x * sign * 0.45 + Vector3(0, -0.12, 0.08)


func _procedural(fur: Color) -> void:
	MeshFactory.build_monkie(self, fur)
	for i in 2:
		var arm := Node3D.new()
		arm.name = "Arm%d" % i
		add_child(arm)
		var upper := MeshInstance3D.new()
		upper.mesh = MeshFactory.cylinder(0.045, 0.32, 16)
		var upper_mat := MeshFactory.mat(fur, 0.55)
		upper_mat.resource_name = "Fur"
		upper.material_override = upper_mat
		arm.add_child(upper)
		var fore := MeshInstance3D.new()
		fore.mesh = MeshFactory.cylinder(0.038, 0.3, 16)
		var fore_mat := MeshFactory.mat(fur.darkened(0.12), 0.55)
		fore_mat.resource_name = "Fur"
		fore.material_override = fore_mat
		arm.add_child(fore)
		procedural_arms.append(arm)


func _span_arm(arm: Node3D, shoulder: Vector3, wrist: Vector3) -> void:
	var mid := shoulder.lerp(wrist, 0.48)
	_span(arm.get_child(0) as MeshInstance3D, shoulder, mid)
	_span(arm.get_child(1) as MeshInstance3D, mid, wrist)


func _span(mesh: MeshInstance3D, a: Vector3, b: Vector3) -> void:
	if mesh == null:
		return
	var delta := b - a
	mesh.global_position = (a + b) * 0.5
	if delta.length() < 0.001:
		return
	mesh.global_transform = mesh.global_transform.looking_at(b, Vector3.UP)
	mesh.rotate_object_local(Vector3.RIGHT, PI * 0.5)
	mesh.scale = Vector3(1, delta.length() / 0.32, 1)


func _tint_mesh(mesh: MeshInstance3D, color: Color) -> int:
	if mesh == null:
		return 0
	var count := 0
	if mesh.material_override is StandardMaterial3D and _is_fur(mesh.material_override):
		var dup := (mesh.material_override as StandardMaterial3D).duplicate() as StandardMaterial3D
		dup.albedo_color = color
		dup.resource_name = "Fur"
		mesh.material_override = dup
		count += 1
	if mesh.mesh == null:
		return count
	for surface in mesh.mesh.get_surface_count():
		var mat: Material = mesh.get_surface_override_material(surface)
		if mat == null:
			mat = mesh.mesh.surface_get_material(surface)
		if mat is StandardMaterial3D and _is_fur(mat):
			var dup := (mat as StandardMaterial3D).duplicate() as StandardMaterial3D
			dup.albedo_color = color
			dup.resource_name = "Fur"
			mesh.set_surface_override_material(surface, dup)
			count += 1
	return count


func _is_fur(mat: Material) -> bool:
	var n := mat.resource_name.strip_edges().to_lower()
	return n == "fur" or n.begins_with("fur.") or n.begins_with("fur ")


func _process(dt: float) -> void:
	if impact_cd > 0.0:
		impact_cd = maxf(0.0, impact_cd - dt)
	if ko > 0.0:
		ko = maxf(0.0, ko - dt)


func note_impact(speed: float) -> void:
	if not using_model or impact_cd > 0.0:
		return
	if speed >= 13.5:
		impact_cd = 0.45
		ko = 2.6
		_break_one()
		gore_event.emit("ko")
	elif speed >= 7.2:
		impact_cd = 0.45
		_break_one()
		gore_event.emit("crack")


func rip_part(part: String) -> void:
	if not using_model:
		return
	var side := _part_side(part)
	if part == "head":
		if rip_head:
			return
		rip_head = true
	elif part.begins_with("fore") and side >= 0:
		if rip_fore[side] or rip_arm[side]:
			return
		rip_fore[side] = true
		rip_hand[side] = true
	elif part.begins_with("arm") and side >= 0:
		if rip_arm[side]:
			return
		rip_arm[side] = true
		rip_fore[side] = true
		rip_hand[side] = true
	elif part.begins_with("hand") and side >= 0:
		if rip_hand[side] or rip_arm[side] or rip_fore[side]:
			return
		rip_hand[side] = true
	else:
		return
	_stump(part)
	_spawn_piece(part)
	gore_event.emit("rip" if ShushGame.gore != "off" else "tap")


func clear_gore() -> void:
	rip_arm = [false, false]
	rip_fore = [false, false]
	rip_hand = [false, false]
	brk_arm = [false, false]
	brk_hand = [false, false]
	rip_head = false
	ko = 0.0
	for node in stumps:
		if is_instance_valid(node):
			node.queue_free()
	stumps.clear()


func _break_one() -> void:
	var opts: Array[String] = []
	if not rip_arm[0] and not brk_arm[0]:
		opts.append("armL")
	if not rip_arm[1] and not brk_arm[1]:
		opts.append("armR")
	if not rip_hand[0] and not brk_hand[0] and not brk_arm[0] and not rip_arm[0]:
		opts.append("handL")
	if not rip_hand[1] and not brk_hand[1] and not brk_arm[1] and not rip_arm[1]:
		opts.append("handR")
	if opts.is_empty():
		return
	var pick: String = opts[randi() % opts.size()]
	var side := _part_side(pick)
	if pick.begins_with("arm"):
		brk_arm[side] = true
	else:
		brk_hand[side] = true


func _part_side(part: String) -> int:
	if part.ends_with("L"):
		return 0
	if part.ends_with("R"):
		return 1
	return -1


func _on_skeleton_updated() -> void:
	if _applying or skeleton == null:
		return
	_applying = true
	if rip_head and head_name != "":
		_collapse(skeleton.find_bone(head_name))
	else:
		_release(skeleton.find_bone(head_name) if head_name != "" else -1)
	for i in 2:
		var ui := skeleton.find_bone(upper_name[i])
		var fi := skeleton.find_bone(fore_name[i])
		var hi := skeleton.find_bone(hand_name[i])
		if rip_arm[i]:
			_collapse(ui)
		else:
			_release(ui)
		if rip_fore[i] and not rip_arm[i]:
			_collapse(fi)
		elif brk_arm[i] and fi >= 0 and not rip_arm[i]:
			var bent_f := skeleton.get_bone_global_pose(fi)
			bent_f.basis = bent_f.basis * Basis(Vector3.RIGHT, 1.7)
			skeleton.set_bone_global_pose_override(fi, bent_f, 1.0, true)
		else:
			_release(fi)
		if rip_hand[i] and not rip_arm[i] and not rip_fore[i]:
			_collapse(hi)
		elif brk_hand[i] and hi >= 0 and not rip_arm[i] and not rip_fore[i]:
			var bent := skeleton.get_bone_global_pose(hi)
			bent.basis = bent.basis * Basis(Vector3.RIGHT, 1.5)
			skeleton.set_bone_global_pose_override(hi, bent, 1.0, true)
		else:
			_release(hi)
	_applying = false


func _collapse(idx: int) -> void:
	if idx < 0 or skeleton == null:
		return
	var pose := skeleton.get_bone_global_pose(idx)
	pose.basis = Basis().scaled(Vector3(0.001, 0.001, 0.001))
	skeleton.set_bone_global_pose_override(idx, pose, 1.0, true)


func _release(idx: int) -> void:
	if idx < 0 or skeleton == null:
		return
	skeleton.set_bone_global_pose_override(idx, Transform3D(), 0.0, false)


func _stump(part: String) -> void:
	var parent_name := ""
	var child_name := ""
	var side := _part_side(part)
	if part == "head":
		parent_name = neck_name
		child_name = head_name
	elif part.begins_with("arm") and side >= 0:
		parent_name = shoulder_name[side]
		child_name = upper_name[side]
	elif part.begins_with("fore") and side >= 0:
		parent_name = upper_name[side]
		child_name = fore_name[side]
	elif part.begins_with("hand") and side >= 0:
		parent_name = fore_name[side]
		child_name = hand_name[side]
	if parent_name == "" or child_name == "":
		return
	var att := BoneAttachment3D.new()
	att.bone_name = parent_name
	skeleton.add_child(att)
	var child_idx := skeleton.find_bone(child_name)
	if child_idx >= 0:
		att.position = skeleton.get_bone_pose(child_idx).origin
	var level := ShushGame.gore
	var cap := MeshInstance3D.new()
	cap.mesh = MeshFactory.sphere(0.06, 12, 8)
	cap.material_override = MeshFactory.mat(Color(0.92, 0.86, 0.72), 0.45)
	att.add_child(cap)
	if level != "off":
		var bone := MeshInstance3D.new()
		bone.mesh = MeshFactory.cylinder(0.012, 0.06, 8)
		bone.material_override = MeshFactory.mat(Color(0.9, 0.84, 0.7), 0.55)
		bone.position.y = 0.03
		att.add_child(bone)
		var veins := 3 if level == "on" else 1
		for i in veins:
			var vein := MeshInstance3D.new()
			vein.mesh = MeshFactory.cylinder(0.004, 0.04, 6)
			vein.material_override = MeshFactory.mat(Color(0.45, 0.08, 0.16), 0.4)
			vein.position = Vector3((i - 1) * 0.012, 0.02, 0.01)
			att.add_child(vein)
	stumps.append(att)
	if level == "on":
		_decal()
	if level != "off":
		_burst(att.global_position)


func _spawn_piece(part: String) -> void:
	var piece := _limb_mesh(part)
	var body := RigidBody3D.new()
	var show := MeshInstance3D.new()
	if piece:
		show.mesh = piece
	else:
		show.mesh = MeshFactory.sphere(0.08, 10, 8)
	show.material_override = MeshFactory.mat(ShushGame.color_albedo(), 0.55)
	body.add_child(show)
	var shape := CollisionShape3D.new()
	var sphere := SphereShape3D.new()
	sphere.radius = 0.08
	shape.shape = sphere
	body.add_child(shape)
	var host := get_tree().current_scene
	if host == null:
		return
	host.add_child(body)
	var side_sign := -1.0 if part.ends_with("L") else 1.0
	body.global_position = global_position + Vector3(side_sign * 0.45, head_height * 0.35, -0.35)
	body.apply_central_impulse(Vector3(side_sign * 0.15, 0.35, 0.05))


func _limb_mesh(part: String) -> ArrayMesh:
	var mesh_node := _body_mesh()
	if mesh_node == null or not (mesh_node.mesh is ArrayMesh):
		return null
	var src := mesh_node.mesh as ArrayMesh
	var wanted: Array[int] = []
	var side := _part_side(part)
	if part == "head" and head_name != "":
		wanted.append(skeleton.find_bone(head_name))
	elif part.begins_with("arm") and side >= 0:
		wanted.append_array([skeleton.find_bone(upper_name[side]), skeleton.find_bone(fore_name[side]), skeleton.find_bone(hand_name[side])])
	elif part.begins_with("fore") and side >= 0:
		wanted.append_array([skeleton.find_bone(fore_name[side]), skeleton.find_bone(hand_name[side])])
	elif part.begins_with("hand") and side >= 0:
		wanted.append(skeleton.find_bone(hand_name[side]))
	return _extract(src, wanted)


func _body_mesh() -> MeshInstance3D:
	for node in find_children("*", "MeshInstance3D", true, false):
		var mesh := node as MeshInstance3D
		if mesh.mesh is ArrayMesh and mesh.mesh.get_surface_count() > 0:
			var arrays: Array = mesh.mesh.surface_get_arrays(0)
			if arrays.size() > Mesh.ARRAY_BONES and arrays[Mesh.ARRAY_BONES] is PackedInt32Array:
				return mesh
	return null


func _extract(src: ArrayMesh, bone_ids: Array[int]) -> ArrayMesh:
	var arrays: Array = src.surface_get_arrays(0)
	var verts: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var indices: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
	var bones: PackedInt32Array = arrays[Mesh.ARRAY_BONES]
	var weights: PackedFloat32Array = arrays[Mesh.ARRAY_WEIGHTS]
	if verts.is_empty() or indices.is_empty() or bones.is_empty():
		return null
	var stride := 4
	if bones.size() == verts.size() * 8:
		stride = 8
	var keep := {}
	var next_verts := PackedVector3Array()
	var next_idx := PackedInt32Array()
	var center := Vector3.ZERO
	var count := 0
	for t in range(0, indices.size(), 3):
		var ids := [indices[t], indices[t + 1], indices[t + 2]]
		var hit := false
		for id in ids:
			if _owns(id, bones, weights, stride, bone_ids):
				hit = true
				break
		if not hit:
			continue
		for id in ids:
			if not keep.has(id):
				keep[id] = next_verts.size()
				next_verts.append(verts[id])
				center += verts[id]
				count += 1
			next_idx.append(int(keep[id]))
	if count < 3:
		return null
	center /= float(count)
	for i in next_verts.size():
		next_verts[i] = next_verts[i] - center
	var out := ArrayMesh.new()
	var built := []
	built.resize(Mesh.ARRAY_MAX)
	built[Mesh.ARRAY_VERTEX] = next_verts
	built[Mesh.ARRAY_INDEX] = next_idx
	out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, built)
	return out


func _owns(vertex: int, bones: PackedInt32Array, weights: PackedFloat32Array, stride: int, bone_ids: Array[int]) -> bool:
	var best := -1
	var w := 0.0
	var base := vertex * stride
	for k in stride:
		if base + k >= bones.size():
			break
		var wk: float = weights[base + k] if base + k < weights.size() else 0.0
		if wk > w:
			w = wk
			best = bones[base + k]
	return w > 0.4 and bone_ids.has(best)


func _burst(at: Vector3) -> void:
	var host := get_tree().current_scene
	if host == null:
		return
	var n := 6 if ShushGame.gore == "low" else 14
	for i in n:
		var bit := MeshInstance3D.new()
		bit.mesh = MeshFactory.sphere(0.03, 6, 4)
		bit.material_override = MeshFactory.mat(Color(0.72, 0.12, 0.14), 0.45)
		host.add_child(bit)
		bit.global_position = at + Vector3(randf_range(-0.05, 0.05), randf_range(0, 0.08), randf_range(-0.05, 0.05))
		_fade(bit)


func _fade(bit: MeshInstance3D) -> void:
	var tw := create_tween()
	tw.tween_property(bit, "scale", Vector3(0.01, 0.01, 0.01), 0.8)
	tw.tween_callback(bit.queue_free)


func _decal() -> void:
	var host := get_tree().current_scene
	if host == null:
		return
	var quad := MeshInstance3D.new()
	var plane := QuadMesh.new()
	plane.size = Vector2(0.28, 0.2)
	quad.mesh = plane
	quad.material_override = MeshFactory.mat(Color(0.45, 0.05, 0.08), 0.9)
	host.add_child(quad)
	quad.global_position = Vector3(global_position.x, 0.03, global_position.z)
	quad.rotation.x = -PI * 0.5
