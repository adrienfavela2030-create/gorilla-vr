extends SceneTree
## Headless still of the monkie in the lobby. Not a headset capture.

func _initialize() -> void:
	call_deferred("_shoot")


func _shoot() -> void:
	var world := ShushWorld.new()
	root.add_child(world)
	world.show_main()
	var avatar := MonkieAvatar.new()
	root.add_child(avatar)
	avatar.setup(Color(2.0 / 9.0, 8.0 / 9.0, 3.0 / 9.0))
	avatar.position = Vector3(0, 1.05, 0.4)
	avatar.pose_hands(Vector3(-0.34, 1.15, 0.05), Vector3(0.38, 1.22, 0.02))
	var cam := Camera3D.new()
	cam.position = Vector3(0.7, 1.55, 2.5)
	cam.look_at(Vector3(0, 1.2, 0.4))
	root.add_child(cam)
	cam.current = true
	for _i in 8:
		await process_frame
	var img := root.get_texture().get_image()
	var out := "user://monkie.png"
	if OS.get_cmdline_user_args().size() > 0:
		out = OS.get_cmdline_user_args()[0]
	if img:
		img.save_png(out)
		print("SHOT ", out, " ", img.get_width(), " ", img.get_height())
	else:
		push_error("No viewport image")
	quit()
