# Building a new mod with Saga Forge and SagaLib (a guide for an AI)

This document is written **for an AI assistant** (for example a Claude Code session) that a user asks
to make a new Starsector mod from scratch with Saga Forge and SagaLib. A user can read it too: it says
what the assistant will do, how, and what it leaves to the user.

It covers mods of the kind Saga Forge makes: campaign content (factions, people, items, quests and
dialog, star systems, fleets, pictures, menus, events) that SagaLib runs in game, and that stays
compatible with vanilla Starsector and with other mods. It is **not** a general Starsector modding
guide: ships, weapons, hullmods, combat code and UI code are out of its scope.

To bring an *existing* mod (Java code, hand-written data) into Saga Forge, use
[AI-CONVERSION.md](AI-CONVERSION.md) instead.

---

## 0. Assumptions about the environment

This guide assumes the dev environment holds **three things**. Find each one before you start, and
stop and ask the user if one is missing.

| What | How to recognise it | What you use it for |
|---|---|---|
| **A Starsector install** (0.98a or 0.98.5a) | a folder with `starsector-core/starfarer.api.jar` and `starsector.exe` (Windows) or `starsector.sh` (Linux) | Saga Forge reads the game's data from it; plugin jars compile against its jars; the user tests in it. **Read only.** |
| **SagaLib** (mod id `lastai_sagalib`) | a mod folder whose `mod_info.json` has `"id": "lastai_sagalib"`, with `jars/SagaLib.jar` and `docs/FORMAT.md` | The runtime that runs what Saga Forge exports. Its `docs/FORMAT.md` is the exact contract of every runtime file and rule command. **Read only** (it is not your mod). |
| **Saga Forge** (the editor) | the source folder of `Starsector-SagaForge` (`package.json` with `"name": "saga-forge"`, folders `src/`, `docs/`, `scripts/`), and/or the built app (`Saga Forge.exe`) | Its plan format (`src/shared/model.ts`), its checks and export code, its docs, and the app the user opens the mod in. **Read only**, except running its scripts. |

The **user guide** (`User Guide/` in the Saga Forge repo, `guide.html` for offline reading) explains
every tab with pictures. This guide points to it where a user (not you) clicks something.

### The authorities

This guide summarises. When a field or a behaviour is unclear, these are the truth, in this order:

1. **Saga Forge's source**: `src/shared/model.ts` (every plan type, with comments), `src/shared/serialize.ts`
   (which plan file holds what), and the type files next to it for the newer parts:
   `visuals.ts` (visuals, image sets), `menus.ts`, `originals.ts` (originals and crops), `plugins.ts`,
   `research.ts`, `nodegroups.ts`, `nexconfig.ts`.
2. **SagaLib's `docs/FORMAT.md`**: what each exported runtime file and rule command does in game.
   `docs/PRESENTATION.md` explains the 1.5 presentation features (what was tried, what vanilla allows).
3. **Saga Forge's `docs/FORMATS.md`**: verified engine facts (how `rules.csv`, factions, tokens, merges,
   plugins and other mods' formats behave).
4. **The user guide** (`User Guide/README.md` and `sections/*.md`): the tabs and their buttons.
5. **The example mod** Vanguard Compact (`example/VanguardCompact` in the Saga Forge repo, or
   `VanguardCompact-<version>.zip` from its Releases page): a small complete mod, plans and exported
   files side by side. Read its `sagaforge/` folder to see real plan
   files.

Never guess a file name, a field name, a rule command or a memory key. Look it up in one of these.

---

## 1. Ground rules

These hold for every step. Most of them are boundaries, not preferences.

1. **Write only inside the mod you are making.** Never create, change or delete anything in the
   Starsector folder, in SagaLib, in Saga Forge, or in any other mod. Reading them is fine.
   Linking the mod into the game's `mods` folder (so the game sees it) is the user's step, or ask
   first.
2. **Plans first, never hand-written game files.** Everything Saga Forge has a form for is written as a
   **plan** in the mod's `sagaforge/` folder and turned into game files by Saga Forge's **Export**. Do
   not write `rules.csv` rows, `data/sagaforge/*.json`, CSV rows or `content.csv` by hand for content
   Saga Forge can express. Hand-written game files don't show in Saga Forge's tabs (at best read-only
   on the Dialog tab), Export can't check them, and they drift from the plans. Section 3 explains
   why this matters.
3. **Ids.** Pick the mod's **id prefix** once (2 to 8 lowercase letters or digits, starting with a
   letter, then `_`, e.g. `toc_`). Every id you create starts with it: factions, people, quests,
   items, systems and their objects, markets, encounters, named fleets, pools, visuals, menus,
   settings, achievements, and the memory keys the mod sets (`$global.<prefix>…`). Ids inside one
   quest (its stages, variables, nodes, options) don't need it: they live under the quest's id
   (`$global.<quest>_step`, `$global.<quest>_<variable>`, option `<quest>_<option>`). Ids are what saves remember: once the mod is released, never rename one
   (Saga Forge's **Change id…** and stage aliases exist for that).
4. **Additions over changes.** Add new content; change existing content (vanilla's or another mod's)
   only where the story needs it, and then only as a targeted **override** that holds just your
   change (Saga Forge writes factions that way, and SagaLib adds to existing star systems without
   touching what is there). Never replace a vanilla rule, faction or CSV row wholesale.
5. **Hook into vanilla dialog, don't take it over.** Your dialog rules must name your own content in
   their conditions (your person, place, flag or quest), so they fire only where you meant. Saga
   Forge's Export and Check mod warn about a rule that would replace vanilla's dialog everywhere.
6. **Images: assume the user's.** Take it that the user owns every image they give you, or has
   every permission it needs. Don't research, write or maintain image credits or licence notes: that
   is the user's business, in Saga Forge. Your job is to put each image where Saga Forge sees it
   (section 5.9). Images you don't get from the user (vanilla's, other mods') are referenced where
   they are, not copied.
7. **Licences.** Don't copy other mods' files, text or code into the mod. Reading them to learn how
   something works is fine.
8. **No code where data does it.** Java only for what no Saga Forge feature can do, and then as a
   **SagaLib plugin** (section 6), described in Saga Forge so it shows in the editor.
9. **Report faithfully.** Say what you checked, what you couldn't (anything only the running game
   shows), and what the user must test in game.

---

## 2. How Saga Forge and SagaLib fit together

- **Saga Forge** is a desktop editor. It reads the game and every installed mod (read only), and edits
  **one mod**, the *active mod*. Its work is saved as **plans** in `<mod>/sagaforge/` (the game ignores
  that folder). **Export** turns the plans into the game's own files.
- **SagaLib** is a library mod. Content mods made with Saga Forge ship **no code**: their quests,
  people, star systems, encounters, pools, events, visuals and menus are JSON files that SagaLib reads
  and runs, listed in `data/config/sagaforge/content.csv`. Their dialog is ordinary `rules.csv` that
  uses SagaLib's rule commands (all start with `SF_`).
- **Vanilla's own mechanisms** carry the rest: factions are `.faction` files and patches the game
  merges; items are CSV rows; descriptions are `descriptions.csv`; loot is `drop_groups.csv`; quests
  are vanilla hub missions (journal, map markers, the contact's mission list, Abandon).
- **Saves keep only ids and memory keys.** Quest progress is `$global.<quest>_state`,
  `$global.<quest>_step` and `$global.<quest>_<variable>`; SagaLib's classes in saves store ids only.
  So a mod can be updated mid-playthrough as long as its ids stay.
- **Other mods**: the game has no optional dependencies. Saga Forge keeps a list of the other mods the
  mod has content for (required, optional, incompatible), and SagaLib checks it in game.

Mods made this way need **SagaLib** enabled in game. Export writes the dependency into `mod_info.json`
with the lowest SagaLib version the mod's features need (1.1 to 1.5; section 7 lists which feature
needs which).

---

## 3. The rule that shapes everything: make it visible in Saga Forge

The user must be able to open the mod in Saga Forge and **see and understand how it works, tab by
tab**. A mod that works in game but shows half-empty tabs in the editor is a failure: the user can't
change it, Problems can't check it, and the next Export may break it.

So **everything you set up must be wired so it shows in the matching Saga Forge tab**. That means:

- it is a **plan** (in the file and the shape `model.ts` defines), not a hand-written game file;
- every **reference** goes through the editor's own fields (a quest's start names the person; a stage
  marker names the entity; a Dialog node's visual names the visual), not through raw script lines that
  happen to work;
- every **resource** it uses is registered where the editor looks for it (an image in its kind's
  folder, an illustration in `project.json`, a crop in `originals.json`, a plugin class described in
  `plugins.json`, a memory key set by a node the flags registry can see).

