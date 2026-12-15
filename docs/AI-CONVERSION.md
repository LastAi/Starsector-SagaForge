# Converting an existing mod into Saga Forge (a guide for an AI)

This document is written **for an AI assistant** (for example a Claude Code session) that a modder
asks to bring an existing Starsector mod into Saga Forge. A modder can read it too: it says what the
AI will do and what it can't.

The goal: after the conversion the modder opens the mod in Saga Forge and finds its quests, people,
items, locations, encounters, events, dialog, pictures and menus as **plans** they can edit, export
and play, each visible on its tab, and a **list of what stayed in code** (things Saga Forge can't
express).

**Read [AI-NEW-MOD.md](AI-NEW-MOD.md) first.** It is the companion guide for building a mod from
scratch, and this one relies on it:

- its §0 (the assumed environment and the authorities) and §1 (ground rules) apply here too;
- its §3 (**make it visible in Saga Forge**: every part a plan, wired so it shows in its tab) is the
  standard a converted mod must meet;
- its §4 (the ways to write plans, check, export and test), §5 (every Saga Forge and SagaLib feature,
  with what it does in game), §6 (plugin jars), §7 (SagaLib versions) and §8 (the checklist before
  handing over).

This guide adds what is particular to conversion: keeping what saves depend on, and mapping existing
code and data onto plans.

---

## 0. Before anything

- **The environment.** As in AI-NEW-MOD.md §0: a Starsector install, SagaLib and Saga Forge (its
  source, and the app) are in the dev environment, all read only. Stop and ask if one is missing.
- **Licence.** Only convert a mod the user made, or one whose licence or author allows it. Ask the
  user if you don't know. Never copy another author's files, text or code into the user's mod.
- **Images.** Assume the user owns the mod's images, or has every permission they need. Don't
  research, write or maintain image credits or licence notes (AI-NEW-MOD.md §1, rule 6).
- **Work on a copy.** Make a copy of the mod folder (for example `<mod>_sf`) and convert the copy.
  Never change the original, the game folder or other mods.
