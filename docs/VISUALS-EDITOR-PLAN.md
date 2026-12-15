# Visuals editor plan (task #97, 2026-12-01)

The SagaLib 1.5 prototypes all passed in game (CardTableLab: dynamic visuals; EditorScratchpadMod:
the character card and the monster battle; findings in mods/SagaLib/docs/PRESENTATION.md). The
editor now has to set those up "in a reasonable manner". The user's decisions (2026-12-01):

- **Layout: a layers list + an inspector.** A big preview in the middle, a layer list beside it
  (drag to reorder, eye to hide, an icon per type), one inspector with only the selected layer's
  settings, in sections (Place, Look, the type's own section, Shows when, Changes, Reactions).
  Click a layer in the preview to select it; drag, resize and rotate it there.
- **Preview values: the keys list + saved scenarios.** A panel lists every memory key and arg the
  visual reads, with an input each; sets of values are saved as named scenarios per visual
  (editor-only, never exported). Switching scenario plays the changes and reactions as the game
  would, so the timing can be checked.
- **Plugins: a list on the Saga page.** Each plugin class described once: its args (with choices),
  results, and the memory keys it writes (type, sample value, meaning). Plugin nodes pick from it
  (args become dropdowns, results the node's outputs); the Visuals page offers its keys and samples
  as preview values; the "is read but nothing sets it" warnings go away.

## Milestones

1. **The preview draws what the game draws** (the foundation): text layers with the game's own
   bitmap fonts (the nearest size scaled, as SagaLib's FontPick), rotation and flips, layer borders,
   memory tokens and image sets, show conditions, changes (fade, flip, slide) with delays, nested
   visuals with args, bars and icon rows (shared/gauge.ts, a port of core/Gauge), reactions. One
   state model (a port of SagaLib's VisualState) driven by preview values.
2. **The page: layers list + inspector + preview editing** (select, drag, resize, rotate, snap;
   parallax paused while dragging). The dialog mock-up uses the same drawing.
3. **Preview values and scenarios.**
4. **Forms** for every layer type and setting: text, nested visuals and their args (the args the
   inner visual reads, listed), bars and icons, show conditions, changes and delays, reactions;
   image sets (a list of their own on the Visuals page); format free.
5. **Plugins list on the Saga page** and Plugin nodes using it; flags/keys reading it.
6. **Checks and tools:** a warning when a layer reaches past the visual's edge (not always wrong);
   identical warnings grouped; a grid-crop tool on Images › Original (card sheets); option pages
   on dialog nodes (SF_Pages; suggest above 6–7 options, warn above 7, error above 9); value caps
   (an add/subtract with a limit, from the character card test).

Each milestone ends with tests, a clean svelte-check, and a walk through the app.

## Status

- 1 done (2026-12-01). 3 done except "Plugins list supplies samples" (milestone 5).
- 2 done (2026-12-01): VisualsPage in three columns; renderer/src/visuals/edit.ts (hit-testing,
  move with snapping, corner resize, turn; test/visualedit.test.ts); visuals/env.ts shared by the
  preview and the dialog mock-up; format pick "free". Until milestone 4, the settings without a form
  are edited in the inspector's "The layer as JSON". Reordering by drag in the layers list is
  checked by hand only (the walk tool can't do native drag and drop).
- 4 done (2026-12-01): visuals/LayerForms.svelte (type forms; shows when, changes, reactions),
  visuals/ImageSetEditor.svelte + RefThumb.svelte (image sets list on the Visuals page). Gauge
  fill/empty images have no Import… yet (pick a crop or file).
- 5 done (2026-12-01): shared/plugins.ts PluginDef (sagaforge/plugins.json), saga/PluginsPanel.svelte,
  PluginFields/NodeInspector use it, flags.ts counts visuals' reads and plugins' writes, samples in
  PreviewValues, DialogPreview and Play (test/plugins97.test.ts). Heliopolis's PerseaFever shows as
  "Not described" there (not described yet: Heliopolis is built by tools/heliopolis-build).
- 6 done (2026-12-01): edit.ts overflowOf (✂ on the layers list), shared/problemgroups.ts,
  originals.ts gridCrops + OriginalEditor Grid…, DialogNode.pages → SF_Pages (export, checks, Play),
  ActionOp "add" → SF_Add (new in SagaLib 1.5: core/AddOp, rulecmd/SF_Add). Tests: visualedit,
  problemgroups, pages97. All six milestones done; in-game checks of SF_Pages from the editor and
  SF_Add are still to do.
