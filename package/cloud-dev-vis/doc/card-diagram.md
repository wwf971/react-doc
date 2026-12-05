# Card Diagram: Building on the Framework

The base series of the package ([README](README.md)) is a framework: a React Flow canvas of node cards and connection lines, one YAML data format, one draft store with a history, one visual editor, and the node registry through which a series plugs its own cards in.

**To draw with it** (by hand or from a generator), read [card-diagram-usage.md](card-diagram-usage.md); you do not need this document. **To fix or build something an application shows on a canvas** (its board, a card holding a component, a bar over a card), read [card-diagram-dev.md](card-diagram-dev.md) first: a problem is fixed in the lowest layer that has it (the component a card holds, the framework, or the application), found by reproducing it in another host of that layer. This document is the **guidance** for anyone changing the framework or extending it: the standards every piece follows, the things most often forgotten, and the checklists to go through before a change is done. It does not describe how the framework works inside; that is the **design and implementation introduction, [card-diagram-impl.md](card-diagram-impl.md)**, to be read first for the data format, the canvas, the editor, the path, the history and the registries. The Power Platform series is the example of a series built on the framework ([power-platform.md](power-platform.md)); a diagram that moves between states is its wrapper [card-diagram-animation.md](card-diagram-animation.md); many scenes in one viewport is the layer [card-diagram-flexible-switch.md](card-diagram-flexible-switch.md); drawing with tools and groups placed by parameters is the feature [card-diagram-parametric-canvas.md](card-diagram-parametric-canvas.md); the anchors and handles of a line are [card-diagram-connection-line.md](card-diagram-connection-line.md); what authors see is in [comp-diagram-er.md](../comp-mdx/power-platform/comp-diagram-er.md), [comp-powerplatform.md](../comp-mdx/power-platform/comp-powerplatform.md) and [card-diagram-usage-animation.md](card-diagram-usage-animation.md), beside this file.

What the page asks of every block-like component (the popup surface, the no-jitter rule, the editor contract) is not repeated here: [Block-like MDX components](../../../main/doc_page_impl_mdx_comp_block.md) and [Component edit mode](../../../main/doc_page_impl_edit.md#component-edit-mode) are read together with this document, and their checklists apply.

## Read this first: no application's meaning in the framework

> **The card diagram framework draws and edits diagrams. It never knows what a diagram means to the application that uses it.** An app may read a diagram as a program, a plan, a workflow, a schema; that reading, and every word of it, stays in the app. Nothing of one application's model goes into the engine (`comp-mdx/card-diagram/`, `comp-mdx/card-diagram-switch/`), its data format, its registry, its renderers or these documents, and no application is named here as the reason for a piece.

An app that draws its own things in diagrams already has every place it needs, outside the framework:

| the app needs | where it goes | not |
| --- | --- | --- |
| cards of its own things (a step of its workflow, a record of its domain) | kinds of its own, in a react-doc package of its project or in the app, built of the generic cards (`TableCard`, `ResourceNodeCard`, `CardIcon`) and put in its own registry (`nodeRegistryBuild`) | a series of the framework named after its concepts |
| its things offered in the create panel | a source of the host (`config.createSourceList`, `isBeforeKinds`) | a new option of `nodeRegistryBuild` |
| what may take a line let go on the empty canvas in its own terms (what follows what, the label of the line) | its source's `connectSearch`, its `choose` answering the node and the label (`config.connectEmpty` to take the gesture whole) | a rule of its model in the engine, which reads handles only |
| what a run, a check or a state of its own looks like on a diagram | the diagram it draws: it writes plain nodes of the base series (a `card-label`, a tone, the data of its own kinds) into the copy it shows | a new field of every node, drawn by the engine |
| what its diagram means (what a line carries, what runs first, what is missing) | its own reader of the YAML, in the app or its backend | anything in `DiagramERData`, a contract or a schema |
| an icon of its own words | its own map of icons, in its own cards | words of its domain in `CARD_ICON_BY_NAME` |

**What may come into the framework** is a capability every diagram may use, whatever it means: a way to draw, select, edit, arrange, route, search, hold, scroll. Such a change states in its own words, without naming an app, why the framework needs it, and shows **more than one independent use** (two series, a doc page and an app) or a gap of the framework itself (a rule of its standards broken, a bug). *One app needs it* is never the reason: that app builds it on the extension points above. A change that cannot say why without the name of an app is the app's.

**The counter-example, from this framework's own history** (2026-11-30, an agent of the user's, Claude: me). To give a desktop tool that runs workflows drawn as diagrams its cards, I put the tool's model into the framework, for that tool alone, under the folder guide's words *a card a diagram needs is added to the framework*:

