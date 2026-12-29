# Shaderframe: design and technical notes

It was called Wallshader until 27 December 2026, when it was renamed because wallshader.com is another company's live wallpaper
app. The repository, this file's name, the `WALLSHADER_` build settings and the browser storage keys keep the old name, so deploys and
saved favourites go on working. The address stays wallshader.moussamamadou.com until a new one is live.

Shaderframe is an interactive studio for generative phone and desktop wallpapers. It began in the ShaderPaper
repository and moved here on 24 December 2026, with its history. It is separate from ShaderPaper's print-shop idea:
nothing here decides that brand's positioning, pricing or supplier.

## What the references said

- Shader Development Studio (Awwwards Site of the Day, 20 April 2026) and Astrodither (Site of the
  Day, Astro with Three.js WebGPU) show the bar for craft, and show that the stack is viable.
- Teenage Engineering's OP-1 supplied the idea of tactility: one physical control whose meaning
  changes with context, and a screen that answers it immediately.
- Phone makers' own wallpaper sets share three habits: one subject, a calm upper third for the clock,
  and a single light source. Those became rules for every composition here.
- WebGPU now ships in current Chrome, Edge, Safari 26 and Firefox, but not everywhere, so WebGL 2 is a
  real second path and not an error page.

Sources: awwwards.com/sites/shader-development-studio, awwwards.com/sites/astrodither,
utsubo.com/blog/webgpu-threejs-migration-guide, iquilezles.org, mediabunny.dev.

## The one-page studio

Customise and Save open over the same held artwork instead of replacing it. Customise edits the frame with three one-tap changes, a
separate colour picker and, under Fine-tune, the original sliders. Save is preview and export in one: it lays the screen on the canvas, with
the Lock Screen clock settling over the exact frame, and puts everything about that screen in one panel: which device, Lock or Home, how
the picture sits, whether it is darkened, and which file. Save wallpaper stays at the foot of the panel however far it is scrolled. Pointing at
an edit shows it on the whole picture before it is chosen. The first phone crop starts at a place picked by eye for each piece (`PORTRAIT` in
`src/app/moves.ts`) and shifts only as far as the clock needs. A phone crop may be wider than the canvas, because the art continues past it.
Closing a panel returns to exactly the moment it was opened from.

In Customise and Save, the eye, H, or a tap on the artwork clears the interface and leaves the phone, its clock and
the picture exactly where they were. A drag or pinch never counts as a tap. Darken changes only the screen being previewed. A line under it
speaks up when the clock's own colour has less than 3 to 1 contrast.

Ribbon opens the collection and Fade comes second. Over one loop, eight evenly spaced moments of Ribbon differ by 53 to 63 levels
(root mean square, out of 255), so freezing it gives visibly different frames. That is a measurement of change, not of preference: nobody
outside the project has yet judged it.

iPhone Duo has two screens: 1398 × 2034 closed and 2670 × 1878 open (apple.com/iphone-duo/specs). Both stand 117.8 mm
tall, so in a wide window the open screen starts at the closed one's framing and only gains width. Each has its own crop and darkening,
and Save writes both files. It is drawn as one phone, never as two: a button in the Save panel opens and closes it
(`src/app/fold.ts`). With reduced motion it switches without folding.

The shape is measured from the device drawings in Apple's Human Interface Guidelines. Closed, the hinge side has nearly square
corners and a strip of hinge outside them, and the other side is round. Camera, time, status ring and dock stand along the right edge.
Apple shows the Lock Screen clock at top centre on the open screen held upright. Its place on the closed screen, and on the open one
held sideways, is still an **assumption**, as is whether iOS accepts a different photo for each screen.

## Where the buttons stand

Reworked on 24 December 2026, after an audit of every button and a critique the owner passed on. How often each is needed is a judgement:
nothing counts real taps.

- **The dial is time, always.** It runs with the artwork while it plays, and a hand on it stops both. Before, it was the collection while
  playing and time once held, so the same drag did two things.
- **The artworks have their own switcher**, in the header over the dial, in every mode: back, forward, and a list of them all. A swipe or a
  scroll on the picture also changes artwork, playing or held, and the moment is kept. This replaces Browse artworks, which moved about.
- **One set of buttons** holds what is done again and again: Undo, Redo and Random, then Keep and Favourites with its count, then Hide. From 821 px
  wide and 600 px high it is a column on the right, beside the panel when one is open, so the space over the dial is the picture's. Smaller windows
  have no free side, so there it is a row just over the ring or the sheet. In Save the preview makes room for the column. It was a row over the dial
  everywhere, and before that inside the ring, where it crowded the curve. Undo and Redo are dimmed when there is nothing to do.
- **The list of artworks shows a small picture of each**, in its first colours, in place of a strip of colours. They come from one 39 KB file fetched
  when the list first opens (`src/assets/pieces.webp`, order in `src/arts/pictures.ts`). A new or changed artwork needs its picture made again.
