extends Node3D
## Loads every model Sculta built into assets/models and lines them up,
## spinning. Replace with your game; this only proves the pipeline works.

func _ready() -> void:
	var dir := DirAccess.open("res://assets/models")
	if dir == null:
		return
	var x := 0.0
	for file in dir.get_files():
		if not file.ends_with(".glb"):
			continue
		var scene := load("res://assets/models/" + file) as PackedScene
		if scene:
			var node := scene.instantiate()
			node.position = Vector3(x, 0.5, 0)
			add_child(node)
			x += 1.8

func _process(delta: float) -> void:
	for child in get_children():
		if child is Node3D and not (child is Camera3D or child is Light3D):
			child.rotate_y(delta * 0.6)
