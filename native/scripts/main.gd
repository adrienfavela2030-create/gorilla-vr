extends Node3D

var world: ShushWorld
var player: ShushPlayer
var place := "main"
var vote_phase := ""
var vote_left := 0.0
var vote_order: Array[String] = []
var tally := {}
var my_vote := ""
var hunt := false
var hunt_left := 0.0
var sonar := 45.0
var ui_player: AudioStreamPlayer
var tap_player: AudioStreamPlayer
var crack_player: AudioStreamPlayer
var amb_player: AudioStreamPlayer
var pressed := {}


func _ready() -> void:
	_audio()
	world = ShushWorld.new()
	world.name = "World"
	add_child(world)
	player = ShushPlayer.new()
	player.name = "Player"
	add_child(player)
	var xr := _start_xr()
	player.setup(xr)
	if player.avatar:
		player.avatar.gore_event.connect(_on_gore)
	_go("main")
	amb_player.play()


func _start_xr() -> bool:
	if DisplayServer.get_name() == "headless":
		return false
	if not ClassDB.class_exists("XROrigin3D"):
		return false
	var iface := XRServer.find_interface("OpenXR")
	if iface == null or not iface.is_initialized():
		if iface and iface.initialize():
			pass
		else:
			return false
	get_viewport().use_xr = true
	return true


func _audio() -> void:
	ui_player = _player("res://audio/ui.wav", false)
	tap_player = _player("res://audio/tap.wav", false)
	crack_player = _player("res://audio/crack.wav", false)
	amb_player = _player("res://audio/ambience.wav", true)
	amb_player.volume_db = -18


func _player(path: String, loop: bool) -> AudioStreamPlayer:
	var p := AudioStreamPlayer.new()
	var stream := load(path)
	if stream is AudioStreamWAV:
		stream.loop_mode = AudioStreamWAV.LOOP_FORWARD if loop else AudioStreamWAV.LOOP_DISABLED
	p.stream = stream
	add_child(p)
	return p


func _computer_key(id: String) -> void:
	if id == "r+":
		ShushGame.color.x = clampi(ShushGame.color.x + 1, 1, 9)
	elif id == "g+":
		ShushGame.color.y = clampi(ShushGame.color.y + 1, 1, 9)
	elif id == "b+":
		ShushGame.color.z = clampi(ShushGame.color.z + 1, 1, 9)
	elif id == "new" or id == "join":
		ShushGame.code = "QUEST"
	elif id == "leave":
		ShushGame.code = "public"
	if id.begins_with("r") or id.begins_with("g") or id.begins_with("b"):
		player.set_fur(ShushGame.color_albedo())
	_refresh_computer()


func _on_gore(kind: String) -> void:
	if kind == "tap":
		tap_player.play()
	else:
		crack_player.play()


func _go(where: String) -> void:
	place = where
	hunt = false
	if player:
		player.clear_gore()
	match where:
		"main":
			ShushGame.lobby = "main"
			world.show_main()
		"btm":
			ShushGame.lobby = "btm"
			world.show_btm()
			_start_vote()
		"backrooms", "facility", "warehouse":
			world.show_backrooms()
			_start_hunt()
		"mines":
			world.show_mines()
	ShushNet.join_room(ShushGame.lobby, ShushGame.code)
	_refresh_computer()
	ShushGame._save()


func _start_vote() -> void:
	vote_phase = "map"
	vote_left = 20.0
	tally = {}
	my_vote = ""
	vote_order = ["one", "two", "shift", "infect"]
	vote_order.shuffle()
	_paint_vote()


func _start_hunt() -> void:
	hunt = true
	hunt_left = 120.0
	sonar = 45.0
	var dummy := StaticBody3D.new()
	dummy.position = Vector3(0, 1.0, -4)
	dummy.set_meta("catch", true)
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(0.4, 1.2, 0.4)
	shape.shape = box
	dummy.add_child(shape)
	world.add_child(dummy)


