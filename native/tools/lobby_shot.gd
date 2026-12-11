extends Node3D

var _frames := 0


func _ready() -> void:
	var world := ShushWorld.new()
	add_child(world)
	world.show_main()
	var avatar := MonkieAvatar.new()
	avatar.position = Vector3(-3.2, 0.9, 1.6)
	add_child(avatar)
	avatar.setup(Color(2.0 / 9.0, 8.0 / 9.0, 3.0 / 9.0))
	avatar.pose_hands(Vector3(-3.5, 1.0, 1.2), Vector3(-2.8, 1.05, 1.15))
	var fill := OmniLight3D.new()
	fill.light_energy = 1.4
	fill.omni_range = 14.0
	fill.position = Vector3(-3.0, 2.6, 2.2)
	add_child(fill)
	var cam := Camera3D.new()
	cam.look_at_from_position(Vector3(-2.2, 1.7, 3.2), Vector3(-4.6, 1.05, 1.0))
	add_child(cam)
	cam.current = true


func _process(_dt: float) -> void:
	_frames += 1
	if _frames < 6:
		return
	var img := get_viewport().get_texture().get_image()
	var out := "/opt/cursor/artifacts/native-lobby.png"
	if OS.get_cmdline_user_args().size() > 0:
		out = OS.get_cmdline_user_args()[0]
	if img:
		img.save_png(out)
		print("SHOT ", out)
	get_tree().quit()
