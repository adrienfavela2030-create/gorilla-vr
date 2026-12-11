extends Node
## Positions go through the worker's room socket when a session exists.
## Bans are refused by the worker before the socket opens.

signal peer_pose(peer_id: String, payload: Dictionary)
signal kicked

var socket := WebSocketPeer.new()
var connected := false
var status := "Offline."


func post_json(path: String, body: Dictionary) -> void:
	if ShushAccount.token == "" or not ShushConfig.has_server():
		return
	var http := HTTPRequest.new()
	add_child(http)
	http.request_completed.connect(func(_r, code, _h, raw):
		if code == 403:
			kicked.emit()
		http.queue_free()
	)
	var headers := PackedStringArray([
		"Content-Type: application/json",
		"Authorization: Bearer " + ShushAccount.token,
	])
	http.request(ShushConfig.api_url + path, headers, HTTPClient.METHOD_POST, JSON.stringify(body))


func join_room(lobby: String, code: String) -> void:
	if not ShushConfig.has_server() or ShushAccount.token == "":
		status = "No server session. Movement stays on this headset."
		return
	var url := ShushConfig.api_url.replace("https://", "wss://").replace("http://", "ws://")
	url += "/v1/room/%s/%s?token=%s" % [lobby, code, ShushAccount.token.uri_encode()]
	socket = WebSocketPeer.new()
	var err := socket.connect_to_url(url)
	connected = err == OK
	status = "Joining %s/%s" % [lobby, code] if connected else "Room socket failed."


func send_pose(payload: Dictionary) -> void:
	if socket.get_ready_state() != WebSocketPeer.STATE_OPEN:
		return
	payload["t"] = "pose"
	socket.send_text(JSON.stringify(payload))


func kick(peer_id: String) -> void:
	if socket.get_ready_state() != WebSocketPeer.STATE_OPEN:
		return
	socket.send_text(JSON.stringify({"t": "kick", "id": peer_id}))


func _process(_dt: float) -> void:
	if not connected:
		return
	socket.poll()
	if socket.get_ready_state() == WebSocketPeer.STATE_CLOSED:
		connected = false
		status = "Room closed."
		return
	while socket.get_available_packet_count() > 0:
		var text := socket.get_packet().get_string_from_utf8()
		var data = JSON.parse_string(text)
		if typeof(data) != TYPE_DICTIONARY:
			continue
		if str(data.get("t", "")) == "kick":
			kicked.emit()
		elif str(data.get("t", "")) == "pose":
			peer_pose.emit(str(data.get("from", "")), data)