- **The authorities.** This guide summarizes; the exact schema is in Saga Forge's source:
  `src/shared/model.ts` (every plan type, with comments), `src/shared/serialize.ts` (which file
  holds what) and the type files next to them (`visuals.ts`, `menus.ts`, `originals.ts`,
  `plugins.ts`, `research.ts`, `nodegroups.ts`, `nexconfig.ts`), and SagaLib's `docs/FORMAT.md` (what
  the exported runtime files do in game). Read them when a field is unclear. Saga Forge's
  `docs/FORMATS.md` has the verified engine facts (how rules.csv, factions, drop groups, token
  replacement, routes, events, plugins and other mods' formats behave).
- **The target game version** is the one the mod's `mod_info.json` names. If it differs from the
  installed game, mention it; Saga Forge's migration report handles the rest.

## 1. What Saga Forge reads already, and what it doesn't

| In the mod | Saga Forge without conversion | After conversion |
|---|---|---|
| `data/world/factions/*.faction`, `factions.csv` | **Read and edited directly** (additions and overrides) | nothing to do |
| `rules.csv` rows written by hand | kept untouched, shown on the Dialog page | conversations → **quest plans** (§4.6) |
| `commodities.csv`, `special_items.csv`, `descriptions.csv` rows | kept untouched | → **items** and **descriptions** plans |
| `person_missions.csv`, `bar_events.csv`, mission Java classes | kept untouched | → **quest plans** with a contact or bar start |
| Star systems, planets, markets, people made in Java | invisible | → **locations** and **people** plans |
| Fleets spawned in Java (scripts, listeners) | invisible | → **encounters** (quest-stage, periodic, near the player, roaming) |
| Event managers / event intel in Java | invisible | → **world events** / **progress events** |
| `drop_groups.csv` | kept untouched | → **pools** (`use: "loot"`, with `addsTo` for rows added to vanilla groups) |
| Images in `graphics/` | shown on the Images tab **only in the folders of its image kinds** (AI-NEW-MOD.md §5.9) | see §4.9 |
| Illustrations registered in `data/config/settings.json` | the keys are known (the game index reads them), but they aren't the mod's own on the Images tab | → `project.json` › `illustrations` (§4.9) |
| `data/config/LunaSettings.csv` (LunaLib settings page) | hand-written rows stay outside Saga Forge's block | → **settings** (`project.json` › `settings`, §4.10) |
| `data/config/magic_achievements.csv` (MagicLib) | hand-written rows stay outside Saga Forge's block | → **achievements** (§4.10) |
| `data/config/modFiles/magicBounty_data.json` (MagicLib bounties) | listed read only under the quest list's MagicLib bounties | → **bounties** made from an encounter and a quest (§4.10), or kept |
| `data/config/exerelinFactionConfig/*.json` (Nexerelin) for the mod's own factions | **read in** on the faction's Nexerelin tab when the mod is first opened | nothing to do (keep its keys) |
| `data/campaign/aotd_tech_options.csv` (Vaults of Knowledge) | listed under Saga › Research › **Written by hand** | → **research** techs (**Edit in Saga Forge** takes a row over) |
| Custom dialog visuals, panels or screens in Java | invisible | → **visuals**, **cards**, **layouts**, **menus** where they fit (§4.11) |
| The mod's own rule commands (`BaseCommandPlugin` classes used in its `rules.csv`) and other game logic run from dialog | invisible | → a **SagaLib plugin** run by a Plugin node, where the user agrees (§4.12), else unconverted |
| Anything else in Java | invisible | **listed as unconverted** (§5) |

## 2. Saga Forge's plan files (what you write)

All under `<mod>/sagaforge/`, JSON, each with `"format": 1`. Ids are lowercase `[a-z0-9_]`, start
with the mod's **prefix** (`project.json` › `prefix`, e.g. `vgc_`), and **keep the ids the original
mod used** wherever saves or other mods may know them (see §3).

| File | Holds (type in `model.ts`) |
|---|---|
| `project.json` | `ProjectFile`: `prefix`, options, ignores, owned quest ids, release details, `illustrations` (key → path), `mods` (the other mods it has content for), `settings` (LunaLib page), `achievements` (MagicLib), `questSkip` (Nexerelin) |
| `quests/<id>.quest.json` | `QuestPlan`: a quest or conversation as a graph (`nodes`, `edges`), its `start`, `stages`, `variables`, `rewards`, `requires` |
| `people.json` | `{ "people": PersonDef[] }`: name, faction, rank, post, portrait, placement, contact, phrases |
| `phrases.json` | `{ "phrases": Phrase[] }`: mod-wide conditional texts (`$prefix_token`) |
| `items.json` | `{ "items": ItemDef[] }`: commodities and special items with their CSV columns |
| `descriptions.json` | `{ "descriptions": Descriptions }`: `"<TYPE>:<id>"` → text1..3 |
| `locations/<id>.system.json` | `StarSystemDef`: a new system (`kind: "new"`) or additions to a vanilla one (`kind: "existing"`), its `entities` (planets, stations, belts, jump points, custom entities, markets) |
| `encounters/<id>.encounter.json` | `EncounterDef`: a fleet, where and when it spawns, behaviour, flags, comm dialog, outcomes |
| `fleets.json` | `FleetPlans`: named fleet templates (exact ships and names) and fleet type names |
| `types.json` | `ModTypes`: the mod's own custom entity and planet types |
| `names.json` | `NameLists`: person name pools, ship name lists |
| `pools.json` | `{ "pools": PoolPlan[] }`: random pools (branches, encounters, loot tables) |
| `events.json` | `{ "events": EventSchedulerPlan[] }`: world event schedulers (§4.8) |
| `progress.json` | `{ "progress": ProgressEventPlan[] }`: progress events (§4.8) |
| `scatter.json` | `{ "scatter": ScatterPlan[] }`: objects placed in random places at new game |
| `factions.json` | `FactionsRuntime`: starting relations and scripted faction changes |
| `test-profiles.json` | `{ "profiles": TestProfile[] }`: dev-mode test starts (useful for §6) |
| `bounties.json` | `{ "bounties": BountyPlan[] }`: MagicLib bounties made from an encounter (and a quest) |
| `nexerelin.json` | Nexerelin configs of the mod's own factions and the player faction's new-game fleets (`nexconfig.ts`) |
| `research.json` | Vaults of Knowledge techs and the factions' research stances (`research.ts`) |
| `plugins.json` | `{ "plugins": PluginDef[] }`: descriptions of the mod's plugin classes (`plugins.ts`; §4.12) |
| `visuals.json` | `{ "visuals": VisualDef[], "imageSets": ImageSetDef[] }`: SagaLib 1.5 visuals (`visuals.ts`) |
| `menus.json` | `{ "menus": MenuDef[] }`: SagaLib 1.5 exchanges and documents (`menus.ts`) |
| `originals.json` | `{ "originals": ImageOriginal[] }`: source pictures in `sagaforge/originals/` and their crops (`originals.ts`; optional) |
| `nodegroups/<id>.group.json` | copies of the node groups the quests place (`nodegroups.ts`) |

Where each of these shows in Saga Forge, and what wires it so it does: AI-NEW-MOD.md §3.

Positions (`x`, `y` of quest nodes, Saga card positions) only matter for the editor's layout:
place nodes left to right in the order the conversation flows, about 240 apart.

## 3. Ids and saves (the most important rule)

Players' saves remember ids: quest ids and their stage ids (`$global.<quest>_step`), memory flags,
person ids, market and entity ids, faction ids, item ids, system tags. **A converted mod must keep
them**, or players lose their progress when they update.

- Use the original id as the plan id even when it doesn't start with the prefix (Check mod will
  warn about the prefix; ignore that warning with the reason "kept from before Saga Forge").
