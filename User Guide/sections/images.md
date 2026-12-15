# Images

The mod's own pictures: faction flags and crests, portraits, item and quest icons, dialog
illustrations, and the sprites and textures of the mod's own station and planet types. Images are
brought in here (or from any image field) at the size vanilla uses, and picked by their picture.

## How it works

Images live in the mod's `graphics/` folders, as vanilla's do. Saga Forge doesn't keep a list of
them: what is in the folder is what the mod has. New images are only written into the mod when
you **Save**.

### The kinds

The list on the left is the kinds of image a mod uses, each with vanilla's size:

| Kind | Size | Folder | Used for |
|---|---|---|---|
| Faction flag | 410×256 | `graphics/factions` | The flag on the faction's colonies, fleets and intel page |
| Faction crest | 256×256 | `graphics/factions` | The emblem in the intel tab and dialog faction panels |
| Portrait | 128×128 | `graphics/portraits` | A person in dialog and the comm directory; a faction's portrait pool |
| Item icon | 80×80 | `graphics/icons/cargo` | An item in the cargo grid and its tooltip |
| Quest icon | 64×64 | `graphics/icons/missions` | A quest in the intel screen and the contact's mission list |
| Illustration | 480×300 | `graphics/illustrations` | The picture on the right of a dialog |
| Station / entity sprite | 160×160 | `graphics/stations` | A station or object of the mod's own entity types, on the campaign map |
| Map icon | 64×64 | `graphics/icons/map` | The small map icon of the mod's own entity type (optional) |
| Planet / star texture | 1024×512 | `graphics/planets` | The surface of the mod's own planet or star type |
| Mod icon (LunaLib menu) | 40×40 | `graphics/icons/mod` | The mod's icon in LunaLib's settings menu ([Saga › Settings](saga.md#settings)) |
| Achievement image (MagicLib) | 64×64 | `graphics/icons/achievements` | An unlocked achievement ([Saga › Achievements](saga.md#achievements)) |
| Tech icon (Vaults of Knowledge) | 320×320 | `graphics/icons/tech` | A research tech ([Saga › Research](saga.md#research)) |
| Visual image (SagaLib) | as it is | `graphics/visuals` | Pictures and layers of the mod's visuals ([Visuals](visuals.md)); a GIF becomes a sprite sheet |
| Original (not in the game) | as it is | `sagaforge/originals` | Your source pictures, kept as they are, and cut into crops (see [Originals](#originals)) |
| Crops (of originals) | read only | | Every crop of every original, in one list (see [Crops](#crops)) |

Flags and crests share one folder: a file whose name contains `crest` counts as a crest.

### The image grid

Picking a kind shows the mod's images of that kind as thumbnails, with each file's name and size.
The thumbnails come in three sizes: **S**, **M** and **L** (top right).
An image waiting for Save says so. When images aren't at vanilla's size, a note above the grid
says how many (the game shows them scaled); import them again to fix it.

![Heliopolis's portraits, in groups: Named cats and the Alpha, Beta and Gamma collars](../img/images-portraits.png)
![Heliopolis's illustrations](../img/images-illustrations.png)

**Groups** (under the kinds) sort a kind's images for you: **+ Group** makes one (rename or delete it
there), **All** and **In no group** show the rest, each with a count. Click thumbnails to select
them (**Select all shown**, **Clear**), then **Add to group…** or **Remove from group**; each
thumbnail shows its groups. The image pickers on the other tabs can show one group. Groups are only
for you: they are kept in `sagaforge/project.json` and never exported.

**Delete…** deletes the selected images. It asks first and lists where each one is used; the
files are removed (and backed up to `sagaforge/backups`) when you **Save**.

**Rename…** (in the viewer, or with one image selected) gives an image a new name. The file takes
it when you **Save**, and everything that uses the image follows: scenes, people, icons, and an
illustration's key.

### The viewer

Double-click a thumbnail (or select it and press Space) to see the picture large. **Fit** shows it
whole, **100%** at its real size (F switches between them); the background is black, grey or
checkers; ← and → step through the kind's images, Esc closes. On the right: its size, file size
and path, **Used in** (every quest, person, item or visual that shows it), and what you can do with
it:

- **Replace…**: a new picture under the same name, so every use shows the new one.
- **Point uses at…**: every use shows another of the mod's images instead.
- **Make a game image…** (originals only): imports it as a game image of another kind.
- **Rename…**, **Show in folder** and **Delete…**.

![The viewer: an illustration of Heliopolis, with where the mod uses it](../img/images-viewer.png)

Illustrations are used by a **key**, not by their path: on Export, Saga Forge registers each of
the mod's illustrations under its file name in the mod's `data/config/settings.json`
(`hel_probe_cryo` for `graphics/illustrations/hel_probe_cryo.png`), which is how vanilla's dialog
finds them. A Dialog node's illustration can have a second picture for a female player (see
[Quests › Node types](quests.md#node-types), Dialog › Visual).

**Pictures of another Saga Forge mod.** Illustration keys are global, as vanilla's are, so your mod
can use another mod's pictures (an image library mod, listed as required). The other mod must have
exported them: until then the game doesn't know the keys, and the warning names the mod and says to
export it.

### Import

**Import…** (top right) brings your own pictures into the mod. It takes single files or a whole
folder, and for each one:

- names it from its **Name** with the mod's prefix (`hel_` …) in the kind's folder (flags get
  `_flag` and crests `_crest` at the end if their names don't say so); **Saved as** shows the
  path;
- lets you crop it to the kind's shape: drag the frame to choose what to keep, drag its corner to
  resize it. An image that already has the right shape is only resized. When the part you keep is
  smaller than the kind's size, the frame turns **red** and the result says **(enlarged)**: it will
  look blurrier, so use a bigger frame or a bigger source;
- resizes it to vanilla's size and saves it as a PNG.

**Preview background** (black, grey or checkers) is only for looking: transparent parts stay
transparent in the file. A click outside the dialog doesn't close it; **Cancel** or Esc does.

![Import: an image of another shape is cropped](../img/images-import-crop.png)
![A small source: the red frame and "(enlarged)"](../img/images-import-small.png)

If a file with that name is in the mod already, it is marked **exists** and you can tick
**replace the file already in the mod** (the old one goes to `sagaforge/backups`).

### Originals

The kind **Original (not in the game)** keeps your source pictures as they are: not cropped, not
resized, in their own format (a JPG stays a JPG), only renamed with your prefix, in
`sagaforge/originals/`, which the game never loads. **+ From Originals…** in the import dialog (for
any kind) picks one of them and makes a cropped, resized copy for that kind; the original stays.
Export can put the originals into the release zip (**with the original images**, off by default; see
[Export and Release](export.md)).

![The Other Captain's originals: concept art and full-size portraits](../img/images-originals.png)

**Crops.** The pictures of the mod's [visuals](visuals.md), cards and menus don't have to be copies:
they can be **crops**, parts of an original. Double-click an original to open its crops editor:

- **+ Crop** adds a crop in the shape picked next to it (the visual formats: a banner, a square, a
  portrait …) or a free shape. Drag a crop to move it, drag a corner to resize it (its shape stays);
  the arrow keys move it one pixel (Shift: 10). A dashed line shows the room its slack and parallax
  need.
- **Detail** says how sharp the crop is in game, against the 819 × 512 file vanilla uses for a full
  picture: **green** at 1.00 and up, **yellow** down to vanilla's own illustrations (0.34), **red**
  below. A free shape has no size of its own, so the list shows where it is used instead ("Banner
  scene › left, 132 × 210, 0.17", through nested visuals and image sets), and **Stored for** is the
  width that decides how many of the original's pixels Export keeps (it follows the largest use; **own
  size** pins it).
- **Grid…** cuts a sheet into crops in one go: columns × rows (or only the first N), a border, gaps,
  and names in reading order (a deck: `h_a`, `h_2` …) or a prefix and a number. An image set's **Add
  the crops of an original** then makes a deck of them ([Visuals › Image sets](visuals.md#image-sets)).
- **Files** shows what Export builds from the crops, with the video memory each way costs: **each
  crop its own file**, the **suggested** grouping (the cheapest; made again as the crops change),
  **the whole image** (any crop can move anywhere without a rebuild), or your own. Moving a crop
  inside its file needs no rebuild.
- **Credits**: whose picture it is (**mine** or **someone else's**), the author, the source and the
  licence (see below).
- **Hints** list what to look at, such as a crop that wants more detail than the original has.

![The tax collector's original with its banner crop: detail 0.50, one file of 2 MB](../img/images-original-editor.png)

**Export builds the files** into `graphics/sagaforge/`, rebuilding only what changed. Select several
originals and **Pack estimate…** packs their files together where that saves video memory; **Build:
per image / optimized** (top) picks which one Export builds (the per-image files are always kept).
When the crops of a packed file change, it falls back to per image with a warning in Problems until
you **Re-optimize**. An original replaced by a file of another size gets a warning when every crop
still fits, an error when one doesn't.

**Someone else's images** (vanilla's, another mod's) are used where they are, never copied, not even
a part: **+ Use a game image…** adds one as an original, and its crops are drawn from the game's own
file. Import refuses a copy of someone else's image unless you tick **I have permission to use a
copy**. Export writes `IMAGE_CREDITS.csv` into the mod: every image of others it uses (in place, or
copied with permission), with its source, author and note. Your own images are left out.

### Crops

**Crops (of originals)** lists every crop of every original in one read-only list: a thumbnail, its
original, shape and coloured detail, "2 uses" or "not used yet" for a free shape. Filter it by
original; double-click one for a large view with its details (place, sharpness, the file it is built
into) and **Open in its original**, which opens the crops editor with that crop selected.

![Images › Crops: The Other Captain's crops](../img/images-crops.png)

### The image picker

Every image field on the other tabs (a faction's logo, a person's portrait, an item's icon …) has
**Choose…**. It opens a picker with the pictures of that kind: the mod's own first (marked *this
mod*), then vanilla's and those of the mods your mod lists (marked with where they come from).
Type in **Filter by name or source…** to narrow the list, pick one of your **groups**, click one to
use it, or press **Import…** to bring in a new one (it goes straight to the file dialog and then the
crop step).

![Choose…: the crest picker on Factions › Identity](../img/images-picker-crest.png)
![Choose…: the portrait picker, with Heliopolis's groups](../img/images-picker-portrait.png)

Picking another mod's image only writes its path into your mod; nothing is copied. The game finds
that picture only while the other mod is enabled too, so use vanilla's images or your own unless
your mod needs that mod anyway.

## How to set up the basics

### Import images

Make the pictures first, in any size: Saga Forge crops and resizes them.

1. Open **Images** and pick the kind on the left (for example **Portrait**).
2. **Import…**. Check the **Kind** (it says the size and folder), then **+ Files…** to pick one or
   more files, **+ A folder…** for every image in a folder, or **+ From Originals…** for your
   originals. To keep the source pictures themselves, import them first with the kind **Original
   (not in the game)**.

   ![Import images, before choosing files](../img/images-import.png)

3. For each file in the list on the left: check its **Name** (change it if you like; **Saved as**
   shows the path), and drag the crop frame if the picture has another shape. **Result** shows what
   the game will show; a red frame means it will be enlarged. **Leave this one out** drops a file.
4. **Import** (the button counts the files). The new images show in the grid as *waiting for
   Save*.
5. **Save** (Ctrl+S) copies them into the mod.
6. Optional: select them in the grid and **Add to group…**, to find them again in the pickers.

You can also import straight from a field: **Choose…** › **Import…** does the same and fills in
the field with the new image.

### Pick an image for a field

1. On the tab you are editing, find the image field (Factions › Identity › **Logo (flag)** or
   **Crest**, People › portrait, Items › **Icon**, a Dialog node's illustration, and so on).
2. **Choose…** opens the picker for that kind, with its size in the title.
3. Click the picture you want. The field shows its path and a preview.
4. Not there yet? **Import…** in the picker, pick your file, crop it, **Import**: it is used at
   once.
5. **Save**. An image from outside the mod is copied in now.

![The crest picker](../img/images-picker-crest.png)

For a portrait the People tab also has its own way to pick one (see
[People › Use your own portrait](people.md#use-your-own-portrait)).

### Cut crops from an original

1. Import the source picture with the kind **Original (not in the game)** (see
   [Import images](#import-images)), or **+ Use a game image…** for one of vanilla's.
2. Double-click it in the grid: its crops editor opens.
3. Pick a shape next to **+ Crop** (for a banner of The Other Captain's tax collector: **E Banner
   165**) and press **+ Crop**. Drag the crop over the part you want; drag a corner to resize it.
4. Look at its **detail**: green is sharp, yellow is as sharp as vanilla's illustrations, red will
   look blurry in game. A larger crop or a larger original helps.
5. **Save**. The crop can now be picked anywhere an image is: choose **crop** in front of the field
   (a visual's picture, a layer, a card, a menu page) and then the crop.
6. **Export** builds the crop's file into `graphics/sagaforge/`.
