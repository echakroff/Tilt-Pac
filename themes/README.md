# Themes

A theme is a folder here with a `theme.json` and, if you want pixel art, one `sprites.png`. The rules, mazes and sounds stay the same.

## Make one (for example, pizza)

1. Copy `themes/template` to `themes/pizza`.
2. Paint over `sprites.png` in any pixel editor. Keep its size, the transparent background and the grid.
3. Edit the colors in `theme.json`.
4. Preview at `?theme=pizza`. To make it the default, set `window.THEME = 'pizza'` in `js/config.js`.

## The sheet

16 x 16 pixel cells, 7 across, 10 down. Columns are animation frames, left to right.

| Row | Name in theme.json | What | Frames |
|---|---|---|---|
| 0 | `player` | the rolling player | 4 |
| 1-4 | `chaser0` to `chaser3` | direct, ambusher, flanker, shy | 2 each |
| 5 | `scared` | any chaser after a power pellet | 2 |
| 6 | `scaredEnding` | the same, about to recover | 2 |
| 7 | `home` | an eaten chaser going home | 2 |
| 8 | `fruit` | cherry, strawberry, orange, pretzel, apple, pear, banana | 7 (one each, not animated) |
| 9 | `items` | dot, power pellet | 2 (one each) |

## theme.json

- `colors`: any you leave out come from the plain theme. `levels` is a list of `[wall, wall edge]` pairs, one per level, repeating. To use one wall color throughout, remove `levels` and set `wall` and `wallLine`.
- `sheet`, `cell`: the image and its cell size. Use 32 for finer art (sheet 224 x 320).
- `sprites`: for each name, `row`, `frames`, and optionally
  - `size`: drawn size in maze tiles (default 1.5; lanes are about 1.7 wide)
  - `fps`: animation speed (default 8)
  - `turn`: `roll` spins it with the distance rolled, `face` points it where it is going (draw it facing right), `none` keeps it upright (default)

Leave a name out of `sprites` and that thing is drawn as a plain ball, so you can swap one sprite at a time.