- Keep memory keys the original code sets (`$global.mymod_metBoss`) as they are: write them as
  `set` actions and conditions.
- A quest the original code ran as a Java `HubMission` keeps its mission id; its stages become
  plan stages whose `id` is the original stage enum's name in lower case, with `renamedFrom` listing
  any other name the saves may hold.
- Keep the ids other mods' data keeps outside saves too: LunaLib setting ids (LunaLib stores the
  player's values by id), MagicLib achievement ids (unlocks are kept in the game's common data),
  bounty ids (their memory key is `$<id>`), Vaults of Knowledge tech ids, and illustration keys other
  mods may use.
- Keep image paths where people or factions point at them (a portrait path is stored with a person in
  the save). Moving a file into its kind's folder changes its path: do it only for images nothing in a
  save refers to, and with the user's agreement (§4.9).
- Never invent a new id for something that already exists in players' saves.

## 4. Mapping code and data to plans

Read the mod's `src/` if it ships one. Otherwise look into the jar: `jar tf` lists the classes,
`javap -c -p` shows what a method calls (a decompiler shows it more readably, if the user has
one). The **vanilla API calls** tell you what the code builds:

### 4.1 Star systems (`SectorGeneratorPlugin`, `onNewGame`, `ModPlugin`)

| Code | Plan |
|---|---|
| `sector.createStarSystem("Name")`, `setBackgroundTextureFilename`, `getLocation().set(x, y)` | `StarSystemDef` `kind: "new"`, `name`, `hyperspace: [x, y]` |
| `system.initStar(id, type, radius, corona)` / `initNonStarCenter()` | `star` (type, radius, corona) / `starless` with `light` |
| `system.addPlanet(id, focus, name, type, angle, radius, orbitRadius, days)` | entity `kind: "planet"` with `orbit` `{ focus, angle, radius, days }` |
| `addPlanet` around a planet, `addCustomEntity` (stations, comm relays, nav buoys, sensor arrays, others), `addAsteroidBelt`, `addRingBand`, `JumpPointAPI`, a derelict ship | entity `kind`: `moon`, `station`, `commRelay`, `navBuoy`, `sensorArray`, `custom`, `asteroidBelt`, `ring`, `jumpPoint`, `derelict` |
| `planet.getMarket().addCondition(...)`, `setSurveyLevel` | entity `conditions`, `surveyed` |
| `Global.getFactory().createMarket(id, name, size)` + `addIndustry`, `addSubmarket`, `setFactionId`, `getEconomy().addMarket` | entity `market` (`MarketDef`: id, name, size, faction, conditions, industries, submarkets) |
| `getStarSystem("Corvus")` then add to it | `kind: "existing"` with the vanilla system's id as `id` |
| `autogenerateHyperspaceJumpPoints` | done by SagaLib for every new system |

