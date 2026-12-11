extends Node
## Headset Meta login when an App ID is set. Otherwise an offline player.
## The plugin only initializes on Android, and it refuses to pretend a dev name is Meta.

signal ready_user

var user_id := ""
var display_name := "Dev Monkie"
var entitled := false
var dev_fallback := true
var provider := "offline"
var note := "No Meta App ID is set. This is the offline player, not a Meta account."
var role := "player"
var vip := false
var token := ""


func _ready() -> void:
	_login()


func _login() -> void:
	if not ShushConfig.has_app_id():
		_finish_dev(note)
		return
	if OS.get_name() != "Android":
		_finish_dev("Meta login runs on the headset. This machine stays on the offline player.")
		return
	if not ClassDB.class_exists("MetaPlatformSDK"):
		_finish_dev("The Godot Meta Platform SDK plugin did not load.")
		return
	var sdk: Object = ClassDB.instantiate("MetaPlatformSDK")
	var started: bool = false
	if sdk.has_method("initialize_platform"):
		sdk.call("initialize_platform", ShushConfig.app_id)
		started = true
	elif sdk.has_method("initialize_platform_async"):
		sdk.call("initialize_platform_async", ShushConfig.app_id)
		started = true
	if not started:
		_finish_dev("The Platform SDK has no initialize method.")
		return
	# Entitlement, then the logged-in user. Failures stay on the offline player.
	if sdk.has_method("entitlement_get_is_viewer_entitled_async"):
		var ent = sdk.call("entitlement_get_is_viewer_entitled_async")
		if not await _wait_request(ent):
			_finish_dev("The entitlement check did not succeed. The app id may be wrong, or the build is not on a release channel.")
			return
	entitled = true
	var uid := ""
	if sdk.has_method("user_get_logged_in_user_id"):
		uid = str(sdk.call("user_get_logged_in_user_id"))
	var dname := ""
	if sdk.has_method("user_get_logged_in_user_async"):
		var req = sdk.call("user_get_logged_in_user_async")
		var user = await _wait_request(req)
		if user is Object:
			if user.has_method("get_display_name"):
				dname = str(user.call("get_display_name"))
			elif user.has_method("get_user_name"):
				dname = str(user.call("get_user_name"))
			if uid == "" and user.has_method("get_user_id"):
				uid = str(user.call("get_user_id"))
	if uid == "":
		_finish_dev("The headset did not return a user id.")
		return
	user_id = uid
	display_name = dname if dname != "" else "Monkie"
	dev_fallback = false
	provider = "meta"
	note = "Signed in from the headset."
	_apply_role()
	await _open_server_session(sdk)
	ready_user.emit()


func _wait_request(req: Variant) -> Variant:
	if req == null:
		return null
	if req is Object and req.has_signal("completed"):
		var result: Array = await req.completed
		if result.is_empty():
			return null
		return result[0]
	# Some builds complete synchronously.
	return req


func _open_server_session(sdk: Object) -> void:
	if not ShushConfig.has_server():
		return
	var nonce := ""
	if sdk.has_method("user_get_user_proof_async"):
		var proof = await _wait_request(sdk.call("user_get_user_proof_async"))
		if proof is Object and proof.has_method("get_nonce"):
			nonce = str(proof.call("get_nonce"))
		elif proof is String:
			nonce = proof
	if nonce == "":
		note += " Server session needs a user proof, so zolts stay on this headset until that call succeeds."
		return
	var http := HTTPRequest.new()
	add_child(http)
	var body := JSON.stringify({"userId": user_id, "nonce": nonce, "displayName": display_name})
	var err := http.request(ShushConfig.api_url + "/v1/auth/native", ["Content-Type: application/json"], HTTPClient.METHOD_POST, body)
	if err != OK:
		return
	var responded: Array = await http.request_completed
	if responded.size() < 4 or int(responded[1]) != 200:
		note += " The server refused the headset proof."
		return
	var parsed = JSON.parse_string(responded[3].get_string_from_utf8())
	if typeof(parsed) == TYPE_DICTIONARY and parsed.has("token"):
		token = str(parsed["token"])
		if parsed.has("user") and parsed["user"] is Dictionary:
			var u: Dictionary = parsed["user"]
			role = str(u.get("role", role))
			vip = bool(u.get("vip", vip))
			ShushGame.apply_server_user(u)


func _apply_role() -> void:
	var handle := display_name.strip_edges().trim_prefix("@").to_lower()
	if handle == "vxfs":
		role = "owner"
	elif handle == "caydeeagoat_80895":
		role = "coowner"
	# The server overwrites this after a verified session. A matching display name alone is not the lock.


func _finish_dev(why: String) -> void:
	user_id = "dev-local"
	display_name = "Dev Monkie"
	entitled = false
	dev_fallback = true
	provider = "offline"
	note = why
	role = "player"
	ready_user.emit()


func is_owner() -> bool:
	return role == "owner"


func is_staff() -> bool:
	return role == "owner" or role == "coowner"