- **Every key is listed** under Keyboard shortcuts in the menu, or with `?`. Beside the older keys, F opens Favourites, A the artworks, 1 to 4 choose
  the screen in Save, and Ctrl or Cmd S opens Save and then saves. The list is not offered on touch screens.
- **Sharing and search**: `public/og.jpg` is the 1200 by 630 preview of a shared link, made from Ribbon, Plume and Tube drawn by the engine
  itself. The page also carries its title, description, canonical address (wallshader.moussamamadou.com), icons, web manifest and
  structured data; `robots.txt`, `sitemap.xml` and a real 404 page stand beside it. `_headers` lets browsers keep the hashed files a year.
- **The name stands alone**: the arc and triangle were removed at the owner's request. A phone header and the icons carry the S of the name.
- **Plainer details, 27 December 2026**, from two "unslop your UI" videos the owner sent. A chosen row is filled instead of carrying a coloured bar on its
  left. Panels show a thin scrollbar where there is a mouse. All tabs are underlined in the same ink. Controls use four text sizes, 12, 14, 16 and 20 px,
  beside the display sizes. Middle dots, the tick and typed arrows are gone, except on pictures of keys. The dark gradients behind the title and the
  header stay, because they keep the words readable on any artwork.
- **Parts 3 to 5 of the same videos, 29 December 2026**. One button on the ring is bright at a time, and it is the next step: Freeze while the
  artwork plays, Save once it is held. The address bar follows the design, so a reload brings back the artwork, colours and frame; an untouched visit
  keeps a clean address. Rows of sizes fill lightly under the pointer and their digits line up. Messages say saving, not export or encode.
- **Linting**: oxlint treats its `correctness` and `suspicious` groups as errors. Each rule that is off says why in `.oxlintrc.json`.
- **Accessibility pass, 24 December 2026**, against WCAG 2.2 AA. Measured on the pixels of all 21 artworks, the title and header keep at least
  4.5:1, and icons 3:1. Opened with a key, a panel takes focus and gives it back on closing, and focus stays put when the panel is written
  again. Focus shows as a light ring with a dark one round it on the picture, and as a lit rim on the dial. Keys without Ctrl or Cmd can be switched
  off in the list of keys. In Save, four arrows under More sizes and formats place the picture without dragging. A window up to 820 px wide and
  under 460 px high, as at 400% zoom, keeps its shape and scrolls. Higher contrast and Windows high contrast are honoured.
- **Random opens a new picture out of its own button** in a circle with the crisp edge and shadow the dial uses, in 0.75 s, and undo closes it back
  into the button in 0.65 s. Both pictures keep their own colours. In Both, one circle crosses the two screens. It melted before, which showed two
  pictures on top of each other in greyed colours, and in Both it cut. Edits that only slide numbers, such as a colour, still travel through every
  step between, undone or not. A tap during a change hurries it to its end first, so quick taps flow.
- **Customise and Save** are filled pills either side of Freeze. Save is the bright one.
- **Shape steps stack.** Each thumbnail carries a plus or a minus for the way the next tap goes.
- **Every slider has a mark where it starts.** A double click or double tap, or Backspace, puts one back. Reset all sliders, and Reset beside the
  position, show only when there is something to put back.
- **One device becomes another in a single movement** of 0.75 s (`shift.ts`), quick to start and slow to settle. Shape, frame, cut and picture
  move on one clock. The old clock and icons are gone by a fifth of the way and the new ones come in as the shape comes right, so nothing is
  ever seen on the wrong shape. With Both, a phone moves aside as the desktop lights up behind it, and a desktop steps back as a phone rises from
  below. A tap on the way turns it from where it is. Before, the clock and icons cut at once, a third of a second passed before anything moved, and
  Both filled the whole window for a few frames.
- **Both** saves two screens and adjusts one at a time: the one a ring points out for a moment, chosen by touching it or in the panel.
  Lock and Home belong to the phone, so they show only while the phone is the one adjusted.
- **On a phone, Save shows the whole wallpaper above the sheet.** Hiding the controls gives it the whole screen. The Customise sheet has a
  handle to pull it down by; the cross only ever closes.
- After a save the button says so, then offers to save again. A change to the picture or the moment makes it Save once more.
- **The ring sinks while saving**, as nothing there needs it.
- **The eye** hides the controls and stands with the other buttons. Only Save on a phone, which has no row, keeps it in the header. The menu keeps only Copy design link and sound.
- **Phone, Foldable, Desktop** are Apple's: iPhone, iPhone Duo and Mac. Someone visiting on an Android phone still gets their own screen
  under Phone. Android and every other size are under More sizes and formats.
- A saved file offers a link to the design. A favourite can be removed from the list itself, and put back from the message that says so.

## Three directions

