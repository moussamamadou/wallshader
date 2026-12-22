# Wallshader

A generative studio for phone and desktop wallpapers. Astro, TypeScript, Three.js (TSL on WebGPU, with a
WebGL 2 fallback), GSAP and WebCodecs through Mediabunny. Everything runs in the browser.

```sh
npm install
npm run dev      # http://localhost:4321
npm run check    # types
npm run build    # static site in dist/
```

- `?gl` forces WebGL 2.
- `/lab` is an unlisted bench for rendering any piece at any size and checking tiles and loops.
- `WALLSHADER_BASE=/path/` builds for a sub-folder. `WALLSHADER_RELATIVE=1` builds for any folder.

## Keys

Space capture or release. Arrows turn the dial. 1 to 4 change mode. R surprise. F keep. L copy link.
M sound. H hide everything. Ctrl or Cmd Z undo, with Shift to redo. Shift-drag shapes the material.

## Adding a piece

1. Create `src/arts/name.ts` exporting an `ArtDef`: parameters, four presets, the two parameters a drag
   shapes, a pose per screen shape, and `build`, which returns linear colour for a point.
2. Use `th` and `orbit` for time, multiplied only by whole numbers, or the loop will not close.
3. Add it to `src/arts/index.ts`. Its place there is its place on the dial.
4. Check it in `/lab` at phone and desktop shapes. The upper third of the phone frame belongs to the clock.

Design decisions, test results and known limits are in `../docs/wallshader.md`.
