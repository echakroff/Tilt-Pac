# Beetle Run (Tilt-Pac)

A dot-maze chase played as a tilt marble maze. Hold the phone flat, screen up, and tilt to roll the marble. Runs in the phone's browser: static files, no build step, no install.

## Put it online

1. If this repo is private and you are on GitHub's free plan, make it public: **Settings > General > Danger Zone > Change visibility**.
2. **Settings > Pages > Source: Deploy from a branch**, branch `main`, folder `/ (root)`, **Save**.
3. After a minute or two open `https://echakroff.github.io/Tilt-Pac/` on the phone. Every push to `main` updates it.

If tilt does nothing, open **Tilt sensor test** at the bottom of the game's menu.

## Controls

- **Tilt** rolls the marble. However you hold the phone when you tap Play counts as flat; **Set flat** resets it.
- No sensor: drag on the board, or use arrow keys / WASD.
- **Beetle speed**, **Gravity** and **Tilt for full speed** are in the menu.

## Run and test locally

    python3 -m http.server          # then open http://localhost:8000
    node tools/test.js              # rules and physics
    python3 tools/browser_test.py   # real Chromium as a Pixel 6 (needs playwright)

The font is Alfa Slab One, licence in `assets/`.
