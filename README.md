# Compass Carillon

A responsive 2D cartoon-style browser puzzle adventure.

## Run
1. Open `index.html` in a modern browser, or serve the folder with a local static server.

## Controls
- **Move**: `WASD` or Arrow keys; on touch devices use the directional pad.
- **Strike a bell**: `Space` or **STRIKE** button.
- **Dash**: `Shift` or **DASH** button.
- **Hear melody**: `M` or **Hear** button in the Bell Melody card.
- **Restart level**: `R`.
- **Pause**: `P` or **Pause** button.

## Game loop
Visit the bell stations in the numbered order shown in the **Bell Melody** panel (and previewed acoustically at the start of each chart). Move close to a bell and strike it to play its note. Wrong notes consume navigation energy. Once the full chord is complete, sail into the glowing acoustic gate while avoiding moving storm clouds. Both the navigation battery and dash reserve recharge gradually while stationary.

## Files
- `index.html` – page structure and HUD panels
- `style.css` – responsive nautical interface
- `game.js` – canvas rendering, movement, puzzles, levels, batteries, storms, audio, and scoring
