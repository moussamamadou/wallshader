# Wallshader

A generative studio for phone and desktop wallpapers. Astro, TypeScript, Three.js (TSL on WebGPU, with a
WebGL 2 fallback), GSAP and WebCodecs through Mediabunny. Everything runs in the browser.

```sh
npm install
npm run dev      # http://localhost:4321
npm run check    # types, lint and formatting
npm run format   # formats the code
npm run build    # static site in dist/
```

- `?gl` forces WebGL 2.
- `/lab` is an unlisted bench for rendering any piece at any size and checking tiles and loops.
- `WALLSHADER_BASE=/path/` builds for a sub-folder. `WALLSHADER_RELATIVE=1` builds for any folder.
- The build is minified with Terser, and the site's own code is scrambled with javascript-obfuscator. Libraries are not.
  `WALLSHADER_PLAIN=1` builds without the scrambling, for reading a stack trace.

## Keys

Space holds or plays. Left and right turn the dial: the collection while playing, time once held.
C opens Customise, P opens Preview, S opens Save, Escape closes. R random variation. K adds to or removes
from favourites. L copies a link. M sound. H hides the controls and brings them back; in Preview and Customise a tap
on the artwork does the same, and the clock stays. Ctrl or Cmd Z undoes, with Shift to redo. While Preview
is open, Shift with the arrow keys nudges a crop cut from a wide canvas.

## Adding a piece

1. Create `src/arts/name.ts` exporting an `ArtDef`: parameters, four presets, the two parameters a drag
   shapes, a pose per screen shape, and `build`, which returns linear colour for a point.
2. Use `th` and `orbit` for time, multiplied only by whole numbers, or the loop will not close.
3. Add it to `src/arts/index.ts`. Its place there is its place on the dial.
4. Add three one-property edits for it to `src/app/moves.ts`, for the Customise panel. Group its sliders in `src/app/groups.ts`, for Fine-tune.
5. Check it in `/lab` at phone and desktop shapes. The upper third of the phone frame belongs to the clock.

Design decisions, test results and known limits are in `docs/wallshader.md`.
