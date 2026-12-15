# Menus

The mod's special menus: full-screen panels SagaLib opens over the dialog. An **exchange** trades
offers for a currency (a shop, an auction, a black market); a **document** shows pages (a log, a
letter, a datapad). A quest opens one with the **Open menu** node. Menus need **SagaLib 1.5** in
game.

## How it works

The list on the left has the mod's menus (**+ Exchange**, **+ Document**), the form in the middle,
and on the right a **preview** drawn as SagaLib lays the menu out: the picture and text at 36 % of
the width, the offers with their icons, prices, stock and the reasons on their buttons; for a
document, the picture at 42 % and Previous / Next. **Try it** takes offers with a wallet of its own,
so you can see how the buttons change (without it, they show what a first visit with an empty wallet
shows).

Export writes each menu to `data/sagaforge/menus/<id>.json` with a row in SagaLib's `content.csv`. A
menu marked **Inactive** isn't exported (an Open menu node that uses it is an error). Menu pictures
count as image uses (crop sizes, "where used" on the Images page).

Every menu has a **Title** (it takes `$tokens`), an optional **Size** in game pixels (SagaLib's
default is 1000 × 650; the smallest screen the game runs on fits about 1200 × 700) and **Notes** for
you. **Opened by** lists the Open menu nodes that use it.

### Exchanges

![The Revenue Service's auction of seized goods (The Other Captain), and its preview](../img/menus-exchange.png)

- **Text** and **Picture**: shown left of the offers. The picture can be an image, a crop, a portrait,
  an item's icon, or one of the mod's [visuals](visuals.md) (it keeps its frame, layers and
  animation).
- **Currency** › **Paid in**: the player's **credits**, an **item** (commodity or special item), or the
  mod's own **number in memory** (a `$global` key and its name, such as scrip or favours).
- **Offers** (**+ Offer**): each has a name, a text, an icon (none: the first item's icon), a
  **price**, items it **also costs**, and what it gives: items, **blueprints** (a ship, a weapon or a
  fighter wing), ships, or currency (a "redeem" offer: hand in an item, get credits). **Stock** is how
  often it can be taken per playthrough (empty: no limit); a blueprint with a stock of 1 is a
  one-time sale.

### Documents

![The Revenue Service's file on the player: three pages, a gift on the last one](../img/menus-document.png)

- **Pages** (**+ Page**), in order: a **title**, a **picture** (left of the text) and the **text**
  (a blank line starts a paragraph; long text scrolls). **Show** turns the preview to that page.
- **+ Gives something**: blueprints, items, ships or credits, once per playthrough, with a button on
  the page (its words before and after: "Claim the overpayment", "Overpayment claimed"), or given when
  the page is first read.
- **+ When first read…**: steps SagaLib runs the first time the page shows, while the menu is open:
  start a quest, set a flag, place an object, change reputation, the steps
  [world events](saga.md#events) use. A pirate captain's log can hold a ship schematic on one page and
  the treasure's coordinates on another.
- **Id**: names the page in its memory keys (`$global.sagaforge_menu_<menu>_<page>_read`,
  `…_gift`) and in translations. It is needed once a page gives something or runs steps; don't
  change it after a release.

### Button texts

**Button texts** (folded under the form) lists the menu's own words: Close, Previous / Next, "Page
{page} of {pages}", the balance line, the offer lines and the reasons on the buttons ("Not enough
{currency}", "Sold out" …). Change any of them for this menu; a `{placeholder}` must stay in. They
are translated like the mod's other texts (see [Translation mods](translation.md)).

### The Open menu node

On a quest's chart, **Open menu** opens one of the mod's menus over the dialog (`SF_Menu <menu>
<quest>_<node>_closed`). It has two outputs:

- **Took an offer**: the menu closed after the player took at least one offer (or a page's gift)
  this visit;
- **Closed**: the menu closed without.

Connect only **Closed** to go on either way; connect neither and the dialog keeps the options it had.
**+ New** on the node makes a menu from it. **Conditions for what follows** (on the Menus page)
offers ready-made conditions: the visit, each offer taken, sold out, the currency.

![An Open menu node: the auction, with Took an offer and Closed](../img/quests-node-menu.png)

**Play** opens the menu over the dialog. Offers are taken through Play's credits, cargo and memory
(**Step back** undoes them), and closing it goes on along the node's outputs.

![Play: the auction opened over the Revenue Office's dialog](../img/quests-play-menu.png)

### Checks

Problems checks menus for: ids, items and ships the game doesn't know; bad quantities; a memory
currency without a `$global` key or a name; an offer that gives nothing or gains less than it costs;
a button text that lost a `{placeholder}`; sizes too big for small screens; empty pages; a menu
nothing opens (info); and, with **Check mod**, missing picture files.

## How to set up the basics

### Make a shop

1. **Menus** › **+ Exchange**. Give it a **Title** (Revenue Service: auction of seized goods; the id
   is made from it with your prefix) and **Create**. Then write its **Text**.

   ![New exchange](../img/menus-new.png)

2. **Picture**: an illustration, a crop or a visual.
3. **Currency** › **Paid in**: credits (or an item, or a number in memory).
4. **+ Offer** for each thing on sale: its name, **Price**, **Stock** (empty: no limit) and what it
   **gives** (open the offer with its name to set items, blueprints, ships and an icon).
5. Check the preview; tick **Try it** to buy something.
6. Open it from a quest (see [Open a menu from a dialog](#open-a-menu-from-a-dialog)), then **Save**.

### Make a log the player can read

1. **Menus** › **+ Document**, a **Title**, **Create**.
2. **+ Page** for each page: a title, a picture and the text.
3. On a page that holds something: **+ Gives something** (credits, a blueprint …) and the button's
   words. For a page that changes the world: **+ When first read…** and its steps (set
   `$global.toc_read_file`).
4. Give those pages an **Id**.
5. Open it from a quest, then **Save**.

### Open a menu from a dialog

1. On the quest's chart, add an **Open menu** node (**+ Node**), and pick the menu (or **+ New** to make
   one).
2. Connect a Dialog option to it.
3. Connect **Took an offer** and **Closed** to what follows (a thank-you line, back to the hub), or
   neither to keep the dialog's options.
4. Press **Play** to try it: the menu opens over the dialog.
5. **Save** and **Export**. Export adds SagaLib 1.5 to `mod_info.json`.
