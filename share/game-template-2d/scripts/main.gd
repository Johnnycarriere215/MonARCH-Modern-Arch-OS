extends Node2D
## Starter: shows every SpriteFrames (.tres) in res://art as an animated
## sprite you can move with the arrow keys. Replace with your game; this only
## proves the sprite pipeline (Pixelorama / monarch-sprite -> Godot) works.

var player: AnimatedSprite2D
const SPEED := 90.0

func _ready() -> void:
	var dir := DirAccess.open("res://art")
	if dir == null:
		return
	var x := -40.0
	for file in dir.get_files():
		if not file.ends_with(".tres"):
			continue
		var frames := load("res://art/" + file) as SpriteFrames
		if frames == null:
			continue
		var s := AnimatedSprite2D.new()
		s.sprite_frames = frames
		s.position = Vector2(x, 0)
		add_child(s)
		s.play(frames.get_animation_names()[0])
		if player == null:
			player = s
		x += 40.0

func _process(delta: float) -> void:
	if player == null:
		return
	var v := Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")
	player.position += v * SPEED * delta
	if v.x != 0.0:
		player.flip_h = v.x < 0.0
