# Designing for card diagrams

Read this before designing an **MDX component, an edit mode, or a card kind that may be drawn in a viewport of a card diagram**: a component held by a card (`card-comp`), a node holding others, a card opened from a holder (the entries of a timetable), and the apps drawing the same framework (zatelier-drawboard, db-migration-tool). Almost every component of a package ends up in one of these, so in practice: read it before designing any component that is edited.

It states what good design is here, why, which shared part gives it, and, for each point, **a counter-example**. The counter-examples are real: they are the first oa cards (the Zoom meeting cards, `package/oa/comp-mdx/oa-card/`), built by an agent (Claude) in 2026-11 and rejected by the user. They are kept so the same mistakes are not made again. The positive reference is the cards of cloud-dev-vis (`TableCard`, `CardCell`, `CardToolbar` in `package/cloud-dev-vis/comp-mdx/card-diagram/`), which were designed for the canvas from the start.

The rules of editing everywhere still apply and come first: [Editability](./doc_page_impl_edit.md#editability-everything-a-reader-sees-is-edited-where-it-stands), the [no-jitter rule](./doc_page_impl_edit.md#in-place-editing-and-the-no-jitter-rule), [Typography](../AGENTS.md#typography), [Reuse before building](../AGENTS.md#reuse-before-building-the-shared-parts-of-the-page). This document is about what a canvas adds to them.

> **Before anything else: a diagram is a diagram, and what is put into it is a lightweight delegate.** A component or a card on a canvas shows what it stands for and passes on what the reader does to it. The application-specific logic behind it (where its data is kept, how a file is stored or sent, what an action does, what a reader may do, what others change) stays with whoever holds it, in the application, never in the card and never in the framework.
>
> The media components are the model to follow: Image, ImageGrid, FileDownload and FileGrid never write their files or their data. They ask their holder (`fileCreateRequest`, `dataReplaceRequest`) and are given addresses by their host (`assetUrlGet`), so a block of a document and a card of a diagram can both hold them.
>
> Consider this actively when a component stands for something an application keeps and acts on. It is not enforced everywhere: the scenario decides how far to take it. The principle: [card-diagram-usage.md](../package/cloud-dev-vis/doc/card-diagram-usage.md#read-this-first-a-diagram-is-a-diagram-and-what-is-put-in-it-is-a-delegate).

## What is different on a canvas

A component designed for a page of text meets these on a canvas, and each one breaks something that worked in a document:

| On a canvas | What it breaks |
| --- | --- |
| **A drag on a card moves the card.** | Selecting words in a field, dragging a slider, drawing a range. |
| **A card's box cuts what is beyond it** (the body of a card holding a component has `overflow: hidden`). | A toolbar or a popover positioned outside the card with CSS: it is cut, and the canvas under it takes the click. |
| **The canvas is zoomed.** The card's text is small (0.64rem) and shrinks further when zoomed out. | Controls sized like the content: unreadable when zoomed out, huge relative to the card when zoomed in. |
| **Many cards are seen at once, close to each other.** | Controls drawn on every card at once; anything floating above or below a card lands on its neighbour. |
| **A canvas inside a card.** React Flow reads the handles of a node from everything inside it. | A diagram drawn live in a card would give the card the handles of its own cards: a component drawing a canvas of React Flow declares `meta.isFlowCanvas` and is held as a tile, its canvas in a dialog. |
| **Several hosts draw the same component**: a block of a document (a session, a bar with Save), a card of a diagram (in place, written at once), a card in a popover of a holder, an app with no document store. | Something that works in the host it was tried in and not in another. |

## Principles

### 1. A drag means one thing at each place

On the words of a value being typed, a drag **selects words**; on a control (a button, a picker), it does nothing; anywhere else on the card, it **moves the card**. React Flow reads this from the classes `nodrag nopan` on the element under the pointer: put them on every field while it is open, on every popover and toolbar of the card, and on every control.

*Reference:* `TableCard` read marks every row `nodrag nopan`, so a drag in a row selects its text while a drag on the title line pans the canvas; edited, every cell is a control marked `nodrag nopan` (`CardCell`).

> **Counter-example.** The first Zoom card's fields had no `nodrag`: selecting the words of a field being typed moved the whole card across the canvas. Text could not be selected at all.

### 2. A structured value is chosen, not typed

A value with a structure (a time, a date, a range, a choice, a number with a unit, a reference to something) is **chosen with a control made for it**: a calendar, the times of a day in steps, the lengths most often used, the parts of a day, a menu of the choices. A wrong value is then impossible by construction, rather than typed and reported. Typing may be offered as a shortcut **beside** the control, never as the only way.

*Parts:* `DateView` (calendar: one day, a range, several days) and `SegmentedControl` of react-comp-misc, `ValueMenu` of cloud-dev-vis (a searchable menu of values), chips for a few choices. *Reference:* `CardCell` draws an enum as a `ValueMenu`; the oa time picker (`package/oa/comp-mdx/time/OaTimePicker.jsx`).

> **Counter-example.** The first oa cards took a time as free text with a clever parser (`fri 14`, `1125 1000 1045`, no colon, no tilde). The user had to know the grammar; a typed weekday that did not match the date was refused with an error message; a text that could not be read was answered with "Read as no time: the value goes" — the value was dropped. The week of a timetable was typed as a date as well. A parser is no substitute for a picker: the user called it a poor design, and it was.

### 3. Every entry is a thing of its own

A list of values (people, tags, steps) is drawn as **one item per entry** (a chip, a row), and each entry is changed, inserted beside and removed **on itself**. A list is never one text with separators to type.

*Reference:* the rows of a `TableCard`: a focused row has its `CardToolbar` (a grip, insert before / after, move, remove).

> **Counter-example.** People were typed as one text, `Sato, Tanaka`, kept as a list behind the scenes. Removing one person meant retyping the line; inserting one in the middle had no control at all.

### 4. Removing is seen where the value is

What removes a value is **in the group of the value while it is open** (a Delete button beside it), not only in a right-click menu. The right-click menu is a second way, for those who know it.

> **Counter-example.** A value of the first Zoom card could be removed only by emptying it or from its right-click menu. The user looked for a way to remove an entry and found none.

### 5. What floats never covers the words of the card

Everything that exists only for editing floats, so nothing moves (the no-jitter rule). But floating **over the card's own words** hides what the author is working on. Place it outside:

| What floats | Where |
| --- | --- |
| The group of one value open (Delete, insert before / after) | **outside the card, at its left edge, level with the value**: `AnchoredPopover` with `placement="beside"` and `besideRef` the card |
| What is for the card as a whole (its `+` adding a value) | **in the row over the card's top edge** that the card holding the component gives (`DocEditBlockFloatContext`: after the card's own group, on one line, so the two never overlap); where no host gives one, over the card's top edge at its right end (`placement="over-end"`); in a block of a document, in the bar of the block (`EditFloatingPanel` `head`) |
| A picker, a field of a value with no place of its own (a link behind Join) | under the thing it belongs to, in the top layer (`AnchoredPopover`) |
| A menu | where it was opened; it may cover the card while open (it is gone after one choice) |

*Reference:* the group of a card holding a component (`.doc-card-comp-over`: the component chooser and the edit modes over the card's top edge, at the size of the screen).

> **Counter-example.** The first oa card put its `+` in its bottom-right corner, over the card: at the size of the screen on a zoomed-out canvas it covered "1 h" of one card and Join of another. The group of a value open was then put over the end of the value, where it covered the line above it. Then it was put outside the card with CSS, where the card's box cut it and the canvas under it took every click.

### 6. A frame is drawn inside the box it marks

What marks a value (hovered, open, selected) is drawn **inside its own box**: a tint of the background, an inset line (`box-shadow: inset`). It takes no room and never reaches the value above or below. Never an `outline` outside the box in a card this tight, never a dashed frame per value at rest.

> **Counter-example.** The fields of the first oa card were framed by the cell kit's outline outside their box: the dashed frame of a hovered line and the solid frame of an open one crossed each other and the title. The user called it very ugly; it was the most visible sign that the card had never been looked at on a canvas.

### 7. The canvas shows the controls of the card being worked with

A canvas holding many cards does not draw every card's controls at once. What is for a card as a whole is shown **the whole time on the card selected** (a host holding several gives `config.edit.isSelected`), and on another card **while it is worked with** (the pointer on it, a value of it open). It is never shown *only* on hover: a control seen only on hover is not found ([Editability](./doc_page_impl_edit.md#editability-everything-a-reader-sees-is-edited-where-it-stands)). A card alone (in a block, in a popover of a holder) shows it the whole time.

> **Counter-example.** The first oa cards drew a faint `+` on every card of the canvas at once. Five cards, five buttons at the size of the screen, each over its card. The first fix made it hover-only, which the rules of editing had already rejected.

### 8. Controls at the size of the screen, content at the size of the card

The content of a card is sized in `em` from `--doc-card-font-size` (the size of the cards around it), so it scales with the canvas. A control (a toolbar, a picker, a menu) is at the size of the screen whatever the zoom: in the top layer (`AnchoredPopover`, `DocMenu`), or scaled by `calc(1 / var(--doc-vis-zoom, 1))` when it stays in the card's DOM.

### 9. Nothing moves when editing starts

The card read and the card edited are **one layout**: a value open keeps the box of the value as read; a value added takes room only once it is set; a button standing for a value (the time) has the box of the text it replaces. *Reference:* `TableCard` keeps one grid for reading and editing, and `CardCell` keeps the height of the read view.

A value read on one line stays on one line while it is typed: the field grows sideways as the words do, as the value it replaces would, and never wraps to the width it had when it opened (the cell editing kit does it for every field: `CellField` reads how the value around it breaks its lines).

> **Counter-example.** The label of a line, typed long, broke into three lines while it was typed and stood on one line again once it was left: the field kept the width the label had when it was clicked, and its surface wrapped anywhere. The user: "the edit mode should be similar to display mode."

### 10. One face

Every value is in the sans-serif of the page, figures in tabular digits; monospace is for code alone ([Typography](../AGENTS.md#typography)).

> **Counter-example.** The first Zoom card drew its meeting number, passcode and times in a monospace face. The user asked why.

A number is changed as the property editor of react-comp-misc changes it (`PropEditor`, `NumValue`: dragged sideways a step every few pixels, as in Blender, typed after a click, stepped by − and +), never by the browser's number input with its two chevrons: a host gives the diagrams that editor (`componentConfig.PropEditor`, `componentConfig.NumValue`), and an app built in another kit reproduces its behaviour in its own look (db-migration-tool: `NumberField`).

> **Counter-example.** The edit card in the apps (db-migration-tool, zatelier-drawboard) was the plain form of the framework, its numbers browser inputs with chevrons: the host of those apps gave the framework a menu and nothing else. The user: "you are just using the oldest style thing with two chevrons?"

### 11. It works in every host, and was looked at in every host

The same component is drawn in a block of a document (a session: a draft, Save and Cancel in the bar), a card of a diagram (in place: each change written at once; selected or not; zoomed out), a card in a popover of a holder (a timetable's entry), and an app with no document store. A design is done when it was **looked at** in each, the way the user looks at it: selected, with the pointer elsewhere, zoomed out, at the narrowest width, every control for adding seen.

> **Counter-example.** The value toolbars of the first oa cards appeared in a diagram and never in a block of a document: whether a field was open was read in a function the card's `Render` called, where nothing observed it, and in the diagram something else happened to draw the card again. It looked finished because it was tried in one host only. (Read observable state in the observer that draws with it: `OaCardEdit` reads the key of the open field through a `computed`.)

> **Counter-example.** The label of a line was a cell of the cell editing kit, and on a doc page a `/` in it listed the icons; in the apps nothing opened: their host built the cell store without the slash store, so every cell there was plain text with tokens drawn. A part of the page a component relies on is part of every host's contract.

### 12. The thing first, then its mode

In Photoshop or Illustrator **the tool comes first**: the author picks a tool (the pen, the direct selection, the anchor point tool) and it acts on every object the pointer meets. On a card diagram it is the other way round: **the author selects a thing, then chooses which sort of its parts to work on**: its words, its rows, its handles where lines attach, its reference points. Each sort is a **mode of that thing**: a tab of its edit card, and a gesture on the thing itself (a double-click on one of those parts, its right-click menu). While the mode is open the canvas shows those parts of that thing alone (named, grabbed, a `+` where one may be added), and every other card behaves as always.

Why: on a canvas of many cards a global tool would draw its parts on every card at once and make every click mean what the armed tool says, which the author must keep in mind; and only the thing knows what it has (a card with rows has rows, a member of a parametric group has reference points). A component with parts of its own to edit (the entries of a timetable, the slots of a card) offers them the same way: selected first, then its mode. The tools of a bar only **create** a new thing; they never change what is there. *Reference:* the tab Handles of every node and the tab Reference points of a member of a parametric group ([Object first, then its mode](../package/cloud-dev-vis/doc/card-diagram-impl.md#object-first-then-its-mode)).

> **Counter-example.** Until 2026-11-28 the handles where lines attach could be changed only on cards with rows, by switches in the edit card. A shape, a note or a component card kept the two handles it was created with, and nothing on the canvas or in the card led to them; the first note of every drawboard scene had none at all while its text said "drag from a handle to draw a line". The user looked for "a handle edit mode" and found none.

### 13. Working inside a card selects it

A card is selected by any click in it, also the click that opens one of its values for typing. While a value is typed the card is still the one selected: its frame, its edit card, its row in the tree of the panel say where the author is. A component does not have to do anything for this (the canvas selects the node before the component sees the click), but it must not prevent it either: no handler on the card's root that stops the click in the capture phase.

> **Counter-example.** A formula in a card (the component math) opened its field at a click, and nothing else happened: the card was not selected, its edit card did not appear, the tree did not mark it. To reach its settings the author had to find, by trial, the thin strip of the card around the formula. The user did not know where to click.

### 14. A value of a key stands at the right of its row

Where a card or a panel lists labels and their values (the ID and the passcode of a Zoom meeting, the settings of a thing), each row is the label at the left and **its value at the right of the row**, as the property editor stands its values; what acts on the value (a copy button) follows it. The eye finds the values in one column whatever the length of the labels, and a long label never pushes a value out of line. A table with columns of its own (the rows of a table card: a column, its type) keeps the alignment of its columns.

> **Counter-example.** The Zoom card set its ID and passcode right after their labels, each value starting where its label happened to end. The user: "make the value aligned to right, similar to the prop editor."

### 15. A card is its entries

A card describing a thing (a meeting, an event, a course) takes **any key and value** the author writes: every key but those of its head (its title, its status, its description) is an **entry**, in the order the author gives, a label and its value. A few keys are **standard**: the card knows what they mean and **other cards use them** (a time a timetable reads, a link Join opens, a number and a passcode copied and joined by), known by any of their names (*Meeting ID*, *ID*, *パスコード*). The order is the author's, changed on the card (a row dragged by its grip, its right-click menu) and in the edit card (dragged there too). An entry is taken away, never emptied away. *Reference:* the cards of oa ([A card is its entries](../package/oa/doc/README.md#a-card-is-its-entries)).

> **Counter-example.** The first Zoom card held a fixed list of fields in a fixed order: a key written that the kind did not know was dropped at the next save, a room number had nowhere to go, and the passcode could not be put above the number. The user: "it accepts random key-values, it's just that certain entries are considered having some semantics."

### 16. Kinds of one thing show their hierarchy

Components that are kinds of one thing (a meeting held as an instance or a reservation, on Zoom, Teams, Google Meet or none) declare where they stand (`meta.family`, `meta.familyLeaf`: [A family of components](doc_page_impl_mdx_comp.md#a-family-of-components)), and the page shows it as a hierarchy, not only in their names: the menus gather them under their path, each named by its place; the card says where it stands (*Meeting › Instance* over its title, the service its mark); its edit card switches it along the hierarchy, its data kept. Their names follow it too (`Meeting` + `Instance` + `Zoom`).

> **Counter-example.** The Zoom cards were `MeetingZoomReservation` and `MeetingZoomInstance`, listed apart among thirty components, with nothing saying they were two kinds of one thing, and no way to turn one into the other.

### 17. What is typed is a draft until it is saved

A value typed in a mode with a bar of its own (the lines of a code block, a grid being filled) is a **draft**: the bar says whether it differs from what is written (*Not saved* / *No changes*, Save greyed out while it does not), Save writes it, leaving the thing writes it, Cancel drops it. What holds the thing writes it **once**, never at every key typed: a document keeps the draft of the block being edited, a card of a diagram the draft of its session ([A component in a card](../package/cloud-dev-vis/doc/card-diagram-impl.md#a-component-in-a-card)). A value of a mode kept open in place (a field of a card) is written when the field closes, one step per value. And a value is typed **where it stands**: a dialog is a second way, for room, never the only one.

> **Counter-example.** The lines of a code block in a card could be typed only in a dialog, and an application writing every change of its diagram at once would have written a new version at every letter. The user: "there should be dirty states, instead of having the state synced every time the user types one letter."

### 18. A problem is fixed where it is

What looks or behaves wrong on a canvas is fixed in the lowest layer that has it: the component (wrong in a block of a document too), the framework (wrong on every card of every diagram), or the application (wrong only because of what it decides). Reproduce it in another host of that layer first ([card-diagram-dev.md](../package/cloud-dev-vis/doc/card-diagram-dev.md)).

> **Counter-example.** A code block in a card of a board showed a cut copy button, a blank line of no height, controls of two heights over it and no way to give it a height. None of it was the board's: the empty block and the blank line were the component's, the heights a shared rule of the page's buttons, the height the framework's size modes. Patched in the board, each would have stayed wrong everywhere else.

## Why the first oa cards were poor

Not for want of rules: Editability, the no-jitter rule and Typography were all written before them. The causes were in the way of working, and they are the ones to watch for:

- **The data model got the care, the interaction did not.** Time granularity, ranges, a parser with no colon were designed elaborately; how a person picks a time on a small card on a canvas was not designed at all.
- **The canvas was treated as a page.** The card was built as a block of a document and then dropped into a diagram, where dragging, clipping, zoom and neighbours each broke something.
- **Function was verified, not looks.** Tests and scripted checks said the values were saved; nobody looked at the card the way the user does until the user did.
- **Rules were followed to the letter.** "A `+` seen the whole time" was met by a `+` over every card; "nothing moves" by floating everything over the words.
- **The reference was not studied.** The cards of cloud-dev-vis already solved most of this (rows with `nodrag`, a toolbar per focused row, menus for choices, one layout for reading and editing) and were not read first.

## Checklist

Before calling a component that a card diagram may hold done:

- [ ] A drag in a field being typed selects words; a drag elsewhere on the card moves it (`nodrag nopan` on fields open, controls, popovers).
- [ ] No structured value is only typed: times, dates, ranges and choices have a picker or a menu.
- [ ] Every entry of a list is an item with its own insert and remove.
- [ ] A value open shows how to remove it, beside it.
- [ ] Nothing floating covers the words of the card: the group of a value outside the left edge, the card's `+` in the row over its top edge, pickers under their value.
- [ ] Frames are inset; nothing is drawn outside a value's box but the floating groups.
- [ ] On a canvas of several cards, the controls of the card selected are seen the whole time, others' while worked with; none on every card at once.
- [ ] Controls keep the size of the screen at 50% and 200% zoom.
- [ ] Entering edit mode moves nothing.
- [ ] Every value is in the page's sans-serif.
- [ ] A number is dragged, typed and stepped (the host's `PropEditor` / `NumValue`), never a browser number input.
- [ ] A value read on one line stays on one line while typed.
- [ ] A label and its value: the value at the right of its row.
- [ ] A card describing a thing takes keys of its own, in the author's order; its standard keys say what other cards do with them.
- [ ] Kinds of one thing declare their family: gathered in the menus, switched in the edit card, their place on the card.
- [ ] Each sort of part that is edited (entries, handles, reference points) is a mode of the selected thing, entered from a tab of its edit card and from a gesture on the thing; no tool acts on every thing at once.
- [ ] A click on a value of the card, opening it for typing, also selects the card: its frame, edit card and row in the tree show.
- [ ] What is typed in a mode with a bar is a draft: the bar says whether it differs, Save and leaving write it once, Cancel drops it; never written at every key.
- [ ] A problem found in one host was reproduced in another host of the layer it was fixed in ([card-diagram-dev.md](../package/cloud-dev-vis/doc/card-diagram-dev.md)).
- [ ] Looked at, with screenshots, in a block of a document, a card of a diagram (selected and not, zoomed out), a popover of a holder, and an app host.
