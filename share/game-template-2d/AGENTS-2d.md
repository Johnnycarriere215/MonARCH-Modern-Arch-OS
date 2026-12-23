
## This is a 2D pixel-art game
- 480×270 base resolution, nearest-neighbour filtering, pixel snapping, the
  Compatibility renderer. Characters 16×16 or 32×32, one palette for the game.
- Sprites: see "Sprites" above. `art/hero_idle.tres` is a starter made by
  `tools/starter_sprite.py`; replace it with the game's own art.
- Levels: a `TileMapLayer` with a `TileSet` atlas from one PNG grid of tiles.
