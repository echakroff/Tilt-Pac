# Tilt-Pac

A dot-maze chase played as a tilt marble maze. Hold the phone flat, screen up, and tilt to roll the ball. Runs in the phone's browser: static files, no build step, no install.

## Put it online

1. If this repo is private and you are on GitHub's free plan, make it public: **Settings > General > Danger Zone > Change visibility**.
2. **Settings > Pages > Source: Deploy from a branch**, branch `main`, folder `/ (root)`, **Save**.
3. After a minute or two open `https://echakroff.github.io/Tilt-Pac/` on the phone. Every push to `main` updates it.

If tilt does nothing, open **Sensor test** at the bottom of the game's menu.

## Controls

- **Tilt** rolls the ball. However you hold the phone when you tap Start counts as flat; **Flat** resets it.
- No sensor: drag on the board, or use arrow keys / WASD.
- **Chasers** (speed), **Gravity** and **Full tilt** are in the menu.

## Run and test locally

    python3 -m http.server          # then open http://localhost:8000
    node tools/test.js              # rules and physics
    python3 tools/browser_test.py   # real Chromium as a Pixel 6 (needs playwright)

## Change the look

Sprites and colors are swappable: see [themes/README.md](themes/README.md).

The font is Press Start 2P, licence in `assets/`.
