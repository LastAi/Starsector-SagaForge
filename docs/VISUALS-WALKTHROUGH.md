# Walkthrough: images, visuals and plugins (task #97, 2026-12-01)

A short tour of what task #97 added to Saga Forge, in the order you'd use it. CardTableLab
(`mods\CardTableLab`) has an example of nearly everything here; open it in Saga Forge to follow along.
Needs SagaLib 1.5.0.

## 1. Images: originals and crops

**Images › Original** holds the big source pictures. They live in `sagaforge/originals` and stay out
of a release unless you choose otherwise. Double-click one to open it:

- **Crops** are rectangles on the original: drag them, drag a corner (the shape stays), nudge with the
  arrow keys (Shift: 10 px).
- **Grid…** cuts a sheet into crops in one go (a deck of cards, a row of icons). You set columns × rows,
  the border and the gaps, plus names in reading order (otherwise prefix + number).
- **Detail colours** show how sharp each crop is in game: green 1.00 and up (the 819 × 512 target),
  yellow from vanilla's 0.34, red below.
- **Files**: crops are packed into game files at Export. "Suggested" gives the fewest megabytes; you
  can also pick one file per crop or the whole image. **Pack estimate…** on several originals packs
  them together ("optimized").
- **Others' pictures** (vanilla, other mods) are used where they are, never copied, unless you tick
  "I have permission". Export lists them in `IMAGE_CREDITS.csv`.

**Kinds › Crops** lists every crop of every original. **Open in its original** jumps to it.

## 2. The Visuals page

Three columns: **the lists** (visuals and image sets) on the left, **the preview** in the middle, and
**the inspector** on the right.

### A visual

Select a visual with no layer selected and the inspector shows the visual itself:

- **Format**: A standard, B square 300, C portrait 2:3 or 5:8, E banner 248 or 165, F column, G strip,
  or **Free** (only for visuals used inside other visuals).
- **Align** and **wider text** for pictures beside the text.
- **Frame**: rounded, soft, border, tint; fit.
- **Picture**: a file, a crop (`crop:original/crop`), a person, an item or a ship.
- **Parallax** and **depth of field**, with follow points.
- **Animation**: pulse, pan, slideshow, or a sprite sheet made **From a GIF…**.
- **Used by** lists the dialog nodes and visuals that show it.

### Layers

The **layers list** sits under the visual list:

- the top of the list is drawn on top;
- drag to reorder;
- the eye hides a layer in the preview only;
- ✂ means the layer reaches past the visual's edge and gets cut (a warning: sometimes that's what you
  want).

The add buttons:

- **+ Image…** imports a picture and checks its transparent edges.
- **+ Empty** adds an image layer with nothing picked yet.
- **+ Text** uses the game's own fonts; `{$global.key}` shows a memory value.
- **+ Visual** puts another (free) visual inside, with its args.
- **+ Bar** and **+ Icons** add gauges filled by a value (health, hearts, stars).

**Order by depth**, **Fit to the frame** and **Check edges** tidy a layered scene.

### Editing in the preview

- Click a layer to select it.
- Drag to move it; it snaps to the edges and the middle.
- Drag a corner to resize it.
- Use the round handle to turn it (Shift: 15° steps).
- Ctrl+Z undoes a whole drag. Parallax pauses while you drag.

### The inspector for a layer

The sections follow the order you'd set them up in:

1. The layer's type and its own settings: text font, size and colour; a bar's value, max and fill;
   the args of an inner visual.
2. **Place**: position, size, anchor, rotation, flips.
3. **Look**: opacity, blend, tint, border.
4. **Shows when**: memory conditions in rules.csv form, e.g. `$global.ctl_folded == true`.
5. **Changes**: how the layer changes when its value does (fade, flip, slide), with a delay.
6. **Reactions**: shake, flash, bump, pop or enter when a value changes.

**The layer as JSON** is folded at the bottom for anything unusual.

### Image sets

An image set is a named group of pictures: a layer shows `set:deck/{$global.card1}`, and memory picks
which picture appears. The editor shows a thumbnail per key, lists keys with no picture, and shows
which visuals use the set. **Add the crops of an original** fills a set from a Grid… sheet in one step.

### Preview values and scenarios

This panel lists every memory key and arg the visual reads, each with an input:

- **Default** is first on every visual and can't be renamed or deleted. It's what the preview shows
  while you place layers. When a visual starts reading a key (you put a seat inside the table and
  point its `chips` arg at `$global.ctl_n1_chips`), the table's Default gets the seat's Default
  value for `$arg.chips`. Set up a free visual's Default well, and every visual that uses it starts
  from those values.
- **Fill samples** takes the plugin's described samples.
- **+ Scenario** saves the current values under a name (editor only, never exported).
- Switching between scenarios plays the changes and reactions with the game's timing.

## 3. Saga › Plugins

This tab describes each Java plugin class of the mod once:

- **Args**: what its `run()` reads, with the allowed choices;
- **Results**: the ids it can return;
- **Memory it writes**: each key with its type, a sample value and a meaning.

You can start from **Not described**, and **Fill from the nodes** collects what the plugin nodes
already use. Once a plugin is described:

- Plugin nodes show its args as dropdowns and its results as outputs.
- The "is read but nothing sets it" warnings for its keys go away. "+ all" covers keys set by code that
  isn't described.
- The samples feed the Visuals preview, the dialog mock-up and Play.

## 4. Quests: using visuals and the new node settings

- **A dialog node's picture** can be one of the mod's visuals (`SF_Visual`). The node's displays add
  **visual** (in the text, `SF_Show visual`), **layer** (change one layer, `SF_Layer`) and **focus**
  (move the depth of field, `SF_Focus`). The dialog mock-up draws the visual live.
- **Options in pages** appears from 6 options. It shows 5 options a page (2–8) with Previous page /
  Next page; options ticked as "on every page" (a Back or Leave) show on each page. Problems gives a
  hint at 7 options, a warning at 8–9, and an error from 10, since the game shows "null." for the
  10th. Each comes with a "Show in pages" fix.
- **Add to a number** (Action node) adds to or takes from a memory number and keeps it between limits,
  e.g. hearts 0–5 (`SF_Add`, new in SagaLib 1.5).
- **Play** steps through the quest in the editor. It sets the plugin samples first and handles pages
  and Add to a number as the game does.

## 5. Problems

Three or more problems that differ only in names or numbers are grouped into one row. Open the row to
see them, or use **Ignore all…**. New checks: layers past the edge, option counts and pages, crops
made on an image of another size, and packed files that fell back to one file per image.

## 6. Export

**Export…** writes:

- the visuals to `data/sagaforge/visuals/<mod>_visuals.json`;
- the crops' files to `graphics/sagaforge`;
- the rules (`SF_Visual`, `SF_Pages`, `SF_Add` …) to `data/campaign/rules.csv`;
- `sagaforge/plugins.json`, the plugin descriptions (editor only; the game doesn't read it).

The mod then needs SagaLib 1.5.0.