### 4.2 People (`ImportantPeopleAPI`, `createPerson`, `ContactIntel`)

| Code | Plan |
|---|---|
| `createPerson()`, `setId`, `setName(new FullName(first, last, gender))`, `setFaction`, `setRankId`, `setPostId`, `setPortraitSprite`, `setVoice` | `PersonDef` |
| `market.getCommDirectory().addPerson(p)`, `market.addPerson(p)` | `placement: { at: "market", market, inCommDirectory }` |
| `ContactIntel.addPotentialContact`, contact tags | `contact` (types, importance) |
| Texts that change with conditions | `phrases` (cases with `when` conditions) |

### 4.3 Items and descriptions

- Rows of the mod's `commodities.csv` / `special_items.csv` → `ItemDef` (the editor keeps the CSV
  columns; copy the values). Descriptions rows → `descriptions.json` (`"RESOURCE:<id>"`,
  `"CUSTOM:<id>"`, `"PLANET:<id>"`, …).

### 4.4 Quests (`HubMissionWithBarEvent`, `HubMissionWithSearch`, `BaseHubMission`, `person_missions.csv`, `bar_events.csv`)

| Code | Plan |
|---|---|
| `person_missions.csv` row (person, mission class) | `start: { kind: "contact", person, … }` |
| `bar_events.csv` row | `start: { kind: "bar", … }` |
| `setStartingStage`, `setSuccessStage`, `setFailureStage`, stage enum | `stages` (id, title, journal, nextStep), `end` nodes with `outcome` |
| `addStageDescription`, `getStageDescriptionText`, `addNextStepText` | stage `journal`, `nextStep` |
| `requireSystem…`, `preferMarket…`, `pickSystem()` etc. (`HubMissionWithSearch`) | a `target` variable (`TargetDef`: `pick`, `require` / `prefer` criteria; the editor's criteria list mirrors vanilla's) |
| `setCreditReward`, `setRepFactionChangesMedium`, `addRewards` | `rewards` |
| `spawnEntity`, `spawnDerelict` | the `spawnAtTarget` action |
| `beginStageTrigger` + `triggerCreateFleet…` + `triggerSpawnFleetNear` | an **encounter** spawned at that stage (`spawn.when: "quest-stage"`, `quest`, `stage`) |
| `makeImportant(entity, flag, stage)`, arriving at it | `wait` node, `mode: "arrive"`, with the entity |
| `setTimeLimit`, days passing | `wait` node `mode: "days"` |
| `callEvent` / `callAction` in its rules | its dialog (§4.6) |

### 4.5 Fleets