**The example to avoid:** a visual built from images, with the image files dropped into some folder
of `graphics/` and their paths typed into the visual. The game may show it, but Saga Forge's
**Images** tab only lists the folders of its image kinds (section 5.9), so the pictures don't show
there: the user can't find them, see where they are used, replace or rename them. Done right, each
image is in the folder of its kind (a visual's pictures in `graphics/visuals`), or is an **original**
in `sagaforge/originals.json` whose crops the visual uses, and the visual points at that file or crop.
Then the Images tab shows every picture with where it is used, and the Visuals tab shows the visual
with its layers. Whether to use crops at all, and how, is up to you and the user.

### Where each thing shows, and what wires it

| You make | Plan file (in `<mod>/`) | Shows in the tab | Wire it by |
|---|---|---|---|
| Project settings, prefix | `sagaforge/project.json` | header (active mod), every id | `prefix` set once |
| A new faction | `data/world/factions/<id>.faction` + a row in `data/world/factions/factions.csv` | Factions › This mod's factions | both files (Save writes them; a faction file is its own plan) |
| A change to an existing faction | `data/world/factions/<that id>.faction` holding only the change | Factions › Changes to other factions | the patch at the original's path, nothing else in it |
| Starting relations, scripted faction changes | `sagaforge/factions.json` | Factions › Relations / Scripted changes | faction ids that exist |
| Name lists | `sagaforge/names.json` | Factions › Name lists | used from a faction's names / ship name sources |
| People | `sagaforge/people.json` | People | `placement` at a market that exists (yours or the game's); `portrait` a file in `graphics/portraits` or a game portrait |
| Items | `sagaforge/items.json` | Items | `icon` a file in `graphics/icons/cargo` |
| Descriptions | `sagaforge/descriptions.json` | the form of the thing described (Locations, Items, Factions) | key `"<TYPE>:<id>"` |
| Quests and conversations | `sagaforge/quests/<id>.quest.json` | Quests (and Saga › Board, Timeline) | `start`, `requires`, nodes and edges that use the editor's node types |
| Star systems, additions to existing systems | `sagaforge/locations/<id>.system.json` | Locations | `kind: "new"` or `"existing"`; entity `orbit.focus` |
| The mod's own planet, star and entity types | `sagaforge/types.json` | Locations › This mod's types | sprite / texture images in their kind's folder |
| Encounters (fleets in the sector) | `sagaforge/encounters/<id>.encounter.json` | Encounters | spawn place, the quest or event that spawns it |
| Named fleets, fleet type names | `sagaforge/fleets.json` | Fleets | used by an encounter or Fight node |
| Random pools, loot tables, encounter pools | `sagaforge/pools.json` | Saga › Pools | rolled by a Branch, a place, a scatter or a reward |
| Scatter | `sagaforge/scatter.json` | Saga › Scatter | |
| World events | `sagaforge/events.json` | Saga › Events | |
| Progress events | `sagaforge/progress.json` | Saga › Progress | |
| Mod-wide phrases | `sagaforge/phrases.json` | Saga › Mod-wide phrases | the token used in texts |
| Test profiles | `sagaforge/test-profiles.json` | Saga › Test profiles, Play mode | |
| Other mods, settings page, achievements, Nexerelin quest skip, illustrations | `sagaforge/project.json` (`mods`, `settings`, `achievements`, `questSkip`, `illustrations`) | Saga › Mods / Settings / Achievements / Quest skip; Images | |
| MagicLib bounties | `sagaforge/bounties.json` | Quests (quest list › MagicLib bounties) | an encounter (and optionally a quest) it is made from |
| Nexerelin faction configs and new-game fleets | `sagaforge/nexerelin.json` | Factions › Nexerelin; Fleets › New-game fleets | |
| Vaults of Knowledge research | `sagaforge/research.json` | Saga › Research; Factions › Research | |
| Plugin descriptions | `sagaforge/plugins.json` | Saga › Plugins, and every Plugin node | the class in a jar `mod_info.json` lists |
| Visuals and image sets | `sagaforge/visuals.json` | Visuals | images registered (below) |
| Menus | `sagaforge/menus.json` | Menus | opened by an Open menu node |
| Originals and crops | `sagaforge/originals.json` + the files in `sagaforge/originals/` | Images › Original, Crops | each file listed as an original |
| Node groups used by the mod | `sagaforge/nodegroups/<id>.group.json` | Quests (quest list › Node groups) | placed by a `group` node |
| Images (flags, portraits, icons, illustrations…) | the files in their kind's folder under `graphics/` (section 5.9) | Images, and every image picker | illustrations also in `project.json` › `illustrations` |

Plan files are JSON, each with `"format": 1`. Files Saga Forge doesn't manage are left alone in
`sagaforge/` (a design notes file, for example), and the folder never goes into a release zip.

### Common wiring mistakes

| Mistake | What happens | Do instead |
|---|---|---|
| An illustration PNG in `graphics/illustrations/` without an entry in `project.json` › `illustrations` | Images lists the file, but Dialog nodes' pickers don't offer it as the mod's, and Export never registers it in `data/config/settings.json`, so the game can't show it (`ShowImageVisual` finds no key) | add `"<key>": "graphics/illustrations/<file>.png"`, key = the file name without extension (what Import does) |
| An image file in a folder that isn't its kind's (e.g. `graphics/<mod>/scene.png` for a visual) | the game may load it, but the Images tab doesn't list it, so the user can't find, replace or rename it | put it in its kind's folder (a visual's pictures in `graphics/visuals`), or make it an original |
| An image at a size other than its kind's | Check mod warns; the game scales it | import at the kind's size (Saga Forge crops and resizes) |
| A memory key set by a raw `line` op or an Extra script line | the flags registry can't see it: "read, never set" warnings, no "Set by" link | use the node's own ops (`set`, `add`, `unset`) |
| A plugin class run without a description in `plugins.json` | Plugin nodes show free text, keys it writes count as unset, previews have no values | describe it (section 6.4) |
| A hand-written `rules.csv` row for something a node can do | only the Dialog tab shows it, read only; Play mode and Problems can't follow it | a node; keep hand-written rows only for what no node expresses, and tell the user |
| A quest started from a raw `SF_Start` line in another quest | Saga › Board draws no link between them | the Action op `startQuest` |
| A fleet placed by a script | Encounters doesn't show it | an encounter |
| A new image file added but not used anywhere | fine, but it shows as unused | use it, or leave it out |

---

## 4. The workflow, from nothing to a released mod

### 4.1 Before you write anything

1. Find the three folders (section 0) and the user's **mods folder** (where the user keeps mods;
   Saga Forge's Settings › *Where your mods are*). The new mod goes there, in a folder of its own.
2. Read Vanguard Compact's `sagaforge/` folder and the type files of section 0, so the shapes are
   fresh.
3. Agree with the user on: the mod's **id** (the `mod_info.json` id and folder name; never changed
   after release), its **name**, the **id prefix**, the **game version** it targets (0.98a or 0.98.5a),
   and the content (factions, people, places, quests, fleets, pictures). Write the agreed design into
   a notes file in `sagaforge/` if the user wants one.
4. Ask which other mods it works with (MagicLib, LunaLib, Nexerelin, Vaults of Knowledge, others) and
   whether each is **required** or **optional**. Optional is the default.

### 4.2 Create the mod

Two ways, both ending with the same files:

- **In Saga Forge** (the user, or you if you can drive the app): header › active mod list ›
  **+ New mod…**, then the id prefix. This writes `mod_info.json` and `sagaforge/project.json`.
- **By hand**: create `<mods folder>/<mod id>/mod_info.json` (`id`, `name`, `author`, `version`,
  `description`, `gameVersion` as in Vanguard Compact's) and `sagaforge/project.json`:

  ```json
  {
    "format": 1,
    "prefix": "abc_",
    "saga": { "positions": {} },
    "ignores": [],
    "ownedQuestIds": [],
    "exported": {},
    "options": {}
  }
  ```

  (`newProjectFile` in `model.ts`.) Don't add the SagaLib dependency yourself: Export adds it with the
  right version.

### 4.3 Write the plans

Choose the route that fits what you can do:

- **Route A, in the app.** If you can operate Saga Forge (or the user does it with you), make each
  part on its tab, following the user guide's recipes. Everything is wired by construction.
- **Route B, plan files.** Write the plan files of section 3 directly, in the shapes `model.ts` and its
  neighbours define. This is the usual route for an AI. Then the user opens the mod in Saga Forge
  (it reads the plans) and continues from there. Rules:
  - Use only fields the types define. Saga Forge rewrites plan files on Save; anything it doesn't
    know may be lost.
  - **Don't write plan files while the mod is open in Saga Forge.** Saga Forge refuses to save over a
    file that changed on disk since it read it; if it happens, the user presses **Discard** to reload
    (their unsaved edits are lost). Agree with the user who edits when.
  - Give quest nodes `x`, `y` positions left to right in the order the dialog flows, about 240 apart,
    so the chart reads well (Saga Forge's **Auto-layout** can tidy it later).
  - Images: put each file in its kind's folder at its kind's size (section 5.9), or make it an
    original. Register illustrations in `project.json`.
- **Route C, scripted with Saga Forge's own code.** For a large mod, a TypeScript script can build the
  model and run Saga Forge's checks, save and export, exactly as the app does. The Saga Forge repo's
  `scripts/build-example.ts` (it builds Vanguard Compact: `npx jiti scripts/build-example.ts`, run from
  the Saga Forge folder) shows the write side. The functions, all in the repo's `src/`:

  | Step | Function (file) |
  |---|---|
  | read the game and the mods | `detectInstall(gameDir)` and `buildIndex(install, { mode: 'workspace', workspaceDir, activeModDir })` (`src/main/gameindex.ts`) |
  | load the mod as the app does | `loadProject(cache, source)` (`src/main/modproject.ts`), the source being `cache.sources.find((s) => s.id === modId)`; `modelFromProject(loaded)` (`src/shared/serialize.ts`) gives its model |
  | check it (Problems, Check mod) | `checkModel({ model, index: cache.index, defs: defsFor(install.gameVersion), loaded, rules: cache.rules, styleChecks })` (`src/shared/checks`, `src/shared/defs`) |
  | save the plans | `modelToWrites(model, loaded)` (`src/shared/serialize.ts`), then `writeFiles(modDir, { writes, backup: true }, { modsRoot, gameRoot, gameMods: false })` (`src/main/modproject.ts`), the write guard that never writes outside the mod |
  | export | `planExport(model, loaded, cache.index, cache.rules, { addDependency: true, addRequired: true })` (`src/shared/export`), then `writeFiles` with `plan.writes`; stop on `plan.problems` of level `error` |

  These are the app's internal functions, not a published API: read their signatures in the source
  before you use them. Two limits: the script can't build the image files of **crops** (the app's
  Export does that with its image code), and it can't run Play mode's clicking. Load the project
  again after saving and before exporting, as the app does.

Whatever the route, keep the mod in a state Saga Forge can open at every step.

### 4.4 Check it

- **Problems** (live) and **Check mod** (against the game and every installed mod). Fix every
  **error**; read every **warning** and fix it or tell the user why it is fine (the user can ignore it
  with a reason, kept in `project.json` › `ignores`). In Route C, `checkModel` gives the same list
  (pass `rules: cache.rules` for the Check mod checks).
- **Play mode** (Quests › **Play ▶**): the user, or you through the app, plays each quest with the
  same rules Export writes. Test profiles start it in the middle.

### 4.5 Export

**Export…** in the app (or `planExport` + `writeFiles` in Route C). Keep **Translatable texts** and
**Add SagaLib to mod_info.json dependencies** ticked. Export writes only between its own
`# sagaforge:begin … / # sagaforge:end` marker rows in shared files, so hand-written rows outside stay;
it backs up what it replaces in `sagaforge/backups/`. If the mod uses crops, the app's Export must run
once to build their files into `graphics/sagaforge/`.

### 4.6 Confirm every part shows in Saga Forge

Open each tab with the mod active and check that what you made is there, referenced and without
errors. If you can run the Saga Forge source, its screenshot script does it without clicking (from the
Saga Forge folder, after `npm run build`):

```
node scripts/smoke.mjs <page>[:<id>[:<arg>]] --ws <mods folder> --mod <mod folder> [--out <file>]
```

`<page>` is one of `saga`, `factions`, `people`, `items`, `quests`, `locations`, `encounters`,
`fleets`, `images`, `visuals`, `menus`, `dialog`, `problems`; the README lists the `id` and `arg`
forms (a quest node, a tab, an entity). Look at the pictures.

The checklist in section 8 lists what to look for on each tab.

### 4.7 Test in game (the user does this)

You can't run the game. Give the user what they need:

1. Link or copy the mod into the game's `mods` folder (the user's step; a Windows folder link is
   `mklink /J "<Starsector>\mods\<mod id>" "<mods folder>\<mod id>"`), and enable it with SagaLib in
   the launcher.
