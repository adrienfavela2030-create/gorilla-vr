extends Node
## Meta App ID and worker URL. Both stay empty until Adrien fills config/meta.cfg.

var app_id := ""
var api_url := ""


func _ready() -> void:
	var cfg := ConfigFile.new()
	if cfg.load("res://config/meta.cfg") == OK:
		app_id = str(cfg.get_value("meta", "app_id", "")).strip_edges()
		api_url = str(cfg.get_value("meta", "api_url", "")).strip_edges().trim_suffix("/")


func has_app_id() -> bool:
	return app_id != ""


func has_server() -> bool:
	return api_url.begins_with("http")