- a series `flow` of the package, its kinds named after the tool's concepts (a step of the tool's catalog of steps, a value passed between steps, an input and an output of a function), its registry built from the tool's catalog;
- a new field of **every** node, `node.status`, checked by `diagramNormalize` and drawn by both renderers, only so that the tool's run page could mark its steps done or failed;
- a new option of `nodeRegistryBuild`, `createEntryExtraList`, although the create panel already took the host's sources (`config.createSourceList`);
- a hook of the table card (`schema.fieldOfRowGet`) and a placeholder of its cells, used by the tool's cards alone;
- seventeen icon words of the tool's steps in `CARD_ICON_BY_NAME`, and a paragraph of these documents naming the tool.

All of it was taken out: most of it before it was committed, and the paragraph, which a commit had taken, out of that commit too (the history rewritten, its dates kept). The tool now keeps its kinds in a react-doc package of its own project, offers its steps through `createSourceList`, and marks a run with plain nodes it writes into the diagram it shows. **Before a change of the framework, read this section and ask: would the framework need this if that app did not exist?** If not, it is the app's.

## Read this too: what is put into a diagram is a delegate

> **A diagram is a diagram, and what is put into it is a lightweight delegate of whatever application-specific logic stands behind it.** A card shows what it stands for and passes on what the reader does to it; the application behind it decides and does the work.

This is the other side of the section above. That section keeps an application's meaning out of the framework; this principle is how an application with complex logic (its data, its files, its rules, its live changes) uses the framework without needing to put any of it in. It is the recommended way of building on the framework, written for authors in [card-diagram-usage.md](card-diagram-usage.md#read-this-first-a-diagram-is-a-diagram-and-what-is-put-in-it-is-a-delegate). It is to be considered actively, not enforced everywhere: how far to take it is decided by the scenario.

**For whoever changes the framework, the same thought applies to the framework itself.**

- Where the framework would decide something an application may need to decide its own way (where something is kept, when it is written, what an action does), prefer letting the diagram ask whoever holds it, as a card asks whoever holds it.
- Do not grow a mode shaped by one application.
- The media components of the page are the model: they never write their files or their data, they ask their holder, and so any holder can host them.

## Know what kind of change you are making

```text
a new card of a platform         a kind: contract + schema + Card + create entry (+ simple), in a series folder
a new platform                   a series: a folder of kinds, a registry, components, a comp.yaml, a doc
a new thing the author can do    a command of DiagramEditStore (and the control that calls it)
a change of how cards are drawn  TableCard / ResourceNodeCard / OperatorCard and their css
a change of the canvas           DiagramERStore, CardDiagram, DiagramRender
a change of the data format      DiagramERData (normalization) first, then everything that reads it
what is drawn over what           DiagramDepth: card-diagram-impl.md#depth
a diagram moving between states  the animation wrapper: card-diagram-animation.md
many diagrams in one viewport    the switching layer: card-diagram-flexible-switch.md
a layer over every diagram       a feature of the registry: card-diagram-impl.md#features
drawing tools, groups by rules   the parametric canvas: card-diagram-parametric-canvas.md
a thing at a glance              a mark, a kind of its own: card-diagram-impl.md#marks
things held together             a group (node-level group, contract.isGroup): card-diagram-impl.md#groups
a node holding others            a contract of its kind, nodeTakeReasonGet / nodeTake:
                                 card-diagram-impl.md#a-node-holding-others
a diagram where a canvas is in   DiagramStatic: card-diagram-impl.md#a-diagram-without-a-canvas
the way
how a line runs (anchors, routes) DiagramRoute: card-diagram-connection-line.md
arranging a whole diagram          DiagramArrange: card-diagram-arrange.md
```

Each kind of change has a checklist below. Most mistakes come from making one kind of change in the place of another: a card's styling in the engine, a command's validation in a control, a series' knowledge in the base.

## The standards

