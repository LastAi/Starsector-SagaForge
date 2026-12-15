# Images: originals, crops and batches (plan, 2026-11-30)

Follows task #97 (Visuals page). Worked out with the user from scenarios.

## Status (2026-11-30)

**Built, the foundation** (the user: "until we handle how images are imported and stored, we can't
begin to consider the Visuals page"):
- `src/shared/originals.ts`: originals, crops, batches; sharpness; box and pack layouts; the cheapest
  grouping; costs side by side; licensing (`mayBuild`); build jobs with a key; the credits record;
  an original changed on disk; hints. `src/shared/imagebuild.ts`: PNG decode/encode with the
  `sagaforge` stamp, area-average resampling, packing with repeated edges.
- Plan file `sagaforge/originals.json`; the loader reads every file in `sagaforge/originals` (size and
  checksum). Problems (`checks/originals.ts`).
- Images › Original: the originals (and game images used where they are), double-click → the crops
  editor (`images/OriginalEditor.svelte`, `CropCanvas.svelte`); **+ Use a game image…**; Import… knows
  whose a file is and refuses a copy of someone else's without "I have permission".
- Export builds the files into `graphics/sagaforge/` (main process: PNG here, JPEG/WebP through
  Chromium), rebuilds only what changed (the stamp), removes ones no longer wanted, never touches a
  PNG without a stamp, and writes `IMAGE_CREDITS.csv`.
- Test mod: `npx jiti scripts/imagelab.ts` sets up mods/ImageLabMod (the bar picture with the
  sketch's crops; vanilla's raid_covert_result used where it is).

**Optimized packing** (the user, 2026-11-30): `src/shared/optimize.ts`. The per-image files stay
the fallback; an optimized plan (saved in sagaforge/originals.json as `optimized`) packs several of the
mod's own originals' per-image files into shared files (`<prefix>packed<n>.png`) where that takes less
memory. Images › Original: select originals, **Pack estimate…**, **Use this**; the header's **Build: per
image / optimized** switch says which one Export builds. A shared file whose crops (or original file)
changed falls back to per image, with a warning in Problems until **Re-optimize**. Only files of the mod
(its own, or copied with permission) take part. Padding sits only between packed parts, so a part of
exactly 512 still fits a 512 texture.

**Visuals show crops** (2026-11-30): SagaLib 1.5.0 reads a **view**, an image reference ending in
`#x,y,w,h` (a rectangle of the file in its pixels; FORMAT.md "Views"), in visuals, layers and cards.
On the Visuals page a picture or layer can be a **crop** (`crop:<original>/<crop>` in the plan); Export
writes it as a view of the file the crop is built into (`cropView` / `cropResolver` in optimize.ts):
its per-image file, a shared file of the optimized plan (and back when that falls back), or the game's
own file for an image used where it is (a part of vanilla's illustration, never copied). SF_Layer to a
crop too. The mock-up cuts the crop from the original at its built size. Renaming a crop carries its
visuals along; Problems reports a crop or original that isn't there. In-game check: ImageLabMod,
`npx jiti scripts/imagelab-views.ts`, then Export in the app (INGAME-CHECKS "Visuals showing crops").

**Not yet**: text layers, flip, editing in the Visuals preview; GIF → sprite sheet and edge cleaning as settings on an original (the Visuals
page's Add image… still does them once); image kinds (portraits, icons) as exact-size crops;
"include originals" stays the release option it was (#67 U38).
Test mod: `mods/ImageLabMod` (prefix `ilab_`). EditorScratchpadMod and Heliopolis move over only once
this is settled there.

## Scenarios

1. **Banner from a vanilla image.** Three parts: a background (the top half of a vanilla
   illustration), text in the middle, and a transparent image on each side, zoomed to fit. Later the
   background's crop moves down a bit.
2. **A 6:1 banner inside a 4:1 one.** The 4:1 banner was imported, cropped and at the right resolution;
   the 6:1 is a part of it.

## The model

- **Original**: a source image, added once and never changed by the editor.
- **Crop**: a rectangle on an original, with a shape (a format's aspect), a screen size (UI pixels) and
  a sharpness (default: the format's chosen size). Visuals point at crops, not at files.
- **Batch**: one image file in the mod holding one or more crops, either their **bounding box** or
  **packed** side by side (with padding against bleeding). Written at the highest resolution any of its
  crops needs. Each crop is drawn as a slice of it.
- **Build**: batch files are made from the originals by export (and a Build images button), and
  rebuilt when a crop, an original or a setting changes. Generated files carry a stamp; files made by
  hand are never touched.
- **Costs**: each grouping is costed by file size → power-of-two texture → MB. Shown side by side:
  each crop on its own, the suggested batches, the whole image at the highest needed resolution.
  The editor tries every grouping (few crops per image) and suggests the cheapest.
- **Slack**: an optional margin around a crop so it can be nudged without a rebuild; a background
  with parallax gets the extra pixels its zoom needs.
- **Settings on the original**, applied by the build: edge cleaning, GIF → sprite sheet.

## Sharpness

The indicator is the existing `detail`: image pixels per UI pixel **by area**, against the base
illustration (819 × 512 in 480 × 300 = 1.00). Measured on what is shown: the crop's or view's source
area against its screen area, so zooming in lowers it and cutting a 6:1 out of a 4:1 at the same width
does not. The base illustration is Saga Forge's target floor; vanilla's own illustrations are almost all
480 × 300 in 480 × 300 (0.34). Colours: green from 1.00 (the target), yellow from 0.34 (vanilla), red
below vanilla.

## Originals

- Kept in the mod's `sagaforge/originals/`. The game never loads them.
- The release leaves them out unless the author ticks "include originals" (then other Saga Forge
  mods can reuse them).
- The author may replace an original. Same size: rebuild. Different size: Problems shows a
  **warning** when every crop still fits (crops are scaled), an **error** when one doesn't.
- Stored per original: file, size, checksum, owner/licence (below).

## Licensing (the user's rule)

- An image from vanilla or another mod may be **used**, including a part of it (a view/slice drawn
  from the file the game already loads), but **no copy of it, or of a part of it, is saved as a new
  file**. So no batch is built from such an original.
- An override box, "I have permission", allows batches for it.
- Using another mod's image makes that mod a dependency (Problems says so).
- **Credits record** (the user, later on 2026-11-30: only others' images, the author's own are left out): every such image used is listed with: the file Saga Forge wrote (or the visual using
  it), the original's file name, the mod it came from (vanilla: Starsector), the original author, and
  the permission note when the override is ticked. Written by export (file name and format to decide,
  e.g. `IMAGE_CREDITS.csv` in the mod root).

## Hints and warnings

- Not enough resolution in the original for a crop (it will look softer, detail x).
- A side just over a power of two (shrinking it a little halves the texture).
- A batch mixing very different sharpness (the low one stored larger than it needs).
- Over the 2 × limit; very large textures (over 4096).
- The mod's total video memory (files stay loaded for the session once shown).
- Unused crops and originals.
- An original from vanilla or another mod: no saved copies; dependency.

## Also from the scenarios

- **SagaLib "view"**: which part of a file is shown (source rectangle / centre and zoom) for the
  background and each layer. One key serves crops, slices of batches and packed files.
- **Text layers**: a layer with `text` instead of an image: a vanilla font (fixed bitmap sizes; a
  smaller copy of the visual switches to a smaller font), colour (default the player's UI colour),
  alignment, shadow, `$tokens`. Not blurred by depth of field at first. Uses the game's
  `SettingsAPI.createLabel` + `LabelAPI.render`.
- **Edit in the preview**: select a layer, drag to move, scroll to zoom; the number fields stay.
- **Flip** for layers (the right side mirrors the left: one file).

SagaLib 1.5.0 isn't released, so the view, text layers and flip go into 1.5.0.