2. Dev mode (`"devMode": true` in `starsector-core/data/config/settings.json`) turns on SagaLib's dev
   tools: the test profile list at a new game, and **Ctrl+F9** on the campaign map (apply a profile,
   jump a quest to a step, reload the JSON after another export, list the mods, versions and settings).
3. A plain-text checklist: for each part, where to go and what they should see. SagaLib logs to
   `starsector.log` with the prefix `[SagaLib]` (bad JSON names the file and the path; the bad object
   is skipped, the game keeps running).

### 4.8 Release

**Export…** with the release version, then **Mark as released** (in the Export dialog): it stores a
snapshot of every id saves depend on (`sagaforge/releases/`) and packs the release zip into the
releases folder (never inside a mod or the game). From then on Problems shows **save warnings** for
changes that would break players' saves. This is the user's decision and click.

### 4.9 Report to the user

End with: the plan files written (by kind and count), what each tab now shows, the images and where
they are used, any hand-written files and why, the plugin jar (if any) and how to rebuild it, the problems
left (with reasons), and the in-game checklist. Ask before anything outside the mod folder.

---

## 5. Every feature, tab by tab

Each entry says **how it works**, **what it writes**, **what happens in game**, and what to wire. Field
names are the plan's (`model.ts`); bold names are the app's labels. "SagaLib 1.x" is the lowest SagaLib
version the feature needs (Export sets the dependency for you).

### 5.1 The project, the app and its settings

- **Active mod.** Saga Forge edits one mod at a time; it writes only into that folder (a write guard:
  never the Starsector folder, other mods, `enabled_mods.json`, code, or a file changed on disk since
  it was read).
- **Id prefix** (`project.json` › `prefix`). Asked once per mod; every id the editor creates starts
  with it.
- **Save** (Ctrl+S) writes the plans and the mod's faction files, and copies in images picked from
  outside the mod. **Undo/redo** covers the whole mod. **Discard** reloads from disk. Every save and
  export backs up what it replaces into `sagaforge/backups/<date and time>/` (last 10 kept; named
  snapshots never deleted).
- **Settings** (⚙): the Starsector folder; a **Migration install** (a second game version, for moving a
  mod from 0.98a to 0.98.5a: a target pill in the header, a migration report with safe fixes, and
  Problems blocking what the target lacks); *Where your mods are* (a separate workspace folder, or the
  game's mods folder); the **Releases folder**; **Style checks** (vanilla's writing conventions, level
  Style, never blocking); the **Node group library** folder; format definitions; app data.
- **Reference pages** (ⓘ next to a field): every list the editor offers (entity and planet types,
  conditions, industries, drop groups, rule commands, triggers, memory keys, tokens, …), from the game
  and the mods the mod lists.
- **Inactive** (quests, people, encounters, named fleets, visuals, menus): kept in the plans, not
  exported; their problems become warnings.
- **Set later** (`todo` on people, items, encounters, systems, quests and nodes): a field marked as not
  known yet. It shows as **✎ to do** in Problems; Export works, **Mark as released** waits for it. Use
  it rather than a wrong placeholder value.
- **Words** (`project.json` › `words`): the mod's own words for the spellchecker.

### 5.2 Factions

- **A new faction** is a complete `data/world/factions/<id>.faction` plus its row in the mod's
  `data/world/factions/factions.csv`. Saga Forge edits the file in place (keys it doesn't know and
  comments are kept). The form's tabs: **Identity** (names and their forms, ship prefix, in intel tab,
  **Logo (flag)** 410×256 and **Crest** 256×256), **Colors**, **Ships** (known hulls, blueprint tags,
  priority ships, hull frequencies, fighters, weapons, hullmods), **Doctrine** (fleet make-up, quality,
  size, aggression, skills, illegal goods), **Names** (name sets, ship name sources, portraits, rank and
  post titles, fleet type names, music), **Behavior** (commissions, wars, AI cores, pirate bases,
  punitive expeditions), **Relations**, **Description** (`descriptions.csv`), **Nexerelin**,
  **Research**, **Other keys** (loose JSON for anything else). *In game*: the faction in the intel tab
  with its flag, crest and description; markets and fleets only when the mod gives it some.
- **A change to an existing faction** (override) is a file at the **same path** as the original
  (`data/world/factions/hegemony.faction`) holding **only the change**; the game merges it into the
  original at load (objects key by key, lists appended), so other mods' changes stay. The game's merge
  can only add to lists: to take something out (a known ship), use a **scripted change** (SagaLib).
- **Starting relations** (new factions only; `sagaforge/factions.json` › `relations`, values −1..1):
  SagaLib sets them at a **new game** only. With a Nexerelin config for that faction and Nexerelin
  enabled, Nexerelin sets them instead (SagaLib leaves them alone).
- **Scripted changes** (`factions.json` › `scripted`): applied by SagaLib on every load: remove or add
  a known ship, weapon or fighter; make a commodity illegal or legal; set the display name (and with
  "the"), logo, crest, secondary colour or a doctrine value; hide from or show in the intel tab. Each
  can carry mod conditions.
- **Name lists** (`sagaforge/names.json`): person name categories (export rows of
  `data/characters/person_names.csv`; the game adds them to its own) and ship name lists
  (`data/strings/ship_names.json`, appended to any list with the same id). A faction uses them from
  **Names** with weights.
- **Nexerelin** (only when Nexerelin is listed in Saga › Mods; `sagaforge/nexerelin.json`): the
  faction's Nexerelin config (new-game list, difficulty, tooltip, war and invasions, diplomacy,
  alignments and traits, fleet names, economy), exported to
  `data/config/exerelinFactionConfig/<id>.json` with a row in that folder's `mod_factions.csv`. Only
  Nexerelin reads it, so Nexerelin stays optional.
- **Research** (only with Vaults of Knowledge listed): the faction's research stance, databank prices
  and conversation lines, techs it won't research (`data/campaign/aotd_faction_behaviour.csv`).

### 5.3 People

Plan: `sagaforge/people.json` (`PersonDef`). Export: `data/sagaforge/people/<mod id>_people.json`.
SagaLib creates each person at a new game and on every load (a person already in the save is
updated, never duplicated). Needs SagaLib.