| Code | Plan |
|---|---|
| `FleetFactoryV3.createFleet(new FleetParamsV3(...))` at a place, kept or respawned | `EncounterDef` with `spawn.when` `"periodic"` / `"new-game"` / `"player-near"` |
| A fleet only during a quest stage | `"quest-stage"` |
| `addVariant` lists, a named flagship captain | `fleet.size: "template"` + a `fleets.json` template |
| `addAssignment(ORBIT_AGGRESSIVE / PATROL_SYSTEM / GO_TO_LOCATION …)` | `behavior`: `ambush`, `guard`, `patrol`, `intercept-player`, `travel` |
| `RouteManager.addRoute` between markets, `BaseRouteFleetManager` | `spawn.when: "roaming"` (`at`, `to`, `days`, `max`, `stayDays`, `roundTrip`) |
| `MemFlags.MEMORY_KEY_MAKE_HOSTILE`, `…NO_REP_IMPACT`, important | `flags` |
| A comm-link greeting in rules (`OpenCommLink` with the fleet's flag) | a comm dialog quest (§4.6) |
| `EncounterManager.CREATORS` (random encounters) | an encounter **pool** (`use: "encounters"`, `points`) |
| A battle on the spot in a dialog (vanilla's salvage defenders, `SalvageDefenderInteraction`, a custom `FleetInteractionDialogPluginImpl` at a place) | a **Fight** node (`fleet`, `engageText`; outputs `won`, `left`) |
| A fleet that stops the player and talks first (an interception, `BeginFleetEncounter` + a hail) | the encounter's `hail`, a comm dialog ending in the **Fleet response** node group |
| Code run when a fleet is beaten or leaves (a `FleetEventListener`) | the encounter's `onDefeated` / `onAvoided` actions, or the quest's Encounter node outputs |
| Fleet size or rewards scaled by a difficulty option | a setting (§4.10) in `fleet.sizeScale` / a reward's `creditsScale` |

### 4.6 Dialog (rules.csv): "adopt hand-written dialog" (PLAN §11.6)

Each conversation becomes one `QuestPlan` (`kind: "dialog"` if it has no stages, else `"quest"`):

- The first rule's `trigger` and `conditions` → the `start` (`kind: "trigger"` for any trigger, or
  `"option"` for an option added to a place's menu on `PopulateOptions`).
- Each rule that shows text and options → a `dialog` node: `text` (paragraphs as in the CSV; `OR`
  variants stay), `options` (`id`, `text`, `tooltip`, conditions on their own small rule),
  `highlights` (from `SetTextHighlights`), displays (`AddText`, `ShowImageVisual`…).
- An option's follow-up rule (`$option == <id>`) → an edge from that option to the next node.
- Several follow-ups chosen by conditions → a `branch` node (cases with conditions).
- Script lines → an `action` node with the matching ops (`set`, `unset`, `add`, `credits`, `rep`,
  `item`, `spawn`, `startQuest`, …). A `line` op (any rules.csv script command) is the last resort:
  the editor can't follow it (keys it sets count as unset, the Board draws no link), so use it only
  for a command no op or field covers, and list each one in the report. The mod's own rule commands:
  §4.12.
- Vanilla's presentation commands → the Dialog node's own fields: `ShowPersonVisual` / `ShowImageVisual`
  → `visual`; `SetOptionColor` → an option's `color`; `SetTooltip` → `tooltip`;
  `SetStoryOption` → `story`; `SetShortcut` → `shortcut`; `SetEnabled false` → `disabledIf`;
  `PaginatedOptions` → `pages`; `AddSelector` → `selectors`; `SetPromptText` → `prompt`; `AddText`
  between paragraphs → the text's paragraphs and `displays`.
- `FireBest X` / `FireAll X` to another trigger → a `link` node (`mode: "trigger"`).
- `ShowDefaultVisual`, `EndConversation`, back to the place's menu → `link` nodes (`mode: "menu"`).
- Keep the original **rule ids out**: Saga Forge writes its own owned blocks. After converting a
  conversation, **delete its hand-written rows** from the copy's `rules.csv` (otherwise both run).
  Keep rows you didn't convert.

### 4.7 Loot and random content

- `drop_groups.csv` rows of the mod's own groups → `PoolPlan` `use: "loot"`; rows that add to a
  vanilla group → the same with `addsTo: "<vanilla group>"`.
- `addDropRandom` / `addDropValue` on a salvage entity → the entity's `loot`;
  `Misc.setDefenderOverride` → `defenders`.
- Objects placed in random systems at new game → `scatter.json`.

### 4.8 Events

| Code | Plan |
|---|---|
| A `BaseEventManager` subclass making intel now and then (bounties, raids, news) | an **event scheduler** (`events.json`): min/max running, interval, events with weight, conditions, duration, news item, start/end actions |
| A one-off news intel (`BaseIntelPlugin` / `FleetLogIntel` with a title and text) | a world event's `news` |
| A `BaseEventIntel` subclass (progress bar, stages, factors) | a **progress event** (`progress.json`): stages with actions or random outcomes, monthly factors with conditions; one-time factors → "Add progress" actions where the code called `addFactor` |
| Code that changes a faction's relations over time | `factions.json` scripted changes |

### 4.9 Images

The goal is that the Images tab shows every picture the mod uses, with where it is used
(AI-NEW-MOD.md §3 and §5.9). Assume the user owns the images or may use them; don't write credits.

- Images already in a kind's folder (`graphics/portraits`, `graphics/icons/cargo`,
  `graphics/illustrations`, …) need nothing: the Images tab lists them.
- **Illustrations** the mod registers by hand in `data/config/settings.json` (`graphics` ›
  `illustrations`): add each key to `project.json` › `illustrations` (key → path) so they are the mod's
  own in the editor and Export keeps registering them. Export merges by key, so the hand-written entries
  may stay or go; remove them only once Export writes them.
- Images in other folders: the Images tab doesn't list them. Moving one into its kind's folder changes
  its path (§3): do it only where nothing in a save refers to the old path, update every reference in the
  plans, and ask the user first. Otherwise leave it, and list it in the report.
- Pictures for converted visuals or menus can go in `graphics/visuals`, or be originals with crops in
  `sagaforge/originals.json`; that choice is the user's and yours.

### 4.10 Other mods and frameworks

| In the mod | Plan |
|---|---|
| `mod_info.json` dependencies | `project.json` › `mods` with `use: "required"` (and `minVersion`) |
| Code that checks whether another mod is enabled (`Global.getSettings().getModManager().isModEnabled(…)`) and adds content only then | that mod as `use: "optional"`, and **Only with / Only without** (`mods`) on the content (AI-NEW-MOD.md §5.12) |
| Content that differs with another mod installed (a person elsewhere, another name) | `versions` on the item (build them in the app's Versions strip when you can) |
| `data/config/LunaSettings.csv` rows | `project.json` › `settings` (same `fieldID`s as ids); code reading `LunaSettings.get…` for content becomes conditions on `$global.<id>` |
| `data/config/magic_achievements.csv` rows unlocked from code | `project.json` › `achievements` (same ids), unlocked by an End node's `achievement` or the Action `achievement` |
| MagicLib bounties in `magicBounty_data.json` | `bounties.json` made from an encounter (and a quest), same ids; or keep them hand-written (they stay listed read only) |
| Nexerelin `questSkip.json` chains | `project.json` › `questSkip` |
| Vaults of Knowledge techs | `research.json` (or **Edit in Saga Forge** on each hand-written row) |

When a framework is used, list that mod in `project.json` › `mods` (optional unless the mod can't run
without it): the Saga sub-tabs Achievements (MagicLib), Quest skip (Nexerelin) and Research (Vaults of
Knowledge), and the Factions › Nexerelin and Research tabs, only show then.

### 4.11 Presentation

Custom dialog pictures and screens made in Java can often become SagaLib 1.5 features, which then
show on the Visuals and Menus tabs:

| Code | Plan |
|---|---|
| A custom picture in the dialog's visual panel (layered, animated, a value drawn from memory) | a **visual** (`visuals.json`), shown by a Dialog node's `visual: {kind: "visual"}` |
| A shop or trade screen in a custom panel | an **exchange** menu (`menus.json`), opened by an Open menu node |
| A readable log, letter or datapad in a custom panel | a **document** menu with pages, gifts and read steps |
| Options drawn as pictures | the Dialog node's `cards` |
| Resizing or re-fonting the dialog's text panel | the Dialog node's `layout` |

What doesn't fit (combat UI, campaign overlays, custom intel screens) stays unconverted.

### 4.12 Game logic run from dialog: plugins

The mod's own rule commands (`BaseCommandPlugin` subclasses called from its `rules.csv`) and other
logic a conversation runs are invisible to Saga Forge. Two options; ask the user which:

- **Keep them** as they are: the converted dialog calls them through `line` ops or Extra script lines.
  It works, but Problems, the flags registry and Play mode can't follow them. List them in §5.
- **Wrap them as SagaLib plugins** (AI-NEW-MOD.md §6): a class that implements
  `lastai.sagalib.api.SagaPlugin` and does what the command did, in a jar `mod_info.json` lists, run
  by a **Plugin** node (branching on its result) or the Action op `plugin`, and **described** in
  `plugins.json` (its args, results and the memory keys it writes). Then the editor offers it in the
  node, counts its keys as set and Play mode can stand in for it. The old command class can stay in
  the jar for rows you didn't convert.

## 5. What stays in code: the "unconverted" list

Convert a script when its **effect** can be expressed in plans (a system, a person, a quest step,
a fleet, an event, a visual, a menu). When it can't (custom combat or ship code, hullmods, UI panels
that aren't dialog pictures or menus, abilities, industries' effects, economy changes, AI, anything
reading or writing data Saga Forge has no form for), **leave it in the copy unchanged** and list it.
Logic a conversation runs may instead become a described plugin (§4.12); list those too, as "kept as
a plugin".

Write `sagaforge/UNCONVERTED.md` in the copy (Saga Forge ignores it; releases leave the folder out):

```markdown
# Not converted (stays in code)

| Class or file | What it does | Why it can't be expressed | Still needed? |
|---|---|---|---|
| data.scripts.MyIndustry | +2 stability per AI core installed | industry effects have no Saga Forge form | yes: keep the jar |
| data/hullmods/... | ... | ... | ... |
```

Then tell the user, in plain words: what was converted, what is in this list, and whether the mod
still needs its jar (it does as long as any row says "yes").

## 6. Checking the result

The ways to check, export and confirm are those of AI-NEW-MOD.md §4.4 to §4.7 (the app, or Saga
Forge's own functions from a script); here is what a conversion adds.

1. Open the copy in Saga Forge (it becomes the active mod). Fix every **error** in Problems; read
   the warnings (each says what goes wrong in game). Use **Check mod** to compare with the game and
   every installed mod.
2. Use **Play** on each quest: the conversation should read and branch as the original did.
3. **Export** (it writes rules.csv blocks and SagaLib's JSON into the copy; hand-written rows stay).
   The copy now needs **SagaLib**; Export adds the dependency. If the converted visuals or menus use
   crops, run Export in the app once (only the app builds their files).
4. Go through the **visibility checklist** (AI-NEW-MOD.md §8) tab by tab, for example with
   `scripts/smoke.mjs` screenshots: every converted piece shows on its tab with its uses, no flag the
   converted dialog sets is "read, never set" unless a kept command sets it (say so in the report),
   and every plugin class is described.
5. Add **test profiles** (Saga › Test profiles) that start at each converted quest's stages and
   at the converted places (`startAt`), so the user can jump there with Ctrl+F9 in dev mode.
6. Give the user an in-game checklist in plain words: for each converted piece, where to go and
   what they should see, compared with the original (the original and the copy must not be enabled
   together: they share ids).
7. Save compatibility: load a save made with the original mod into the copy. Quest stages, people
   and places should carry on. Saga Forge's save warnings (Problems › Save warnings) list ids that
   changed.

## 7. Report to the user

End with a short summary: the plan files written (by kind and count) and the tab each shows on, the
rows removed from the copy's rules.csv and other hand-written files, the `line` ops and Extra script
lines left in the plans (and why), the commands kept or wrapped as plugins (and how to rebuild the
jar), images left outside the kinds' folders, the unconverted list, what to test in game (the
checklist), and any id or path that had to change (with why). Ask before anything that would change
the original mod.
