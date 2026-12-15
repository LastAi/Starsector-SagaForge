# Visuals

The mod's own pictures for dialog: a banner across the top, a portrait beside the text, a scene in
layers that moves with the mouse, a gauge or a clock that shows a value from memory. Dialog nodes
show them, and so can cards and menus. Visuals need **SagaLib 1.5** in game.

## How it works

The page has three columns: **the lists** on the left (visuals, then image sets), **the preview** in
the middle, and **the inspector** on the right, which shows whatever is selected: the visual itself or
one of its layers.

![The Other Captain's warrant banner: five layers, the preview and its preview values](../img/visuals-page.png)

Export writes the visuals to `data/sagaforge/visuals/<mod>_visuals.json` (with a row in SagaLib's
`content.csv`); the crops they show are built into `graphics/sagaforge/` (see
[Images › Originals](images.md#originals)). A Dialog node shows a visual with **Visual** › **A visual
(SagaLib, Visuals page)**, which exports as `SF_Visual <id>` (see
[Show a visual in a dialog](#show-a-visual-in-a-dialog)). The preview draws what the game draws:
the game's own fonts, layers, animation, parallax and the changes and reactions as memory changes.

### The visual list

**+ New…** asks for a name (the id is made from it with your prefix) and a format; **+ Copy…**
copies the selected visual. A visual can be marked **Inactive** (kept, not exported), like quests
and people. **Used by** (in the inspector) lists the dialog nodes and the other visuals that show
it; above it, size advice for its pictures (video memory, the file size each format wants).

![New visual](../img/visuals-new.png)

A visual with no layer selected shows its own settings in the inspector:

- **Format**: where it goes in the dialog and its shape. **A Standard** 480 × 300 (the game's
  illustration), **B Square** 300 × 300, **C Portrait** 2:3 or 5:8, **E Banner** 248 or 165 high
  across the top (the text moves down under it; **Banner 300** leaves little room for text), **F
  Column** (the picture column's whole height), **G Strip** (in the text), or **N Free (inside
  visuals)**: no place of its own, only shown inside another visual, with a **Size**. **Own size**
  gives a visual a size of its own instead of the format's.
- For pictures beside the text: **Align** and **widen the text**; for banners: where **the text under
  it** goes; **Clear text** clears the dialog's text before the visual shows.
- **Frame**: rounded corners, a soft edge, a border (its colour), the memory tint; how the picture
  **fits** its frame.
- **Background**: what fills the frame: an illustration (vanilla's, another mod's or the mod's), one
  of the mod's images, a **crop** of an original, a person's portrait (`person:`), an item's icon
  (`item:`) or a ship (`ship:`). **Import…** brings in a new picture, crops it to the frame and
  advises a size.
- **Parallax** (how far it moves with the mouse) and **depth of field** with follow points (the focus
  moves as the mouse does); an **animation**: pulse, pan, slideshow, or a sprite sheet made **From a
  GIF…** (the layout with the least texture memory, at the GIF's speed).

![Heliopolis's one visual: Tyger's memory, a soft, tinted frame](../img/visuals-simple.png)

### Layers

The layers list runs back to front: the top of the list is drawn first, the bottom on top. Each layer
has a type icon and its depth; drag one to reorder, and the eye hides it in the preview only. **Order
by depth** sorts them, **Fit to the frame** sizes a full-frame layer by its parallax, and **Check
edges** finds a background-removal fringe on a transparent picture and cleans it (also done on
import). A ✂ marks a layer that reaches past the visual's edge where it rests: the game cuts that part
off (a warning, not an error: a card half off the table is fine).

The add buttons make the layer types:

| Button | Layer | What it shows |
|---|---|---|
| **+ Image…** | image | A picture (imported and checked here), a crop, or an image set's picture picked by memory |
| **+ Empty** | image | An image layer with nothing picked yet |
| **+ Text** | text | Text in the game's own fonts; `{$global.key}` shows a memory value, `{$global.key:credits}` formats it (number, credits, int, percent, upper, lower) |
| **+ Visual** | visual | Another (free) visual inside this one, with **args** it reads as `$arg.<name>` |
| **+ Bar** | bar | A gauge filled by a value of a max: shape, direction, fill and empty colours or images |
| **+ Icons** | icons | A row of icons filled by a value (hearts, stars): max = how many |
| **+ Hand** | hand | A clock's or gauge's hand, turned by a value (see [Clocks and dials](#clocks-and-dials)) |

**In the preview:** click a layer to select it (on nothing: the visual). Drag to move it: it snaps its
edges and middle to the frame's (Alt: no snapping). The corners resize it (its shape stays; Shift:
free; a text layer: its width) and the round handle turns it (near 45° it snaps; Shift: 15° steps).
The scene holds still while you drag, and one drag is one undo step.

**The inspector for a layer** shows its own settings first (an image layer's image and animation; a
text's text, font, size, bold, align, colour, shadow, outline and who draws it; a visual's args; a
gauge's value, max, shape, colours and images), then **Place** (position, anchor, size, rotation,
flips) and **Look** (opacity, blend, tint, border), then for every layer:

- **Shows when**: conditions on memory (a key is set / not set, or `== != < > <= >=` a value).
- **Changes**: how the layer changes when what it shows does: fade, flip, slide or none, over some
  seconds, after a delay (a number, a key or an arg).
- **Reactions**: a one-off effect when a key changes (or when the visual appears): shake, flash, bump,
  pop or enter. A **pop** layer only shows while it pops (a "+1" that floats up and fades).

Key fields suggest the keys the mod's visuals read and its scenarios set. Anything unusual can still
be typed in **The layer as JSON**, folded at the bottom.

![The warrant's text layer: the warrant amount from memory, in the game's Orbitron font](../img/visuals-text.png)
![A visual inside a visual: the dial, its arg "amount" pointed at the warrant](../img/visuals-layer.png)

### Preview values

Under the preview, **Preview values** lists every memory key (and arg) the visual reads, with where,
and an input for each. Empty is unset, as in game before anything sets it. Sets of values are saved
as **scenarios** on the visual, for the editor only (never exported):

- **Default** comes first on every visual and can't be renamed or deleted. It is what the preview
  shows while you place layers. When a visual starts reading a key (you put the dial inside the
  banner and point its arg at `$global.toc_warrant`), its Default gets the value the inner visual's
  Default has, else a plugin's sample (see [Saga › Plugins](saga.md#plugins)), else a guess. Keys it
  read before are left alone.
- **+ Scenario** saves the values under a name; pick one in the list to see it. Switching scenario
  plays the changes and reactions as the game would.
- **Fill samples** fills the empty ones from the described plugins' samples.

**Try SF_Layer and SF_Focus** (folded under the preview) plays the dialog's layer swaps and focus moves
on it.

![The warrant in the scenario "Jane, nearly maxed out": the hand turns, Jane's face on the poster](../img/visuals-scenario.png)

### Clocks and dials

An image layer (or a **hand** layer) can turn and grow from memory. Its **Turn and pivot** section:

- **Pivot**: click the point it turns and grows around on its picture (**own pivot**); that point
  sits at the layer's position. Off: it turns around its middle.
- **Turn** and **Grow** from memory (a number, a key or a text with `{$key}`), gliding over **Glide**
  seconds the short way, clockwise, counter-clockwise or exact (whole turns, for a minute hand).
- A **hand** turns by **value of max** on a dial: **start** (degrees clockwise from 12 o'clock at
  value 0), **sweep** (360 for a clock, less for a gauge's needle) and which way the picture points as
  drawn.
- **Pick the face…**, then three clicks on the preview (the centre, 12 and 3 o'clock): the layer lies
  on a face seen at an angle, so the hand follows its ellipse and is foreshortened with it.

A posed layer is moved in the preview and sized in the form; its outline turns with it and shows the
pivot.

![The warrant dial: a free visual, its hand turned by the arg "amount" over 240°](../img/visuals-dial.png)

### Image sets

An image set is a named group of pictures; a layer shows one of them with `set:<set>/<key>`, the key
usually from memory: `set:toc_wanted/{$global.toc_poster}` shows John's or Jane's face, whichever the
quest set. A deck of cards is an image set too. Its editor (pick it under **Image sets**) has one row
per picture (the key, a thumbnail, the picture), a filter, **+ image**, **Add the crops of an
original** (a sheet cut with **Grid…** becomes a deck at once), the keys visuals name that the set
lacks, and **Used by**.

![The Other Captain's image set "Wanted posters": two crops](../img/visuals-sets.png)

### Other mods' visuals

A mod you list in [Saga › Mods](saga.md#mods) may share its visuals and image sets (it exports them, as
every Saga Forge mod does). You can put them inside your own visuals (a nested visual, or `set:`
pictures): they are referenced from that mod's folder and never copied, and `IMAGE_CREDITS.csv` lists
them as referenced. A visual made with an optional mod's parts is exported with its condition, so
SagaLib skips it quietly when that mod is off.

## How to set up the basics

### Make a banner

1. **Visuals** › **+ New…**: a name (The warrant) and the format **E Banner 165 (990 × 165)**.
   **Create**.
2. In the inspector, **Background** › **Image**: pick **crop** and one of your crops (see
   [Images › Cut crops from an original](images.md#cut-crops-from-an-original)), or **Illustration…**,
   **Image…** or **Import…**.
3. Pick a **Frame** (a border) if you like.
4. **Save**. Show it from a Dialog node (see [Show a visual in a dialog](#show-a-visual-in-a-dialog)).

### Add a layer that shows a value

1. Select the visual, then **+ Text**. Type the text with a key in braces: `WARRANT
   {$global.toc_warrant:int}`.
2. Pick a **Font** and size; drag the layer into place in the preview.
3. Under the preview, **Preview values**: give `$global.toc_warrant` a value (150) to see it.
4. Optional: **+ Scenario** with another value (450), to see the change play when you switch.
5. Something in the mod must set the key: an Action node's **Set** or **Add to a number** (see
   [Quests › Add to a number](quests.md#add-to-a-number)), or a plugin. Problems warns about a key a
   visual reads that nothing sets.

### Make a gauge or a clock

1. **+ New…** with the format **N Free (inside visuals)**, and give it a **Size** (120 × 120).
2. **Background**: the dial's face.
3. **+ Hand**, and pick the hand's picture. In **Pivot**, click its round end (**own pivot**), then
   drag the layer so the pivot sits on the face's centre.
4. **Value**: what it shows, here an arg: `$arg.amount`, **of** the max (500). **Dial**: start and
   sweep (240 and 240 for a gauge from 8 to 4 o'clock; 0 and 360 for a clock).
5. Open the visual that shows it, **+ Visual**, pick the dial, and point its arg **amount** at a key
   (`$global.toc_warrant`).

### Show a visual in a dialog

1. In **Quests**, select a Dialog node.
2. **Visual** › **A visual (SagaLib, Visuals page)**, then pick the visual. The dialog preview draws
   it.
3. In later nodes, **Displays** can swap a layer (**Swap a layer of a visual**, `SF_Layer`), move its
   focus (**Move the focus of a visual**, `SF_Focus`) or put a visual in the text (**Visual in the
   text**, `SF_Show visual`).
4. **Save** and **Export**. The mod now needs SagaLib 1.5; Export adds it to `mod_info.json`.

![The Revenue Office's counter shows the warrant banner; the dialog preview draws it live](../img/quests-node-visual.png)

When the conversation hands the dialog back (to the market's menu, the bar …), the export puts the
place's own picture and layout back.