| | Tumbler | Sample book | Lightbox |
|---|---|---|---|
| Idea | The screen is a combination lock. A lens ring turns the artwork in concentric rings. | Heavy material swatches on a binding post, fanned and pulled forward. | Loops as film strips on a light table, with a loupe. |
| Originality | High | Medium, common in paint and textile sites | Low, a familiar photography device |
| Visual impact | High: the art fills the screen and does the moving | Medium: the art sits on an object | Medium: the art is small |
| Usability | One control to learn, reused everywhere | Clear for browsing, weak for editing | Clear for frames, weak for choosing |
| Feasibility | Two live pictures and one compositing pass | Needs many live pictures at once | Needs many live pictures at once |

The scores are design judgement, not user research. **Tumbler won** because it is the only one in which
the artwork itself is the interface.

How it carries through:

- Changing artwork turns the ring and sends one circle up from under the dial and out past the corners, with the next artwork inside it. Its edge is crisp, one
  pixel wide, and it drops a soft dark shadow on the last artwork, which grows as the circle rises (the owner's request). The shadow
  is 0.82 dark at the edge and reaches 0.72 of the journey. At 0.94 and 0.45 it looked harsh. Both pictures turn
  with the dial, 1.9 times as far as it does, and a little later, so the turn is still going on while the circle passes. On a narrow screen they
  turn less, as there is less picture beside it. This is the same in both directions: turning back also sends the circle up, never down into the
  dial, and only the way the pictures turn and the side the title comes from change. Only the part of each picture that shows is drawn, so there
  is real picture wherever it turns in from, and it is sharper while it moves.
  Many versions led here on 24 December 2026, each changed at the owner's word: nine rings that slid the next picture in from the side, one hard
  circle, rings and circle together, then six, three, five and two circles, with wavy edges, bright edges, and light that rose in steps. Then one
  circle with a gradient that went to black, which was too dark, and one where both pictures went out of focus instead of dark. The owner did not
  like the blur, and it made a frame of a turn 1.5 times as slow to draw. A dark overlay as wide behind the circle as ahead of it hid the circle. With the
  dark kept short behind it, one circle stood out clearly, and the owner then asked for three, and for
  each to go from dark to transparent. Before that the next artwork stayed dim until all three had passed. The owner then
  chose the crisp circle with a shadow and a wider turn. A turn of 1.02 s was too slow for them.
- **One clock.** The dial's position decides where everything else is: the circle, the turn of the pictures, the title, the colours of the dial
  and the clicks. No part has a timer of its own. Before this, measured from one key press, the title and colours changed at
  once, the dial stopped at 0.3 s, the circle at 0.75 s, the last ring at 1.1 s, and the closing click came at 1.4 s. Now the title changes as
  the circle's edge passes, and the dial, the picture and the one soft tap
  land together at 0.69 s. Under a finger the picture follows the hand with no delay, so a turn that is taken back lowers the circle again.
- Nothing of the change may stay behind. A light on each ring as it locked was tried and removed on 24 December 2026: it only faded while the
  dial moved, so one line stayed on the picture for good and kept a held picture redrawing. After a turn, the picture must match the same
  picture drawn clean, pixel for pixel, and a held picture must not redraw at all.
- One push on a trackpad turns one piece. The scrolling a trackpad adds after the fingers have left is let run out. A fresh
  push counts as soon as the next piece is nearly in place.
- One turn of the shutter ring is one loop of the artwork.
- **Lock Screen to Home Screen** in Save is one 0.75 s movement (the owner's request; before, it cut): the clock and what is under it lift away and
  are gone before the widgets and apps come up, lowest row first, and the way back is the reverse. The camera, the bar at the foot and the
  wallpaper never move. A tap half way turns it round from where it is. The line under the choice slides across. See `unlock.ts`.
  On the foldable the signal ring is on both screens but lower on the Home Screen, under the time. Showing both rings for a moment made them overlap (found by the
  owner), so now there is one ring: it slides down before the time appears, and up only once the time has gone.
- **The foldable opens as the iPhone Duo does** (the owner's request, 24 December 2026). What is on the screens does not swing with the leaf. It stays where it is in
  space and the leaf is a window moving over it, sharp at the hinge and out of focus towards the free edge, darker as it turns. The half that lies still is always sharp (the owner's correction), and so is the frame. The crease is kept barely visible (also the owner's wish). The
  description followed is empirical.health's study of Apple's animation. In `fold.ts` each leaf's content carries the inverse of the leaf's own perspective, and three masked
  copies are blurred by growing amounts. The picture is read a second time, coarse and reaching past its edges, as the near side of a leaf shows more than the screen.
- **What opens from a button comes out of it** and goes back into it (the owner's request; before, the menu cut in and out): the menu, the artwork
  list and the i card grow from their corner in half a second with their rows following, and close backwards at twice the speed. A press half way turns it round. The two lines
  of the menu button cross while it is open. The box is `hidden` from the moment it starts to close, so nothing else waits for it. See `popup.ts`.
- **The i beside the name** opens a small Made by card, the pattern of the owner's other pieces (Groove, Brick Game). The name is written in the
  colours of the artwork on show that reach 3 to 1 on the card. Escape, a press outside, or tabbing past it closes it.
- **Sounds** (off until asked for) are those of Groove, the owner's other piece (the owner's request, after clicks, taps and paper): chimes in
  D major pentatonic with a 3.4 s echo over a chord that wakes and dies away. Another artwork is one soft chime a step or two along the scale, the
  loop ring is fainter ones, Random and a new device are a strum, pause and play are two notes down and up. All synthesised, nothing fetched, and
  the instrument sleeps after 9 s of silence.
- During a change the ring carries the time scale of the last artwork away and brings the next one's round behind it. Every loop has its
  own length, so each artwork has its own scale. The two are never legible at once.
- Holding stops on the exact frame on screen. Only playing resumes time.
- The colours of the dial and the panels come from the artwork's palette, except while a palette or crop is being judged, when the room
  turns a plain, neutral grey.
- The name of the piece is set in capitals (the owner's choice, 24 December 2026).
- Lettering on the artwork is always white, over a black shade in the lower left corner and along the top (the owner's choice, 24 December 2026).
  Before that it was black or white, whichever the picture behind it asked for. The shade is strong enough for a pure white picture: at least
  4.4 to 1 for the title, 6.1 for the line under it and 3.1 for the top bar. It is part of the page and never of a saved wallpaper.

## From the first set

Plasma and Iridescence from the brief were replaced. Plasma tends to become another warped-noise
gradient, so **Reed** (fluted glass) took its place, and has since been removed. Iridescence became **Nacre**, a soap film with
real thin-film optics, first as a bubble and then across the screen. The owner had it removed on 24 December 2026. Twelve pieces were made first;
two remain.

| Piece | Method | Motion |
|---|---|---|
| Chrome | Sine-flow height field reflecting an airbrushed studio | Slow pour |
| Silk | Folded height field with anisotropic sheen and weave | Cloth settling |

## Abstract, and to every edge

Two reviews by the owner on 23 December 2026 set the rules for every piece:

1. **The picture runs past every edge, and no single object holds the middle.** An object in the middle does not work as a wallpaper.
   Eclipse, Magnetic, Knot, Frost and Gyroid were removed, and Nacre lost its bubble.
2. **Abstract only. Nothing that depicts nature or a scene.** Dunes, Horizon, Aurora and Caustics were removed, and so were Rain, Clouds, Magma,
   Tide and Scales, which had been made earlier the same day.

Bloom, a flower, and Arcs, a pattern of quarter rings, were removed at the owner's request on 24 December.

A third rule came the same night:

3. **It has to move, and movement has to suit it.** Each piece was measured with its first palette and no grain, 0.4 seconds apart at three places in its loop,
   and compared by eye over eight moments of the loop. Two things were counted: how much of the picture changes, and how much of that change is something
   *travelling* and not a colour changing on the spot.

| Removed | Why |
|---|---|
| Exposure, Reed, Lumen | Only 10 to 19% of the picture changes in 0.4 s |
| Echo, Strata | The change is slight: under 9 of 255 levels in an eighth of a loop, where Fade and Chrome pass 40 |
| Cubes, Weave, Pins, Drag | Mostly colours changing in place: less than half of the change is anything moving |

Dots also stays in place, but a wave of size visibly passes through it, so it was kept. That is a judgement by eye.

On 24 December the owner found some loops so slow that they did not seem to move, and asked for no rush in fixing it. In one second, ten pieces
changed the picture by about 7 to 12 of 255 levels on average, or had edges that crept, where Ribbon changes by 26. Only their loops were
shortened, so every picture, link and favourite is the same and only the pace is new. All but Enamel now change by 11 to 18, still under Ribbon.

| Loop | Seconds before | Seconds now |
|---|---|---|
| Abacus | 20 | 10 |
| Veil | 16 | 9 |
| Dots | 14 | 8 |
| Reed | 16 | 10 |
| Beam, Nacre | 18 | 11 |
| Blend | 20 | 12 |
| Waves | 12 | 8 |
| Enamel | 20 | 14 |
| Silk | 16 | 12 |

The fourth is about colour:

4. **High saturation, high contrast.** The owner's stated preference, 24 December 2026. All 56 palettes were rendered and measured for
   saturation and tonal range, and 21 that were pale, greyish or flat were replaced or strengthened, among them Milk, Pastel, Bone (twice),
   Meringue, Daylight and Lilac. Four black-and-white palettes stay (Lines, Waves, Chrome and, until it was removed later that day, Check): they have no colour, but their contrast
   is among the highest in the set. Keeping them is a judgement, not something the owner asked for.

| Piece | Method | Motion |
|---|---|---|
| Veil | Curved sheets drawn back to front, bright at the edge and clear behind it | Each sheet sways in its own time |
| Blend | Five fields share the surface; the strongest at each point mix | Fields drift and swirl |
| Lines | Evenly spaced lines displaced by a relief that is never shown | One line passes per loop while the relief shifts |
| Beam | Half-planes of light, cut hard on one side, added together | The panes tilt against each other |
| Dots | A halftone screen large enough to see each dot | A field swells and shrinks the dots |

A saved link or favourite of a removed piece is ignored, and the studio opens on Ribbon. The pre-pass in `src/engine/piece.ts`, which lets a piece
prepare a grid before it draws, was used only by Caustics. No piece uses it now.

## Pieces after fragments.supply

The owner named five groups of work on fragments.supply (by Phobon) as food for thought on 24 December, with the instruction not to copy them.
Only the published thumbnails were looked at, not any shader code. What the groups share, and what was taken from them:

- **Darkness is part of the picture.** Large areas fall to near black, so the light reads as light and a clock has somewhere to stand.
- **Light burns out.** The brightest places run to white, with strong colour just around them.
- **Grain belongs to the piece.** Fade carries twice the usual amount.
- **Dense next to empty.** Fine detail sits beside a calm area, never spread evenly.

Five pieces were made. Drag, Exposure and Lumen were removed the same night under the third rule; two remain.

| Piece | Prompted by | What it is instead | Method |
|---|---|---|---|
| Fade | Bands | One long gradient cut into curved bands that have slipped past each other | A light profile runs along each band, offset band by band |
| Enamel | Slate | Thick glossy paints with raised edges, folded thin in places and open in others | Six bends of the plane, then layers whose width is squeezed and opened |

## Eight pieces from ShaderPaper

All 54 ShaderPaper posters were reviewed as wallpapers. Eight were rebuilt because they stand up at phone
size and do not repeat a piece already here. Knot, Gyroid, Horizon, Pins and Cubes have since been removed. They are new shader code that keeps each poster's
construction, with motion, depth and lighting added.

| Piece | Poster | Method | Motion |
|---|---|---|---|
| Ribbon | Satin Ribbon | Strip whose tilt sets both its width and its light | Turns full circle |
| Waves | Wave Bands | One wave at shifted phase, with two swells | The wave travels |
| Vortex | Vortex | Logarithmic spiral ribbons with a satin normal, its eye in the middle of every screen | Falls inward forever |

Left out: posters whose subject Shaderframe already covered at the time (Chrome, Eclipse, Dunes), posters composed inside
a paper margin (Cut Cells, Warp Stripes, Rhythm, Stones), and fine line work that shimmers when it moves
(Fingerprint, Flow, Engraving). Waves and Vortex are patterns, so a clock sits on them less
easily than on the others. The Frame panel measures this and offers a quiet zone.

ShaderPaper's Vortex was itself made after *Vortex* from Radiant (github.com/pbakaus/radiant), MIT License,
Copyright (c) 2025 Paul Bakaus.

Every moving term is a whole-number harmonic of the loop angle, so loops close mathematically.

## Previewing a screen

Phone, iPhone Duo and desktop are all previewed on the picture itself: the screen stands still, the rest of the picture goes on around it in
grey, and dragging or scrolling moves both. Any screen may be moved past the edges of the canvas, because the art goes on there. Only an
upright window previewing a desktop still shows it as an object in a plain room, since that desktop has a composition of its own.

## Architecture

- `src/engine/`: renderer, tiling, development (tone, sRGB, grain, dither), read-back. Knows no UI.
- `src/arts/`: one file per piece, with its parameters, presets, framing per screen shape and shader.
- `src/app/`: document and history, stage and transition physics, dial, devices, export, sound, wiring.

Live view and export use the same material. Exports are drawn in tiles at the final size with 2 × 2
supersampling, so they do not depend on the window. Video frames are rendered by index, not by clock.
The live view lowers its own resolution when frames run long (edges are then softened over the larger pixels, or they would look like stairs), halves its rate when left alone, stops
when the tab is hidden and compiles the rest of the collection in the background.

**Scrambled build.** The site's own code goes through javascript-obfuscator: names are shortened and three quarters of the text moves into one
shuffled list. The settings that slow code down (flattened control flow, dead code) are off. It adds about 23 kB to the 397 kB of compressed
scripts and 0.01 ms to a frame, and all 14 artworks come out identical to the plain build, pixel for pixel, on both backends. It makes the live
site's code hard to read. It hides nothing while the repository is public.

## Smooth by construction

Nothing that moves may lay out the page (a reflow) or paint it again (a repaint). Everything that moves is a composited layer
that only changes `transform`, `translate`, `scale` or `opacity`. Rules to keep when adding to the studio:

- **Never write the page for something nobody can see.** The hidden time label was rewritten on every frame, and the ring asked for its
  own size right after, which forced a layout each time. Together they caused about nine reflows in ten.
- **Never ask the page for a size while it moves.** The window's size is kept in `src/app/win.ts` and read when it changes.
- **Write only what changed.** `write()`, `attr()` and `style()` in `main.ts` compare first, because Chrome lays out identical text again.
- **Numbers that run are strips that slide** (`src/app/reel.ts`): the time under the finger, and the value beside a slider.
- **What changes on every frame is drawn on a canvas:** the ring, the marks and arc round Freeze (`gauge.ts`), and a device's frame
  while its proportions change (`rim.ts`).
- **A device is laid out once, where it will come to rest**, and carried there by a transform. What stands on its screen is scaled back,
  so a clock never stretches on the way.
- **The grey around a previewed screen is part of the drawn picture** (`focus` and `dim` in `stage.ts`), so moving the picture or changing
  the device costs the page nothing.
- **No transitions on `color`, `background`, `border`, `padding`, `flex` or `height`.** They paint, and some lay out, on every frame.
- **A slider's own thumb would be laid out on every step**, so the row handles the pointer. The input underneath still answers the
  keyboard and screen readers.

Chrome timeline traces of the same thirteen scripted actions before and after, twelve of them on the phone, which has no hover:

| | Reflows | Of those, forced by script | Repaints | Layout shifts | Style, layout and paint time |
|---|---|---|---|---|---|
| Desktop, 1280 × 720 | 1,029 → 38 | 970 → 10 | 2,520 → 352 | 0 → 0 | 1,057 → 425 ms |
| Phone, 390 × 844 | 1,384 → 40 | 1,338 → 11 | 3,157 → 242 | 0 → 0 | 1,659 → 599 ms |

Leaving the studio alone while the artwork plays went from 16 and 35 reflows in three seconds to none, with no repaints. Moving a
crop on the desktop went from 123 to none. The times come from a slow software renderer, so only their ratio means anything.

What is left happens once per action, never once per frame, and is there on purpose: a new title, a panel being filled, a device being
laid out at its new size, new swatches after a colour is chosen, and the words on the Save button while a file is being written.

## Live Photos: what is possible

- A Live Photo is a JPEG or HEIC and a MOV that share one identifier, plus a marker for the still's
  position in the movie. Shaderframe writes all of that and gives both files in a zip.
- A website cannot save a Live Photo straight to an iPhone. The dependable route is to drag both files
  into Photos on a Mac, then use iCloud or AirDrop.
- Motion on the Lock Screen is **not guaranteed**. Community reverse engineering reports that iOS also
  checks undocumented per-frame camera records and refuses H.264. An Apple engineer advises against relying on
  this in the developer forums. Shaderframe does not forge camera records, and says so in the export panel.
- An MP4 is never offered as a Live Photo.

Sources: developer.apple.com/forums/thread/798044, github.com/Yuyang16Z/LivePaper,
github.com/wajenaqv/enliven, lockimate.com/tools/live-photo-check.

## What was tested

Tested in Chromium with a software renderer, because no graphics card or phone was available:

- All 56 presets viewed at phone or desktop shape. Tiled and whole renders match, and loops close, for every piece. The eight
  abstract pieces of 23 December and the five of 24 December were viewed in all presets at desktop shape and in one preset on the phone.
- WebGPU and WebGL 2 renders compared off screen for three pieces, with no visible difference; the abstract pieces of 23 and 24 December and Nacre drawn on both. The app
  also ran live on both.
- PNG, JPEG and WebP opened outside the app, including 7680 × 4320. MP4 and WebM decoded frame by
  frame: 150 frames at 30 per second, with the seam no larger than an ordinary step.
- The Live Photo pair read back with ExifTool: matching identifiers and a still-time marker.
- Undo, redo, favourites, exact share links, keyboard, swipe, pinch, double tap, reduced motion, export cancel.

Not tested, and worth doing before launch:

- Frame rate and heat on real phones and laptops. The 60 frames per second target is **unverified**.
- Safari and Firefox.
- Importing the Live Photo into Apple Photos and an iPhone, and HEVC encoding.
- Long 4K loops at 60 frames per second.

## Five pieces after looking at Oliur's wallpaper packs

On 24 December 2026 we looked at the 21 cover pictures on oliur.com/category/wallpapers for direction. No picture, palette or
layout was copied, and none of those images is in this repository. What the abstract covers share is technique: flat pattern given real
thickness, one light source, a deep dark ground beside saturated colour, and shapes that run past the frame. The photographs and single
centred objects were left aside, because the collection is abstract and covers the screen.

- **Reed**: light behind ribbed glass; every rib is a lens on the same moving scene.
- **Flip**: a wall of two-sided tiles, each turning over exactly once per loop.
- **Pleat**: accordion folds dyed differently on each side, so swaying swaps the colours.
- **Pane**: uneven cut-glass panes whose bevels split the light.
- **Tube**: lacquered tubes packed along a hidden shape, rolling outward two tubes per loop.

In `/lab` on WebGL 2 all five close their loop (the step across the join matches the steps beside it) and tiles match a single pass
to within 1 level of 255. Speed was only measured on a software renderer. At 1200 × 750 the best of four frames took 435 to 469 ms for
Pane, 334 to 343 for Tube and 208 to 260 for the others, against 322 to 333 for Ribbon and 329 to 407 for Chrome.

## Three pieces after three ducky3d posts

The same day we looked at three animated Blender studies by ducky3d on Instagram: radiating blades, a twisted stack of glass, and rows
of glowing beads. Only the ideas were used. No footage, tutorial file or colour scheme was, and each piece changes the subject:

- **Plume**: curved blades from a hub outside the frame, with cupped rings of light running outward, each blade a little late.
- **Stack**: folded glass slabs across the whole screen in place of one column in the middle.
- **Abacus**: rows of beads sliding opposite ways through one field of light, exactly two beads per loop.

All three close their loop in `/lab` on WebGL 2. Tiles match to within 1 level of 255 for Stack and Abacus. In Plume, isolated pixels on a
blade edge can differ by up to 29 levels while the mean difference stays under 0.001. On the software renderer at 1200 × 750 Plume and
Stack took 220 to 241 ms and Abacus about 350, against 271 to 340 for Ribbon in the same run.

Check was removed on 24 December at the owner's request, which leaves 21 pieces.

## Five pieces after the Houdini world

On 24 December 2026 the owner asked for more ideas and pointed at Houdini. Ten were sketched as live shaders, after looking at Entagma's and
SideFX's lists of tutorials (stitched pillows in Vellum, line growth, packed particles, woven fabric). No project file or footage was used. The owner chose five, which makes 26:

- **Puff**: quilted cushions; a breath passes from one to the next and the cloth creases at the seams.
- **Groom**: hairs combed along a slow curve, with a band of light rolling over them. It was first noise smeared along the curve, which the owner
  found not sharp. Now every hair is drawn: five coats, each hair with a root, a pointed tip and its own bend.
- **Fold**: soft ridges that branch and flow. The sketch was sharp and the owner asked for it "less sharp and pointy". 25 small ripples are now
  added and brought back to one height with room to sink where they disagree, so a ridge ends in a shoulder.
- **Lathe**: brushed discs whose fans of light turn, some one way and some the other. Laid in rows they looked like fish scales, which the
  second rule excludes, so they lie in eight layers that are each laid out differently.
- **Braid**: a two over, two under weave with light running along every strap. Weave had been removed because its colours changed in place; here the light travels.

Not chosen: Pack (marbles), Coil (rolling discs), Merge (drops), Slab (glass bars), Fibre (strands of light).

In `/lab` on WebGL 2 all five close their loop, and tiles match a single pass to within 1 level of 255. No jagged pixels by the edge measure used
for the others. At 1200 × 750 on the software renderer, best of four: Braid 194 ms, Puff 245, Lathe 253, Fold 290, Groom 418, against 211 to 254 for
Ribbon in the same runs. Groom is the slowest piece in the set beside Pane.

## Four pieces in the owner's taste

On 24 December 2026 the owner asked for "4 more now that you know my style". These were chosen by us from what had been kept and turned down: solid material with
thickness, one structure across the whole screen, strong colour beside dark, soft forms with crisp edges, and movement that travels. They make 30.

- **Cord**: three-strand ropes, laid one way and the other in turn. Each rolls on its axis, exactly three strands per loop.
- **Rise**: round columns seen from above, pushed up by two waves. Pins and Cubes were removed because their colours changed in place; here the columns
  themselves travel up and down, and the colour belongs to the height.
- **Carve**: thick sheets with curved openings in deep steps. Four sheets close in per loop, each with its shadow and a lit cut edge.
- **Frill**: rows of ruffled cloth, folds running left on one row and right on the next, with the inside of the cloth showing under the hem.

All four close their loop in `/lab`, tiles match a single pass to within 1 level of 255, and WebGPU and WebGL 2 agree. At 1200 × 750 on the software renderer they
take 192 to 240 ms, against 245 for Ribbon in the same run.

A new artwork also needs its three quick changes and its phone framing in `src/app/moves.ts`, and a picture in `pieces.webp`. The five before these had been
published without the first two, so Customise failed on them; that was found and fixed here.

**Edges, 24 December 2026.** Wherever a piece is made of cells (ribs, blades, layers, panes, folds), the pixels a join runs through must be shared by
both sides, about one and a half drawn pixels wide and half and half on the join itself. Reed had no sharing, Plume shared on one side
only, Enamel shared its paint but not its shine. Pane, Pleat, Stack and Flip had the same fault and were fixed with them. `smoothstep` in `tsl.ts` is our own, as the
built-in one is undefined when its limits run downwards.

## Six pieces from ShaderPaper for white lettering

On 26 December 2026 the owner named six ShaderPaper posters as good backgrounds "if we adjust the light value to work on white text" and on
white icons: Warp Stripes, Flow Field, Groovy Bloom, Mesh Gradient, Voronoi Tiles and Pin Field. They make 36, and stand together at the end
of the dial. Like the first eight, they are new shader code that keeps each poster's construction.

| Piece | Poster | What changed for a screen | Motion |
|---|---|---|---|
| Warp | Warp Stripes | Lit stripes on a dark ground, no paper margin. Squeezed stripes dim and stretched ones open up | Four swells circle, two stripes pass per loop |
| Flow | Flow Field | Contour lines of one stream function, so strands never cross or end. Each is a round cord, coloured by a gradient down the screen. A gentle whirl bends them round one point below the clock | Two strands pass per loop, the field drifts and comes back |
| Groovy | Groovy Bloom | Hot, saturated sets. Bands lie on each other like cut paper. Colours step out of order, so neighbours differ even where the circle closes | The billows travel outward, two per loop |
| Mesh | Mesh Gradient | Satin in one hue. The poster's horizontal slats are a slider that starts at none | The folds swirl, a sheen rolls across once per loop |
| Voronoi | Voronoi Tiles | Pillow, rings and glow are three sliders instead of three modes | Cell centres circle, so cells swell and give way; rings run inward |
| Pins | Pin Field | Ripple and terrain mixed by a slider. Two rays a pixel | A wave of height runs out from one point; the columns rise and sink |

Warp Stripes and Flow were left out of the first eight, and Pins was removed on 23 December because its colours changed in place. Here
every piece moves by something travelling, and the owner asked for all three by name.

The owner's first review, the same evening: Flow's tight spirals were not good but Neon, with a gentle whirl, was, so Neon's settings
became the default and the other three presets follow it. Groovy was dull, "pas très groovy", so its sets were made hotter: pure pink,
orange, violet and electric blue, still under the ceiling. The horizontal lines on Mesh were the poster's slats; they read as a fault, so
no preset uses them.

The owner then found Warp and Flow's Copper alike: both were lines of one colour on a dark ground. Warp keeps one colour per preset;
Flow's presets now each run a gradient down the screen, as the poster's strands do and as Neon already did: Neon (violet to coral),
Sunset (crimson to orange), Tide (blue to teal) and Aurora (green to violet). Neon, the one the owner liked, is now the default.

**Light.** Each of the six has a Light slider (Fine-tune, Light and finish). It is a ceiling on luminance: colour is untouched up to 55% of it,
then rolls off towards it with its hue kept (`ceiling` in `src/engine/lib.ts`). The default, 0.3, is the luminance at which white has 3 to
1 contrast, the least for a clock or an icon. So white stays readable whatever palette is chosen, and Bright gives back the palette's own
light. The palettes were made dark and saturated for it, so the ceiling only touches the highlights.

Measured on the 24 presets at 786 × 1704 with grain, white against the picture:

| | Least | Most |
|---|---|---|
| Brightest pixel anywhere on the screen | 3.0 to 1 (Flow, Sunset and Tide) | 4.1 to 1 (Flow, Aurora) |
| Brightest 5% of the clock area | 3.4 to 1 (Pins, Lime) | 9.0 to 1 (Flow, Tide; Voronoi, Velvet) |
| Median of the screen | 4.3 to 1 (Groovy, Cherry) | 19 to 1 (Warp, Jade) |

Small labels under icons want 4.5 to 1. The median of every preset passes it except Groovy's Disco and Cherry (4.4 and 4.3), and the brightest parts of most do not: the shadow phones put
under labels has to do the rest, which is an **assumption** about the phone, not measured here. Light at 0.18 gives at least 4.6 to
1 on 95% of the screen, and 4.4 on the brightest pixel, in the six presets tried (one per piece).

In `/lab` on WebGL 2 all six close their loop (the step across the join matches the steps beside it). Tiles match a single pass to within
1 level of 255, except isolated pixels on column edges in Pins, up to 4, mean under 0.001. WebGPU and WebGL 2 agree to within 1 level, again
except isolated edge pixels in Pins and Flow. At 1200 × 750 on the software renderer, best of four: Groovy 178 ms, Warp 207, Mesh 227,
Flow 242, Voronoi 297, Pins 352, against 219 for Ribbon and 357 for Pane in the same run. Pins is with Pane the slowest in the set.

Nacre was removed at the owner's request, merged on 29 December, which leaves 35 pieces. Waves moved between Beam and Vortex, because Pane, Beam and
Vortex are all pink and violet and Nacre had kept them apart.