- **Name** (`name.first`, `name.last`), **One name** (`oneName: true`, the name in `name.last`; SagaLib
  1.4 fills `$personFirstName` with it, where vanilla would leave it empty), **Gender**, **Faction**,
  **Rank**, **Post** (a vanilla staff post at a market, such as `stationCommander`, `portmaster` or
  `administrator`, takes that post over from the person vanilla generates there), **Portrait** (a game
  portrait, referenced; or the mod's own 128×128 in `graphics/portraits`), **Voice**, **Personality**.
- **Placement**: `{at: "market", market, inCommDirectory}` (placed once the market exists, also in a
  system the mod builds), `{at: "fleet", encounter}` (commands that encounter's flagship), or
  `{at: "none"}` (until a quest needs them).
- **Contact** (`contact.types`, `contact.importance`): a potential contact the vanilla way, so quests
  that start "offered by a contact" with this person appear in their mission list.
- **Presence** (SagaLib 1.3): present only while the market's owner is at least a level with a faction;
  away = hidden from the comm directory, their quests not offered, `$global.sagaforge_away_<id>` true,
  optionally listed at **Elsewhere**. Checked daily and on load.
- **Phrases** (the person's own tokens `$<person id>_<name>`): see 5.12 Phrases.
- **Name tokens**: every person of the mod has `$<id>_name`, `$<id>_firstName`, `$<id>_lastName`; use
  them in texts so versions and translations read right.
- Existing people (vanilla's, other mods') are read only; quests can talk to them by id.

### 5.4 Items

Plan: `sagaforge/items.json` (`ItemDef`). Export: rows in the mod's
`data/campaign/special_items.csv` or `data/campaign/commodities.csv` (a commodity's description in
`data/strings/descriptions.csv`). No SagaLib needed.

- **Presets**: **Quest item** (special, tag `mission_item`: not traded, not lost in combat, hidden in
  the Codex, price 0), **Trade good** (commodity), **Rare valuable** (special, 50,000 credits, with a
  Codex entry), **Special trade good** (special, stack 100, base price 1,500, rarity 0).
- **Fields**: name, **Icon** (80×80 in `graphics/icons/cargo`), base price, stack size, cargo space,
  tags, for special items rarity, plugin (vanilla's generic plugin needs no code) and plugin params
  (industries it installs into), description, other CSV columns kept as they are.
- *In game*: the item in cargo, tooltips, markets and "Gained" lines. Quests give, take and test items
  by id (rewards, Action `item`, displays, conditions).
- With optional mods, items and descriptions can have versions of name, description, icon and base
  price; they follow the mods **installed now** (the game loads items before any save).

### 5.5 Quests and conversations

Plan: `sagaforge/quests/<id>.quest.json` (`QuestPlan`). Export: the quest's `rules.csv` block
(`# sagaforge:begin quest=<id>`), `data/sagaforge/quests/<id>.json` for SagaLib (quests, and
conversations that need inline phrases), rows of `person_missions.csv` / `bar_events.csv`, and its
texts in `data/sagaforge/text.json` (when translatable). Shows on the Quests tab, and on Saga › Board
and Timeline.

**Kinds** (`kind`): `quest` (a vanilla hub mission run by SagaLib: accepted by the player, in the intel
screen with a journal text per stage and a map marker, ends in success or failure, can be abandoned)
or `dialog` (a conversation only: no journal; needs SagaLib only if it uses `SF_` commands).

**Quest settings**: `id` (the mission id and the start of every rule id), `title`, `icon` (64×64 in
`graphics/icons/missions`), `repeatable`, `timeLimitDays` (fails when it runs out), `inactive`,
`notes`, `mods` (only with / without), `versions`, `places` (named places: `place:<id>` used in starts,
markers, Arrives, changed once), and **If a market of this quest changes owner** (`ownerChange`:
`keep`, `fail`, or `stage`; SagaLib 1.3 remembers the quest's markets' owners and checks daily; every
choice sets `$global.<quest>_ownerChanged` and `$global.<quest>_newOwner`).

**How it starts** (`start`):

| `kind` | Where the player meets it | Written to |
|---|---|---|
| `contact` | the contact's mission list ("Do you have any work?"); `person` (or contact tags for any matching contact), frequency, reputation range, blurb, option text, timeouts | `person_missions.csv` |
| `bar` | a patron at a colony's bar; frequency, probability, blurb, option text, timeouts | `bar_events.csv` |
| `option` | an option added to an existing menu (`PopulateOptions` by default) under conditions; the menu's own options stay | `rules.csv` |
| `trigger` | a dialog that opens by itself on a trigger (`OpenCommLink`, `OpenInteractionDialog`, …) under conditions | `rules.csv` |
| `interject` | plays first when the player picks an existing option (vanilla's Explore at a derelict), then hands back to it; chance and once-limit | `rules.csv` |
| `barScene` | a story scene in a colony's bar without a mission; chance per month, once-limit; ends with Link › back to the bar | `rules.csv` |
| `manual` | started by another quest's Action (`startQuest`) | (SagaLib) |

A quest started by an option, trigger, interjection or bar scene is only offered until accepted (a
repeatable one comes back after it ends); Export adds that test. For a dialog at one place, put
`$id == <place id>` in the conditions, and `score:N` on the first line to win over vanilla's rule there.

**Prerequisites** (`requires`): another quest ended (`success`, `fail` or `any`), a flag set (with a
value), or a setting on. All must hold before it is offered or starts. They draw the Board's lanes.

**Stages** (`stages`, the journal): `id` (what `$global.<quest>_step` holds; never rename after release
without keeping the old id in `renamedFrom`), `title`, `journal` (the intel text), `nextStep` (the
short line and the update notification), `marker` (an entity, a market, a person's market, a random
target `target:<var>`, or a named place), `kind` (`normal`, or `success` / `fail`, which end the quest
when reached). A **Stage node** moves the quest to a stage. *In game*: the intel entry updates, the map
marker moves, the player gets vanilla's "quest updated" notice.

**Variables** (`variables`): `name`, `type` (number, string, bool, entity, person, target), `initial`.
In conditions and texts they are `$global.<quest>_<name>`. They get their initial value when a contact
or bar offers the quest, otherwise when it starts.

**Random targets** (a variable of type `target`, SagaLib 1.2): SagaLib picks a system, planet, entity,
market or (1.4) a commodity at a market with vanilla's own mission search (`HubMissionWithSearch`):
`require` criteria all hold, `prefer` criteria tried in order and dropped when they'd leave nothing,
`systemFirst`. Contacts and bars pick when offering (the offer can name it); other starts pick at the
first Stage node. Nothing found: the quest isn't offered or doesn't start. SagaLib stores the id and
facts (`_name`, `_system`, `_dist`, `_faction`, details such as `_hasRuins`, `_deciv`, a person there
`_person` / `_personName`, `_spawned`); texts use them as tokens. A **commodity target** adds
`_commodity`, `_amount`, `_basePrice`, `_value`, with Action ops to take or give the goods and pay for
them, and the condition "has its goods". `mock` values stand in for Play mode. Markers, Arrives and
encounter spawn places can point at `target:<var>`.

**Rewards** (`rewards`, named): credits (optionally **Scaled by** a setting: `creditsScale`; plus
`targetCredits` for a commodity target), reputation with factions and people, items, ships, XP, story
points, random **loot** from drop groups. Paid by an End node's `reward` or an Action `reward` op, with
vanilla's "Gained …" lines.

**Templates**: **+ New quest** can start from Delivery, Bounty, Investigate a place, Rescue, Talk to
someone, or the user's own (**Save as template…**); what a template leaves open shows as to-dos.

#### Node types

Nodes are joined by edges `{id, from, handle, to}`; the handle is the output of `from` (see each node).
Every node has an `id` (part of its rule ids) and `x`, `y`.

| Node (`type`) | What it does | Outputs (`handle`) | Needs |
|---|---|---|---|
| **Start** (`start`) | where the quest begins; how the player gets here is the quest's `start` | `next` | |
| **Dialog** (`dialog`) | a page of dialog (below) | one per option id; `next` when it has no options | |
| **Branch** (`branch`) | picks a way on without showing anything: by conditions (the matching case with the most conditions), or at random by weight (`random`: own cases with `weight` and `limit`, a `nothing` weight, or a named `pool`; rolled for the dialog's object or the world) | one per case id; `else` (otherwise) | random: SagaLib 1.2 |
| **Action** (`action`) | runs its `ops` in order (list below), then goes on | `next` | depends on the ops |
| **Stage** (`stage`) | moves the quest to a stage | `next` | SagaLib |
| **Encounter** (`encounter`) | spawns one of the mod's encounters; continues at once, and later by how the fleet ended (its own outcome actions run first) | `next`, `defeated`, `avoided` | SagaLib |
| **Fight** (`fight`) | a battle on the spot in the open dialog, like Remnant-guarded ruins: `fleet` (doctrine points, exact variants or a named fleet; quality, flagship by, name), `engageText`; a fleet damaged and left stays 10 days | `won`, `left` (unconnected: the dialog closes) | SagaLib 1.4 |
| **Wait / Arrive** (`wait`) | `mode: "arrive"`: waits until the player reaches `entity`, shown as an option in its menu (`optionText`) or taking over the arrival (`takeover`), with `arriveText`; `mode: "days"`: a timer; `mode: "bounty"`: until a MagicLib bounty ends | `next`; bounty: `succeeded`, `failed`, `expired`, `dismissed` | SagaLib (bounty 1.3) |
| **Raid** (`raid`) | a ground raid at the place, as vanilla's story raids: briefing, objective name, danger, defenders' strength, XP, raid text | `done`, `back` | none |
| **End** (`end`) | ends the quest (`success`, `fail`, `abandon`), optionally pays a `reward`, unlocks a MagicLib `achievement`, grants VoK `research`; the dialog can go on after it | `next` | SagaLib |
| **Link** (`link`) | leaves the quest: `menu` (back to the place's or person's options, or closes where there are none: the safe ending), `close` (vanilla's EndConversation; `toFleet` back to a fleet's Engage/Leave screen), `bar` (after a bar scene), `trigger` (FireBest/FireAll a trigger), `option` (into an existing option id such as `defaultLeave`), `node` (another node of this quest) | none | |
| **Plugin** (`plugin`) | runs a class from the mod's (or another mod's) jar (section 6) with `args`, branches on what it returns; the result is also kept in `$global.<quest>_<node>_result` | one per `results` id; `next` (no result, another one, or a failure) | SagaLib 1.4 |
| **Open menu** (`menu`) | opens one of the mod's menus over the dialog | `taken` (an offer or gift was taken this visit), `closed`; neither connected: the dialog keeps its options | SagaLib 1.5 |
| **Node group** (`group`) | one node standing for a set of normal nodes (`group` id, `values`); the built-in **Fleet response** (`sagaforge.fleet_response`) ends a fleet's comm-link dialog: let them go, fight, or the player flees | the group's exits | as its nodes |
| **Note** (`note`) | a sticky note; never exported | none | |

**Dialog node** fields:

- `title` (chart only), `speaker` (a person: whose `$person…` tokens and portrait).
- `visual`: `person` (the speaker, up to two more people beside them), `illustration`
  (`category`, `key`; optional `female` picture shown to a female player, as a second rule without
  SagaLib), `planet`, `mapMarker`, `fleets`, `ship`, `keep` (the previous picture), `hide`, `save`,
  `restore`, or `visual` (one of the mod's visuals, SagaLib 1.5).
- `text`: the paragraphs ("speech in quotes", narration in the second person); a blank line starts a
  paragraph; a line with only `OR` starts a random variant. Tokens (`$playerName`, `$personName`, the
  mod's phrases, quest variables) are filled in game. `highlights`: words drawn in the highlight
  colour. `phrases`: inline variations (`$<quest>_<node>_v1`).
- `repeat`: a shorter text for coming back to the node, once per `visit` or `ever`.
- `displays` (placed after a paragraph with `at`): "Gained" lines that also give or take (credits, a
  commodity, a special item, a weapon, a fighter, a ship, story points, XP, reputation), a small grey
  paragraph, a cost panel, cargo capacity, an image, a faction callout, a ship list, cargo, a heading,
  a person's skills, a sound, music, and SagaLib 1.5's visual in the text, layer swap and focus move.
- `options` (`OptionDef`): `id` (exported as `<quest>_<id>`), `text`, `tooltip`, `showIf` and
  `disabledIf` conditions, `story` (a story-point option with vanilla's confirmation), `shortcut`
  (`ESC`), `showOnce` (`conversation` or `ever`), `mods`, `color` (`gray`, `bad`, `good`, `highlight`,
  a settings colour id or `r,g,b,a`), `picture` (a picture in its tooltip, SagaLib 1.5), `drawer`
  (behind a "More…" option with a Back), `card` (below).
- `pages` (SagaLib 1.5): a long option list in pages (`perPage` 2–8, `always`: pinned options such as
  Leave). The game shows at most 9 options and from 10 shows "null."; Problems hints at 7 and errors
  from 10.
- `cards` (SagaLib 1.5): chosen options as picture **cards** or an **icon bar** (`style`), `where` (the
  picture column, the text, under a banner, or a card **stage**), sizes, title alignment, a detail line;
  each option's `card` has a picture, title, line, detail, `requires` (locked until a key is set,
  `locked` = why), a `hover` scene. **Card dialogs** (one-offs): `replace` (the cards stand in for
  their options; keep a Back or Leave), and `reveal`: face-down cards dealt from a shuffled `deck`;
  the pick writes `<memory>_value`, `_title`, `_result` (win, tie, lose) before its option goes on.
  The options always stay in the option list, so keys, reading aloud and other mods' options work.
- `layout` (SagaLib 1.5): `preset` `keep` (default), `default` (the game's), `wide`, `focus`, `tall`,
  `cinema`, `custom` (text panel size in `SF_Layout` words: `600`, `more200`, `less50`, `x1.5`, `base`,
  `same`); `font` (`insignia`, `orbitron`, `victor`, `small`, `large`); `static` (comm-link flicker).
  `clearText` (a fresh page; the node's own text stays), `restartVisual`. Export puts the game's layout
  and prompt back before the conversation hands the dialog back.
- `prompt` (the line above the options instead of "You decide to..."), `selectors` (sliders: a whole
  number into a memory key while the dialog is open; vanilla's AddSelector).
- `conditions` and `script`: extra raw rules.csv lines, only for what no field does.

**Action ops** (`ActionNode.ops`; the same list runs in world events, progress stages, encounter
outcomes and menu pages, minus what needs a dialog):

| `op` | Does | Needs |
|---|---|---|
| `set` / `unset` | a memory key (value, optional expiry `days`) | |
| `add` | adds to a number and keeps it between `min` and `max` (numbers or keys) | SagaLib 1.5 |
| `credits`, `item`, `rep` (a faction, a person, or the person talked to), `storyPoints`, `xp` | give or take | |
| `reward` | pays one of the quest's rewards | SagaLib |
| `spawn`, `despawn` | an encounter's fleet appears / leaves (outcome *avoided*) | SagaLib |
| `placeEntity`, `removeEntity` (`decivilize`), `removePerson` | an object that appears later; an object removed (fades out); a person gone for good | SagaLib 1.1 |
| `spawnAtTarget` | vanilla's mission spawning near a random target (an entity type or a faction's derelict), removed when the quest ends | SagaLib 1.2 |
| `targetCargo` (`take` / `give`), `targetCredits` | a commodity target's goods; pay for them | SagaLib 1.4 |
| `startQuest` (`stage`) | starts another quest of the mod at a stage | SagaLib |
| `progress` | one-time points for a progress event (starts it if needed) | SagaLib 1.2 |
| `startBounty` | the player takes a MagicLib bounty | SagaLib 1.3 |
| `achievement` | unlocks a MagicLib achievement | SagaLib 1.3 |
| `unlockResearch`, `grantResearch` | makes a VoK tech researchable (a flag, no SagaLib) / gives it as researched | grant: SagaLib 1.4 |
| `plugin` | runs a plugin without branching | SagaLib 1.4 |
| `clearText` | clears the dialog's text | SagaLib 1.5 |
| `line` | a raw rules.csv script line: last resort, invisible to the editor's checks | |

**Conditions** (every list: option, Branch case, phrase case, start, pool entry, event, progress):
rules.csv lines, all must hold: `$key`, `!$key`, `$key == value` (`!=`, `>`, `>=`, `<`, `<=`), or a rule
command (vanilla's or SagaLib's, `!` negates). Memory scopes: `$global.`, `$player.`, `$faction.` (the
owner of the place the dialog is at: `$faction.id`), `$entity.`, `$market.`, `$person.`, local `$x`.
Outside a dialog (events, progress) only `$global` and `$player` exist. The app reads each line back in
plain words and marks whether it holds for the Test context.

**Tokens**: the token window (**$ Tokens**) lists every token with what it becomes in this
conversation: the player, the person talked to, their faction, the market, the place, the fleet, the
mod's people's name tokens, phrases and quest variables.

**Play mode**: runs the exported rules together with the game's (and the listed mods'), so dialog
continues into vanilla's menus. Buttons stand in for what can't be clicked (encounter outcomes, fights,
plugin results, arrivals, timers, a market changing owner, a person away); "out in space" choices after
the dialog closes; switches for optional mods, settings and the player's gender; test profiles; a log
of every rule fired. It can't run Java, battles or drop-group rolls.

**Script** and **Rules** views: the quest as a screenplay (Copy as Markdown), and every rules.csv row it
exports with the node it comes from.

**Renaming after a release**: **Change id…** on a stage with **Keep the old id as an alias** adds it to
`renamedFrom`; SagaLib moves players at the old id to the new one when they load. A stage that is gone
shows "This quest was changed by an update" and lets the player abandon it.

### 5.6 Locations

Plan: `sagaforge/locations/<id>.system.json` (`StarSystemDef`). Export:
`data/sagaforge/systems/<id>.json` (SagaLib builds it), descriptions in `data/strings/descriptions.csv`,
the mod's own types merged by key into `data/config/custom_entities.json` and `data/config/planets.json`.

- **A new system** (`kind: "new"`): `name`, `hyperspace` [x, y] (Problems warns when it is under 3,000
  units from a vanilla system), `star` (type, radius, corona) or `starless` with a `light` colour,
  `music`, `addToExistingSaves` (also built when a save without it loads; otherwise new games only),
  `removals` (objects, any mod's, that disappear when a quest reaches a stage; an object with a market
  only with `decivilize`). SagaLib builds it at a new game, tags it, adds jump points automatically.
- **Additions to an existing system** (`kind: "existing"`, `id` = the game's system id): each object is
  added only if it isn't there; nothing of the system is changed. Done at a new game and on every load.
- **Objects** (`entities`): `kind` planet, moon, station, asteroidBelt, ring, jumpPoint, commRelay,
  navBuoy, sensorArray, derelict (`type` a variant id or `wreck`), custom; `type` (planet type or
  custom entity type), `name`, `orbit` (`focus` `star` or another entity's id, radius, angle, days),
  size or width, `description`, `appears` (only when a quest reaches a stage, or `{}` = only by an
  Action's `placeEntity`), `replaces` (takes another object's place), planet `conditions` and
  `surveyed` (no market), `ruinsUnexplored`, salvage `loot` (drop groups by rolls or value) and
  `defenders` (faction, strength range, chance), `mods`.
- **Markets** (`market`): id, name, faction, size, conditions, industries, submarkets, free port,
  `protectFromDeciv` (never decivilises), `protectFromInvasion` (Nexerelin never invades it), `people`
  placed there. *In game*: a colony to dock at, in the intel screen, its people in the comm directory.
- **Protect this wreck** (a wreck a quest needs): Saga Forge adds a short lock conversation at the
  wreck so vanilla's salvage can't remove it until the quest ends; the quest's Arrives there take over
  the arrival. Make it in the app (the Protection section) or as that conversation's plan.
- **The mod's own types** (`sagaforge/types.json`): a station or object type (sprite 160×160 in
  `graphics/stations`, drawn size, radius, map icon, interaction picture, **Behaves like** a vanilla
  type) or a planet or star type (texture 1024×512 in `graphics/planets`, **Based on**).
- The hyperspace map and system view show vanilla's systems read only, so additions can orbit their
  bodies.

### 5.7 Encounters

Plan: `sagaforge/encounters/<id>.encounter.json` (`EncounterDef`). Export:
`data/sagaforge/encounters/<id>.json`; the comm-link dialog and hail as a conversation in `rules.csv`.
Needs SagaLib.

- **Fleet**: `faction`, `type` (fleet type id; gives the default name), ships by `size` `fp` (the
  faction's doctrine, `points`, optionally `sizeScale` by a setting), `explicit` (`variants`, the first
  the flagship) or `template` (a named fleet), plus (SagaLib 1.4) `randomPoints` and `extras` (groups
  with a chance, all or some drawn by weight). `quality`, `flagshipCommander` (one of the mod's people),
  `name`.
- **Spawn** (`spawn.at` a place, a market or `target:<var>`; `spawn.when`): `quest-stage` (spawned by
  a node, an Action, an event, a progress stage, another encounter's outcome, or whenever a quest
  reaches `stage`; `despawnOnStageEnd`), `new-game` (once), `periodic` (kept alive, respawning `days`
  after it is gone), `player-near` (once the player is within `range`, optionally only during a stage),
  `roaming` (SagaLib 1.2: travels on vanilla's routes from `at` to `to`, a new one about every `days`,
  at most `max`, staying `stayDays`, `roundTrip`; a real fleet only near the player; behaviour and
  outcomes don't apply).
- **Behavior**: `ambush`, `guard`, `patrol`, `intercept-player`, `travel` (`travelTo`, then gone).
- **Flags**: `hostile`, `noRepImpact`, `important` (a map marker), `allowDisengage`.
- **Comm-link dialog** (`commDialog`: a `dialog`-kind quest, by convention `<encounter>_comm`): its
  rules only answer this fleet (`$entity.sagaforge_encounter == <id>`); other fleets keep vanilla's
  greetings. End its branches with the Fleet response group or a Link.
- **Hail** (`hail`, SagaLib 1.4): the fleet stops the player and its comm dialog opens before the fleet
  screen (first lines, vanilla's fleet description, leaving blocked until the dialog lets them go).
- **Outcomes**: the quest's Encounter node continues on *Defeated* / *Avoided*; the encounter's own
  `onDefeated` / `onAvoided` action lists (SagaLib 1.4) run whoever spawned it, first. Conditions can
  test "its fleet was beaten" / "left unbeaten" and how often a named fleet was beaten
  (`$global.sagaforge_fleet_<template>_defeats`).
- **Encounter pools** (random encounters at vanilla's encounter points): 5.12 Pools.

### 5.8 Fleets

Plan: `sagaforge/fleets.json` (`FleetPlans`); Nexerelin's new-game fleets in `sagaforge/nexerelin.json`.

- **Named fleets** (`templates`): the same ships, ship names, flagship and captain every time; `name`,
  `faction`, `fleetType`, `ships` (`variant`, optional ship `name` without the faction's prefix),
  `flagship`, `captain`, `captainDiesOnDefeat`, `quality`. On its own it does nothing: an encounter or a
  Fight node brings it in (written resolved into their exported files). Every defeat is counted.
- **Fleet type names** (`typeNames`): a name for a fleet type for every faction that doesn't name it
  (`data/world/factions/default_fleet_type_names.json`, merged by key). Use it for the mod's own fleet
  type ids.
- **Doctrine preview**: what a faction's doctrine builds (read only).
- **New-game fleets (Nexerelin)**: ready-made starting fleets for the player faction (appended after
  Nexerelin's own) and for the mod's factions with a Nexerelin config.

### 5.9 Images

Images live in the mod's `graphics/` folders as vanilla's do; the **Images** tab shows what is in each
kind's folder (it keeps no list of its own). Pick each image through the field it belongs to; the
pickers list the mod's images first, then vanilla's and the listed mods'.

| Kind | Size | Folder |
|---|---|---|
| Faction flag / crest | 410×256 / 256×256 | `graphics/factions` (a name with `crest` is a crest) |
| Portrait | 128×128 | `graphics/portraits` |
| Item icon | 80×80 | `graphics/icons/cargo` |
| Quest icon | 64×64 | `graphics/icons/missions` |
| Illustration | 480×300 | `graphics/illustrations` (and registered, below) |
| Station / entity sprite, map icon | 160×160, 64×64 | `graphics/stations`, `graphics/icons/map` |
| Planet / star texture | 1024×512 | `graphics/planets` |
| Mod icon (LunaLib menu) | 40×40 | `graphics/icons/mod` |
| Achievement image (MagicLib) | 64×64 | `graphics/icons/achievements` |
| Tech icon (Vaults of Knowledge) | 320×320 | `graphics/icons/tech` |
| Visual image (SagaLib) | as it is | `graphics/visuals` (loaded by path; a GIF becomes a sprite sheet) |
| Original (not in the game) | as it is | `sagaforge/originals` |

- **File names** start with the mod's prefix (Import does that); flags end in `_flag`, crests in
  `_crest`.
- **Illustrations are used by key**, not by path: `project.json` › `illustrations` maps the key (the
  file name without extension) to the path, and Export registers them in the mod's
  `data/config/settings.json` (`graphics` › `illustrations`), which is how vanilla's dialog finds them.
  Another mod's exported illustration keys work too (that mod must then be required). A Dialog node's
  illustration may have a `female` second picture.
- **Import** (in the app) crops each file to the kind's shape, resizes it to vanilla's size, saves a
  PNG with the prefix in the kind's folder, and registers illustrations. Route B does the same by hand:
  the right folder, the right size, the prefix, and the `illustrations` entry.
- **Originals and crops** (`sagaforge/originals.json`, `ImageOriginal`): a feature you may use or not.
  An original is a source picture kept as it is (`file` in `sagaforge/originals/`, the game never
  loads it). It can have **crops**: rectangles on it (`x`, `y`, `w`, `h`, optionally a `shape` from
  the visual formats, a screen size, a detail). Visuals, cards, layers, image sets and menus can point
  at a crop as `crop:<original>/<crop>`; Export builds the crops into files in `graphics/sagaforge/`
  (grouped to save video memory) and writes them as SagaLib views (`file#x,y,w,h`). The crops editor
  shows a **Detail** for each (how sharp it is in game). Whether to use originals and crops, how to
  cut them and how big to store them is up to you and the user; this guide sets no standard.
- **Vanilla's and other mods' images** can be used where they are: by an illustration key, a path, or
  an original with `ref` (`{path, source}`) instead of `file` (Images › **+ Use a game image…**).
- **Credits**: every original has a `credit` object, and Export writes `IMAGE_CREDITS.csv` from it. That
  is the user's to fill in, in Saga Forge. Assume the user owns or may use every image, write
  `"credit": {}` on originals you create, and don't write credit or licence data yourself.
- **Groups** (`project.json` › `imageGroups`): the user's own sorting, editor only.
- **The viewer**: where each image is used, Replace (same name, every use follows), Point uses at,
  Rename (every use follows), Delete (asks, lists uses, backed up).

### 5.10 Visuals (SagaLib 1.5)

Plan: `sagaforge/visuals.json` (`visuals`: `VisualDef[]`; `imageSets`). Export:
`data/sagaforge/visuals/<mod>_visuals.json` with its `content.csv` row (type `visuals`). A Dialog node
shows one with `visual: {kind: "visual", visual: <id>}` (`SF_Visual <id>`); displays put one in the text
(`SF_Show visual`), swap a layer (`SF_Layer`) or move its focus (`SF_Focus`); cards and menus can show
one as their picture.

- **Format** (`format`, sizes in UI pixels): `standard` 480×300 (vanilla's illustration), `square`
  300×300, `portrait` 320×480 (or 300×480), `banner` across the top 990 wide and 248 / 165 / 300 high
  (the text moves down under it; `bannerText` `column`, `wide`, `right`), `column` (the picture column's
  height), `strip` (in the text, scrolls with it), `free` (any size, only inside other visuals);
  `letterbox` still works in SagaLib, the editor no longer offers it. `width` / `height` override.
  `align` and `widenText` for pictures narrower than the column; `clearText`.
- **Frame**: `frame` `plain`, `rounded`, `soft`, `border`, `tint` (one or several), `radius`, `soft`,
  `border`, `borderColor`; `fit` `cover`, `contain`, `stretch`.
- **Background**: `image` / `images`: an image reference (below).
- **Parallax** (`parallax`, `parallaxMode` `options` / `window` / `motion`, `parallaxStyle` `camera` /
  `pivot`, `parallaxReturn`): the scene follows the mouse. **Blur** and **depth of field**
  (`depthOfField` with `focus`, `blur`, `max`, `follow` points driven by the mouse; experimental; drawn
  sharp where shaders aren't available).
- **Animation** (`animation.type`): `frames`, `sheet` (columns × rows; a GIF imported **From a GIF…**
  becomes one), `pan`, `slideshow`, `pulse`; `loop` `loop`, `once`, `pingpong`.
- **Layers** (`layers`, drawn in order, clipped to the box): image layers (position `x`, `y` as
  fractions, `anchor`, size, `scale`, `opacity`, `blend` `additive` for light, own `parallax`, `blur`,
  `rotation`, `flip`, `border`, `hidden`, `id` for `SF_Layer`); **text** (`type: "text"`, memory tokens
  `{$key}` / `{$key:number|credits|int|percent|upper|lower}`, the game's fonts, size, colour, align,
  wrap width, shadow, outline); **nested visual** (`type: "visual"` with `args`, read inside as
  `$arg.<name>`; at most 2 deep); **bar** and **icons** gauges (`value` / `max` from memory, shapes,
  direction, fill and empty colours or images, a value gradient); **hand** (`type: "hand"`, turned by
  `value` / `max` over a `sweep` from `start`, around an `origin`, optionally laid on a `plane`).
  Any image layer can `turn` and `grow` from memory around its `origin`.
- **Memory-driven** (SagaLib reads five times a second): `show` (conditions on memory), `change` (how
  it changes when its memory does: `fade`, `flip`, `slide`, `none`, seconds, delay), `react` (a one-off
  `shake`, `flash`, `bump`, `pop`, `enter` when a key changes). Visuals follow memory while shown, also
  while the dialog waits.
- **Image references** (everywhere a picture goes: visuals, layers, cards, option tooltips, menus):
  `illustrations:<key>` or `<category>:<key>` (settings.json graphics), a file path (has a `/`),
  `crop:<original>/<crop>` (the editor's, exported as a view), `set:<image set>/<key>`, `person:<id>`
  (a portrait, `person:player`), `item:<id>` (an icon), `ship:<variant or hull>`, a bare illustration
  key, or a text with `{$key}` (read from memory; empty = nothing, an undealt card).
- **Image sets** (`imageSets`: `{id, images: {key: image reference}}`): a layer shows one by
  `set:<id>/<key>`, the key usually from memory (`set:deck/{$global.card1}`). A deck of cards is an
  image set (its pictures separate files, or crops of one sheet).
- **Preview values and scenarios** (`preview`, editor only): values for the keys the visual reads, so
  the preview (drawn as the game draws it) shows real states; switching scenario plays changes and
  reactions.
- **Other mods' visuals and image sets** (a mod in Saga › Mods): nested or shown by `set:`, never
  copied; a visual that uses an optional mod's gets its `modsWith`, so SagaLib skips it quietly when
  that mod is off.
- *Wiring*: every image of a visual must be one the Images tab sees (5.9): a file in
  `graphics/visuals` (or another kind's folder), an illustration key, or a crop of an original.
  Something in the mod must set every key a visual reads (Problems warns otherwise): an Action `set` /
  `add`, or a described plugin.
- When the conversation hands the dialog back, Export puts the place's picture (`SF_Visual restore`)
  and layout back.

### 5.11 Menus (SagaLib 1.5)

Plan: `sagaforge/menus.json` (`MenuDef[]`). Export: `data/sagaforge/menus/<id>.json` with a
`content.csv` row (type `menu`). Opened by an **Open menu** node (`SF_Menu <menu> <quest>_<node>_closed`).
A full-screen panel over the dialog; closing it fires the trigger with `$sagaforge_menu` and
`$sagaforge_menu_taken` in local memory.

- **Exchange** (`type: "exchange"`): `title`, `text`, `image` (an image reference or a visual),
  `currency` (`credits`, an `item`, or a `variable`: a `$global` number with a name), `offers` (`price`,
  `cost` items, `give` items, `blueprints` `ship:` / `weapon:` / `fighter:`, `ships`, `gain` currency,
  `stock` per playthrough). Taking an offer goes through vanilla's cargo and credits with "Gained" /
  "Lost" lines; buttons say why an offer can't be taken.
- **Document** (`type: "document"`): `pages` (`id`, `title`, `image`, `text`), each page optionally
  with a `gift` (blueprints, items, ships, credits; by a button or on reading; once per playthrough)
  and `read` ops (the quiet ops of 5.12, run the first time the page shows).
- `labels`: the menu's own button words (placeholders in braces must stay). `width` / `height`
  (default 1000 × 650; keep within about 1200 × 700 for small screens).
- Memory: `$global.sagaforge_menu_<menu>_<offer>_taken`, `…_<page>_read`, `…_<page>_gift`.

### 5.12 The Saga tab: the mod as a whole

- **Board** and **Timeline** (read only): the quests as storylines (prerequisites in blue, "starts" and
  "goes on in" in green, a flag one quest sets that another's start needs in gold) and in the order a
  player can reach them (a circle of prerequisites in red). They come from the quests' `requires`,
  `startQuest` ops, Links and flags: wire those, and the board draws itself.
- **Flags registry** (read only): every memory key the mod sets and reads, with where, type and status
  (**read, never set** is usually a typo; **Use `<that key>`** renames it everywhere). Keys set by raw
  lines are invisible here.
- **Test profiles** (`test-profiles.json`, `TestProfile`): quests' states and stages, flags, the
  player's credits, story points, commission, reputation, cargo and `startAt` place. Used by Play mode
  and, in dev mode, by SagaLib (offered at a new game and in the Ctrl+F9 menu). Exported to
  `data/sagaforge/dev/test_profiles.json`, read only in dev mode, left out of release zips. Make one
  for each part the user will test.
- **Phrases** (mod-wide in `phrases.json`; a person's in their `phrases`; inline in a Dialog node): a
  token typed into any text; `first-match` (the first case whose conditions hold, else `otherwise`) or
  `random`. SagaLib fills them each time the text shows (exported into the people file).
- **Pools** (`pools.json`, `PoolPlan`), by `use`:
  - `branch` (story picks, SagaLib 1.2): entries with weight, conditions and limits (once per
    playthrough or object, cooldown, max); a `nothing` weight; rolled by Random branches
    (`SF_RollPool`, the same pick for the same object after a reload). Dev mode:
    `$global.sagaforge_pool_<pool>_force` forces the next pick.
  - `loot` (a drop group, no SagaLib): entries are a commodity, `item_<special>`, `wpn_<weapon>` or
    `ftr_<wing>`; written into `data/campaign/procgen/drop_groups.csv`; `addsTo` adds the entries to an
    existing group instead (vanilla's or another mod's). Rolled by salvage objects, scatters and
    rewards.
  - `encounters` (SagaLib 1.2): entries are encounter ids; at vanilla's encounter points
    (`slipstream`, `outside_system`) with a `frequency` against vanilla's own (about 10).
- **Scatter** (`scatter.json`, SagaLib 1.2): `count` copies of a custom entity placed at a new game in
  different systems picked by vanilla's search (`target`), with loot and defenders; `from` (where
  distances are measured); `addToExistingSaves`. Named `<id>_1`, `<id>_2` …;
  `$global.sagaforge_scatter_<id>_done` holds how many.
- **Events** (`events.json`, SagaLib 1.2): an **event scheduler** keeps `min`..`max` events running,
  checking every `intervalDays` (first after `firstAfterDays`); each event has weight, conditions,
  limits, `durationDays`, `stack`, an optional **news item** in the intel screen, and `start` / `end`
  actions. `$global.<event>_active` is true while it runs. SagaLib 1.4 runs the actions itself without a
  dialog (campaign messages instead of "Gained" lines); actions that need a dialog stay rules on
  `SF_event_<event>_start` / `_end`. Dev mode: `$global.sagaforge_ev_<scheduler>_force`. Play mode
  can't run them.
- **Progress** (`progress.json`, SagaLib 1.2): a bar in the intel screen (Major events, like colony
  crises): `max`, `negative` (red), `startConditions`, monthly `factors` (points while conditions hold),
  one-time points (Action `progress`), up to 20 `stages` with actions, or `outcomes` picked by weight;
  `restartAt` to repeat. `$global.<event>_stage` is the last stage reached.
- **Mods** (`project.json` › `mods`, `ModUse`): the other mods the mod has content for, `use`
  `required` (Export offers to add it to `mod_info.json` dependencies, with `minVersion`), `optional`
  (everything that uses it must be conditional), `incompatible` (with a `reason` the player sees), and
  `neverWith` (pairs no player runs together; editor only). The editor follows the list: pickers, Play,
  the previews and the checks see vanilla, the mod and the listed mods. Export writes
  `data/sagaforge/mods.json` (SagaLib 1.3). In game SagaLib records once per save which optional and
  incompatible mods were on, and every condition uses that record, so adding a mod to a running game
  changes nothing (the player is told once).
- **Only with / Only without** (`mods`: `with`, `without`, `anyOf`) on quests, conversations, people,
  systems and objects, encounters, events, schedulers, progress, pools, scatter, relations, scripted
  changes, options, Branch cases and phrase cases: exported as `modsWith` / `modsWithout` for SagaLib
  content and `SF_HasMod` / `!SF_HasMod` / `SF_HasAnyMod` in dialog. Some conditions follow by
  themselves (content that uses an optional mod's content; quests that need a conditional quest).
- **Versions** (`versions`, `ItemVersion[]`; SagaLib 1.3): one item, one id, some fields changed for a
  combination of optional mods, for a **setting** marked *Versions may depend on it*, or for the
  player's **gender** (`Player = male` / `female`, SagaLib 1.4). Most specific wins, field by field.
  SagaLib picks each item's version **once per save** and keeps it. Items and descriptions follow the
  mods installed now. Make versions in the app's Versions strip when you can: the shape is
  intricate (`src/shared/modelversions.ts`).
- **Sector snapshot**: for a mod that builds its sector in Java, the user writes a snapshot in game
  (SagaLib dev menu › **Write sector snapshot**) and imports it (Saga › Mods › **Import from the
  game**); its places and people become pickable.
- **Settings** (`project.json` › `settings`, `SettingDef`; SagaLib 1.3): the mod's page in LunaLib's
  menu: `Boolean`, `Int`, `Double`, `Radio` (choices), `String`, `Header`, `Text`; `id` (prefixed, the
  value is `$global.<id>`), label, tooltip, default, range, tab, `versions`. Export writes
  `data/config/LunaSettings.csv` (and `data/config/LunaSettingsConfig.json` for the icon,
  `settingsIcon`). SagaLib reads the file itself, so it works without LunaLib (defaults), sets every
  value on each load and applies changes at once. Use settings in conditions, prerequisites, reward
  `creditsScale` and encounter `sizeScale`. LunaLib's values are shared by every save.
- **Achievements** (`project.json` › `achievements`, with MagicLib listed; SagaLib 1.3): name, id,
  description (past tense), tooltip, spoiler level, rarity, image (64×64). Export writes
  `data/config/magic_achievements.csv`; an End node's `achievement` or the Action `achievement` unlocks
  one. Kept outside saves; without MagicLib nothing happens.
- **Quest skip** (`project.json` › `questSkip`, with Nexerelin listed; SagaLib 1.3): quest chains on
  Nexerelin's new-game *Skip story* screen; for each quest the ending a skip means, its rewards, keys to
  leave out or add, people to unhide. Export writes `data/config/exerelin/questSkip.json` (chains name
  SagaLib's skip plugin).
- **Research** (`sagaforge/research.json`, with Vaults of Knowledge listed): the mod's techs (tier,
  days, place in its tree, icon, techs needed first, costs, unlocks, from the start, or unlocked by a
  quest). Export writes `data/campaign/aotd_tech_options.csv` and lists the icons in `settings.json`.
  Quests use **Unlock research**, **Grant research** (SagaLib 1.4) and the condition **Has
  researched**.
- **Plugins** (`sagaforge/plugins.json`): section 6.

### 5.13 Dialog (read only)

A browser of every `rules.csv` row of the game and the installed mods: search by id, trigger, option id
or text; a chart of each conversation; the rule exactly as written with its score; a preview and Test
context to click through it. Use it to find where your content should hook in: note the vanilla
rule's **trigger** and **conditions** (a place's menu is built on `PopulateOptions` with `$id` or
`$market.id`), then start your quest there with an `option`, `trigger` or `interject` start that also
names your own content. Rules choose: the game picks the matching rule with the highest score (number
of conditions plus `score:` values).

### 5.14 Problems and Check mod

Problems lists everything wrong, risky or unfinished, by level: **Errors** (block Export), **To do**,
**Warnings**, **Save warnings** (after a release: changes that would break players' saves), **Style**,
**Info**. Most rows have a fix button or **Open**; warnings can be ignored with a reason.
**Check mod** adds the cross-mod checks: rule ids another mod uses, rules that would take over vanilla's
or another mod's dialog (`FireBest` triggers with nothing of yours in the conditions), missing image
files, images not at vanilla's size, an optional mod's rule commands or keys used without a condition,
and a pass without the optional mods. Run it before every release.

### 5.15 Export and Release

- **What Export writes** (from the saved plans; it saves first): `rules.csv` blocks, CSV rows (items,
  descriptions, missions, bar events, loot, names), SagaLib's JSON in `data/sagaforge/` and its index
  `data/config/sagaforge/content.csv` (`id,type,path,mod`), visuals and menus, crop files in
  `graphics/sagaforge/`, `IMAGE_CREDITS.csv`, `data/sagaforge/plugins.json`, the illustrations in
  `data/config/settings.json`, the other mods' config files (LunaLib, MagicLib, Nexerelin, VoK), the
  mod's own types, and `mod_info.json` (the SagaLib dependency, required mods, the **Mod version**).
- **Owned blocks**: in shared files Saga Forge writes only between its marker rows; a block edited by
  hand stops Export with **Show diff**, **Overwrite** or **Detach** (the block becomes hand-written).
- **Translatable texts** (default on, SagaLib 1.2): dialog goes into `rules.csv` as tokens
  (`$sft-<rule id>-<part>-`) with its texts in `data/sagaforge/text.json`, so a translation mod can
  replace them.
- **Export dialog only**: just the `rules.csv` blocks, for quick dialog testing.
- **Mark as released**: snapshot of saved ids (`sagaforge/releases/<version>.json`), save warnings from
  then on, and the release zip `[<game version>] <Mod name> <version>.zip` (one folder named after the
  mod; without `sagaforge/` and dev profiles; optionally **with the original images**). Refuses with
  to-dos open or a version that wasn't the one just exported. With other mods listed, a
  `release notes.txt` (Requires, Works with, Known conflicts) goes next to the zip.
- **Release details** (`project.json` › `release`): a Version Checker file address (Export writes
  `<mod id>.version` and lists it in `data/config/version/version_files.csv`), the download link and the
  forum thread.
- **Updates**: raise the version, watch save warnings (rename stages with aliases, tick existing saves
  for new systems, don't remove or rename people, items, factions or markets).

### 5.16 Translation mods

**+ New translation of an installed mod…** makes a separate mod `<mod id>_<language>` with
`mod_info.json` (needs the original and SagaLib), one `content.csv` row (type `translation`) and
`data/sagaforge/translations/<mod id>.<language>.csv` (`key, context, original, translation,
source`). The Translation page lists every text the player reads; a text whose original changed is
marked until checked (the game shows the original meanwhile). For a mod you make: keep **Translatable
texts** on, and write player-visible text only in fields (not in raw lines), so all of it is
translatable.

### 5.17 SagaLib runtime reference

What runs in game, for writing conditions and explaining behaviour to the user. Full detail: SagaLib's
`docs/FORMAT.md`.

**Files a content mod ships** (all written by Export): `data/config/sagaforge/content.csv` (types
`quest`, `people`, `factions`, `system`, `encounter`, `profiles`, `pool`, `events`, `progress`,
`scatter`, `strings`, `mods`, `settings`, `visuals`, `menu`, `translation`); `data/sagaforge/…` JSON;
`person_missions.csv` / `bar_events.csv` rows with plugin `lastai.sagalib.quest.SagaQuest` (one class
for every quest); `rules.csv` using the commands below.

**Memory keys** (the save state): `$global.<quest>_state` (`active`, `success`, `fail`; unset = not
started), `$global.<quest>_step`, `$global.<quest>_<var>`, vanilla's `$<quest>_missionCompleted`,
`$global.sagaforge_success_<quest>` / `_fail_<quest>`, `$global.sagaforge_away_<person>`,
`$global.sagaforge_placed_<id>` / `_removed_<id>`, `$global.sagaforge_enc_<id>_state`,
`$global.sagaforge_fleet_<template>_defeats`, `$global.<event>_active`, `$global.<event>_stage`,
`$global.sagaforge_mod_<owner>_<mod>`, `$global.<setting id>`, `$global.<quest>_<node>_result`.

**Rule commands** (package `lastai.sagalib.rulecmd`): `SF_Start`, `SF_Step`, `SF_End`, `SF_Reward`,
`SF_AtStep` / `SF_QuestDone` / `SF_QuestState` (conditions), `SF_AddShip`, `SF_RemoveShip`,
`SF_ShowPlanetInfo`, `SF_ShowFleets`, `SF_ShowShip`, `SF_Show image|faction|ships|cargo|heading|skills|visual`,
`SF_Spawn`, `SF_Despawn`, `SF_PlaceEntity`, `SF_RemoveEntity`, `SF_RemovePerson`, `SF_BackToMenu`,
`SF_IsTarget`, `SF_SpawnAtTarget`, `SF_RollPool`, `SF_Progress`, `SF_HasMod`, `SF_HasAnyMod`,
`SF_FactionRep`, `SF_StartBounty`, `SF_BountyState`, `SF_Achievement`, `SF_TargetCommodity`,
`SF_GrantResearch`, `SF_HasResearch`, `SF_RunPlugin`, `SF_Fight`, `SF_Add`, `SF_Visual`, `SF_Layer`,
`SF_Focus`, `SF_Cards`, `SF_OptionPicture`, `SF_Pages`, `SF_Layout`, `SF_ClearText`, `SF_Menu`. Saga
Forge's nodes write them; you rarely type one. Quote every `"key=value"` argument, and never put an
unquoted `=`, `<`, `>`, `!` or `+` in a command line: the game refuses to load the rules.

**Quiet ops** (SagaLib 1.4): events, progress stages, encounter outcomes and menu pages run their
actions without a dialog; what they give shows as campaign messages.

**Save reconciliation** (every load): a stage found in `renamedFrom` moves the player to the new id; a
stage gone shows "This quest was changed by an update" with an Abandon; a quest gone from every mod is
ended quietly. Places a quest needs that don't exist (its contact, a marker, an Arrive place) keep it
from being offered.

**Dev tools** (dev mode only): the test profile list at a new game; **Ctrl+F9**: apply a profile, jump a
quest to a step, reload the JSON, Mods, Versions, Mod settings, change a market's owner, war or peace,
write a sector snapshot.

**Errors** never stop the game: SagaLib logs `[SagaLib]` with the file and the JSON path and skips the
bad object; a failing rule command logs and does nothing.

---

## 6. Plugin jars: the mod's own Java

Use a plugin only for what no feature of section 5 can do (a card game's rules, a dice roll, shrinking
every colony at a story's end). Everything else stays data.

### 6.1 What the jar must contain

- One or more **public, non-abstract classes** that implement **`lastai.sagalib.api.SagaPlugin`**
  (directly, or through a superclass or interface in the same jars), each with a **public no-argument
  constructor**:

  ```java
  public interface SagaPlugin {
      /** A result id the quest branches on, or null / "" for none. */
      String run(SagaPluginContext ctx, Map<String, String> args);
  }
  ```

  `SagaPluginContext` gives `getQuestId()`, `getNodeId()`, `getRuleId()`, `getDialog()` (may be null),
  `getMemoryMap()` (may be null), `hasDialog()`, and `addText(text)`, `addText(text, color)`,
  `addTextHighlighted(text, highlights…)` (they show nothing and return false without a dialog).
- **Your classes only.** Never put SagaLib's classes (or the game's) into the jar; the mod depends on
  SagaLib instead.
- **Java 8 bytecode** (`--release 8`, as SagaLib; the game runs Java 17, so 17 works too). A class
  compiled for a newer Java fails to load.
- **What the game allows**: its class loader refuses most of `java.io`, `java.nio.file.File*`,
  `java.lang.reflect` and `javax.script` in mod classes.
- **No state in fields**: SagaLib makes a **new instance for every call** (vanilla's
  `getInstanceOfScript`). Keep what must last in memory keys (under the mod's prefix) or the sector's
  persistent data.
- **Arguments** arrive as a map of strings: each `"key=value"` of the call; a value starting with `$` is
  read from memory by SagaLib; a word without `=` is `true`; `quest` and `node` are SagaLib's own and
  not passed.
- **The result**: return one of the result ids the Plugin node declares (letters, digits, `_`), or null.
  It goes into `$global.<quest>_<node>_result` (or local `$sagaforge_plugin_result` without a quest and
  node). Null, blank, an unknown class, an exception: the key is unset, one `[SagaLib]` error line is
  logged, and the quest takes **otherwise**. The game never stops.

### 6.2 How it is built

Put the sources in the mod (the convention: `<mod>/src/<package>/…`) and build the jar into
`<mod>/jars/`, with class files outside the mod folder so they don't ship loose. The commands (from
Saga Forge's `docs/FORMATS.md`, "Plugins"):

```
javac --release 8 -cp "<Starsector>/starsector-core/starfarer.api.jar;<SagaLib>/jars/SagaLib.jar" -d <build dir> <the .java files>
jar cf <mod>/jars/<prefix>plugins.jar -C <build dir> .
```

Use `:` instead of `;` between class path entries on Linux, and add `json.jar`, `log4j-1.2.9.jar`,
`lwjgl.jar` or `lwjgl_util.jar` from `starsector-core` if the code uses them. A JDK 17 or newer is
needed. SagaLib's own `build.sh` (in its source repository) shows the same steps as a script, with
the JDK found automatically and Windows paths converted; a small `build.sh` in the mod that does the
same for the plugin jar lets the user rebuild it. Never write the build output into the Starsector
folder or SagaLib.

### 6.3 How Saga Forge picks it up

1. List the jar in the mod's `mod_info.json`: `"jars": ["jars/<name>.jar"]`. Saga Forge reads **only**
   the jars listed there, and the game loads a mod's jars only from that list.
2. Saga Forge reads the classes from the jar itself (the zip directory and the class headers; no Java
   needed) and marks the plugins: public, not abstract, implementing `SagaPlugin`.
3. In the app, a Plugin node's **Class** list shows them (plugins first); press **Rescan jars** after
   rebuilding (saving, which reads the mod again, does it too). Saga › Plugins lists them under
   **Not described** until they are.
4. Problems checks the class, the jar and the results. Export adds the SagaLib dependency (1.4 or
   newer).

### 6.4 Describe it, so it is visible

Saga Forge can't read what the Java does, so describe each plugin class once in
`sagaforge/plugins.json` (`PluginDef`): `className`, `name`, `notes`, `args` (`key`, `help`, `choices`,
`default`), `results` (`id`, `help`), `writes` (every memory key it sets: `key`, `type`, `sample`,
`help`). Then:

- Plugin nodes offer its args as dropdowns and its results as outputs;
- the keys it writes count as set (no "read, never set" warnings) and show in the flags registry;
- its samples fill the Visuals preview values, the dialog preview and Play mode's starting memory
  (Play can't run Java: it offers a button per result).

Run it from a **Plugin** node (branches on the result) or the Action op `plugin` (no branching; also in
events and progress stages). Both are exported as
`SF_RunPlugin <class> "quest=<q>" "node=<n>" "key=value" …`.

### 6.5 Shared plugins (another mod's)

Export writes the descriptions to `data/sagaforge/plugins.json` (the game doesn't read it). Another
Saga Forge mod that lists yours in Saga › Mods gets the same help: your classes in its picker ("from
<mod>"), args, results, keys and samples, and your visuals and image sets. The plugin still runs from
your jar, so players need your mod: list it as **required**, or as optional with **Only with** on what
runs it. The keys a plugin writes belong to its mod and are shared by every mod that runs it.

### 6.6 Testing a plugin

Play mode can't run it: pick each result there to test the branches. In game, every call logs one
info line with its arguments and result; failures log one error line. Tell the user to check
`starsector.log` for `[SagaLib]` lines after trying the node.

---

## 7. SagaLib versions by feature

Export sets the dependency; this table is for explaining it to the user.

| SagaLib | Features |
|---|---|
| 1.0 | quests, stages, rewards, people, phrases, factions runtime, systems, encounters, test profiles |
| 1.1 | systems without a star, planet conditions, objects that appear / are removed, removing people, named fleets, `player-near` spawns |
| 1.2 | random branches and pools, random targets, scatter, loot and defenders, encounter pools, world events, progress events, roaming fleets, translatable dialog, test profiles' start place from the dev menu |
| 1.3 | other mods and mod conditions, versions by mods, LunaLib settings, MagicLib bounties and achievements, Nexerelin quest skip, presence, markets changing owner, `SF_FactionRep` |
| 1.4 | Fight nodes, plugins, commodity targets, VoK research, quiet ops, random ships and extra groups, encounters' own outcomes, hails, versions by a setting or the player's gender, one-name characters |
| 1.5 | visuals and image sets, option cards and card dialogs, layouts and fonts, options in pages, pictures in option tooltips, menus, Add to a number, shared plugins (option colours and the "More…" drawer are plain vanilla rules: no SagaLib) |

---

## 8. Before you hand over: the visibility checklist

Open the mod in Saga Forge (or take `smoke.mjs` screenshots) and go through every tab the mod uses:

- [ ] **Header**: the mod is the active mod; its prefix is right; Problems shows no errors.
- [ ] **Saga › Board / Timeline**: every quest is in a lane that matches the story (prerequisites,
      started quests and shared flags wired), none stranded in the last lane by accident, no red
      circle.
- [ ] **Saga › Flags registry**: no **read, never set** or **mixed types** left unexplained.
- [ ] **Saga › Test profiles**: one per part the user will test.
- [ ] **Saga › Mods**: every other mod the content touches is listed with the right use.
- [ ] **Factions**: new factions under *This mod's factions*, changes under *Changes to other
      factions* as patches holding only the change; flag and crest picked.
- [ ] **People**: every character with portrait, placement and (for quest givers) contact; **Used by**
      shows their quests.
- [ ] **Items**: every item with an icon and description; **Used by** shows the quests.
- [ ] **Quests**: every quest opens on its chart with all outputs connected, stages with journal text
      and markers, no raw lines where a field exists; Play reaches every ending.
- [ ] **Locations**: systems on the map where intended; markets with their people; objects that appear
      later drawn faded.
- [ ] **Encounters / Fleets**: each fleet with its spawn and its users (Spawned by, Used by).
- [ ] **Images**: every image the mod uses appears under its kind with **Used in** filled; illustrations
      registered; no image file outside the kinds' folders.
- [ ] **Visuals**: each visual previews correctly with its Default scenario; every key it reads is set
      somewhere.
- [ ] **Menus**: each menu opened by a node; preview right.
- [ ] **Saga › Plugins**: every class the mod runs is described.
- [ ] **Problems** after **Check mod**: errors fixed, warnings fixed or explained.
- [ ] **Export**: done with the app at least once if the mod has crops (only the app builds their
      files).

---

## 9. Pitfalls

- **Rule command lines with operators.** `SF_RunPlugin MyClass key=value` stops the game at load; write
  `"key=value"`. `SF_Layout` uses words (`more300`), not signs.
- **`$market.factionId` is never set** by the game; the owner of the place a dialog is at is
  `$faction.id`.
- **Option labels that end in a quote mark** are dropped by the game; Problems flags them.
- **More than 9 options** don't fit; use pages.
- **A trigger start without your own condition** takes over vanilla's dialog for every place: always
  name your place, person or flag.
- **New systems in an update** only appear in existing saves with **Existing saves** ticked.
- **Starting relations** apply only at a new game.
- **Settings in texts** print as `100.0`; say it in words or branch on the value.
- **A stage renamed after a release** without an alias loses players their place.
- **Market tokens in a comm link** aren't filled; Problems warns.
- **An Arrive straight after an Encounter's outcome** can fire before the fight is decided; put a Stage
  node between.
- **Video memory**: pictures larger than about 960 × 600 for a dialog cost memory for little gain;
  the Visuals page gives size advice.