**1. The engine knows no series, and no feature.** Nothing in `comp-mdx/card-diagram/` imports from a series folder (the one file naming a feature is the registry of the base series, which lists it), and nothing in it knows what a feature does: a layer over the diagrams is reached through the hooks of a feature ([Features](card-diagram-impl.md#features)). Everything specific to a node type (how its data is checked, which anchors it offers, what its card draws, how a new one starts) is in its kind, read from the registry the component is given. A series adds a folder; it changes nothing in the base. If a change to the base is needed for a series, it is a generic capability (a new field kind of the schema, a new render hook of the table card), named generically, and it passes [the test of the first section](#read-this-first-no-applications-meaning-in-the-framework): more than one independent use, never the needs of one application.

**2. One registry per component type, and a kind is complete.** A kind declares its `type`, `contract`, `schema`, `Card` and `create` together, in the registry of its series ([Node Registries](card-diagram-impl.md#node-registries)). A diagram offers and reads only the kinds of its registry; a node of another series is an error naming the known types, never a guess. Combining registries is written in code today ([TODO](../../../main/doc_page_impl_TODO.md#package-registry-import)).

**3. The YAML is the truth; React Flow objects are derived.** Nodes, edges, measurements, selection, camera and hover are runtime data and are never saved. A command that wants something kept writes it into the draft (a node position, a free end's point), never into the canvas store ([React Flow Boundary](card-diagram-impl.md#react-flow-boundary)).

**4. Every change of the draft goes through `changeApply`.** `DiagramEditStore.changeApply(change, { groupKey })` is the one place a draft changes: it clones the YAML document, applies the change, validates with the same normalization the view uses, keeps the previous draft with the message when the change is invalid, re-resolves the path, and **records the step in the history**. A command that assigns `documentDraft`, `valueCurrent` or `rawDraft` itself, or changes the draft in a control, breaks validation, the path and undo at once. This is also what makes the history a property of the framework: **a series gets undo and redo for every command it adds without doing anything, as long as the command changes the draft through `changeApply`** ([History](card-diagram-impl.md#history)).

**5. The history records the draft, nothing else.** Selection (the path), the cell being typed, a gesture, the create panel, the camera and the save target are the state of the editor, not of the draft: they are never a step, and an undo re-resolves the path against the restored draft instead of restoring it. Typing is one step per cell or field (a `groupKey`); a picked value is a step of its own. The history belongs to the session: it starts empty when the session opens with the data, is dropped when a save or a cancel closes the session, and is never written with the data (frontend only, by design).

**6. The selection is one state, the path.** Everything the edit card and the highlights show is read off the path ([The path of the edit card](card-diagram-impl.md#the-path-of-the-edit-card)); there is no second copy of the focus. A command that creates something focuses it (`select`, `selectConnection`, `pathSet`); a command that removes something goes to the list the thing was in; everything else leaves the path alone and lets `pathNormalize` redirect what is gone. A path is never left pointing at something that does not exist. Many things at once are one path too (its root `selection`), and a command acting on what is selected acts on all of it as one step (`stepJoin`). What may be selected, how many at once and by which gesture is a rule of the data (`select`, a host's over it), read through `DiagramSelect.js`; a control or a kind never decides it for itself ([Selecting](card-diagram-impl.md#selecting)).

**7. Nothing is discarded silently.** Removing what others depend on (a handle with lines, a row with handles, a node with lines) reroutes or detaches the dependents and keeps them visible (a free end), never refuses for being connected and never deletes them (`endpointsDetach`, the reroute rule of `handleRemove`).

**8. A refused change says why and changes nothing.** Validation throws inside the change with a message that names the thing (`Connection "x" cannot move …`, `A table keeps at least one column.`); the store keeps the message, the draft, the path and the history as they were. A control never validates on its own what the store validates; a control may only grey itself out with the same reason as its title.

**9. The same renderer in both modes, and entering moves nothing.** The editor renders the read view and hands it an `editor`; a cell starting or ending editing keeps its box; the bar and the edit card float; the card keeps its top edge. These are the page's rules ([the no-jitter rule](../../../main/doc_page_impl_edit.md#in-place-editing-and-the-no-jitter-rule)) and they are measured, not assumed.

**10. The canvas is fast because objects keep their identity.** `nodeList` and `edgeList` are shallow observables of plain objects; a change replaces only the item it names; a card's props keep their identity across frames. No deep clone of the lists, no object rebuilt per render, no measurement repeated when nothing changed ([React Flow Boundary](card-diagram-impl.md#react-flow-boundary)). A draft reloaded into the canvas keeps the place of every node, unless the draft now says otherwise (a remembered, cleared, locked or undone position): then the draft wins.

**11. The keys belong to the editor.** Escape steps out and never ends the session; Ctrl/⌘ + Enter saves; Ctrl/⌘ + Z and Ctrl/⌘ + Shift + Z (or Y) undo and redo; Delete and Backspace take away what is selected, asking first when something depends on it ([Removing what is selected](card-diagram-impl.md#removing-what-is-selected)); the editor handles them first and stops their propagation, so no keyboard map of the page takes them from an open editor ([Keyboard maps](../../../main/doc_page_impl_api_hotkey.md)). In a text being typed the undo keys stay the browser's: the typing they take back reaches the draft through the field's input event, as the typing did.

**12. Reading writes nothing.** In view mode nothing is draggable or editable; the wheel over a card is the wheel over the canvas; the camera is remembered for the block and dropped with the page.

**13. What a card says is edited on the card; the edit card is for properties.** Every value a card shows, and every entry it can hold (a row, a field, an optional value of a component in a card), is changed by a click on it, **added on the card** (a `+` where it goes, an empty row, its field open at once) and **removed on the card** (kept empty, a row's toolbar, Delete, its right-click menu). The edit card says how a node is drawn and behaves (its size, style, depth, place, view) and may repeat values as a second way; it is never the only way to add, change or remove one, and a kind or a component in a card that sends the author to it for that is not done. This is the page's rule ([Editability](../../../main/doc_page_impl_edit.md#editability-everything-a-reader-sees-is-edited-where-it-stands)), checked with the card alone, the edit card closed.

**14. The thing first, then its mode; never a tool for every thing.** A drawing program arms a tool and lets it act on every object; this editor selects a thing, then opens one sort of its parts: a **mode** of that thing (its rows, its lines, its handles, its reference points), which is a tab of its edit card and is also entered from the thing on the canvas (a gesture on one of its parts, its right-click menu). While a mode is open the canvas shows those parts of that thing alone and nothing else of it is grabbed. A new sort of part to edit is added as a mode, never as a tool of a bar that would act on whatever is clicked; the tools of a bar only create ([Object first, then its mode](card-diagram-impl.md#object-first-then-its-mode)).

**15. Working inside a thing selects it.** A click anywhere in a node, also one its content keeps for itself (a value of a component typed in place), makes the node the thing selected: its frame, its edit card, its row in the tree. Content and settings are not two contexts the author switches between by hunting for the edge of a card ([Working inside a thing selects it](card-diagram-impl.md#working-inside-a-thing-selects-it)). A kind or a component never selects something else, or nothing, on a click inside it; one that stops the click is still selected, by the node.

**16. Size modes are one system.** Every node takes its box in one of four size modes (its own size, a width, a height, a width and a height: free, a fixed width, a fixed height, a fixed size), read from its size as written. A kind whose box may follow what it holds or be given lists those it has (`contract.sizeModeList`), in its own words if it wishes, and the edit card (**Box**) and the resize handles follow (a handle of an axis that follows what it holds gives it a size, where the kind lists that mode); what does not fit a box given scrolls, as in every kind. A kind never invents a mode, a flag of its height or a toggle of its own for it ([Size modes](card-diagram-impl.md#size-modes)).

**17. A menu offers only what acts on what it was opened on.** The panel of a double-click on the empty canvas offers what makes things there; the panel of a right-click on a thing offers what is done to that thing, never the entries of the empty canvas as if they were. Every list of entries is either built for its target (the engine's and the features' `createActionListGet(target)`, a provider's `commandListGet(path, target)`) or filtered by it (a host's `createActionList`: each entry's `targetKindList`, `['canvas']` when it says nothing; `DiagramCreateTarget.js`). A new list of entries offered in more than one place is given its target the same way ([Actions and states of the create panel](card-diagram-impl.md#actions-and-states-of-the-create-panel)). *Counter-example*: the host's actions of the create panel (make a box, pick files) were offered on a right-click of a card holding a code block.

## Background blocks

What `color-block` looks like and how it is written is in [the usage document](card-diagram-usage.md#background-color-blocks). For the framework, it is a kind like any other with one generic capability: `contract.isBackground: true`, resolved by normalization. Canvas and static renderers place such nodes behind the connections and the ordinary cards of their depth, wherever they are written ([Depth](card-diagram-impl.md#depth)), static scenes establish an isolated stacking context so backgrounds remain visible, and in reading mode backgrounds are pointer-transparent, including React Flow's node wrapper. No platform ids or location rules belong in the canvas renderer: where blocks go is the business of whoever generates the diagram.

## Adding a command to the editor

A command is a method of `DiagramEditStore` (or of a store a series adds on the same terms), called by a control through `editor.change(() => store.xxx(...))`, which reports the draft to the page after it.

| | Check |
| --- | --- |
| ☐ | The draft changes only inside `changeApply`; the method returns `true` / an id, or `false` / `null` when refused |
| ☐ | Validation throws inside the change with a message naming the thing; nothing is checked in the control instead |
| ☐ | **History:** a typed value passes a `groupKey` (`field:node/row/field`, `column:node/field`, `connection:id/field`); a picked, dragged-and-dropped, inserted or removed thing passes none. If the command opens a typing session of its own, it closes the group when it ends (`history.groupClose()`), as `cellEnd` does |
| ☐ | **History:** the command's whole effect is in the draft, so an undo puts it back entirely; if it must also touch the canvas (a position), the canvas follows the draft on reload, not the command |
| ☐ | **History:** `undo()` after the command restores exactly what was there (test it in `DiagramEditStore.test.js`: command, undo, compare; redo, compare) |
| ☐ | A command that creates focuses its result; a command that removes goes to the list; nothing else moves the path, and the path is never a step |
| ☐ | A dependent of what is removed is rerouted or detached, never dropped |
| ☐ | The control is greyed out with the reason as its title when the command cannot apply, never missing |
| ☐ | The gesture, if any, sets `interaction` while it lasts (the edit card hides, undo waits) and clears it at its end, also when the drop is refused |
| ☐ | The rule is written for authors in [comp-diagram-er.md](../comp-mdx/power-platform/comp-diagram-er.md) (Visual Editing), whose examples demonstrate it |
| ☐ | An agent can do it too: if it is a thing to do to a diagram from outside, it has an api ([DiagramApiList.js](card-diagram-connection-line.md#the-apis)) over the same command |

## Adding a kind

| | Check |
| --- | --- |
| ☐ | The kind is declared in the registry of its series with `type`, `contract` (`dataNormalize`, `anchorListGet`, `sizeDefault`, `sizeMin`), `schema`, `Card`, `create` |
| ☐ | The card is a schema over a generic card (the table card, the resource card) plus at most a small variant (an icon, an accent, a badge, a cell hook); a card drawn from scratch is the exception and says why |
| ☐ | `dataNormalize` keeps unknown authored data, refuses invalid values with a message naming the node, and never fetches or executes anything |
| ☐ | Every anchor `anchorListGet` lists is attached by the card (`anchorRef`); the title line is an anchor only if the kind says so |
| ☐ | A part of the card that can be taken away (a row, a field) answers Delete through the removal of the editor (`DiagramRemove.js`), saying what depends on it; a node that names other nodes in its data (as `around` does) is told when they go, in `nodeRemoveWrite` |
| ☐ | The fields the schema marks fixed are still focused and listed in the editor, with their buttons greyed out and the reason (`reasonFieldListFixed`) |
| ☐ | The cells use `CardCell` / the injected text control, so typing goes through `fieldSet` (and therefore the history); no input of its own |
| ☐ | **Editable on the card** (standard 13): every value changed by a click on it, every entry that can be missing added on the card and removed there, checked in a browser with the edit card closed; the edit card holds properties, values only as a second way |
| ☐ | A fresh node from `create` is valid as it is, with explicit handles where the author would expect them |
| ☐ | Its colors are the style of the node ([The style of a node](card-diagram-impl.md#the-style-of-a-node)): `contract.styleList` names what its card draws (a card with a schema draws a fill without saying so), and its css falls back from `var(--doc-node-fill)`; no color property of its own for its background |
| ☐ | Search finds its words ([Search](card-diagram-impl.md#search)): a card with a schema needs nothing, unless a variant draws a cell otherwise than its value (`contract.searchCellTextGet`); a card without one answers `contract.searchMatch` when the words of its data are not what it shows, and a kind holding a scene asks for it through `helper.childSearch` |
| ☐ | A series whose things are seen at a glance (the resources of a system) draws them as marks with a mark kind of its own (`cardMarkKindBuild`: its shape, and what a mark says from its data, [Marks](card-diagram-impl.md#marks)), not as a look of each card; a generator writes a thing's mark under the id of its card, so a switch moves the one into the other |
| ☐ | A card whose height follows its content answers `contract.sizeEstimate`, so an arranger with nothing drawn places it where it will be ([the contract](card-diagram-arrange.md#the-contract)) |
| ☐ | **Its box by the size modes** (standard 16): a kind whose box may follow what it holds or be given lists its modes (`contract.sizeModeList`) from the four, its words for them if it wishes; no mode, height flag or toggle of its own. A kind holding other nodes in place is a container (`contract.containLayoutOf`, [A container](card-diagram-impl.md#a-container)), never a layout of its own |
| ☐ | The kind has a test beside the registry (as `OperatorNodes.test.js`, `aws-node-registry.test.js`), covering normalization, the schema's rows and fields, a cell edit and its undo |
| ☐ | The series document and the usage document describe it, whose examples show it |

## Adding nodes that are not kinds

A node drawn by a registered component of the page (`renderer: { component }`) needs no kind: the create panel adds one with `DiagramEditStore.nodeComponentAdd(compName, data, position, idPrefix)`, and an entry of the panel that carries `nodeComponent: { compName, data, idPrefix }` is created that way by `createChoose`. That is how the objects of the page's object search become nodes (`ObjectView`, `data: { object }`). Keep it so: the engine names the component, it never imports it or knows what its data means, and a source of such entries other than the object search (a template gallery, a clipboard) is one more list of entries in the panel, not a change of the engine.

| | Check |
| --- | --- |
| ☐ | The entries come from a service of the page reached through `config` (`config.object`), never from an import of a page store by the engine |
| ☐ | The entries are searched only once something is typed, and never list more than a bound; a source that has more says how many (the object search's summaries) |
| ☐ | The node is added through `nodeComponentAdd` (so `changeApply`, validation and undo apply) and the component declares the placement `visualizationNode` |

## Adding a series

| | Check |
| --- | --- |
| ☐ | A folder under `comp-mdx/` with its kinds, its registry (`nodeRegistryBuild({ id, kindList, cardLegacyConvert? })`, usually including `cardDiagramNodeKindList`), its components (`cardDiagramCompCreate`, `cardStandaloneCompCreate`), a `comp.yaml` naming them with the dependency extractor |
| ☐ | Nothing of the series is imported by `card-diagram/`; the series imports the base by relative path |
| ☐ | A document `doc/<series>.md` (design), a usage document for authors beside it, both reachable from the README's tables; the package's `README.md` tree and tables list the folder |
| ☐ | The tests of the base still pass unchanged, and the series has tests of its own; the test command in [power-platform.md](power-platform.md#mapping-operators) lists them |
| ☐ | A diagram of the series started from the insert menu is a small complete example (`sourceDefaultCreate`), laid out by an arranger of the series when it is made (as `AwsSource.js` does) |
| ☐ | Its registry offers the arrangers that fit its diagrams (`arrangerList`): the layer arrangers for a system read downward |

## Changing the canvas or the cards

Things to be careful about, each learned once:

- **Identity.** Do not rebuild node or edge objects in render; decorate them once per flag set (`decorate` in `CardDiagram.jsx`). A new prop object per frame makes every card re-measure its anchors and dragging sluggish.
- **Positions.** A dragged node's position lives in the canvas store until the drop writes it into the draft (`nodeMove`, read a frame after the drop). A draft reloaded keeps runtime positions for nodes whose authored position did not change, and takes the authored one when it did; `positionsTemporary` is forgotten for such a node. Keep this when touching `sourceLoad`, or an undo of a move will leave the node where it was dragged.
- **Measurement.** Repeat layout only when automatic geometry changed (`measurementSet` ignores sub-pixel changes); never on camera movement or render.
- **The wheel and the drag.** Every row of a card is `nodrag nopan` (a drag in it selects text), the title line is not (a drag pans or moves). For the wheel, read [the next section](#the-wheel-over-a-canvas): this bug has come back more than once.
- **Words selected are let go.** A press anywhere else pans, and the pan (d3-zoom) prevents the browser's default of the press, which is what lets go of a selection on a page: words selected in a card stayed selected whatever was clicked. The canvas's wrapper lets go of a selection inside it on a press on what cannot be selected itself (`wordsSelectionReleaseOnPress`, `DiagramWordsSelection.js`, `onPointerDownCapture` of the canvas and of the switch layer's canvas: what is selectable is what its style says, `user-select: text`, or a field); a press on selectable words is left to the browser.
- **Depth.** The z-index of a node and of a line comes from one map, built from their depths (`diagramDepthZIndexMapGet`, [Depth](card-diagram-impl.md#depth)), in every renderer: the canvas, a diagram without a canvas, a scene inside a card. A new renderer reads the map; a kind never gives its node a z-index of its own. What is laid over the canvas in its coordinates goes into React Flow's viewport portal, which is kept over every depth (`DiagramER.css`).
- **Handles.** Runtime handle ids derive from `direction` (a `both` handle has two runtime ids mapped back to one authored id); side and position are not part of an id; after rows reorder or an anchor moves, call `updateNodeInternals`.
- **Free ends** are hidden point nodes (`~end:<role>:<id>`); authored ids may not start with `~`. A gesture ending on a point node is not a handle drop.
- **Edit layout equals read layout.** A cell is text in one mode and a control of the same box in the other; a row or field toolbar floats beside the card and undoes the zoom (the custom property of the canvas), so it keeps its screen size. The control of a cell being typed has the text box of the words as read, to the fraction of a pixel: no padding, border or margin of its own, its frame an outline and a tint, which take no room. A card as wide as its title is the case that shows it: a control even 4px narrower sends the last letter to a second line and the card grows. Measure it (each cell's box and line count, read and typed) after touching the controls or the cells.
- **A popup opened at a point keeps a corner on it.** A context menu or the panel of a double-click stands to the right of and below the pointer, and turns about it on the axis where it does not fit (`DiagramPopupPlace.js`); it is never shifted so that no corner is where it was asked for.
- **A selected node is marked by one frame, exactly on its box** (`data-selected` of the node wrapper: a thin line of the focus color, as thick on the screen at every zoom; one of many selected the same, without resize handles), whatever its kind; no card draws a selection of itself as a whole (a part of it, a row or a field, it marks its own way). The node selected has its **resize handles on that frame**, drawn from one policy read from the node (`DiagramNodeResize.js` `nodeResizePolicyOf`, [Resizing](card-diagram-impl.md#resizing); a kind says only what differs, `contract.sizeModeList` or `contract.resizeAxisList`), by the engine beside the content of the card (`DiagramResizeHandles.jsx`), never inside it: what stands out of a card's content box makes it scroll. **The policy stands under the rule of selecting and what may be changed**: a node no gesture selects shows no handle; where the diagram is not changed, every handle is greyed out with the reason. Four corners, always: both dimensions (one where the other is not resized), greyed out where nothing is; a bar a little outside the middle of each edge of an axis resized: one dimension; an axis that follows what it holds is given a size by a handle where the kind lists that mode. A resize handle is never a node handle: the bars stand outside the edges, clear of a node handle at their middles. A kind never draws resize handles of its own.
- **A press is not a click.** A card selects itself (or a part of it) by a click, and as it takes the focus only from the keyboard (`:focus-visible`), never on the press of the pointer: a press selecting the card lets go of the many selected before they are dragged, and turns a Shift + click into nothing (`TableCard` did). Shift and Ctrl/⌘ + click are the engine's, taken before the card (`DiagramNode`); a card does nothing of its own with them.
- **Styles** are the shared classes of the edit layer where one exists (`.doc-button-icon`, `.doc-button-group`, `.doc-path`, `.doc-note`); the series css holds what is the series' own (an accent, a header color), never a second button style.
- **One face.** Every word and value a card shows (a title, a label, a time, an id, a number) is in the sans-serif of the page; figures that line up are tabular digits (`font-variant-numeric: tabular-nums`). A monospace face is for code alone (a fence, a source typed), never for a value because it is typed in an app ([Typography](../../../AGENTS.md#typography)).

## The wheel over a canvas

**Bug-prone.** The rule is one sentence: *the wheel over any part of a canvas zooms it, as over its empty space, and never scrolls the page.* It has been broken several times, each time the same way: the page scrolls while the pointer is over a card, which is the reader's whole experience of the bug, and the empty space keeps working, so a check made there sees nothing wrong.

Why it is easy to break: React Flow zooms, and stops the page from scrolling, only for a wheel it takes. Anything else falls through to the page, silently:

| What makes React Flow not take the wheel | What happened |
| --- | --- |
| `nowheel` on an element, or an ancestor | the wheel over that element scrolls it; when there is **nothing to scroll in it** (too short, or at its end) the browser passes the wheel on to the page. `overscroll-behavior: contain` does not help on an element with nothing to scroll |
| a control over the canvas (the zoom buttons, a panel) | it is outside the part of the canvas React Flow listens on |

So:

- **Every canvas is under `useCanvasWheelGuard`** (`CanvasWheelGuard.js`), on its box: whatever reaches the box is stopped from reaching the page. A new canvas component uses it too.
- **Do not use `nowheel` to make something scroll.** It is the opposite of what a reader expects over a card, and only one state of the element is right. An area that must scroll by itself listens to the wheel natively, and takes it (`stopPropagation`) only **while it can still scroll** along the way the wheel goes; the end of that same gesture stops there instead of zooming; a pinch (`ctrlKey`) is always the canvas's; anything else goes on to the canvas. That is one hook, `useScrollWheelTake` (`CanvasWheelGuard.js`), used by the stack of scenes in its own scene and by the body of a component in a card whose box is given; a new scrolling area uses it, never a copy. Its scrollbar is kept from the canvas by `useScrollbarPointerKeep` (a drag on it neither moves the card nor pans).
- **Something embedded takes no wheel.** A scene inside a card is a picture of that scene at that zoom: the wheel over it zooms the canvas around it. It scrolls by its scrollbar, and by the wheel once it is opened.
- **Check it on what you changed, and not on empty space.** Point at a row, a title, an embedded scene, a short scrolling area and a long one at its end, and the controls; compare the camera and the scroll position of the page before and after. Screenshots do not show this.

## Tests and documents

From `main/frontend`:

```sh
node --import tsx --import ./src/lib/node-test-register.js --test ../../package/cloud-dev-vis/comp-mdx/card-diagram/*.test.js ../../package/cloud-dev-vis/comp-mdx/card-diagram-parametric-canvas/*.test.js ../../package/cloud-dev-vis/comp-mdx/power-platform/OperatorNodes.test.js ../../package/cloud-dev-vis/comp-mdx/power-platform/er-arrange/ErArranger.test.js ../../package/cloud-dev-vis/comp-mdx/power-platform/migration/MigrationData.test.js ../../package/cloud-dev-vis/comp-mdx/aws/*.test.js ../../package/cloud-dev-vis/comp-mdx/card-diagram-switch/*.test.js ../../package/cloud-dev-vis/comp-mdx/card-diagram-animation/AnimationData.test.js
```

The base series is tested on its own registry, the store also on the registry of the Power Platform series, which holds every card variant; a change of the engine is tested there, a change of a series beside the series (`aws-node-registry.test.js` for the AWS series). Every command has a test of its effect **and of its undo**. The page is then checked in the browser, in the doc page of the package (`react-doc dev package/cloud-dev-vis`), on its [playground](../../../main/doc_page_impl_test.md#playground-documents), the one document of the package that can be written: entering edit mode moves nothing, the command works from its control and from the keys, Ctrl/⌘ + Z takes it back, Save clears the bar's history buttons.

Documents to keep in step, by what changed: a rule of the engine goes into [card-diagram-impl.md](card-diagram-impl.md) (what exists, integrated, never a changelog); a rule authors meet goes into [comp-diagram-er.md](../comp-mdx/power-platform/comp-diagram-er.md) or the usage document of the series; a new file goes into the README's implementation table; a gap left for later goes into the project's [TODO](../../../main/doc_page_impl_TODO.md), not into a document as a note. The page-level documents in `main/` change only when the contract of every block-like component changes.

**A feature layer has a usage document of its own**, `card-diagram-usage-<layer>.md` beside [card-diagram-usage.md](card-diagram-usage.md) (the animation, the flexible switch, the parametric canvas have one), listed in its opening table and in the README; its design document is `card-diagram-<layer>.md`.

**Review [card-diagram-usage.md](card-diagram-usage.md) for every new feature or extension, and change it only when it needs it.** It is the one document someone reads who only wants to draw, so it stays short. Ask whether the feature changes what such a person should choose, do, or check. If yes, say so there in a few lines and point to the document holding the details. If it is a detail of something the document already points to, the document pointed to is the place, and the usage document stays as it is. A new section of syntax or of options does not belong there.

## Definition of done

| | Check |
| --- | --- |
| ☐ | The checklist of the kind of change above is gone through |
| ☐ | **No application's meaning came in** ([Read this first](#read-this-first-no-applications-meaning-in-the-framework)): no kind, field, option, hook, icon word or sentence exists for one app; the framework would need the change if that app did not exist |
| ☐ | The checklist of [Block-like MDX components](../../../main/doc_page_impl_mdx_comp_block.md#checklist) still holds for every diagram component |
| ☐ | Every change of the draft is undone and redone correctly, in the tests and in the browser; the selection is not a step; the history is empty when the block enters edit mode and gone after a save |
| ☐ | The engine imports no series; the series imports only the base |
| ☐ | The wheel over cards and controls zooms or does nothing, and never scrolls the page: [The wheel over a canvas](#the-wheel-over-a-canvas), measured |
| ☐ | Tests pass (`AnimationData.test.js` too, when the animation is touched); the documents named above say what exists now |
| ☐ | [card-diagram-usage.md](card-diagram-usage.md) was reviewed: changed if someone drawing needs to know, left alone otherwise |
| ☐ | What the feature adds can be tried on the [playground](../../../main/doc_page_impl_test.md#playground-documents): its template shows it, if it is something to try |
