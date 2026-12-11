extends Node3D
## Headless frame of a ripped monkie. Not a headset capture.

var _frames := 0


func _ready() -> void:
	var world := ShushWorld.new()
	add_child(world)
	world.show_backrooms()
	var avatar := MonkieAvatar.new()
	avatar.position = Vector3(0, 0.9, 0)
	add_child(avatar)
	avatar.setup(Color(2.0 / 9.0, 8.0 / 9.0, 3.0 / 9.0))
	avatar.pose_hands(Vector3(-0.15, 0.7, -0.35), Vector3(0.42, 0.85, -0.2))
	avatar.rip_part("armL")
	var cam := Camera3D.new()
	cam.look_at_from_position(Vector3(0.15, 1.15, -1.7), Vector3(0, 0.85, 0))
	add_child(cam)
	cam.current = true


func _process(_dt: float) -> void:
	_frames += 1
	if _frames < 24:
		return
	var img := get_viewport().get_texture().get_image()
	var out := "user://gore.png"
	if OS.get_cmdline_user_args().size() > 0:
		out = OS.get_cmdline_user_args()[0]
	if img:
		img.save_png(out)
		print("SHOT ", out, " ", img.get_width())
	else:
		push_error("No viewport image")
	get_tree().quit()
