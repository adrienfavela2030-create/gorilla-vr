extends Node
## Saved on the headset until the worker is configured. The server copy wins after a session.

const UNLOCKS := {
	"brute": 20,
	"digger": 40,
	"chainsaw": 60,
	"stalker": 80,
	"colossus": 100,
}

var color := Vector3i(2, 8, 3)
var zolts := 0
var xp := 0
var gore := "on"
var code := "public"
var lobby := "main"
var vip := false
var friends: Array[String] = []
var owned: Array[String] = []


func _ready() -> void:
	_load()


func level() -> int:
	return 1 + int(xp / 80)


func unlocked(id: String) -> bool:
	if id == "original" or id == "monkie":
		return true
	if level() >= int(UNLOCKS.get(id, 999)):
		return true
	return false


func add_xp(n: int) -> void:
	xp = maxi(0, xp + n)
	_save()
	if ShushConfig.has_server() and ShushAccount.token != "":
		ShushNet.post_json("/v1/xp", {"event": "match"})


func add_zolts(n: int) -> void:
	zolts = maxi(0, zolts + n)
	_save()


func apply_server_user(user: Dictionary) -> void:
	if user.has("xp"):
		xp = int(user["xp"])
	if user.has("zolts"):
		zolts = int(user["zolts"])
	if user.has("vip"):
		vip = bool(user["vip"])
	if user.has("color") and user["color"] is Dictionary:
		var c: Dictionary = user["color"]
		color = Vector3i(int(c.get("r", 2)), int(c.get("g", 8)), int(c.get("b", 3)))
	_save()


func color_albedo() -> Color:
	return Color(color.x / 9.0, color.y / 9.0, color.z / 9.0)


func _load() -> void:
	var cfg := ConfigFile.new()
	if cfg.load("user://profile.cfg") != OK:
		return
	color = cfg.get_value("p", "color", color)
	zolts = int(cfg.get_value("p", "zolts", 0))
	xp = int(cfg.get_value("p", "xp", 0))
	gore = str(cfg.get_value("p", "gore", "on"))
	code = str(cfg.get_value("p", "code", "public"))
	friends = []
	for item in cfg.get_value("p", "friends", []):
		friends.append(str(item))


func _save() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("p", "color", color)
	cfg.set_value("p", "zolts", zolts)
	cfg.set_value("p", "xp", xp)
	cfg.set_value("p", "gore", gore)
	cfg.set_value("p", "code", code)
	cfg.set_value("p", "friends", friends)
	cfg.save("user://profile.cfg")