func _process(dt: float) -> void:
	if player == null:
		return
	_hands(dt)
	if vote_phase != "":
		vote_left -= dt
		if vote_left <= 0.0:
			_advance_vote()
		elif world.clock:
			_paint_vote()
	elif hunt:
		hunt_left -= dt
		sonar -= dt
		if sonar <= 0.0:
			sonar = 45.0
			ui_player.play()
		if hunt_left <= 0.0:
			ShushGame.add_xp(25)
			_go("btm")


func _hands(dt: float) -> void:
	for i in 2:
		if player.grip(i) < 0.55:
			pressed.erase(i)
			continue
		var pos: Vector3 = player.hand_pos(i)
		var door: Node = world.nearest_meta(pos, "door")
		if door and not pressed.has(i):
			pressed[i] = true
			ui_player.play()
			_go(str(door.get_meta("door")))
			return
		var vote: Node = world.nearest_meta(pos, "vote")
		if vote and not pressed.has(i) and vote_phase != "":
			pressed[i] = true
			_cast(int(vote.get_meta("vote")))
			ui_player.play()
		var ore: Node = world.nearest_meta(pos, "ore")
		if ore and not pressed.has(i):
			pressed[i] = true
			tap_player.play()
			ShushGame.add_zolts(12)
			ShushGame.add_xp(8)
			ore.queue_free()
		var key: Node = world.nearest_meta(pos, "ckey")
		if key and not pressed.has(i):
			pressed[i] = true
			_computer_key(str(key.get_meta("ckey")))
			ui_player.play()
		var shop: Node = world.nearest_meta(pos, "shop")
		if shop and not pressed.has(i):
			pressed[i] = true
			if ShushGame.zolts >= 40:
				ShushGame.add_zolts(-40)
				ui_player.play()
	if (hunt or ShushGame.lobby == "btm") and player.grip(1) > 0.7:
		var speed: float = player.hands[1].get_real_velocity().length()
		player.note_impact(speed)


func _cast(slot: int) -> void:
	var choice := ""
	if vote_phase == "map" and slot < 3:
		choice = ["backrooms", "facility", "warehouse"][slot]
	elif vote_phase == "mode" and slot < vote_order.size():
		choice = vote_order[slot]
	if choice == "":
		return
	var weight := 2 if ShushGame.vip else 1
	tally[choice] = int(tally.get(choice, 0)) + weight
	my_vote = choice
	_paint_vote()


func _advance_vote() -> void:
	if vote_phase == "map":
		ShushGame.map_id = _winner(["backrooms", "facility", "warehouse"])
		vote_phase = "mode"
		vote_left = 20.0
		tally = {}
		_paint_vote()
		return
	vote_phase = ""
	_go(ShushGame.map_id if ShushGame.map_id != "" else "backrooms")


func _winner(keys: Array) -> String:
	var best := -1
	var opts: Array[String] = []
	for key in keys:
		var n := int(tally.get(key, 0))
		if n > best:
			best = n
			opts = [key]
		elif n == best:
			opts.append(key)
	if opts.is_empty():
		opts = [keys[0]]
	return opts[randi() % opts.size()]


func _paint_vote() -> void:
	var lines: PackedStringArray = []
	if vote_phase == "map":
		for name in ["BACKROOMS", "FACILITY", "WAREHOUSE"]:
			lines.append(name + "\nTAKE TO VOTE")
		lines.append("NEXT\nmodes")
	else:
		var labels := {"one": "ONE MONSTER", "two": "TWO MONSTERS", "shift": "SHAPESHIFTER", "infect": "INFECTION"}
		for id in vote_order:
			lines.append(str(labels[id]) + "\n" + str(int(tally.get(id, 0))))
	var left := maxi(0, int(ceil(vote_left)))
	world.set_vote_text(lines, "BE THE MONSTER\n0:%02d" % left)


func _refresh_computer() -> void:
	world.set_computer_text("SHUSHOS\n%s/%s\nR%d G%d B%d\nLv %d" % [
		ShushGame.lobby, ShushGame.code, ShushGame.color.x, ShushGame.color.y, ShushGame.color.z, ShushGame.level()
	])


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_G:
			ShushGame.color.y = clampi(ShushGame.color.y + 1, 1, 9)
			_refresh_computer()
			player.set_fur(ShushGame.color_albedo())
		elif event.keycode == KEY_BRACKETLEFT:
			_go("btm")
